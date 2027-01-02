// DittoLink for jinsb, iOS 27. Sends what is copied on the iPhone to the Ditto server on a PC (server/ditto).
//
// The script lives in SpringBoard, so nothing slow may run on its main thread. An operation queue reads the pasteboard
// and NSURLSession sends. A script cannot pass a block, so it looks from time to time whether they are done.

const MAX_TEXT = 1000000, MAX_DATA = 50000000;          // a copied file passes through SpringBoard's memory
const SEND_NOW = "com.ngd.dittolink.send";              // posted by the action "Send to PC" of Boutons
const SHOW_LIST = "com.ngd.dittolink.history";          // and by "PC Clipboard"
const IMAGES = ["public.png", "public.jpeg", "public.heic", "public.heif", "org.webmproject.webp", "public.tiff"];
const TEXTS = ["public.utf8-plain-text", "public.utf16-plain-text", "public.utf16-external-plain-text", "public.plain-text", "public.text"];

const board = () => cls("UIPasteboard").generalPasteboard();
const queue = cls("NSOperationQueue").alloc().init();
queue.setMaxConcurrentOperationCount_(1);

let seen = Number(board().changeCount());       // what was copied before the start is not sent

// Calls then() once done() is true, gives up after `seconds`.
function waitFor(done, seconds, what, then, tooLate) {
  if (done()) return then();
  if (seconds <= 0) { log(what + ": no answer"); if (tooLate) tooLate(); return; }
  after(0.1, () => waitFor(done, seconds - 0.1, what, then, tooLate));
}

// iOS asks "Allow Paste" for each read. The question comes from the process "pasted" as an alert of SpringBoard. It is
// answered here only while a read of ours waits, once per read. What other apps ask is always shown.
let waiting = null;
function isOurs(item) {
  return !!waiting && !waiting.isFinished() && !!item && item.isKindOfClass_(cls("SBUserNotificationAlert")) && String(item.valueForKey_("alertSource")) === "pasted";
}
hook("SBAlertItemsController", "activateAlertItem:", (self, orig, item) => {
  let ours = false;
  try { ours = !!pref("allow") && isOurs(item); } catch (e) { log("the question could not be read:", String(e)); }
  if (!ours) return orig();
  waiting = null;
  after(0, () => item.call("_sendResponseAndCleanUp:", 1));
});

// The answer can take a while if the user gives it.
function read(selector, argument, use) {
  const change = seen;
  const op = cls("NSInvocationOperation").alloc().call("initWithTarget:selector:object:", board(), selector, argument);
  if (!op) return log("cannot read the pasteboard:", selector);
  waiting = op;
  queue.addOperation_(op);
  waitFor(() => op.isFinished(), 60, "pasteboard", () => {
    if (change === seen) use(op.result());      // otherwise something else was copied meanwhile
  });
}

// ---- the indicator ----
// A window over everything SpringBoard shows, also over full screen video. It is there only while something is sent:
// blue and pulsing, then blue with a check mark, or red with a triangle. Green and orange belong to camera and microphone.
const STEP = 0.1, SHORTEST = 3, DONE = 7, FAILED = 20, ASK = 60, SIGNS = { done: ["checkmark", "systemGreenColor"], failed: ["exclamationmark.triangle.fill", "systemRedColor"], stopped: ["xmark", "systemGrayColor"] };      // in steps: a text is sent too fast to be seen otherwise
const STYLES = ["Behind the clock", "Dot", "Symbol", "Dynamic Island"];
const ISLAND = "SBSystemApertureContainerView", CLOCK = "STUIStatusBarStringView";
const color = name => cls("UIColor")[name](), round = n => Math.round(n * 2) / 2;
let ui = null, state = null, result = null, active = 0, steps = 0, arrow = "arrow.up", ticking = false, clock = null, told = "";
const shade = () => state === "done" || !SIGNS[state] ? "systemBlueColor" : SIGNS[state][1];      // outside the island a check mark is blue, green belongs to the camera
const style = () => STYLES.includes(String(pref("light"))) ? String(pref("light")) : null;
// Nothing that goes wrong here may keep something from being sent.
function safely(fn) { try { return fn(); } catch (e) { log("indicator:", String(e)); state = null; closeIsle(); if (ui) try { ui.window.setHidden_(true); ui.touch.setHidden_(true); } catch (again) { } } }

function interfaceScene() {                     // SpringBoard has more scenes, the Dynamic Island has its own
  let best = null, most = -1;
  for (const s of cls("UIApplication").sharedApplication().connectedScenes().allObjects()) {
    if (!s.isKindOfClass_(cls("UIWindowScene"))) continue;
    const n = (Number(s.activationState()) === 0 ? 1 : 0) + (s.session().role() === "UIWindowSceneSessionRoleApplication" ? 2 : 0);
    if (n > most) { most = n; best = s; }
  }
  return best;
}
function build() {
  const scene = interfaceScene(); if (!scene) throw new Error("no scene");
  const window = cls("UIWindow").alloc().initWithWindowScene_(scene), page = cls("UIViewController").alloc().init(), root = page.view();
  const add = view => { view.setUserInteractionEnabled_(false); view.setHidden_(true); root.addSubview_(view); return view; }, make = name => cls(name).alloc().initWithFrame_([0, 0, 10, 10]);
  window.setFrame_(cls("UIScreen").mainScreen().bounds()); window.setWindowLevel_(1000000000);
  window.setBackgroundColor_(color("clearColor")); window.setUserInteractionEnabled_(false); window.setRootViewController_(page);
  root.setBackgroundColor_(color("clearColor")); root.setUserInteractionEnabled_(false);
  whenGone(window, "setHidden:", 1);
  const plate = add(make("UIView")), symbol = add(make("UIImageView"));
  symbol.setContentMode_(1);
  // A button's background takes its outline as a UIColor. A layer wants a CGColor, which a script must not pass.
  // The window above lets every touch through. This one is only as large as the question and takes them.
  const touch = cls("UIWindow").alloc().initWithWindowScene_(scene), under = cls("UIViewController").alloc().init();
  touch.setWindowLevel_(1000000001); touch.setRootViewController_(under); touch.setBackgroundColor_(color("clearColor")); touch.setHidden_(true); whenGone(touch, "setHidden:", 1);
  under.view().setBackgroundColor_(cls("UIColor").call("colorWithWhite:alpha:", 1, 0.01));      // what is quite clear gets no touch
  return { window, root, touch, under, plate, symbol, rings: [0, 1].map(() => add(cls("UIButton").buttonWithType_(0))), at: {} };
}
function move(name, view, frame, radius) {      // only what has changed is sent
  const key = frame ? frame.map(round).join() + "/" + round(radius || 0) : "";
  if (ui.at[name] === key) return false;
  ui.at[name] = key; view.setHidden_(!frame); if (frame) view.setFrame_(frame.map(round)); return true;
}
function fade(alpha, seconds, view = ui.root) {
  const V = cls("UIView"); V.call("beginAnimations:context:", null, null); V.setAnimationDuration_(seconds); view.setAlpha_(alpha); V.commitAnimations();
}
const onScreen = view => view.call("convertRect:toView:", view.bounds(), null).map(Number);
const seenIn = view => !!view.window() && !view.isHidden() && Number(view.alpha()) > 0.05;

// The clock as the status bar shows it now, also as another tweak writes it: with seconds, or the date on a second line
const TIME = /^[\p{L}.\p{Z}]{0,8}\d{1,2}[:.]\d{2}([:.]\d{2})?[\p{L}.\p{Z}]{0,8}$/u;      // not a speed such as 1.25 MB/s
function findClock(width) {
  let found = null;
  for (const view of views(CLOCK)) {
    const text = String(view.text() || ""); if (!TIME.test(text.split("\n")[0])) continue;
    const r = onScreen(view); if (!(r[2] > 10 && r[1] >= 0 && r[1] < 90 && r[0] >= 0 && r[0] + r[2] / 2 < width / 2)) continue;
    const seen = seenIn(view); if (seen || !found) found = { frame: r, seen: true };
    if (seen) break;
  }
  if (found) return found;
  return { frame: [width * 0.165 - 21, hasIsland() ? 21 * zoom(width) : 12, 42, 20], seen: false };      // hidden, for example by a full screen video
}
// With Display Zoom everything is smaller, in points, than the phone's own size.
// With Display Zoom SpringBoard's own windows have 320 points, but the island still counts in those of the whole screen.
const wholeWidth = () => { const s = cls("UIScreen").mainScreen(); return Number((ask(s, "nativeBounds") || [])[2]) / Number(ask(s, "scale")) || 393; };
const zoom = width => width < 375 ? width / wholeWidth() : 1;
const hasIsland = () => { const [, , w, h] = ui.root.bounds().map(Number); return Number(ui.window.safeAreaInsets()[0]) > 0.1355 * Math.min(w, h); };
// Every part of the island with its corner radius: it grows with music, and a second activity makes a circle beside it.
function islands(width) {
  const found = [], keys = new Set(), z = zoom(width);
  for (const view of views(ISLAND)) {
    if (!seenIn(view)) continue;
    const r = onScreen(view).map(n => n * z), key = r.map(Math.round).join();
    if (r[2] < 25 || r[3] < 25 || r[2] > width || r[3] > 400 || r[1] < 0 || r[1] > 90 || keys.has(key)) continue;
    keys.add(key); const radius = Number(view.layer().cornerRadius()) * z; found.push({ frame: r, radius: radius > 4 ? Math.min(radius, r[3] / 2) : Math.min(44, r[3] / 2) });
  }
  if (found.length) return found.slice(0, 2);
  return [{ frame: [width / 2 - 63 * z, (width > 400 && width < 430 || width > 435 ? 14 : 11) * z, 126 * z, 37 * z], radius: 18.5 * z }];      // at rest: the hole of the camera
}
function outline(button, radius) {
  const c = cls("UIButtonConfiguration").plainButtonConfiguration(), b = c.background();
  c.setCornerStyle_(-1); b.setCornerRadius_(radius); b.setBackgroundColor_(color("clearColor")); b.setStrokeColor_(color(shade())); b.setStrokeWidth_(3); button.setConfiguration_(c);
}

// A button needs an object that it can tell. An operation is one, and it remembers that it was started.
function takeTouches() {
  const told = cls("NSInvocationOperation").alloc().call("initWithTarget:selector:object:", ui.window, "description", null), button = cls("UIButton").buttonWithType_(0), page = ui.under.view();
  if (ui.button) ui.button.removeFromSuperview();
  ui.button = button; ui.told = told; button.call("addTarget:action:forControlEvents:", told, "start", 64); page.addSubview_(button); ui.touched = "";
}
// ---- a real activity in the Dynamic Island ----
// SpringBoard has a class for its own activities there, like the flashlight. It needs no app: a name, and a view for each side.
// iOS places it, also beside music, where it becomes a small circle. If that is not possible, a line is drawn around the island.
let isle = null, isleBad = false, isleProven = false, Name = null;
function isleHost() {
  const lock = ask(cls("SBLockScreenManager"), "sharedInstance"), app = cls("UIApplication").sharedApplication();
  for (const o of [ask(lock, "systemApertureCoordinator"), ask(app, "systemApertureControllerForMainDisplay")]) if (has(o, "registerElement:")) return o;
  for (let o = views(ISLAND)[0], i = 0; o && i < 30; i++, o = ask(o, "nextResponder")) if (has(o, "registerElement:")) return o;
  return null;
}
function isleView(size) {
  const v = cls("UIImageView").alloc().initWithFrame_([0, 0, size, size]); v.setContentMode_(4);
  for (const side of [v.widthAnchor(), v.heightAnchor()]) { const c = side.constraintEqualToConstant_(size); c.setPriority_(999); c.setActive_(true); }
  return v;
}
const symbolOf = (name, points) => cls("UIImage").call("systemImageNamed:withConfiguration:", name, cls("UIImageSymbolConfiguration").call("configurationWithPointSize:weight:", points, 6));
function openIsle() {
  const host = isleHost(), parts = ["SBActivityProvidedContentElement", "SBUISystemApertureContentProvider", "SBUISystemApertureCustomContentProvider"];
  if (!host || typeof newClass !== "function" || parts.some(n => !cls(n))) throw new Error("no way in: " + [host && "host", ...parts.filter(n => cls(n))].join(" "));
  if (!Name) Name = newClass("DittoLinkActivityName", "NSObject", { elementIdentifier: ["@16@0:8", () => "com.ngd.dittolink.sending"], clientIdentifier: ["@16@0:8", () => "com.apple.springboard"] });
  const content = cls(parts[1]).alloc().init(), leading = isleView(22), trailing = isleView(24), minimal = isleView(20), wrap = v => make(parts[2], "initWithView:", v);
  content.setLeadingContentViewProvider_(wrap(leading)); content.setTrailingContentViewProvider_(wrap(trailing)); content.setMinimalContentViewProvider_(wrap(minimal));
  trailing.setImage_(symbolOf("desktopcomputer", 14)); trailing.setTintColor_(color("whiteColor"));
  const element = make(parts[0], "initWithIdentifier:contentProvider:", Name.alloc().init(), content);
  if (has(element, "setMinimumSupportedLayoutMode:")) element.setMinimumSupportedLayoutMode_(2);      // the small circle
  const s = { element, content, marks: [leading, minimal], shows: "" }; isleShow(s);
  // SpringBoard lays it out later, where nothing of this script could catch an error. If it ends over it, the next start knows.
  if (!isleProven) { const file = kept(); file.call("setObject:forKey:", "trying", "island"); file.synchronize(); after(6, () => { isleProven = true; file.removeObjectForKey_("island"); }); }
  s.assertion = host.registerElement_(element); if (!has(s.assertion, "invalidateWithReason:")) throw new Error("not taken");
  log("indicator: a real activity in the Dynamic Island"); return s;
}
function isleShow(s) {
  if (s.shows === state + arrow) return; s.shows = state + arrow;
  const [name, shade] = SIGNS[state] || [arrow, "systemBlueColor"], tint = color(shade);
  for (const v of s.marks) { v.setImage_(symbolOf(name, 15)); v.setTintColor_(tint); fade(1, 0.1, v); }
}
function inIsle() {
  if (isleBad) return false;
  if (!isle) isle = attempt("Dynamic Island", openIsle);
  if (!isle) { isleBad = true; log("the line around the island is drawn instead"); return false; }
  isleShow(isle); return true;
}
function closeIsle() { const s = isle; isle = null; if (s) attempt("Dynamic Island", () => s.assertion.call("invalidateWithReason:", "sent")); }

function place() {
  const [, , width, height] = ui.root.bounds().map(Number), turned = width > height; let how = state === "ask" ? STYLES[0] : style();
  if (how === "Dynamic Island" && (turned || hasIsland()) && inIsle()) {
    if (ui.look !== "isle") { ui.look = "isle"; ui.at = {}; told = ""; for (const v of [ui.plate, ui.symbol, ...ui.rings]) v.setHidden_(true); }
    return;
  }
  if (how === "Dynamic Island" && (turned || !hasIsland())) how = "Behind the clock";
  if (!clock || steps % 5 === 0) clock = turned ? { frame: [width / 2 - 21, 6, 42, 20], seen: false } : findClock(width);
  if (clock.edge === undefined) clock.edge = !turned && hasIsland() ? Math.min(...islands(width).map(p => p.frame[0]).filter(left => left > clock.frame[0] + clock.frame[2] - 2), Infinity) - 3 : Infinity;      // nothing goes past it
  const [x, y, w, h] = clock.frame, middle = y + h / 2, tint = color(shade());
  const picture = SIGNS[state] ? SIGNS[state][0] : how === "Behind the clock" || how === "Symbol" ? arrow : null;
  const parts = how === "Dynamic Island" ? islands(width) : [];

  const look = [how, state, arrow].join();
  if (ui.look !== look) {
    ui.look = look; ui.at = {}; ui.plate.setBackgroundColor_(tint); ui.symbol.setTintColor_(how === "Symbol" ? tint : color("whiteColor"));
    if (picture) ui.symbol.setImage_(cls("UIImage").systemImageNamed_(picture));
  }
  // The pill covers the clock. A copy of the clock on it never looked quite like the real one.
  const pill = how === "Behind the clock", pad = x + w + 9 > clock.edge ? 6 : 9, tall = Math.max(24, h + 4), left = Math.min(x, clock.edge - pad - w);
  const plate = pill ? [left - pad, middle - tall / 2, w + 2 * pad, tall] : how === "Dot" ? [Math.min(x + w + 5, clock.edge - 8), middle - 4, 8, 8] : null;
  if (move("plate", ui.plate, plate, plate && plate[3] / 2) && plate) ui.plate.layer().setCornerRadius_(plate[3] / 2);
  move("symbol", ui.symbol, pill ? [left + w / 2 - 8, middle - 8, 16, 16] : how === "Symbol" ? [Math.min(x + w + 4, clock.edge - 16), middle - 8, 16, 16] : null);
  ui.rings.forEach((ring, i) => { const p = parts[i], f = p && p.frame; if (move("ring" + i, ring, f ? [f[0] - 4, f[1] - 4, f[2] + 8, f[3] + 8] : null, p && p.radius) && p) outline(ring, p.radius + 4); });
  if (state === "ask") {
    const from = turned ? x - 20 : 0, area = [from, 0, Math.min(x + w + 20, clock.edge) - from, Math.max(44, y + h + 14)].map(round), key = area.join();
    if (ui.touched !== key) { ui.touched = key; ui.touch.setFrame_(area); ui.button.setFrame_([0, 0, area[2], area[3]]); ui.touch.setHidden_(false); }
  }
  if (told !== how) { told = how; log("indicator:", how + ", clock", clock.frame.map(Math.round).join(" ") + (clock.seen ? "" : " (not found)"), "island", parts.map(p => p.frame.map(Math.round).join(" ")).join(" + ") || (clock.edge < width ? "from " + Math.round(clock.edge + 3) : "-")); }
}
function enter(next) { if (next === "ask") { closeIsle(); takeTouches(); } else dismiss(); state = next; steps = 0; fade(1, 0.08); fade(1, 0.08, ui.symbol); place(); }
let question = null;                           // what a touch starts
function dismiss() { question = null; if (ui) ui.touch.setHidden_(true); }
function leave() { dismiss(); closeIsle(); state = null; fade(0, 0.12); after(0.15, () => { if (!state) ui.window.setHidden_(true); }); }
function tick() {
  ticking = false; if (!state) return;
  safely(() => {
    steps++;
    if (state === "ask") {
      const run = question;
      if (ui.told.isFinished()) { leave(); if (run) after(0, run); }
      else if (steps >= ASK) { log("not touched, not sent"); leave(); } else place();
    } else if (state === "sending" && result !== null && steps >= (isle ? 2 : 1) * SHORTEST) { const ok = result; result = null; enter(ok ? "done" : "failed"); }
    else if (state !== "sending" && steps >= (state === "failed" ? FAILED : isle ? 2 * DONE : DONE)) {
      if (active > 0) enter("sending"); else leave();
    } else { if (state === "sending" && steps % 3 === 0) for (const v of isle ? isle.marks : [told === STYLES[0] ? ui.symbol : ui.root]) fade(steps % 6 ? 0.35 : 1, 0.28, v); place(); }
  });
  keepTicking();
}
function keepTicking() { if (state && !ticking) { ticking = true; after(STEP, tick); } }
function showLight(next) {
  if (!style() && next !== "ask") return state === "ask" ? safely(leave) : undefined;
  safely(() => {
    if (!ui) ui = build();
    const scene = ui.window.windowScene(); if (!scene || Number(scene.activationState()) === -1) ui.window.setWindowScene_(interfaceScene());      // after the phone was locked
    clock = null; ui.window.setHidden_(false); enter(next);
  });
  keepTicking();
}
const light = {
  begin(way = "arrow.up") { arrow = way; active++; if (state !== "sending") showLight("sending"); },
  end(ok) { active = Math.max(0, active - 1); if (state === "sending") result = result === false ? false : ok; else if (!ok) showLight("failed"); },
  fail() { showLight("failed"); },
  cancel() { active = Math.max(0, active - 1); if (!active) { result = null; if (state === "sending") showLight("stopped"); } },
  ask(run) { arrow = "arrow.up"; showLight("ask"); if (state === "ask") question = run; },
};

// ---- sending ----
function tap(ok) {
  try { cls("UINotificationFeedbackGenerator").alloc().init().notificationOccurred_(ok ? 0 : 2); } catch (e) { log("no vibration:", String(e)); }
}

// It did not get as far as sending.
function refuse(byHand, ...words) { log(...words); light.fail(); if (byHand) tap(false); }

// iOS empties the pasteboard while the phone is locked and puts the same things back afterwards. That is not a new copy.
let last = null, emptied = false;
function cameBack(key, byHand) {
  const same = emptied && !byHand && key === last;
  emptied = false; last = key;
  if (same) log("the same as before, not sent again");
  return same;
}

let failing = false;                            // away from home every copy fails: only the first one vibrates
// What is being sent. Send to PC stops it if it has been going on for a second: a second press in a hurry is no such wish.
let jobs = [];
const finished = job => !!job.task && Number(job.task.call("state")) === 3;
function stopSending() {
  const now = jobs.filter(job => !job.stopped && !finished(job)); if (!now.some(job => Date.now() - job.since >= 1000)) return false;
  for (const job of now) { job.stopped = true; if (job.task) job.task.call("cancel"); } tap(true); return true;
}
// Sends data to the server. `byHand`: the user asked for it and feels how it went.
function upload(path, headers, data, seconds, what, byHand) {
  const base = String(pref("url") || "").trim().replace(/\/+$/, ""), far = address(pref("away")), job = { path, headers, data, seconds, what };
  const begin = byHand => { job.since = Date.now(); jobs.push(job); light.begin(); return (ok, ...words) => { jobs = jobs.filter(j => j !== job); if (job.stopped && !ok) { log("stopped, the", what, "was not sent"); return light.cancel(); } log(...words); light.end(ok); if (byHand || !ok && !failing) tap(ok); failing = !ok; }; };
  if (!far) return deliver(job, base, begin(byHand));
  const fromAway = byHand => { const end = begin(byHand); overTailscale(far, end, done => deliver(job, far, done), job); };
  atHome(base, home => {
    if (home) deliver(job, base, begin(byHand));
    else if (home === null) begin(byHand)(false, "not sent: at home, but the PC does not answer");
    else if (byHand) fromAway(true);
    else { log("away from home: touch the arrow on the clock to send the", what); light.ask(() => fromAway(true)); }
  });
}

// ---- away from home ----
// There the PC is reached over Tailscale, which is connected for this and put back afterwards. The home Wi-Fi is known by
// its name from the settings, and nothing is sent before the PC has answered there, without the token.
const TAILSCALE = "io.tailscale.ipn.ios", CONNECTING = 20, REFUSED = 8, LINGER = 3, MANUAL = ["Tailscale On", "Tailscale Off"];
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const make = (name, sel, ...a) => cls(name).call("alloc").call(sel, ...a);
const attempt = (what, run) => { try { return run(); } catch (e) { log(what + ":", String(e && e.message || e)); return null; } };
function address(text) {                      // 100.64.0.1 is enough
  let t = String(text || "").trim().replace(/\/+$/, ""); if (t && !/^https?:/i.test(t)) t = "http://" + t;
  if (/^http:\/\/[^:\/\s]+$/i.test(t)) t += ":2243";
  return /^https?:\/\/[^\/\s]+$/i.test(t) ? t : "";
}
function wifiName() {                         // "" = no Wi-Fi, or iOS does not tell
  return String(attempt("Wi-Fi", () => { const c = cls("SBWiFiManager"); return ask(ask(cls("UIApplication").sharedApplication(), "wifiManager") || ask(c, "sharedInstance"), "currentNetworkName"); }) || "").trim();
}
// The names in the settings, with or without the same spaces and capitals
const bare = name => String(name).normalize("NFC").replace(/[\u2010-\u2015]/g, "-").replace(/\s+/g, "").toLowerCase();
const homes = () => String(pref("home") || "").split(",").map(bare).filter(Boolean);
// then(true) at home, then(false) elsewhere, then(null) at home while the PC does not answer. Another network can have the
// same name, so the PC is asked first even then.
function atHome(base, then) {
  const name = wifiName(), known = homes(), listed = known.includes(bare(name));
  if (name && known.length && !listed) return then(false);
  answers(base, listed ? 3 : 1.5, ok => then(ok || (listed ? null : false)));
}
// Whether the server is there: it refuses a request without the token.
function answers(base, seconds, then) {
  const url = /^https?:\/\/[^\/\s]+$/.test(base) ? cls("NSURL").URLWithString_(base + "/ditto/stats") : null; if (!url) return then(false);
  const request = cls("NSMutableURLRequest").requestWithURL_(url); request.setTimeoutInterval_(seconds); request.call("setValue:forHTTPHeaderField:", "1", "X-Ditto-Ping");
  const task = cls("NSURLSession").sharedSession().dataTaskWithRequest_(request); task.resume();
  const wait = left => {
    if (Number(task.call("state")) === 3) { const r = task.error() ? null : task.response(); return then(!!r && Number(r.statusCode()) === 401); }
    if (left <= 0) { task.call("cancel"); return then(false); }
    after(0.1, () => wait(left - 0.1));
  };
  wait(seconds + 0.5);
}
function vpnIsOn() {                          // as the status bar knows it; null = it does not tell
  return attempt("VPN", () => { for (const bar of views("STUIStatusBar")) { const entry = ask(ask(bar, "currentData"), "vpnEntry"); if (entry) return !!ask(entry, "isEnabled") && ask(entry, "boolValue") !== false; } return null; });
}
// Tailscale's own actions for Shortcuts are run without the app. If iOS does not find them, two shortcuts of the user do it.
let running = null, offers = null;
function tailscaleOffers() {
  if (offers) return offers;
  const provider = cls("LNMetadataProvider") ? cls("LNMetadataProvider").new() : null, ids = (ask(provider, "actionIdentifiersForBundleIdentifier:error:", TAILSCALE, 0) || []).map(String);
  log("Tailscale offers:", ids.join(", ") || "nothing");
  const found = { provider, on: ids.find(i => /connect/i.test(i) && !/disconnect|reconnect|toggle/i.test(i)), off: ids.find(i => /disconnect/i.test(i)) };
  return ids.length ? offers = found : found;
}
function runOffer(provider, id, on) {
  const intent = id && ask(provider, "actionForBundleIdentifier:andActionIdentifier:error:", TAILSCALE, id, 0); if (!intent) return false;
  const values = [], names = [];
  for (const p of ask(intent, "parameters") || []) {
    const name = String(ask(p, "name")), type = ask(p, "valueType"); names.push(name);
    if (type && !has(type, "enumerationIdentifier") && /connect|enable|active|state|^on$/i.test(name)) values.push(make("LNProperty", "initWithIdentifier:value:", name, make("LNValue", "initWithValue:valueType:", on, type)));
  }
  log("Tailscale:", id, names.length ? "with " + names.join(", ") : "", ask(intent, "openAppWhenRun") ? "(opens the app)" : "");
  running = make("WFLinkActionWorkflowRunnerClient", "initWithLinkAction:bundleIdentifier:runSource:", make("LNAction", "initWithMetadata:bundleIdentifier:parameters:", intent, TAILSCALE, values), TAILSCALE, 0);
  running.call("start"); return true;
}
function runShortcut(name) {
  const c = cls("VCVoiceShortcutClient"), list = ask(ask(c, "standardClient"), "accessibilityWorkflowsWithError:", 0) || [];
  const found = Array.isArray(list) && list.find(s => String(ask(s, "name")).trim().toLowerCase() === name.toLowerCase()); if (!found) return false;
  running = make("WFAccessibilityWorkflowRunnerClient", "initWithWorkflowIdentifier:", ask(found, "identifier")); running.call("start"); log("Tailscale: the shortcut", name); return true;
}
// The second way, if iOS does not let VPN On Demand be changed (see below). With it Tailscale refuses its own actions and says so
// on the screen, but iOS's action Set VPN works in a shortcut.
// Who connects that way disconnects that way too, or leaves it to the rules of VPN On Demand.
let byShortcut = false;
function turnTailscale(on) {
  const name = MANUAL[on ? 0 : 1], ran = attempt("shortcut", () => runShortcut(name));
  if (on) byShortcut = !!ran; if (ran) return true;
  if (!on && byShortcut) { log("Tailscale stays on: there is no shortcut named", name); return false; }
  if (attempt("Tailscale", () => { const o = tailscaleOffers(); return runOffer(o.provider, on ? o.on : o.off, on); })) return true;
  log("Tailscale cannot be turned", on ? "on" : "off", "from here: make a shortcut named", name, "with Tailscale's action in it"); return false;
}
// VPN On Demand is a list of rules in iOS's own VPN settings, which decide when it connects Tailscale. SpringBoard may change
// them. For the sending they become "always connect", then "disconnect", then what they were. Until then they are kept in a
// file, so that they come back even if SpringBoard ends in between.
const CONNECT = 1, DISCONNECT = 2, KEPT = "com.ngd.dittolink";
let keeper = null, old = null, borrowed = null, returning = false;
const kept = () => keeper = keeper || make("NSUserDefaults", "initWithSuiteName:", KEPT);
const isKept = () => !!attempt("kept rules", () => kept().stringForKey_("on"));
const only = action => [make(action === CONNECT ? "NEOnDemandRuleConnect" : "NEOnDemandRuleDisconnect", "init")];
const signed = (rules, on) => !!on + ":" + (rules || []).map(r => [r.action(), r.interfaceTypeMatch(), (ask(r, "SSIDMatch") || []).join("/"), (ask(r, "DNSSearchDomainMatch") || []).join("/"), ask(r, "probeURL") || ""].join()).join(";");
const signOf = vpn => signed(vpn.onDemandRules(), vpn.isOnDemandEnabled());
const isOurRule = vpn => [CONNECT, DISCONNECT].some(action => signOf(vpn) === signed(only(action), true));

function once(start, then) {                  // a message that answers later, on the main queue; then(false) without an answer
  let over = false; const end = ok => { if (!over) { over = true; then(ok); } };
  if (attempt("VPN settings", () => { start(callback(() => end(true))); return true; })) after(3, () => end(false)); else end(false);
}
function vpnSettings(then) {                  // Tailscale's, fresh from iOS; null = not there, or not allowed
  const s = attempt("VPN settings", () => {
    if (typeof callback !== "function") return null;
    if (!cls("NEConfigurationManager")) cls("NSBundle").bundleWithPath_("/System/Library/Frameworks/NetworkExtension.framework").load();
    const main = cls("NSOperationQueue").mainQueue().underlyingQueue(); return main && { main, manager: make("NEConfigurationManager", "init") };
  });
  if (!s) return then(null);
  once(told => s.manager.call("loadConfigurationsWithCompletionQueue:handler:", s.main, told), ok => then(ok ? attempt("VPN settings", () => {
    const all = s.manager.valueForKeyPath_("loadedConfigurations.@allValues") || [];
    s.config = all.find(c => c.VPN() && String(ask(c, "application")).startsWith(TAILSCALE));
    if (!s.config) { log("VPN settings:", all.length, "found, none of Tailscale"); return null; }
    s.vpn = s.config.VPN(); return s;
  }) : null));
}
// then(the settings as they are now), or then(null) if iOS did not take them
function setRules(s, rules, on, then) {
  let wanted = ""; once(told => { s.vpn.setOnDemandRules_(rules); s.vpn.setOnDemandEnabled_(on); wanted = signOf(s.vpn); s.manager.call("saveConfiguration:withCompletionQueue:handler:", s.config, s.main, told); },
    ok => ok ? vpnSettings(now => then(now && signOf(now.vpn) === wanted ? now : null)) : then(null));
}
function keepRules(vpn) {
  const rules = vpn.onDemandRules(), on = !!vpn.isOnDemandEnabled(), file = kept();
  const data = rules ? cls("NSKeyedArchiver").call("archivedDataWithRootObject:requiringSecureCoding:error:", rules, false, 0) : null; if (rules && !data) throw new Error("the rules cannot be kept");
  if (data) file.call("setObject:forKey:", data, "rules"); else file.removeObjectForKey_("rules");
  file.call("setObject:forKey:", on ? "yes" : "no", "on"); file.synchronize(); old = { rules, on };
}
function keptRules() {
  if (old) return old; const file = kept(), data = file.objectForKey_("rules"); if (!data) return old = { rules: null, on: false };
  const reader = make("NSKeyedUnarchiver", "initForReadingFromData:error:", data, 0); reader.setRequiresSecureCoding_(false);
  const rules = reader.decodeObjectForKey_("root"); if (!rules) throw new Error("the kept rules cannot be read"); return old = { rules, on: file.stringForKey_("on") === "yes" };
}
function forgetRules() { old = null; attempt("kept rules", () => { const file = kept(); file.removeObjectForKey_("on"); file.removeObjectForKey_("rules"); file.synchronize(); }); }

function borrow(then) {                       // then(true): iOS connects Tailscale now
  vpnSettings(s => {
    const go = s && attempt("VPN settings", () => {
      if (!s.vpn.isEnabled()) { log("VPN settings: another VPN is chosen"); return false; }
      if (isKept() && isOurRule(s.vpn)) return true;      // not given back yet: what is kept is older and right
      if (signOf(s.vpn) === signed(only(CONNECT), true)) return false;
      log("VPN On Demand:", s.vpn.isOnDemandEnabled() ? "on" : "off", "with", (s.vpn.onDemandRules() || []).length, "rules"); keepRules(s.vpn); return true;
    });
    if (!go) return then(false);
    setRules(s, only(CONNECT), true, now => { borrowed = now; if (!now) log("iOS did not take the change of VPN On Demand"); then(!!now); });
  });
}
function giveBack(tries = 3) {
  returning = true;
  const end = ok => {
    if (!ok && tries > 1) return after(2, () => giveBack(tries - 1));
    if (ok) forgetRules(); else log("VPN On Demand is not as it was yet, next try at the next sending or start"); borrowed = null; returning = false;
  };
  vpnSettings(s => {
    const was = s && attempt("VPN settings", keptRules); if (!was) return end(false);
    if (!isOurRule(s.vpn)) { log("VPN On Demand is not as DittoLink left it: nothing to put back"); return end(true); }
    const back = now => setRules(now, was.rules, was.on, done => { if (done) log("VPN On Demand is as it was. VPN:", vpnIsOn() ? "on" : "off"); end(!!done); });
    setRules(s, only(DISCONNECT), true, now => now ? waitFor(() => vpnIsOn() !== true, 3, "disconnecting", () => back(now), () => back(now)) : end(false));
  });
}
const giveBackAtStart = () => { if (!returning && !riders && isKept()) giveBack(); };
// Switched off in the middle: no timer runs any more, so the rules go back at once. The file stays and is looked at next time.
function dropVpn() {
  if (borrowed && isKept()) once(told => { const was = keptRules(), s = borrowed; s.vpn.setOnDemandRules_(was.rules); s.vpn.setOnDemandEnabled_(was.on); s.manager.call("saveConfiguration:withCompletionQueue:handler:", s.config, s.main, told); }, () => {});
  riders = 0; ours = returning = false; borrowed = null;
}

let riders = 0, ours = false;                 // ours: it was off before
function overTailscale(far, end, go, job = {}) {
  if (job.stopped) return end(false); if (returning) return after(0.2, () => overTailscale(far, end, go, job));
  riders++; let over = false;
  const done = (ok, ...words) => {
    over = true; end(ok, ...words); riders--;
    after(LINGER, () => {
      if (riders || !ours) return; ours = false; const direct = !!borrowed;
      if (isKept()) giveBack(); if (!direct && vpnIsOn() !== false) turnTailscale(false);
    });
  };
  const began = Date.now(), since = () => (Date.now() - began) / 1000, connect = () => borrow(direct => {
    if (!direct && !turnTailscale(true)) return done(false, "not sent: Tailscale is off");
    ours = true; let next = 0, was = false;
    // A question to the PC is also what makes iOS connect. One that was asked before the VPN was there can hang, so others follow.
    const question = () => answers(far, 2, ok => { if (!ok || over) return; over = true; log("the PC answers over Tailscale after", since().toFixed(1), "s"); go(done); });
    const wait = () => {
      if (over) return; if (job.stopped) return done(false); const s = since(), on = vpnIsOn();
      if (on && !was) { log("VPN on after", s.toFixed(1), "s"); next = 0; } was = !!on;
      if (s > REFUSED && on === false) return done(false, "not sent: Tailscale did not connect" + (direct || byShortcut ? "" : ". With VPN On Demand it needs a shortcut named " + MANUAL[0] + ", with iOS's action Set VPN"));
      if (s > CONNECTING) return done(false, "not sent: the PC does not answer over Tailscale. VPN:", on === null ? "unknown" : on ? "on" : "off");
      if (s >= next) { next = s + 1; question(); }
      after(0.1, wait);
    };
    wait();
  });
  const on = vpnIsOn();
  if (on === false && !ours) return connect();
  answers(far, ours ? 5 : 3, ok => job.stopped ? done(false) : ok ? go(done) : on && !ours ? done(false, "not sent: a VPN is on, but the PC does not answer there") : connect());
}

function deliver(job, base, end) {
  const { path, headers, data, seconds, what } = job; if (job.stopped) return end(false);
  const token = String(pref("token") || "").trim();
  if (!/^https?:\/\/[^\/\s]+$/.test(base) || !token) return end(false, "fill in the address of the PC and the token in the settings");
  const url = cls("NSURL").URLWithString_(base + path);
  if (!url || !data) return end(false, "the request could not be made");

  const request = cls("NSMutableURLRequest").requestWithURL_(url);
  request.setHTTPMethod_("POST");
  request.setTimeoutInterval_(seconds > 60 ? 30 : 10);      // without any progress
  for (const [name, value] of Object.entries({ ...headers, Authorization: "Bearer " + token })) request.call("setValue:forHTTPHeaderField:", value, name);
  request.setHTTPBody_(data);

  const task = cls("NSURLSession").sharedSession().dataTaskWithRequest_(request);
  job.task = task; task.resume();
  waitFor(() => job.stopped || finished(job), seconds, "sending", () => {
    if (job.stopped) return end(false);
    const error = task.error(), response = task.response(), code = response ? Number(response.statusCode()) : 0;
    if (error) end(false, "not sent:", String(error.localizedDescription()));
    else if (code === 404) end(false, "the server on the PC is too old for this, update it");
    else end(code === 200, what, code === 200 ? "sent" : "refused by the PC, code " + code);
  }, () => end(false, "not sent"));
}

// Other tweaks can lay files into this folder. They go to the PC at home, without the indicator, and stay there until then.
const OUTBOX = "com.ngd.dittolink.outbox";
let emptying = false;
function emptyOutbox() {
  if (emptying) return; const files = cls("NSFileManager") && cls("NSFileManager").defaultManager(); if (!files) return; const folder = String(files.temporaryDirectory().path()).replace(/\/$/, "") + "/" + OUTBOX;
  const names = () => (files.call("contentsOfDirectoryAtPath:error:", folder, 0) || []).map(String).filter(n => !n.startsWith(".")).sort(), base = String(pref("url") || "").trim().replace(/\/+$/, ""); if (!names().length) return;
  emptying = true; const over = () => { emptying = false; };
  atHome(base, home => { if (!home) return over(); const next = () => attempt("outbox", () => {
    const name = names()[0], path = folder + "/" + name; if (!name) return over(); const data = cls("NSData").dataWithContentsOfFile_(path), drop = () => files.call("removeItemAtPath:error:", path, 0);
    if (!data || Number(data.length()) > MAX_DATA) { drop(); return next(); }
    deliver({ path: "/ditto/file", headers: { "Content-Type": "application/octet-stream", "X-Filename": encodeURIComponent(name) }, data, seconds: 120, what: "file from another tweak" }, base, (ok, ...words) => { log(...words); if (!ok) return over(); drop(); next(); });
    return true; }) === null && over(); next(); });
}

function sendText(text, byHand) {
  if (typeof text !== "string" || !text.length || text.length > MAX_TEXT) return byHand ? refuse(true, "no text that can be sent") : log("no text that can be sent");
  if (cameBack(text, byHand)) return;
  const json = cls("NSJSONSerialization").call("dataWithJSONObject:options:error:", { type: "text", content: text }, 0, null);
  upload("/ditto", { "Content-Type": "application/json" }, json, 30, "text", byHand);
}

function sendData(data, name, byHand) {
  const size = data ? Number(data.length()) : 0;
  if (!size) return byHand ? refuse(true, "nothing came for", name) : log("nothing came for", name);
  if (cameBack(size + "/" + data.call("hash"), byHand)) return;
  if (size > MAX_DATA) return refuse(byHand, "too large to send from here, share it with the shortcut instead:", name, size, "bytes");
  upload("/ditto/file", { "Content-Type": "application/octet-stream", "X-Filename": encodeURIComponent(name) }, data, 900, "file", byHand);
}

const extension = type => { const t = cls("UTType").typeWithIdentifier_(type), e = t && t.preferredFilenameExtension(); return e ? String(e) : ""; };

// What was copied, by its types. A file from Files has a file address, and a text or a link next to that is only its name.
function kindOf(types) {
  const isFile = types.includes("public.file-url"), image = IMAGES.find(t => types.includes(t));
  if (image) return { kind: "image", type: image };
  if (!isFile && types.some(t => TEXTS.includes(t))) return { kind: "text" };
  if (!isFile && types.includes("public.url")) return { kind: "link" };
  const type = types.find(t => !/url$/i.test(t) && extension(t));
  return type ? { kind: "file", type } : null;
}

function nameFor(providers, type) {
  let name = "";
  try { const first = (providers || [])[0]; name = first ? String(first.suggestedName() || "") : ""; } catch (e) { log("no name:", String(e)); }
  const ending = "." + extension(type).replace("jpeg", "jpg");
  name = name || "iphone_" + Date.now();
  return /\.[A-Za-z0-9]{1,8}$/.test(name) ? name : name + ending;
}

function sendCopied(byHand) {
  const pasteboard = board(), types = pasteboard.pasteboardTypes() || [], no = why => byHand ? refuse(true, why) : log(why);
  if (types.some(type => /(Concealed|Transient)Type$/.test(type))) return no("left out: a password manager marks it as concealed");
  if (!types.length) { emptied = true; if (!byHand) return; }
  const what = types.length ? kindOf(types) : null;
  if (!what) return no("nothing that can be sent: " + types.join(", "));

  if (what.kind === "text") return read("string", null, text => sendText(text, byHand));
  if (what.kind === "link") return read("URL", null, url => sendText(url ? String(url.absoluteString()).replace(/^(tel|sms|mailto):/i, "") : "", byHand));
  if (!byHand && !pref(what.kind === "image" ? "images" : "files")) return;      // not even read: it can be large
  const count = Number(pasteboard.numberOfItems());
  if (count > 1) log("only the first of", count, "items is sent, share them with the shortcut to send all");
  read("itemProviders", null, providers => {
    const name = nameFor(providers, what.type);
    read("dataForPasteboardType:", what.type, data => sendData(data, name, byHand));
  });
}

// ---- what was copied on the PC ----
// A sheet of iOS with the last things in Ditto. What is touched there is fetched and copied on the phone.
const LISTED = 120, L = String((attempt("language", () => cls("NSLocale").preferredLanguages()) || [])[0] || "").startsWith("fr")
  ? { title: "Copié sur le PC", wait: "Chargement…", empty: "Rien dans Ditto", away: "Le PC ne répond pas", old: "Mets à jour le serveur sur le PC", failed: "Le PC a refusé", settings: "Remplis l'adresse du PC et le jeton dans les réglages", image: "Image", text: "Texte", file: "Fichier", files: "fichiers", units: ["o", "Ko", "Mo", "Go"] }
  : { title: "Copied on the PC", wait: "Loading…", empty: "Nothing in Ditto", away: "The PC does not answer", old: "Update the server on the PC", failed: "The PC refused", settings: "Fill in the address of the PC and the token in the settings", image: "Image", text: "Text", file: "File", files: "files", units: ["B", "KB", "MB", "GB"] };
let list = null, session = null, ownUntil = 0;
const readers = new Map();                    // the answers on their way, by the number of their task
// A task without a delegate keeps what it got to itself. The delegate is told on the main queue.
function openSession() {
  const ended = (task, ok) => { const n = Number(task.taskIdentifier()), r = readers.get(n); readers.delete(n); if (r) r.then(ok ? task.response() : null, r.data); };
  const Reader = newClass("DittoLinkReader", "NSObject", {
    "URLSession:dataTask:didReceiveData:": ["v@:@@@", (self, orig, s, task, data) => { const r = readers.get(Number(task.taskIdentifier())); if (r) r.data.appendData_(data); }],
    "URLSession:task:didCompleteWithError:": ["v@:@@@", (self, orig, s, task, error) => ended(task, !error)] });
  return cls("NSURLSession").call("sessionWithConfiguration:delegate:delegateQueue:", cls("NSURLSessionConfiguration").ephemeralSessionConfiguration(), Reader.alloc().init(), cls("NSOperationQueue").mainQueue());
}
// then(code, data, response); code 0 = no answer
function fetch(base, path, seconds, then) {
  const go = attempt("the PC", () => {
    session = session || openSession(); const request = cls("NSMutableURLRequest").requestWithURL_(cls("NSURL").URLWithString_(base + path)); request.setTimeoutInterval_(10);
    request.call("setValue:forHTTPHeaderField:", "Bearer " + String(pref("token") || "").trim(), "Authorization");
    const task = session.dataTaskWithRequest_(request), n = Number(task.taskIdentifier());
    readers.set(n, { data: cls("NSMutableData").data(), then: (response, data) => then(response ? Number(response.statusCode()) : 0, data, response) });
    task.resume(); after(seconds, () => { if (readers.has(n)) { readers.delete(n); task.call("cancel"); then(0); } }); return true;
  });
  if (!go) then(0);
}
const textOf = data => String(make("NSString", "initWithData:encoding:", data, 4) ?? "");
const sizeOf = n => { let i = 0; while (n >= 1000 && i < 3) { n /= 1000; i++; } return (i && n < 10 ? n.toFixed(1) : Math.round(n)) + " " + L.units[i]; };
const isLocked = () => { const c = cls("SBLockScreenManager"), l = ask(c, "sharedInstanceForMainDisplay") || ask(c, "sharedInstance"); return !!ask(l, "isUILocked"); };
const pin = (a, b, by = 0) => a.call("constraintEqualToAnchor:constant:", b, by).setActive_(true);

function openSheet() {
  const scene = interfaceScene(); if (!scene) throw new Error("no scene");
  const window = cls("UIWindow").alloc().initWithWindowScene_(scene), under = cls("UIViewController").alloc().init(), page = cls("UIViewController").alloc().init(), view = page.view();
  window.setWindowLevel_(999999999); window.setBackgroundColor_(color("clearColor")); window.setRootViewController_(under); under.view().setBackgroundColor_(color("clearColor"));      // the indicator is above it
  const head = cls("UILabel").alloc().init(), scroll = cls("UIScrollView").alloc().init(), rows = cls("UIStackView").alloc().init(), font = style => cls("UIFont").preferredFontForTextStyle_(style);
  view.setBackgroundColor_(color("systemBackgroundColor")); head.setText_(L.title); head.setFont_(font("UICTFontTextStyleHeadline")); head.setTextAlignment_(1); rows.setAxis_(1);
  for (const [v, parent] of [[head, view], [scroll, view], [rows, scroll]]) { v.setTranslatesAutoresizingMaskIntoConstraints_(false); parent.addSubview_(v); }
  pin(head.topAnchor(), view.topAnchor(), 24); pin(head.leadingAnchor(), view.leadingAnchor(), 16); pin(head.trailingAnchor(), view.trailingAnchor(), -16);
  pin(scroll.topAnchor(), head.bottomAnchor(), 12); for (const side of ["leadingAnchor", "trailingAnchor", "bottomAnchor"]) pin(scroll[side](), view[side]());
  const inside = scroll.contentLayoutGuide(); for (const side of ["topAnchor", "leadingAnchor", "trailingAnchor", "bottomAnchor"]) pin(rows[side](), inside[side]());
  pin(rows.widthAnchor(), scroll.frameLayoutGuide().widthAnchor());
  page.setModalPresentationStyle_(1); const sheet = page.sheetPresentationController(), D = cls("UISheetPresentationControllerDetent");
  sheet.setDetents_([D.mediumDetent(), D.largeDetent()]); sheet.setPrefersGrabberVisible_(true);
  window.setHidden_(false); return { window, under, page, rows, font, shown: [], open: true, began: Date.now(), presented: false };
}
function fill(s, views) { for (const v of s.shown) v.removeFromSuperview(); s.shown = views; for (const v of views) s.rows.addArrangedSubview_(v); }
function message(s, text) {
  if (!s.open) return; const label = cls("UILabel").alloc().init(); label.setText_(text); label.setFont_(s.font("UICTFontTextStyleBody")); label.setTextColor_(color("secondaryLabelColor"));
  label.setTextAlignment_(1); label.setNumberOfLines_(0); const h = label.heightAnchor().constraintEqualToConstant_(120); h.setActive_(true); fill(s, [label]);
}
const presses = [];                           // iOS keeps a handler for good, so each place in the list has one for all times
const press = i => presses[i] = presses[i] || callback(() => { const s = list, item = s && s.items && s.items[i]; if (item) pick(s, item); });
function row(s, item, i) {
  const c = cls("UIButtonConfiguration").plainButtonConfiguration(), name = L[item.kind] || L.file;
  const more = item.kind === "image" ? item.width ? item.width + " × " + item.height : "" : item.kind === "file" ? item.count > 1 ? item.count + " " + L.files : item.size >= 0 ? sizeOf(item.size) : "" : item.more;
  c.setTitle_(item.title || name); if (more) c.setSubtitle_(more); c.setTitleAlignment_(1); c.setTitleLineBreakMode_(4); if (has(c, "setSubtitleLineBreakMode:")) c.setSubtitleLineBreakMode_(4);
  const data = item.thumb ? make("NSData", "initWithBase64EncodedString:options:", item.thumb, 0) : null, picture = data && cls("UIImage").call("imageWithData:scale:", data, 3);
  c.setImage_(picture || symbolOf(item.kind === "text" ? "text.alignleft" : item.kind === "image" ? "photo" : "doc", 19).call("imageWithTintColor:renderingMode:", color("systemBlueColor"), 1));
  c.setImagePadding_(12); if (has(c, "setImageReservation:")) c.setImageReservation_(44); c.setContentInsets_([10, 16, 10, 16]); c.setBaseForegroundColor_(color("labelColor"));
  const b = cls("UIButton").call("buttonWithConfiguration:primaryAction:", c, cls("UIAction").call("actionWithTitle:image:identifier:handler:", "", null, null, press(i)));
  b.setContentHorizontalAlignment_(4); return b;
}
// The connection is kept as long as the list is open: over Tailscale a second one would take as long as the first.
function closeSheet(s, picked) {
  if (!s.open) return; s.open = false; if (list === s) list = null;
  attempt("list", () => s.under.call("dismissViewControllerAnimated:completion:", true, null)); after(0.6, () => attempt("list", () => s.window.setHidden_(true)));
  if (!picked && s.done) s.done(true, "list closed");
}
function watchSheet(s) {
  if (!s.open) return;
  if (attempt("list", () => !s.presented || !!s.under.presentedViewController()) && Date.now() - s.began < LISTED * 1000 && !isLocked()) return after(0.3, () => watchSheet(s)); closeSheet(s);
}
function pick(s, item) {
  if (!s.open || !s.base) return; const { base, done } = s; closeSheet(s, true); light.begin("arrow.down");
  const end = (ok, ...words) => { light.end(ok); tap(ok); if (done) done(ok, ...words); else log(...words); };
  fetch(base, "/ditto/raw/" + Number(item.id), item.kind === "text" ? 20 : 300, (code, data, response) => {
    if (code !== 200) return end(false, "not copied from the PC, code", code || "none");
    const name = attempt("name", () => decodeURIComponent(String(response.valueForHTTPHeaderField_("X-Filename") || ""))) || "", kind = String(response.valueForHTTPHeaderField_("X-Kind"));
    end(!!attempt("copying", () => { copyHere(kind, name, data); return true; }), kind, "copied from the PC");
  });
}
function copyHere(kind, name, data) {
  const b = board(); ownUntil = Date.now() + 1200;      // so that it is not sent back
  if (kind === "text") { last = textOf(data); b.setString_(last); }
  else {
    last = Number(data.length()) + "/" + data.call("hash"); const ending = (/\.([^.]+)$/.exec(name) || [])[1], type = kind === "image" ? "public.png" : String(attempt("type", () => cls("UTType").typeWithFilenameExtension_(ending).identifier()) || "public.data");
    if (kind === "image") b.call("setData:forPasteboardType:", data, type);
    else { const p = make("NSItemProvider", "initWithItem:typeIdentifier:", data, type); p.setSuggestedName_(name); b.setItemProviders_([p]); }
  }
  seen = Number(b.changeCount());
}
function showList() {
  if (list) return closeSheet(list);            // the same button closes it
  if (isLocked()) { log("the list of the PC is not shown while the phone is locked"); return tap(false); }
  const s = list = attempt("list", openSheet); if (!s) return tap(false);
  message(s, L.wait); after(0.05, () => { if (!s.open) return; attempt("list", () => s.under.call("presentViewController:animated:completion:", s.page, true, null)); s.presented = true; }); watchSheet(s);
  const base = String(pref("url") || "").trim().replace(/\/+$/, ""), far = address(pref("away")), no = (text, ...words) => { log(...words); message(s, text); };
  if (!String(pref("token") || "").trim() || !/^https?:\/\/[^\/\s]+$/.test(base)) return no(L.settings, "fill in the address of the PC and the token in the settings");
  const load = (from, done) => {
    s.base = from; s.done = done; if (!s.open) return done && done(true, "list closed");
    fetch(from, "/ditto/list?limit=" + (Number(pref("listed")) || 20), 15, (code, data) => {
      if (!s.open) return; const items = code === 200 && attempt("list", () => JSON.parse(textOf(data)).items);
      if (!items) return no(code === 404 ? L.old : code ? L.failed : L.away, "no list from the PC, code", code || "none");
      if (!items.length) return message(s, L.empty); s.items = items; attempt("list", () => fill(s, items.map((item, i) => row(s, item, i)))); log("list of the PC:", items.length, "things");
    });
  };
  if (!far) return load(base);
  atHome(base, home => home ? load(base) : home === null ? no(L.away, "at home, but the PC does not answer") : s.open && overTailscale(far, (ok, ...words) => { log(...words); if (!ok) message(s, L.away); }, done => load(far, done)));
}

function look() {
  if (!pref("auto")) return;
  const count = Number(board().changeCount());
  if (count === seen) return;
  if (Date.now() < ownUntil) { seen = count; return; }      // it came from the PC
  seen = count;
  sendCopied(false);
}

function sendNow() { if (stopSending()) return; seen = Number(board().changeCount()); sendCopied(true); }

// What was copied while sending was off is not sent afterwards.
function skipCurrent() { seen = Number(board().changeCount()); }

// A new style shows itself: sending, arrived, failed.
let wasStyle = style(), wasAuto = !!pref("auto");
function preview() { light.begin(); after(0.8, () => { light.end(true); after(1.5, () => { if (!active) light.fail(); }); }); }
onPrefs(() => {
  if (style() !== wasStyle) { wasStyle = style(); closeIsle(); if (isleBad) { isleBad = false; attempt("kept", () => kept().removeObjectForKey_("island")); } if (wasStyle) preview(); }
  const auto = !!pref("auto");
  if (auto && !wasAuto) skipCurrent();
  wasAuto = auto;
});
onSwitch(on => { if (on) { skipCurrent(); if (isKept()) giveBack(); } else { if (list) { const s = list; s.done = null; closeSheet(s); s.window.setHidden_(true); } readers.clear(); dropVpn(); closeIsle(); state = null; active = 0; jobs = []; emptying = false; if (ui) { dismiss(); ui.window.setHidden_(true); } } });
every(0.5, look);
// jinsb has onPost only where the script lives in SpringBoard without it.
if (typeof onPost === "function") { onPost(SEND_NOW, sendNow); onPost(SHOW_LIST, showList); onPost(OUTBOX, () => attempt("outbox", emptyOutbox)); every(600, () => attempt("outbox", emptyOutbox)); } else log("Send to PC does not work here: turn on Stay without jinsb");
if (isKept()) after(2, giveBackAtStart);      // SpringBoard ended before it was done
if (attempt("kept", () => kept().stringForKey_("island"))) { isleBad = true; log("SpringBoard ended just after the activity in the Dynamic Island: only the line is drawn. Choose the indicator again to try once more"); }
log("ready");
