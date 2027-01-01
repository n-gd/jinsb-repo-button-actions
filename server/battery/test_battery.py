"""Tests : python -m unittest -v   (marchent aussi hors de Windows)"""
import importlib.machinery
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

loader = importlib.machinery.SourceFileLoader("battery", str(Path(__file__).with_name("battery.pyw")))
battery = importlib.util.module_from_spec(importlib.util.spec_from_loader("battery", loader))
loader.exec_module(battery)
GIST = {"id": "abc", "owner": {"login": "moi"}}


class BatteryTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        for name, file in (("CONFIG", "config.json"), ("LOG", "battery.log")):
            self.patch(battery, name, Path(temp.name) / file)
        self.calls = []
        self.error = None
        self.patch(battery, "call", self.call)
        self.winreg = mock.MagicMock()
        patcher = mock.patch.dict("sys.modules", winreg=self.winreg)
        patcher.start()
        self.addCleanup(patcher.stop)

    def patch(self, *args, **options):
        patcher = mock.patch.object(*args, **options)
        self.addCleanup(patcher.stop)
        return patcher.start()

    def call(self, method, url, token, body):
        self.calls.append((method, url, token, json.loads(body["files"]["battery.json"]["content"])))
        if self.error:
            raise self.error
        return GIST

    def test_windows(self):
        for line, flag, percent, expected in ((0, 1, 80, (80, False)), (1, 8, 100, (100, True)), (1, 128, 255, None), (255, 255, 255, None)):
            def fill(reference):
                status = reference._obj
                status.line, status.flag, status.percent = line, flag, percent
                return 1
            windll = mock.Mock()
            windll.kernel32.GetSystemPowerStatus.side_effect = fill
            with mock.patch.object(battery.ctypes, "windll", windll, create=True):
                self.assertEqual(battery.read_battery(), expected)

    def test_sends_only_changes(self):
        sender = battery.Sender({"gist": "abc", "token": "t"})
        steps = ((0, (80, False), 1), (10, (80, False), 1), (20, (79, False), 1), (60, (79, False), 2), (70, (79, True), 3),
                 (1000, (79, True), 3), (1870, (79, True), 4), (1880, None, 4))
        for now, state, count in steps:
            sender.step(state, 1e9 + now)
            self.assertEqual(len(self.calls), count, now)
        self.assertEqual(self.calls[0][:3], ("PATCH", "https://api.github.com/gists/abc", "t"))
        self.assertEqual({k: self.calls[2][3][k] for k in ("level", "charging")}, {"level": 79, "charging": True})

    def test_offline_then_back(self):
        sender = battery.Sender({"gist": "abc", "token": "t"})
        self.error = OSError("hors ligne")
        for now in (0, 10, 60, 120):
            sender.step((50, True), 1e9 + now)
        self.assertEqual(len(self.calls), 3)
        self.error = None
        sender.step((50, True), 1e9 + 180)
        self.assertEqual(sender.sent, (50, True))
        self.assertEqual(battery.LOG.read_text(encoding="utf-8").count("Pas envoyé"), 1)

    def install(self):
        self.patch(battery, "read_battery", return_value=(76, True))
        self.patch(battery.webbrowser, "open")
        self.patch(battery.subprocess, "Popen")
        self.patch(battery.subprocess, "run")
        with mock.patch("builtins.input", return_value=" ghp_x ") as asked, mock.patch("builtins.print"):
            battery.install()
        return asked.called

    def test_install_twice_then_remove(self):
        self.assertTrue(self.install())
        first = battery.load_config()
        self.assertEqual(first["address"], "https://gist.githubusercontent.com/moi/abc/raw/battery.json")
        self.assertEqual(first["token"], "ghp_x")
        self.assertIn("--run", self.winreg.SetValueEx.call_args[0][4])
        self.assertFalse(self.install())
        second = battery.load_config()
        self.assertEqual(second["address"], first["address"])
        self.assertNotEqual(second, first)  # l'ancien exemplaire le voit et s'arrête
        with mock.patch("builtins.print"):
            battery.remove()
        self.assertIsNone(battery.load_config())

    def test_runs_until_removed(self):
        battery.CONFIG.write_text('{"gist": "abc", "token": "t"}')
        self.patch(battery, "lock", return_value=mock.Mock())
        self.patch(battery, "read_battery", return_value=(5, False))
        naps = []

        def sleep(seconds):
            naps.append(seconds)
            if len(naps) == 3:
                battery.CONFIG.unlink()
        self.patch(battery.time, "sleep", side_effect=sleep)
        battery.run()
        self.assertEqual((len(naps), len(self.calls)), (3, 1))


if __name__ == "__main__":
    unittest.main()
