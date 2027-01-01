"""PC Battery : envoie la batterie de ce PC dans un Gist GitHub, que le tweak « PC Battery » lit sur l'iPhone.

    python battery.pyw             installe (ou met à jour) et démarre, puis à chaque ouverture de session
    python battery.pyw --remove    arrête et retire tout, sauf le Gist

Rien à installer en plus de Python. Un envoi part quand le niveau ou la charge change, et sinon toutes les 30 minutes,
pour que l'iPhone sache que le PC est allumé.
"""
import ctypes
import json
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
CONFIG = BASE_DIR / "config.json"
LOG = BASE_DIR / "battery.log"
API = "https://api.github.com/gists"
FILE = "battery.json"
TOKEN_PAGE = "https://github.com/settings/tokens/new?scopes=gist&description=PC%20Battery"
RUN_KEY, RUN_NAME = r"Software\Microsoft\Windows\CurrentVersion\Run", "PC Battery"
LOOK, CALM, ALIVE, RETRY = 10, 60, 1800, 60  # secondes : lecture, entre deux envois de niveau, signe de vie, après un échec
LOCK_PORT = 52243  # réservé sur ce PC seulement : un seul exemplaire à la fois


class PowerStatus(ctypes.Structure):
    """SYSTEM_POWER_STATUS de Windows."""
    _fields_ = [("line", ctypes.c_ubyte), ("flag", ctypes.c_ubyte), ("percent", ctypes.c_ubyte), ("saver", ctypes.c_ubyte),
                ("left", ctypes.c_uint32), ("full", ctypes.c_uint32)]


def read_battery():
    """(niveau en %, branché), ou None sans batterie."""
    status = PowerStatus()
    if not ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(status)):
        return None
    if status.flag & 128 or status.percent > 100:  # pas de batterie (128) ou inconnu (255)
        return None
    return status.percent, status.line == 1


def call(method, url, token, body):
    request = urllib.request.Request(url, json.dumps(body).encode(), method=method, headers={
        "Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json", "User-Agent": "pc-battery"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response)


def files(battery):
    level, charging = battery
    return {FILE: {"content": json.dumps({"level": level, "charging": charging, "time": int(time.time())})}}


def log(text):
    if LOG.exists() and LOG.stat().st_size > 200_000:
        LOG.write_text("", encoding="utf-8")
    with LOG.open("a", encoding="utf-8") as file:
        file.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {text}\n")


def load_config():
    try:
        return json.loads(CONFIG.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


class Sender:
    """Décide quand envoyer."""
    def __init__(self, config):
        self.config, self.sent, self.sent_at, self.wait_until, self.failed = config, None, 0, 0, None

    def due(self, battery, now):
        if battery is None or now < self.wait_until:
            return False
        if self.sent is None or battery[1] != self.sent[1] or now - self.sent_at >= ALIVE:
            return True
        return battery[0] != self.sent[0] and now - self.sent_at >= CALM

    def step(self, battery, now):
        if not self.due(battery, now):
            return
        try:
            call("PATCH", f"{API}/{self.config['gist']}", self.config["token"], {"files": files(battery)})
        except (OSError, ValueError) as error:  # URLError et HTTPError en font partie : hors ligne, jeton expiré…
            self.wait_until = now + RETRY
            if str(error) != self.failed:
                self.failed = str(error)
                log(f"Pas envoyé : {error}")
            return
        if self.failed:
            log("Envois repris")
        self.sent, self.sent_at, self.failed = battery, now, None


def lock():
    """L'ancien exemplaire s'arrête dès que la configuration change : on lui laisse le temps."""
    for _ in range(LOOK * 3):
        listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            listener.bind(("127.0.0.1", LOCK_PORT))
            return listener
        except OSError:
            listener.close()
            time.sleep(1)
    return None


def run():
    config = load_config()
    held = config and lock()
    if not held:
        return
    log("Démarré")
    sender = Sender(config)
    while load_config() == config:  # retiré ou installé de nouveau : cet exemplaire s'arrête
        try:
            sender.step(read_battery(), time.time())
        except Exception as error:  # jamais d'arrêt silencieux
            log(f"Erreur : {error!r}")
            time.sleep(RETRY)
        time.sleep(LOOK)
    held.close()


def make_config(battery):
    """Garde le jeton et le Gist s'ils marchent encore, pour que l'adresse ne change pas."""
    old = load_config()
    if old:
        try:
            call("PATCH", f"{API}/{old['gist']}", old["token"], {"files": files(battery)})
            return {**old, "installed": time.time()}
        except (OSError, ValueError, KeyError) as error:
            print(f"L'ancien réglage ne marche plus ({error}), on recommence.")
    print("Une page GitHub s'ouvre. En bas, clique « Generate token », puis copie le jeton (ghp_…).")
    print(f"Si elle ne s'ouvre pas : {TOKEN_PAGE}\n")
    webbrowser.open(TOKEN_PAGE)
    token = input("Colle le jeton ici puis Entrée : ").strip()
    try:
        gist = call("POST", API, token, {"description": "PC Battery", "public": False, "files": files(battery)})
    except urllib.error.HTTPError as error:
        sys.exit(f"GitHub refuse ce jeton ({error.code}). Il lui faut la case « gist ».")
    except OSError as error:
        sys.exit(f"GitHub ne répond pas : {error}")
    return {"token": token, "gist": gist["id"], "installed": time.time(),
            "address": f"https://gist.githubusercontent.com/{gist['owner']['login']}/{gist['id']}/raw/{FILE}"}


def install():
    import winreg
    battery = read_battery()
    if not battery:
        sys.exit("Windows ne trouve pas de batterie dans ce PC.")
    config = make_config(battery)
    CONFIG.write_text(json.dumps(config, indent=1), encoding="utf-8")
    command = [str(Path(sys.executable).with_name("pythonw.exe")), str(Path(__file__).resolve()), "--run"]
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
        winreg.SetValueEx(key, RUN_NAME, 0, winreg.REG_SZ, subprocess.list2cmdline(command))
    subprocess.Popen(command, cwd=BASE_DIR, close_fds=True)
    try:
        subprocess.run("clip", input=config["address"], text=True, check=True, shell=True)
        copied = " (déjà copiée)"
    except (OSError, subprocess.SubprocessError):
        copied = ""
    print(f"\nC'est prêt : {battery[0]} %, {'branché' if battery[1] else 'sur batterie'}.")
    print(f"Adresse à mettre dans PC Battery sur l'iPhone{copied} :\n{config['address']}")


def remove():
    import winreg
    config = load_config()
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as key:
            winreg.DeleteValue(key, RUN_NAME)
    except FileNotFoundError:
        pass
    CONFIG.unlink(missing_ok=True)
    print("Retiré. Le script s'arrête dans quelques secondes.")
    if config:
        print(f"Le Gist reste, supprime-le si tu veux : https://gist.github.com/{config['gist']}")


if __name__ == "__main__":
    {"--run": run, "--remove": remove}.get(sys.argv[1] if len(sys.argv) > 1 else "", install)()
