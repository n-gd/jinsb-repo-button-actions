// Triggr Lite for jinsb, iOS 27.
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
function runShortcut(key, name = pref(key)) {
  const wanted = plain(name || ""), runner = cls("WFAccessibilityWorkflowRunnerClient");
  if (!wanted) return log("no shortcut name in the settings:", key);
  if (!runner) return log("iOS has no way to run a shortcut");
  if (!shortcuts || !shortcuts.has(wanted)) {
    const names = readShortcuts();
    if (!names) return;
    if (!shortcuts.has(wanted)) return log("no shortcut named", name + ".", "There are:", names.join(", ") || "none");
  } else after(3, readShortcuts);
  const run = kept[key] = runner.call("alloc").call("initWithWorkflowIdentifier:", shortcuts.get(wanted));
  send(run, "start");
}

// Takes a photo or records with the Camera app's own "start capture" app intent, which opens Camera and starts at once.
// Its options are read from iOS, as their names are not public: the mode, and the ultra wide camera (0.5x) if offered.
const CAMERA = "com.apple.camera", CAPTURES = { "Record Video (0.5x)": ["video", "Record:"], "Take Photo (0.5x)": ["photo", "Photo:"] };
const make = (name, sel, ...args) => cls(name).call("alloc").call(sel, ...args);
const captures = {};                          // mode => the action to run, ready before the press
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
    say(name, "can be", cases.join(", ") + ".", pick ? "Using " + pick : lens ? "No 0.5x among them, so Camera chooses" : "None used");
    if (!pick) continue;
    if (!lens) right = true;
    values.push(make("LNProperty", "initWithIdentifier:value:", name, make("LNValue", "initWithValue:valueType:", pick, type)));
  }
  if (!right) return say("no " + mode + " mode");             // else a photo could become a video, or the other way round
  return captures[mode] = make("LNAction", "initWithMetadata:bundleIdentifier:parameters:", intent, CAMERA, values);
}
function capture(name) {
  const [mode, tag] = CAPTURES[name], open = () => openURL("camera://configuration?capturemode=" + mode + "&capturedevice=back");
  const start = captures[mode] || readCapture(name);
  if (!start) return open();                  // at least Camera, in the right mode
  send(kept.capture = make("WFLinkActionWorkflowRunnerClient", "initWithLinkAction:bundleIdentifier:runSource:", start, CAMERA, 0), "start");
  after(2.5, () => {
    if (frontApp === CAMERA || locked()) return;
    log(tag, "Camera did not open, opening it in " + mode + " mode"); open();
  });
}

// Up to three actions, one after the other.
function runCombo(n) {
  const steps = ["A", "B", "C"].map(x => pref("combo" + n + x)).filter(name => ACTIONS[name] && !name.startsWith("Combo"));
  if (!steps.length) return log("Combo", n, "is empty");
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
function stepBrightness(step) { setBrightness(Math.min(1, Math.max(0, cls("UIScreen").mainScreen().brightness() + step))); }
function setBrightness(level) {
  const c = cls("BrightnessSystemClient"); if (!c) return;
  send(kept.brightness = kept.brightness || c.new(), "setProperty:forKey:", level, "DisplayBrightness");
}
function closeBackgroundApps() {
  const switcher = shared("SBMainSwitcherControllerCoordinator"), list = send(switcher, "recentAppLayouts");
  const each = (a, f) => { if (Array.isArray(a)) a.forEach(f); else if (a) for (let i = 0, n = a.count(); i < n; i++) f(a.call("objectAtIndex:", i)); };
  const playing = send(media(), "nowPlayingApplication"), keep = [frontApp, playing && playing.bundleIdentifier()], ids = new Set();
  each(list, layout => each(send(layout, "allItems"), item => { const id = send(item, "bundleIdentifier"); if (id && !keep.includes(id)) ids.add(id); }));
  ids.forEach(id => send(switcher, "_deleteAppLayoutsMatchingBundleIdentifier:", id));
}
const kept = {};              // objects that must outlive the action that made them
function keepAwake(on) {
  if (!on) { if (kept.awake) kept.awake.call("invalidate"); kept.awake = null; return; }
  kept.awake = send(sb().idleTimerGlobalCoordinator(), "acquireIdleTimerDisableAssertionForReason:", "Triggr Lite");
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
  // # Combos
  "Combo 1": () => runCombo(1),
  "Combo 2": () => runCombo(2),
  "Combo 3": () => runCombo(3),
  // # Apps and shortcuts
  "Open App": () => openApp(appList(0)[0]),
  "Open App 2": () => openApp(appList(1)[0]),
  "Open App 3": () => openApp(appList(2)[0]),
  "Open App 4": () => openApp(appList(3)[0]),
  "Open App 5": () => openApp(appList(4)[0]),
  "Run Shortcut": () => runShortcut("shortcut"),
  "Run Shortcut 2": () => runShortcut("shortcut2"),
  "Run Shortcut 3": () => runShortcut("shortcut3"),
  "Send to PC": () => post("com.ngd.dittolink.send"),            // DittoLink sends what is copied
  "Open URL": () => openURL(String(pref("url") || "").trim()),
  "Last App": () => openApp(lastApp),
  "Now Playing App": () => { const app = send(media(), "nowPlayingApplication"); if (app) openApp(app.bundleIdentifier()); },
  "Quit Current App": () => {
    if (frontApp) send(shared("FBSystemService"), "terminateApplication:forReason:andReport:withDescription:completion:",
      frontApp, 1, false, "Triggr Lite: Quit Current App", null);
  },
  "Close Background Apps": closeBackgroundApps,
  // # Music
  "Play or Pause": () => send(shared("SBMediaController"), "togglePlayPauseForEventSource:", 0),
  "Next Track": nextTrack,
  "Previous Track": previousTrack,
  "Skip Forward 15 s": () => skipSeconds(true),
  "Skip Back 15 s": () => skipSeconds(false),
  "Shuffle": () => mediaCommand(6),
  "Repeat": () => mediaCommand(7),
  "Volume Up": () => stepVolume(true),
  "Volume Down": () => stepVolume(false),
  "AirPlay Picker": () => { const c = cls("MPMediaControls"); if (c) send(kept.airplay = c.new(), "present"); },
  // # AirPods
  "Toggle AirPods Noise Cancellation": () => setNoiseControl(now => now === CANCEL ? TRANSPARENT : CANCEL),
  "Next AirPods Mode": () => setNoiseControl((now, modes) => {
    const order = [OFF, TRANSPARENT, ADAPTIVE, CANCEL].filter(m => modes.includes(m));
    return order[(order.indexOf(now) + 1) % order.length];
  }),
  "AirPods Noise Cancellation": () => setNoiseControl(() => CANCEL),
  "AirPods Transparency": () => setNoiseControl(() => TRANSPARENT),
  "AirPods Adaptive": () => setNoiseControl(() => ADAPTIVE),
  "AirPods Noise Control Off": () => setNoiseControl(() => OFF),
  // # Camera and light
  "Flashlight": () => {
    const light = shared("SBUIFlashlightController");
    if (!has(light, "setLevel:")) return;
    if (light.level() > 0) { light.call("setLevel:", 0); send(light, "coolDown"); }
    else { send(light, "warmUp"); light.call("setLevel:", Math.min(4, Math.max(1, Number(send(light, "_loadFlashlightLevel")) || 2))); }
  },
  "Take Photo (0.5x)": () => capture("Take Photo (0.5x)"),
  "Record Video (0.5x)": () => capture("Record Video (0.5x)"),
  "Camera": () => openApp("com.apple.camera"),
  "Camera Control": () => clickCamera(),
  "Screenshot": () => send(sb(), "takeScreenshot"),
  // # Calls and sound
  "Silent Mode": () => {
    const ringer = sb().ringerControl();
    if (!ringer) return;
    const muted = !!Number(ringer.call("valueForKey:", "_ringerMuted"));
    send(ringer, "setRingerMuted:withFeedback:reason:clientType:", !muted, true, "Triggr Lite", 1);
  },
  "Toggle Vibration": toggleVibration,
  "Toggle Do Not Disturb": toggleDoNotDisturb,
  "Answer Call": () => { const c = calls(), call = send(c, "incomingCall"); if (call) send(c, "answerCall:", call); },
  "End or Decline Call": () => {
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
  "Notification Center": () => send(shared("SBCoverSheetPresentationManager", "sharedInstanceForMainDisplay"),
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
  "Toggle Dark Mode": () => {
    const c = cls("UISUserInterfaceStyleMode"); if (!c) return;
    const mode = kept.style = kept.style || c.call("alloc").call("initWithDelegate:", null);
    send(mode, "setModeValue:", cls("UIScreen").mainScreen().traitCollection().userInterfaceStyle() === 2 ? 1 : 2);
  },
  "Toggle Keep Screen Awake": () => keepAwake(!kept.awake),
  "Brightness Up": () => stepBrightness(1 / 16),
  "Brightness Down": () => stepBrightness(-1 / 16),
  // # Connections and power
  "Toggle Wi-Fi": () => { const w = sb().wifiManager(); if (w) send(w, "setWiFiEnabled:", !w.wiFiEnabled()); },
  "Toggle Bluetooth": () => { const b = shared("BluetoothManager"); if (b) send(b, "setEnabled:", !b.enabled()); },
  "Toggle Airplane Mode": () => { const a = sb().airplaneModeController(); if (a) send(a, "setInAirplaneMode:", !a.isInAirplaneMode()); },
  "Toggle Low Power Mode": () => { const p = shared("_PMLowPowerMode"); if (p) send(p, "setPowerMode:fromSource:", p.getPowerMode() ? 0 : 1, "Settings"); },
  "Power Off Slider": () => send(shared("SBMainWorkspace"), "presentPowerDownTransientOverlay"),
};

// ---- hooks ----
const VERSION = "1.0.7.0";
let listening = 0; const refused = [];
function listen(name, sel, fn) { if (hook(name, sel, fn)) listening++; else refused.push(name + " " + sel); }

// ---- triggers ----
// In a hook, actions run just after it returns, so a press never waits for one. In a timer they run at once.
const BUTTONS = {
  "Action button": "actionPress",
  "Action button, twice": "actionDouble",
  "Action button, three times": "actionTriple",
  "Action button, hold": "actionHold",
  "Action button, once then hold": "actionPressHold",
  "Lock button": "lockPress",
  "Lock button, twice": "lockDouble",
  "Lock button, three times": "lockTriple",
  "Lock button, hold": "lockHold",
  "Lock button, once then hold": "lockPressHold",
  "Lock + Volume Up": "lockVolumeUp",
  "Lock + Volume Down": "lockVolumeDown",
  "Lock + Action button": "lockAction",
  "Volume Up": "volumeUp",
  "Volume Up, twice": "volumeUpDouble",
  "Volume Up, hold": "volumeUpHold",
  "Volume Down": "volumeDown",
  "Volume Down, twice": "volumeDownDouble",
  "Volume Down, hold": "volumeDownHold",
  "Volume Up, then Down": "volumeUpDown",
  "Volume Down, then Up": "volumeDownUp",
  "Volume Up + Down together": "volumeBoth",
  "Camera Control": "cameraPress",
  "Camera Control, twice": "cameraDouble",
  "Camera Control, three times": "cameraTriple",
  "Camera Control, hold": "cameraHold",
  "Camera Control, once then hold": "cameraPressHold",
};
const plays = () => { const m = media(); return has(m, "isPlaying") && !!m.isPlaying(); };
const inFront = list => !!frontApp && list.some(a => plain(a) === plain(frontApp) || plain(a) === plain(frontName)) && !holds("On the Lock Screen");
const inApp = n => inFront(appList(n));
const battery = () => { const d = cls("UIDevice").currentDevice(); d.call("setBatteryMonitoringEnabled:", true); return d; };
const WHEN = {
  "Always": () => true,
  "In App 1": () => inApp(0),
  "In App 2": () => inApp(1),
  "In App 3": () => inApp(2),
  "In App 4": () => inApp(3),
  "In App 5": () => inApp(4),
  "On the Home Screen": () => !frontApp && !holds("On the Lock Screen"),
  "On the Lock Screen": locked,
  "While Music Plays": plays,
  "While Nothing Plays": () => !plays(),
  "In a Call": () => !!send(calls(), "hasCurrentCalls"),
  "With AirPods": () => !!noiseControlDevice(),
  "While Charging": () => battery().batteryState() >= 2,
  "At Night (22-7)": () => { const hour = new Date(Date.now()).getHours(); return hour >= 22 || hour < 7; },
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
const IOS = "iOS Default", RULES = 8;
let rules = [];                               // the first one that fits is used, before what the button does otherwise
function readRules() {
  rules = [];
  for (let n = 1; n <= RULES; n++) {
    const when = pref("rule" + n + "When"), trigger = BUTTONS[pref("rule" + n + "Button")], action = pref("rule" + n + "Action");
    if (WHEN[when] && trigger && (action === IOS || ACTIONS[action])) rules.push({ when, trigger, action });
  }
}
readRules();

// ---- scripts ----
// One line of text, made with the block editor (site/blocks.html), that says what buttons do:
//   on Action button, twice { if music & !app Spotify { Next Track } else { app Spotify; wait 1; Play or Pause } }
// A script starts with "on" and a button, or "open" or "leave" and an app. In it are names from ACTIONS, the COMMANDS and
// BLOCKS below. Conditions are joined by & and |, and ! turns one around. A backslash keeps the next character as it is.
const SCRIPT = "Script", LIMIT = 1000;        // steps, so that no script runs forever
const number = (text, low, high) => { const v = Number(String(text).replace(",", ".").replace(/%$/, "")); if (!text || !Number.isFinite(v)) throw new Error("not a number: " + text); return Math.min(high, Math.max(low, v)); };
const needs = (text, what) => { if (!text) throw new Error("which " + what + "?"); return text; };
const CONDITIONS = {                          // word => what follows it => the question
  music: () => plays, call: () => WHEN["In a Call"], airpods: () => WHEN["With AirPods"], charging: () => WHEN["While Charging"],
  home: () => WHEN["On the Home Screen"], locked: () => locked,
  silent: () => () => { const r = sb().ringerControl(); return !!r && !!Number(r.call("valueForKey:", "_ringerMuted")); },
  dark: () => () => cls("UIScreen").mainScreen().traitCollection().userInterfaceStyle() === 2,
  weekend: () => () => [0, 6].includes(new Date(Date.now()).getDay()),
  app: names => { const list = needs(names, "app").split(",").map(a => a.trim()).filter(Boolean); return () => inFront(list); },
  hours: text => {
    const m = /^(\d+)\s*-\s*(\d+)$/.exec(text); if (!m) throw new Error("hours look like 22-7, not " + text);
    const [from, to] = [Number(m[1]), Number(m[2])];
    return () => { const h = new Date(Date.now()).getHours(); return from <= to ? h >= from && h < to : h >= from || h < to; };
  },
  battery: text => {
    const m = /^([<>])\s*(\d+)$/.exec(text); if (!m) throw new Error("battery looks like <20 or >80, not " + text);
    return () => { const level = Math.round(battery().batteryLevel() * 100); return level >= 0 && (m[1] === "<" ? level < Number(m[2]) : level > Number(m[2])); };
  },
};
const COMMANDS = {                            // word => what follows it => what to do
  app: name => { needs(name, "app"); return () => openApp(name); },
  shortcut: name => { needs(name, "shortcut"); scripts.shortcuts = true; return () => runShortcut("script", name); },
  link: url => { needs(url, "link"); return () => openURL(url); },
  volume: text => { const v = number(text, 0, 100) / 100; return () => { const c = sb().volumeControl(); send(c, "changeVolumeByDelta:", -1); if (v) send(c, "changeVolumeByDelta:", v); }; },
  brightness: text => { const v = number(text, 0, 100) / 100; return () => setBrightness(v); },
  vibrate: text => { if (!(text in STRENGTH)) throw new Error("vibrate Light, Medium or Strong, not " + text); return () => make("UIImpactFeedbackGenerator", "initWithStyle:", STRENGTH[text]).call("impactOccurred"); },
};
let scripts = { text: null, on: {}, open: [], leave: [], names: [], shortcuts: false }, running = {};
function parseScripts(text) {
  const tokens = (text.match(/(?:\\[^]|[^\\{};])+|[{};]/g) || []).map(t => t.trim()).filter(Boolean), clean = t => t.replace(/\\([^])/g, "$1").trim();
  const split = (t, at) => { const parts = [""]; for (const c of t.match(/\\[^]|[^]/g) || []) if (c === at) parts.push(""); else parts[parts.length - 1] += c; return parts; };
  const wordOf = t => { const m = /^(\w+)\s*([^]*)$/.exec(t) || ["", "", ""]; return [m[1].toLowerCase(), m[2]]; };
  const condition = t => {
    const any = split(t, "|").map(all => split(all, "&").map(one => {
      one = one.trim(); const not = one[0] === "!", [word, rest] = wordOf(not ? one.slice(1).trim() : one);
      if (!Object.keys(CONDITIONS).includes(word)) throw new Error("no such condition: " + (one || "(empty)"));
      const ask = CONDITIONS[word](clean(rest)); return () => !!ask() !== not;
    }));
    return () => any.some(all => all.every(ask => ask()));
  };
  let at = 0;
  const body = () => {
    if (tokens[at++] !== "{") throw new Error("a { is missing after " + tokens[at - 2]);
    const list = [];
    while (tokens[at] !== "}") { if (at >= tokens.length) throw new Error("a } is missing at the end"); if (tokens[at] === ";") at++; else list.push(step()); }
    at++; return list;
  };
  const bodies = () => { const all = []; while (tokens[at] === "{") all.push(body()); if (!all.length) throw new Error("a { is missing"); return all; };
  const BLOCKS = {                            // a step gets go(list, then), and next() for what comes after it
    if: rest => {
      const ask = condition(rest), yes = body(); let no = [];
      if (/^else\b/i.test(tokens[at] || "")) { const more = tokens[at].replace(/^else\s*/i, ""); if (more) { tokens[at] = more; no = [step()]; } else { at++; no = body(); } }
      return (go, next) => go(ask() ? yes : no, next);
    },
    repeat: rest => { const times = number(rest, 0, 100), list = body(); return (go, next) => { let n = 0; const again = () => n++ < times ? go(list, again) : next(); again(); }; },
    wait: rest => {
      if (!/^until\b/i.test(rest)) { const s = number(rest, 0, 600); return (go, next) => after(Math.max(0.02, s), next); }
      const ask = condition(rest.replace(/^until\s*/i, ""));
      return (go, next) => { let n = 0; const look = () => ask() ? next() : ++n > 240 ? log("Script: waited two minutes, stopped") : after(0.5, look); look(); };
    },
    alternate: () => { const all = bodies(); let n = 0; return (go, next) => go(all[n++ % all.length], next); },
    random: () => { const all = bodies(); return (go, next) => go(all[Math.floor(Math.random() * all.length)], next); },
    stop: () => () => {},
  };
  const step = () => {
    const t = tokens[at++], name = clean(t), [word, rest] = wordOf(t), known = (table, k) => Object.keys(table).includes(k);
    let run;
    if (known(ACTIONS, name)) { run = ACTIONS[name]; found.names.push(name); }
    else if (known(BLOCKS, word)) return BLOCKS[word](rest);
    else if (known(COMMANDS, word)) run = COMMANDS[word](clean(rest));
    else throw new Error("not known: " + t);
    return (go, next) => { run(); after(0.1, next); };
  };
  const found = scripts = { text, on: {}, open: [], leave: [], names: [], shortcuts: false };
  while (at < tokens.length) {
    const t = tokens[at++], [word, rest] = wordOf(t), what = clean(rest);
    if (t === ";") continue;
    if (word === "on") { const trigger = BUTTONS[what]; if (!trigger) throw new Error("no such button: " + what); if (found.on[trigger]) throw new Error("two scripts for " + what); found.on[trigger] = body(); }
    else if (word === "open" || word === "leave") found[word].push({ app: needs(what, "app"), body: body() });
    else throw new Error('a script starts with "on" and a button, not ' + t);
  }
  return found;
}
function readScripts() {
  const text = String(pref("script") || "");
  if (text === scripts.text) return;
  running = {};
  try {
    const s = parseScripts(text), n = Object.keys(s.on).length + s.open.length + s.leave.length;
    if (n) log("Script:", n, n > 1 ? "scripts" : "script", "ready");
  } catch (e) { scripts = { text, on: {}, open: [], leave: [], names: [], shortcuts: false }; log("Script not used,", e.message); }
}
function runScript(name, body) {              // the same press again starts it over
  const me = running[name] = {}; let steps = 0;
  const go = (list, then) => {
    let n = 0; steps++;
    const next = () => {
      if (running[name] !== me) return;
      if (n >= list.length) return then();
      if (++steps > LIMIT) return log("Script: too many steps, stopped");
      list[n++](go, next);
    };
    next();
  };
  go(body, () => { delete running[name]; });
}
function runAppScripts(left) {                // an app was opened or left
  for (const [list, id, title, word] of [[scripts.leave, left.id, left.name, "left"], [scripts.open, frontApp, frontName, "opened"]]) if (id)
    list.forEach((s, n) => { if (s.app.split(",").some(a => [plain(id), plain(title)].includes(plain(a)))) after(0.3, () => { log(title || id, word, "->", SCRIPT); runScript(word + n, s.body); }); });
}
readScripts(); onPrefs(() => { readRules(); readScripts(); });
function actionFor(trigger) {
  const rule = rules.find(r => r.trigger === trigger && holds(r.when));
  if (!rule && scripts.on[trigger]) return SCRIPT;
  const name = rule ? rule.action : pref(trigger);
  return name && name !== NONE && name !== IOS && ACTIONS[name] ? name : null;
}
function fire(trigger, inTimer, note) {
  const name = actionFor(trigger);
  if (!name) return false;
  const run = () => { log(trigger, "->", name + (note || "")); vibrate(name); if (name === SCRIPT) runScript(trigger, scripts.on[trigger] || []); else ACTIONS[name](); };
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
const wants = which => keys[which].some(actionFor) || !!actionFor(keys[other(which)][2]) || !!actionFor("volumeBoth");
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
  const both = !!lock.button && lock.button.isButtonDown() && lockAndAction();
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
  const left = { id: frontApp, name: frontName }, id = has(display, "bundleIdentifier") ? display.bundleIdentifier() : null;
  noteFront(id, id && has(display, "displayName") ? display.displayName() : "");
  if (frontApp !== left.id) runAppScripts(left);
});

onSwitch(on => {
  if (!on) keepAwake(false);
  waiting = null;
  for (const b of [button.up, button.down]) { b.ours = false; b.hold = 0; }
  running = {}; act.down = act.chord = lock.mute = false;
  lockLetGo(); action.cancel(); cameraClicks.cancel(); camera.ours = camera.passed = false;
});
// Reads what the chosen actions need before the first press.
function readAhead() {
  const chosen = new Set([...Object.values(BUTTONS).map(t => pref(t)), ...rules.map(r => r.action), ...[1, 2, 3].flatMap(n => ["A", "B", "C"].map(x => pref("combo" + n + x))), ...scripts.names]);
  if (!shortcuts && (scripts.shortcuts || [...chosen].some(a => String(a).startsWith("Run Shortcut")))) readShortcuts();
  for (const name of Object.keys(CAPTURES)) if (chosen.has(name) && !captures[CAPTURES[name][0]]) readCapture(name);
  APPS.forEach((key, n) => { if (chosen.has("Open App" + (n ? " " + (n + 1) : "")) && appList(n)[0]) findApp(appList(n)[0]); });
}
after(1, readAhead);
log("Triggr Lite", VERSION, "on", device.model, device.system + ":", listening, "hooks in place" + (refused.length ? ", refused: " + refused.join(", ") : ""));
