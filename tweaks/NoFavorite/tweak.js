// No Favorite Button for jinsb, iOS 27: removes the star from the player on the Lock Screen and in Control Center.
//
// The player has a place of its own for that button, the leading one. iOS is told that the app has nothing for that place,
// and the button is hidden whenever the player or the button draws itself. Other apps can have another button there, so
// those keep it unless its name fits. The log tells which buttons the player on the Lock Screen has.
const VERSION = "1.2.1";
const CONTROLS = "MRUTransportControls", LOCK = "MRULockscreenView", MUSIC = "com.apple.Music", STAR = /fav|like|love|\bstar\b|rating|wish/i;
const PLAYERS = { MRUNowPlayingTransportControlsView: "Lock Screen player", "MediaControls.NowPlayingTransportControlsView": "Control Center player" };
const BUTTONS = ["MRUTransportButton", "MediaControls.TransportButton"];
const PLAYER_DRAWS = ["layoutSubviews", "updateVisibility", "configureLeadingButton", "setTransportControls:"], BUTTON_DRAWS = ["layoutSubviews", "setTransportControlItem:", "setAsset:animated:"];
const LEADING = "UIA.MediaControls.NowPlaying.LeadingButton", OURS = 260127;        // OURS marks a button hidden here
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel);
const ask = (o, sel) => has(o, sel) ? o.call(sel) : null;
let on = true, real = false;
const seen = new Set(), hooked = new Set();
function once(line) { if (!seen.has(line) && seen.size < 60) { seen.add(line); log(line); } }

function playing() { const c = cls("SBMediaController"), app = ask(c && c.call("sharedInstance"), "nowPlayingApplication"); return String(ask(app, "bundleIdentifier") || ""); }
// The player knows its app even when SpringBoard names none, as after a long pause.
const appOf = view => String(ask(ask(ask(ask(view, "delegate"), "nowPlayingController"), "metadataController"), "bundleID") || "") || playing();
// What an item or a button is called: the name of its command, and of its picture
function nameOf(o) {
  const item = ask(o, "transportControlItem"), names = [];
  for (const x of [o, item]) for (const y of [x, ask(x, "asset")]) for (const sel of ["identifier", "symbolName", "accessibilityIdentifier", "accessibilityLabel"]) names.push(ask(y, sel));
  return [...new Set(names.filter(n => typeof n === "string" && n))].join(" ");
}
function goes(app, name, where) {
  const star = STAR.test(name), gone = app === MUSIC || star && (!app || pref("apps") === "Every app");
  once(`${where}, ${app || "unknown app"}: ${name || "no name"}, ${gone ? "removed" : "kept"}`);
  return gone;
}
function show(button, gone) {
  const marked = Number(button.call("tag")) === OURS;
  if (gone) { if (!marked) button.call("setTag:", OURS); if (!button.call("isHidden")) button.call("setHidden:", true); }
  else if (marked) { button.call("setTag:", 0); button.call("setHidden:", false); }
}

const leading = view => has(view, "leadingButton") ? view.call("leadingButton") : (ask(view, "subviews") || []).find(b => b.isKindOfClass_(cls("UIControl")) && (ask(b, "accessibilityIdentifier") === LEADING || STAR.test(nameOf(b)))) || null;
function checkPlayer(view, where) {
  const button = leading(view);
  if (!button) return once(where + ": no leading button found");
  let gone = false;
  if (on) {
    const controls = ask(view, "transportControls"); let item = null;
    if (controls) { real = true; try { item = ask(controls, "leadingItem"); } finally { real = false; } }
    gone = goes(appOf(view), nameOf(item) || nameOf(button), where);
  }
  show(button, gone);
}
// A star that sits somewhere else
function checkButton(button) {
  const name = nameOf(button); if (!STAR.test(name) && !name.includes(LEADING)) return;
  if (Number(button.call("tag")) === OURS && button.call("isHidden") && on) return;
  show(button, on && goes(playing(), name, "button"));
}

// What the Lock Screen shows, for the log
let reports = 0, planned = false, looked = 0;
function report() {
  planned = false; if (++reports > 4) return;
  const players = Object.keys(PLAYERS).filter(n => cls(n)).flatMap(n => views(n)).filter(v => v.call("window"));
  for (const view of players) for (const b of ask(view, "subviews") || []) if (b.isKindOfClass_(cls("UIControl")))
    once(["on screen:", ask(b, "className"), nameOf(b) || "no name", b.call("isHidden") ? "hidden" : "visible", "at", (b.call("frame") || []).map(n => Math.round(n)).join(" "), "in", ask(view.call("window"), "className")].join(" "));
  if (!players.length) once("no player known here. Views: " + ([...new Set(views("UIView").map(v => String(ask(v, "className"))).filter(n => /MRU|Media|Playing|Transport/.test(n)))].slice(0, 20).join(", ") || "none about media"));
}
function onLockScreen() { if (!planned && Date.now() - looked > 5000) { planned = true; looked = Date.now(); after(0.3, redraw); after(1.5, () => { redraw(); guard("report", report); }); } }

const guard = (what, run) => { try { run(); } catch (e) { once(what + " failed: " + (e && e.message || e)); } };
function start() {                            // iOS can load the player after the tweak
  if (!hooked.has(CONTROLS) && cls(CONTROLS)) {
    hooked.add(CONTROLS);
    hook(CONTROLS, "leadingItem", (self, orig) => { const item = orig(); return item && on && !real && goes(playing(), nameOf(item), "item") ? null : item; });
  }
  const watch = (name, selectors, then) => {
    const c = hooked.has(name) ? null : cls(name); if (!c) return;
    hooked.add(name);
    for (const sel of selectors) if (c.call("instancesRespondToSelector:", sel)) hook(name, sel, (self, orig) => { const r = orig(); guard(name, () => then(self)); return r; });
  };
  for (const name in PLAYERS) watch(name, PLAYER_DRAWS, view => checkPlayer(view, PLAYERS[name]));
  for (const name of BUTTONS) watch(name, BUTTON_DRAWS, checkButton);
  watch(LOCK, ["layoutSubviews", "updateVisibility"], onLockScreen); watch("MRULockscreenViewController", ["setOnScreen:"], onLockScreen); watch("CSCoverSheetViewController", ["viewDidAppear:"], onLockScreen);
  return hooked.size;
}
function redraw() {                           // players on the screen; the others draw themselves when they appear
  let n = 0;
  for (const name in PLAYERS) if (hooked.has(name)) for (const v of views(name)) guard(name, () => { if (!on && has(v, "configureLeadingButton")) v.call("configureLeadingButton"); checkPlayer(v, PLAYERS[name]); n++; });
  for (const name of BUTTONS) if (hooked.has(name)) for (const b of views(name)) guard(name, () => checkButton(b));
  return n;
}
onSwitch(v => { on = !!v; redraw(); });
onPrefs(() => redraw());
const names = () => [...hooked].join(", ") || "none";
start(); let tries = 0;
const again = () => { const before = hooked.size; if (start() > before) { log("found:", names()); redraw(); } if (++tries < 60) after(2, again); };
after(2, again);
after(1, () => { const n = redraw(); log("No Favorite Button", VERSION, "ready, on", device.system + ", found:", names() + ", players on screen:", n); });
