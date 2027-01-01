// Clock Font Export for jinsb, iOS 27. F0nt keeps the fonts it replaces in Library/Application Support/FontBackup/<build>,
// named after their path. This copies the clock font to jinsb's Documents, as the Files app does not show F0nt's. Nothing
// else is touched.

const ROOT = "/var/mobile/Containers/Data/Application", FONT = "ADTNumeric", NAME = FONT + "-original.ttc";
const files = cls("NSFileManager").defaultManager();
const list = dir => { const found = files.call("contentsOfDirectoryAtPath:error:", dir, 0); return Array.isArray(found) ? found : []; };
const exists = path => !!files.call("fileExistsAtPath:", path);

const homes = list(ROOT); let backups = null, mine = null;       // F0nt's backups, and jinsb's Documents with its Fonts and Keyboard folders
function finish() {
  if (!backups) return log("F0nt's backups were not found");
  if (!mine) return log("jinsb's folder was not found");
  const to = mine + "/" + NAME;
  if (exists(to)) return log("already there: Files, On My iPhone, jinsb,", NAME);
  for (const build of list(backups)) {
    const file = list(backups + "/" + build).find(f => f.includes(FONT) && !f.endsWith(".part"));
    if (!file) continue;
    const done = files.call("copyItemAtPath:toPath:error:", backups + "/" + build + "/" + file, to, 0);
    return log(done ? "DONE: in Files, On My iPhone, jinsb, " + NAME + " (iOS build " + build + ")" : "the copy failed");
  }
  log("F0nt has no backup of the clock font yet: apply a font once, then Inject again");
}
// A few folders at a time, so that SpringBoard is never held up
function search() {
  for (let n = 0; n < 10; n++) {
    const home = homes.pop();
    if (!home || backups && mine) return finish();
    const base = ROOT + "/" + home;
    if (exists(base + "/Library/Application Support/FontBackup")) backups = base + "/Library/Application Support/FontBackup";
    if (exists(base + "/Documents/Fonts") && exists(base + "/Documents/Keyboard")) mine = base + "/Documents";
  }
  after(0.05, search);
}
log("looking through", homes.length, "apps");
after(1, search);
