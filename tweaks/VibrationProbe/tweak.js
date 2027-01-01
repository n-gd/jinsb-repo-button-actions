// Vibration Switch (test) for jinsb, iOS 27: Settings, Accessibility, Touch, Vibration.
// iOS sets it with a C function, _AXSSetVibrationDisabled, which scripts cannot call. It stores VibrationDisabled and
// posts a Darwin notification, so that the system reads it again. Its name is not public, so it is looked up in iOS.

const has = (obj, sel) => !!obj && !!obj.call("respondsToSelector:", sel);
const DOMAIN = "com.apple.Accessibility", KEY = "VibrationDisabled";

// ---- the setting ----
const defaults = cls("NSUserDefaults").alloc().call("initWithSuiteName:", DOMAIN);
const isOff = () => !!Number(defaults.call("objectForKey:", KEY) || 0);

// ---- the notification ----
// Until the name is found, the ones that fit iOS's usual pattern. Nothing listens to a wrong one.
let names = ["vibration.disabled", "vibration.disabled.status", "vibration.status", "vibrationdisabled.status", "cache.vibration.disabled", "cache.vibration", "cache.vibrationdisabled"].map(n => "com.apple.accessibility." + n);
let found = false;
const contacts = cls("NSBundle").call("bundleWithPath:", "/System/Library/Frameworks/Contacts.framework");
if (has(contacts, "load")) contacts.call("load");           // has the class below; SpringBoard normally has it loaded already
const wrapper = cls("CNChangeNotifierDarwinWrapper"), sender = wrapper && wrapper.new();
function tell() {
  if (!has(sender, "postNotification:")) { log("no way to post a notification"); return false; }
  names.forEach(n => sender.call("postNotification:", n));
  return true;
}

// ---- looking the name up in iOS's libraries, a piece at a time so that SpringBoard is never held up ----
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function encode(text) {
  let out = "";
  for (let i = 0; i < text.length; i += 3) {
    const a = text.charCodeAt(i), b = text.charCodeAt(i + 1) || 0, c = text.charCodeAt(i + 2) || 0, n = a << 16 | b << 8 | c;
    out += B64[n >> 18] + B64[n >> 12 & 63] + (i + 1 < text.length ? B64[n >> 6 & 63] : "=") + (i + 2 < text.length ? B64[n & 63] : "=");
  }
  return out;
}
function decode(b64) {
  let out = "", bits = 0, n = 0;
  for (const c of b64) { const v = B64.indexOf(c); if (v < 0) continue; n = (n << 6 | v) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; out += String.fromCharCode(n >> bits & 255); } }
  return out;
}
const bytes = text => cls("NSData").alloc().call("initWithBase64EncodedString:options:", encode(text), 0);
const PIECE = 32 * 1024 * 1024, AROUND = 300000, ANCHOR = "com.apple.accessibility.cache.alwaysshowvolume";
function search(data, text, from, to) {       // position or -1
  if (to - from < text.length) return -1;
  const [at, length] = data.call("rangeOfData:options:range:", bytes(text), 0, [from, to - from]);
  return length ? at : -1;
}
function readNames(data, size, anchor) {      // the strings about vibration near the anchor, in the same library
  const end = Math.min(size, anchor + AROUND), hits = new Set();
  for (let at = Math.max(0, anchor - AROUND), n = 0; n < 60; n++) {
    at = search(data, "ibration", at, end); if (at < 0) break;
    const from = Math.max(0, at - 90), part = decode(data.call("subdataWithRange:", [from, Math.min(size - from, 180)]).call("base64EncodedStringWithOptions:", 0));
    hits.add(part.slice(part.lastIndexOf("\0", at - from) + 1).split("\0")[0]);
    at += 8;
  }
  return [...hits];
}
function lookUp() {
  const manager = cls("NSFileManager").defaultManager(), files = [];
  for (const dir of ["/System/Cryptexes/OS/System/Library/Caches/com.apple.dyld", "/private/preboot/Cryptexes/OS/System/Library/Caches/com.apple.dyld", "/System/Library/Caches/com.apple.dyld"]) {
    const list = manager.call("contentsOfDirectoryAtPath:error:", dir, 0) || [];
    if (!files.length) list.filter(f => /^dyld_shared_cache_arm64e?(\.\d+)?(\.[a-z]+)?$/.test(f) && !/symbols|map|atlas/.test(f)).sort().forEach(f => files.push(dir + "/" + f));
  }
  log("looking in", files.length, "files of iOS, about a minute");
  const nextFile = () => {
    const path = files.shift();
    if (!path) return log("the name was not found, using the usual patterns");
    const data = cls("NSData").call("dataWithContentsOfFile:options:error:", path, 8, 0), size = data ? Number(data.length()) : 0;      // 8: mapped, not loaded
    let at = 0;
    const piece = () => {
      if (at >= size) return after(0.05, nextFile);
      const hit = search(data, ANCHOR, at, Math.min(size, at + PIECE + 64));
      if (hit < 0) { at += PIECE; return after(0.05, piece); }
      const strings = readNames(data, size, hit), real = strings.filter(s => /^com\.apple\./.test(s));
      log("FOUND:", strings.join(" | ") || "nothing about vibration");
      if (real.length) { names = real; found = true; } else after(0.05, nextFile);
    };
    piece();
  };
  nextFile();
}

// ---- the switch ----
let busy = false;
function apply() {
  const want = !!pref("off");
  if (busy || want === isOff()) return;
  busy = true;
  defaults.call("setObject:forKey:", want ? 1 : 0, KEY); defaults.call("synchronize");
  const told = tell();
  log("SET:", KEY, "is now", isOff() ? 1 : 0, told ? "and told iOS with " + (found ? "the real name" : "the usual patterns") : "");
  after(1, () => {
    const tap = cls("UIImpactFeedbackGenerator").alloc().call("initWithStyle:", 2); let n = 3;
    const once = () => { tap.call("impactOccurred"); if (--n) after(0.3, once); else { log("three taps:", want ? "you should feel nothing" : "you should feel them"); busy = false; after(0.1, apply); } };
    once();
  });
}
onPrefs(apply);

// ---- for the Control Center button: which buttons are simple switches ----
const seen = new Set();
hook("CCUIToggleModule", "contentViewControllerForContext:", (self, orig) => {
  const made = orig(), name = String(self.call("className"));
  if (!seen.has(name)) { seen.add(name); after(0.1, () => log("Control Center switch:", name)); }
  return made;
});
log("vibrations are", isOff() ? "off" : "on", "now");
after(1, lookUp);
