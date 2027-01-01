const assert = require("assert"), { obj, view, load } = require("./fake.js");
const LOCK = "MRUNowPlayingTransportControlsView", CENTER = "MediaControls.NowPlayingTransportControlsView";
// own: the app as the player knows it; app: as SpringBoard knows it; item: the name of what is in the leading place
function phone({ app = "com.apple.Music", own = app, item = "favorite", prefs = {}, late = false } = {}) {
  const p = { app, own, item }, there = { "instancesRespondToSelector:": s => ["layoutSubviews", "updateVisibility", "setTransportControls:"].includes(s) };
  const classes = { SBMediaController: { sharedInstance: () => obj("media", { nowPlayingApplication: () => p.app ? obj("app", { bundleIdentifier: () => p.app }) : null }) } };
  const iOS = { MRUTransportControls: {}, [LOCK]: there, [CENTER]: there, MRUTransportButton: there, MRULockscreenView: there };
  if (!late) Object.assign(classes, iOS); p.arrive = () => Object.assign(classes, iOS);
  const raw = () => p.item === null ? null : obj("item", { identifier: () => p.item });
  p.leading = () => { const h = p.w.hooks["MRUTransportControls leadingItem"]; return h ? h({}, raw) : raw(); };
  p.button = view("button"); p.other = view("button", {}, { accessibilityIdentifier: "UIA.MediaControls.NowPlaying.LeadingButton", accessibilityLabel: "Favori" });
  for (const b of [p.button, p.other]) b.known.isHidden = () => b.state.hidden;
  const chain = obj("lock", { nowPlayingController: () => obj("c", { metadataController: () => obj("m", { bundleID: () => p.own }) }) });
  p.lock = view("lock player", { leadingButton: () => p.button, transportControls: () => obj("controls", { leadingItem: () => p.leading() }), delegate: () => chain, configureLeadingButton: () => { p.button.state.hidden = p.leading() === null; }, setNeedsLayout: () => {} });
  p.center = view("center player", { setNeedsLayout: () => {} }, { subviews: [view("play"), p.other], window: true });
  for (const v of [p.lock, p.center]) v.state.window = obj("window", {}, { className: "UIWindow" }); for (const b of [...p.center.state.subviews, p.button]) { b.known["isKindOfClass:"] = () => true; b.known.isHidden = () => b.state.hidden; } p.lock.state.subviews = [p.button];
  p.w = load("com.ngd.nofavorite", { classes, prefs, views: { [LOCK]: [p.lock], [CENTER]: [p.center] } });
  p.shows = () => { p.lock.configureLeadingButton(); p.w.hooks[LOCK + " layoutSubviews"](p.lock, () => {}); return !p.button.state.hidden; };       // iOS draws the player again
  return p;
}
{ // Apple Music: gone in both players, with the tweak off it is back
  const p = phone(); p.w.run(); assert(p.button.state.hidden && p.other.state.hidden); assert(!p.shows()); assert.equal(p.leading(), null);
  p.w.turn(false); assert(!p.button.state.hidden && !p.other.state.hidden); assert(p.shows()); p.w.turn(true); assert(p.button.state.hidden && p.other.state.hidden); assert(!p.shows()); }
{ // a button that iOS made before the tweak and never asks about again
  const p = phone(); p.button.state.hidden = false; p.w.hooks[LOCK + " updateVisibility"](p.lock, () => {}); assert(p.button.state.hidden); }
{ // SpringBoard names no app: the player knows it, or the name of the button tells
  const p = phone({ app: null, own: "com.apple.Music", item: "x" }); assert(!p.shows());
  const q = phone({ app: null, own: null }); assert(!q.shows()); const r = phone({ app: null, own: null, item: "playbackRate" }); assert(r.shows()); }
{ // other apps keep their button, or lose only a star; then the next app's button is there again
  const p = phone({ app: "com.spotify.client", item: "like" }); assert(p.shows()); p.w.set("apps", "Every app"); assert(!p.shows()); p.item = "playbackRate"; assert(p.shows()); }
{ const p = phone(); assert(!p.shows()); p.app = p.own = "com.spotify.client"; p.item = "shuffle"; assert(p.shows()); }
{ // iOS loads the player later, or never
  const p = phone({ late: true }); assert.deepEqual(Object.keys(p.w.hooks), []); p.arrive(); p.w.run(); assert(!p.shows());
  const q = phone({ late: true }); q.w.run(); assert(q.w.logs.some(l => l.includes("found: none"))); }
{ // iOS keeps the star somewhere else: an empty place, or a button of its own known by its picture
  const p = phone({ item: null }); p.button.state.hidden = false; p.w.hooks[LOCK + " layoutSubviews"](p.lock, () => {}); assert(p.button.state.hidden);
  const star = s => { const b = view("other", { asset: () => obj("asset", {}, { symbolName: s }) }); b.known.isHidden = () => b.state.hidden; p.w.hooks["MRUTransportButton layoutSubviews"](b, () => {}); return b.state.hidden; };
  assert(star("star.fill")); assert(star("star")); assert(!star("play.fill")); assert(!star("forward.fill")); p.w.turn(false); assert(!star("star")); }
{ // the log tells what the Lock Screen shows, once
  const p = phone(); p.w.hooks["MRULockscreenView layoutSubviews"](p.lock, () => {}); p.w.run(); assert(!p.w.logs.some(l => l.includes("failed")), p.w.logs.join("\n")); assert(p.w.logs.some(l => l.startsWith("on screen:"))); }
// The player of iOS 27: a frame in SpringBoard, drawn by another process
function framed({ drawer = "com.apple.MediaRemoteUI", app = "com.apple.Music", size = [300, 166], win = "SBCoverSheetWindow", before = true, old = false, prefs = {} } = {}) {
  const f = { app }, kind = { "isKindOfClass:": () => true }, above = view("platter"); f.view = view("frame", { superview: () => above, window: () => f.away ? null : obj("window", {}, { className: win }) }, { frame: [0, 0, ...size], maskView: null, subviews: [view("player")] }); f.above = above;
  if (old) { const guard = view("guard"); guard.state.tag = 260128; above.call("addSubview:", guard); f.view.state.maskView = view("mask"); const last = view("eraser"); last.state.tag = 260129; f.view.call("addSubview:", last); }
  f.host = obj("host", { ...kind, isViewLoaded: () => true, view: () => f.view, activitySceneDescriptor: () => drawer === null ? null : obj("scene", { activityDescriptor: () => obj("activity", { platterTargetBundleIdentifier: () => drawer }) }) });
  const root = obj("root", { "isKindOfClass:": () => false, childViewControllers: () => before ? [f.host] : [] }, { className: "CSCoverSheetViewController" });
  const classes = { ACUISActivityHostViewController: { "instancesRespondToSelector:": () => true }, UIWindow: { "allWindowsIncludingInternalWindows:onlyVisibleWindows:": () => [obj("w", { rootViewController: () => root })] },
    SBMediaController: { sharedInstance: () => obj("media", { nowPlayingApplication: () => f.app ? obj("app", { bundleIdentifier: () => f.app }) : null }) } };
  f.w = load("com.ngd.nofavorite", { classes, prefs }); f.w.run(); f.lay = () => f.w.hooks["ACUISActivityHostViewController viewDidLayoutSubviews"](f.host, () => {});
  f.cut = () => { assert(!f.w.logs.some(l => l.includes("failed")), f.w.logs.join("\n")); assert.equal(f.view.state.maskView, null); assert.deepEqual(above.state.subviews, []); const on = f.view.state.subviews, e = on.at(-1); assert(on.length <= 2); assert.equal(!!f.view.state.layer.state.allowsGroupBlending, on.length === 2); if (on.length < 2) return null; assert.equal(e.state.layer.state.compositingFilter, "destOut"); return e.state.frame; };
  return f;
}
{ const f = framed(); assert.deepEqual(f.cut(), [0, 114, 68, 52]);      // the star's corner only, and nothing over the other buttons
  f.view.state.frame = [0, 0, 300, 180]; f.lay(); assert.deepEqual(f.cut(), [0, 128, 68, 52]); f.view.call("addSubview:", f.view.state.subviews[0]); f.lay(); assert.deepEqual(f.cut(), [0, 128, 68, 52]);      // iOS puts the player on top again
  f.app = "com.spotify.client"; f.w.repeats.forEach(r => r()); assert.equal(f.cut(), null); f.app = "com.apple.Music"; f.w.repeats.forEach(r => r()); assert(f.cut());
  f.w.turn(false); assert.equal(f.cut(), null); f.w.turn(true); assert(f.cut()); f.away = true; f.lay(); assert.equal(f.cut(), null); f.away = false; f.lay(); assert(f.cut()); }
{ const f = framed({ before: false }); assert.equal(f.cut(), null); assert(f.w.logs.some(l => l.startsWith("no frame found"))); f.lay(); assert(f.cut()); }      // made later
{ assert(framed({ drawer: null }).cut()); assert(framed({ drawer: "<Scene: 0x1>" }).cut()); assert(framed({ drawer: "com.apple.Music" }).cut()); assert(!framed({ drawer: null, size: [300, 160] }).cut());      // unknown: only what is taller than a Live Activity
  for (const o of [{ drawer: "com.ubercab.UberClient", size: [300, 170] }, { drawer: "com.apple.MediaRemoteUIService" }, { drawer: "com.apple.MediaRemoteUIService", size: [300, 170] }, { win: "SBSystemApertureWindow" }, { size: [300, 60] }, { app: "com.spotify.client" }]) assert(!framed(o).cut(), JSON.stringify(o));
  assert(framed({ app: "com.spotify.client", prefs: { apps: "Every app" } }).cut()); }
assert.deepEqual(framed({ old: true }).cut(), [0, 114, 68, 52]);      // what earlier versions left there is gone
console.log("NoFavorite passed");
