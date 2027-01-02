const assert = require("assert"), { obj, load } = require("./fake.js");
// A front camera: p.started, p.stopped, p.saved. granted: whether SpringBoard gets it; answer: what the camera gives
function phone({ prefs = {}, granted = true, answer = "photo", runs = true } = {}) {
  const p = { started: 0, stopped: 0, saved: [], jobs: [] }, output = () => { const o = obj("output", { "isEqual:": x => x === o, isShutterSoundSuppressionSupported: () => true, "connectionWithMediaType:": () => obj("line", { isActive: () => true, "isVideoRotationAngleSupported:": n => n === 90, "setVideoRotationAngle:": n => { p.angle = n; } }),
    "capturePhotoWithSettings:delegate:": (s, hand) => { assert.equal(s.state.shutterSoundSuppressionEnabled, true); p.shots = (p.shots || 0) + 1; if (answer === "never") return; const bad = answer === "error" ? obj("error", { localizedDescription: () => "dark" }) : null; hand.call("captureOutput:didFinishProcessingPhoto:error:", o, obj("photo", { fileDataRepresentation: () => "jpeg" }), bad); } }); return o; };
  const session = () => { let on = false; return obj("session", { "canAddInput:": () => true, "addInput:": () => {}, "canAddOutput:": () => true, "addOutput:": () => {}, startRunning: () => { p.started++; on = runs; }, stopRunning: () => { p.stopped++; on = false; }, isRunning: () => on, isInterrupted: () => false }); };
  const made = f => ({ alloc: () => obj("new", { init: f }) });
  p.w = load("com.ngd.intruderphoto", { prefs, classes: { SBUIPasscodeLockViewBase: {}, SBUIPasscodeLockViewWithKeypad: {}, SBUIPasscodeLockViewWithKeyboard: {},
    AVCaptureDevice: { "authorizationStatusForMediaType:": () => granted ? 3 : 2, "defaultDeviceWithDeviceType:mediaType:position:": (t, m, n) => { assert.equal(n, 2); return obj("camera"); } }, AVCaptureDeviceInput: { "deviceInputWithDevice:error:": () => granted ? obj("input") : null },
    AVCaptureSession: made(session), AVCapturePhotoOutput: made(output), AVCapturePhotoSettings: { photoSettings: () => obj("settings") }, NSOperationQueue: made(() => obj("queue", { "addOperation:": o => o.run() })),
    NSInvocationOperation: { alloc: () => obj("new", { "initWithTarget:selector:object:": (t, s) => obj("operation", { run: () => t.call(s) }) }) }, PHAsset: { "fetchAssetsWithMediaType:options:": () => obj("all", { count: () => p.saved.length }) },
    ALAssetsLibrary: { authorizationStatus: () => 3, ...made(() => obj("album", { "writeImageDataToSavedPhotosAlbum:metadata:completionBlock:": d => p.saved.push(d) })) } } });
  p.code = (right, kind = "Keypad") => { p.w.hooks["SBUIPasscodeLockViewWith" + kind + " _notifyDelegatePasscodeEntered"](null, () => {}); if (!right) p.w.hooks["SBUIPasscodeLockViewBase resetForFailedPasscode"](null, () => {}); };
  p.logged = s => p.w.logs.some(l => l.includes(s)); return p;
}
{ const p = phone(); p.code(true); p.w.run(); assert.deepEqual(p.saved, ["jpeg"]); assert.equal(p.angle, 90); assert.equal(p.started, 1); assert.equal(p.stopped, 1); assert(p.logged("it is in Photos")); p.code(false, "Keyboard"); p.w.run(); assert.equal(p.saved.length, 2); assert.equal(p.stopped, 2); }      // one photo for a wrong code, not two
{ const p = phone({ prefs: { when: "Wrong codes" } }); p.code(true); p.w.run(); assert.equal(p.started, 0); p.code(false); p.w.run(); assert.equal(p.saved.length, 1); p.w.posts["com.ngd.patternlock.wrong"](); p.w.run(); assert.equal(p.saved.length, 2); }
{ const p = phone({ granted: false }); p.code(true); p.w.run(); assert.equal(p.started, 0); assert(p.logged("does not give the camera")); p.code(true); p.w.run(); }
{ for (const o of [{ answer: "never" }, { answer: "error" }, { runs: false }]) { const p = phone(o); p.code(true); p.w.run(); assert.equal(p.saved.length, 0); assert.equal(p.stopped, 1); assert(p.logged(o.runs === false ? "did not start" : "no photo")); p.code(true); p.w.run(); assert.equal(p.started, 2); } }
{ const p = phone({ runs: false }); p.code(true); p.w.timers.shift()(); assert.equal(p.started, 1); p.w.turn(false); assert.equal(p.stopped, 1); p.code(true); p.w.run(); assert.equal(p.started, 1); }      // switched off: the camera goes off at once
console.log("IntruderPhoto passed");
