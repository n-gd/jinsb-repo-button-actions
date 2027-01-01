"""Tests : python -m unittest -v

Ils tournent dans une « window station » Windows séparée, qui a son propre presse-papiers :
ni le tien ni l'historique de Ditto ne sont touchés.
"""
import base64
import io
import os
import socket
import sqlite3
import struct
import tempfile
import unittest
import zipfile
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import quote

import win32clipboard
import win32con
import win32service
from PIL import Image, ImageGrab

import ditto_server as server

_station = win32service.CreateWindowStation(None, 0, win32con.MAXIMUM_ALLOWED, None)
_station.SetProcessWindowStation()

AUTH = {"Authorization": "Bearer secret"}


def png_bytes(color=(255, 0, 0, 255), size=(4, 3)):
    buffer = io.BytesIO()
    Image.new("RGBA", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


def dib_bytes(mode):
    buffer = io.BytesIO()
    Image.new("RGB", (5, 4), (255, 0, 0)).convert(mode).save(buffer, format="BMP")
    return buffer.getvalue()[14:]


def hdrop(*paths):
    return struct.pack("<IiiII", 20, 0, 0, 0, 1) + ("\0".join(map(str, paths)) + "\0\0").encode("utf-16-le")


def b64(data):
    return base64.b64encode(data).decode()


def read_clipboard(fmt):
    win32clipboard.OpenClipboard()
    try:
        return win32clipboard.GetClipboardData(fmt) if win32clipboard.IsClipboardFormatAvailable(fmt) else None
    finally:
        win32clipboard.CloseClipboard()


class ServerTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dir = Path(temp.name)
        self.db_path = self.dir / "Ditto.db"
        with closing(sqlite3.connect(self.db_path)) as db:
            db.execute("CREATE TABLE Main(lID INTEGER PRIMARY KEY, mText TEXT, clipOrder REAL)")
            db.execute("CREATE TABLE Data(lID INTEGER PRIMARY KEY, lParentID INTEGER, strClipBoardFormat TEXT, ooData BLOB)")
            db.commit()
        os.environ["DITTO_DB"] = str(self.db_path)
        self.addCleanup(os.environ.pop, "DITTO_DB")
        server.SAVE_DIR = self.dir / "drops"
        server._last_sent = None
        server.stats = server.Stats(self.dir / "stats.json")
        server.app.config["TOKEN"] = "secret"
        self.client = server.app.test_client()

    def add(self, text="", **formats):
        with closing(sqlite3.connect(self.db_path)) as db:
            clip = db.execute("INSERT INTO Main(mText) VALUES (?)", (text,)).lastrowid
            db.execute("UPDATE Main SET clipOrder = lID")
            db.executemany("INSERT INTO Data(lParentID, strClipBoardFormat, ooData) VALUES (?, ?, ?)",
                           [(clip, fmt, data) for fmt, data in formats.items()])
            db.commit()
        return clip

    def get(self, path, status=200):
        response = self.client.get(path, headers=AUTH)
        self.assertEqual(response.status_code, status, response.data[:300])
        return response

    def post(self, status=200, **body):
        response = self.client.post("/ditto", json=body, headers=AUTH)
        self.assertEqual(response.status_code, status, response.get_data(as_text=True))
        return response.get_data(as_text=True)

    # ---- sécurité
    def test_token_is_required_everywhere(self):
        for path in ("/ditto/latest", "/ditto/history", "/ditto/item/1", "/ditto/stats", "/ditto/list", "/ditto/raw/1", "/inconnu"):
            self.assertEqual(self.client.get(path).status_code, 401, path)
        self.assertEqual(self.client.post("/ditto", json={"type": "text", "content": "x"}).status_code, 401)
        self.assertEqual(self.client.get("/ditto/latest", headers={"Authorization": "Bearer é"}).status_code, 401)

    # ---- PC -> iPhone
    def test_text(self):
        self.add(CF_UNICODETEXT="Été\r\n👋\0".encode("utf-16-le"), CF_TEXT=b"?")
        self.assertEqual(self.get("/ditto/latest").json, {"type": "text", "content": "Été\n👋"})

    def test_ansi_only_text(self):
        self.add(CF_TEXT="déjà\0".encode("mbcs"))
        self.assertEqual(self.get("/ditto/latest").json["content"], "déjà")

    def test_png_is_returned_untouched(self):
        self.add(PNG=png_bytes(), CF_DIB=dib_bytes("RGB"))
        self.assertEqual(base64.b64decode(self.get("/ditto/latest").json["content"]), png_bytes())

    def test_dib_does_not_touch_the_clipboard(self):
        server.write_clipboard(server.text_formats("à garder"))
        for mode in ("RGB", "P", "1"):
            clip = self.add(CF_DIB=dib_bytes(mode))
            image = Image.open(io.BytesIO(base64.b64decode(self.get(f"/ditto/item/{clip}").json["content"])))
            self.assertEqual(image.size, (5, 4))
        self.assertEqual(read_clipboard(win32clipboard.CF_UNICODETEXT), "à garder")

    def test_single_file(self):
        file = self.dir / "note é.txt"
        file.write_bytes(b"abc")
        self.add(CF_HDROP=hdrop(file))
        self.assertEqual(self.get("/ditto/latest").json, {"type": "file", "filename": "note é.txt", "content": b64(b"abc")})

    def test_folder_and_duplicate_names_are_zipped(self):
        for folder in ("a", "b"):
            (self.dir / folder).mkdir()
            (self.dir / folder / "x.txt").write_text(folder)
        self.add(CF_HDROP=hdrop(self.dir / "a" / "x.txt", self.dir / "b" / "x.txt", self.dir / "a"))
        payload = self.get("/ditto/latest").json
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(payload["content"]))) as archive:
            self.assertEqual(sorted(archive.namelist()), ["a/x.txt", "x (2).txt", "x.txt"])

    def test_missing_and_oversized_files(self):
        self.add(CF_HDROP=hdrop(self.dir / "absent.txt"))
        self.get("/ditto/latest", 404)
        big = self.dir / "big.bin"
        with open(big, "wb") as file:
            file.truncate(server.MAX_FILE_BYTES + 1)
        self.add(CF_HDROP=hdrop(big))
        self.get("/ditto/latest", 413)

    def test_empty_history_unknown_item_and_missing_database(self):
        self.get("/ditto/latest", 404)
        self.get("/ditto/item/99", 404)
        os.environ["DITTO_DB"] = str(self.dir / "absente.db")
        self.get("/ditto/latest", 404)

    def test_history(self):
        self.add(CF_HDROP=b"abime")
        self.add(CF_DIB=b"abime")
        clip = self.add("a, b;  c\n d", CF_UNICODETEXT="x".encode("utf-16-le"), PNG=png_bytes())
        body = self.get("/ditto/history").get_data(as_text=True)
        self.assertEqual(body.count("BEGIN:VCARD"), 3)
        self.assertIn(f"FN;CHARSET=UTF-8:a\\, b\\; c d\nORG;CHARSET=UTF-8:a\\, b\\; c d\nNOTE:{clip}\n", body)
        self.assertEqual(self.get("/ditto/history?limit=1").get_data(as_text=True).count("BEGIN:VCARD"), 1)
        # la liste et l'élément doivent annoncer la même chose
        self.assertEqual(self.get(f"/ditto/item/{clip}").json["type"], "text")

    def test_list_for_the_tweak(self):
        self.assertEqual(self.get("/ditto/list").json, {"items": []})
        note = self.dir / "Été 1.pdf"
        note.write_bytes(b"12345")
        broken = self.add(CF_DIB=b"abime")
        file = self.add(CF_HDROP=hdrop(note))
        image = self.add(PNG=png_bytes(size=(40, 30)))
        text = self.add("\n  un   deux \n\ntrois\nquatre", CF_UNICODETEXT="x".encode("utf-16-le"))
        items = self.get("/ditto/list").json["items"]
        self.assertEqual(items[0], {"id": text, "kind": "text", "title": "un deux", "more": "trois quatre"})
        self.assertEqual(Image.open(io.BytesIO(base64.b64decode(items[1].pop("thumb")))).size, (128, 128))
        self.assertEqual(items[1], {"id": image, "kind": "image", "title": "", "more": "", "width": 40, "height": 30})
        self.assertEqual(items[2], {"id": file, "kind": "file", "title": "Été 1.pdf", "more": "", "count": 1, "size": 5})
        self.assertEqual(items[3], {"id": broken, "kind": "image", "title": "", "more": ""})
        self.assertEqual(len(self.get("/ditto/list?limit=1").json["items"]), 1)

    def test_raw(self):
        note = self.dir / "Été 1.pdf"
        note.write_bytes(b"12345")
        png = png_bytes()
        for formats, kind, name, data in (({"CF_UNICODETEXT": "Été\r\n👋\0".encode("utf-16-le")}, "text", "", "Été\n👋".encode()),
                                          ({"PNG": png}, "image", "", png), ({"CF_HDROP": hdrop(note)}, "file", quote("Été 1.pdf"), b"12345")):
            response = self.get(f"/ditto/raw/{self.add(**formats)}")
            self.assertEqual((response.headers["X-Kind"], response.headers["X-Filename"], response.data), (kind, name, data))
        self.get("/ditto/raw/99", 410)

    # ---- iPhone -> PC
    def test_receive_text(self):
        self.post(type=" Text ", content="ligne 1\nligne 2 👋")
        self.assertEqual(read_clipboard(win32clipboard.CF_UNICODETEXT), "ligne 1\r\nligne 2 👋")

    def test_receive_digits_only(self):
        for number in ("0612345678", "+33612345678", "12", "１２"):
            self.post(type="text", content=number)
            self.assertEqual(read_clipboard(win32clipboard.CF_UNICODETEXT), number)

    def test_text_coming_back_from_the_phone_is_ignored(self):
        self.add(CF_UNICODETEXT="du PC\r\n!".encode("utf-16-le"))
        self.get("/ditto/latest")
        server.write_clipboard(server.text_formats("autre"))
        self.assertEqual(self.post(type="text", content="du PC\n!"), "Déjà sur le PC")
        self.assertEqual(read_clipboard(win32clipboard.CF_UNICODETEXT), "autre")

    def test_receive_image(self):
        for _ in range(2):  # même nom deux fois : rien n'est écrasé
            self.post(type="image", content=b64(png_bytes()), filename="photo.png")
        self.assertEqual(sorted(p.name for p in server.SAVE_DIR.iterdir()), ["photo (2).png", "photo.png"])
        self.assertEqual(ImageGrab.grabclipboard().convert("RGB").getpixel((0, 0)), (255, 0, 0))
        self.assertEqual(read_clipboard(win32clipboard.RegisterClipboardFormat("PNG"))[:4], b"\x89PNG")

    def test_unreadable_image_is_kept_as_a_file(self):
        self.assertIn("Fichier copié", self.post(type="image", content=b64(b"HEIC ?"), filename="IMG_1.HEIC"))
        self.assertEqual(read_clipboard(win32clipboard.CF_HDROP), (str(server.SAVE_DIR / "IMG_1.HEIC"),))

    def test_receive_file_stays_in_the_folder(self):
        for name in (r"..\..\evil.txt", "../../evil.txt", "C:evil.txt", "CON.txt", "..", "a\0b?.txt"):
            self.post(type="file", content=b64(b"x"), filename=name)
        self.assertEqual(len(list(server.SAVE_DIR.iterdir())), 6)
        self.assertFalse((self.dir / "evil.txt").exists())

    def send_file(self, data, name=None, status=200, **headers):
        if name is not None:
            headers["X-Filename"] = quote(name)
        response = self.client.post("/ditto/file", data=data, headers={**AUTH, **headers})
        self.assertEqual(response.status_code, status, response.get_data(as_text=True))
        return response.get_data(as_text=True)

    def test_receive_raw_file(self):
        big = os.urandom(server.app.config["MAX_CONTENT_LENGTH"] + 1)  # plus gros que la limite des envois JSON
        self.send_file(big, "Été n°1.zip")
        target = server.SAVE_DIR / "Été n°1.zip"
        self.assertEqual(target.read_bytes(), big)
        self.assertEqual(read_clipboard(win32clipboard.CF_HDROP), (str(target),))
        self.assertIn("evil.txt", self.send_file(b"x", "../../evil.txt"))
        self.assertFalse((self.dir / "evil.txt").exists())
        self.assertIn(".pdf", self.send_file(b"x", **{"Content-Type": "application/pdf"}))

    def test_receive_raw_image(self):
        self.assertIn("Image copiée", self.send_file(png_bytes(), "photo.png"))
        self.assertEqual(ImageGrab.grabclipboard().convert("RGB").getpixel((0, 0)), (255, 0, 0))
        self.assertIn("Fichier copié", self.send_file(b"HEIC ?", "IMG_2.HEIC"))

    def test_bad_raw_files_leave_nothing_behind(self):
        self.send_file(b"", "vide.txt", 400)
        original, server.MAX_UPLOAD_BYTES = server.MAX_UPLOAD_BYTES, 10
        self.addCleanup(setattr, server, "MAX_UPLOAD_BYTES", original)
        self.send_file(b"x" * 11, "gros.bin", 413)
        self.assertEqual(list(server.SAVE_DIR.iterdir()), [])
        self.assertEqual(self.client.post("/ditto/file", data=b"x").status_code, 401)

    def test_port_is_not_shared(self):
        first = server.open_port(0)
        self.addCleanup(first.close)
        port = first.getsockname()[1]
        self.assertIsNone(server.open_port(port))
        with socket.socket() as other, self.assertRaises(OSError):  # même un programme qui accepte de partager
            other.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            other.bind(("0.0.0.0", port))

    # ---- statistiques
    def test_stats(self):
        self.add(CF_UNICODETEXT="du PC".encode("utf-16-le"))
        self.post(type="text", content="é")
        self.send_file(png_bytes(), "a.png")
        self.send_file(b"12345", "secret.zip")
        self.get("/ditto/latest")
        self.post(type="text", content="du PC")  # déjà sur le PC : pas compté
        self.post(400, type="video", content="x")
        self.client.get("/ditto/latest")
        result = self.get("/ditto/stats").json
        expected = {"text": 1, "image": 1, "file": 1, "bytes": 2 + len(png_bytes()) + 5, "sent": 1, "refused": 1, "errors": 1}
        self.assertEqual((result["today"], result["week"], result["last"]["kind"]), (expected, expected, "file"))
        saved = (self.dir / "stats.json").read_text()
        self.assertFalse("secret" in saved or "a.png" in saved)

        again = server.Stats(self.dir / "stats.json")  # après un redémarrage
        self.assertEqual(again.summary()["today"], expected)
        again.days["2000-01-01"] = {"text": 9}
        again.days[(date.today() - timedelta(days=3)).isoformat()] = {"text": 2}
        again.add("text", 1)
        self.assertNotIn("2000-01-01", again.days)
        self.assertEqual((again.since(1)["text"], again.since(7)["text"]), (2, 4))

    def test_damaged_stats_start_again(self):
        for damaged in ("", "[]", '{"days": 3, "last": null}'):
            (self.dir / "stats.json").write_text(damaged)
            self.assertEqual(server.Stats(self.dir / "stats.json").summary()["today"]["text"], 0)

    def test_bad_requests(self):
        self.assertEqual(self.client.post("/ditto", data="x", headers=AUTH).status_code, 400)
        self.post(400, type="text")
        self.post(400, type="video", content="x")
        self.post(400, type="file", content="pas du base64 !")


if __name__ == "__main__":
    unittest.main()
