// Vibration Probe for jinsb, iOS 27. Changes nothing: it logs what a Control Center button for
// Settings, Accessibility, Touch, Vibration would need. iOS sets it with a C function, which scripts cannot call.

const has = (obj, sel) => !!obj && !!obj.call("respondsToSelector:", sel);
const DOMAIN = "com.apple.Accessibility", ABOUT = /vibrat|haptic/i;
const settings = () => cls("NSUserDefaults").standardUserDefaults().call("persistentDomainForName:", DOMAIN) || {};
const text = v => { const t = typeof v === "object" ? "(" + (Array.isArray(v) ? "list" : "object") + ")" : String(v); return t.length > 60 ? t.slice(0, 60) + "..." : t; };

// The names of the settings that differ from the last look
let known = null;
function look() {
  const current = settings(), keys = Object.keys(current);
  if (!known) {
    log(keys.length, "accessibility settings. About vibration:", keys.filter(k => ABOUT.test(k)).map(k => k + " = " + text(current[k])).join(", ") || "none yet");
  } else {
    const changed = [...new Set([...keys, ...Object.keys(known)])].filter(k => text(known[k]) !== text(current[k]));
    log("CHANGED:", changed.map(k => k + ": " + text(known[k]) + " -> " + text(current[k])).join(", ") || "nothing");
  }
  known = current;
}

// Objective-C methods about it, and classes that can tell other processes about a change
function classes() {
  for (const name of ["AXSettings", "AXTouchAndReachability", "AXSpringBoardServer", "AXBackBoardServer", "AXUtilitiesClient"]) {
    const c = cls(name);
    if (!c) { log(name, "is not there"); continue; }
    const found = has(c, "_shortMethodDescription") ? String(c.call("_shortMethodDescription")).split("\n").filter(l => ABOUT.test(l)).map(l => l.trim()) : [];
    log(name + ":", found.slice(0, 12).join(" | ") || "nothing about vibration");
  }
  log("can post:", ["LACDarwinNotificationCenter", "BRDarwinNotifySender", "CLSDarwinNotificationCenter", "NTKDarwinNotificationCenter", "AXSettings"].filter(n => cls(n)).join(", ") || "none");
}

// Which Control Center buttons are simple switches
const seen = new Set();
hook("CCUIToggleModule", "contentViewControllerForContext:", (self, orig) => {
  const made = orig(), name = String(self.call("className"));
  if (!seen.has(name)) { seen.add(name); after(0.1, () => log("Control Center switch:", name)); }
  return made;
});

let front = null;
hook("SpringBoard", "frontDisplayDidChange:", (self, orig, display) => {
  orig();
  const id = has(display, "bundleIdentifier") ? display.bundleIdentifier() : null;
  if (front === "com.apple.Preferences" && id !== front) after(1, look);       // back from Settings
  front = id;
});

after(1, () => { look(); classes(); log("Now change Settings, Accessibility, Touch, Vibration, come back here, then open Control Center."); });
