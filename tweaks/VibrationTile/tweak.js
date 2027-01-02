// Vibration and Location for jinsb, iOS 27: Settings, Accessibility, Touch, Vibration and Settings, Privacy, Location Services
// as Control Center buttons. Each is a round button at the top, beside iOS's own two, or takes the place of one of iOS's simple
// tiles, as scripts cannot make a module of their own. Nothing is remembered here: a button shows what iOS has stored, whoever
// changed it. The round button at the top is an idea of Location Toggle by jxyytf.
const VERSION = "2.1";
const has = (obj, sel) => !!obj && !!obj.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const french = String((ask(cls("NSLocale"), "preferredLanguages") || [])[0] || "").startsWith("fr");
let on = true; const told = new Set();
function safely(what, fn) { try { return fn(); } catch (e) { const text = what + " does not work: " + String(e && e.message || e); if (!told.has(text)) { told.add(text); log(text); } } }

// ---- vibration ----
// iOS sets it with a C function, which scripts cannot call. It stores the value and posts Darwin notifications. CACHE
// makes every process forget the value it has read, CHANGED makes them read it again, so CACHE has to arrive first.
const KEY = "VibrationDisabled", CACHE = "com.apple.accessibility.cache.VibrationDisabled", CHANGED = ["com.apple.accessibility.vibration.disabled", "VibrationDisabledPreferenceDidChange"];
const defaults = cls("NSUserDefaults").alloc().call("initWithSuiteName:", "com.apple.Accessibility");
const vibrates = () => !Number(defaults.call("objectForKey:", KEY) || 0);
let posters = null;
function tellAll(names) {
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
let haptic = null; const tap = () => { haptic = haptic || cls("UIImpactFeedbackGenerator").alloc().call("initWithStyle:", 1); haptic.call("impactOccurred"); };
function setVibration(want) {
  defaults.call("setObject:forKey:", !want, KEY); defaults.call("synchronize");
  tellAll([CACHE]);
  after(0.15, () => tellAll(CHANGED));
  log("vibrations", want ? "on" : "off");
  if (want) after(0.5, tap);                   // to feel that they are back
}

// ---- location ----
const located = () => !!cls("CLLocationManager").call("locationServicesEnabled");
const locked = () => { const m = cls("SBLockScreenManager").sharedInstance(); return !!(m && m.isUILocked()); };
function setLocation(want) {
  cls("CLLocationManager").call("setLocationServicesEnabled:", want); tap();
  after(0.4, () => { const now = located(); log("location", now ? "on" : "off", now === want ? "" : "although it was to be " + (want ? "on" : "off") + ": iOS did not allow it"); refreshAll(); });
}

// ---- what is switched ----
const KINDS = [
  { key: "vibration", title: "Vibration", isOn: vibrates, set: setVibration, symbols: ["iphone.radiowaves.left.and.right", "iphone.slash"], color: "systemPinkColor", allowed: () => true },
  { key: "location", title: french ? "Localisation" : "Location", isOn: located, set: setLocation, symbols: ["location.fill", "location.slash.fill"], color: "systemBlueColor", allowed: () => !!pref("locked") || !locked() },      // whoever finds or takes the iPhone should not be able to switch this off
];
const symbol = name => cls("UIImage").call("systemImageNamed:", name);
let busy = false;
function turn(kind) {
  if (busy || !kind.allowed()) return; busy = true; after(0.3, () => { busy = false; });      // a double tap counts once
  kind.set(!kind.isOn()); refreshAll();
}

// ---- in the place of a tile ----
const TILES = { "Dark Mode tile": "CCUIAppearanceModule", "Rotation Lock tile": "CCUIOrientationLockModule", "Silent Mode tile": "CCUIMuteModule" };
const kindOn = name => on && KINDS.find(k => TILES[pref(k.key)] === name) || null;      // both on one: vibration
const LOOK = {                                // what the module answers instead. null: nothing, such as no animated picture
  "isSelected": k => k.isOn(), "appearsSelected": k => k.isOn(),
  "title": k => k.title, "iconGlyph": k => symbol(k.symbols[0]), "selectedIconGlyph": k => symbol(k.symbols[0]),
  "glyphPackageDescription": () => null, "glyphState": () => null, "valueText": () => null, "selectedValueText": () => null,
  "selectedColor": k => cls("UIColor").call(k.color),
};
const hooked = new Set(), controllers = new Map();      // controllers: the tiles' view controllers, by address
function refresh(controller) {
  const module = controller.call("module");
  controller.call("reconfigureView"); if (has(module, "refreshState")) module.call("refreshState");
}
function take(name) {                         // a class is there only once its tile has been in Control Center
  if (hooked.has(name) || !cls(name)) return;
  hooked.add(name);
  for (const sel of Object.keys(LOOK)) hook(name, sel, (self, orig) => { const k = kindOn(name); return k ? LOOK[sel](k) : orig(); });
  hook(name, "setSelected:", (self, orig) => {
    const k = kindOn(name); if (!k) return orig();
    safely(k.key, () => turn(k));
    after(0.05, () => { if (has(self, "refreshState")) self.call("refreshState"); });
  });
  log("using the tile", name);
}
hook("CCUIToggleViewController", "viewWillAppear:", (self, orig) => {
  orig();
  const module = self.call("module");
  for (const name of Object.values(TILES)) {
    const c = cls(name);
    if (!c || !module || !module.call("isKindOfClass:", c)) continue;
    controllers.set(String(self.call("hash")), self);
    if (kindOn(name)) { take(name); refresh(self); }
    return;
  }
});

// ---- round, at the top ----
// iOS's own two are the plus and the power button. Ours are of the same class, come and go with the one they are next to, and
// stay within the strip at the top, as a tap outside of it would not arrive.
const HEADER = "CCUIHeaderPocketView", PLUS = "Next to the plus", POWER = "Next to the power button", GAP = 12;
let heads = [], Hand = null;                   // heads: { header, buttons: [{ kind, view, state }] }
const beside = k => { const p = pref(k.key); return on && (p === PLUS || p === POWER) ? p : null; }, headOf = header => heads.find(h => h.header.isEqual_(header));
const neighbor = (h, k) => beside(k) === PLUS ? h.header.editButton() : h.header.powerButton();
let island;                                    // [left, top, right, bottom] of the Dynamic Island or the notch, or null
function camera() { if (island === undefined) { const area = safely("finding the camera", () => cls("UIScreen").mainScreen()._exclusionArea()), r = area ? safely("finding the camera", () => area.rect()) : null; island = r && r[2] > 1 ? [r[0], r[1], r[0] + r[2], r[1] + r[3]] : null; } return island; }
function sync(h) {                             // the buttons the settings ask for
  for (const b of h.buttons.filter(b => !beside(b.kind))) b.view.removeFromSuperview(); h.buttons = h.buttons.filter(b => beside(b.kind));
  for (const kind of KINDS) if (beside(kind) && !h.buttons.some(b => b.kind === kind)) {
    Hand = Hand || newClass("GDControlHand", "NSObject", { "tapped:": ["v@:@", (self, orig, v) => { safely("the tap", () => { for (const h of heads) for (const b of h.buttons) if (b.view.isEqual_(v)) return turn(b.kind); }); }] }).alloc().init();
    const view = cls("CCUIAccessoryButton").alloc().initWithFrame_([0, 0, 29, 29]); view.setAlpha_(0); view.call("addTarget:action:forControlEvents:", Hand, "tapped:", 64); h.header.addSubview_(view); h.buttons.push({ kind, view, state: null });
  }
  for (const b of h.buttons) { dress(h, b); fade(h, b); } place(h);
}
const times = k => Math.min(180, Math.max(60, Number(pref(k.key + "size")) || 100)) / 100;
function dress(h, b) {
  const state = b.kind.isOn(), now = state + " " + times(b.kind); if (b.state === now) return; const look = h.header.editButton().configuration();      // a copy of how the plus looks now
  look.setImage_(symbol(b.kind.symbols[state ? 0 : 1]) || symbol(b.kind.symbols[0])); look.setPreferredSymbolConfigurationForImage_(cls("UIImageSymbolConfiguration").call("configurationWithPointSize:weight:", 13 * times(b.kind), 6));
  if (state) look.background().setBackgroundColor_(cls("UIColor").call(b.kind.color)); b.view.setConfiguration_(look); b.view.setAccessibilityLabel_(b.kind.title); b.state = now;
}
function fade(h, b) { const next = neighbor(h, b.kind), alpha = b.kind.allowed() && !next.isHidden() ? Number(next.alpha()) : 0; if (Number(b.view.alpha()) !== alpha) b.view.setAlpha_(alpha); }
function place(h) {                            // iOS gives every view here the size of the whole strip, so this comes after each of its layouts
  const [, , width, height] = h.header.bounds(), taken = {}, c = camera(), within = (x, most) => Math.max(0, Math.min(x, most));
  for (const b of h.buttons) {
    const side = beside(b.kind), [x, y, size] = neighbor(h, b.kind).frame(); if (!(size > 1)) continue; const own = size * times(b.kind), before = taken[side] || 0, left = x + size / 2 < width / 2; taken[side] = before + own + GAP; let X = left ? x + size + GAP + before : x - GAP - before - own, Y = y + (size - own) / 2;      // towards the middle
    if (c && X < c[2] + 4 && X + own > c[0] - 4 && Y < c[3]) Y = c[3] + 3;      // below the camera
    X += Number(pref(b.kind.key + "x")) || 0; Y += Number(pref(b.kind.key + "y")) || 0; b.view.setFrame_([within(X, width - own), within(Y, height - own), own, own]);
  }
}
function arrive(header) {
  let h = headOf(header); if (!h) { if (!header.editButton() || !header.powerButton()) return; h = { header, buttons: [] }; heads.push(h); } sync(h);
  if (h.buttons.length && !told.has("round")) { told.add("round"); log("the round buttons are there:", h.buttons.map(b => b.kind.key).join(", ")); }
}
function refreshAll() { controllers.forEach(c => safely("the tile", () => refresh(c))); for (const h of heads) safely("the round buttons", () => sync(h)); }
if (typeof newClass !== "function") log("no round buttons: script tweaks have to stay without jinsb (see the gear on its Log tab)");
else if (!cls(HEADER) || !cls("CCUIAccessoryButton")) log("no round buttons: this iOS has another Control Center");
else {
  hook(HEADER, "setPresentationState:", (self, orig, state) => { orig(state); if (on && Number(state) === 1) safely("the round buttons", () => arrive(self)); });      // 1: it starts to open
  hook(HEADER, "_updateAlpha", (self, orig) => { orig(); if (on) safely("fading", () => { const h = headOf(self); if (h) for (const b of h.buttons) fade(h, b); }); });
  hook(HEADER, "layoutSubviews", (self, orig) => { orig(); if (on) safely("the places", () => { const h = headOf(self); if (h) place(h); }); });
  after(0, () => { for (const v of views(HEADER)) safely("the round buttons", () => arrive(v)); });
}
onPrefs(refreshAll);                           // a tile that is no longer used gets its own look back
onSwitch(v => { on = v; busy = false; refreshAll(); });      // at once: timers do not run while the tweak is off
log("ready, version " + VERSION + ": vibrations are", vibrates() ? "on," : "off,", "location is", safely("location", located) ? "on" : "off");
