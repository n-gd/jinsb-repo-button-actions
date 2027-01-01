const assert = require("assert"), { obj, load } = require("./fake.js");
const ROOT = "/var/mobile/Containers/Data/Application", FILE = "%2FSystem%2FLibrary%2FFonts%2FCore%2FADTNumeric%2Ettc", OUT = ROOT + "/JINSB/Documents/ADTNumeric-original.ttc";
function phone(backup, { there = [], ok = true, jinsb = true } = {}) {
  const copies = [], homes = [...Array(40).keys()].map(String); homes.splice(7, 0, "F0NT"); if (jinsb) homes.splice(23, 0, "JINSB"); const dir = ROOT + "/F0NT/Library/Application Support/FontBackup";
  const manager = obj("files", { "contentsOfDirectoryAtPath:error:": d => d === ROOT ? homes : !backup ? null : d === dir ? ["24A446"] : d === dir + "/24A446" ? backup : null,
    "fileExistsAtPath:": p => there.includes(p) || /^.*\/JINSB\/Documents\/(Fonts|Keyboard)$/.test(p) || !!backup && p === dir, "copyItemAtPath:toPath:error:": (a, b) => { copies.push([a, b]); return ok; } });
  const w = load("com.ngd.clockfontexport", { classes: { NSFileManager: { defaultManager: () => manager } } }); w.run();
  return { copies, from: dir + "/24A446/" + FILE, said: t => w.logs.some(l => l.includes(t)) };
}
let p = phone(["other", FILE + ".part", FILE]); assert.deepEqual(p.copies, [[p.from, OUT]]); assert(p.said("DONE") && p.said("24A446"));
p = phone([FILE], { there: [OUT] }); assert.deepEqual(p.copies, []); assert(p.said("already there"));
assert(phone([FILE], { ok: false }).said("the copy failed")); assert(phone(["other"]).said("no backup of the clock font")); assert(phone(null).said("were not found"));
assert(phone([FILE], { jinsb: false }).said("jinsb's folder was not found"));
console.log("ClockFontExport passed");
