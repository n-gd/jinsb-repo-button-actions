// No Favorite Button for jinsb, iOS 27: removes the star from the player on the Lock Screen and in Control Center.
//
// The player has a place of its own for that button, the leading one. iOS is told that the app has nothing for that place,
// and the button is hidden whenever the player or the button draws itself. Other apps can have another button there, so
// those keep it unless its name fits. The log tells which buttons the player on the Lock Screen has.
// On iOS 27 the player of the Lock Screen is drawn by another process, MediaRemoteUI, and SpringBoard only shows its picture
// in a frame. There the place of the star is cut out of the picture, and a clear view over it takes the touches.
const VERSION = "1.3";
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
function onLockScreen() { if (!planned && Date.now() - looked > 5000) { planned = true; looked = Date.now(); after(0.3, () => { redraw(); guard("frames", findHosts); }); after(1.5, () => { redraw(); guard("frames", findHosts); guard("report", report); }); } }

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
  watch(HOST, ["viewDidLayoutSubviews", "setVisibility:", "setPresentationMode:"], checkHost);
  watch(LOCK, ["layoutSubviews", "updateVisibility"], onLockScreen); watch("MRULockscreenViewController", ["setOnScreen:"], onLockScreen); watch("CSCoverSheetViewController", ["viewDidAppear:"], onLockScreen);
  return hooked.size;
}

// ---- the player that MediaRemoteUI draws ----
const HOST = "ACUISActivityHostViewController", DRAWER = /MediaRemoteUI(?!Service)/i, STAR_WIDE = 68, STAR_TALL = 52;      // the star's corner: at the bottom, on the left
const hosts = new Map();                      // the frames iOS has made, by their hash
let lastApp = "";
function drawerOf(host) {                     // the process that draws it, as far as iOS tells
  const scene = ask(host, "activitySceneDescriptor"), activity = ask(scene, "activityDescriptor"), names = [];
  for (const [o, sel] of [[activity, "platterTargetBundleIdentifier"], [activity, "sceneTargetBundleIdentifiers"], [ask(scene, "configuration"), "targetBundleIdentifier"], [scene, "description"], [activity, "description"]]) {
    try { const v = ask(o, sel); if (v) names.push(typeof v === "string" ? v : typeof v.call === "function" ? String(v.call("description")) : JSON.stringify(v)); } catch (e) { }
  }
  return names.join(" ");
}
function cut(h, view, size) {
  const [w, t] = size, key = size.join();
  if (!h.mask) {
    const part = () => { const v = cls("UIView").alloc().initWithFrame_([0, 0, 1, 1]); v.setBackgroundColor_(cls("UIColor").blackColor()); return v; };
    h.mask = cls("UIView").alloc().initWithFrame_([0, 0, w, t]); h.parts = [part(), part()]; for (const p of h.parts) h.mask.addSubview_(p);
    h.guard = cls("UIView").alloc().initWithFrame_([0, 0, 1, 1]); h.guard.setBackgroundColor_(cls("UIColor").call("colorWithRed:green:blue:alpha:", 1, 1, 1, 0.01));
    h.guard.call("setTag:", OURS + 1);
    whenGone(h.guard, "removeFromSuperview", 0); whenGone(view, "setMaskView:", 0);
    const above = view.call("superview"), old = above && above.call("viewWithTag:", OURS + 1); if (old) old.call("removeFromSuperview");      // of the version before
  }
  if (h.key !== key) { h.key = key; h.mask.setFrame_([0, 0, w, t]); h.parts[0].setFrame_([0, 0, w, t - STAR_TALL]); h.parts[1].setFrame_([STAR_WIDE, t - STAR_TALL, w - STAR_WIDE, STAR_TALL]); }
  if (!h.cut) { h.cut = true; view.setMaskView_(h.mask); }
  const above = view.call("superview"); if (!above) return;
  const [x, y] = view.call("frame").map(Number), place = [x, y + t - STAR_TALL, STAR_WIDE, STAR_TALL].join();
  if (h.place !== place) { h.place = place; h.guard.setFrame_(place.split(",").map(Number)); }
  const now = h.guard.call("superview"); if (!now || String(now.call("hash")) !== String(above.call("hash"))) above.call("addSubview:", h.guard);
}
function mend(h, view) { if (h.cut) { h.cut = false; view.setMaskView_(null); h.guard.call("removeFromSuperview"); h.place = null; } }
function checkHost(host) {
  if (!host.call("isViewLoaded")) return;
  const view = host.call("view"), window = view.call("window"), id = String(host.call("hash"));
  if (!window) { const old = hosts.get(id); if (old) { mend(old, view); hosts.delete(id); } return; }      // iOS lays it out again when it comes back
  let h = hosts.get(id); if (!h) hosts.set(id, h = { host, drawer: drawerOf(host) });
  const size = view.call("bounds").slice(2).map(Number), [w, t] = size, where = String(ask(window, "className")); if (w < 1 || t < 1) return;
  const app = playing() || lastApp; lastApp = app;
  // A Live Activity of an app is never taller than 160 points, the player is.
  const ids = h.drawer.match(/\b[a-z][\w-]*(?:\.[\w-]+){2,}/gi) || [], player = DRAWER.test(h.drawer) || t > 161 && ids.every(i => /^com\.apple\.(?!MediaRemoteUIService)/.test(i)), fits = w > 250 && w < 450 && t > 120 && t < 260 && !/Aperture|Banner/i.test(where);
  const gone = on && player && fits && (app === MUSIC || !app || pref("apps") === "Every app");
  once(["frame:", Math.round(w) + "x" + Math.round(t), "in", where + ", drawn by", ids.slice(0, 3).join(" ") || h.drawer.slice(0, 120) || "unknown", "for", app || "unknown app", gone ? "star cut out" : "left alone"].join(" "));
  if (gone) cut(h, view, size); else mend(h, view);
}
function findHosts() {                        // those made before the tweak: iOS lists the controllers of its windows
  const c = cls(HOST); if (!c) return once("no " + HOST + " here");
  const left = (cls("UIWindow") ? cls("UIWindow").call("allWindowsIncludingInternalWindows:onlyVisibleWindows:", true, false) : []).map(w => ask(w, "rootViewController")).filter(Boolean), names = new Set(); let n = 0, steps = 0;
  while (left.length && steps++ < 600) {
    const v = left.pop(); if (v.isKindOfClass_(c)) { n++; guard("frame", () => checkHost(v)); continue; }
    const name = String(ask(v, "className")); if (/Activity|Media|NowPlaying|Hosted|Adjunct|Scene/.test(name)) names.add(name);
    left.push(...(ask(v, "childViewControllers") || [])); const over = ask(v, "presentedViewController"); if (over) left.push(over);
  }
  if (!n) once("no frame found among " + steps + " controllers: " + ([...names].slice(0, 15).join(", ") || "none like it"));
}
const checkHosts = () => { for (const h of [...hosts.values()]) guard("frame", () => checkHost(h.host)); };

function redraw() {                           // players on the screen; the others draw themselves when they appear
  let n = 0;
  for (const name in PLAYERS) if (hooked.has(name)) for (const v of views(name)) guard(name, () => { if (!on && has(v, "configureLeadingButton")) v.call("configureLeadingButton"); checkPlayer(v, PLAYERS[name]); n++; });
  for (const name of BUTTONS) if (hooked.has(name)) for (const b of views(name)) guard(name, () => checkButton(b));
  checkHosts();
  return n;
}
onSwitch(v => { on = !!v; redraw(); });
onPrefs(() => redraw());
const names = () => [...hooked].join(", ") || "none";
start(); let tries = 0;
const again = () => { const before = hooked.size; if (start() > before) { log("found:", names()); redraw(); } if (++tries < 60) after(2, again); };
after(2, again);
every(4, checkHosts);                         // another app can start to play in the same frame
after(1, () => { guard("frames", findHosts); const n = redraw(); log("No Favorite Button", VERSION, "ready, on", device.system + ", found:", names() + ", players on screen:", n); });
