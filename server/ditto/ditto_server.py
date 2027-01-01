"""Pont presse-papiers entre un iPhone et Ditto (Windows).

Routes (toutes protégées par jeton, en-tête « Authorization: Bearer <jeton> ») :
    POST /ditto              iPhone -> PC : {"type": "text|image|file", "content": ..., "filename": ...}
    POST /ditto/file         iPhone -> PC : le fichier brut, son nom dans l'en-tête X-Filename (encodé comme une URL)
    GET  /ditto/latest       PC -> iPhone : dernier élément copié
    GET  /ditto/history      PC -> iPhone : derniers éléments, en vCards (pour « Choisir dans la liste »)
    GET  /ditto/item/<id>    PC -> iPhone : un élément précis
    GET  /ditto/list         PC -> iPhone : derniers éléments, en JSON (pour le tweak)
    GET  /ditto/raw/<id>     PC -> iPhone : un élément tel quel, son type dans X-Kind et son nom dans X-Filename
    GET  /ditto/stats        compteurs pour l'icône de la barre des tâches

Variables d'environnement facultatives : DITTO_TOKEN, DITTO_DB, DITTO_DROPS, DITTO_PORT.
"""
import base64
import binascii
import glob
import hashlib
import hmac
import io
import json
import logging
import mimetypes
import os
import re
import secrets
import shutil
import socket
import sqlite3
import struct
import sys
import threading
import time
import zipfile
from contextlib import closing
from datetime import date, datetime, timedelta
from logging.handlers import RotatingFileHandler
from pathlib import Path
from urllib.parse import quote, unquote

import win32clipboard
from flask import Flask, Response, g, jsonify, request
from PIL import Image, ImageDraw, ImageFont, ImageOps, UnidentifiedImageError
from PIL.BmpImagePlugin import DibImageFile
from waitress import serve
from werkzeug.exceptions import HTTPException

try:  # facultatif : lecture des photos HEIC de l'iPhone
    from pillow_heif import register_heif_opener
    register_heif_opener()
except ImportError:
    pass

BASE_DIR = Path(__file__).resolve().parent
SAVE_DIR = Path(os.getenv("DITTO_DROPS", r"C:\DittoDrops"))
PORT = int(os.getenv("DITTO_PORT", "2243"))
TOKEN_FILE = BASE_DIR / "token.txt"
STATS_FILE = BASE_DIR / "stats.json"

PORT_TAKEN = 3  # code de sortie quand un autre programme occupe le port

MAX_FILE_BYTES = 50 * 1024 * 1024
MAX_UPLOAD_BYTES = 1024 * 1024 * 1024  # fichier brut : écrit au fil de l'eau, jamais entier en mémoire
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".heic", ".heif", ".webp", ".bmp", ".tif", ".tiff"}
THUMBNAIL_SIZE = (128, 128)
HISTORY_DEFAULT, HISTORY_MAX = 10, 50

# Formats de Ditto pris en charge, du plus prioritaire au moins prioritaire.
KINDS = (
    ("file", ("CF_HDROP",)),
    ("text", ("CF_UNICODETEXT", "CF_TEXT")),
    ("image", ("PNG", "CF_DIB")),
)
SUPPORTED_FORMATS = tuple(fmt for _, formats in KINDS for fmt in formats)

log = logging.getLogger("ditto")
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_FILE_BYTES * 4 // 3 + 64 * 1024  # base64 + enveloppe JSON


class ApiError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


# ---------------------------------------------------------------- sécurité

def load_token():
    """Jeton partagé avec l'iPhone ; créé au premier lancement."""
    token = os.getenv("DITTO_TOKEN", "").strip()
    if not token and TOKEN_FILE.exists():
        token = TOKEN_FILE.read_text(encoding="utf-8").strip()
    if not token:
        token = secrets.token_urlsafe(24)
        TOKEN_FILE.write_text(token, encoding="utf-8")
    return token


def token_matches(candidate):
    return hmac.compare_digest(candidate.encode("utf-8"), app.config["TOKEN"].encode("utf-8"))


@app.before_request
def require_token():
    candidate = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
    if not token_matches(candidate):
        log.warning("Accès refusé à %s", request.remote_addr)
        raise ApiError("Jeton absent ou incorrect", 401)


@app.errorhandler(ApiError)
def on_api_error(error):
    return jsonify(error=str(error)), error.status


@app.errorhandler(Exception)
def on_unexpected_error(error):
    if isinstance(error, HTTPException):
        return jsonify(error=error.description), error.code
    log.exception("Erreur inattendue")
    return jsonify(error="Erreur interne, voir ditto.log"), 500


# ---------------------------------------------------------------- statistiques

class Stats:
    """Compteurs par jour, gardés 90 jours. Ni contenu ni nom de fichier : seulement combien, quand et quel type."""
    KEYS = ("text", "image", "file", "bytes", "sent", "refused", "errors")

    def __init__(self, path):
        self.path, self.lock, self.started = path, threading.Lock(), time.time()
        try:
            saved = json.loads(path.read_text(encoding="utf-8"))
            self.days, self.last = dict(saved["days"]), saved["last"]
        except (OSError, ValueError, KeyError, TypeError):
            self.days, self.last = {}, None

    def add(self, key, size=0):
        with self.lock:
            day = self.days.setdefault(date.today().isoformat(), {})
            day[key] = day.get(key, 0) + 1
            if key in ("text", "image", "file"):
                day["bytes"] = day.get("bytes", 0) + size
                self.last = {"kind": key, "time": time.time()}
            oldest = (date.today() - timedelta(days=90)).isoformat()
            self.days = {d: v for d, v in self.days.items() if d >= oldest}
            try:
                temp = self.path.with_suffix(".tmp")
                temp.write_text(json.dumps({"days": self.days, "last": self.last}), encoding="utf-8")
                temp.replace(self.path)
            except OSError as error:  # des compteurs perdus ne doivent pas faire échouer un envoi
                log.warning("Statistiques non enregistrées : %s", error)

    def since(self, days):
        first = (date.today() - timedelta(days=days - 1)).isoformat()
        recent = [v for d, v in self.days.items() if d >= first]
        return {key: sum(v.get(key, 0) for v in recent) for key in self.KEYS}

    def summary(self):
        with self.lock:
            return {"started": self.started, "last": self.last, "today": self.since(1), "week": self.since(7)}


stats = Stats(STATS_FILE)


@app.after_request
def count_request(response):
    if response.status_code == 401:
        if "X-Ditto-Ping" not in request.headers:  # l'iPhone demande seulement si le PC est là, sans jeton
            stats.add("refused")
    elif request.endpoint in ("receive_clip", "receive_file"):
        if response.status_code >= 400:
            stats.add("errors")
        elif "received" in g:  # absent quand le texte était déjà sur le PC
            stats.add(*g.received)
    elif request.endpoint in ("get_latest", "get_item", "get_raw"):
        stats.add("sent" if response.status_code < 400 else "errors")
    return response


@app.get("/ditto/stats")
def get_stats():
    return jsonify(stats.summary())


# ---------------------------------------------------------------- presse-papiers Windows

_clipboard_lock = threading.Lock()


def write_clipboard(formats):
    """Remplace le presse-papiers par une liste de couples (format, données)."""
    with _clipboard_lock:
        for attempt in range(10):
            try:
                win32clipboard.OpenClipboard()
                break
            except win32clipboard.error:  # une autre application l'utilise (souvent Ditto)
                if attempt == 9:
                    raise ApiError("Presse-papiers occupé, réessaie", 503) from None
                time.sleep(0.05)
        try:
            win32clipboard.EmptyClipboard()
            for fmt, data in formats:
                if isinstance(data, str):  # SetClipboardData prendrait « 0612345678 » pour un handle Windows
                    win32clipboard.SetClipboardText(data, fmt)
                else:
                    win32clipboard.SetClipboardData(fmt, data)
        finally:
            win32clipboard.CloseClipboard()


def text_formats(text):
    return [(win32clipboard.CF_UNICODETEXT, text.replace("\r\n", "\n").replace("\n", "\r\n"))]


def image_formats(image):
    image = ImageOps.exif_transpose(image)
    png, bmp = io.BytesIO(), io.BytesIO()
    image.save(png, format="PNG")  # garde la transparence
    flat = Image.new("RGB", image.size, "white")
    rgba = image.convert("RGBA")
    flat.paste(rgba, mask=rgba.getchannel("A"))
    flat.save(bmp, format="BMP")
    return [
        (win32clipboard.RegisterClipboardFormat("PNG"), png.getvalue()),
        (win32clipboard.CF_DIB, bmp.getvalue()[14:]),  # un DIB est un BMP sans son en-tête de fichier
    ]


def file_formats(path):
    # Structure DROPFILES : décalage des chemins, point (x, y), fNC, fWide ; puis les chemins en UTF-16.
    header = struct.pack("<IiiII", 20, 0, 0, 0, 1)
    return [(win32clipboard.CF_HDROP, header + f"{path}\0\0".encode("utf-16-le"))]


# ---------------------------------------------------------------- base de données de Ditto

def find_database():
    override = os.getenv("DITTO_DB")
    local, roaming = os.getenv("LOCALAPPDATA", ""), os.getenv("APPDATA", "")
    candidates = [override] if override else [
        os.path.join(local, "Ditto_WindowsApp", "Dittodb.db"),
        os.path.join(roaming, "Ditto", "Ditto.db"),
        *glob.glob(os.path.join(local, "Packages", "*ditto-cp*", "LocalCache", "Local",
                                "Ditto_WindowsApp", "Dittodb.db")),
    ]
    for path in candidates:
        if os.path.isfile(path):
            return Path(path)
    raise ApiError("Base de données Ditto introuvable", 404)


def open_database():
    """Connexion en lecture seule : ce serveur ne modifie jamais l'historique de Ditto."""
    return closing(sqlite3.connect(f"{find_database().as_uri()}?mode=ro", uri=True, timeout=5))


def find_clips(db, limit=1, clip_id=None):
    """Derniers éléments pris en charge : liste de (id, aperçu, ensemble des formats)."""
    marks = ",".join("?" * len(SUPPORTED_FORMATS))
    where = "AND m.lID = ?" if clip_id is not None else ""
    rows = db.execute(
        f"""SELECT m.lID, m.mText, GROUP_CONCAT(d.strClipBoardFormat)
            FROM Main m JOIN Data d ON d.lParentID = m.lID
            WHERE d.strClipBoardFormat IN ({marks}) {where}
            GROUP BY m.lID ORDER BY m.clipOrder DESC LIMIT ?""",
        (*SUPPORTED_FORMATS, *([clip_id] if clip_id is not None else []), limit),
    )
    return [(row_id, preview or "", set(formats.split(","))) for row_id, preview, formats in rows]


def read_format(db, clip_id, fmt):
    row = db.execute("SELECT ooData FROM Data WHERE lParentID = ? AND strClipBoardFormat = ?",
                     (clip_id, fmt)).fetchone()
    return row[0] if row and row[0] else None


def kind_of(formats):
    return next((kind for kind, wanted in KINDS if formats.intersection(wanted)), None)


def read_text(db, clip_id):
    data = read_format(db, clip_id, "CF_UNICODETEXT")
    encoding = "utf-16-le"
    if data is None:
        data, encoding = read_format(db, clip_id, "CF_TEXT"), "mbcs"
    if data is None:
        raise ApiError("Texte absent de la base Ditto", 404)
    return data.decode(encoding, errors="replace").split("\0", 1)[0].replace("\r\n", "\n")


def read_image(db, clip_id):
    """Renvoie (image Pillow, octets PNG d'origine ou None)."""
    png = read_format(db, clip_id, "PNG")
    if png:
        return Image.open(io.BytesIO(png)), png
    dib = read_format(db, clip_id, "CF_DIB")
    if dib:
        return DibImageFile(io.BytesIO(dib)), None
    raise ApiError("Image absente de la base Ditto", 404)


def read_paths(db, clip_id):
    data = read_format(db, clip_id, "CF_HDROP")
    if not data or len(data) < 20:
        raise ApiError("Chemin de fichier absent de la base Ditto", 404)
    offset, wide = struct.unpack_from("<I12xI", data)
    names = data[offset:].decode("utf-16-le" if wide else "mbcs", errors="replace")
    return [Path(name) for name in names.split("\0\0", 1)[0].split("\0") if name]


# ---------------------------------------------------------------- PC -> iPhone

def b64(data):
    return base64.b64encode(data).decode("ascii")


def files_in(path):
    """Fichiers à envoyer pour un chemin copié, avec leur nom dans le ZIP (dossiers compris)."""
    if path.is_dir():
        return [(p, Path(path.name) / p.relative_to(path)) for p in path.rglob("*") if p.is_file()]
    return [(path, Path(path.name))]


def unique_name(name, used):
    candidate, n = name, 2
    while str(candidate).lower() in used:
        candidate = name.with_name(f"{name.stem} ({n}){name.suffix}")
        n += 1
    used.add(str(candidate).lower())
    return candidate


def file_payload(paths):
    existing = [p for p in paths if p.exists()]
    if not existing:
        raise ApiError("Le ou les fichiers n'existent plus", 404)
    entries, total = [], 0
    for path in existing:
        for source, name in files_in(path):
            total += source.stat().st_size
            if total > MAX_FILE_BYTES:
                raise ApiError("Fichiers trop volumineux (plus de 50 Mo)", 413)
            entries.append((source, name))

    if len(existing) == 1 and existing[0].is_file():
        return {"type": "file", "filename": existing[0].name, "content": b64(existing[0].read_bytes())}

    buffer, used = io.BytesIO(), set()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for source, name in entries:
            archive.write(source, unique_name(name, used))
    filename = f"Fichiers_Copies_{datetime.now():%H%M%S}.zip"
    return {"type": "file", "filename": filename, "content": b64(buffer.getvalue())}


def clip_payload(db, clip_id, formats):
    kind = kind_of(formats)
    if kind == "file":
        return file_payload(read_paths(db, clip_id))
    if kind == "text":
        text = read_text(db, clip_id)
        remember_sent(text)
        return {"type": "text", "content": text}
    image, png = read_image(db, clip_id)
    if png is None:
        buffer = io.BytesIO()
        image.save(buffer, format="PNG")
        png = buffer.getvalue()
    return {"type": "image", "content": b64(png)}


@app.get("/ditto/latest")
def get_latest():
    with open_database() as db:
        clips = find_clips(db)
        if not clips:
            raise ApiError("Presse-papiers vide", 404)
        clip_id, _, formats = clips[0]
        return jsonify(clip_payload(db, clip_id, formats))


@app.get("/ditto/item/<int:clip_id>")
def get_item(clip_id):
    with open_database() as db:
        clips = find_clips(db, clip_id=clip_id)
        if not clips:
            raise ApiError("Élément introuvable", 404)
        return jsonify(clip_payload(db, clip_id, clips[0][2]))


# ---------------------------------------------------------------- historique en vCards

def jpeg_thumbnail(image):
    image = image.convert("RGB")
    image.thumbnail(THUMBNAIL_SIZE)
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=70)
    return b64(buffer.getvalue())


def emoji_icon(emoji):
    image = Image.new("RGB", THUMBNAIL_SIZE, (240, 240, 245))
    try:
        font = ImageFont.truetype("seguiemj.ttf", 64)
        ImageDraw.Draw(image).text((64, 64), emoji, font=font, anchor="mm", embedded_color=True)
    except OSError:
        pass  # sans la police d'emojis, un carré uni suffit
    return jpeg_thumbnail(image)


ICONS = {"text": emoji_icon("📄"), "file": emoji_icon("📁"), "image": emoji_icon("❓")}


def describe(db, clip_id, preview, kind):
    """Titre et vignette d'un élément ; une donnée illisible ne doit pas casser toute la liste."""
    try:
        if kind == "image":
            return "Image", jpeg_thumbnail(read_image(db, clip_id)[0])
        if kind == "file":
            paths = read_paths(db, clip_id)
            extra = f" (+{len(paths) - 1} fichiers)" if len(paths) > 1 else ""
            return paths[0].name + extra, ICONS["file"]
    except Exception as error:
        log.warning("Aperçu impossible pour l'élément %s : %s", clip_id, error)
        return {"image": "Image", "file": "Fichier"}[kind], ICONS[kind]
    return re.sub(r"\s+", " ", preview).strip()[:50] or "Texte", ICONS["text"]


def vcard(clip_id, title, thumbnail):
    title = re.sub(r"([\\,;])", r"\\\1", title)
    return "\n".join((
        "BEGIN:VCARD", "VERSION:3.0",
        f"FN;CHARSET=UTF-8:{title}",
        f"ORG;CHARSET=UTF-8:{title}",
        f"NOTE:{clip_id}",
        f"PHOTO;ENCODING=b;TYPE=JPEG:{thumbnail}",
        "END:VCARD",
    ))


@app.get("/ditto/history")
def get_history():
    limit = min(max(request.args.get("limit", HISTORY_DEFAULT, type=int), 1), HISTORY_MAX)
    with open_database() as db:
        cards = [vcard(clip_id, *describe(db, clip_id, preview, kind_of(formats)))
                 for clip_id, preview, formats in find_clips(db, limit)]
    return Response("\n".join(cards), mimetype="text/vcard")


# ---------------------------------------------------------------- historique pour le tweak

def summary(db, clip_id, preview, kind):
    """Ce que la liste affiche ; une donnée illisible ne doit pas casser toute la liste."""
    item = {"id": clip_id, "kind": kind, "title": "", "more": ""}
    try:
        if kind == "text":
            lines = [line for line in (re.sub(r"\s+", " ", part).strip() for part in preview.splitlines()) if line]
            item.update(title=lines[0][:100] if lines else "", more=" ".join(lines[1:])[:100])
        elif kind == "file":
            paths = read_paths(db, clip_id)
            item.update(title=paths[0].name, count=len(paths))
            if len(paths) == 1 and paths[0].is_file():
                item["size"] = paths[0].stat().st_size
        else:
            image = read_image(db, clip_id)[0]
            item.update(width=image.width, height=image.height)
            item["thumb"] = jpeg_thumbnail(ImageOps.fit(image.convert("RGB"), THUMBNAIL_SIZE))
    except Exception as error:
        log.warning("Aperçu impossible pour l'élément %s : %s", clip_id, error)
    return item


@app.get("/ditto/list")
def get_list():
    limit = min(max(request.args.get("limit", HISTORY_DEFAULT, type=int), 1), HISTORY_MAX)
    with open_database() as db:
        return jsonify(items=[summary(db, clip_id, preview, kind_of(formats)) for clip_id, preview, formats in find_clips(db, limit)])


@app.get("/ditto/raw/<int:clip_id>")
def get_raw(clip_id):
    with open_database() as db:
        clips = find_clips(db, clip_id=clip_id)
        if not clips:
            raise ApiError("Élément introuvable", 410)  # 404 voudrait dire : serveur trop ancien
        payload = clip_payload(db, clip_id, clips[0][2])
    data = payload["content"].encode("utf-8") if payload["type"] == "text" else base64.b64decode(payload["content"])
    return Response(data, mimetype="application/octet-stream",
                    headers={"X-Kind": payload["type"], "X-Filename": quote(payload.get("filename", ""), safe="")})


# ---------------------------------------------------------------- iPhone -> PC

# Dernier texte remis à l'iPhone : s'il revient (tweak jinsb), il ne faut pas le recopier sur le PC.
_last_sent = None


def fingerprint(text):
    return hashlib.sha256(text.replace("\r\n", "\n").encode("utf-8", "replace")).digest()


def remember_sent(text):
    global _last_sent
    _last_sent = fingerprint(text)


def safe_filename(name, default):
    name = re.sub(r'[<>:"|?*\x00-\x1f]', "_", re.split(r"[\\/]", name)[-1]).strip(" .")
    if re.fullmatch(r"(?i)(con|prn|aux|nul|com\d|lpt\d)(\..*)?", name):
        name = f"_{name}"
    return name[-150:] or default


def save_drop(name, stream):
    """Enregistre un flux dans SAVE_DIR sans jamais écraser un fichier existant."""
    SAVE_DIR.mkdir(parents=True, exist_ok=True)
    wanted, n = Path(name), 1
    while True:
        target = SAVE_DIR / (name if n == 1 else f"{wanted.stem} ({n}){wanted.suffix}")
        try:
            file = open(target, "xb")
        except FileExistsError:
            n += 1
            continue
        try:
            with file:
                shutil.copyfileobj(stream, file, 1024 * 1024)
            if not target.stat().st_size:
                raise ApiError("Contenu vide")
        except BaseException:  # envoi interrompu : pas de fichier à moitié écrit
            target.unlink(missing_ok=True)
            raise
        return target


def copy_drop(target, as_image):
    """Met un fichier reçu dans le presse-papiers, comme image si possible."""
    formats = None
    if as_image and target.stat().st_size <= MAX_FILE_BYTES:
        try:
            with Image.open(target) as image:
                formats = image_formats(image)
        except (UnidentifiedImageError, Image.DecompressionBombError, OSError):
            pass  # format illisible ici (HEIC sans pillow-heif) : copiée comme fichier
    write_clipboard(formats or file_formats(target))
    g.received = ("image" if formats else "file", target.stat().st_size)
    log.info("%s enregistré", target.name)
    return f"{'Image copiée' if formats else 'Fichier copié'} : {target.name}"


def decode_content(content):
    try:
        data = base64.b64decode("".join(content.split()), validate=True)
    except (binascii.Error, ValueError):
        raise ApiError("Contenu base64 invalide") from None
    if not data:
        raise ApiError("Contenu vide")
    return data


@app.post("/ditto")
def receive_clip():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ApiError("Corps JSON attendu")
    kind = str(body.get("type", "")).strip().lower()
    content = body.get("content")
    filename = str(body.get("filename") or "")
    if not isinstance(content, str) or not content:
        raise ApiError("Champ « content » absent ou vide")

    if kind == "text":
        if fingerprint(content) == _last_sent:
            return "Déjà sur le PC"
        write_clipboard(text_formats(content))
        g.received = ("text", len(content.encode("utf-8", "replace")))
        log.info("Texte reçu (%d caractères)", len(content))
        return "Texte copié"

    if kind not in ("image", "file"):
        raise ApiError("Type inconnu : text, image ou file attendu")

    stamp = f"{datetime.now():%Y%m%d_%H%M%S}"
    default = f"img_{stamp}.png" if kind == "image" else f"fichier_{stamp}.dat"
    target = save_drop(safe_filename(filename, default), io.BytesIO(decode_content(content)))
    return copy_drop(target, as_image=kind == "image")


@app.post("/ditto/file")
def receive_file():
    request.max_content_length = MAX_UPLOAD_BYTES
    default = f"fichier_{datetime.now():%Y%m%d_%H%M%S}"
    name = safe_filename(unquote(request.headers.get("X-Filename", "")), default)
    if not Path(name).suffix:
        name += mimetypes.guess_extension(request.mimetype or "") or ".dat"
    target = save_drop(name, request.stream)
    return copy_drop(target, as_image=target.suffix.lower() in IMAGE_SUFFIXES)


# ---------------------------------------------------------------- démarrage

def setup_logging():
    handlers = [RotatingFileHandler(BASE_DIR / "ditto.log", maxBytes=1_000_000, backupCount=2, encoding="utf-8")]
    if sys.stderr:  # absent sous pythonw.exe
        handlers.append(logging.StreamHandler())
    logging.basicConfig(level=logging.INFO, handlers=handlers,
                        format="[%(asctime)s] %(levelname)s: %(message)s")


def open_port(port):
    """Réserve le port pour ce seul programme. Sans cela, Windows laisse plusieurs serveurs le partager,
    et les envois arrivent au hasard chez l'un d'eux."""
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    try:
        listener.bind(("0.0.0.0", port))
    except OSError:
        listener.close()
        return None
    return listener


def main():
    setup_logging()
    app.config["TOKEN"] = load_token()
    listener = open_port(PORT)
    if not listener:
        log.error("Le port %d est déjà pris : un autre serveur tourne sans doute encore", PORT)
        sys.exit(PORT_TAKEN)
    url = f"http://{socket.gethostname()}.local:{PORT}"
    log.info("Serveur : %s", url)
    if sys.stdout:  # le jeton s'affiche à l'écran mais n'entre pas dans le journal
        print(f"Jeton : {app.config['TOKEN']}", flush=True)
    serve(app, sockets=[listener], threads=4, max_request_body_size=MAX_UPLOAD_BYTES)


if __name__ == "__main__":
    main()
