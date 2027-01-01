const assert = require("assert"), { obj, load } = require("./fake.js");
function phone({ app = "com.apple.Music", prefs = {}, late = false } = {}) {
  const p = { app, drawn: 0 }, classes = { SBMediaController: { sharedInstance: () => obj("media", { nowPlayingApplication: () => p.app ? obj("app", { bundleIdentifier: () => p.app }) : null }) } };
  if (!late) classes.MRUTransportControls = {};
  p.classes = classes;
  p.w = load("com.ngd.nofavorite", { classes, prefs, views: { MRUNowPlayingTransportControlsView: [obj("player", { configureLeadingButton: () => p.drawn++, setNeedsLayout: () => {} })] } });
  p.item = (name = "favorite") => { const i = name === null ? null : obj("item", { identifier: () => name }), h = p.w.hooks["MRUTransportControls leadingItem"]; return h({}, () => i) ? "shown" : "none"; };
  return p;
}
{ const p = phone(); p.w.run(); assert.equal(p.drawn, 1); assert.equal(p.item(), "none"); assert.equal(p.item("com.apple.x"), "none"); assert.equal(p.item(null), "none");      // Apple Music, whatever the name
  p.app = "com.spotify.client"; assert.equal(p.item("like"), "shown"); p.app = null; assert.equal(p.item(), "shown");
  p.w.turn(false); p.app = "com.apple.Music"; assert.equal(p.item(), "shown"); assert.equal(p.drawn, 2); p.w.turn(true); assert.equal(p.item(), "none"); }
{ const p = phone({ app: "com.spotify.client", prefs: { apps: "Every app" } }); assert.equal(p.item("likeTrack"), "none"); assert.equal(p.item("playbackRate"), "shown"); }       // another button stays
{ const p = phone({ late: true }); assert.deepEqual(Object.keys(p.w.hooks), []); p.classes.MRUTransportControls = {}; p.w.run(); assert.equal(p.item(), "none"); }
{ const p = phone({ late: true }); p.w.run(); assert(p.w.logs.some(l => l.startsWith("iOS has no"))); }
console.log("NoFavorite passed");
