"""Icône près de l'horloge : garde le serveur en marche, montre son état et, d'un clic, les statistiques.

Lancé à l'ouverture de session par la tâche que crée demarrage.ps1. Vert : en marche ; bleu : quelque chose vient
d'arriver ; gris : arrêté. Le serveur tourne avec python.exe et non pythonw.exe, car c'est lui que le pare-feu autorise.
"""
import ctypes
import json
import os
import queue
import socket
import subprocess
import sys
import threading
import time
import tkinter as tk
import urllib.request
from pathlib import Path

import pystray
import win32api
import win32job
from PIL import Image, ImageDraw

from ditto_server import PORT, PORT_TAKEN, SAVE_DIR, load_token

HERE = Path(__file__).resolve().parent
LOG_FILE = HERE / "ditto.log"
ADDRESS = f"http://{socket.gethostname()}.local:{PORT}"
COLORS = {"on": "#2ea043", "new": "#2f81f7", "starting": "#d29922", "off": "#8b949e"}
LABELS = {"on": "En marche", "new": "En marche", "starting": "Démarrage…", "off": "Arrêté"}
KINDS = {"text": "texte", "image": "image", "file": "fichier"}
ROWS = (("text", "Textes"), ("image", "Images"), ("file", "Fichiers"), ("bytes", "Volume reçu"),
        ("sent", "Envoyés à l'iPhone"), ("refused", "Refusés (mauvais jeton)"), ("errors", "Erreurs"))


# ---------------------------------------------------------------- textes

def size_text(size):
    for unit in ("o", "Ko", "Mo"):
        if size < 1000:
            return f"{size:.0f} {unit}"
        size /= 1000
    return f"{size:.1f} Go".replace(".", ",")


def duration_text(seconds):
    minutes = int(max(seconds, 0) // 60)
    if minutes < 1:
        return "moins d'une minute"
    if minutes < 60:
        return f"{minutes} min"
    if minutes < 48 * 60:
        return f"{minutes // 60} h"
    return f"{minutes // (24 * 60)} jours"


def last_text(stats):
    last = stats and stats["last"]
    return f"Dernier reçu : {KINDS[last['kind']]}, il y a {duration_text(time.time() - last['time'])}" if last else "Rien reçu pour l'instant"


# ---------------------------------------------------------------- serveur

class Server:
    """Lance le serveur, le relance s'il s'arrête, et lui demande son état toutes les deux secondes."""

    def __init__(self):
        self.process, self.stats, self.state, self.port_taken = None, None, "starting", False
        self.began, self.new_until, self.wake, self.stopping = time.time(), 0, threading.Event(), False
        self.token = load_token()
        # Windows ferme ce groupe avec ce programme : arrêter la tâche arrête donc aussi le serveur.
        self.job = win32job.CreateJobObject(None, "")
        limits = win32job.QueryInformationJobObject(self.job, win32job.JobObjectExtendedLimitInformation)
        limits["BasicLimitInformation"]["LimitFlags"] |= win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        win32job.SetInformationJobObject(self.job, win32job.JobObjectExtendedLimitInformation, limits)
        win32job.AssignProcessToJobObject(self.job, win32api.GetCurrentProcess())
        for work in (self.keep_running, self.watch):
            threading.Thread(target=work, daemon=True).start()

    def keep_running(self):
        python = Path(sys.executable).with_name("python.exe")
        while not self.stopping:
            self.process = subprocess.Popen([python, HERE / "ditto_server.py"], cwd=HERE, creationflags=subprocess.CREATE_NO_WINDOW)
            self.port_taken = self.process.wait() == PORT_TAKEN
            self.wake.wait(5)
            self.wake.clear()

    def restart(self):
        self.began, self.state, self.stats = time.time(), "starting", None
        self.wake.set()
        if self.process:
            self.process.terminate()

    def stop(self):
        self.stopping = True
        if self.process:
            self.process.terminate()

    def watch(self):
        request = urllib.request.Request(f"http://127.0.0.1:{PORT}/ditto/stats", headers={"Authorization": f"Bearer {self.token}"})
        direct = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        while True:
            try:
                with direct.open(request, timeout=3) as response:
                    stats = json.load(response)
                before = self.stats
                if before and stats["last"] and stats["last"] != before["last"]:
                    self.new_until = time.time() + 4
                self.stats, self.state, self.port_taken = stats, "on", False
            except (OSError, ValueError):
                self.state = "starting" if time.time() - self.began < 20 and not self.port_taken else "off"
            time.sleep(2)

    def problem(self):
        return "Un autre serveur occupe le port : ferme-le" if self.port_taken else "Le serveur ne répond pas"

    def shown_state(self):
        return "new" if self.state == "on" and time.time() < self.new_until else self.state


# ---------------------------------------------------------------- fenêtre de statistiques

class Panel:
    BACK, LINE, TEXT, SOFT = "#202020", "#3a3a3a", "#ffffff", "#b4b4b4"

    def __init__(self, root, server, actions):
        self.server, self.hidden_at, self.scale = server, 0, root.winfo_fpixels("1i") / 96
        self.window = tk.Toplevel(root, bg=self.LINE)
        self.window.withdraw()
        self.window.overrideredirect(True)
        self.window.attributes("-topmost", True)
        self.window.bind("<Escape>", lambda _: self.hide())
        self.window.bind("<FocusOut>", lambda _: self.hide())
        px = lambda n: round(n * self.scale)
        body = tk.Frame(self.window, bg=self.BACK, padx=px(12), pady=px(9))
        body.pack(padx=1, pady=1)
        body.columnconfigure(0, weight=1, minsize=px(150))

        def label(row, column, text="", size=9, color=self.TEXT, bold=False, pady=1, sticky="w", span=1):
            widget = tk.Label(body, text=text, bg=self.BACK, fg=color, font=("Segoe UI", size, "bold" if bold else "normal"))
            widget.grid(row=row, column=column, columnspan=span, sticky=sticky, pady=px(pady), padx=(px(14) if column else 0, 0))
            return widget

        self.title = label(0, 0, size=12, bold=True, pady=0, span=3)
        self.last = label(1, 0, color=self.SOFT, pady=1, span=3)
        tk.Frame(body, bg=self.LINE, height=1).grid(row=2, column=0, columnspan=3, sticky="ew", pady=px(6))
        label(3, 1, "Aujourd'hui", 8, self.SOFT, sticky="e")
        label(3, 2, "7 jours", 8, self.SOFT, sticky="e")
        self.cells = {}
        for row, (key, name) in enumerate(ROWS, 4):
            label(row, 0, name)
            self.cells[key] = [label(row, column, sticky="e", bold=True) for column in (1, 2)]
        end = 4 + len(ROWS)
        tk.Frame(body, bg=self.LINE, height=1).grid(row=end, column=0, columnspan=3, sticky="ew", pady=px(6))
        label(end + 1, 0, ADDRESS, 8, self.SOFT, pady=0, span=3)
        bar = tk.Frame(body, bg=self.BACK)
        bar.grid(row=end + 2, column=0, columnspan=3, sticky="ew", pady=(px(8), 0))

        def button(text, action, n):
            widget = tk.Button(bar, text=text, command=action, bg=self.LINE, fg=self.TEXT, activebackground="#4a4a4a",
                               activeforeground=self.TEXT, relief="flat", bd=0, font=("Segoe UI", 8), cursor="hand2",
                               padx=px(6), pady=px(4))
            widget.grid(row=0, column=n, sticky="ew", padx=(0 if n == 0 else px(4), 0))
            bar.columnconfigure(n, weight=1)
            return widget

        for n, (text, key) in enumerate((("Journal", "log"), ("Fichiers", "drops"), ("Redémarrer", "restart"), ("Quitter", "quit"))):
            button(text, actions[key], n)

    def refresh(self):
        stats, state = self.server.stats if self.server.state == "on" else None, self.server.state
        since = f" depuis {duration_text(time.time() - stats['started'])}" if stats else ""
        self.title.config(text=f"●  {LABELS[state]}{since}", fg=COLORS[state])
        self.last.config(text=last_text(stats) if stats else self.server.problem())
        for key, cells in self.cells.items():
            for cell, period in zip(cells, ("today", "week")):
                value = stats[period][key] if stats else None
                cell.config(text="–" if value is None else size_text(value) if key == "bytes" else str(value),
                            fg="#ff7b72" if value and key in ("refused", "errors") else self.TEXT)

    def toggle(self):
        if self.window.winfo_viewable() or time.time() - self.hidden_at < .4:  # le clic sur l'icône vient de la fermer
            return self.hide()
        self.refresh()
        self.window.update_idletasks()
        monitor = win32api.MonitorFromPoint(win32api.GetCursorPos(), 2)
        _, _, right, bottom = win32api.GetMonitorInfo(monitor)["Work"]
        gap = round(12 * self.scale)
        self.window.geometry(f"+{right - self.window.winfo_reqwidth() - gap}+{bottom - self.window.winfo_reqheight() - gap}")
        self.window.deiconify()
        self.window.lift()
        self.window.focus_force()

    def hide(self):
        if self.window.winfo_viewable():
            self.hidden_at = time.time()
            self.window.withdraw()


# ---------------------------------------------------------------- icône

def draw_icon(color):
    image = Image.new("RGBA", (256, 256))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((8, 8, 248, 248), 56, fill=color)
    draw.rounded_rectangle((68, 60, 188, 208), 16, outline="white", width=18)
    draw.rounded_rectangle((98, 40, 158, 82), 12, fill="white")
    for y in (118, 156):
        draw.line((98, y, 158, y), fill="white", width=14)
    return image.resize((64, 64), Image.LANCZOS)


def open_drops():
    SAVE_DIR.mkdir(parents=True, exist_ok=True)
    os.startfile(SAVE_DIR)


class Tray:
    def __init__(self):
        ctypes.windll.shcore.SetProcessDpiAwareness(1)
        self.root = tk.Tk()
        self.root.withdraw()
        self.server = Server()
        actions = {"log": lambda: os.startfile(LOG_FILE) if LOG_FILE.exists() else None,
                   "drops": open_drops, "restart": self.server.restart, "quit": self.quit}
        self.panel = Panel(self.root, self.server, actions)
        self.icons = {state: draw_icon(color) for state, color in COLORS.items()}
        self.clicks, self.shown = queue.SimpleQueue(), None
        # pystray vit dans son propre fil : ce qu'on y choisit est fait dans celui de la fenêtre.
        item = lambda text, action, **more: pystray.MenuItem(text, lambda *_: self.clicks.put(action), **more)
        self.icon = pystray.Icon("ditto-iphone", self.icons["starting"], "Ditto iPhone", pystray.Menu(
            item("Statistiques", self.panel.toggle, default=True),
            pystray.Menu.SEPARATOR,
            item("Fichiers reçus", open_drops),
            item("Journal", lambda: os.startfile(LOG_FILE)),
            item("Redémarrer le serveur", self.server.restart),
            pystray.Menu.SEPARATOR,
            item("Quitter", self.quit)))

    def tick(self):
        while not self.clicks.empty():
            try:
                self.clicks.get()()
            except OSError:  # fichier pas encore créé
                pass
            if self.server.stopping:
                return
        state = self.server.shown_state()
        text = f"Ditto iPhone : {LABELS[state].lower()}\n{self.server.problem() if state == 'off' else last_text(self.server.stats)}"
        if (state, text) != self.shown:
            if not self.shown or self.shown[0] != state:
                self.icon.icon = self.icons[state]
            self.icon.title = text
            self.shown = (state, text)
        if self.panel.window.winfo_viewable():
            self.panel.refresh()
        self.root.after(200, self.tick)

    def quit(self):
        self.server.stop()
        self.icon.stop()
        self.root.destroy()

    def run(self):
        self.icon.run_detached()
        self.root.after(200, self.tick)
        self.root.mainloop()


if __name__ == "__main__":
    Tray().run()
