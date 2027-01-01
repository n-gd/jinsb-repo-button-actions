"""Garde le serveur en marche, sans fenêtre : le relance s'il s'arrête. Lancé par la tâche créée par demarrage.ps1.

Le serveur tourne avec python.exe et non pythonw.exe : c'est python.exe que le pare-feu Windows a autorisé.
"""
import subprocess
import sys
import time
from pathlib import Path

import win32api
import win32job

HERE = Path(__file__).resolve().parent
PYTHON = Path(sys.executable).with_name("python.exe")

# Windows ferme ce groupe avec le lanceur : arrêter la tâche arrête donc aussi le serveur.
job = win32job.CreateJobObject(None, "")
limits = win32job.QueryInformationJobObject(job, win32job.JobObjectExtendedLimitInformation)
limits["BasicLimitInformation"]["LimitFlags"] |= win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
win32job.SetInformationJobObject(job, win32job.JobObjectExtendedLimitInformation, limits)
win32job.AssignProcessToJobObject(job, win32api.GetCurrentProcess())

while True:
    subprocess.run([PYTHON, HERE / "ditto_server.py"], cwd=HERE, creationflags=subprocess.CREATE_NO_WINDOW)
    time.sleep(10)  # aussi le délai de reprise si le port est encore pris par un serveur lancé à la main
