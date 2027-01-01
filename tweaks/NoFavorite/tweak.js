// No Favorite Button for jinsb, iOS 27: removes the star from the player on the Lock Screen and in Control Center.
//
// The player has a place of its own for that button, the leading one. It is removed twice: iOS is told that the app has
// nothing for that place, and the button is hidden whenever the player draws itself, for a player that was there before.
// Other apps can have another button there, so those keep it unless its name fits.
const VERSION = "1.1";
const CONTROLS = "MRUTransportControls", MUSIC = "com.apple.Music", STAR = /fav|like|love|star|rating|wish/i;
const PLAYERS = { MRUNowPlayingTransportControlsView: "Lock Screen player", "MediaControls.NowPlayingTransportControlsView": "Control Center player" };
const DRAWS = ["layoutSubviews", "updateVisibility", "configureLeadingButton", "setTransportControls:"];
const LEADING = "UIA.MediaControls.NowPlaying.LeadingButton", OURS = 260127;        // OURS marks a button hidden here
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel);
const ask = (o, sel) => has(o, sel) ? o.call(sel) : null;
let on = true, real = false;
const seen = new Set(), hooked = new Set();
function once(line) { if (!seen.has(line)) { seen.add(line); log(line); } }

function playing() { const c = cls("SBMediaController"), app = ask(c && c.call("sharedInstance"), "nowPlayingApplication"); return String(ask(app, "bundleIdentifier") || ""); }
// The player knows its app even when SpringBoard names none, as after a long pause.
const appOf = view => String(ask(ask(ask(ask(view, "delegate"), "nowPlayingController"), "metadataController"), "bundleID") || "") || playing();
function goes(app, name, where) {
  const star = STAR.test(name), gone = app === MUSIC || star && (!app || pref("apps") === "Every app");
  once(`${where}, ${app || "unknown app"}: ${name || "no name"}, ${gone ? "removed" : "kept"}`);
  return gone;
}

function leading(view) {
  if (has(view, "leadingButton")) return view.call("leadingButton");
  return (ask(view, "subviews") || []).find(b => ask(b, "accessibilityIdentifier") === LEADING) || null;
}
function hide(view, where) {
  const button = leading(view);
  if (!button) return once(where + ": no leading button found");
  let gone = false;
  if (on) {
    const controls = ask(view, "transportControls"); let item = null;
    if (controls) { real = true; try { item = ask(controls, "leadingItem"); } finally { real = false; } }
    const old = has(view, "transportControls");                      // such a player tells what is in the place
    if (item || !old) gone = goes(appOf(view), String(ask(item || button, "identifier") || ask(button, "accessibilityLabel") || ""), where);
  }
  const marked = Number(button.call("tag")) === OURS;
  if (gone) { if (!marked) button.call("setTag:", OURS); if (!button.call("isHidden")) button.call("setHidden:", true); }
  else if (marked) { button.call("setTag:", 0); button.call("setHidden:", false); }
}

function start() {                            // iOS can load the player after the tweak
  if (!hooked.has(CONTROLS) && cls(CONTROLS)) {
    hooked.add(CONTROLS);
    hook(CONTROLS, "leadingItem", (self, orig) => { const item = orig(); return item && on && !real && goes(playing(), String(ask(item, "identifier") || ""), "button") ? null : item; });
  }
  for (const name in PLAYERS) {
    const c = hooked.has(name) ? null : cls(name); if (!c) continue;
    hooked.add(name);
    for (const sel of DRAWS) if (c.call("instancesRespondToSelector:", sel)) hook(name, sel, (self, orig) => { const r = orig(); hide(self, PLAYERS[name]); return r; });
  }
  return hooked.size;
}
function redraw() {                           // players on the screen; the others draw themselves when they appear
  let n = 0;
  for (const name in PLAYERS) if (hooked.has(name)) for (const v of views(name)) { if (has(v, "configureLeadingButton")) v.call("configureLeadingButton"); hide(v, PLAYERS[name]); v.call("setNeedsLayout"); n++; }
  return n;
}
onSwitch(v => { on = !!v; redraw(); });
onPrefs(() => redraw());
const all = 1 + Object.keys(PLAYERS).length, names = () => [...hooked].join(", ") || "none";
if (start() < all) {
  let tries = 0;
  const again = () => { const before = hooked.size; if (start() > before) { log("found:", names()); redraw(); } if (hooked.size < all && ++tries < 60) after(2, again); else if (hooked.size < all) log("iOS has only:", names()); };
  after(2, again);
}
after(1, () => log("No Favorite Button", VERSION, "ready, on", device.system + ", found:", names() + ", players on screen:", redraw()));
