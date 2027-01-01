const assert = require("assert"), { obj, load } = require("./fake.js");
const KEY = "VibrationDisabled", CACHE = "com.apple.accessibility.cache.VibrationDisabled", CHANGED = "com.apple.accessibility.vibration.disabled";
function phone({ stored = {}, prefs = {}, loaded = ["CCUIAppearanceModule", "CCUIMuteModule"] } = {}) {
  const posted = [], taps = [], own = { isSelected: () => "own", title: () => "own", "setSelected:": () => { own.set++; } }; own.set = 0;
  const classes = {
    NSUserDefaults: { alloc: () => obj("new", { "initWithSuiteName:": d => { assert.equal(d, "com.apple.Accessibility"); return obj("defaults", { "objectForKey:": k => k in stored ? stored[k] : null, "setObject:forKey:": (v, k) => { stored[k] = v; }, synchronize: () => true }); } }) },
    CNChangeNotifierDarwinWrapper: { new: () => obj("sender", { "postNotification:": n => posted.push(n) }) }, CLSDarwinNotificationCenter: { defaultCenter: () => obj("center", { "postNotificationName:": n => posted.push(n) }) },
    UIImpactFeedbackGenerator: { alloc: () => obj("new", { "initWithStyle:": () => obj("tap", { impactOccurred: () => taps.push(1) }) }) }, UIImage: { "systemImageNamed:": n => "symbol " + n }, UIColor: { systemPinkColor: () => "pink" } };
  for (const name of loaded) classes[name] = {};
  const w = load("com.ngd.vibrationprobe", { classes, prefs });
  const ask = (name, sel, ...a) => { const h = w.hooks[name + " " + sel], orig = () => own[sel] ? own[sel](...a) : "own"; return h ? h(tiles[name].module, orig, ...a) : orig(); };
  const tiles = {};
  const tile = name => { const t = tiles[name] = { drawn: 0, refreshed: 0 };
    t.module = obj(name, { "isKindOfClass:": c => c.kind === name, refreshState: () => { t.refreshed++; t.lit = ask(name, "isSelected"); } });
    t.controller = obj("controller", { module: () => t.module, reconfigureView: () => { t.drawn++; t.title = ask(name, "title"); } });
    t.open = () => { w.hooks["CCUIToggleViewController viewWillAppear:"](t.controller, () => {}, true); w.run(); }; return t; };
  return { w, posted, taps, stored, own, tile, ask, tap: name => { ask(name, "setSelected:", true); w.run(); } };
}
const DARK = "CCUIAppearanceModule", MUTE = "CCUIMuteModule";
{ // the button shows what is stored, also after a change elsewhere, and a tap turns it round
  const p = phone({ stored: { [KEY]: 1 } }), t = p.tile(DARK); assert.deepEqual(p.posted, []);
  t.open(); assert.equal(t.title, "Vibration"); assert.equal(t.lit, false); assert.equal(p.ask(DARK, "iconGlyph"), "symbol iphone.radiowaves.left.and.right"); assert.equal(p.ask(DARK, "glyphPackageDescription"), null);
  p.tap(DARK); assert.equal(p.stored[KEY], false); assert.equal(t.lit, true); assert.equal(p.taps.length, 1); assert(p.posted.lastIndexOf(CACHE) < p.posted.indexOf(CHANGED)); assert.equal(p.own.set, 0);
  p.tap(DARK); assert.equal(p.stored[KEY], true); assert.equal(t.lit, false); assert.equal(p.taps.length, 1);
  p.stored[KEY] = 0; t.open(); assert.equal(t.lit, true); p.tap(DARK); assert.equal(p.stored[KEY], true);           // no wrong first tap
}
{ // never set: vibrations are on
  const p = phone(), t = p.tile(DARK); t.open(); assert.equal(t.lit, true); }
{ // other buttons stay iOS's, and the choice can change
  const p = phone(), dark = p.tile(DARK), mute = p.tile(MUTE); dark.open(); mute.open(); assert.equal(p.ask(MUTE, "title"), "own");
  p.w.set("tile", "Silent Mode"); assert.equal(dark.title, "own"); p.tap(DARK); assert.equal(p.own.set, 1); assert.equal(p.stored[KEY], undefined); mute.open(); assert.equal(mute.title, "Vibration");
  p.w.set("tile", "None"); assert.equal(mute.title, "own"); p.tap(MUTE); assert.equal(p.own.set, 2); }
{ // the button is added later
  const p = phone({ loaded: [] }); assert(!Object.keys(p.w.hooks).some(h => h.startsWith("CCUIApp"))); }
console.log("VibrationTile passed");
