#!/usr/bin/env python3
"""Builds the jinsb source that phones download from tweaks/.  build.py [-o folder]  (default: public/)

"options": "ACTIONS" in a package.json becomes "None" plus the keys of `const ACTIONS` in that tweak's tweak.js,
minus the names in "without" and with those in "extra" after "None". A line `  // # Title` in the table becomes a heading
in the menu. jinsb has no sections and puts all notes at the end, so "kind": "section" becomes a row with the title and
its "help" under it.
"""
import argparse, hashlib, json, pathlib, re, shutil, sys

ROOT = pathlib.Path(__file__).resolve().parent
INDEX = ("id", "name", "version", "author", "description", "section", "only", "app")
KINDS = {"section", "switch", "slider", "text", "choice", "note"}


def dump(value):
    return json.dumps(value, ensure_ascii=False, indent=1)


def load(folder):
    package = json.loads((folder / "package.json").read_text())
    source = folder / package.pop("script", "tweak.js")          # two packages can share one script
    package["icon"], script = source.with_name("icon.png"), source.read_text()
    for key in ("id", "name", "version"):
        if not package.get(key):
            sys.exit(f"{folder.name}: package.json needs {key}")
    version = re.search(r'^const VERSION = "([^"]+)"', script, re.M)
    if version and version[1] != package["version"]:
        sys.exit(f"{folder.name}: tweak.js says {version[1]}, package.json says {package['version']}")
    for number, pref in enumerate(package.get("prefs", [])):
        if pref.get("kind") not in KINDS or (pref["kind"] not in ("note", "section") and not pref.get("key")):
            sys.exit(f"{folder.name}: bad setting {pref}")
        if isinstance(pref.get("options"), str):
            without = pref.pop("without", [])
            table = re.search(r"^const %s = \{\n(.*?)^\};" % pref["options"], script, re.M | re.S)
            names = [name or "— %s —" % title for name, title in re.findall(r'^  (?:"([^"]+)": |// # (.+)$)', table[1], re.M)]
            pref["options"] = ["None"] + pref.pop("extra", []) + [a for a in names if a not in without]
        if pref["kind"] == "section":
            pref.update(kind="choice", key=f"section{number}", default="·", options=["·"], title="\n".join(filter(None, ["━━  " + pref["title"], pref.pop("help", "")])))
    return package, script


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("-o", "--out", type=pathlib.Path, default=ROOT / "public")
    out = parser.parse_args().out
    shutil.rmtree(out, ignore_errors=True)
    for name in ("packages", "icons"):
        (out / name).mkdir(parents=True)
    repo = {**json.loads((ROOT / "source.json").read_text()), "icon": "icon.png", "packages": []}
    for package, script in sorted((load(p.parent) for p in ROOT.glob("tweaks/*/package.json")), key=lambda t: t[0]["name"]):
        entry = {key: package[key] for key in INDEX if key in package}
        data = dump({**entry, "prefs": package.get("prefs", []), "script": script}).encode()
        entry["file"] = f"packages/{package['id']}-{package['version']}.json"
        entry["sha256"] = hashlib.sha256(data).hexdigest()
        (out / entry["file"]).write_bytes(data)
        entry["icon"] = f"icons/{package['id']}.png"
        shutil.copyfile(package["icon"], out / entry["icon"])
        repo["packages"].append(entry)
    (out / "repo.json").write_text(dump(repo) + "\n")
    shutil.copyfile(ROOT / "icon.png", out / "icon.png")
    print(", ".join(f"{p['name']} {p['version']}" for p in repo["packages"]))


if __name__ == "__main__":
    main()
