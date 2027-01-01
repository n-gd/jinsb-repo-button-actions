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
console.log("NoFavorite passed");
