const assert = require("assert"), { obj, view, load } = require("./fake.js");
const KEY = "VibrationDisabled", CACHE = "com.apple.accessibility.cache.VibrationDisabled", CHANGED = "com.apple.accessibility.vibration.disabled";
function phone({ stored = {}, prefs = {}, loaded = ["CCUIAppearanceModule", "CCUIMuteModule"], obeys = true, area = null } = {}) {
  prefs = { vibration: "Dark Mode tile", location: "Off", ...prefs }; const where = { on: true, locked: false };
  const posted = [], taps = [], own = { isSelected: () => "own", title: () => "own", "setSelected:": () => { own.set++; } }; own.set = 0;
  const classes = {
    NSUserDefaults: { alloc: () => obj("new", { "initWithSuiteName:": d => { assert.equal(d, "com.apple.Accessibility"); return obj("defaults", { "objectForKey:": k => k in stored ? stored[k] : null, "setObject:forKey:": (v, k) => { stored[k] = v; }, synchronize: () => true }); } }) },
    CNChangeNotifierDarwinWrapper: { new: () => obj("sender", { "postNotification:": n => posted.push(n) }) }, CLSDarwinNotificationCenter: { defaultCenter: () => obj("center", { "postNotificationName:": n => posted.push(n) }) },
    UIImpactFeedbackGenerator: { alloc: () => obj("new", { "initWithStyle:": () => obj("tap", { impactOccurred: () => taps.push(1) }) }) }, UIImage: { "systemImageNamed:": n => "symbol " + n }, UIColor: { systemPinkColor: () => "pink", systemBlueColor: () => "blue" }, NSLocale: { preferredLanguages: () => ["fr-FR"] }, CLLocationManager: { locationServicesEnabled: () => where.on, "setLocationServicesEnabled:": v => { if (obeys) where.on = v; } },
    SBLockScreenManager: { sharedInstance: () => obj("lock", { isUILocked: () => where.locked }) }, UIScreen: { mainScreen: () => obj("screen", { _exclusionArea: () => area && obj("area", { rect: () => area }) }) }, UIImageSymbolConfiguration: { "configurationWithPointSize:weight:": () => "size" }, CCUIHeaderPocketView: {}, CCUIAccessoryButton: { alloc: () => round() } };
  const round = (known, state) => { const v = view("button", known, { alpha: 1, ...state }); v.known["isEqual:"] = x => x === v; v.known.isHidden = () => v.state.hidden; v.known["addTarget:action:forControlEvents:"] = (t, a) => { v.state.tap = () => { t.call(a, v); w.run(); }; }; return v; };
  const plus = round({ configuration: () => obj("look", { background: () => obj("background", { "setBackgroundColor:": c => { plus.last = c; } }) }) }, { frame: [20, 23, 29, 29] }), power = round({}, { frame: [271, 23, 29, 29] });
  const header = view("header", { editButton: () => plus, powerButton: () => power }, { frame: [0, 0, 320, 110] }); header.known["isEqual:"] = x => x === header;
  const top = { header, plus, power, where, open: () => { w.hooks["CCUIHeaderPocketView setPresentationState:"](header, () => {}, 1); w.hooks["CCUIHeaderPocketView layoutSubviews"](header, () => header.state.subviews.forEach(v => { v.state.frame = [0, 0, 320, 110]; })); w.run(); }, all: () => header.state.subviews, named: n => header.state.subviews.find(v => v.state.accessibilityLabel === n) };
  for (const name of loaded) classes[name] = {};
  const w = load("com.ngd.vibrationtile", { classes, prefs });
  const ask = (name, sel, ...a) => { const h = w.hooks[name + " " + sel], orig = () => own[sel] ? own[sel](...a) : "own"; return h ? h(tiles[name].module, orig, ...a) : orig(); };
  const tiles = {};
  const tile = name => { const t = tiles[name] = { drawn: 0, refreshed: 0 };
    t.module = obj(name, { "isKindOfClass:": c => c.kind === name, refreshState: () => { t.refreshed++; t.lit = ask(name, "isSelected"); } });
    t.controller = obj("controller", { module: () => t.module, reconfigureView: () => { t.drawn++; t.title = ask(name, "title"); } });
    t.open = () => { w.hooks["CCUIToggleViewController viewWillAppear:"](t.controller, () => {}, true); w.run(); }; return t; };
  return { w, top, posted, taps, stored, own, tile, ask, tap: name => { ask(name, "setSelected:", true); w.run(); } };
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
  p.w.set("vibration", "Silent Mode tile"); assert.equal(dark.title, "own"); p.tap(DARK); assert.equal(p.own.set, 1); assert.equal(p.stored[KEY], undefined); mute.open(); assert.equal(mute.title, "Vibration");
  p.w.set("vibration", "Off"); assert.equal(mute.title, "own"); p.tap(MUTE); assert.equal(p.own.set, 2); }
{ // the button is added later
  const p = phone({ loaded: [] }); assert(!Object.keys(p.w.hooks).some(h => h.startsWith("CCUIApp"))); }
{ // round buttons beside iOS's own; each switches its own thing and shows it
  const p = phone({ prefs: { vibration: "Next to the plus", location: "Next to the power button" } }), { top } = p; top.open(); top.open(); assert.equal(top.all().length, 2); const v = top.named("Vibration"), l = top.named("Localisation"); assert.deepEqual(v.state.frame, [61, 23, 29, 29]); assert.deepEqual(l.state.frame, [230, 23, 29, 29]); assert.equal(l.state.alpha, 1);
  assert.equal(l.state.configuration.state.image, "symbol location.fill"); l.state.tap(); assert.equal(top.where.on, false); assert.equal(l.state.configuration.state.image, "symbol location.slash.fill"); assert.equal(p.stored[KEY], undefined); v.state.tap(); assert.equal(p.stored[KEY], true); assert.equal(v.state.configuration.state.image, "symbol iphone.slash"); l.state.tap(); assert.equal(top.where.on, true);
  top.where.on = false; top.open(); assert.equal(l.state.configuration.state.image, "symbol location.slash.fill");      // changed in Settings
  top.where.locked = true; top.open(); assert.equal(l.state.alpha, 0); assert.equal(v.state.alpha, 1); l.state.tap(); assert.equal(top.where.on, false); p.w.set("locked", true); assert.equal(l.state.alpha, 1); l.state.tap(); assert.equal(top.where.on, true);
  top.plus.state.alpha = 0.4; p.w.hooks["CCUIHeaderPocketView _updateAlpha"](top.header, () => {}); assert.equal(v.state.alpha, 0.4); top.power.state.hidden = true; top.open(); assert.equal(l.state.alpha, 0); top.power.state.hidden = false;
  p.w.set("vibrationx", 10); p.w.set("vibrationy", 60); assert.deepEqual(v.state.frame, [71, 81, 29, 29]); p.w.set("vibrationx", -150); assert.deepEqual(v.state.frame, [0, 81, 29, 29]); p.w.set("vibration", "Off"); assert.equal(top.all().length, 1); p.w.turn(false); assert.equal(top.all().length, 0); p.w.turn(true); assert.equal(top.all().length, 1); assert(!p.w.logs.some(x => /does not work/.test(x)), p.w.logs.join()); }
{ // both on one side: the second goes below the camera. iOS says no: it is told
  const p = phone({ prefs: { vibration: "Next to the plus", location: "Next to the plus" }, area: [97, 11, 126, 37], obeys: false }); p.top.open(); assert.deepEqual(p.top.named("Vibration").state.frame, [61, 23, 29, 29]); assert.deepEqual(p.top.named("Localisation").state.frame, [102, 51, 29, 29]); p.top.named("Localisation").state.tap(); assert(p.w.logs.some(l => l.includes("iOS did not allow it"))); }
{ // location as a tile, not while locked
  const p = phone({ prefs: { vibration: "Silent Mode tile", location: "Dark Mode tile" } }), t = p.tile(DARK); t.open(); assert.equal(t.title, "Localisation"); assert.equal(t.lit, true); p.tap(DARK); assert.equal(p.top.where.on, false); assert.equal(t.lit, false); p.top.where.locked = true; p.tap(DARK); assert.equal(p.top.where.on, false); p.top.open(); assert.equal(p.top.all().length, 0); }
{ // another size: in line with iOS's own, the second makes room, the symbol grows with it
  const p = phone({ prefs: { vibration: "Next to the plus", location: "Next to the plus", vibrationsize: 200 } }); p.top.open(); const close = (a, b) => a.forEach((x, i) => assert(Math.abs(x - b[i]) < 0.01, a + " / " + b)); close(p.top.named("Vibration").state.frame, [61, 11.4, 52.2, 52.2]); close(p.top.named("Localisation").state.frame, [125.2, 23, 29, 29]); const look = p.top.named("Vibration").state.configuration; p.w.set("vibrationsize", 60); assert.notEqual(p.top.named("Vibration").state.configuration, look); close(p.top.named("Vibration").state.frame, [61, 28.8, 17.4, 17.4]); }
console.log("VibrationTile passed");
