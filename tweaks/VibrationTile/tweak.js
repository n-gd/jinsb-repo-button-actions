// Vibration Tile for jinsb, iOS 27: Settings, Accessibility, Touch, Vibration as a Control Center button.
// Scripts cannot make a module of their own, so one of iOS's simple switches is used. Nothing is remembered here: the
// button always shows what iOS has stored, whoever changed it.

const has = (obj, sel) => !!obj && !!obj.call("respondsToSelector:", sel);

// ---- the setting ----
// iOS sets it with a C function, which scripts cannot call. It stores the value and posts Darwin notifications. CACHE
// makes every process forget the value it has read, CHANGED makes them read it again, so CACHE has to arrive first.
const KEY = "VibrationDisabled", CACHE = "com.apple.accessibility.cache.VibrationDisabled", CHANGED = ["com.apple.accessibility.vibration.disabled", "VibrationDisabledPreferenceDidChange"];
const defaults = cls("NSUserDefaults").alloc().call("initWithSuiteName:", "com.apple.Accessibility");
const isOn = () => !Number(defaults.call("objectForKey:", KEY) || 0);
let posters = null;
function post(names) {
  if (!posters) {
    posters = [];
    for (const [framework, name, make, selector] of [["Contacts", "CNChangeNotifierDarwinWrapper", c => c.new(), "postNotification:"], ["ClassKit", "CLSDarwinNotificationCenter", c => c.defaultCenter(), "postNotificationName:"]]) {
      if (!cls(name)) { const bundle = cls("NSBundle").call("bundleWithPath:", "/System/Library/Frameworks/" + framework + ".framework"); if (has(bundle, "load")) bundle.call("load"); }
      const c = cls(name), poster = c && make(c);
      if (has(poster, selector)) posters.push(n => poster.call(selector, n));
    }
    if (!posters.length) log("no way to tell iOS about the change");
  }
  for (const n of names) posters.forEach(p => p(n));
}
let haptic = null;
function setVibration(on) {
  defaults.call("setObject:forKey:", !on, KEY); defaults.call("synchronize");
  post([CACHE]);
  after(0.15, () => post(CHANGED));
  log("vibrations", on ? "on" : "off");
  if (on) after(0.5, () => { haptic = haptic || cls("UIImpactFeedbackGenerator").alloc().call("initWithStyle:", 1); haptic.call("impactOccurred"); });     // to feel that they are back
}

// ---- the button ----
const TILES = { "Dark Mode": "CCUIAppearanceModule", "Rotation Lock": "CCUIOrientationLockModule", "Silent Mode": "CCUIMuteModule" };
const wanted = () => TILES[pref("tile")] || null;
const symbol = () => cls("UIImage").call("systemImageNamed:", "iphone.radiowaves.left.and.right");
const LOOK = {                                // what the module answers instead. null: nothing, such as no animated picture
  "isSelected": isOn, "appearsSelected": isOn,
  "title": () => "Vibration", "iconGlyph": symbol, "selectedIconGlyph": symbol,
  "glyphPackageDescription": () => null, "glyphState": () => null, "valueText": () => null, "selectedValueText": () => null,
  "selectedColor": () => cls("UIColor").systemPinkColor(),
};
const hooked = new Set(), controllers = new Map();      // controllers: class name => the button's view controllers, by address
function refresh(controller) {
  const module = controller.call("module");
  controller.call("reconfigureView"); if (has(module, "refreshState")) module.call("refreshState");
}
function take(name) {                         // a class is there only once its button has been in Control Center
  if (hooked.has(name) || !cls(name)) return;
  hooked.add(name);
  for (const sel of Object.keys(LOOK)) hook(name, sel, (self, orig) => wanted() === name ? LOOK[sel]() : orig());
  hook(name, "setSelected:", (self, orig) => {
    if (wanted() !== name) return orig();
    setVibration(!isOn());
    after(0.05, () => { if (has(self, "refreshState")) self.call("refreshState"); });
  });
  log("using the button", name);
}
hook("CCUIToggleViewController", "viewWillAppear:", (self, orig) => {
  orig();
  const module = self.call("module");
  for (const name of Object.values(TILES)) {
    const c = cls(name);
    if (!c || !module || !module.call("isKindOfClass:", c)) continue;
    controllers.set(String(self.call("hash")), self);
    if (wanted() === name) { take(name); refresh(self); }
    return;
  }
});
onPrefs(() => controllers.forEach(refresh));           // the one chosen before gets its own look back
onSwitch(() => controllers.forEach(refresh));           // at once: timers do not run while the tweak is off
log("vibrations are", isOn() ? "on" : "off");
