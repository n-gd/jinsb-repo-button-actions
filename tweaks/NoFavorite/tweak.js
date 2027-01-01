// No Favorite Button for jinsb, iOS 27: removes the star from the player on the Lock Screen and in Control Center.
//
// The player has a place of its own for that button, the leading one. Many apps have nothing there, so iOS already knows
// how to draw the player without it. Other apps can have another button there, so those keep it unless its name fits.
const VERSION = "1.0";
const CONTROLS = "MRUTransportControls", VIEW = "MRUNowPlayingTransportControlsView", MUSIC = "com.apple.Music", STAR = /fav|like|love|star|rating|wish/i;
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel);
let on = true, hooked = false;
const seen = new Set();
function playing() {
  const c = cls("SBMediaController"), m = c && c.call("sharedInstance"), app = has(m, "nowPlayingApplication") ? m.call("nowPlayingApplication") : null;
  return app ? String(app.call("bundleIdentifier")) : "";
}
function without(item) {
  if (!item || !on) return item;
  const app = playing(), name = has(item, "identifier") ? String(item.call("identifier")) : "", music = app === MUSIC;
  const star = STAR.test(name), gone = music || star && pref("apps") === "Every app", line = `${app || "?"}: ${name || "no name"}, ${gone ? "removed" : "kept"}`;
  if (!seen.has(line)) { seen.add(line); log(line); }
  return gone ? null : item;
}
function start() {
  if (hooked || !cls(CONTROLS)) return hooked;
  hook(CONTROLS, "leadingItem", (self, orig) => without(orig()));
  return hooked = true;
}
function redraw() {                           // players on the screen; the others ask for their buttons when they appear
  let n = 0;
  for (const v of views(VIEW)) if (has(v, "configureLeadingButton")) { v.call("configureLeadingButton"); v.call("setNeedsLayout"); n++; }
  return n;
}
onSwitch(v => { on = !!v; redraw(); });
onPrefs(() => redraw());
// iOS can load the player after the tweak.
if (!start()) { let tries = 0; const again = () => { if (start()) { log("player found"); redraw(); } else if (++tries < 60) after(2, again); else log("iOS has no", CONTROLS, "here"); }; after(2, again); }
after(1, () => log("No Favorite Button", VERSION, "ready,", hooked ? "players: " + redraw() : "waiting for the player"));
