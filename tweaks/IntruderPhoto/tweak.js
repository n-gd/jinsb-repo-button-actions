// Intruder Photo for jinsb, iOS 27: takes a photo of whoever unlocks the phone or tries to, with the passcode, a pattern
// (Pattern Lock) or Face ID. The photo goes to Photos, and to the PC through DittoLink if that is turned on.
// iOS shows its green dot while the camera is on.
//
// What happened is read from iOS's own result of each attempt. It comes with the kind of attempt; the passcode is never looked at.
// The camera starts only after an attempt: Face ID needs it before.
const VERSION = "2.2", ID = "com.ngd.intruderphoto";
const CONTROL = "SBFUserAuthenticationController", FACES = "SBUIBiometricResource", PATTERN = "com.ngd.patternlock.wrong", OUTBOX = "com.ngd.dittolink.outbox";
const VOICE = "VCVoiceShortcutClient", RUNNER = "WFAccessibilityWorkflowRunnerClient";      // to run a shortcut the way Back Tap does
const CODE = 1, FACE = 2, REFUSED = 1, ACCEPTED = 2, NO_MATCH = [10, 11];      // iOS's numbers: kinds of attempts, results, Face ID that did not match (11: and is blocked now)
const VIDEO = "vide", BACK = 1, FRONT = 2, LIGHT = 0.5, NEXT = 0.6, START = 5, PATIENT = 20, SHOT = 6, FIND = 6, NEAR = 200, AGAIN = 3, BREAK = 0.7;      // seconds, metres around home, and new tries when iOS takes the camera away
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const set = (key, usual) => { const v = pref(key); return v === null || v === undefined ? usual : v; }, number = text => parseInt(text, 10) || 0;
const french = String((ask(cls("NSLocale"), "preferredLanguages") || [])[0] || "").startsWith("fr");
const WHAT = french ? { wrong: "code faux", right: "bon code", noface: "Face ID refusé", face: "Face ID accepté" } : { wrong: "wrong code", right: "right code", noface: "Face ID refused", face: "Face ID accepted" };
const ON = { wrong: ["wrong", true], right: ["right", true], noface: ["noface", false], face: ["face", false] };
let on = true, job = null, hand = null, queue = null, album = null, proven = false, guide = null, voice = null, banner = null, wrongs = 0, caught = 0, latest = 0, warned = false;
// job: { kind, tries, plan, left, shots, session, output }. hand: what the camera tells. iOS holds neither, so they are held here

const attempt = (what, fn) => { try { return fn(); } catch (e) { end(what + ": " + String(e && e.message || e)); return null; } };
const gently = (what, fn) => { try { return fn(); } catch (e) { log(what + ":", String(e && e.message || e)); return null; } };      // what may fail without costing the photo
function load(name, framework) { if (!cls(name)) cls("NSBundle").bundleWithPath_("/System/Library/Frameworks/" + framework + ".framework").load(); return cls(name); }

// ---------------- when ----------------
function happened(kind) {
  if (!on) return; const good = kind === "right" || kind === "face"; if (kind === "wrong") { wrongs++; gently("the voice", speak); }
  const tries = wrongs; if (good) { if (set("tell", true) && (wrongs || caught)) { const text = summary(); after(1.2, () => gently("the message", () => show(text))); } wrongs = caught = 0; }
  if (!set(...ON[kind]) || job || kind === "wrong" && tries < number(set("after", "1")) || !inHours(new Date())) return;
  const pause = { "1 minute": 1, "5 minutes": 5, "1 hour": 60 }[set("pause", "None")]; if (pause && Date.now() - latest < pause * 60000) return;
  const wanted = place(); if (wanted === false) return log("no photo here:", WHAT[kind]);
  const named = String(set("shortcut", "")).trim();      // a shortcut set: it takes the photo, on a path iOS allows on the lock screen
  if (named) { latest = Date.now(); if (kind === "wrong" || kind === "noface") caught++; return fireShortcut(named); }
  take(kind, tries, wanted);
}
function inHours(now) {                         // 22-7 goes over midnight
  const text = String(set("hours", "")).trim(), m = /^(\d{1,2})\D+(\d{1,2})\D*$/.exec(text); if (!m) { if (text && !warned) { warned = true; log("hours: write them like 22-7"); } return true; }
  const [from, to, h] = [m[1] % 24, m[2] % 24, now.getHours()]; return from === to || (from < to ? h >= from && h < to : h >= from || h < to);
}

// ---------------- where ----------------
const bare = name => String(name).normalize("NFC").replace(/[\u2010-\u2015]/g, "-").replace(/\s+/g, "").toLowerCase();
const wifi = () => String(gently("Wi-Fi", () => ask(ask(cls("UIApplication").sharedApplication(), "wifiManager") || ask(cls("SBWiFiManager"), "sharedInstance"), "currentNetworkName")) || "").trim();
const kept = () => cls("NSUserDefaults").call("alloc").call("initWithSuiteName:", ID);
const pair = text => { const m = /^\s*(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(String(text || "")); return m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180 ? [Number(m[1]), Number(m[2])] : null; };
const isHere = () => /^(here|ici)$/i.test(String(set("spot", "")).trim());
const spot = () => isHere() ? pair(gently("home", () => kept().stringForKey_("home"))) : pair(set("spot", ""));
// true: yes, false: no, "later": the photo is taken, and the position decides whether it stays
function place() {
  const where = set("where", "Everywhere"); if (where === "Everywhere") return true; const names = String(set("home", "")).split(",").map(bare).filter(Boolean), home = where === "At home";
  if (names.includes(bare(wifi()))) return home; if (spot()) return "later"; if (names.length) return !home;
  if (!warned) { warned = true; log("fill in your Wi-Fi or your home's position, until then a photo is taken everywhere"); } return true;
}
const metres = ([a, b], [c, d]) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return 6371000 * Math.hypot(x, y); };
function locate(then) {                         // then([latitude, longitude]), or then(null)
  const g = gently("position", () => { const M = load("CLLocationManager", "CoreLocation"); guide = guide || M.alloc().init(); guide.startUpdatingLocation(); return guide; }); if (!g) return then(null);
  const wait = left => {
    const at = gently("position", () => { const l = g.location(); return l && Number(l.horizontalAccuracy()) >= 0 && Number(l.timestamp().timeIntervalSinceNow()) > -120 ? l.coordinate().map(Number) : null; });
    if (!at && left > 0) return after(0.3, () => wait(left - 0.3)); gently("position", () => g.stopUpdatingLocation()); if (!at) log("iOS gives no position, permission", Number(ask(g, "authorizationStatus"))); then(at);
  };
  wait(FIND);
}
function remember() {                           // "here" in the settings: the place is kept on the phone, once
  const d = gently("home", kept); if (!d) return; if (!isHere()) return d.removeObjectForKey_("home"); if (d.stringForKey_("home")) return;
  locate(at => { if (at && isHere()) { d.call("setObject:forKey:", at.join(","), "home"); d.synchronize(); } log(at ? "this place is home now" : "home could not be set, write its position instead, such as 48.8584, 2.2945"); });
}

// ---------------- the camera ----------------
function aside(session, what) {                 // starting and stopping take a while: not on the main thread
  if (!queue) { queue = cls("NSOperationQueue").alloc().init(); queue.setMaxConcurrentOperationCount_(1); }
  queue.addOperation_(cls("NSInvocationOperation").alloc().call("initWithTarget:selector:object:", session, what, null));
}
function rest(j) { const s = j.session; j.session = j.output = null; if (s) try { if (on) aside(s, "stopRunning"); else s.stopRunning(); } catch (e) { log("the camera did not stop:", String(e)); } }
function end(...words) { const j = job; job = null; if (words.length) log(...words); if (j) { rest(j); if (on && j.shots.length) finish(j); } }      // what was taken before it went wrong is kept
function until(j, done, seconds, then, late, longer, cap) {
  if (job !== j) return; if (attempt("camera", done)) return then(); if (job !== j) return; const max = longer && longer() ? cap : seconds; if (max <= 0) return late(); after(0.1, () => until(j, done, seconds - 0.1, then, late, longer, cap - 0.1));
}
function take(kind, tries, wanted) {
  const which = set("camera", "Front"), j = job = { kind, tries, wanted, plan: (which === "Both" ? [FRONT, BACK] : [which === "Back" ? BACK : FRONT]).map(side => ({ side, left: number(set("count", "1")) || 1 })), again: AGAIN, shots: [] }; latest = Date.now();
  if (wanted === "later" || set("position", false)) { j.finding = true; locate(at => { j.at = at; j.finding = false; }); } look(j);
}
// Face ID and the lock screen can take the camera away just then ("Cannot Record"): it is started anew, for what is still missing
function retry(j, ...words) {
  if (job !== j) return; if (j.again-- <= 0) return end(...words); log(...words, "- trying again"); rest(j); j.plan.unshift(j.now); after(BREAK, () => { if (job === j) look(j); });
}
const works = s => !!s && s.isRunning() && !s.isInterrupted();
function look(j) {                              // the next camera
  attempt("camera", () => {
    const now = j.now = j.plan.shift(), Device = load("AVCaptureDevice", "AVFoundation"), allowed = Number(Device.authorizationStatusForMediaType_(VIDEO)), device = Device.call("defaultDeviceWithDeviceType:mediaType:position:", "AVCaptureDeviceTypeBuiltInWideAngleCamera", VIDEO, now.side);
    if (!device) return end("no camera here, permission", allowed);
    const input = cls("AVCaptureDeviceInput").call("deviceInputWithDevice:error:", device, 0), session = cls("AVCaptureSession").alloc().init(), output = cls("AVCapturePhotoOutput").alloc().init();
    if (!input || !session.canAddInput_(input)) return end("iOS does not give the camera to SpringBoard, permission", allowed);
    session.addInput_(input); if (!session.canAddOutput_(output)) return end("no photo possible"); session.addOutput_(output);
    if (ask(session, "isMultitaskingCameraAccessSupported")) gently("multitasking", () => session.setMultitaskingCameraAccessEnabled_(true));
    Object.assign(j, { session, output }); aside(session, "startRunning");
    const patient = set("patient", true);
    until(j, () => works(session), START, () => after(LIGHT, () => { if (j.session === session) shoot(j); }), () => retry(j, "the camera did not start, permission", allowed, session.isInterrupted() ? "(interrupted, " + (ask(session, "isMultitaskingCameraAccessSupported") ? "multitasking ok)" : "no multitasking)") : ""), () => patient && works(session) === false && session.isInterrupted(), PATIENT);
  });
}
function shoot(j) {
  if (job !== j || !j.output) return; attempt("photo", () => {
    if (!works(j.session)) return retry(j, "the camera stopped before the photo");
    const line = j.output.connectionWithMediaType_(VIDEO); if (!line || !line.isActive()) return retry(j, "the camera gives no picture"); const n = j.shots.length, output = j.output;
    if (has(line, "isVideoRotationAngleSupported:") && line.isVideoRotationAngleSupported_(90)) line.setVideoRotationAngle_(90);      // upright
    const settings = cls("AVCapturePhotoSettings").photoSettings();
    if (ask(output, "isShutterSoundSuppressionSupported")) settings.setShutterSoundSuppressionEnabled_(true);      // not in every country
    hand = hand || newClass("GDIntruderPhotoHand", "NSObject", { "captureOutput:didFinishProcessingPhoto:error:": ["v@:@@@", (self, orig, output, photo, error) => { attempt("photo", () => taken(output, photo, error)); }] }).alloc().init();
    output.call("capturePhotoWithSettings:delegate:", settings, hand); after(SHOT, () => { if (job === j && j.output === output && j.shots.length === n) retry(j, "no photo came"); });
  });
}
function taken(output, photo, error) {
  const j = job; if (!j || !j.output || !output.isEqual_(j.output)) return; const data = error ? null : photo.fileDataRepresentation(); if (!data) return retry(j, "no photo:", error ? String(error.localizedDescription()) + " " + Number(ask(error, "code")) : "empty", works(j.session) ? "" : "(the camera had stopped)");
  j.shots.push(data); if (--j.now.left > 0) return after(NEXT, () => shoot(j)); rest(j); if (j.plan.length) return after(0.3, () => { if (job === j) look(j); }); end();
}

// ---------------- what becomes of the photos ----------------
function finish(j) {
  if (!on) return; if (j.finding) return after(0.2, () => finish(j));
  if (j.wanted === "later" && j.at) { const near = metres(j.at, spot() || j.at) <= NEAR; if (near !== (set("where") === "At home")) return log("photo dropped, not the place for it:", WHAT[j.kind]); }      // without a position it is kept
  if (j.kind === "wrong" || j.kind === "noface") caught += j.shots.length;
  gently("Photos", () => save(j)); if (set("pc", false)) gently("DittoLink", () => hand_over(j.shots));
}
function facts(j) {
  const about = {}; if (set("caption", true)) { const text = ["Intruder Photo", WHAT[j.kind] + (j.kind === "wrong" && j.tries > 1 ? " ×" + j.tries : ""), wifi() && "Wi-Fi " + wifi()].filter(Boolean).join(" · "); about["{IPTC}"] = { "Caption/Abstract": text }; about["{TIFF}"] = { ImageDescription: text }; }
  if (j.at && set("position", false)) about["{GPS}"] = { Latitude: Math.abs(j.at[0]), LatitudeRef: j.at[0] < 0 ? "S" : "N", Longitude: Math.abs(j.at[1]), LongitudeRef: j.at[1] < 0 ? "W" : "E" };
  return Object.keys(about).length ? about : null;
}
function save(j) {
  const Library = load("ALAssetsLibrary", "AssetsLibrary"); if (!Library) return log("no way to Photos on this iOS"); const before = proven ? null : count(), about = facts(j);
  album = album || Library.alloc().init(); for (const data of j.shots) album.call("writeImageDataToSavedPhotosAlbum:metadata:completionBlock:", data, about, null);
  log(WHAT[j.kind] + ":", j.shots.length, "on the way to Photos");
  if (before !== null) after(4, () => { const now = count(); if (now === null) return; proven = now > before; log(proven ? "it is in Photos" : "it is not in Photos, permission " + Number(Library.authorizationStatus())); });
}
// The first time only: whether one more picture is there
function count() { try { const Asset = load("PHAsset", "Photos"); return Number(Asset.call("fetchAssetsWithMediaType:options:", 1, null).count()); } catch (e) { return null; } }
function hand_over(shots) {                     // DittoLink takes what lies in this folder, and empties it
  const files = cls("NSFileManager").defaultManager(), folder = String(files.temporaryDirectory().path()).replace(/\/$/, "") + "/" + OUTBOX; files.call("createDirectoryAtPath:withIntermediateDirectories:attributes:error:", folder, true, null, 0);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-"); shots.forEach((data, i) => data.call("writeToFile:atomically:", folder + "/intruder_" + stamp + "_" + (i + 1) + ".jpg", true)); post(OUTBOX);
}

// ---------------- a shortcut takes the photo ----------------
// iOS blocks a camera opened inside SpringBoard while the phone is locked, but it runs a shortcut the way Back Tap does.
// The shortcut owns the photo: give it Take Photo (camera preview off) and Save to Album, plus a send-to-PC step if wanted.
const plain = name => String(name).normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
let runner = null, workflows = null;
function readShortcuts() {
  const list = gently("shortcuts", () => ask(ask(cls(VOICE), "standardClient"), "accessibilityWorkflowsWithError:", 0)); if (!Array.isArray(list)) return null;
  const names = list.map(s => String(ask(s, "name"))); workflows = new Map(); list.forEach((s, i) => { if (!workflows.has(plain(names[i]))) workflows.set(plain(names[i]), ask(s, "identifier")); }); return names;
}
function fireShortcut(name) {
  if (!cls(RUNNER)) return log("iOS has no way to run a shortcut here"); const wanted = plain(name);
  if (!workflows || !workflows.has(wanted)) { const names = readShortcuts(); if (!names) return log("iOS did not give the list of shortcuts"); if (!workflows.has(wanted)) return log("no shortcut named", String(name).trim() + ". There are:", names.join(", ") || "none"); } else after(3, readShortcuts);
  runner = cls(RUNNER).call("alloc").call("initWithWorkflowIdentifier:", workflows.get(wanted)); gently("shortcut", () => runner.call("start")); log("the shortcut takes the photo:", String(name).trim());
}

// ---------------- what is said ----------------
function speak() {
  const text = String(set("say", "")).trim(); if (!text || wrongs < number(set("after", "1"))) return;
  load("AVSpeechSynthesizer", "AVFoundation"); voice = voice || cls("AVSpeechSynthesizer").alloc().init(); if (!voice.isSpeaking()) voice.speakUtterance_(cls("AVSpeechUtterance").speechUtteranceWithString_(text));
}
const many = (n, one, more) => n + " " + (n > 1 ? more : one);
function summary() {
  const parts = []; if (wrongs) parts.push(french ? many(wrongs, "code faux", "codes faux") : many(wrongs, "wrong code", "wrong codes")); if (caught) parts.push(many(caught, "photo", "photos")); return parts.join(" · ");
}
function show(text) {                           // for a few seconds under the clock, touches go through
  hide(); let scene = null; for (const s of cls("UIApplication").sharedApplication().connectedScenes().allObjects()) if (s.isKindOfClass_(cls("UIWindowScene")) && (!scene || String(s.session().role()) === "UIWindowSceneSessionRoleApplication")) scene = s; if (!scene) return;
  const window = cls("UIWindow").alloc().initWithWindowScene_(scene), page = cls("UIViewController").alloc().init(), label = cls("UILabel").alloc().init(), width = Number(cls("UIScreen").mainScreen().bounds()[2]), clear = cls("UIColor").clearColor();
  label.setText_(text); label.setFont_(cls("UIFont").call("systemFontOfSize:weight:", 15, 0.3)); label.setTextAlignment_(1); label.setTextColor_(cls("UIColor").whiteColor()); label.setBackgroundColor_(cls("UIColor").call("colorWithRed:green:blue:alpha:", 0.75, 0.15, 0.2, 1));
  const w = Math.min(width - 24, Math.ceil(Number(label.intrinsicContentSize()[0])) + 36); label.setFrame_([0, 0, w, 36]); label.layer().setCornerRadius_(18); label.setClipsToBounds_(true);
  window.setRootViewController_(page); page.view().setBackgroundColor_(clear); page.view().addSubview_(label); window.setBackgroundColor_(clear); window.setUserInteractionEnabled_(false); window.setWindowLevel_(1000000000); window.setFrame_([(width - w) / 2, 64, w, 36]); window.setHidden_(false);
  banner = window; after(5, () => { if (banner === window) hide(); });
}
function hide() { if (banner) { banner.setHidden_(true); banner = null; } }

if (typeof newClass !== "function") log("not possible here: script tweaks have to stay without jinsb (on by default in jinsb 2.6, see the gear on its Log tab)");
else if (!cls(CONTROL)) log("this iOS checks the passcode in another way");
else {
  hook(CONTROL, "_notifyClientsOfAuthenticationResult:forRequest:error:withResponder:", (self, orig, result, request) => {
    orig(); const kind = gently("the attempt", () => { const type = Number(request.call("type")), r = Number(result); return r === ACCEPTED ? type === CODE ? "right" : type === FACE ? "face" : null : r === REFUSED && type === CODE ? "wrong" : null; }); if (kind) after(0, () => happened(kind));
  });
  let refused = 0; if (cls(FACES)) hook(FACES, "_notifyObserversOfEvent:", (self, orig, event) => { orig(); if (NO_MATCH.includes(Number(event)) && Date.now() - refused > 2000) { refused = Date.now(); after(0, () => happened("noface")); } });
  onPost(PATTERN, () => happened("wrong"));     // a pattern with the wrong number of points is no attempt for iOS, but somebody drew it
  onPrefs(() => { warned = false; remember(); });
  onSwitch(v => { on = v; if (!v) { end(); hide(); if (guide) gently("position", () => guide.stopUpdatingLocation()); } });
  after(0, remember); const how = String(set("shortcut", "")).trim(); log("ready, version " + VERSION + ": a photo at", Object.keys(ON).filter(k => set(...ON[k])).map(k => WHAT[k]).join(", ") || "nothing", how ? "— by the shortcut \"" + how + "\"" : "— by the camera here");
}
