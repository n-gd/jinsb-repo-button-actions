// Intruder Photo for jinsb, iOS 27: the front camera takes a photo of whoever enters the passcode, on iOS's keypad or as a
// pattern (Pattern Lock). The photo goes to Photos and nowhere else. iOS shows its green dot while the camera is on.
//
// The camera starts only after an attempt: Face ID needs it before.
const VERSION = "1.0";
const BASE = "SBUIPasscodeLockViewBase", CODES = ["SBUIPasscodeLockViewWithKeypad", "SBUIPasscodeLockViewWithKeyboard"], PATTERN = "com.ngd.patternlock.wrong";
const VIDEO = "vide", FRONT = 2, LIGHT = 0.5, START = 5, SHOT = 6;      // seconds: for the camera to get used to the light, to start, to take a photo
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const attempt = (what, fn) => { try { return fn(); } catch (e) { end(what + ": " + String(e && e.message || e)); return null; } };
let on = true, job = null, hand = null, queue = null, album = null, proven = false;
// job: { session, output, turn }. hand: what the camera tells. Both have to be held here: iOS does not hold them

function load(name, framework) { if (!cls(name)) cls("NSBundle").bundleWithPath_("/System/Library/Frameworks/" + framework + ".framework").load(); return cls(name); }
function aside(session, what) {                 // starting and stopping take a while: not on the main thread
  if (!queue) { queue = cls("NSOperationQueue").alloc().init(); queue.setMaxConcurrentOperationCount_(1); }
  queue.addOperation_(cls("NSInvocationOperation").alloc().call("initWithTarget:selector:object:", session, what, null));
}
function end(...words) {
  const j = job; job = null; if (words.length) log(...words); if (!j || !j.session) return;
  try { if (on) aside(j.session, "stopRunning"); else j.session.stopRunning(); } catch (e) { log("the camera did not stop:", String(e)); }
}
function until(j, done, seconds, then, late) {
  if (job !== j) return; if (attempt("camera", done)) return then(); if (job !== j) return; if (seconds <= 0) return late(); after(0.1, () => until(j, done, seconds - 0.1, then, late));
}
function take() {
  if (!on || job) return; const j = job = {};
  attempt("camera", () => {
    const Device = load("AVCaptureDevice", "AVFoundation"), allowed = Number(Device.authorizationStatusForMediaType_(VIDEO)), device = Device.call("defaultDeviceWithDeviceType:mediaType:position:", "AVCaptureDeviceTypeBuiltInWideAngleCamera", VIDEO, FRONT);
    if (!device) return end("no front camera here, permission", allowed);
    const input = cls("AVCaptureDeviceInput").call("deviceInputWithDevice:error:", device, 0), session = cls("AVCaptureSession").alloc().init(), output = cls("AVCapturePhotoOutput").alloc().init();
    if (!input || !session.canAddInput_(input)) return end("iOS does not give the camera to SpringBoard, permission", allowed);
    session.addInput_(input); if (!session.canAddOutput_(output)) return end("no photo possible"); session.addOutput_(output);
    Object.assign(j, { session, output }); aside(session, "startRunning");
    until(j, () => session.isRunning(), START, () => after(LIGHT, () => { if (job === j) attempt("photo", () => shoot(j)); }), () => end("the camera did not start, permission", allowed, session.isInterrupted() ? "(interrupted)" : ""));
  });
}
function shoot(j) {
  const line = j.output.connectionWithMediaType_(VIDEO); if (!line || !line.isActive()) return end("the camera gives no picture");
  if (has(line, "isVideoRotationAngleSupported:") && line.isVideoRotationAngleSupported_(90)) line.setVideoRotationAngle_(90);      // upright
  const settings = cls("AVCapturePhotoSettings").photoSettings();
  if (ask(j.output, "isShutterSoundSuppressionSupported")) settings.setShutterSoundSuppressionEnabled_(true);      // not in every country
  hand = hand || newClass("GDIntruderPhotoHand", "NSObject", { "captureOutput:didFinishProcessingPhoto:error:": ["v@:@@@", (self, orig, output, photo, error) => { attempt("photo", () => taken(output, photo, error)); }] }).alloc().init();
  j.output.call("capturePhotoWithSettings:delegate:", settings, hand); after(SHOT, () => { if (job === j) end("no photo came"); });
}
function taken(output, photo, error) {
  if (!job || !job.output || !output.isEqual_(job.output)) return; const data = error ? null : photo.fileDataRepresentation(); if (!data) return end("no photo:", error ? String(error.localizedDescription()) : "empty");
  const Library = load("ALAssetsLibrary", "AssetsLibrary"); if (!Library) return end("no way to Photos on this iOS"); const before = proven ? null : count();
  album = album || Library.alloc().init(); album.call("writeImageDataToSavedPhotosAlbum:metadata:completionBlock:", data, null, null); end("photo taken, on its way to Photos");
  if (before !== null) after(4, () => { const now = count(); if (now === null) return; proven = now > before; log(proven ? "it is in Photos" : "it is not in Photos, permission " + Number(Library.authorizationStatus())); });
}
// The first time only: whether one more picture is there
function count() { try { const Asset = load("PHAsset", "Photos"); return Number(Asset.call("fetchAssetsWithMediaType:options:", 1, null).count()); } catch (e) { return null; } }

if (typeof newClass !== "function") log("not possible here: script tweaks have to stay without jinsb (on by default in jinsb 2.6, see the gear on its Log tab)");
else if (!cls(BASE)) log("this iOS has another passcode screen");
else {
  const every = () => String(pref("when")) !== "Wrong codes";
  for (const name of CODES) if (cls(name)) hook(name, "_notifyDelegatePasscodeEntered", (self, orig) => { orig(); if (every()) after(0, take); });
  hook(BASE, "resetForFailedPasscode", (self, orig) => { orig(); after(0, take); });
  onPost(PATTERN, () => take());                // a pattern with the wrong number of points is no attempt for iOS, but somebody drew it
  onSwitch(v => { on = v; if (!v) end(); });
  log("ready, version " + VERSION + ":", every() ? "a photo at each code" : "a photo at each wrong code");
}
