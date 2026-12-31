// Triggr Lite for jinsb, iOS 27.
//
// Each trigger is a setting that holds the name of an entry in ACTIONS. With nothing assigned, the press goes to iOS.

const NONE = "None";
const HOLD = 0.5;             // seconds until a press is a hold
const SEQUENCE = 0.4;         // Up, then Down, or the same one twice: longest gap between the two
const DOUBLE_TAP = 0.35;      // longest gap between Action button presses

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
    let looks = 3;
    const look = () => {
      if (id !== previousId) return;
      const current = playing();
      if (first && current && current.song !== first.song) return say("the song changed");
      if (sends >= 3) return --looks > 0 ? after(0.3, look) : say("still the same song,", place(current));
      if (!first || !current) return sends < 2 && !atStart ? back() : undefined;        // nothing to go by but the time since the last skip
      const known = before && before.at !== null && current.at !== null, moved = known && current.at < before.at - 0.5;
      if (moved && current.at < 3) return back();                                       // it restarted
      if (moved && current.at > 3) return say("the app went back within it,", place(current));
      if (--looks > 0) return after(0.3, look);
      if (sends === 1 && (known ? before.at < 3 : atStart)) return say("still the same song,", place(current));      // it may only be slow
      back();
    };
    after(0.3, look);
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
function runShortcut(key) {
  const wanted = plain(pref(key) || "");
  if (!wanted) return log("no shortcut name in the settings:", key);
  const runner = cls("WFAccessibilityWorkflowRunnerClient"), list = send(shared("VCVoiceShortcutClient", "standardClient"), "accessibilityWorkflowsWithError:", 0);
  if (!runner || !Array.isArray(list)) return log("iOS did not give the list of shortcuts");
  const found = list.find(s => plain(send(s, "name")) === wanted);
  if (!found) return log("no shortcut named", pref(key) + ".", "There are:", list.map(s => send(s, "name")).join(", ") || "none");
  const run = kept[key] = runner.call("alloc").call("initWithWorkflowIdentifier:", send(found, "identifier"));
  send(run, "start");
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
function pressCameraControl() {
  const b = send(sb(), "captureHardwareButton");
  if (!b) return log("this iPhone has no Camera Control");
  let clicks = Number(b.call("valueForKey:", "_clickCountToActivateApp")) === 2 ? 2 : 1;      // Single or Double Click in Settings
  const click = () => {
    const down = machTime();
    send(b, "_handleButtonDownAtTimestamp:isAccessibilityEvent:", down, true);
    after(0.08, () => {
      send(b, "_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:", machTime(), down, true);
      if (--clicks > 0) after(0.08, click);
    });
  };
  click();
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
  "Camera Control": pressCameraControl,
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
const VERSION = "1.0.6.3";
let listening = 0; const refused = [];
function listen(name, sel, fn) { if (hook(name, sel, fn)) listening++; else refused.push(name + " " + sel); }

// ---- triggers ----
// Actions run just after the hook returns, so a press never waits for one.
const actionFor = trigger => { const name = pref(trigger); return name && name !== NONE && ACTIONS[name] ? name : null; };
function fire(trigger) {
  const name = actionFor(trigger);
  if (!name) return false;
  after(0.02, () => { log(trigger, "->", name); ACTIONS[name](); });
  return true;
}
const now = () => Date.now() / 1000;

// ---- volume buttons ----
// Recognizer states: 1 began, 3 ended, 4 cancelled. iOS keeps the buttons while a call rings and in Camera.
const button = { up: { hold: 0 }, down: { hold: 0 } };
let waiting = null;           // a released press that may become a sequence or a double press: { which, at, id }
let counter = 0;

const keys = { up: ["volumeUp", "volumeUpHold", "volumeUpDown", "volumeUpDouble"], down: ["volumeDown", "volumeDownHold", "volumeDownUp", "volumeDownDouble"] };
const other = which => which === "up" ? "down" : "up";
const wants = which => keys[which].some(actionFor) || !!actionFor(keys[other(which)][2]) || !!actionFor("volumeBoth");
function systemNeedsButtons() {
  if (frontApp === "com.apple.camera") return true;
  const phone = shared("SBTelephonyManager", "sharedTelephonyManager");
  return has(phone, "incomingCallExists") && phone.incomingCallExists();
}
function plainPress(which) { if (!fire(keys[which][0])) stepVolume(which === "up"); }
function flushWaiting() { const w = waiting; waiting = null; if (w) plainPress(w.which); }

function volume(which, recognizer, orig) {
  const b = button[which], state = recognizer.state();
  if (state !== 2) b.held = state === 1;
  if (state === 1) {
    if (lock.button && lock.button.isButtonDown()) {
      b.ours = lockAnd(which); b.done = true;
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
    const second = waiting && now() - waiting.at < SEQUENCE && keys[waiting.which][waiting.which === which ? 3 : 2];
    if (second && actionFor(second)) {
      waiting = null; b.done = true;
      fire(second);
      return;
    }
    flushWaiting();
    if (actionFor(keys[which][1])) after(HOLD, () => { if (b.hold === id && !b.done) { b.done = true; fire(keys[which][1]); } });
  } else if (!b.ours) {
    return orig();
  } else if (state === 3 || state === 4 || state === 5) {
    b.hold = 0; b.ours = false;
    if (b.done || state !== 3) return;
    b.done = true;
    if (!actionFor(keys[which][2]) && !actionFor(keys[which][3])) return plainPress(which);
    const id = ++counter;
    waiting = { which, at: now(), id };
    after(SEQUENCE, () => { if (waiting && waiting.id === id) flushWaiting(); });
  }
}
listen("SBVolumeHardwareButton", "volumeIncreasePress:", (self, orig, r) => { volume("up", r, orig); });
listen("SBVolumeHardwareButton", "volumeDecreasePress:", (self, orig, r) => { volume("down", r, orig); });

// ---- lock button ----
// With an action on one, two or three presses, the press waits PRESSES seconds for the next one. iOS keeps presses
// that wake the screen, four or more (Emergency SOS), and all of them while Apple Pay waits for a double press.
const PRESSES = 0.35;
const lock = { button: null, downs: 0, last: 0, screenOn: false, chordAt: -9, id: 0, holding: false };
const screenOn = () => { const b = shared("SBBacklightController", "sharedInstanceForMainDisplay"); return !!b && b.screenIsOn(); };
function lockClaimed() { return !!send(shared("SBHardwareButtonService"), "hasConsumersForLockButtonDoublePressUp"); }
function lockAnd(which) {
  if (which === "up" || !fire("lockVolumeDown")) return false;       // Up is iOS's screenshot, see below
  lock.chordAt = now(); lock.id++;
  return true;
}
listen("SBLockHardwareButton", "buttonDown:", (self, orig, r) => {
  if (r.state() === 1) {
    lock.button = self;
    if (now() - lock.last < PRESSES) lock.downs++;
    else { lock.downs = 1; lock.screenOn = screenOn(); }     // before iOS wakes it for this press
    lock.last = now();
    for (const which of ["up", "down"]) if (button[which].held && !button[which].done && lockAnd(which)) button[which].done = true;
  }
  orig();
});
function lockPress(self, orig) {
  if (now() - lock.chordAt < 5) { lock.chordAt = -9; return; }         // the end of Lock + volume: do not lock
  if (!["lockPress", "lockDouble", "lockTriple"].some(actionFor) || !lock.screenOn || lockClaimed()) return orig();
  const id = ++lock.id;
  const settle = () => {
    if (id !== lock.id) return;
    const left = PRESSES - (now() - lock.last);
    if (left > 0.01) return after(left, settle);
    const n = lock.downs;
    if (n > 3 || fire(["", "lockPress", "lockDouble", "lockTriple"][n])) return;
    send(self.buttonActions(), ["", "performSinglePressAction", "performDoublePressActions", "performTriplePressActions"][n]);
  };
  after(Math.max(0.02, PRESSES - (now() - lock.last)), settle);
}
listen("SBLockHardwareButton", "singlePress:", (self, orig) => { lockPress(self, orig); });
listen("SBLockHardwareButton", "doublePress:", (self, orig) => { lockPress(self, orig); });
listen("SBLockHardwareButton", "triplePress:", (self, orig) => { lockPress(self, orig); });
listen("SBLockHardwareButton", "longPress:", (self, orig, r) => {
  const state = r.state();
  if (state === 1) lock.holding = lock.screenOn && now() - lock.chordAt > 5 && fire("lockHold");
  if (!lock.holding) return orig();
  if (state !== 1 && state !== 2) lock.holding = false;       // iOS never saw this hold begin
});
// Lock + Volume Up takes a screenshot. The Screenshot action does not come here.
listen("SBCombinationHardwareButtonActions", "performTakeScreenshotAction", (self, orig) => { if (!fire("lockVolumeUp")) orig(); });

// ---- Action button ----
// iOS always gets the button going down and up. With _inhibitActions set it skips ending two assertions. They have to
// be ended here, or SpringBoard crashes at the next press.
// iOS shows its prompt as the button goes down, and a coaching banner after a few prompts that led to nothing.
const actionKeys = ["actionPress", "actionDouble", "actionTriple", "actionHold"];
const actionButton = { held: false, down: false, presses: 0, last: 0, id: 0, goingDown: false };
const actionTaken = () => actionKeys.some(actionFor);
function endAssertions(b) {
  for (const key of ["_systemActionPreviewingAssertion", "_systemActionPerformedInteractionAssertion"]) {
    const a = b.call("valueForKey:", key);
    if (a) { send(a, "invalidate"); b.call("setValue:forKey:", null, key); }
  }
}
// Runs what the presses so far stand for. Two presses with nothing on "twice" are two single ones.
function settleAction() {
  const n = actionButton.presses;
  actionButton.presses = 0; actionButton.id++;
  if (n === 3) fire("actionTriple");
  else if (n === 2 && actionFor("actionDouble")) fire("actionDouble");
  else for (let i = 0; i < n; i++) fire("actionPress");
}
listen("SBActionHardwareButton", "performActionsForButtonDown:", (self, orig) => {
  if (now() - actionButton.last > 2) actionButton.presses = 0;          // left over from a release that never came
  actionButton.held = false; actionButton.down = true;
  if (!actionTaken()) return orig();
  if (!self.call("valueForKey:", "_buttonActiveAssertion")) endAssertions(self);
  actionButton.goingDown = true;
  try { orig(); } finally { actionButton.goingDown = false; }
  endAssertions(self);
});
listen("SBSystemActionPreviewCoordinator", "showPreviewForAction:withContext:", (self, orig) => actionButton.goingDown ? null : orig());
listen("SBSystemActionControl", "systemActionCoachingController:canPresentCoachingForAction:", (self, orig) => actionTaken() ? false : orig());
listen("SBActionHardwareButton", "performActionsForButtonLongPress:", (self, orig) => {
  settleAction();                             // presses just before the hold
  if (fire("actionHold")) actionButton.held = true; else orig();
});
listen("SBActionHardwareButton", "performActionsForButtonUp:", (self, orig) => {
  const held = actionButton.held, most = actionFor("actionTriple") ? 3 : actionFor("actionDouble") ? 2 : 1;
  actionButton.held = actionButton.down = false;
  if (!held && most === 1 && !actionFor("actionPress")) return orig();
  const was = !!Number(self.call("valueForKey:", "_inhibitActions"));
  self.call("setValue:forKey:", true, "_inhibitActions");
  try { orig(); } finally { self.call("setValue:forKey:", was, "_inhibitActions"); }
  endAssertions(self);
  if (held) return;
  if (++actionButton.presses >= most) return settleAction();
  const id = ++actionButton.id; actionButton.last = now();
  after(DOUBLE_TAP, () => { if (id === actionButton.id && !actionButton.down) settleAction(); });     // down again: its release decides
});

// The app in front, for Last App, Quit Current App and the Camera exception.
listen("SpringBoard", "frontDisplayDidChange:", (self, orig, display) => {
  orig();
  noteFront(has(display, "bundleIdentifier") ? display.bundleIdentifier() : null);
});

onSwitch(on => {
  if (!on) keepAwake(false);
  waiting = null;
  for (const b of [button.up, button.down]) { b.ours = false; b.hold = 0; }
  lock.id++; lock.holding = false;
  actionButton.held = actionButton.down = false; actionButton.presses = 0; actionButton.id++;
  previousId++;
});
log("Triggr Lite", VERSION, "on", device.model, device.system + ":", listening, "hooks in place" + (refused.length ? ", refused: " + refused.join(", ") : ""));
