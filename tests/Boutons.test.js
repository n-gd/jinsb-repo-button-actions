// python3 build.py && node tests/Boutons.test.js: runs the built script against a mock of the jinsb script API with a fake clock.
const fs = require("fs"), path = require("path"), assert = require("assert");
const dir = process.argv[2] || path.join(__dirname, "..", "public");   // the built source, so run build.py first
const entry = JSON.parse(fs.readFileSync(path.join(dir, "repo.json"), "utf8")).packages.find(p => p.id === "com.ngd.boutons");
const pkg = JSON.parse(fs.readFileSync(path.join(dir, entry.file), "utf8")), code = pkg.script;

const MENU = pkg.prefs.find(p => p.key === "actionPress").options;
function world(prefs, state = {}) {
  prefs = { vibration: "Off", ...prefs };
  let t = 1000, timers = [], sent = [], hooks = {}, logs = [];
  const defaults = Object.fromEntries(pkg.prefs.filter(p => p.key).map(p => [p.key, p.default]));
  const values = { ringing: false, level: 0, muted: false, locked: false, presented: false, ...state };
  const obj = name => {
    const call = (sel, ...a) => {
      if (sel === "respondsToSelector:") return true;
      const n = (sel.match(/:/g) || []).length; assert.strictEqual(a.length, n, sel + " argument count");
      const get = { isMainSwitcherVisible: false, incomingCallExists: values.ringing, level: values.level, isUserLocked: values.locked, isPresented: values.presented, isButtonDown: values.lockDown, screenIsOn: !values.dark, hasConsumersForLockButtonDoublePressUp: !!values.pay, brightness: 0.5, count: 0, wiFiEnabled: true, enabled: true, isInAirplaneMode: false, getPowerMode: 0, userInterfaceStyle: 2, incomingCall: values.ringing ? obj('call') : null, bundleIdentifier: 'p.p', recentAppLayouts: [obj('layout')], allItems: ['a.a', 'b.b', 'p.p', 'q.q'].map(id => ({ call: s => s === 'respondsToSelector:' ? true : id })), _loadFlashlightLevel: 3 };
      if (sel === "captureHardwareButton") return w.capture || null;
      if (sel === "changeTrack:eventSource:") { sent.push([sel, ...a]); if (a[0] < 0) return false; if (w.player) w.player.skip(1, t); return true; }     // iOS 27 refuses to go back
      if (sel === "_sendMediaCommand:options:") { sent.push([sel, ...a]); return w.player ? w.player.command(a[0], a[1], t) : true; }
      if (sel === "initWithSuiteName:") return { call: (s, ...a) => s === "objectForKey:" ? (values.vibrationOff ?? null) : s === "setObject:forKey:" ? (values.vibrationOff = a[0], sent.push(["stored", ...a]), null) : null };
      if (sel === "defaultCenter" || sel === "bundleWithPath:") return obj(sel);
      if (sel === "allInstalledApplications") { w.lookups = (w.lookups || 0) + 1; return [["com.spotify.client", "Spotify"], ["com.apple.Music", "Musique"]].map(([id, name]) => ({ bundleIdentifier: () => id, call: s => s === "respondsToSelector:" ? true : name })); }
      if (sel === "isUILocked") return !!values.uiLocked;
      if (sel === "isPlaying") return !!values.playing;
      if (sel === "hasCurrentCalls") return !!values.inCall;
      if (sel === "batteryState") return values.charging ? 2 : 1;
      if (sel === "setBatteryMonitoringEnabled:") return null;
      if (sel === "initWithStyle:") { sent.push([sel, ...a]); return obj(sel); }
      if (sel === "currentDevice") return obj(sel);
      if (sel === "outputDevices") return w.outputs || [];
      if (sel === "accessibilityWorkflowsWithError:") { const list = w.shortcuts; return list === undefined ? [] : list; }
      if (sel === "initWithWorkflowIdentifier:") sent.push([sel, ...a]);
      if (w.intent !== undefined) {
        if (sel === "actionForBundleIdentifier:andActionIdentifier:error:") { if (a[1] !== "StartCaptureIntent") return w.openIntent || null; w.reads = (w.reads || 0) + 1; return w.intent; }
        if (sel === "enumsForBundleIdentifier:error:") return w.enums;
        if (sel === "actionIdentifiersForBundleIdentifier:error:") return ["OtherIntent"];
        const made = { "initWithIdentifier:value:": () => [a[0], a[1]], "initWithValue:valueType:": () => a[0], "initWithMetadata:bundleIdentifier:parameters:": () => a[2], "initWithLinkAction:bundleIdentifier:runSource:": () => { sent.push(["record", a[0], a[1]]); return obj(sel); } }[sel];
        if (made) return made();
      }
      if (sel === "processInfo") return obj(sel);
      if (sel === "systemUptime") return t;
      if (sel in get) return get[sel];
      if (sel === "valueForKey:") return values.muted;
      if (sel.startsWith("acquire")) sent.push([sel, ...a]);
      if (sel.startsWith("acquire")) return obj(sel);
      if (/^(shared|standardClient|activeDisplay|volumeControl|ringerControl|lockHardwareButton|buttonActions|switcherController|controlCenterController|reachabilityController|wifiManager|airplaneMode|idleTimer|mainScreen|traitCollection|nowPlayingApplication|serviceFor|userRequested|alloc|initWith|URLWithString|new$)/.test(sel)) return obj(sel);
      sent.push([sel, ...a]); return null;
    };
    return new Proxy({}, { get: (_, k) => k === "call" ? call : typeof k === "string" ? (...a) => call(k.replace(/_$/, ":"), ...a) : undefined });
  };
  const env = {
    cls: n => w.ax && w.ax(n) || obj(n), log: (...a) => logs.push(a.join(' ')), device: { model: state.model || "t", system: "27" }, pref: k => ({ ...defaults, ...prefs })[k],
    hook: (c, s, f) => { hooks[c + " " + s] = f; return true; }, onSwitch: () => {}, onPrefs: f => { w.changed = f; }, views: () => [], whenGone: () => {}, every: () => {}, post: n => { sent.push(["post", n]); },
    after: (s, f) => timers.push({ at: t + s, f }), Date: class { static now() { return t * 1000; } getHours() { return values.hour ?? 12; } },
  };
  for (const k of ["cls", "views", "callback", "newClass"]) if (state[k]) env[k] = state[k];
  const ivars = { _inhibitActions: 0, _buttonActiveAssertion: null, _systemActionPreviewingAssertion: null, _systemActionPerformedInteractionAssertion: null }, dead = [];
  const assertion = name => ({ call: s => s === "respondsToSelector:" ? true : (dead.push(name), null) });
  const act = { call: (s, a, b) => { if (s === "valueForKey:") { assert(a in ivars, a); return ivars[a]; } assert.equal(s, "setValue:forKey:"); assert(b in ivars, b); ivars[b] = a; } };
  const actions = { call: (s, ...a) => { if (s === "respondsToSelector:") return true; sent.push(["ios " + s]); } };
  const cam = { call: (s, ...a) => { if (s === "respondsToSelector:") return true; hooks["SBCaptureHardwareButton " + s](cam, () => { w.ios.push([s.includes("Down") && !s.includes("Up") ? "down" : "up", t]); }, ...a); return null; } };
  const side = { isButtonDown: () => values.lockDown, buttonActions: () => actions };
  const w = {
    prefs(more) { Object.assign(prefs, more); }, logs, ivars, dead, hint: 0, iosHold: 0, ios: [], capture: state.camera ? cam : null,
    // Camera Control: what reaches iOS is in w.ios
    cam(len = 0.1) { const at = Math.round(t * 24e6), h = "SBCaptureHardwareButton _handleButton"; hooks[h + "DownAtTimestamp:isAccessibilityEvent:"](cam, () => w.ios.push(["down", t]), at, false); w.wait(len); hooks[h + "UpAtTimestamp:forDownTimestamp:isAccessibilityEvent:"](cam, () => w.ios.push(["up", t]), Math.round(t * 24e6), at, false); },
    // iOS's own three methods, as disassembled: down takes assertions, up ends the active one and, unless inhibited, shows the hint
    actDown() { hooks["SBActionHardwareButton performActionsForButtonDown:"](act, () => { assert(!ivars._systemActionPreviewingAssertion, "a live preview assertion was replaced"); ivars._inhibitActions = 0; ivars._buttonActiveAssertion = assertion("active"); const shown = hooks["SBSystemActionPreviewCoordinator showPreviewForAction:withContext:"](null, () => "preview", null, null); assert.notStrictEqual(shown, undefined); if (shown) w.hint++; ivars._systemActionPreviewingAssertion = assertion("preview"); }, null); },
    actLong() { hooks["SBActionHardwareButton performActionsForButtonLongPress:"](act, () => { w.iosHold++; }, null); },
    actUp() { hooks["SBActionHardwareButton performActionsForButtonUp:"](act, () => { ivars._buttonActiveAssertion = null; if (!ivars._inhibitActions) ivars._systemActionPreviewingAssertion = null; }, null); },
    act(len = 0.1) { w.actDown(); if (len > 0.5) { w.wait(0.5); w.actLong(); len -= 0.5; } w.wait(len); w.actUp(); },
    lockHook(m, st) { let o = 0; hooks["SBLockHardwareButton " + m](side, () => { o++; }, { state: () => st }); return o; },
    lockDown() { values.lockDown = true; assert.equal(w.lockHook("buttonDown:", 1), 1); }, lockUp() { values.lockDown = false; assert.equal(w.lockHook("buttonDown:", 3), 1); },
    lock(n = 1) { let o = 0; for (let i = 1; i <= n; i++) { w.lockDown(); w.wait(0.08); w.lockUp(); if (i <= 3) o += w.lockHook(["", "singlePress:", "doublePress:", "triplePress:"][i], 3); w.wait(0.12); } return o; },
    chordShot() { let o = 0; hooks["SBCombinationHardwareButtonActions performTakeScreenshotAction"](null, () => { o++; }); return o; }, hooks, values,
    sent, wait(s) { const end = t + s; for (;;) { timers.sort((a, b) => a.at - b.at); if (!timers.length || timers[0].at > end + 1e-9) break; const x = timers.shift(); t = Math.max(t, x.at); x.f(); } t = end; },
    vol(which, st) { let o = 0; hooks["SBVolumeHardwareButton volume" + (which === "up" ? "Increase" : "Decrease") + "Press:"](null, () => { o++; }, { state: () => st }); return o; },
    press(which, len = 0.1, end = 3) { const a = w.vol(which, 1); w.wait(len); return a + w.vol(which, end); },
    front(id, name) { hooks["SpringBoard frontDisplayDidChange:"](null, () => {}, id && { call: () => true, bundleIdentifier: () => id, displayName: () => name || id }); },
    names: () => sent.map(s => s[0]),
  };
  new Function(...Object.keys(env), code)(...Object.values(env));
  return w;
}
const SHOT = "takeScreenshot", STEP = "changeVolumeByDelta:";
let n = 0; const test = (name, f) => { try { f(); n++; } catch (e) { console.error("FAIL", name, "\n ", e.message); process.exitCode = 1; } };

test("nothing assigned: iOS gets down and up", () => { const w = world({}); assert.equal(w.press("up"), 2); w.wait(2); assert.deepEqual(w.sent, []); });
test("press runs the action, iOS gets nothing", () => { const w = world({ volumeUp: "Screenshot" }); assert.equal(w.press("up"), 0); w.wait(1); assert.deepEqual(w.names(), [SHOT]); });
test("the other button stays iOS's", () => { const w = world({ volumeUp: "Screenshot" }); assert.equal(w.press("down"), 2); w.wait(1); assert.deepEqual(w.sent, []); });
test("hold runs once, no press after it", () => { const w = world({ volumeUp: "Lock", volumeUpHold: "Screenshot" }); w.press("up", 1.2); w.wait(1); assert.deepEqual(w.names(), [SHOT]); });
test("only hold set: a short press steps the volume", () => { const w = world({ volumeDownHold: "Screenshot" }); w.press("down"); w.wait(1); assert.deepEqual(w.sent, [[STEP, -1 / 16]]); });
test("a hold timer of an earlier press does not fire in the next", () => { const w = world({ volumeUpHold: "Screenshot" }); w.press("up", 0.3); w.wait(0.1); w.press("up", 0.3); w.wait(1); assert.deepEqual(w.names(), [STEP, STEP]); });
test("Up then Down: only the sequence", () => { const w = world({ volumeUp: "Lock", volumeDown: "Home Screen", volumeUpDown: "Screenshot" }); w.press("up"); w.wait(0.1); w.press("down"); w.wait(1); assert.deepEqual(w.names(), [SHOT]); });
test("Up then Down too slow: two presses in order", () => { const w = world({ volumeUp: "Lock", volumeDown: "Screenshot", volumeUpDown: "Siri" }); w.press("up"); w.wait(0.6); w.press("down"); w.wait(1); assert.deepEqual(w.names(), ["_simulateLockButtonPress", SHOT]); });
test("Up, Up with a sequence set: two volume steps", () => { const w = world({ volumeUpDown: "Screenshot" }); w.press("up"); w.wait(0.1); w.press("up"); w.wait(1); assert.deepEqual(w.names(), [STEP, STEP]); });
test("a cancelled press (screenshot chord) does nothing", () => { const w = world({ volumeUp: "Lock" }); w.press("up", 0.1, 4); w.wait(1); assert.deepEqual(w.sent, []); });
test("ringing: the button silences the call", () => { const w = world({ volumeUp: "Lock" }, { ringing: true }); assert.equal(w.press("up"), 2); w.wait(1); assert.deepEqual(w.sent, []); });
test("Camera keeps its shutter", () => { const w = world({ volumeUp: "Lock" }); w.front("com.apple.camera"); assert.equal(w.press("up"), 2); w.front(null); assert.equal(w.press("up"), 0); });
const clean = w => { assert.equal(w.ivars._systemActionPreviewingAssertion, null); assert.equal(w.ivars._buttonActiveAssertion, null); assert.equal(w.ivars._inhibitActions, 0); };
test("Action button unassigned: all iOS", () => { const w = world({}); w.act(); w.act(1); assert.equal(w.iosHold, 1); assert.equal(w.hint, 2); assert.deepEqual(w.sent, []); clean(w); });
test("Action button press: action, no hint, no assertion left", () => { const w = world({ actionPress: "Screenshot" }); for (let i = 0; i < 3; i++) { w.act(); w.wait(1); clean(w); } assert.equal(w.hint, 0); assert.deepEqual(w.names(), [SHOT, SHOT, SHOT]); });
test("Action button press set: hold is still iOS's", () => { const w = world({ actionPress: "Screenshot" }); w.act(1); assert.equal(w.iosHold, 1); });
test("Action button hold replaces iOS's and is no press", () => { const w = world({ actionHold: "Screenshot", actionPress: "Lock", actionDouble: "Lock" }); w.act(1); w.wait(1); assert.equal(w.iosHold, 0); assert.deepEqual(w.names(), [SHOT]); clean(w); });
test("Action button: no prompt from the first moment, whatever is assigned", () => { for (const k of ["actionPress", "actionDouble", "actionHold"]) { const w = world({ [k]: "Screenshot" }); w.actDown(); assert.equal(w.hint, 0, k); assert.equal(w.ivars._systemActionPreviewingAssertion, null, k); w.wait(0.4); w.actUp(); clean(w); } });
const coach = w => w.hooks["SBSystemActionControl systemActionCoachingController:canPresentCoachingForAction:"](null, () => true, null, null);
test("coaching banner is off only while an action is set", () => { assert.equal(coach(world({ actionHold: "Lock" })), false); assert.equal(coach(world({ volumeUp: "Lock" })), true); });
test("iOS can still show previews outside the press", () => { const w = world({ actionPress: "Lock" }); w.act(); assert.equal(w.hooks["SBSystemActionPreviewCoordinator showPreviewForAction:withContext:"](null, () => "p", null, null), "p"); });
test("Action button hold set: a short press does nothing", () => { const w = world({ actionHold: "Screenshot" }); w.act(); w.wait(1); assert.equal(w.hint, 0); assert.deepEqual(w.sent, []); });
test("Action button twice, and once while twice is set", () => { const w = world({ actionDouble: "Screenshot", actionPress: "Lock" }); w.act(); w.wait(0.1); w.act(); w.wait(1); assert.deepEqual(w.names(), [SHOT]); w.act(); w.wait(1); assert.deepEqual(w.names(), [SHOT, "_simulateLockButtonPress"]); clean(w); });
test("Action button: leftovers of a lost release are ended", () => { const w = world({ actionPress: "Screenshot" }); w.actDown(); w.ivars._buttonActiveAssertion = null; w.act(); assert(w.dead.includes("preview")); clean(w); });
const TRIPLE = { actionPress: "Lock", actionDouble: "Home Screen", actionTriple: "Screenshot" }, LOCK = "_simulateLockButtonPress", HOME = "_simulateHomeButtonPressWithCompletion:";
const acts = (prefs, n, gap = 0.1) => { const w = world(prefs); for (let i = 0; i < n; i++) { w.act(); w.wait(gap); } w.wait(1); clean(w); assert.equal(w.hint, 0); return w.names(); };
test("Action button once, twice and three times are told apart", () => { assert.deepEqual(acts(TRIPLE, 1), [LOCK]); assert.deepEqual(acts(TRIPLE, 2), [HOME]); assert.deepEqual(acts(TRIPLE, 3), [SHOT]); assert.deepEqual(acts(TRIPLE, 4), [SHOT, LOCK]); });
test("Action button: three slow presses are three single ones", () => assert.deepEqual(acts(TRIPLE, 3, 0.6), [LOCK, LOCK, LOCK]));
test("Action button: only three times set, one or two do nothing", () => { assert.deepEqual(acts({ actionTriple: "Screenshot" }, 1), []); assert.deepEqual(acts({ actionTriple: "Screenshot" }, 2), []); assert.deepEqual(acts({ actionTriple: "Screenshot" }, 3), [SHOT]); });
test("Action button: twice without an action is two single presses", () => assert.deepEqual(acts({ actionPress: "Lock", actionTriple: "Screenshot" }, 2), [LOCK, LOCK]));
test("Action button: a second press that is down when time runs out still counts", () => { const w = world(TRIPLE); w.act(); w.wait(0.2); w.act(0.3); w.wait(1); assert.deepEqual(w.names(), [HOME]); });
test("Action button: press, then hold, runs both in order", () => { const w = world({ ...TRIPLE, actionHold: "Siri" }); w.act(); w.wait(0.1); w.act(1); w.wait(2); assert.deepEqual(w.names(), [LOCK, "activateFromSource:"]); clean(w); });
test("Action button: a press left over from a lost release is not counted", () => { const w = world(TRIPLE); w.act(); w.wait(0.1); w.actDown(); w.wait(3); w.ivars._buttonActiveAssertion = null; w.act(); w.wait(1); assert.deepEqual(w.names(), [LOCK]); });
test("volume twice: only the double action", () => { for (const which of ["up", "down"]) { const w = world({ volumeUp: "Lock", volumeDown: "Lock", volumeUpDouble: "Screenshot", volumeDownDouble: "Screenshot" }); w.press(which); w.wait(0.1); w.press(which); w.wait(1); assert.deepEqual(w.names(), [SHOT], which); } });
test("volume twice set: one press steps once, two slow ones step twice", () => { const w = world({ volumeUpDouble: "Screenshot" }); w.press("up"); w.wait(1); assert.deepEqual(w.sent, [[STEP, 1 / 16]]); w.press("up"); w.wait(0.6); w.press("up"); w.wait(1); assert.deepEqual(w.names(), [STEP, STEP, STEP]); });
test("volume twice and a sequence together", () => { const p = { volumeUpDouble: "Screenshot", volumeUpDown: "Lock" }; let w = world(p); w.press("up"); w.wait(0.1); w.press("down"); w.wait(1); assert.deepEqual(w.names(), [LOCK]); w = world(p); w.press("up"); w.wait(0.1); w.press("up"); w.wait(1); assert.deepEqual(w.names(), [SHOT]); });
test("both volume buttons: once, no step, no hold", () => { for (const [a, b] of [["up", "down"], ["down", "up"]]) { const w = world({ volumeBoth: "Screenshot", volumeUpHold: "Lock", volumeDownHold: "Lock" }); assert.equal(w.vol(a, 1), 0); w.wait(0.05); assert.equal(w.vol(b, 1), 0); w.wait(1); assert.equal(w.vol(a, 3) + w.vol(b, 3), 0); w.wait(1); assert.deepEqual(w.names(), [SHOT]); } });
test("both volume buttons set: each alone still steps, Camera keeps both", () => { const w = world({ volumeBoth: "Screenshot" }); w.press("up"); w.wait(1); w.press("down"); w.wait(1); assert.deepEqual(w.sent, [[STEP, 1 / 16], [STEP, -1 / 16]]); w.front("com.apple.camera"); assert.equal(w.vol("up", 1) + w.vol("down", 1), 2); });
// A player with songs 0, 1, 2...: "previous" restarts a song after 3 seconds. `seeks`: it can go to a position.
function player(at, { seeks = true, deaf = [] } = {}) {
  let song = 5, started = 1000 - at;
  return { song: () => song, skip(by, t) { song += by; started = t; },
    command(n, options, t) {
      if (deaf.includes(n)) return false;
      if (n === 24) { assert.deepEqual(options, { kMRMediaRemoteOptionPlaybackPosition: 0 }); if (!seeks) return false; started = t; } else if (n === 4) this.skip(1, t); else if (n === 5) this.skip(t - started > 3 ? 0 : -1, t); else assert.fail("command " + n);
      return true;
    } };
}
const track = (p, prefs = { actionPress: "Previous Track", volumeUp: "Next Track" }) => { const w = world(prefs); w.player = p; return w; };
test("Previous Track: one song back, wherever the song is", () => { for (const at of [0, 1, 2.9, 3.1, 30, 300]) { const p = player(at), w = track(p); w.act(); w.wait(2); assert.equal(p.song(), 4, at); assert(!w.names().includes("changeTrack:eventSource:")); } });
test("Previous Track: each press counts, at any pace", () => { for (const pause of [0.1, 0.3, 0.8, 1.5, 1.9, 2.1, 5]) { const p = player(60), w = track(p); for (let i = 0; i < 4; i++) { w.act(); w.wait(pause); } w.wait(2); assert.equal(p.song(), 1, pause); } });
test("Next and Previous mixed: always where you expect", () => { for (const pause of [0.35, 1, 4]) { const p = player(60), w = track(p); const next = () => { w.press("up"); w.wait(pause); }, back = () => { w.act(); w.wait(pause); }; next(); assert.equal(p.song(), 6); back(); assert.equal(p.song(), 5); back(); assert.equal(p.song(), 4); next(); next(); assert.equal(p.song(), 6); back(); assert.equal(p.song(), 5); } });
test("Next Track: once, and by changeTrack if the command is refused", () => { for (const deaf of [[], [4]]) { const p = player(60, { deaf }), w = track(p); w.press("up"); w.wait(2); assert.equal(p.song(), 6); } });
test("Previous Track: the log says what iOS refused", () => { const go = o => { const w = track(player(60, o)); w.act(); w.wait(2); return w.logs.join(); }; assert(go({}).includes("from the start of the song, sent")); assert(go({ seeks: false }).includes("cannot go to the start, sent")); assert(go({ deaf: [5] }).includes("refused by iOS")); });
const M = "AVOutputDeviceBluetoothListeningMode", N = M + "Normal", T = M + "AudioTransparency", C = M + "ActiveNoiseCancellation", A = M + "Automatic";
function pods(action, now, modes = [N, T, A, C]) {
  const w = world({ actionPress: action }), set = [];
  w.outputs = [{ call: () => true, plain: true }, { call: (s, ...a) => s === "respondsToSelector:" ? true : s === "availableBluetoothListeningModes" ? modes : s === "currentBluetoothListeningMode" ? now : (assert.equal(s, "setCurrentBluetoothListeningMode:error:"), assert.equal(a.length, 2), set.push(a[0]), true) }];
  w.outputs[0].call = s => s === "respondsToSelector:" ? false : assert.fail(s);     // a speaker without modes
  w.act(); w.wait(1); return { set, w };
}
test("AirPods: each action sets its mode", () => { for (const [a, m] of [["AirPods ANC", C], ["AirPods Transparency", T], ["AirPods Adaptive", A], ["AirPods ANC Off", N]]) assert.deepEqual(pods(a, null).set, [m], a); });
test("AirPods: toggle and next", () => { const go = (a, ...x) => pods(a, ...x).set[0], t = "AirPods ANC / Transparency", n = "AirPods Next Mode"; assert.equal(go(t, C), T); assert.equal(go(t, T), C); assert.equal(go(t, N), C);
  assert.deepEqual([N, T, A, C].map(m => go(n, m)), [T, A, C, N]); assert.deepEqual([T, C].map(m => go(n, m, [C, T])), [C, T]); });
test("AirPods: a mode they lack, or no AirPods, only logs", () => { const { set, w } = pods("AirPods Adaptive", C, [N, T, C]); assert.deepEqual(set, []); assert(w.logs.some(l => l.includes("do not offer Automatic"))); const v = world({ actionPress: "AirPods Transparency" }); v.act(); v.wait(1); assert.deepEqual(v.sent, []); assert(v.logs.some(l => l.includes("no headphones"))); });
const cuts = names => names.map((name, i) => ({ call: s => s === "respondsToSelector:" ? true : s === "name" ? name : s === "identifier" ? "ID-" + i : assert.fail(s) }));
function shortcut(typed, names, action = "Shortcut 1", key = "shortcut") { const w = world({ actionPress: action, [key]: typed }); w.shortcuts = names && cuts(names); w.act(); w.wait(1); return w; }
test("Run Shortcut: finds it by name and starts it, without opening an app", () => { for (const [a, k] of [["Shortcut 1", "shortcut"], ["Shortcut 2", "shortcut2"], ["Shortcut 3", "shortcut3"]]) assert.deepEqual(shortcut("Lights", ["Home", "Lights"], a, k).sent, [["initWithWorkflowIdentifier:", "ID-1"], ["start"]], a); });
test("Run Shortcut: case, spaces, curly quotes and accents typed another way still match", () => { for (const [typed, name] of [["  allume  LA lumi\u00e8re ", "Allume la lumie\u0300re"], ["Aujourd\u2019hui", "Aujourd'hui"], ["\u201cA\u201d", '"a"']]) assert.deepEqual(shortcut(typed, ["Other", name]).sent[0], ["initWithWorkflowIdentifier:", "ID-1"], typed); });
test("Run Shortcut: an unknown name, no name, or no list runs nothing and says why", () => { let w = shortcut("Light", ["Home", "Lights"]); assert.deepEqual(w.sent, []); assert(w.logs.some(l => l.includes("no shortcut named Light. There are: Home, Lights"))); w = shortcut(" ", ["Home"]); assert.deepEqual(w.sent, []); assert(w.logs.some(l => l.includes("no shortcut name in the settings"))); w = shortcut("Home", null); assert.deepEqual(w.sent, []); assert(w.logs.some(l => l.includes("did not give the list"))); });
const LOCKS = { lockPress: "Siri", lockDouble: "Home Screen", lockTriple: "Screenshot" }, SIRI = "activateFromSource:";
// n lock presses: each `len` long, `pause` after the release. iOS's own events come after each release, as on a phone.
function locks(prefs, n, len, pause, state) { const w = world(prefs, state); let ios = 0; for (let i = 1; i <= n; i++) { w.lockDown(); w.wait(len); w.lockUp(); if (i <= 3) ios += w.lockHook(["", "singlePress:", "doublePress:", "triplePress:"][i], 3); w.wait(pause); } w.wait(2); return { names: w.names(), ios, w }; }
test("lock: one, two and three presses are told apart, fast or slow", () => { for (const [len, pause] of [[0.05, 0.08], [0.1, 0.12], [0.3, 0.1], [0.35, 0.14], [0.08, 0.14]]) [[SIRI], [HOME], [SHOT]].forEach((want, i) => { const r = locks(LOCKS, i + 1, len, pause); assert.deepEqual(r.names, want, `${i + 1} x ${len}/${pause}`); assert.equal(r.ios, 0); }); });
test("lock: iOS's late event for a counted press is dropped, a lock by iOS itself is not", () => { const w = world({ lockDouble: "Screenshot" }); w.lockDown(); w.wait(0.1); w.lockUp(); w.wait(0.4); assert.deepEqual(w.names(), ["ios performSinglePressAction"]); assert.equal(w.lockHook("singlePress:", 3), 0); let o = 0; w.hooks["SBLockHardwareButton singlePress:"](null, () => { o++; }, null); assert.equal(o, 1); });
test("lock: only the hold set, a press is iOS's at once and only once", () => { const w = world({ lockHold: "Screenshot" }); assert.equal(w.lock(1), 1); w.wait(1); assert.deepEqual(w.sent, []); });
test("lock: after a hold, iOS gets no press", () => { const w = world({ lockHold: "Screenshot" }); w.lockDown(); w.wait(0.45); w.lockUp(); assert.equal(w.lockHook("singlePress:", 3), 0); w.wait(1); assert.deepEqual(w.names(), [SHOT]); assert.equal(w.lock(1), 1); });
test("lock: iOS's own hold is not a press as well", () => { const w = world({ lockPress: "Screenshot" }); w.lockDown(); w.wait(0.5); assert.equal(w.lockHook("longPress:", 1), 1); w.lockUp(); w.wait(1); assert.deepEqual(w.sent, []); });
test("lock with a volume button is iOS's screenshot or slider, not a press or a hold", () => { for (const first of ["lock", "volume"]) { const w = world({ lockPress: "Siri", lockHold: "Siri" }); if (first === "lock") { w.lockDown(); w.wait(0.05); w.vol("up", 1); } else { w.vol("up", 1); w.wait(0.05); w.lockDown(); } w.wait(1); w.vol("up", 3); w.lockUp(); w.wait(1); assert.deepEqual(w.sent, [], first); } });
test("Action button: iOS's own hold is not a press as well", () => { const w = world({ actionPress: "Screenshot" }); w.act(1); w.wait(1); assert.equal(w.iosHold, 1); assert.deepEqual(w.sent, []); clean(w); w.act(); w.wait(1); assert.deepEqual(w.names(), [SHOT]); });
test("Action button: one, two and three presses are told apart, fast or slow", () => { for (const [len, pause] of [[0.05, 0.05], [0.1, 0.2], [0.3, 0.2], [0.35, 0.1]]) [[LOCK], [HOME], [SHOT]].forEach((want, i) => { const w = world(TRIPLE); for (let k = 0; k <= i; k++) { w.act(len); w.wait(pause); } w.wait(1); assert.deepEqual(w.names(), want, `${i + 1} x ${len}/${pause}`); }); });
test("no needless wait: the last possible press runs at once, one press waits only for the set time", () => { const after = (prefs, n, s) => { const w = world(prefs); for (let i = 0; i < n; i++) { if (i) w.wait(0.1); w.act(0.05); } w.wait(s); return w.names().length; };
  assert.equal(after({ actionPress: "Lock" }, 1, 0.03), 1); assert.equal(after({ actionPress: "Lock", actionDouble: "Lock" }, 2, 0.03), 1); assert.equal(after(TRIPLE, 3, 0.03), 1); assert.equal(after(TRIPLE, 1, 0.24), 0); assert.equal(after(TRIPLE, 1, 0.26), 1); assert.equal(after({ ...TRIPLE, gapMs: 150 }, 1, 0.16), 1); });
test("the settings change the times", () => { let w = world({ ...TRIPLE, gapMs: 500 }); w.act(); w.wait(0.45); w.act(); w.wait(1); assert.deepEqual(w.names(), [HOME]); w = world({ ...TRIPLE, gapMs: 150 }); w.act(); w.wait(0.2); w.act(); w.wait(1); assert.deepEqual(w.names(), [LOCK, LOCK]); assert(w.logs.some(l => l.includes("0.20 s after the last press, too late")));
  for (const [holdMs, want] of [[800, LOCK], [300, SHOT]]) { w = world({ actionPress: "Lock", actionHold: "Screenshot", holdMs }); w.act(0.6); w.wait(1); assert.deepEqual(w.names(), [want]); assert.equal(w.iosHold, 0); clean(w); } });
const CAM = { cameraPress: "Lock", cameraDouble: "Home Screen", cameraTriple: "Screenshot", cameraHold: "Siri" }, cams = (prefs, n, len = 0.1, state = {}) => { const w = world(prefs, { camera: true, ...state }); for (let i = 0; i < n; i++) { w.cam(len); w.wait(0.12); } w.wait(2); return w; };
test("Camera Control unassigned: all iOS, at once", () => { const w = cams({ volumeUp: "Lock" }, 2); assert.equal(w.ios.length, 4); assert.deepEqual(w.sent, []); });
test("Camera Control: once, twice, three times and hold, and iOS sees none", () => { [LOCK, HOME, SHOT].forEach((want, i) => { const w = cams(CAM, i + 1); assert.deepEqual(w.names(), [want]); assert.deepEqual(w.ios, []); }); const w = cams(CAM, 1, 0.6); assert.deepEqual(w.names(), [SIRI]); assert.deepEqual(w.ios, []); });
test("Camera Control: a click without an action goes on to iOS, as many as there were", () => { let w = cams({ cameraDouble: "Lock" }, 1); assert.deepEqual(w.ios.map(e => e[0]), ["down", "up"]); assert.deepEqual(w.sent, []); w = cams({ cameraPress: "Lock", cameraTriple: "Lock" }, 2); assert.deepEqual(w.ios.map(e => e[0]), ["down", "up", "down", "up"]); w = cams({ cameraHold: "Lock" }, 1); assert.deepEqual(w.ios.map(e => e[0]), ["down", "up"]); assert.deepEqual(w.sent, []); });
test("Camera Control: a hold without an action is iOS's hold, and no click", () => { const w = cams({ cameraPress: "Lock" }, 1, 1.5); assert.deepEqual(w.ios.map(e => e[0]), ["down", "up"]); assert(w.ios[1][1] - w.ios[0][1] > 1); assert.deepEqual(w.sent, []); });
test("Camera Control: iOS keeps it in Camera and with the screen off", () => { assert.equal(cams(CAM, 1, 0.1, { dark: true }).ios.length, 2); const w = world(CAM, { camera: true }); w.front("com.apple.camera"); w.cam(); assert.equal(w.ios.length, 2); w.wait(1); assert.deepEqual(w.sent, []); });
test("Camera Control: the action from another button reaches iOS", () => { const w = world({ ...CAM, actionPress: "Camera Control" }, { camera: true }); w.capture.call = (c => (s, ...a) => s === "valueForKey:" ? 1 : c(s, ...a))(w.capture.call); w.act(); w.wait(1); assert.deepEqual(w.ios.map(e => e[0]), ["down", "up"]); assert.deepEqual(w.sent, []); });
test("shortcuts: the list is read ahead, not at the press", () => { const w = world({ actionPress: "Shortcut 1", shortcut: "A" }); let reads = 0; const list = cuts(["A"]); Object.defineProperty(w, "shortcuts", { get: () => { reads++; return list; } }); w.wait(1.1); assert.equal(reads, 1); w.act(); w.wait(0.1); assert.equal(reads, 1); assert.deepEqual(w.names(), ["initWithWorkflowIdentifier:", "start"]); w.wait(4); assert.equal(reads, 2); });
// Camera's intent, with the options `modes` and `lenses`
const thing = values => ({ call: s => s === "respondsToSelector:" ? true : s in values ? values[s] : assert.fail(s) }), URLV = "camera://configuration?capturemode=video&capturedevice=back";
function record({ modes = ["photo", "slomo", "video", "spatialVideo"], lenses = ["front", "back", "backUltraWide"], none, opens = true, state, action = "Video 0.5x" } = {}) {
  const w = world({ actionPress: action }, state), type = id => ({ call: (s, a) => s === "respondsToSelector:" ? !!id : id });
  w.intent = none ? null : thing({ parameters: [thing({ name: "captureMode", valueType: type("CaptureMode") }), thing({ name: "timer", valueType: type(null) }), thing({ name: "device", valueType: type("CaptureDevice") })] });
  w.enums = [["CaptureMode", modes], ["CaptureDevice", lenses]].map(([identifier, cases]) => thing({ identifier, cases: cases.map(c => thing({ identifier: c })) }));
  w.wait(1.5); w.before = w.reads; w.act(); w.wait(0.5); if (opens) w.front("com.apple.camera"); w.wait(8); return w;
}
const started = w => w.sent.filter(s => s[0] === "record").map(s => s[1]), opened = w => w.names().includes("openURL:options:completionHandler:");
test("Record: video with the ultra wide camera, prepared before the press", () => { for (const lens of ["backUltraWide", "superWide", "ultra_wide", "0.5x"]) { const w = record({ lenses: ["front", "back", lens] }); assert.deepEqual(started(w), [[["captureMode", "video"], ["device", lens]]], lens); assert.equal(w.before, 1); assert.equal(w.reads, 1); assert(!opened(w)); } });
test("Record: without a 0.5x option it still records, and the log lists the options", () => { const w = record({ lenses: ["front", "back"] }); assert.deepEqual(started(w), [[["captureMode", "video"]]]); assert(w.logs.some(l => l.includes("device can be front, back. No 0.5x"))); });
test("Record: never starts a photo: without the video mode or the intent it only opens Camera", () => { for (const o of [{ modes: ["photo", "spatialVideo"] }, { none: true }]) { const w = record(o); assert.deepEqual(started(w), []); assert(opened(w)); } });
test("Record: opens Camera if the intent did not, but not over the Lock Screen", () => { assert(opened(record({ opens: false }))); assert(!opened(record({ opens: false, state: { uiLocked: true } }))); });
// Camera's screen as VoiceOver sees it. by: what lowers the zoom; press: whether the shutter takes a press; opening: whether the intent that opens a mode exists
function lens({ by = 2005, action = "Photo 0.5x", at = 1, press = true, opening = true, before = 0, front = 0.5, shutter = "Prendre une photo", app = "com.apple.camera", state, levels = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 2] } = {}) {
  const LEVELS = levels, w = world({ actionPress: action }, state), cam = w.camera = { zoom: at, shots: [], setting: before, touches: [], took: null }, type = { call: s => s === "respondsToSelector:" ? true : "CaptureMode" };
  const element = (values, more = {}) => ({ call: (s, ...a) => s === "respondsToSelector:" ? true : s in more ? more[s](...a) : values[s] ?? null });
  const shift = d => { cam.zoom = LEVELS[Math.max(0, Math.min(2, LEVELS.indexOf(cam.zoom) + d))]; };
  const screen = () => cam.setting && cam.open ? [element({ label: "Viseur", frame: [0, 60, 320, 420] }), element({ label: "Zoom", value: String(cam.zoom).replace(".", ",") + (cam.zoom === 1 ? ",0x" : "x"), frame: [100, 440, 120, 40] }, { "performAction:": n => { if (n === by) shift(-1); else if (n === 2004 || n === 2005) shift(1); } }),
    element({ label: shutter, frame: [125, 560, 70, 70] }, { press: () => { if (press) cam.shots.push(cam.zoom); return press; } }), element({ label: "Photo", frame: [130, 640, 60, 20] })] : [];
  w.ax = n => ({ AXElement: element({}, { primaryApp: () => cam.setting ? element({ bundleId: app }, { visibleElements: screen }) : null }), AXUIElement: element({}), AXBackBoardServer: element({}, { server: () => element({}, { "postEvent:systemEvent:": e => { cam.touches.push(e); if (e[0] === 1 && e[2] > 500) cam.shots.push(cam.zoom); if (e[0] === 1 && e[2] < 500 && e[1] < 140 && by === "touch") cam.zoom = 0.5; } }) }),
    AXEventRepresentation: element({}, { "touchRepresentationWithHandType:location:": (t, p) => [t, ...p] }), NSUserDefaults: element({}, { alloc: () => element({}, { "initWithSuiteName:": () => element({}, { "objectForKey:": () => cam.setting, "setObject:forKey:": v => { cam.setting = v; }, "removeObjectForKey:": () => { cam.setting = null; } }) }) }) })[n];
  w.openIntent = opening ? thing({ parameters: [thing({ name: "target", valueType: type })] }) : null;
  w.intent = thing({ parameters: [thing({ name: "captureMode", valueType: type })] }); w.enums = [thing({ identifier: "CaptureMode", cases: ["photo", "video"].map(c => thing({ identifier: c })) })];
  w.wait(1.5); w.act(); w.wait(front); if (front < 5) { cam.open = true; w.front("com.apple.camera"); } w.wait(9); return w;
}
const wideShot = (w, zoom = 0.5) => { assert.deepEqual(w.camera.shots, [zoom], w.logs.join("\n")); assert(!w.camera.setting, "the setting was left on"); };
test("0.5x: opens Camera in the right mode, lowers the zoom, then presses the shutter", () => { for (const [action, mode] of [["Photo 0.5x", "photo"], ["Video 0.5x", "video"]]) { const w = lens({ action }); wideShot(w); assert.deepEqual(started(w), [[["target", mode]]]); assert.deepEqual(w.camera.touches, []); } });
test("0.5x: small or large steps all end at 0.5, and the second time is quicker", () => { for (const levels of [[0.5, 1, 2], [0.5, 0.6, 1, 2], [0.5, 0.75, 1, 2]]) wideShot(lens({ levels }));
  const w = lens(), time = () => Number(/pressed ([\d.]+) s/.exec(w.logs.filter(l => l.includes("shutter")).at(-1))[1]), first = time(); w.camera.zoom = 1; w.camera.open = false; w.front(null); w.act(); w.wait(0.5); w.camera.open = true; w.front("com.apple.camera"); w.wait(9);
  assert.deepEqual(w.camera.shots, [0.5, 0.5]); assert(time() <= first && first < 1.3, first + " then " + time()); });
test("0.5x: no shot while Camera is still in the other mode", () => { const w = lens({ shutter: "Enregistrer la vidéo", front: 0.5 }); assert(Number(/pressed ([\d.]+) s/.exec(w.logs.join("\n"))[1]) >= 3); });
test("0.5x: another way to lower the zoom if the first does nothing or the opposite", () => { for (const by of [2004, "touch"]) { const w = lens({ by }); wideShot(w); } wideShot(lens({ at: 2 })); wideShot(lens({ at: 0.5 })); });
test("0.5x: a shutter that takes no press is touched, one with an unknown name is found by its place", () => { const w = lens({ press: false }); wideShot(w); assert.deepEqual(w.camera.touches, [[1, 160, 595], [6, 160, 595]]); wideShot(lens({ shutter: "写真を撮る" })); });
test("0.5x: without the opening intent Camera opens by its address", () => { const w = lens({ opening: false }); wideShot(w); assert(opened(w)); assert.deepEqual(started(w), []); });
test("0.5x: if it cannot be reached a photo is taken all the same, and the setting is put back", () => { const w = lens({ by: "nothing" }); assert.deepEqual(w.camera.shots, []); assert.deepEqual(started(w).at(-1), [["captureMode", "photo"]]); assert(!w.camera.setting); const v = lens({ front: 9 }); assert.deepEqual(started(v).at(-1), [["captureMode", "photo"]]); assert(!v.camera.setting); });
test("0.5x: the screen of another app is never touched", () => { const w = lens({ app: "a.b" }); assert.deepEqual(w.camera.shots, []); assert.deepEqual(w.camera.touches, []); assert.deepEqual(started(w).at(-1), [["captureMode", "photo"]]); });
test("0.5x: the setting stays on for someone who uses it", () => { const w = lens({ before: 1 }); assert.deepEqual(w.camera.shots, [0.5]); assert.equal(w.camera.setting, 1); });
const PHOTO = "Photo 0.5x";
test("Photo: a photo with the ultra wide camera, prepared before the press", () => { const w = record({ action: PHOTO }); assert.deepEqual(started(w), [[["captureMode", "photo"], ["device", "backUltraWide"]]]); assert.equal(w.before, 1); assert.equal(w.reads, 1); assert(w.logs.some(l => l.startsWith("Photo: device can be"))); assert(!opened(w)); });
test("Photo: never starts a video, and opens Camera in photo mode instead", () => { const w = record({ action: PHOTO, modes: ["video", "spatialPhoto"] }); assert.deepEqual(started(w), []); assert(opened(w)); });
test("Photo and Record on two buttons do not mix", () => { const w = record({ action: PHOTO }); const both = world({ actionPress: PHOTO, volumeUp: "Video 0.5x" }); both.intent = w.intent; both.enums = w.enums; both.wait(1.5); both.act(); both.front("com.apple.camera"); both.wait(1); both.front(null); both.press("up"); both.front("com.apple.camera"); both.wait(1); assert.deepEqual(started(both).map(v => v[0][1]), ["photo", "video"]); });
test("Record: nothing is read when no button records", () => { const w = world({ actionPress: "Lock" }); w.intent = null; w.wait(3); assert.equal(w.reads, undefined); });
const rule = (n, when, button, action) => ({ [`rule${n}When`]: when, [`rule${n}Button`]: button, [`rule${n}Action`]: action });
const once = (w, wait = 1) => { w.sent.length = 0; w.act(); w.wait(wait); return w.names(); };
test("rules: another action in an app, by its name or identifier, and the usual one elsewhere", () => { for (const app of ["Spotify", "spotify ", "com.spotify.client", "Safari, Spotify"]) { const w = world({ actionPress: "Lock", app2: app, ...rule(1, "In App 2", "Action", "Screenshot") }); w.front("com.spotify.client", "Spotify"); assert.deepEqual(once(w), [SHOT], app); w.front("a.b", "Other"); assert.deepEqual(once(w), [LOCK]); w.front(null); assert.deepEqual(once(w), [LOCK]); } });
test("rules: every situation, when it is so and when it is not", () => { const on = { "Lock Screen": { uiLocked: true }, "Music Playing": { playing: true }, "In a Call": { inCall: true }, "Charging": { charging: true }, "Night (22-7)": { hour: 23 } };
  for (const [when, state] of Object.entries(on)) { const p = { actionPress: "Lock", ...rule(1, when, "Action", "Screenshot") }; assert.deepEqual(once(world(p, state)), [SHOT], when); assert.deepEqual(once(world(p)), [LOCK], "not " + when); }
  assert.deepEqual(once(world({ actionPress: "Lock", ...rule(1, "No Music", "Action", "Screenshot") })), [SHOT]); const home = world({ ...rule(1, "Home Screen", "Action", "Screenshot") }); assert.deepEqual(once(home), [SHOT]); home.front("a.b"); assert.deepEqual(once(home), []); });
test("rules: the lists in the settings match the script", () => { const list = k => pkg.prefs.find(p => p.key === k).options; for (let n = 1; n <= 8; n++) for (const k of ["When", "Button", "Action"]) assert(list("rule" + n + k).length > 10); for (const when of list("rule8When").slice(1)) once(world({ actionPress: "Lock", ...rule(8, when, "Volume Up", "Lock"), volumeUp: "Lock" })); const w = world({ ...rule(8, "Always", "Action", "Screenshot") }); assert.deepEqual(once(w), [SHOT]); });
test("rules: the first that fits wins, half filled ones are ignored", () => { const w = world({ actionPress: "Lock", ...rule(1, "None", "Action", "Home Screen"), ...rule(2, "Always", "None", "Home Screen"), ...rule(3, "Always", "Action", "None"), ...rule(4, "Always", "Action", "— Music —"), ...rule(5, "Always", "Action", "Screenshot"), ...rule(6, "Always", "Action", "Home Screen") }); assert.deepEqual(once(w), [SHOT]); });
test("rules: iOS Default gives the button back, Do Nothing silences it", () => { let w = world({ volumeUp: "Lock", ...rule(1, "In App 2", "Volume Up", "iOS"), app2: "Game" }); w.front("g.g", "Game"); assert.equal(w.press("up"), 2); w.front(null); assert.equal(w.press("up"), 0); w = world({ volumeUp: "Lock", ...rule(1, "In App 2", "Volume Up", "Do Nothing"), app2: "Game" }); w.front("g.g", "Game"); assert.equal(w.press("up"), 0); w.wait(1); assert.deepEqual(w.sent, []); });
test("rules: a change in the settings counts at once", () => { const p = { actionPress: "Lock", vibration: "Off" }, w = world(p); assert.deepEqual(once(w), [LOCK]); w.prefs(rule(1, "Always", "Action", "Screenshot")); w.changed(); assert.deepEqual(once(w), [SHOT]); });
test("once, then hold: its own action, and once, twice and hold keep theirs", () => { const p = { actionPress: "Lock", actionHold: "Home Screen", ...rule(1, "Always", "Action then hold", "Screenshot") }; let w = world(p); w.act(); w.wait(0.1); w.act(1); w.wait(1); assert.deepEqual(w.names(), [SHOT]); clean(w); assert.equal(w.iosHold, 0); assert.deepEqual(once(w), [LOCK]); w.sent.length = 0; w.act(1); w.wait(1); assert.deepEqual(w.names(), [HOME]); w.sent.length = 0; w.act(); w.wait(0.1); w.act(); w.wait(1); assert.deepEqual(w.names(), [LOCK, LOCK]);
  w = world({ actionPress: "Lock", ...rule(1, "Always", "Action then hold", "Screenshot") }); w.act(1); w.wait(1); assert.equal(w.iosHold, 1); assert.deepEqual(w.sent, []);
  w = world({ ...rule(1, "Always", "Side then hold", "Screenshot") }); w.lockDown(); w.wait(0.1); w.lockUp(); assert.equal(w.lockHook("singlePress:", 3), 0); w.wait(0.1); w.lockDown(); w.wait(0.5); assert.equal(w.lockHook("longPress:", 1), 0); w.lockUp(); assert.equal(w.lockHook("longPress:", 3), 0); w.wait(1); assert.deepEqual(w.names(), [SHOT]); });
test("combos: in order, with the pause, and never themselves", () => { const w = world({ actionPress: "Sequence 2", combo2A: "Lock", combo2B: "None", combo2C: "Screenshot", comboMs: 500 }); w.act(); w.wait(0.1); assert.deepEqual(w.names(), [LOCK]); w.wait(0.5); assert.deepEqual(w.names(), [LOCK, SHOT]); const loop = world({ actionPress: "Sequence 1", combo1A: "Sequence 1" }); assert.deepEqual(once(loop), []); assert(loop.logs.some(l => l.includes("Sequence 1 is empty"))); assert(!pkg.prefs.find(p => p.key === "combo1A").options.includes("Sequence 1")); });
test("vibration: with the action, as strong as set, not for volume steps", () => { const w = world({ actionPress: "Lock", vibration: "Strong", volumeUp: "Volume Up" }); w.act(); w.wait(1); w.act(); w.wait(1); assert.deepEqual(w.sent, [["initWithStyle:", 2], ["impactOccurred"], [LOCK], ["impactOccurred"], [LOCK]]); w.sent.length = 0; w.press("up"); w.wait(1); assert.deepEqual(w.names(), [STEP]); });
test("Open App by name, looked up once and ahead of the press", () => { const w = world({ actionPress: "Open App 2", app2: "spotify, Safari" }); w.wait(1.5); assert.equal(w.lookups, 1); w.act(); w.wait(1); assert.deepEqual(w.sent, [["launchApplicationWithIdentifier:suspended:", "com.spotify.client", false]]); assert.equal(w.lookups, 1); const no = world({ actionPress: "Open App 2", app2: "Nope" }); assert.deepEqual(once(no, 2), []); assert(no.logs.some(l => l.includes("no app named Nope"))); });
test("Toggle Vibration turns the stored value round, and the cache is cleared before the change is told", () => { const w = world({ actionPress: "Vibration" }, { vibrationOff: 1 }); w.act(); w.wait(1); assert.deepEqual(w.sent[0], ["stored", false, "VibrationDisabled"]); const told = w.sent.filter(s => /^postNotif/.test(s[0])).map(s => s[1]); assert(told.lastIndexOf("com.apple.accessibility.cache.VibrationDisabled") < told.indexOf("com.apple.accessibility.vibration.disabled")); assert(w.names().includes("impactOccurred")); w.sent.length = 0; w.act(); w.wait(1); assert.equal(w.sent[0][1], true); assert(!w.names().includes("impactOccurred")); });
test("PC Clipboard tells DittoLink", () => { const w = world({ actionPress: "PC Clipboard" }); assert(MENU.includes("PC Clipboard")); w.act(); w.wait(1); assert.deepEqual(w.sent.filter(s => s[0] === "post"), [["post", "com.ngd.dittolink.history"]]); });
test("Stickers opens its panel", () => { const w = world({ actionPress: "Stickers" }); assert(MENU.includes("Stickers")); w.act(); w.wait(1); assert.deepEqual(w.sent.filter(s => s[0] === "post"), [["post", "com.ngd.stickers.toggle"]]); });
test("Send to PC tells DittoLink", () => { const w = world({ actionPress: "Send to PC" }); assert(MENU.includes("Send to PC")); w.act(); w.wait(1); assert.deepEqual(w.sent.filter(s => s[0] === "post"), [["post", "com.ngd.dittolink.send"]]); });
test("Skip 15 s, Shuffle, Repeat", () => { for (const [a, n] of [["Forward 15 s", 17], ["Back 15 s", 18], ["Shuffle", 6], ["Repeat", 7]]) { const w = world({ actionPress: a }); w.act(); w.wait(1); assert.equal(w.sent[0][1], n); if (n > 7) assert.deepEqual(w.sent[0][2], { kMRMediaRemoteOptionSkipInterval: 15 }); } });
test("the menu: no action lost, headings between, and a heading does nothing", () => { assert(MENU.includes("— Music —")); assert.equal(new Set(MENU).size, MENU.length); const w = world({ volumeUp: "— Music —" }); assert.equal(w.press("up"), 2); });
test("the settings: a section before every group, help next to it, short names", () => { const heads = pkg.prefs.filter(p => p.title.startsWith("━━")); assert.equal(heads.length, 10); assert(pkg.prefs[0].title.includes("App switcher\n")); assert(pkg.prefs.filter(p => p.kind === "note").length <= 1); const keys = pkg.prefs.filter(p => p.key).map(p => p.key); assert.equal(new Set(keys).size, keys.length); });
test("lock button unassigned: iOS at once", () => { const w = world({}); assert.equal(w.lock(2), 2); w.wait(1); assert.deepEqual(w.sent, []); });
test("lock twice runs once", () => { const w = world({ lockDouble: "Screenshot" }); assert.equal(w.lock(2), 0); w.wait(1); assert.deepEqual(w.names(), [SHOT]); });
test("lock twice set: one press still locks", () => { const w = world({ lockDouble: "Screenshot" }); assert.equal(w.lock(1), 0); w.wait(1); assert.deepEqual(w.names(), ["ios performSinglePressAction"]); });
test("lock three times is not twice", () => { const w = world({ lockDouble: "Lock", lockTriple: "Screenshot" }); w.lock(3); w.wait(1); assert.deepEqual(w.names(), [SHOT]); });
test("five lock presses run nothing", () => { const w = world({ lockPress: "Lock", lockDouble: "Lock", lockTriple: "Lock" }); w.lock(5); w.wait(1); assert.deepEqual(w.sent, []); });
test("lock press that wakes the screen, or pays, is iOS's", () => { for (const s of [{ dark: true }, { pay: true }]) { const w = world({ lockDouble: "Screenshot" }, s); assert.equal(w.lock(2), 2); w.wait(1); assert.deepEqual(w.sent, []); } });
test("lock hold replaces Siri, whole hold", () => { const w = world({ lockHold: "Screenshot" }); w.lockDown(); assert.equal(w.lockHook("longPress:", 1) + w.lockHook("longPress:", 3), 0); w.wait(1); assert.deepEqual(w.names(), [SHOT]); const v = world({}); v.lockDown(); assert.equal(v.lockHook("longPress:", 1) + v.lockHook("longPress:", 3), 2); });
test("Lock + Up replaces the screenshot only when set", () => { let w = world({}); assert.equal(w.chordShot(), 1); w = world({ lockVolumeUp: "Lock" }); assert.equal(w.chordShot(), 0); w.wait(1); assert.deepEqual(w.names(), ["_simulateLockButtonPress"]); });
test("Lock + Down, either first: once, no volume step, no lock", () => { for (const first of ["lock", "volume"]) { const w = world({ lockVolumeDown: "Screenshot", volumeDown: "Siri" });
  if (first === "lock") { w.lockDown(); assert.equal(w.vol("down", 1), 0); } else { w.vol("down", 1); w.lockDown(); }
  w.wait(0.1); assert.equal(w.vol("down", 3), 0); w.lockUp(); assert.equal(w.lockHook("singlePress:", 3), 0); w.wait(1); assert.deepEqual(w.names(), [SHOT], first); } });
test("Lock + Down unassigned: iOS gets both", () => { const w = world({ volumeDown: "Siri" }); w.lockDown(); assert.equal(w.press("down"), 2); w.lockUp(); assert.equal(w.lockHook("singlePress:", 3), 1); });
test("toggles flip the current state", () => { const go = a => { const w = world({ volumeUp: a }); w.press("up"); w.wait(1); return w.sent[0]; };
  assert.deepEqual(go("Wi-Fi"), ["setWiFiEnabled:", false]); assert.deepEqual(go("Airplane Mode"), ["setInAirplaneMode:", true]); assert.deepEqual(go("Low Power Mode"), ["setPowerMode:fromSource:", 1, "Settings"]); assert.deepEqual(go("Dark Mode"), ["setModeValue:", 1]); });
test("Close Background Apps keeps the front and the playing app", () => { const w = world({ volumeUp: "Close Other Apps" }); w.front("b.b"); w.press("up"); w.wait(1); assert.deepEqual(w.sent.map(x => x[1]), ["a.a", "q.q"]); });
test("Action button answers or declines a ringing call", () => { for (const [a, sel] of [["Answer Call", "answerCall:"], ["End Call", "disconnectCall:"]]) { const w = world({ actionPress: a }, { ringing: true }); w.act(); w.wait(1); assert.deepEqual(w.names(), [sel]); } });
test("the log names the version and the hooks", () => { const w = world({ actionPress: "Flashlight" }); assert(w.logs.some(l => l.includes(pkg.version) && l.includes(Object.keys(w.hooks).length + " hooks in place"))); });
test("Keep Screen Awake: on, then off", () => { const w = world({ volumeUp: "Keep Screen On" }); w.press("up"); w.wait(1); w.press("up"); w.wait(1); assert.deepEqual(w.names(), ["acquireIdleTimerDisableAssertionForReason:", "invalidate"]); });
test("Last App", () => { const w = world({ volumeUp: "Last App" }); w.front("a.a"); w.front("b.b"); w.press("up"); w.wait(1); assert.deepEqual(w.sent, [["launchApplicationWithIdentifier:suspended:", "a.a", false]]); });
test("Quit Current App does nothing on the Home Screen", () => { const w = world({ volumeUp: "Quit App" }); w.front("a.a"); w.front(null); w.press("up"); w.wait(1); assert.deepEqual(w.sent, []); });
test("Flashlight on uses the stored level, off cools down", () => { let w = world({ volumeUp: "Flashlight" }); w.press("up"); w.wait(1); assert.deepEqual(w.sent, [["warmUp"], ["setLevel:", 3]]); w = world({ volumeUp: "Flashlight" }, { level: 2 }); w.press("up"); w.wait(1); assert.deepEqual(w.sent, [["setLevel:", 0], ["coolDown"]]); });
test("Silent Mode toggles", () => { const w = world({ volumeUp: "Silent Mode" }, { muted: true }); w.press("up"); w.wait(1); assert.equal(w.sent[0][1], false); });
test("Apple Pay: iOS's double press, from any button", () => { const w = world({ actionPress: "Apple Pay" }); w.act(); w.wait(1); assert.deepEqual(w.names(), ["performDoublePressActions"]); const has = p => p.prefs.some(x => (x.options || []).includes("Apple Pay")); assert(has(pkg)); });
test("Camera opens the Camera app", () => { const w = world({ actionPress: "Camera" }); w.act(); w.wait(1); assert.deepEqual(w.sent, [["launchApplicationWithIdentifier:suspended:", "com.apple.camera", false]]); for (const p of [pkg]) assert(MENU.includes("Camera")); });
function camControl(count) {                                  // presses the action against a mock button
  const w = world({ actionPress: "Camera Control" }), got = [];
  w.capture = count && { call: (s, ...a) => { if (s === "respondsToSelector:") return true; if (s === "valueForKey:") { assert.equal(a[0], "_clickCountToActivateApp"); return count; } got.push([s, ...a]); return null; } };
  w.act(); w.wait(1); return { w, got };
}
test("Camera Control: down then up, marked as an accessibility press", () => { const { got } = camControl(1); assert.deepEqual(got.map(g => g[0]), ["_handleButtonDownAtTimestamp:isAccessibilityEvent:", "_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:"]); const [d, u] = got; assert(Number.isInteger(d[1]) && u[1] > d[1] && u[2] === d[1] && d[2] === true && u[3] === true); });
test("Camera Control: two clicks when Settings says Double Click", () => assert.equal(camControl(2).got.length, 4));
test("Camera Control: nothing but a log line without the button", () => { const { w, got } = camControl(0); assert.equal(got.length, 0); assert.deepEqual(w.sent, []); assert(w.logs.some(l => l.includes("no Camera Control"))); const has = p => p.prefs.some(x => (x.options || []).includes("Camera Control")); assert(has(pkg)); });
test("no status bar left, and an assignment to an action that is gone goes to iOS", () => { for (const p of [pkg]) assert(!/status ?bar/i.test(JSON.stringify(p))); const w = world({ volumeUp: "No Such Action" }); assert.equal(w.press("up"), 2); w.wait(1); assert.deepEqual(w.sent, []); });
test("every action in the menu runs without an error", () => { for (const a of MENU.filter(o => !/^(None|—.*)$/.test(o))) { const w = world({ volumeUp: a, app2: "x.y", app3: "x.z", app4: "x.u", app5: "x.v", url: "https://example.com" }, { ringing: false }); if (/^Answer/.test(a)) continue; w.front("a.a"); w.front("b.b"); w.capture = { call: (s, ...a) => s === "respondsToSelector:" ? true : s === "valueForKey:" ? 1 : (w.sent.push([s, ...a]), null) }; w.press("up"); w.wait(2); if (a !== "Do Nothing" && !/AirPods|Shortcut|Sequence/.test(a)) assert(w.sent.length, a + " sent nothing"); } });
// ---- Lock + Action button ----
const together = first => w => { if (first === "lock") { w.lockDown(); w.wait(0.08); w.actDown(); } else { w.actDown(); w.wait(0.08); w.lockDown(); } w.wait(0.1); w.actUp(); w.lockUp(); const o = w.lockHook("singlePress:", 3); w.wait(1); return o; };
test("Lock + Action, either first: once, nothing else, no lock", () => { for (const first of ["lock", "action"]) for (const more of [{}, { actionPress: "Siri", actionDouble: "Siri", lockDouble: "Siri" }]) { const w = world({ lockAction: "Screenshot", ...more }); for (let i = 1; i <= 3; i++) { assert.equal(together(first)(w), 0, first); w.wait(6); assert.deepEqual(w.names(), Array(i).fill(SHOT), first); clean(w); } } });
test("Lock + Action held on: no Siri, no hold of the Action button", () => { const w = world({ lockAction: "Screenshot", actionHold: "Lock", lockHold: "Lock" }); w.lockDown(); w.wait(0.1); w.actDown(); w.wait(0.5); w.actLong(); assert.equal(w.lockHook("longPress:", 1), 0); w.wait(1); w.actUp(); assert.equal(w.lockHook("longPress:", 3), 0); w.lockUp(); w.wait(1); assert.equal(w.iosHold, 0); assert.deepEqual(w.names(), [SHOT]); clean(w); w.wait(6); w.lockDown(); assert.equal(w.lockHook("longPress:", 1), 0); });
test("Lock + Action set: each button alone stays iOS's", () => { const w = world({ lockAction: "Screenshot" }); w.act(); w.wait(1); w.act(1); assert.equal(w.iosHold, 1); assert.equal(w.hint, 2); assert.equal(w.lock(1), 1); w.wait(1); w.lockDown(); assert.equal(w.lockHook("longPress:", 1), 1); w.lockUp(); assert.deepEqual(w.sent, []); clean(w); });
test("Lock + Action not set, or one of them is already a hold: nothing", () => { let w = world({}); together("lock")(w); together("action")(w); assert.deepEqual(w.sent, []); w = world({ lockAction: "Screenshot" }); w.lockDown(); w.wait(0.5); w.lockHook("longPress:", 1); w.actDown(); w.wait(0.1); w.actUp(); w.lockUp(); w.wait(1); assert.deepEqual(w.sent, []); w = world({ lockAction: "Screenshot" }); w.actDown(); w.wait(0.5); w.actLong(); w.lockDown(); w.wait(0.1); w.lockUp(); w.actUp(); w.wait(1); assert.deepEqual(w.sent, []); clean(w); });

// ---- Action button + volume ----
const KEY = { up: "actionVolumeUp", down: "actionVolumeDown" };
function withVolume(w, first, which, len = 0.1) {
  let o = 0; if (first === "action") { w.actDown(); w.wait(0.08); o += w.vol(which, 1); } else { o += w.vol(which, 1); w.wait(0.08); w.actDown(); }
  w.wait(len); if (len > 0.5) w.actLong(); w.actUp(); o += w.vol(which, 3); w.wait(1); return o;
}
test("Action + volume, either first: once, no step, nothing else", () => { for (const which of ["up", "down"]) for (const first of ["action", "volume"]) for (const more of [{}, { actionPress: "Siri", actionHold: "Siri", volumeUp: "Lock", volumeDownHold: "Lock", volumeBoth: "Lock" }]) for (const len of [0.1, 1.5]) { const w = world({ [KEY[which]]: "Screenshot", ...more }); for (let i = 1; i <= 3; i++) { assert.equal(withVolume(w, first, which, len), 0); assert.equal(w.iosHold, 0); assert.deepEqual(w.names(), Array(i).fill(SHOT), which + first + len); clean(w); } } });
test("Action + volume set: each alone as before, the other volume button too", () => { const w = world({ actionVolumeUp: "Screenshot" }); w.press("up"); w.wait(1); assert.deepEqual(w.sent, [[STEP, 1 / 16]]); w.act(1); assert.equal(w.iosHold, 1); w.act(); w.wait(1); assert.equal(withVolume(w, "action", "down"), 2); assert.equal(w.sent.length, 1); clean(w); });
test("Action + volume: Camera and a ringing call keep the volume buttons", () => { const w = world({ actionVolumeUp: "Screenshot" }); w.front("com.apple.camera"); assert.equal(withVolume(w, "action", "up"), 2); assert.equal(withVolume(w, "volume", "up"), 2); assert.deepEqual(w.sent, []); clean(w); });
test("all three pairs set: each runs its own", () => { const w = world({ actionVolumeUp: "Screenshot", actionVolumeDown: "Lock", lockAction: "Home Screen" }); withVolume(w, "action", "up"); withVolume(w, "volume", "down"); together("lock")(w); assert.deepEqual(w.names(), [SHOT, LOCK, HOME]); clean(w); });
test("a volume button held without an action keeps moving the volume, and stops", () => { const w = world({ volumeBoth: "Screenshot" }); w.press("up", 1); const steps = w.sent.length; assert(steps > 3 && steps < 10, steps); assert(w.names().every(x => x === STEP)); w.wait(2); assert.equal(w.sent.length, steps); });

// ---- buttons in the app switcher ----
const BEGIN = "SBSwitcherController layoutStateTransitionCoordinator:transitionDidBeginWithTransitionContext:", END = BEGIN.replace("Begin", "End");
function switcher(prefs, { apps = ["a.a", "b.b", "q.q"], middle = 1, size = [320, 693], noGlass, noKill } = {}) {
  const sent = [], made = []; let open = false, hand;
  const thing = (kind, known = {}) => {
    const v = { kind, subs: [], set: {} }; made.push(v);
    const call = (sel, ...a) => {
      assert.equal(a.length, (sel.match(/:/g) || []).length, sel);
      if (sel === "respondsToSelector:") return !(noGlass && a[0] === "glassButtonConfiguration") && !(noKill && a[0].startsWith("killContainer"));
      if (sel in known) return known[sel](...a);
      if (sel === "addSubview:") { v.subs.push(a[0]); a[0].raw.above = v; return null; }
      if (sel === "removeFromSuperview") { if (v.above) v.above.subs = v.above.subs.filter(x => x.raw !== v); v.above = null; return null; }
      if (sel === "superview") return v.above || null; if (sel === "viewWithTag:") return v.subs.find(x => x.raw.set.tag === a[0]) || null;
      if (sel === "tag") return v.set.tag; if (sel === "alloc") return o; if (sel.startsWith("initWith")) { v.set.init = a[0]; if (sel === "initWithFrame:") v.set.frame = a[0]; return o; }
      if (sel === "addTarget:action:forControlEvents:") { assert.equal(a[2], 64); v.press = () => a[0].press(o); return null; }
      const m = /^set(\w)(\w*):$/.exec(sel); if (m) { v.set[m[1].toLowerCase() + m[2]] = a[0]; return null; }
      return null;
    };
    const o = new Proxy({}, { get: (_, k) => k === "raw" ? v : k === "press" ? known.press : k === "call" ? call : typeof k === "string" && k !== "then" ? (...a) => call(k.replace(/_/g, ":"), ...a) : undefined });
    return o;
  };
  const above = thing("screen", { bounds: () => [0, 0, ...size] }), item = id => thing("item", { bundleIdentifier: () => id });
  const cards = apps.map((id, i) => thing("card", { bounds: () => [0, 0, 320, 693], "convertRect:toView:": () => [50 + (i - middle) * 150, 100, 220, 480], appLayout: () => thing("layout", { allItems: () => [item(id)] }) }));
  const content = thing("content", { view: () => above, "killContainer:forReason:": (c, r) => { sent.push(["kill", apps[cards.indexOf(c)], r]); } });
  const control = thing("control", { isMainSwitcherVisible: () => open, contentViewController: () => content });
  const scene = thing("scene", { switcherController: () => control }), known = {
    UIScreen: { mainScreen: () => thing("s", { bounds: () => [0, 0, ...size], scale: () => 3 }) }, UIView: { "animateWithDuration:animations:": (s, f) => { f(); } },
    UIApplication: { sharedApplication: () => thing("sb", { activeDisplayWindowScene: () => scene, "launchApplicationWithIdentifier:suspended:": id => { sent.push(["open", id]); }, "_simulateHomeButtonPressWithCompletion:": () => { sent.push(["home"]); w.leave(1); }, takeScreenshot: () => { sent.push(["shot"]); }, "openURL:options:completionHandler:": u => { sent.push(["url", u]); } }) }, NSURL: { "URLWithString:": u => u }, _LSOpenConfiguration: { new: () => thing("how", {}) }, LSApplicationWorkspace: { defaultWorkspace: () => thing("ws", { "openURL:configuration:completionHandler:": (u, how, done) => { assert.equal(how.raw.set.sensitive, true); assert.equal(done, null); sent.push(["url", u]); } }) }, LSApplicationProxy: { "applicationProxyForIdentifier:": id => thing("proxy", { itemID: () => id === "q.q" ? 0 : 42 }) },
    SBMainSwitcherControllerCoordinator: { sharedInstance: () => thing("c", { recentAppLayouts: () => apps.map(id => thing("l", { allItems: () => [item(id)] })), "_deleteAppLayoutsMatchingBundleIdentifier:": id => { sent.push(["close", id]); } }) },
    SBMediaController: { sharedInstance: () => thing("m", { nowPlayingApplication: () => item("q.q") }) }, FBSystemService: { sharedInstance: () => thing("f", { "terminateApplication:forReason:andReport:withDescription:completion:": id => { sent.push(["end", id]); } }) },
    UIImage: { "systemImageNamed:": n => n === "nope" ? null : thing("symbol", { "imageWithConfiguration:": () => n }), "_applicationIconImageForBundleIdentifier:format:scale:": id => "icon " + id },
    UIButtonConfiguration: { glassButtonConfiguration: () => "glass", grayButtonConfiguration: () => "gray" }, UIButton: { "buttonWithConfiguration:primaryAction:": c => { const b = thing("button", { tag: () => b.raw.set.tag }); b.raw.look = c; return b; } },
  };
  known.UIButtonConfiguration.glassButtonConfiguration = () => thing("glass"); known.UIButtonConfiguration.grayButtonConfiguration = () => thing("gray");
  const w = world(prefs, { cls: n => thing(n, known[n]), views: n => n === "SBFluidSwitcherItemContainer" ? cards : [], callback: f => f,
    newClass: (n, up, m) => ({ alloc: () => ({ init: () => hand = { press: b => m["pressed:"][1](null, null, b) } }) }) });
  const context = mode => ({ toLayoutState: () => ({ unlockedEnvironmentMode: () => mode }) });
  w.enter = () => { w.hooks[BEGIN](control, () => {}, null, context(2)); open = true; w.hooks[END](control, () => {}, null, context(2)); };
  w.leave = mode => { w.hooks[BEGIN](control, () => {}, null, context(mode)); open = mode === 2; w.hooks[END](control, () => {}, null, context(mode)); };
  const perform = mode => w.hooks["SBFluidSwitcherViewController performTransitionWithContext:animated:completion:"](content, () => {}, { layoutState: () => ({ unlockedEnvironmentMode: () => mode }) }, true, null);
  Object.assign(w, { made, decide: perform, did: sent, bars: () => above.raw.subs, buttons: () => above.raw.subs.length ? above.raw.subs[0].raw.subs.map(b => b.raw) : [], tap(i) { w.buttons()[i].press(); w.wait(2); } });
  return w;
}
const places = w => { const [x, , wide] = w.bars()[0].raw.set.frame; return w.buttons().map(b => b.set.frame[0] + x + b.set.frame[2] / 2); };
test("app switcher: nothing set, nothing added", () => { const w = switcher({}); w.enter(); assert.equal(w.bars().length, 0); w.leave(1); });
test("app switcher: one to four buttons, centred, apart and on screen, gone when it closes", () => { const all = {}; for (let n = 1; n <= 4; n++) for (const switcherSize of [44, 56, 72]) { all["switcher" + n] = "Screenshot"; const w = switcher({ ...all, switcherSize }); w.enter(); const at = places(w); assert.equal(at.length, n); assert(Math.abs(at.reduce((a, b) => a + b) / n - 160) < 0.01); assert(at[0] - switcherSize / 2 >= 8, n + " " + switcherSize + " " + at); at.slice(1).forEach((x, i) => assert(x - at[i] >= switcherSize + 3.9, at)); const [, y, , h] = w.bars()[0].raw.set.frame; assert(y > 577 && y + h < 693, y); assert.equal(w.bars()[0].raw.set.alpha, 1); w.leave(1); assert.equal(w.bars().length, 0); } });
test("app switcher: opened again, moved and resized in the settings: one bar only", () => { const w = switcher({ switcher2: "Screenshot", switcher4: "Lock" }); w.enter(); w.leave(2); assert.equal(w.bars().length, 1); assert.equal(w.buttons().length, 2); w.prefs({ switcherHeight: 20 }); const y = w.bars()[0].raw.set.frame[1]; w.leave(1); w.enter(); assert.equal(w.bars().length, 1); assert(Math.abs(y - w.bars()[0].raw.set.frame[1] - 20) < 0.01); w.tap(0); assert.deepEqual(w.did, [["shot"]]); });
test("app switcher: not while the phone is on its side", () => { const w = switcher({ switcher1: "Lock" }, { size: [693, 320] }); w.enter(); assert.equal(w.bars().length, 0); });
test("app switcher: symbol, own symbol, emoji, app icon; gray without glass", () => { const w = switcher({ switcher1: "Lock", switcher2: "Lock", switcher2Icon: "star.fill", switcher3: "Siri", switcher3Icon: "🎧", switcher4: "Open App 1", app: "x.y" }); w.enter(); const f = w.buttons().map(b => b.subs[0].raw.set); assert.deepEqual([f[0].init, f[1].init, f[2].text, f[3].init], ["lock.fill", "star.fill", "🎧", "icon x.y"]); assert(f.every(x => x.userInteractionEnabled === false)); assert.equal(w.buttons()[0].look.raw.kind, "glass"); const g = switcher({ switcher1: "Lock" }, { noGlass: true }); g.enter(); assert.equal(g.buttons()[0].look.raw.kind, "gray"); });
test("app switcher: Quit App swipes the card in the middle away", () => { for (const middle of [0, 1, 2]) { const w = switcher({ switcher1: "Quit App" }, { middle }); w.enter(); w.tap(0); assert.deepEqual(w.did, [["kill", ["a.a", "b.b", "q.q"][middle], 1]]); } const w = switcher({ switcher1: "Quit App" }, { noKill: true }); w.enter(); w.tap(0); assert.deepEqual(w.did, [["close", "b.b"]]); });
test("app switcher: closing others keeps the card in the middle and the music", () => { const w = switcher({ switcher1: "Close Other Apps" }); w.front("a.a"); w.enter(); w.tap(0); assert.deepEqual(w.did, [["close", "a.a"]]); });
test("app switcher: closing all goes home first", () => { let w = switcher({ switcher1: "Close All Apps", switcher2: "Close All but Music" }); w.enter(); w.tap(0); assert.deepEqual(w.did, [["home"], ["close", "a.a"], ["close", "b.b"], ["close", "q.q"]]); assert.equal(w.bars().length, 0); w.did.length = 0; w.enter(); w.tap(1); assert.deepEqual(w.did, [["home"], ["close", "a.a"], ["close", "b.b"]]); });
test("app switcher: Relaunch App ends the card in the middle, then opens it", () => { const w = switcher({ switcher1: "Relaunch App" }); w.front("a.a"); w.enter(); w.tap(0); assert.deepEqual(w.did, [["end", "b.b"], ["open", "b.b"]]); });
test("app switcher: the buttons come and go with iOS's decision, and already mean the card in the middle; built once", () => {
  const w = switcher({ switcher1: "App Settings" }); w.front("a.a"); w.decide(2); assert.equal(w.bars().length, 1); w.tap(0); assert.deepEqual(w.did, [["url", "app-prefs:b.b"]]); w.enter(); assert.equal(w.bars().length, 1);
  w.decide(3); assert.equal(w.bars().length, 0); w.leave(3); assert.equal(w.bars().length, 0); const built = () => w.made.filter(v => v.kind === "button").length, n = built(); w.decide(2); w.enter(); assert.equal(w.bars().length, 1); assert.equal(built(), n); assert.equal(w.bars()[0].raw.set.alpha, 1); });
test("app switcher: settings, notifications and App Store are those of the card in the middle, not of the app in front", () => {
  const all = { switcher1: "App Settings", switcher2: "App Notifications", switcher3: "App Store Page" }, apps = ["a.a", "b.b", "q.q", "com.apple.Preferences"]; let w = switcher(all, { apps }); w.front("a.a"); w.enter(); for (const i of [0, 1, 2]) w.tap(i);
  assert.deepEqual(w.did, [["url", "app-prefs:b.b"], ["url", "app-prefs:b.b&target=com.apple.settings.notifications"], ["url", "itms-apps://apps.apple.com/app/id42"]]);
  w = switcher(all, { apps, middle: 2 }); w.enter(); w.tap(2); assert.deepEqual(w.did, []); w = switcher(all, { apps, middle: 3 }); w.enter(); w.tap(0); assert.deepEqual(w.did, [["open", "com.apple.Preferences"]]);
  w = switcher({ volumeUp: "App Settings" }); w.press("up"); w.wait(1); assert.deepEqual(w.did, []); w.front("a.a"); w.press("up"); w.wait(1); assert.deepEqual(w.did, [["url", "app-prefs:a.a"]]); });
test("every action has a symbol", () => { const names = code.slice(code.indexOf("const SYMBOLS"), code.indexOf("const bar =")); for (const a of MENU) if (a !== "None" && !a.startsWith("—") && !a.startsWith("Open App")) assert(names.includes('"' + a + '": "'), a); });

console.log(n + " passed");
