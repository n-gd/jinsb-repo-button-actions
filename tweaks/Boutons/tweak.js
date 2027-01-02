// Boutons for jinsb, iOS 27. By n-gd, made from Triggr Lite by Jond_ie (github.com/Jond-ie/jinsb-repo, GPL-3.0),
// changed since December 2026.
//
// Each trigger is a setting that holds the name of an entry in ACTIONS. Rules can give it another one for an app or a
// situation (WHEN). With nothing assigned, the press goes to iOS.

const NONE = "None";
const setting = (key, normal, low, high) => { const v = Number(pref(key)); return Math.min(high, Math.max(low, Number.isFinite(v) && pref(key) !== null ? v : normal)) / 1000; };
const gap = () => setting("gapMs", 250, 100, 600);            // longest time from a release to the next press of the same series
const holdTime = () => setting("holdMs", 400, 200, 1000);     // seconds until a press is a hold

// ---- SpringBoard ----
const sb = () => cls("UIApplication").sharedApplication();
const has = (obj, sel) => !!obj && !!obj.call("respondsToSelector:", sel);
const shared = (name, accessor) => {
  const c = cls(name);
  return has(c, accessor || "sharedInstance") ? c.call(accessor || "sharedInstance") : null;
};
// Per-screen controllers (switcher, Control Center, Reachability) belong to the window scene on iOS 27.
function onScene(accessor) {
  const app = sb();
  const scene = app.activeDisplayWindowScene() || app.embeddedDisplayWindowScene();
  return has(scene, accessor) ? scene.call(accessor) : null;
}
// Sends the message if the object has it.
function send(obj, sel, ...args) {
  if (!has(obj, sel)) { log("not available:", sel); return null; }
  return obj.call(sel, ...args);
}

let frontApp = null, frontName = "", lastApp = null;        // null = Home Screen, or not known yet
function noteFront(id, name) {
  frontName = name || "";
  if (id === frontApp) return;
  if (frontApp) lastApp = frontApp;
  frontApp = id;
}
const appIds = {};                            // name => identifier, for apps given by their name
function findApp(text) {                      // an identifier has a dot, everything else is a name
  const name = plain(text);
  if (!name || name.includes(".") && !name.includes(" ")) return String(text).trim();
  if (appIds[name]) return appIds[name];
  const all = send(shared("SBApplicationController"), "allInstalledApplications"), list = Array.isArray(all) ? all : all ? all.call("allObjects") : [];
  const app = list.find(a => plain(send(a, "displayName")) === name);
  if (!app) { log("no app named", text); return null; }
  return appIds[name] = app.bundleIdentifier();
}
function openApp(app) { const id = app && findApp(app); if (id) send(sb(), "launchApplicationWithIdentifier:suspended:", id, false); }
const APPS = ["app", "app2", "app3", "app4", "app5"];
const appList = n => String(pref(APPS[n]) || "").split(",").map(a => a.trim()).filter(Boolean);

function stepVolume(up) { send(sb().volumeControl(), "changeVolumeByDelta:", (up ? 1 : -1) / 16); }

function openURL(text) {
  const url = text && cls("NSURL").call("URLWithString:", text);
  if (url) send(sb(), "openURL:options:completionHandler:", url, {}, null); else log("not a web address:", text);
}
const media = () => shared("SBMediaController");
const calls = () => shared("TUCallCenter");
const locked = () => { const l = shared("SBLockScreenManager", "sharedInstanceForMainDisplay") || shared("SBLockScreenManager"); return has(l, "isUILocked") && !!l.isUILocked(); };

// MediaRemote's commands. SBMediaController's changeTrack: refuses to go back on iOS 27.
// Players only restart a song that has played for a few seconds, and SpringBoard does not know the position. So the
// song goes back to its start first, and "previous" then always means the song before. Right after a skip it is there.
const NEXT = 4, PREVIOUS = 5, SEEK = 24;
let skippedAt = -9;
function mediaCommand(command, options) {     // false: not sent
  const m = media();
  return has(m, "_sendMediaCommand:options:") && m.call("_sendMediaCommand:options:", command, options || {}) !== false;
}
function skipSeconds(forward) {
  if (!mediaCommand(forward ? 17 : 18, { kMRMediaRemoteOptionSkipInterval: 15 })) log(forward ? "Skip Forward:" : "Skip Back:", "refused by iOS");
}
function nextTrack() {
  skippedAt = now();
  if (!mediaCommand(NEXT)) { log("Next Track: refused, trying changeTrack"); send(media(), "changeTrack:eventSource:", 1, 0); }
}
function previousTrack() {
  const back = how => { skippedAt = now(); const sent = mediaCommand(PREVIOUS); log("Previous Track:", how + ",", sent ? "sent" : "refused by iOS"); };
  if (now() - skippedAt < 2) return back("right after a skip");
  const sought = mediaCommand(SEEK, { kMRMediaRemoteOptionPlaybackPosition: 0 });
  after(0.25, () => back(sought ? "from the start of the song" : "the app cannot go to the start"));
}

// AirPods and Beats with noise control, while they play the iPhone's sound. Which modes there are depends on the model
// and its settings: "Off" can be turned off, and only newer ones have Adaptive.
const MODE = "AVOutputDeviceBluetoothListeningMode";
const CANCEL = MODE + "ActiveNoiseCancellation", TRANSPARENT = MODE + "AudioTransparency", ADAPTIVE = MODE + "Automatic", OFF = MODE + "Normal";
const modesOf = d => has(d, "availableBluetoothListeningModes") ? d.call("availableBluetoothListeningModes") || [] : [];
const noiseControlDevice = () => (send(shared("AVOutputContext", "sharedSystemAudioContext"), "outputDevices") || []).find(d => modesOf(d).length);
function setNoiseControl(choose) {            // choose: (current mode, modes it has) => mode
  const d = noiseControlDevice();
  if (!d) return log("no headphones with noise control are playing");
  const modes = modesOf(d), mode = choose(send(d, "currentBluetoothListeningMode"), modes);
  if (!modes.includes(mode)) return log("these headphones do not offer", String(mode).replace(MODE, ""));
  if (send(d, "setCurrentBluetoothListeningMode:error:", mode, 0) === false) log("the headphones refused", mode.replace(MODE, ""));
}

// Runs a shortcut by its name, the way Back Tap does: in the background, without the Shortcuts app.
function plain(name) { return String(name).normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim().toLowerCase(); }
// The list is read ahead, so a press does not wait for it, and again after each run.
let shortcuts = null;                         // plain name => identifier
function readShortcuts() {
  const list = send(shared("VCVoiceShortcutClient", "standardClient"), "accessibilityWorkflowsWithError:", 0);
  if (!Array.isArray(list)) { log("iOS did not give the list of shortcuts"); return null; }
  const names = list.map(s => send(s, "name"));
  shortcuts = new Map(); list.forEach((s, i) => { if (!shortcuts.has(plain(names[i]))) shortcuts.set(plain(names[i]), send(s, "identifier")); });
  return names;
}
function runShortcut(key) {
  const wanted = plain(pref(key) || ""), runner = cls("WFAccessibilityWorkflowRunnerClient");
  if (!wanted) return log("no shortcut name in the settings:", key);
  if (!runner) return log("iOS has no way to run a shortcut");
  if (!shortcuts || !shortcuts.has(wanted)) {
    const names = readShortcuts();
    if (!names) return;
    if (!shortcuts.has(wanted)) return log("no shortcut named", pref(key) + ".", "There are:", names.join(", ") || "none");
  } else after(3, readShortcuts);
  const run = kept[key] = runner.call("alloc").call("initWithWorkflowIdentifier:", shortcuts.get(wanted));
  send(run, "start");
}

// Takes a photo or records with the Camera app's own "start capture" app intent, which opens Camera and starts at once.
// Its options are read from iOS, as their names are not public: the mode, and the ultra wide camera (0.5x) if offered.
const CAMERA = "com.apple.camera", CAPTURES = { "Video 0.5x": ["video", "Record:"], "Photo 0.5x": ["photo", "Photo:"] };
const make = (name, sel, ...args) => cls(name).call("alloc").call(sel, ...args);
const captures = {}, openers = {}, lensChosen = {};      // mode => the action that starts, the one that only opens Camera, whether the first one takes 0.5x
function readCapture(name) {
  const [mode, tag] = CAPTURES[name], say = (...a) => { log(tag, ...a); return null; };
  if (!["LNMetadataProvider", "LNAction", "LNProperty", "LNValue", "WFLinkActionWorkflowRunnerClient"].every(n => cls(n))) return say("iOS has no app intents here");
  const provider = cls("LNMetadataProvider").new();
  const intent = send(provider, "actionForBundleIdentifier:andActionIdentifier:error:", CAMERA, "StartCaptureIntent", 0);
  if (!intent) return say("Camera has no start capture intent. It has:", (send(provider, "actionIdentifiersForBundleIdentifier:error:", CAMERA, 0) || []).join(", ") || "none");
  const enums = send(provider, "enumsForBundleIdentifier:error:", CAMERA, 0) || [], values = [];
  let right = false;
  for (const p of send(intent, "parameters") || []) {
    const name = send(p, "name"), type = send(p, "valueType"), id = has(type, "enumerationIdentifier") ? type.call("enumerationIdentifier") : null;
    const options = id && enums.find(e => send(e, "identifier") === id);
    if (!options) continue;                   // the timer
    const cases = (send(options, "cases") || []).map(c => send(c, "identifier")), lens = /device|lens|camera/i.test(name + id) && !/mode/i.test(name);
    const pick = cases.find(c => lens ? /ultra|super|0[._]?5/i.test(c) : c.toLowerCase() === mode);
    say(name, "can be", cases.join(", ") + ".", pick ? "Using " + pick : lens ? "No 0.5x among them" : "None used");
    if (!pick) continue;
    if (lens) lensChosen[mode] = true; else right = true;
    values.push(make("LNProperty", "initWithIdentifier:value:", name, make("LNValue", "initWithValue:valueType:", pick, type)));
  }
  if (!right) return say("no " + mode + " mode");             // else a photo could become a video, or the other way round
  const opening = send(provider, "actionForBundleIdentifier:andActionIdentifier:error:", CAMERA, "OpenCaptureModeIntent", 0), target = (send(opening, "parameters") || [])[0], type = send(target, "valueType");
  if (has(type, "enumerationIdentifier")) openers[mode] = make("LNAction", "initWithMetadata:bundleIdentifier:parameters:", opening, CAMERA,
    [make("LNProperty", "initWithIdentifier:value:", send(target, "name"), make("LNValue", "initWithValue:valueType:", mode, type))]);
  return captures[mode] = make("LNAction", "initWithMetadata:bundleIdentifier:parameters:", intent, CAMERA, values);
}
const runIntent = action => send(kept.capture = make("WFLinkActionWorkflowRunnerClient", "initWithLinkAction:bundleIdentifier:runSource:", action, CAMERA, 0), "start");

// iOS 27 offers only back and front there, not 0.5x. Then Camera is used the way VoiceOver does it: open it, lower its zoom,
// see whether that has worked, press the shutter. Apps describe their screen only while this setting is on, so it is
// turned on for these seconds and put back.
const DESCRIBE = "ApplicationAccessibilityEnabled";
function describing(on) {
  const store = kept.accessibility = kept.accessibility || make("NSUserDefaults", "initWithSuiteName:", "com.apple.Accessibility");
  const tell = () => { store.call("synchronize"); post("com.apple.accessibility.cache.app.ax"); post("com.apple.accessibility.cache.ax"); };
  if (on) { const was = store.call("objectForKey:", DESCRIBE); if (Number(was || 0)) return; kept.described = was === undefined ? null : was; store.call("setObject:forKey:", true, DESCRIBE); return tell(); }
  if (kept.described === undefined) return;
  if (kept.described === null) store.call("removeObjectForKey:", DESCRIBE); else store.call("setObject:forKey:", kept.described, DESCRIBE);
  kept.described = undefined; tell();
}
function cameraScreen() {
  const c = cls("AXElement"); let app = c && send(c, "primaryApp"); const id = send(app, "bundleId");
  if (!app || id && id !== CAMERA || !id && frontApp !== CAMERA) {
    const pid = Number(send(send(send(shared("SBApplicationController"), "applicationWithBundleIdentifier:", CAMERA), "processState"), "pid") || 0);
    const ui = pid > 0 && cls("AXUIElement") ? send(cls("AXUIElement"), "uiApplicationWithPid:", pid) : null; app = ui ? c.call("elementWithUIElement:", ui) : null;
  }
  const all = send(app, "visibleElements"); return Array.isArray(all) ? all : [];
}
const frameOf = e => (send(e, "frame") || []).map(Number), around = f => f.map(Math.round).join(" ");
const zoomOf = e => { const m = /^\D{0,3}(\d+(?:[.,]\d+)?)\s?[x×]$/i.exec(String(send(e, "value") || "").trim()); return m ? Number(m[1].replace(",", ".")) : null; };
function touchAt(x, y) {
  const event = type => send(send(cls("AXBackBoardServer"), "server"), "postEvent:systemEvent:", cls("AXEventRepresentation").call("touchRepresentationWithHandType:location:", type, [x, y]), true);
  event(1); after(0.06, () => event(6));      // down, up
}
// Ways to lower the zoom. The one that has worked is the first one the next time. 0.5x is the left one of the lens buttons.
const LOWER = { "step 2005": e => send(e, "performAction:", 2005), "step 2004": e => send(e, "performAction:", 2004),
  "touch": e => { const [x, y, w, h] = frameOf(e); touchAt(w > 80 ? x + w / 6 : x - 20, y + h / 2); } };
const SHUTTER = /prendre|take|shoot|shutter|capture|record|enreg|démarrer|scatta|registra|tomar|hacer|grabar|aufn|foto machen/i;
function shutterOf(all) {
  const named = all.find(e => SHUTTER.test(String(send(e, "label") || ""))); if (named) return named;
  const frames = all.map(frameOf), right = Math.max(...frames.map(f => f[0] + f[2])), low = Math.max(...frames.map(f => f[1] + f[3]));      // round, in the middle, below
  return all.find((e, i) => { const [x, y, w, h] = frames[i]; return w >= 50 && w < 120 && Math.abs(w - h) < 12 && Math.abs(x + w / 2 - right / 2) < 20 && y > low * 0.6; });
}
const WIDE = 0.52, WRONG = { photo: /vid|film|record|enreg/i, video: /photo/i };      // what the shutter is not called in that mode
function captureWide(mode, tag, start, open) {
  if (kept.wide) return log(tag, "still busy with the last one");
  kept.wide = true;
  const began = Date.now(), passed = () => (Date.now() - began) / 1000, wasOpen = frontApp === CAMERA, times = []; let again = false, rounds = 0;
  const end = why => { kept.wide = false; after(why ? 0 : 1, () => { if (!kept.wide) describing(false); }); if (why) { log(tag, why + ", so Camera chooses the lens"); runIntent(start); } };
  const step = (seconds, run) => after(seconds, () => { try { run(); } catch (e) { end("failed: " + (e && e.message || e)); } });
  const note = what => times.push(what + " " + passed().toFixed(1) + " s");
  const look = () => {
    const all = cameraScreen(), zoom = all.find(e => zoomOf(e) !== null), button = zoom && shutterOf(all);
    if (zoom && button && WRONG[mode].test(String(send(button, "label") || "")) && passed() < 3) return step(0.1, look);      // still in the other mode
    if (zoom) { note("seen"); return reach(all, zoom); }
    if (passed() > 6) return end(all.length ? "no zoom among " + all.length + " elements" : "its screen could not be read");
    if (!again && passed() > 2.5 && frontApp !== CAMERA && !locked()) { again = true; log(tag, "Camera did not open, opening it in " + mode + " mode"); open(); }
    step(0.1, look);
  };
  const ways = Object.keys(LOWER).sort((a, b) => (b === kept.lower) - (a === kept.lower));
  // One step tells how far a step goes, then the others follow without a look in between. The next time all go at once.
  const reach = (all, zoom) => {
    const from = zoomOf(zoom), way = ways[0];
    if (from <= WIDE) return step(0.12, () => shoot(all, from));
    if (!way || ++rounds > 8) return from < 0.7 ? shoot(all, from) : end("the zoom stays at " + from + "x");
    const count = way !== "touch" && way === kept.lower && kept.size ? Math.min(15, Math.max(1, Math.ceil((from - 0.5) / kept.size - 0.05))) : 1;
    for (let i = 0; i < count; i++) LOWER[way](zoom);
    let looks = 0;
    const see = () => {
      const now = cameraScreen(), e = now.find(e => zoomOf(e) !== null), to = e ? zoomOf(e) : null;
      if ((to === null || to === from || count > 1 && to > WIDE) && ++looks < 4) return step(0.08, see);
      log(tag, "zoom", from, "->", to === null ? "?" : to, "by", count, "x", way, "at", around(frameOf(zoom)));
      if (to !== null && to < from) { kept.lower = way; if (count === 1) kept.size = from - to; } else { ways.shift(); if (way === kept.lower) kept.lower = null; }
      if (!e) return end("the zoom went away");
      reach(now, e);
    };
    step(0.08, see);
  };
  const shoot = (all, zoom) => {
    note("zoom");
    const button = shutterOf(all); if (!button) return end("no shutter found");
    const ok = send(button, "press"), f = frameOf(button);
    if (!ok && f.length === 4) touchAt(f[0] + f[2] / 2, f[1] + f[3] / 2);
    note(ok ? "pressed" : "touched"); log(tag, zoom + "x, shutter", send(button, "label"), "at", around(f) + ":", times.join(", ")); end();
  };
  describing(true);
  if (openers[mode]) runIntent(openers[mode]); else open();
  step(wasOpen ? 0.4 : 0.1, look);            // Camera can still be in the other mode
}
function capture(name) {
  const [mode, tag] = CAPTURES[name], open = () => openURL("camera://configuration?capturemode=" + mode + "&capturedevice=back");
  const start = captures[mode] || readCapture(name);
  if (!start) return open();                  // at least Camera, in the right mode
  if (!lensChosen[mode] && cls("AXElement")) return captureWide(mode, tag, start, open);
  runIntent(start);
  after(2.5, () => {
    if (frontApp === CAMERA || locked()) return;
    log(tag, "Camera did not open, opening it in " + mode + " mode"); open();
  });
}

// Up to three actions, one after the other.
function runCombo(n) {
  const steps = ["A", "B", "C"].map(x => pref("combo" + n + x)).filter(name => ACTIONS[name] && !name.startsWith("Sequence"));
  if (!steps.length) return log("Sequence", n, "is empty");
  const next = () => { ACTIONS[steps.shift()](); if (steps.length) after(setting("comboMs", 300, 0, 3000), next); };
  next();
}
const STRENGTH = { Light: 0, Medium: 1, Strong: 2 };
const QUIET = ["Do Nothing", "Volume Up", "Volume Down", "Brightness Up", "Brightness Down"];
function vibrate(name) {
  const strength = pref("vibration");
  if (!(strength in STRENGTH) || QUIET.includes(name)) return;
  if (kept.strength !== strength) { kept.haptic = make("UIImpactFeedbackGenerator", "initWithStyle:", STRENGTH[strength]); kept.strength = strength; }
  kept.haptic.call("impactOccurred");
}
function stepBrightness(step) {
  const c = cls("BrightnessSystemClient"); if (!c) return;
  const level = Math.min(1, Math.max(0, cls("UIScreen").mainScreen().brightness() + step));
  send(kept.brightness = kept.brightness || c.new(), "setProperty:forKey:", level, "DisplayBrightness");
}
// keep: identifiers of the apps that stay. In the app switcher the card in the middle counts as the app in use.
const coordinator = () => shared("SBMainSwitcherControllerCoordinator");
const playingApp = () => { const app = send(media(), "nowPlayingApplication"); return app ? app.bundleIdentifier() : null; };
function closeApps(keep) {
  const switcher = coordinator(), list = send(switcher, "recentAppLayouts");
  const each = (a, f) => { if (Array.isArray(a)) a.forEach(f); else if (a) for (let i = 0, n = a.count(); i < n; i++) f(a.call("objectAtIndex:", i)); };
  const ids = new Set();
  each(list, layout => each(send(layout, "allItems"), item => { const id = send(item, "bundleIdentifier"); if (id && !keep.includes(id)) ids.add(id); }));
  ids.forEach(id => send(switcher, "_deleteAppLayoutsMatchingBundleIdentifier:", id));
}
function closeAll(keep) {                     // from the Home Screen: iOS would otherwise be left with an app on screen that is gone
  if (!frontApp && !switcherOpen()) return closeApps(keep);
  ACTIONS["Home Screen"](); after(0.5, () => closeApps(keep));
}
const switcherController = () => onScene("switcherController");
const switcherOpen = () => { if (bar.up) return true; const c = switcherController(); return has(c, "isMainSwitcherVisible") && !!c.isMainSwitcherVisible(); };
function middleCard() {                       // { card, id } of the app switcher, or null
  if (!switcherOpen()) return null;
  let best = null; const middle = cls("UIScreen").mainScreen().bounds()[2] / 2;
  for (const card of views("SBFluidSwitcherItemContainer")) {
    const [x, , w] = card.call("convertRect:toView:", card.bounds(), null), far = Math.abs(x + w / 2 - middle);
    if (!best || far < best.far) best = { card, far };
  }
  const item = best && (send(send(best.card, "appLayout"), "allItems") || [])[0]; if (!item) return null;
  return { card: best.card, id: send(item, "bundleIdentifier") };
}
const appInUse = () => { const m = middleCard(); return m ? m.id : frontApp; };
const terminate = id => send(shared("FBSystemService"), "terminateApplication:forReason:andReport:withDescription:completion:", id, 1, false, "Boutons: Quit App", null);
function quitApp() {
  const m = middleCard(); if (!m) return frontApp && terminate(frontApp);
  const screen = send(switcherController(), "contentViewController");
  if (has(screen, "killContainer:forReason:")) screen.call("killContainer:forReason:", m.card, 1);       // as if it was swiped up
  else send(coordinator(), "_deleteAppLayoutsMatchingBundleIdentifier:", m.id);
}
function relaunchApp() { const id = appInUse(); if (!id) return; terminate(id); after(0.8, () => openApp(id)); }
// The addresses are those UIKit makes when an app opens its own settings. iOS refuses a private address, without a word,
// unless it is marked as one. Settings itself has no page: it just opens.
function openPrivate(text) {
  const workspace = send(cls("LSApplicationWorkspace"), "defaultWorkspace"), C = cls("_LSOpenConfiguration"), OPEN = "openURL:configuration:completionHandler:";
  if (!C || !has(workspace, OPEN)) return openURL(text);
  const how = C.new(); send(how, "setSensitive:", true); workspace.call(OPEN, cls("NSURL").call("URLWithString:", text), how, null);
}
const SETTINGS = "com.apple.Preferences";
function aboutApp(address) { const id = appInUse(); if (!id) return log("no app in use"); if (id === SETTINGS) return openApp(id); log("for", id); const url = address(id); if (url) openPrivate(url); }
function storePage(id) {
  const number = Number(send(send(cls("LSApplicationProxy"), "applicationProxyForIdentifier:", id), "itemID") || 0);
  if (!number) log("not from the App Store:", id);
  return number ? "itms-apps://apps.apple.com/app/id" + number : null;
}
const kept = {};              // objects that must outlive the action that made them
function keepAwake(on) {
  if (!on) { if (kept.awake) kept.awake.call("invalidate"); kept.awake = null; return; }
  kept.awake = send(sb().idleTimerGlobalCoordinator(), "acquireIdleTimerDisableAssertionForReason:", "Boutons");
  if (kept.awake) whenGone(kept.awake, "invalidate", 0);
}
// Settings, Accessibility, Touch, Vibration. iOS sets it with a C function, which stores the value and posts Darwin
// notifications: the first makes every process forget the value it has read, the others make them read it again.
function darwinPosters() {
  const posters = [];
  for (const [framework, name, create, selector] of [["Contacts", "CNChangeNotifierDarwinWrapper", c => c.new(), "postNotification:"], ["ClassKit", "CLSDarwinNotificationCenter", c => c.defaultCenter(), "postNotificationName:"]]) {
    if (!cls(name)) send(cls("NSBundle").call("bundleWithPath:", "/System/Library/Frameworks/" + framework + ".framework"), "load");
    const c = cls(name), poster = c && create(c);
    if (has(poster, selector)) posters.push(n => poster.call(selector, n));
  }
  return posters;
}
function toggleVibration() {
  const key = "VibrationDisabled", store = kept.accessibility = kept.accessibility || make("NSUserDefaults", "initWithSuiteName:", "com.apple.Accessibility");
  const off = !Number(store.call("objectForKey:", key) || 0), posters = kept.posters = kept.posters || darwinPosters();
  const post = n => posters.forEach(p => p(n));
  store.call("setObject:forKey:", off, key); store.call("synchronize");
  post("com.apple.accessibility.cache.VibrationDisabled");
  after(0.15, () => { post("com.apple.accessibility.vibration.disabled"); post("VibrationDisabledPreferenceDidChange"); });
  log("Vibration:", off ? "off" : "on");
  if (!off) after(0.5, () => make("UIImpactFeedbackGenerator", "initWithStyle:", 1).call("impactOccurred"));       // to feel that it is back
}
function toggleDoNotDisturb() {
  const c = cls("DNDModeAssertionService"), details = cls("DNDModeAssertionDetails");
  if (!c || !details) return;
  const dnd = kept.dnd = kept.dnd || c.call("serviceForClientIdentifier:", "com.apple.donotdisturb.control-center.module");
  if (send(dnd, "activeModeAssertionWithError:", 0)) return send(dnd, "invalidateAllActiveModeAssertionsWithError:", 0);
  send(dnd, "takeModeAssertionWithDetails:error:", send(details, "userRequestedAssertionDetailsWithIdentifier:modeIdentifier:lifetime:",
    "com.apple.control-center.manual-toggle", "com.apple.donotdisturb.mode.default", null), 0);
}

// Presses Camera Control the way an accessibility press does. SpringBoard has the button only if iOS thinks the phone has it.
const machTime = () => Math.round(cls("NSProcessInfo").processInfo().systemUptime() * 24e6);
const CAMERA_DOWN = "_handleButtonDownAtTimestamp:isAccessibilityEvent:", CAMERA_UP = "_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:";
function clickCamera(clicks) {
  const b = send(sb(), "captureHardwareButton");
  if (!b) return log("this iPhone has no Camera Control");
  const click = left => {
    const down = machTime();
    send(b, CAMERA_DOWN, down, true);
    after(0.08, () => { send(b, CAMERA_UP, machTime(), down, true); if (left > 1) after(0.08, () => click(left - 1)); });
  };
  click(clicks || (Number(b.call("valueForKey:", "_clickCountToActivateApp")) === 2 ? 2 : 1));      // Single or Double Click in Settings
}

// "// # Title" starts a group in the menus.
const ACTIONS = {
  "Do Nothing": () => {},
  // # Sequences
  "Sequence 1": () => runCombo(1),
  "Sequence 2": () => runCombo(2),
  "Sequence 3": () => runCombo(3),
  // # Apps
  "Open App 1": () => openApp(appList(0)[0]),
  "Open App 2": () => openApp(appList(1)[0]),
  "Open App 3": () => openApp(appList(2)[0]),
  "Open App 4": () => openApp(appList(3)[0]),
  "Open App 5": () => openApp(appList(4)[0]),
  "Shortcut 1": () => runShortcut("shortcut"),
  "Shortcut 2": () => runShortcut("shortcut2"),
  "Shortcut 3": () => runShortcut("shortcut3"),
  "Send to PC": () => post("com.ngd.dittolink.send"),            // DittoLink sends what is copied
  "PC Clipboard": () => post("com.ngd.dittolink.history"),       // DittoLink lists what was copied on the PC
  "Stickers": () => post("com.ngd.stickers.toggle"),             // the panel of Stickers
  "Open Link": () => openURL(String(pref("url") || "").trim()),
  "Last App": () => openApp(lastApp),
  "Music App": () => { const app = send(media(), "nowPlayingApplication"); if (app) openApp(app.bundleIdentifier()); },
  "Close Other Apps": () => closeApps([appInUse(), playingApp()]),
  "Close All but Music": () => closeAll([playingApp()]),
  "Close All Apps": () => closeAll([]),
  // # App in use
  "App Settings": () => aboutApp(id => "app-prefs:" + id),
  "App Notifications": () => aboutApp(id => "app-prefs:" + id + "&target=com.apple.settings.notifications"),
  "App Store Page": () => aboutApp(storePage),
  "Quit App": quitApp,
  "Relaunch App": relaunchApp,
  // # Music
  "Play / Pause": () => send(shared("SBMediaController"), "togglePlayPauseForEventSource:", 0),
  "Next Track": nextTrack,
  "Previous Track": previousTrack,
  "Forward 15 s": () => skipSeconds(true),
  "Back 15 s": () => skipSeconds(false),
  "Shuffle": () => mediaCommand(6),
  "Repeat": () => mediaCommand(7),
  "Volume Up": () => stepVolume(true),
  "Volume Down": () => stepVolume(false),
  "AirPlay": () => { const c = cls("MPMediaControls"); if (c) send(kept.airplay = c.new(), "present"); },
  // # AirPods
  "AirPods ANC / Transparency": () => setNoiseControl(now => now === CANCEL ? TRANSPARENT : CANCEL),
  "AirPods Next Mode": () => setNoiseControl((now, modes) => {
    const order = [OFF, TRANSPARENT, ADAPTIVE, CANCEL].filter(m => modes.includes(m));
    return order[(order.indexOf(now) + 1) % order.length];
  }),
  "AirPods ANC": () => setNoiseControl(() => CANCEL),
  "AirPods Transparency": () => setNoiseControl(() => TRANSPARENT),
  "AirPods Adaptive": () => setNoiseControl(() => ADAPTIVE),
  "AirPods ANC Off": () => setNoiseControl(() => OFF),
  // # Camera
  "Flashlight": () => {
    const light = shared("SBUIFlashlightController");
    if (!has(light, "setLevel:")) return;
    if (light.level() > 0) { light.call("setLevel:", 0); send(light, "coolDown"); }
    else { send(light, "warmUp"); light.call("setLevel:", Math.min(4, Math.max(1, Number(send(light, "_loadFlashlightLevel")) || 2))); }
  },
  "Photo 0.5x": () => capture("Photo 0.5x"),
  "Video 0.5x": () => capture("Video 0.5x"),
  "Camera": () => openApp("com.apple.camera"),
  "Camera Control": () => clickCamera(),
  "Screenshot": () => send(sb(), "takeScreenshot"),
  // # Sound & calls
  "Silent Mode": () => {
    const ringer = sb().ringerControl();
    if (!ringer) return;
    const muted = !!Number(ringer.call("valueForKey:", "_ringerMuted"));
    send(ringer, "setRingerMuted:withFeedback:reason:clientType:", !muted, true, "Boutons", 1);
  },
  "Vibration": toggleVibration,
  "Do Not Disturb": toggleDoNotDisturb,
  "Answer Call": () => { const c = calls(), call = send(c, "incomingCall"); if (call) send(c, "answerCall:", call); },
  "End Call": () => {
    const c = calls(), call = send(c, "incomingCall");
    if (call) send(c, "disconnectCall:", call); else send(c, "disconnectCurrentCallAndActivateHeld");
  },
  // # Go to
  "Home Screen": () => send(sb(), "_simulateHomeButtonPressWithCompletion:", null),
  "App Switcher": () => send(onScene("switcherController"), "toggleMainSwitcherWithSource:animated:", 1, true),
  "Control Center": () => {
    const cc = onScene("controlCenterController");
    if (cc && cc.isPresented()) send(cc, "dismissAnimated:", true); else send(cc, "presentAnimated:", true);
  },
  "Notifications": () => send(shared("SBCoverSheetPresentationManager", "sharedInstanceForMainDisplay"),
    "setCoverSheetPresented:animated:withCompletion:", true, true, null),
  "Spotlight": () => send(sb(), "_toggleSearch"),
  "Siri": () => {
    const c = cls("SiriSimpleActivationSource");
    if (!c) return;
    const source = c.new();                 // ignores an activation sent before it has connected
    after(0.5, () => source.call("activateFromSource:", 1));
  },
  "Reachability": () => send(onScene("reachabilityController"), "toggleReachability"),
  "Apple Pay": () => {                      // iOS's own double press of the side button
    const side = send(sb(), "lockHardwareButton");
    send(side && side.buttonActions(), "performDoublePressActions");
  },
  // # Screen
  "Lock": () => send(sb(), "_simulateLockButtonPress"),
  "Rotation Lock": () => {
    const lock = shared("SBOrientationLockManager");
    if (lock) lock.isUserLocked() ? lock.unlock() : lock.call("lock");
  },
  "Dark Mode": () => {
    const c = cls("UISUserInterfaceStyleMode"); if (!c) return;
    const mode = kept.style = kept.style || c.call("alloc").call("initWithDelegate:", null);
    send(mode, "setModeValue:", cls("UIScreen").mainScreen().traitCollection().userInterfaceStyle() === 2 ? 1 : 2);
  },
  "Keep Screen On": () => keepAwake(!kept.awake),
  "Brightness Up": () => stepBrightness(1 / 16),
  "Brightness Down": () => stepBrightness(-1 / 16),
  // # Network & power
  "Wi-Fi": () => { const w = sb().wifiManager(); if (w) send(w, "setWiFiEnabled:", !w.wiFiEnabled()); },
  "Bluetooth": () => { const b = shared("BluetoothManager"); if (b) send(b, "setEnabled:", !b.enabled()); },
  "Airplane Mode": () => { const a = sb().airplaneModeController(); if (a) send(a, "setInAirplaneMode:", !a.isInAirplaneMode()); },
  "Low Power Mode": () => { const p = shared("_PMLowPowerMode"); if (p) send(p, "setPowerMode:fromSource:", p.getPowerMode() ? 0 : 1, "Settings"); },
  "Power Off": () => send(shared("SBMainWorkspace"), "presentPowerDownTransientOverlay"),
};

// ---- hooks ----
const VERSION = "1.8";
let listening = 0; const refused = [];
function listen(name, sel, fn) { if (hook(name, sel, fn)) listening++; else refused.push(name + " " + sel); }

// ---- triggers ----
// In a hook, actions run just after it returns, so a press never waits for one. In a timer they run at once.
const BUTTONS = {
  "Action": "actionPress",
  "Action ×2": "actionDouble",
  "Action ×3": "actionTriple",
  "Action hold": "actionHold",
  "Action then hold": "actionPressHold",
  "Side": "lockPress",
  "Side ×2": "lockDouble",
  "Side ×3": "lockTriple",
  "Side hold": "lockHold",
  "Side then hold": "lockPressHold",
  "Side + Volume Up": "lockVolumeUp",
  "Side + Volume Down": "lockVolumeDown",
  "Action + Side": "lockAction",
  "Action + Volume Up": "actionVolumeUp",
  "Action + Volume Down": "actionVolumeDown",
  "Volume Up": "volumeUp",
  "Volume Up ×2": "volumeUpDouble",
  "Volume Up hold": "volumeUpHold",
  "Volume Down": "volumeDown",
  "Volume Down ×2": "volumeDownDouble",
  "Volume Down hold": "volumeDownHold",
  "Volume Up then Down": "volumeUpDown",
  "Volume Down then Up": "volumeDownUp",
  "Volume Up + Down": "volumeBoth",
  "Camera Control": "cameraPress",
  "Camera Control ×2": "cameraDouble",
  "Camera Control ×3": "cameraTriple",
  "Camera Control hold": "cameraHold",
  "Camera Control then hold": "cameraPressHold",
};
const plays = () => { const m = media(); return has(m, "isPlaying") && !!m.isPlaying(); };
const inApp = n => !!frontApp && appList(n).some(a => plain(a) === plain(frontApp) || plain(a) === plain(frontName)) && !holds("Lock Screen");
const WHEN = {
  "Always": () => true,
  "In App 1": () => inApp(0),
  "In App 2": () => inApp(1),
  "In App 3": () => inApp(2),
  "In App 4": () => inApp(3),
  "In App 5": () => inApp(4),
  "Home Screen": () => !frontApp && !holds("Lock Screen"),
  "Lock Screen": locked,
  "Music Playing": plays,
  "No Music": () => !plays(),
  "In a Call": () => !!send(calls(), "hasCurrentCalls"),
  "With AirPods": () => !!noiseControlDevice(),
  "Charging": () => { const d = cls("UIDevice").currentDevice(); d.call("setBatteryMonitoringEnabled:", true); return d.batteryState() >= 2; },
  "Night (22-7)": () => { const hour = new Date(Date.now()).getHours(); return hour >= 22 || hour < 7; },
};
// The answer is kept for a moment, so the presses of one series all follow the same rule. The app in front is known.
const answers = {};
function holds(when) {
  if (when === "Always" || when.startsWith("In App")) return WHEN[when]();
  const known = answers[when], at = Date.now() / 1000;
  if (known && at - known.at < 0.6) return known.yes;
  const yes = WHEN[when]();
  answers[when] = { at, yes };
  return yes;
}
const IOS = "iOS", RULES = 8;
let rules = [];                               // the first one that fits is used, before what the button does otherwise
function readRules() {
  rules = [];
  for (let n = 1; n <= RULES; n++) {
    const when = pref("rule" + n + "When"), trigger = BUTTONS[pref("rule" + n + "Button")], action = pref("rule" + n + "Action");
    if (WHEN[when] && trigger && (action === IOS || ACTIONS[action])) rules.push({ when, trigger, action });
  }
}
readRules(); onPrefs(readRules);
function actionFor(trigger) {
  const rule = rules.find(r => r.trigger === trigger && holds(r.when)), name = rule ? rule.action : pref(trigger);
  return name && name !== NONE && name !== IOS && ACTIONS[name] ? name : null;
}
function fire(trigger, inTimer, note) {
  const name = actionFor(trigger);
  if (!name) return false;
  const run = () => { log(trigger, "->", name + (note || "")); vibrate(name); ACTIONS[name](); };
  if (inTimer) run(); else after(0.02, run);
  return true;
}
const now = () => Date.now() / 1000;

// Tells one, two and three presses and a hold apart, the same way for each button. The time to the next press counts
// from the release, so it does not matter how long a press is. It waits only if more presses could mean something.
//   keys: the triggers of 1, 2 and 3 presses    hold: that of a hold    pressHold: of one press, then a hold
//   rest(n): n presses without an action
//   wait(n, most): how long to wait after press n    onHold(): a hold without an action
function presses({ keys, hold, pressHold, rest, wait, onHold }) {
  const b = { down: false, held: false, wasHold: false, n: 0, id: 0, up: -9, longest: 0 };
  b.taken = () => keys.some(actionFor) || !!actionFor(hold) || !!actionFor(pressHold);
  b.holds = () => !!actionFor(hold) || b.n === 2 && !!actionFor(pressHold);        // this press can become our hold
  b.most = () => actionFor(keys[2]) ? 3 : actionFor(keys[1]) || actionFor(pressHold) ? 2 : actionFor(keys[0]) ? 1 : 0;
  b.cancel = () => { b.id++; b.n = 0; b.down = b.held = false; };
  const settle = inTimer => {
    const n = b.n, note = n > 1 ? ", " + b.longest.toFixed(2) + " s apart" : "";
    b.n = 0; b.id++;
    if (n && !(n <= 3 && fire(keys[n - 1], inTimer, note))) rest(n, inTimer);
  };
  b.beginHold = inTimer => {                  // this press is a hold: the ones before it were presses, and its release is none
    b.n--; if (b.n > 0) settle(inTimer);
    b.n = 0; b.id++; b.held = b.wasHold = true;
  };
  b.press = () => {
    if (b.down) b.cancel();                   // a release that never came
    const since = now() - b.up;
    if (b.n) b.longest = Math.max(b.longest, since);
    else { b.longest = 0; if (b.most() > 1 && since < gap() + 0.2) log(keys[0] + ":", since.toFixed(2), "s after the last press, too late to count together"); }
    b.down = true; b.held = b.wasHold = false; b.n++;
    const id = ++b.id;
    if (b.holds() || onHold) after(holdTime(), () => {
      if (id !== b.id || !b.down) return;
      if (b.n === 2 && actionFor(pressHold)) { b.n = 1; b.beginHold(true); fire(pressHold, true); return; }
      b.beginHold(true);
      if (!fire(hold, true)) onHold();
    });
  };
  b.release = () => {
    if (!b.down) return;
    b.down = false; b.up = now();
    if (b.held) { b.held = false; b.up = -9; return; }
    if (!b.most()) { b.n = 0; b.up = -9; return; }                                        // only the hold has an action
    const id = b.id, seconds = wait(b.n, b.most());
    if (!seconds) { b.up = -9; return settle(false); }
    after(seconds, () => { if (id === b.id && !b.down) settle(true); });
  };
  return b;
}

// ---- volume buttons ----
// Recognizer states: 1 began, 3 ended, 4 cancelled. iOS keeps the buttons while a call rings and in Camera.
const button = { up: { hold: 0 }, down: { hold: 0 } };
let waiting = null;           // a released press that may become a sequence or a double press: { which, at, id }
let counter = 0;

const keys = { up: ["volumeUp", "volumeUpHold", "volumeUpDown", "volumeUpDouble"], down: ["volumeDown", "volumeDownHold", "volumeDownUp", "volumeDownDouble"] };
const other = which => which === "up" ? "down" : "up";
const WITH_ACTION = { up: "actionVolumeUp", down: "actionVolumeDown" };
const wants = which => keys[which].some(actionFor) || !!actionFor(WITH_ACTION[which]) || !!actionFor(keys[other(which)][2]) || !!actionFor("volumeBoth");
const pause = which => gap() + (actionFor(keys[which][2]) ? 0.1 : 0);         // the other button takes a finger longer to reach
function systemNeedsButtons() {
  if (frontApp === "com.apple.camera") return true;
  const phone = shared("SBTelephonyManager", "sharedTelephonyManager");
  return has(phone, "incomingCallExists") ? !!phone.incomingCallExists() : !!send(calls(), "incomingCall");
}
function plainPress(which, inTimer) { if (!fire(keys[which][0], inTimer)) stepVolume(which === "up"); }
function flushWaiting(inTimer) { const w = waiting; waiting = null; if (w) plainPress(w.which, inTimer); }

function volume(which, recognizer, orig) {
  const b = button[which], state = recognizer.state();
  if (state !== 2) b.held = state === 1;
  if (state === 1) {
    if (lock.button && lock.button.isButtonDown()) {
      b.ours = lockAnd(which); b.done = true;
      if (!b.ours) lockLetGo();               // a screenshot, or the power off slider
      return b.ours ? undefined : orig();
    }
    b.ours = wants(which) && !systemNeedsButtons();
    if (!b.ours) return orig();
    b.done = false;
    if (actionAnd(which)) return;
    const o = button[other(which)];
    if (o.held && o.ours && !o.done && actionFor("volumeBoth")) {
      b.done = o.done = true;
      fire("volumeBoth");
      return;
    }
    const id = b.hold = ++counter;
    const second = waiting && now() - waiting.at < pause(waiting.which) && keys[waiting.which][waiting.which === which ? 3 : 2];
    if (second && actionFor(second)) {
      waiting = null; b.done = true;
      fire(second);
      return;
    }
    flushWaiting();
    if (actionFor(keys[which][1])) after(holdTime(), () => { if (b.hold === id && !b.done) { b.done = true; fire(keys[which][1], true); } });
    else if (!actionFor(keys[which][0])) after(holdTime(), () => {       // held without an action: the volume moves on, as with iOS
      if (b.hold !== id || b.done) return;
      b.done = true; let left = 20;
      const step = () => { if (b.hold === id && left-- > 0) { stepVolume(which === "up"); after(0.1, step); } };
      step();
    });
  } else if (!b.ours) {
    return orig();
  } else if (state === 3 || state === 4 || state === 5) {
    b.hold = 0; b.ours = false;
    if (b.done || state !== 3) return;
    b.done = true;
    if (!actionFor(keys[which][2]) && !actionFor(keys[which][3])) return plainPress(which);
    const id = ++counter;
    waiting = { which, at: now(), id };
    after(pause(which), () => { if (waiting && waiting.id === id) flushWaiting(true); });
  }
}
listen("SBVolumeHardwareButton", "volumeIncreasePress:", (self, orig, r) => { volume("up", r, orig); });
listen("SBVolumeHardwareButton", "volumeDecreasePress:", (self, orig, r) => { volume("down", r, orig); });

// ---- lock button ----
// The presses are counted here, from the button going down and up, and what iOS makes of the same ones is dropped. iOS
// keeps presses that wake the screen, four or more (Emergency SOS), and all of them while Apple Pay waits for a double
// press. One press always waits for a second (Wallet), and two or three only for a moment, so that SOS runs nothing.
const lock = { button: null, last: -9, ours: false, holds: false, long: false, mute: false, chordAt: -9 };
const act = { down: false, at: -9, long: false, chord: false };        // the Action button itself, also while its presses are iOS's
const lockPresses = presses({ keys: ["lockPress", "lockDouble", "lockTriple"], hold: "lockHold", pressHold: "lockPressHold",
  wait: (n, most) => n >= most && n > 1 ? Math.min(gap(), 0.15) : gap(),
  rest: n => { if (n <= 3) send(lock.button.buttonActions(), ["", "performSinglePressAction", "performDoublePressActions", "performTriplePressActions"][n]); } });
const screenOn = () => { const b = shared("SBBacklightController", "sharedInstanceForMainDisplay"); return !!b && b.screenIsOn(); };
function lockClaimed() { return !!send(shared("SBHardwareButtonService"), "hasConsumersForLockButtonDoublePressUp"); }
function lockLetGo() { lockPresses.cancel(); lock.ours = false; }              // the rest of this press is iOS's
function lockAnd(which) {
  if (which === "up" || !fire("lockVolumeDown")) return false;       // Up is iOS's screenshot, see below
  lock.chordAt = now(); lockLetGo();
  return true;
}
// Lock and Action button together, in either order, before one of them has become a hold. iOS has no use for the two.
function lockAndAction() {
  if (!act.down || now() - act.at > 1 || act.long || action.held || lock.long || lockPresses.held || !fire("lockAction")) return false;
  lock.chordAt = now(); lock.mute = act.chord = true; lockLetGo(); action.cancel();
  return true;
}
// Action button and a volume button together, in either order.
function actionAnd(which) {
  if (!act.down || act.chord || now() - act.at > 1 || act.long || action.held || !fire(WITH_ACTION[which])) return false;
  button[which].done = act.chord = true; action.cancel();
  return true;
}
listen("SBLockHardwareButton", "buttonDown:", (self, orig, r) => {
  const state = r.state();
  if (state === 1) {
    lock.button = self; lock.last = now(); lock.long = lock.mute = false;
    if (!lockPresses.n) lock.ours = lockPresses.taken() && screenOn() && !lockClaimed();     // before iOS wakes it for this press
    if (lock.ours) lockPresses.press();
    for (const which of ["up", "down"]) if (button[which].held) {
      if (!button[which].done && lockAnd(which)) button[which].done = true; else lockLetGo();
    }
    lockAndAction();
  } else if (state === 3) lockPresses.release();
  else if (state > 3) lockLetGo();
  orig();
});
function lockPress(orig, r) {
  if (now() - lock.chordAt < 5) { lock.chordAt = -9; return; }         // the end of Lock + volume: do not lock
  const counted = r && lock.ours && now() - lock.last < 2;             // no recognizer: not a press, but iOS locking by itself
  if (!counted || !lockPresses.most() && !lockPresses.wasHold) orig();
}
for (const sel of ["singlePress:", "doublePress:", "triplePress:"]) listen("SBLockHardwareButton", sel, (self, orig, r) => { lockPress(orig, r); });
listen("SBLockHardwareButton", "longPress:", (self, orig, r) => {
  const state = r.state();
  if (lock.mute) return;                                               // held on after Lock + Action button
  if (state === 1) lock.long = true;
  if (state === 1) { lock.holds = lock.ours && (lockPresses.held || lockPresses.holds()); if (!lock.holds) lockLetGo(); }
  if (!lock.holds) orig();                                             // else iOS never saw this hold begin
});
// Lock + Volume Up takes a screenshot. The Screenshot action does not come here.
listen("SBCombinationHardwareButtonActions", "performTakeScreenshotAction", (self, orig) => { lockLetGo(); if (!fire("lockVolumeUp")) orig(); });

// ---- Action button ----
// iOS always gets the button going down and up. With _inhibitActions set it skips ending two assertions. They have to
// be ended here, or SpringBoard crashes at the next press.
// iOS shows its prompt as the button goes down, and a coaching banner after a few prompts that led to nothing.
let goingDown = false;
const action = presses({ keys: ["actionPress", "actionDouble", "actionTriple"], hold: "actionHold", pressHold: "actionPressHold", wait: (n, most) => n < most ? gap() : 0,
  rest: (n, inTimer) => { for (let i = 0; i < n; i++) fire("actionPress", inTimer); } });       // twice without an action is once and once
function endAssertions(b) {
  for (const key of ["_systemActionPreviewingAssertion", "_systemActionPerformedInteractionAssertion"]) {
    const a = b.call("valueForKey:", key);
    if (a) { send(a, "invalidate"); b.call("setValue:forKey:", null, key); }
  }
}
listen("SBActionHardwareButton", "performActionsForButtonDown:", (self, orig) => {
  act.down = true; act.at = now(); act.long = act.chord = false;
  const both = !!lock.button && lock.button.isButtonDown() && lockAndAction()
    || ["up", "down"].some(which => button[which].held && button[which].ours && !button[which].done && actionAnd(which));
  if (!both && !action.taken()) { action.cancel(); return orig(); }
  if (!both) action.press();
  if (!self.call("valueForKey:", "_buttonActiveAssertion")) endAssertions(self);
  goingDown = true;
  try { orig(); } finally { goingDown = false; }
  endAssertions(self);
});
listen("SBSystemActionPreviewCoordinator", "showPreviewForAction:withContext:", (self, orig) => goingDown ? null : orig());
listen("SBSystemActionControl", "systemActionCoachingController:canPresentCoachingForAction:", (self, orig) => action.taken() ? false : orig());
listen("SBActionHardwareButton", "performActionsForButtonLongPress:", (self, orig) => {
  if (act.chord) return;
  act.long = true;
  if (action.down && (action.held || action.holds())) return;          // the hold time in the settings decides
  if (action.down) action.beginHold(false);                            // iOS's hold: its release is not a press
  orig();
});
listen("SBActionHardwareButton", "performActionsForButtonUp:", (self, orig) => {
  const both = act.chord; act.down = act.chord = false;
  if (!both && (!action.down || !action.held && !action.most())) { action.cancel(); return orig(); }
  const was = !!Number(self.call("valueForKey:", "_inhibitActions"));
  self.call("setValue:forKey:", true, "_inhibitActions");
  try { orig(); } finally { self.call("setValue:forKey:", was, "_inhibitActions"); }
  endAssertions(self);
  action.release();
});

// ---- Camera Control ----
// With an action set, iOS does not see the click until it is clear that it has none. Then it gets the same clicks, or
// the hold, as accessibility presses, which pass through here. iOS keeps the button in Camera and with the screen off.
const camera = { ours: false, button: null, at: 0, passed: false };
const cameraClicks = presses({ keys: ["cameraPress", "cameraDouble", "cameraTriple"], hold: "cameraHold", pressHold: "cameraPressHold", wait: (n, most) => n < most ? gap() : 0,
  rest: n => { after(0.02, () => clickCamera(n)); }, onHold: () => { camera.passed = true; send(camera.button, CAMERA_DOWN, camera.at, true); } });
listen("SBCaptureHardwareButton", CAMERA_DOWN, (self, orig, at, accessibility) => {
  if (accessibility) return orig();
  camera.ours = cameraClicks.taken() && frontApp !== "com.apple.camera" && screenOn();
  if (!camera.ours) { cameraClicks.cancel(); return orig(); }
  camera.button = self; camera.at = at; camera.passed = false;
  cameraClicks.press();
});
listen("SBCaptureHardwareButton", CAMERA_UP, (self, orig, at, downAt, accessibility) => {
  if (accessibility || !camera.ours) return orig();
  camera.ours = false;
  if (camera.passed) { camera.passed = false; send(self, CAMERA_UP, at, camera.at, true); }
  if (!cameraClicks.most() && !cameraClicks.held) { cameraClicks.cancel(); after(0.02, () => clickCamera(1)); }       // only the hold is set
  else cameraClicks.release();
});
listen("SBCaptureHardwareButton", "_handleLongPressAtTimestamp:forDownTimestamp:", (self, orig) => { if (!camera.ours || camera.passed) orig(); });

// The app in front, for Last App, Quit Current App and the Camera exception.
listen("SpringBoard", "frontDisplayDidChange:", (self, orig, display) => {
  orig();
  const id = has(display, "bundleIdentifier") ? display.bundleIdentifier() : null;
  noteFront(id, id && has(display, "displayName") ? display.displayName() : "");
});

// ---- buttons in the app switcher ----
// They lie in the switcher's own view, over the cards, and take only the touches on themselves. They come and go as soon as
// iOS has decided where a swipe ends, along with the cards. When all has come to rest it is checked once more.
const SPOTS = ["switcher1", "switcher2", "switcher3", "switcher4"], BAR = 260214, MANY = 96;
const SYMBOLS = {
  "Do Nothing": "circle", "Sequence 1": "1.square.fill", "Sequence 2": "2.square.fill", "Sequence 3": "3.square.fill",
  "Shortcut 1": "1.circle.fill", "Shortcut 2": "2.circle.fill", "Shortcut 3": "3.circle.fill", "Stickers": "face.smiling.inverse", "Send to PC": "desktopcomputer.and.arrow.down", "PC Clipboard": "doc.on.clipboard.fill", "Open Link": "link",
  "Last App": "arrow.uturn.backward", "Music App": "music.note", "App Settings": "gearshape.fill", "App Notifications": "bell.badge.fill", "App Store Page": "bag.fill", "Quit App": "xmark", "Relaunch App": "arrow.clockwise", "Close Other Apps": "rectangle.on.rectangle.slash", "Close All but Music": "music.note.list", "Close All Apps": "trash.fill",
  "Play / Pause": "playpause.fill", "Next Track": "forward.end.fill", "Previous Track": "backward.end.fill", "Forward 15 s": "goforward.15", "Back 15 s": "gobackward.15", "Shuffle": "shuffle", "Repeat": "repeat",
  "Volume Up": "speaker.plus.fill", "Volume Down": "speaker.minus.fill", "AirPlay": "airplayaudio", "AirPods ANC / Transparency": "airpodspro", "AirPods Next Mode": "airpodspro", "AirPods ANC": "person.fill", "AirPods Transparency": "person.wave.2.fill", "AirPods Adaptive": "wand.and.stars", "AirPods ANC Off": "ear",
  "Flashlight": "flashlight.on.fill", "Photo 0.5x": "camera.macro", "Video 0.5x": "video.fill", "Camera": "camera.fill", "Camera Control": "button.programmable", "Screenshot": "camera.viewfinder",
  "Silent Mode": "bell.slash.fill", "Vibration": "iphone.radiowaves.left.and.right", "Do Not Disturb": "moon.fill", "Answer Call": "phone.fill", "End Call": "phone.down.fill",
  "Home Screen": "house.fill", "App Switcher": "square.on.square", "Control Center": "switch.2", "Notifications": "bell.fill", "Spotlight": "magnifyingglass", "Siri": "waveform", "Reachability": "chevron.down", "Apple Pay": "creditcard.fill",
  "Lock": "lock.fill", "Rotation Lock": "lock.rotation", "Dark Mode": "circle.lefthalf.filled", "Keep Screen On": "cup.and.saucer.fill", "Brightness Up": "sun.max.fill", "Brightness Down": "sun.min.fill",
  "Wi-Fi": "wifi", "Bluetooth": "antenna.radiowaves.left.and.right", "Airplane Mode": "airplane", "Low Power Mode": "battery.25", "Power Off": "power",
};
const bar = { view: null, up: false, look: "", hand: null, icons: [] };
const quietly = (what, f) => { try { return f(); } catch (e) { log(what + ":", String(e && e.message || e)); return null; } };
const white = () => cls("UIColor").whiteColor();
function symbol(name, size) { const image = name && cls("UIImage").call("systemImageNamed:", name); return image ? image.call("imageWithConfiguration:", cls("UIImageSymbolConfiguration").call("configurationWithPointSize:weight:", size * 0.38, 6)) : null; }
// What is typed in the settings comes first: the name of a symbol, or an emoji. Apps show their own icon.
function face(name, own, size) {
  const typed = String(own || "").trim(), chosen = typed && /^[a-z0-9.]+$/.test(typed) && symbol(typed, size);
  if (typed && !chosen) {
    const l = make("UILabel", "initWithFrame:", [0, 0, size, size]); l.setText_(typed); l.setTextAlignment_(1); l.setTextColor_(white()); l.setFont_(cls("UIFont").systemFontOfSize_(size * 0.44)); l.setAdjustsFontSizeToFitWidth_(true); return l;
  }
  const n = /^Open App (\d)$/.exec(name), id = !chosen && n && appList(n[1] - 1)[0] && findApp(appList(n[1] - 1)[0]), U = cls("UIImage"), ICON = "_applicationIconImageForBundleIdentifier:format:scale:";
  const icon = id && has(U, ICON) ? U.call(ICON, id, 2, cls("UIScreen").mainScreen().scale()) : null;
  const v = make("UIImageView", "initWithImage:", icon || chosen || symbol(SYMBOLS[name], size) || symbol("app.fill", size)), k = icon ? size * 0.22 : 0;
  v.setFrame_([k, k, size - 2 * k, size - 2 * k]); v.setContentMode_(icon ? 1 : 4); v.setTintColor_(white()); return v;
}
function glassButton(spot, name, size) {
  const C = cls("UIButtonConfiguration"), look = has(C, "glassButtonConfiguration") ? C.glassButtonConfiguration() : C.grayButtonConfiguration(); look.setCornerStyle_(4);
  const b = cls("UIButton").call("buttonWithConfiguration:primaryAction:", look, null), f = face(name, pref(spot + "Icon"), size);
  f.setUserInteractionEnabled_(false); b.addSubview_(f); b.setTag_(SPOTS.indexOf(spot) + 1); b.setAccessibilityLabel_(name); b.call("addTarget:action:forControlEvents:", bar.hand, "pressed:", 64); bar.icons.push([b, f]);
  return b;
}
function hideBar() { if (bar.up) { bar.up = false; bar.view.removeFromSuperview(); } }       // kept for the next time
function showBar(screen) {
  const above = screen && screen.view(); if (!above) return;
  const [, , w, h] = above.bounds(), used = SPOTS.filter(actionFor), size = setting("switcherSize", 56, 40, 80) * 1000;
  if (!used.length || w > h) return hideBar();                         // on its side the cards leave no room
  const look = JSON.stringify([w, h, size, pref("switcherHeight"), used.map(s => [s, actionFor(s), pref(s + "Icon")]), APPS.map(a => pref(a))]);
  if (bar.up && bar.look === look) return above.bringSubviewToFront_(bar.view);
  hideBar(); if (bar.view && bar.look === look) return appear(above);
  const left = above.viewWithTag_(BAR); if (left) left.removeFromSuperview();
  bar.hand = bar.hand || newClass("GDSwitcherHand", "NSObject", { "pressed:": ["v@:@", (self, orig, b) => { quietly("the button", () => { fire(SPOTS[b.tag() - 1]); }); }] }).alloc().init();
  const step = used.length > 1 ? Math.max(size + 4, Math.min(MANY, (w - 48 - size) / (used.length - 1))) : 0, wide = step * (used.length - 1) + size;
  const y = Math.min(h - size - 12, Math.max(0, h * 0.905 - size / 2 - setting("switcherHeight", 0, -40, 60) * 1000));
  const v = bar.view = make("UIView", "initWithFrame:", [(w - wide) / 2, y, wide, size]); v.setTag_(BAR); bar.look = look; bar.icons = [];
  used.forEach((spot, i) => { const b = glassButton(spot, actionFor(spot), size); b.setFrame_([i * step, 0, size, size]); v.addSubview_(b); });
  appear(above); if (!bar.told) { bar.told = true; log("app switcher:", used.length, "buttons in place"); }
}
function appear(above) {
  const v = bar.view; v.setAlpha_(0); above.addSubview_(v); bar.up = true; for (const [b, f] of bar.icons) b.bringSubviewToFront_(f);
  if (quietly("fading", () => { cls("UIView").call("animateWithDuration:animations:", 0.15, callback(() => { v.setAlpha_(1); })); return true; }) !== true) v.setAlpha_(1);
}
listen("SBFluidSwitcherViewController", "performTransitionWithContext:animated:completion:", (self, orig, context) => {
  orig(); quietly("the way", () => { if (Number(context.layoutState().unlockedEnvironmentMode()) === 2) showBar(self); else hideBar(); });
});
const MOVES = "layoutStateTransitionCoordinator:transitionDid";
listen("SBSwitcherController", MOVES + "BeginWithTransitionContext:", (self, orig, c, context) => {
  orig(); if (bar.up) quietly("the switcher leaves", () => { if (Number(context.toLayoutState().unlockedEnvironmentMode()) !== 2) hideBar(); });
});
listen("SBSwitcherController", MOVES + "EndWithTransitionContext:", (self, orig) => {
  orig(); quietly("the switcher", () => { if (self.isMainSwitcherVisible()) showBar(send(self, "contentViewController")); else hideBar(); });
});

onSwitch(on => {
  if (!on) { keepAwake(false); quietly("the buttons", hideBar); }
  waiting = null;
  for (const b of [button.up, button.down]) { b.ours = false; b.hold = 0; }
  act.down = act.chord = lock.mute = false;
  lockLetGo(); action.cancel(); cameraClicks.cancel(); camera.ours = camera.passed = false;
});
// Reads what the chosen actions need before the first press.
function readAhead() {
  const chosen = new Set([...Object.values(BUTTONS).concat(SPOTS).map(t => pref(t)), ...rules.map(r => r.action), ...[1, 2, 3].flatMap(n => ["A", "B", "C"].map(x => pref("combo" + n + x)))]);
  if (!shortcuts && [...chosen].some(a => String(a).startsWith("Shortcut"))) readShortcuts();
  for (const name of Object.keys(CAPTURES)) if (chosen.has(name) && !captures[CAPTURES[name][0]]) readCapture(name);
  APPS.forEach((key, n) => { if (chosen.has("Open App " + (n + 1)) && appList(n)[0]) findApp(appList(n)[0]); });
}
after(1, readAhead);
log("Boutons", VERSION, "on", device.model, device.system + ":", listening, "hooks in place" + (refused.length ? ", refused: " + refused.join(", ") : ""));
