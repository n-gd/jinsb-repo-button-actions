// Camera Probe for jinsb, iOS 27. Temporary: it logs the ways in which Camera could be started with the 0.5x lens, for
// Boutons. It takes no photo and changes no setting. Values that could be personal (places, dates, albums) stay out.
const VERSION = "0.1", CAMERA = "com.apple.camera";
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel);
const ask = (o, sel, ...args) => has(o, sel) ? o.call(sel, ...args) : null;
const short = (t, n = 90) => { t = typeof t === "object" && t !== null ? JSON.stringify(t) : String(t); return t.length > n ? t.slice(0, n) + "..." : t; };
function part(name, run) { try { run(); } catch (e) { log(name, "failed:", short(e && e.message || e)); } }

// 1. What Camera offers to Shortcuts
function intents() {
  if (!cls("LNMetadataProvider")) return log("INTENTS: none here");
  const p = cls("LNMetadataProvider").new(), enums = ask(p, "enumsForBundleIdentifier:error:", CAMERA, 0) || [];
  for (const id of ask(p, "actionIdentifiersForBundleIdentifier:error:", CAMERA, 0) || []) {
    const params = ask(ask(p, "actionForBundleIdentifier:andActionIdentifier:error:", CAMERA, id, 0), "parameters") || [];
    log("INTENT", id + ":", params.map(q => ask(q, "name") + (ask(q, "isOptional") ? "?" : "")).join(", ") || "no options");
  }
  for (const e of enums) log("CHOICE", ask(e, "identifier") + ":", (ask(e, "cases") || []).map(c => ask(c, "identifier")).join(", "));
}

// 2. Which lens names Camera's own links understand. Camera's code is asked, nothing is opened.
function links() {
  const b = cls("NSBundle").call("bundleWithPath:", "/System/Library/PrivateFrameworks/CameraUI.framework");
  if (!cls("CAMURLConfigurationRequest") && b) b.call("load");
  const c = cls("CAMURLConfigurationRequest");
  if (!c) return log("LINKS: no such class");
  const device = name => { const r = c.call("alloc").call("initWithQueryDictionary:", { capturemode: "photo", capturedevice: name }); return r ? Number(ask(r, "requestedCaptureDevice")) + "/" + Number(ask(r, "requestedCaptureMode")) : "refused"; };
  const unknown = device("nonsense"), names = ["back", "front", "rear", "backwide", "backultrawide", "ultrawide", "ultra-wide", "backsuperwide", "superwide", "super-wide", "back-superwide", "back-ultrawide", "backUltraWide", "backSuperWide", "ultraWide", "superWide", "wide", "backtele", "telephoto", "backdual", "backtriple", "0.5", "0.5x"];
  log("LINKS: unknown =", unknown + ";", names.map(n => [n, device(n)]).filter(x => x[1] !== unknown).map(x => x.join(" = ")).join(", ") || "none known");
  log("PREFERENCES class:", ["setCaptureConfiguration:", "writePreferences", "_setUnderlyingUserDefaults:"].map(s => s + (ask(cls("CAMUserPreferences"), "instancesRespondToSelector:", s) ? " yes" : " no")).join(", "));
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

// 4. Whether the buttons on Camera's screen can be found by their names
let looked = false;
function screen() {
  const c = cls("AXElement"), app = c && ask(c, "primaryApp");
  if (!app) return log("SCREEN:", c ? "no app" : "no such class");
  for (const sel of ["visibleElements", "explorerElements"]) {
    const all = ask(app, sel) || [];
    log("SCREEN", sel + ":", all.length, all.slice(0, 30).map(e => short(ask(e, "label"), 24)).join(" | "));
    if (all.length) return;
  }
}

let front = null;
hook("SpringBoard", "frontDisplayDidChange:", (self, orig, display) => {
  orig();
  const id = has(display, "bundleIdentifier") ? display.bundleIdentifier() : null, before = front;
  front = id;
  if (id === CAMERA && before !== CAMERA) { log("Camera opened"); if (!looked) after(3, () => { if (front === CAMERA) { looked = true; part("SCREEN", screen); } }); }
  if (before === CAMERA && id !== CAMERA) { log("Camera left"); after(2, () => part("STORED", () => look(false))); }
});
log("Camera Probe", VERSION, "on", device.model, device.system);
after(1, () => part("INTENTS", intents)); after(2, () => part("STORED", () => look(true))); after(3, () => part("LINKS", links));
after(4, () => log("READY: open Camera, tap 0.5x, wait 4 seconds, take a photo, go to the Home Screen, wait 3 seconds, then send this log."));
