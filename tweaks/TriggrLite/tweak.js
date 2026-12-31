// Triggr Lite for jinsb, iOS 27.
//
// Each trigger is a setting that holds the name of an entry in ACTIONS. With nothing assigned, the press goes to iOS.

const NONE = "None";
const setting = (key, normal, low, high) => Math.min(high, Math.max(low, Number(pref(key)) || normal));
const gap = () => setting("gap", 0.25, 0.1, 0.6);             // longest time from a release to the next press of the same series
const holdTime = () => setting("holdTime", 0.4, 0.2, 1);      // seconds until a press is a hold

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

let frontApp = null, lastApp = null;        // null = Home Screen, or not known yet
function noteFront(id) {
  if (id === frontApp) return;
  if (frontApp) lastApp = frontApp;
  frontApp = id;
}
function openApp(id) { if (id) send(sb(), "launchApplicationWithIdentifier:suspended:", id, false); }

function stepVolume(up) { send(sb().volumeControl(), "changeVolumeByDelta:", (up ? 1 : -1) / 16); }

function openURL(text) {
  const url = text && cls("NSURL").call("URLWithString:", text);
  if (url) send(sb(), "openURL:options:completionHandler:", url, {}, null); else log("not a web address:", text);
}
const media = () => shared("SBMediaController");
const calls = () => shared("TUCallCenter");

// "Previous" only restarts a song that has played for a few seconds, and the app decides. So this sends it again until
// the title changes, three times at most. An app that went back 15 seconds instead, such as a podcast app, is left alone.
let previousId = 0, skippedAt = -9;
function playing() {                          // { song, at }: at is null if the position is not known
  const m = media(), info = has(m, "_nowPlayingInfo") ? m.call("_nowPlayingInfo") : null;
  const get = key => info["kMRMediaRemoteNowPlayingInfo" + key];
  if (!info || typeof get("Title") !== "string") return null;
  const start = get("ElapsedTime"), stamp = get("Timestamp"), rate = get("PlaybackRate");
  const since = has(stamp, "timeIntervalSinceNow") ? -stamp.call("timeIntervalSinceNow") : 0;
  // No identifiers: some apps get a new one with every update.
  return { song: ["Title", "Artist", "Album"].map(k => String(get(k))).join("\n"),
    at: typeof start === "number" ? start + since * (typeof rate === "number" ? rate : 1) : null };
}
function nextTrack() { skippedAt = now(); send(media(), "changeTrack:eventSource:", 1, 0); }
function previousTrack() {
  const id = ++previousId, atStart = now() - skippedAt < 3, first = playing();
  const say = (...a) => log("Previous Track:", ...a), place = p => !p ? "no song known" : p.at === null ? "position not known" : "at " + p.at.toFixed(1) + " s";
  let sends = 0;
  const back = () => {
    const before = playing(), m = media();
    const direct = sends++ > 0 && has(m, "_sendMediaCommand:options:");         // 5: the previous track, in MediaRemote
    const taken = direct ? m.call("_sendMediaCommand:options:", 5, {}) : send(m, "changeTrack:eventSource:", -1, 0);
    say(place(before) + ",", "sent", direct ? "command 5" : "changeTrack", "->", String(taken));
    let looks = 8;
    const look = () => {
      if (id !== previousId) return;
      const current = playing();
      if (first && current && current.song !== first.song) return say("the song changed");
      if (sends >= 3) return --looks > 0 ? after(0.12, look) : say("still the same song,", place(current));
      if (!first || !current) return sends < 2 && !atStart ? back() : undefined;        // nothing to go by but the time since the last skip
      const known = before && before.at !== null && current.at !== null, moved = known && current.at < before.at - 0.5;
      if (moved && current.at < 3) return back();                                       // it restarted
      if (moved && current.at > 3) return say("the app went back within it,", place(current));
      if (--looks > 0) return after(0.12, look);
      if (sends === 1 && (known ? before.at < 3 : atStart)) return say("still the same song,", place(current));      // it may only be slow
      back();
    };
    after(0.12, look);
  };
  back();
  skippedAt = now();
}

// AirPods and Beats with noise control, while they play the iPhone's sound. Which modes there are depends on the model
// and its settings: "Off" can be turned off, and only newer ones have Adaptive.
const MODE = "AVOutputDeviceBluetoothListeningMode";
const CANCEL = MODE + "ActiveNoiseCancellation", TRANSPARENT = MODE + "AudioTransparency", ADAPTIVE = MODE + "Automatic", OFF = MODE + "Normal";
function setNoiseControl(choose) {            // choose: (current mode, modes it has) => mode
  const context = shared("AVOutputContext", "sharedSystemAudioContext");
  for (const d of send(context, "outputDevices") || []) {
    const modes = has(d, "availableBluetoothListeningModes") ? d.call("availableBluetoothListeningModes") || [] : [];
    if (!modes.length) continue;
    const mode = choose(send(d, "currentBluetoothListeningMode"), modes);
    if (!modes.includes(mode)) return log("these headphones do not offer", String(mode).replace(MODE, ""));
    if (send(d, "setCurrentBluetoothListeningMode:error:", mode, 0) === false) log("the headphones refused", mode.replace(MODE, ""));
    return;
  }
  log("no headphones with noise control are playing");
}

// Runs a shortcut by its name, the way Back Tap does: in the background, without the Shortcuts app.
const plain = name => String(name).normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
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

// Records with the Camera app's own "start capture" app intent, which opens Camera and starts at once. Its options are
// read from iOS, as their names are not public: the video mode, and the ultra wide camera (0.5x) if it is offered.
const CAMERA = "com.apple.camera", RECORD = "Record Video (0.5x)";
const make = (name, sel, ...args) => cls(name).call("alloc").call(sel, ...args);
function readRecording() {
  if (!["LNMetadataProvider", "LNAction", "LNProperty", "LNValue", "WFLinkActionWorkflowRunnerClient"].every(n => cls(n))) { log("Record: iOS has no app intents here"); return null; }
  const provider = cls("LNMetadataProvider").new();
  const intent = send(provider, "actionForBundleIdentifier:andActionIdentifier:error:", CAMERA, "StartCaptureIntent", 0);
  if (!intent) { log("Record: Camera has no start capture intent. It has:", (send(provider, "actionIdentifiersForBundleIdentifier:error:", CAMERA, 0) || []).join(", ") || "none"); return null; }
  const enums = send(provider, "enumsForBundleIdentifier:error:", CAMERA, 0) || [], values = [];
  let video = false;
  for (const p of send(intent, "parameters") || []) {
    const name = send(p, "name"), type = send(p, "valueType"), id = has(type, "enumerationIdentifier") ? type.call("enumerationIdentifier") : null;
    const options = id && enums.find(e => send(e, "identifier") === id);
    if (!options) continue;                   // the timer
    const cases = (send(options, "cases") || []).map(c => send(c, "identifier")), lens = /device|lens|camera/i.test(name + id) && !/mode/i.test(name);
    const pick = lens ? cases.find(c => /ultra|super|0[._]?5/i.test(c)) : cases.find(c => /^video$/i.test(c));
    log("Record:", name, "can be", cases.join(", ") + ".", pick ? "Using " + pick : lens ? "No 0.5x among them, so Camera chooses" : "None used");
    if (!pick) continue;
    if (!lens) video = true;
    values.push(make("LNProperty", "initWithIdentifier:value:", name, make("LNValue", "initWithValue:valueType:", pick, type)));
  }
  if (!video) { log("Record: no video mode"); return null; }              // else it could take a photo
  return kept.record = make("LNAction", "initWithMetadata:bundleIdentifier:parameters:", intent, CAMERA, values);
}
function recordVideo() {
  const open = () => openURL("camera://configuration?capturemode=video&capturedevice=back");
  const start = kept.record || readRecording();
  if (!start) return open();                  // at least Camera, in video mode
  send(kept.recorder = make("WFLinkActionWorkflowRunnerClient", "initWithLinkAction:bundleIdentifier:runSource:", start, CAMERA, 0), "start");
  after(2.5, () => {
    const lockScreen = shared("SBLockScreenManager");
    if (frontApp === CAMERA || has(lockScreen, "isUILocked") && lockScreen.isUILocked()) return;
    log("Record: Camera did not open, opening it in video mode"); open();
  });
}
function stepBrightness(step) {
  const c = cls("BrightnessSystemClient"); if (!c) return;
  const level = Math.min(1, Math.max(0, cls("UIScreen").mainScreen().brightness() + step));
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

const ACTIONS = {
  "Do Nothing": () => {},
  "Home Screen": () => send(sb(), "_simulateHomeButtonPressWithCompletion:", null),
  "App Switcher": () => send(onScene("switcherController"), "toggleMainSwitcherWithSource:animated:", 1, true),
  "Last App": () => openApp(lastApp),
  "Quit Current App": () => {
    if (frontApp) send(shared("FBSystemService"), "terminateApplication:forReason:andReport:withDescription:completion:",
      frontApp, 1, false, "Triggr Lite: Quit Current App", null);
  },
  "Close Background Apps": closeBackgroundApps,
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
  "Screenshot": () => send(sb(), "takeScreenshot"),
  "Lock": () => send(sb(), "_simulateLockButtonPress"),
  "Apple Pay": () => {                      // iOS's own double press of the side button
    const side = send(sb(), "lockHardwareButton");
    send(side && side.buttonActions(), "performDoublePressActions");
  },
  "Camera": () => openApp("com.apple.camera"),
  "Record Video (0.5x)": recordVideo,
  "Camera Control": () => clickCamera(),
  "Power Off Slider": () => send(shared("SBMainWorkspace"), "presentPowerDownTransientOverlay"),
  "Flashlight": () => {
    const light = shared("SBUIFlashlightController");
    if (!has(light, "setLevel:")) return;
    if (light.level() > 0) { light.call("setLevel:", 0); send(light, "coolDown"); }
    else { send(light, "warmUp"); light.call("setLevel:", Math.min(4, Math.max(1, Number(send(light, "_loadFlashlightLevel")) || 2))); }
  },
  "Silent Mode": () => {
    const ringer = sb().ringerControl();
    if (!ringer) return;
    const muted = !!Number(ringer.call("valueForKey:", "_ringerMuted"));
    send(ringer, "setRingerMuted:withFeedback:reason:clientType:", !muted, true, "Triggr Lite", 1);
  },
  "Rotation Lock": () => {
    const lock = shared("SBOrientationLockManager");
    if (lock) lock.isUserLocked() ? lock.unlock() : lock.call("lock");
  },
  "Toggle Wi-Fi": () => { const w = sb().wifiManager(); if (w) send(w, "setWiFiEnabled:", !w.wiFiEnabled()); },
  "Toggle Bluetooth": () => { const b = shared("BluetoothManager"); if (b) send(b, "setEnabled:", !b.enabled()); },
  "Toggle Airplane Mode": () => { const a = sb().airplaneModeController(); if (a) send(a, "setInAirplaneMode:", !a.isInAirplaneMode()); },
  "Toggle Do Not Disturb": toggleDoNotDisturb,
  "Toggle Low Power Mode": () => { const p = shared("_PMLowPowerMode"); if (p) send(p, "setPowerMode:fromSource:", p.getPowerMode() ? 0 : 1, "Settings"); },
  "Toggle Dark Mode": () => {
    const c = cls("UISUserInterfaceStyleMode"); if (!c) return;
    const mode = kept.style = kept.style || c.call("alloc").call("initWithDelegate:", null);
    send(mode, "setModeValue:", cls("UIScreen").mainScreen().traitCollection().userInterfaceStyle() === 2 ? 1 : 2);
  },
  "Toggle Keep Screen Awake": () => keepAwake(!kept.awake),
  "Volume Up": () => stepVolume(true),
  "Volume Down": () => stepVolume(false),
  "Brightness Up": () => stepBrightness(1 / 16),
  "Brightness Down": () => stepBrightness(-1 / 16),
  "Play or Pause": () => send(shared("SBMediaController"), "togglePlayPauseForEventSource:", 0),
  "Next Track": nextTrack,
  "Previous Track": previousTrack,
  "Now Playing App": () => { const app = send(media(), "nowPlayingApplication"); if (app) openApp(app.bundleIdentifier()); },
  "AirPlay Picker": () => { const c = cls("MPMediaControls"); if (c) send(kept.airplay = c.new(), "present"); },
  "AirPods Noise Cancellation": () => setNoiseControl(() => CANCEL),
  "AirPods Transparency": () => setNoiseControl(() => TRANSPARENT),
  "AirPods Adaptive": () => setNoiseControl(() => ADAPTIVE),
  "AirPods Noise Control Off": () => setNoiseControl(() => OFF),
  "Toggle AirPods Noise Cancellation": () => setNoiseControl(now => now === CANCEL ? TRANSPARENT : CANCEL),
  "Next AirPods Mode": () => setNoiseControl((now, modes) => {
    const order = [OFF, TRANSPARENT, ADAPTIVE, CANCEL].filter(m => modes.includes(m));
    return order[(order.indexOf(now) + 1) % order.length];
  }),
  "Answer Call": () => { const c = calls(), call = send(c, "incomingCall"); if (call) send(c, "answerCall:", call); },
  "End or Decline Call": () => {
    const c = calls(), call = send(c, "incomingCall");
    if (call) send(c, "disconnectCall:", call); else send(c, "disconnectCurrentCallAndActivateHeld");
  },
  "Open App": () => openApp(String(pref("app") || "").trim()),
  "Open App 2": () => openApp(String(pref("app2") || "").trim()),
  "Open App 3": () => openApp(String(pref("app3") || "").trim()),
  "Run Shortcut": () => runShortcut("shortcut"),
  "Run Shortcut 2": () => runShortcut("shortcut2"),
  "Run Shortcut 3": () => runShortcut("shortcut3"),
  "Open URL": () => openURL(String(pref("url") || "").trim()),
};

// ---- hooks ----
const VERSION = "1.0.6.5";
let listening = 0; const refused = [];
function listen(name, sel, fn) { if (hook(name, sel, fn)) listening++; else refused.push(name + " " + sel); }

// ---- triggers ----
// In a hook, actions run just after it returns, so a press never waits for one. In a timer they run at once.
const actionFor = trigger => { const name = pref(trigger); return name && name !== NONE && ACTIONS[name] ? name : null; };
function fire(trigger, inTimer, note) {
  const name = actionFor(trigger);
  if (!name) return false;
  const run = () => { log(trigger, "->", name + (note || "")); ACTIONS[name](); };
  if (inTimer) run(); else after(0.02, run);
  return true;
}
const now = () => Date.now() / 1000;

// Tells one, two and three presses and a hold apart, the same way for each button. The time to the next press counts
// from the release, so it does not matter how long a press is. It waits only if more presses could mean something.
//   keys: the triggers of 1, 2 and 3 presses    hold: that of a hold    rest(n): n presses without an action
//   wait(n, most): how long to wait after press n    onHold(): a hold without an action
function presses({ keys, hold, rest, wait, onHold }) {
  const b = { down: false, held: false, wasHold: false, n: 0, id: 0, up: -9, longest: 0 };
  b.taken = () => keys.some(actionFor) || !!actionFor(hold);
  b.most = () => actionFor(keys[2]) ? 3 : actionFor(keys[1]) ? 2 : actionFor(keys[0]) ? 1 : 0;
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
    if (actionFor(hold) || onHold) after(holdTime(), () => {
      if (id !== b.id || !b.down) return;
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
  return has(phone, "incomingCallExists") && phone.incomingCallExists();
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
const lock = { button: null, last: -9, ours: false, chordAt: -9 };
const lockPresses = presses({ keys: ["lockPress", "lockDouble", "lockTriple"], hold: "lockHold",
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
listen("SBLockHardwareButton", "buttonDown:", (self, orig, r) => {
  const state = r.state();
  if (state === 1) {
    lock.button = self; lock.last = now();
    if (!lockPresses.n) lock.ours = lockPresses.taken() && screenOn() && !lockClaimed();     // before iOS wakes it for this press
    if (lock.ours) lockPresses.press();
    for (const which of ["up", "down"]) if (button[which].held) {
      if (!button[which].done && lockAnd(which)) button[which].done = true; else lockLetGo();
    }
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
  if (state === 1 && !(lock.ours && actionFor("lockHold"))) { lockLetGo(); return orig(); }
  if (!lock.ours || !actionFor("lockHold")) return orig();             // else iOS never saw this hold begin
});
// Lock + Volume Up takes a screenshot. The Screenshot action does not come here.
listen("SBCombinationHardwareButtonActions", "performTakeScreenshotAction", (self, orig) => { lockLetGo(); if (!fire("lockVolumeUp")) orig(); });

// ---- Action button ----
// iOS always gets the button going down and up. With _inhibitActions set it skips ending two assertions. They have to
// be ended here, or SpringBoard crashes at the next press.
// iOS shows its prompt as the button goes down, and a coaching banner after a few prompts that led to nothing.
let goingDown = false;
const action = presses({ keys: ["actionPress", "actionDouble", "actionTriple"], hold: "actionHold", wait: (n, most) => n < most ? gap() : 0,
  rest: (n, inTimer) => { for (let i = 0; i < n; i++) fire("actionPress", inTimer); } });       // twice without an action is once and once
function endAssertions(b) {
  for (const key of ["_systemActionPreviewingAssertion", "_systemActionPerformedInteractionAssertion"]) {
    const a = b.call("valueForKey:", key);
    if (a) { send(a, "invalidate"); b.call("setValue:forKey:", null, key); }
  }
}
listen("SBActionHardwareButton", "performActionsForButtonDown:", (self, orig) => {
  if (!action.taken()) { action.cancel(); return orig(); }
  action.press();
  if (!self.call("valueForKey:", "_buttonActiveAssertion")) endAssertions(self);
  goingDown = true;
  try { orig(); } finally { goingDown = false; }
  endAssertions(self);
});
listen("SBSystemActionPreviewCoordinator", "showPreviewForAction:withContext:", (self, orig) => goingDown ? null : orig());
listen("SBSystemActionControl", "systemActionCoachingController:canPresentCoachingForAction:", (self, orig) => action.taken() ? false : orig());
listen("SBActionHardwareButton", "performActionsForButtonLongPress:", (self, orig) => {
  if (actionFor("actionHold") && action.down) return;                  // the hold time in the settings decides
  if (action.down) action.beginHold(false);                            // iOS's hold: its release is not a press
  orig();
});
listen("SBActionHardwareButton", "performActionsForButtonUp:", (self, orig) => {
  if (!action.down || !action.held && !action.most()) { action.cancel(); return orig(); }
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
const cameraClicks = presses({ keys: ["cameraPress", "cameraDouble", "cameraTriple"], hold: "cameraHold", wait: (n, most) => n < most ? gap() : 0,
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
  noteFront(has(display, "bundleIdentifier") ? display.bundleIdentifier() : null);
});

onSwitch(on => {
  if (!on) keepAwake(false);
  waiting = null;
  for (const b of [button.up, button.down]) { b.ours = false; b.hold = 0; }
  lockLetGo(); action.cancel(); cameraClicks.cancel(); camera.ours = camera.passed = false;
  previousId++;
});
// Reads what shortcuts and recording need before the first press.
const usesShortcuts = () => ["shortcut", "shortcut2", "shortcut3"].some(k => plain(pref(k) || ""));
if (usesShortcuts()) after(1, readShortcuts);
const triggers = [...keys.up, ...keys.down, "volumeBoth", "lockVolumeUp", "lockVolumeDown", ...["lock", "action", "camera"].flatMap(b => ["Press", "Double", "Triple", "Hold"].map(t => b + t))];
if (triggers.some(t => actionFor(t) === RECORD)) after(1.2, readRecording);
log("Triggr Lite", VERSION, "on", device.model, device.system + ":", listening, "hooks in place" + (refused.length ? ", refused: " + refused.join(", ") : ""));
