// Camera Probe for jinsb, iOS 27. Temporary: it logs the ways in which Camera could be started with the 0.5x lens, for
// Boutons. It takes no photo. Values that could be personal (places, dates, albums) stay out. Once, it presses 0.5x in Camera.
// Apps name their buttons only while iOS's accessibility for apps is on: it is turned on for that and put back afterwards.
const VERSION = "0.2", CAMERA = "com.apple.camera";
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel);
const ask = (o, sel, ...args) => has(o, sel) ? o.call(sel, ...args) : null;
const short = (t, n = 90) => { t = typeof t === "object" && t !== null ? JSON.stringify(t) : String(t); return t.length > n ? t.slice(0, n) + "..." : t; };
const report = [];
function note(...words) { const l = words.join(" "); report.push(l); log(l); }
function part(name, run) { try { run(); } catch (e) { note(name, "failed:", short(e && e.message || e)); } }

// 1. What Camera offers to Shortcuts
function intents() {
  if (!cls("LNMetadataProvider")) return note("INTENTS: none here");
  const p = cls("LNMetadataProvider").new(), enums = ask(p, "enumsForBundleIdentifier:error:", CAMERA, 0) || [];
  for (const id of ask(p, "actionIdentifiersForBundleIdentifier:error:", CAMERA, 0) || []) {
    const params = ask(ask(p, "actionForBundleIdentifier:andActionIdentifier:error:", CAMERA, id, 0), "parameters") || [];
    note("INTENT", id + ":", params.map(q => ask(q, "name") + (ask(q, "isOptional") ? "?" : "")).join(", ") || "no options");
  }
  for (const e of enums) note("CHOICE", ask(e, "identifier") + ":", (ask(e, "cases") || []).map(c => ask(c, "identifier")).join(", "));
}

// 2. Which lens names Camera's own links understand. Camera's code is asked, nothing is opened.
function links() {
  const b = cls("NSBundle").call("bundleWithPath:", "/System/Library/PrivateFrameworks/CameraUI.framework");
  if (!cls("CAMURLConfigurationRequest") && b) b.call("load");
  const c = cls("CAMURLConfigurationRequest");
  if (!c) return note("LINKS: no such class");
  const device = name => { const r = c.call("alloc").call("initWithQueryDictionary:", { capturemode: "photo", capturedevice: name }); return r ? Number(ask(r, "requestedCaptureDevice")) + "/" + Number(ask(r, "requestedCaptureMode")) : "refused"; };
  const unknown = device("nonsense"), names = ["back", "front", "rear", "backwide", "backultrawide", "ultrawide", "ultra-wide", "backsuperwide", "superwide", "super-wide", "back-superwide", "back-ultrawide", "backUltraWide", "backSuperWide", "ultraWide", "superWide", "wide", "backtele", "telephoto", "backdual", "backtriple", "0.5", "0.5x"];
  note("LINKS: unknown =", unknown + ";", names.map(n => [n, device(n)]).filter(x => x[1] !== unknown).map(x => x.join(" = ")).join(", ") || "none known");
  note("PREFERENCES class:", ["setCaptureConfiguration:", "writePreferences", "_setUnderlyingUserDefaults:"].map(s => s + (ask(cls("CAMUserPreferences"), "instancesRespondToSelector:", s) ? " yes" : " no")).join(", "));
}

// 3. What Camera writes down when it is left
const ABOUT = /device|zoom|lens|mode|timeout|reset|config|preserve/i, PRIVATE = /locat|album|identif|librar|uuid|trip|date/i;
const stored = () => cls("NSUserDefaults").standardUserDefaults().call("persistentDomainForName:", CAMERA) || {};
const open = k => ABOUT.test(k) && !PRIVATE.test(k);
let known = {};
function look(first) {
  const now = stored(), keys = Object.keys(now);
  if (first) {
    log("STORED:", keys.length, "settings");
    const shown = keys.filter(open).sort(); for (let i = 0; i < shown.length; i += 4) log("  ", shown.slice(i, i + 4).map(k => k.replace("CAMUserPreference", "~") + " = " + short(now[k], 60)).join(" | "));
  } else {
    const changed = [...new Set([...keys, ...Object.keys(known)])].filter(k => JSON.stringify(known[k]) !== JSON.stringify(now[k]));
    if (!changed.length) log("CHANGED: nothing");
    for (const k of changed) log("CHANGED:", k, open(k) ? short(known[k]) + " -> " + short(now[k]) : "");
  }
  known = now;
}

// 4. Whether the 0.5x button on Camera's screen can be found by its name and pressed
const HALF = /(^|[^\d])0?[.,]5($|[^\d])/, KEY = "ApplicationAccessibilityEnabled", CACHES = ["com.apple.accessibility.cache.app.ax", "com.apple.accessibility.cache.ax"];
const defaults = cls("NSUserDefaults").alloc().call("initWithSuiteName:", "com.apple.Accessibility");
let front = null, done = false, old;                 // old: what the setting was, undefined while it is not changed
function names(value) {
  if (value === null) defaults.call("removeObjectForKey:", KEY); else defaults.call("setObject:forKey:", value, KEY);
  defaults.call("synchronize"); CACHES.forEach(n => post(n));
}
function turnOn() { if (old !== undefined) return; old = defaults.call("objectForKey:", KEY); if (old === undefined) old = null; note("NAMES: the setting was", short(old)); names(true); }
function putBack() { if (old === undefined) return; names(old); old = undefined; log("NAMES: put back"); }
const called = e => ["label", "value", "identifier"].map(s => ask(e, s)).filter(t => typeof t === "string" && t).join("/");
function elements() {
  const c = cls("AXElement"), app = c && ask(c, "primaryApp"); if (!app) return note("SCREEN:", c ? "no app" : "no such class"), [];
  for (const sel of ["visibleElements", "explorerElements", "children"]) { const all = ask(app, sel) || []; if (all.length) return note("SCREEN", sel + ":", all.length, all.slice(0, 40).map(e => short(called(e), 30)).join(" | ")), all; }
  note("SCREEN: nothing, app", String(ask(app, "bundleId")), "pid", String(ask(app, "pid"))); return [];
}
function touch(frame) {
  const E = cls("AXEventRepresentation"), B = cls("AXBackBoardServer"), at = [frame[0] + frame[2] / 2, frame[1] + frame[3] / 2]; if (!E || !B) return note("TOUCH: not possible");
  const send = type => B.server().call("postEvent:systemEvent:", E.call("touchRepresentationWithHandType:location:", type, at), true);
  send(1); after(0.06, () => send(6)); note("TOUCH: at", at.map(Math.round).join(" "));
}
function press(tries) {
  if (front !== CAMERA || done) return;
  const all = elements(), half = all.find(e => HALF.test(called(e)));
  if (!half) { if (!all.length) turnOn(); if (tries > 0) return after(1.2, () => part("PRESS", () => press(tries - 1))); done = true; putBack(); return note("PRESS: no 0.5x button found"); }
  done = true; const frame = (ask(half, "frame") || []).map(Number), ok = ask(half, "press");
  note("PRESS:", called(half), "at", frame.map(Math.round).join(" "), "->", short(ok));
  after(1, () => { part("TOUCH", () => { if (!ok && front === CAMERA && frame.length === 4) touch(frame); }); after(1, () => { putBack(); log("DONE: does Camera show 0.5x now? Go to the Home Screen and send this log."); }); });
}

hook("SpringBoard", "frontDisplayDidChange:", (self, orig, display) => {
  orig();
  const id = has(display, "bundleIdentifier") ? display.bundleIdentifier() : null, before = front;
  front = id;
  if (id === CAMERA && before !== CAMERA) { log("Camera opened"); if (!done) after(1, () => part("PRESS", () => press(4))); }
  if (before === CAMERA && id !== CAMERA) { log("Camera left"); part("NAMES", putBack); after(2, () => { part("STORED", () => look(false)); if (done && report.length) { log("==== all results again ===="); report.splice(0).forEach(l => log(l)); log("==== end ===="); } }); }
});
onSwitch(on => { if (!on) putBack(); });
log("Camera Probe", VERSION, "on", device.model, device.system);
after(1, () => part("INTENTS", intents)); after(2, () => part("STORED", () => look(true))); after(3, () => part("LINKS", links));
after(4, () => log("READY: open Camera and touch nothing for 8 seconds."));
