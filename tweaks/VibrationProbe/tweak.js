// Vibration Switch (test) for jinsb, iOS 27: Settings, Accessibility, Touch, Vibration.
// iOS sets it with a C function, _AXSSetVibrationDisabled, which scripts cannot call. It stores VibrationDisabled and
// posts Darwin notifications, so that the system reads it again.

const has = (obj, sel) => !!obj && !!obj.call("respondsToSelector:", sel);
const DOMAIN = "com.apple.Accessibility", KEY = "VibrationDisabled";

// ---- the setting ----
const defaults = cls("NSUserDefaults").alloc().call("initWithSuiteName:", DOMAIN);
const isOff = () => !!Number(defaults.call("objectForKey:", KEY) || 0);

// ---- the notifications ----
// Found in iOS 27 on a phone. CACHE makes every process forget the value it has read, CHANGED makes them read it again.
// So CACHE has to arrive first, or they read the old value.
const CACHE = "com.apple.accessibility.cache.VibrationDisabled", CHANGED = ["com.apple.accessibility.vibration.disabled", "VibrationDisabledPreferenceDidChange"];
const posters = [];
for (const [framework, name, make, selector] of [["Contacts", "CNChangeNotifierDarwinWrapper", c => c.new(), "postNotification:"], ["ClassKit", "CLSDarwinNotificationCenter", c => c.defaultCenter(), "postNotificationName:"]]) {
  const bundle = cls("NSBundle").call("bundleWithPath:", "/System/Library/Frameworks/" + framework + ".framework");
  if (has(bundle, "load")) bundle.call("load");
  const c = cls(name), poster = c && make(c);
  if (has(poster, selector)) posters.push(n => poster.call(selector, n));
}
const post = n => posters.forEach(p => p(n));
function tell() {
  post(CACHE);
  after(0.15, () => { CHANGED.forEach(post); });
}

// ---- the switch ----
const stored = () => { const v = (cls("NSUserDefaults").standardUserDefaults().call("persistentDomainForName:", DOMAIN) || {})[KEY]; return v === undefined ? "nothing" : String(Number(v)); };
let busy = false, last = isOff(), chosen = !!pref("off");           // chosen: the switch here; it acts only when it is moved
function taps(why) {                          // three taps, to feel whether the setting counts
  busy = true;
  const tap = cls("UIImpactFeedbackGenerator").alloc().call("initWithStyle:", 2); let n = 3;
  const once = () => { tap.call("impactOccurred"); if (--n) return after(0.3, once); log(why, "three taps.", isOff() ? "You should feel nothing" : "You should feel them"); busy = false; after(0.1, apply); };
  once();
}
function apply() {
  const want = !!pref("off");
  if (busy || want === chosen) return;
  busy = true; last = chosen = want;
  defaults.call("setObject:forKey:", want, KEY); defaults.call("synchronize");
  tell();
  log("SET by the tweak: stored is", stored() + ",", posters.length, "ways to tell iOS");
  after(1.5, () => taps("SET by the tweak:"));
}
onPrefs(apply);

// The same taps after a change in Settings, to compare
let front = null;
hook("SpringBoard", "frontDisplayDidChange:", (self, orig, display) => {
  orig();
  const id = has(display, "bundleIdentifier") ? display.bundleIdentifier() : null;
  if (front === "com.apple.Preferences" && id !== front) after(1, () => { if (busy || isOff() === last) return; last = isOff(); taps("CHANGED in Settings:"); });
  front = id;
});

// ---- for the Control Center button: which buttons are simple switches ----
const seen = new Set();
hook("CCUIToggleModule", "contentViewControllerForContext:", (self, orig) => {
  const made = orig(), name = String(self.call("className"));
  if (!seen.has(name)) { seen.add(name); after(0.1, () => log("Control Center switch:", name)); }
  return made;
});
log("vibrations are", isOff() ? "off" : "on", "now");
