// DittoLink for jinsb, iOS 27. Sends what is copied on the iPhone to the Ditto server on a PC (server/ditto).
//
// The script lives in SpringBoard, so nothing slow may run on its main thread. An operation queue reads the pasteboard
// and NSURLSession sends. A script cannot pass a block, so it looks from time to time whether they are done.

const MAX_TEXT = 1000000, MAX_DATA = 50000000;          // a copied file passes through SpringBoard's memory
const SEND_NOW = "com.ngd.dittolink.send";              // posted by the action "Send to PC" of Boutons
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
const STEP = 0.1, SHORTEST = 3, DONE = 7, FAILED = 20, ASK = 60;      // in steps: a text is sent too fast to be seen otherwise
const STYLES = ["Behind the clock", "Dot", "Symbol", "Dynamic Island"];
const ISLAND = "SBSystemApertureContainerView", CLOCK = "STUIStatusBarStringView";
const color = name => cls("UIColor")[name](), round = n => Math.round(n * 2) / 2;
let ui = null, state = null, result = null, active = 0, steps = 0, ticking = false, clock = null, told = "";
const style = () => STYLES.includes(String(pref("light"))) ? String(pref("light")) : null;
// Nothing that goes wrong here may keep something from being sent.
function safely(fn) { try { return fn(); } catch (e) { log("indicator:", String(e)); state = null; if (ui) try { ui.window.setHidden_(true); ui.touch.setHidden_(true); } catch (again) { } } }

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
  const plate = add(make("UIView")), text = add(make("UILabel")), symbol = add(make("UIImageView"));
  symbol.setContentMode_(1);
  // A button's background takes its outline as a UIColor. A layer wants a CGColor, which a script must not pass.
  // The window above lets every touch through. This one is only as large as the question and takes them.
  const touch = cls("UIWindow").alloc().initWithWindowScene_(scene), under = cls("UIViewController").alloc().init();
  touch.setWindowLevel_(1000000001); touch.setRootViewController_(under); touch.setBackgroundColor_(color("clearColor")); touch.setHidden_(true); whenGone(touch, "setHidden:", 1);
  under.view().setBackgroundColor_(cls("UIColor").call("colorWithWhite:alpha:", 1, 0.01));      // what is quite clear gets no touch
  return { window, root, touch, under, plate, text, symbol, rings: [0, 1].map(() => add(cls("UIButton").buttonWithType_(0))), at: {} };
}
function move(name, view, frame, radius) {      // only what has changed is sent
  const key = frame ? frame.map(round).join() + "/" + round(radius || 0) : "";
  if (ui.at[name] === key) return false;
  ui.at[name] = key; view.setHidden_(!frame); if (frame) view.setFrame_(frame.map(round)); return true;
}
function fade(alpha, seconds) {
  const V = cls("UIView"); V.call("beginAnimations:context:", null, null); V.setAnimationDuration_(seconds); ui.root.setAlpha_(alpha); V.commitAnimations();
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
    const seen = seenIn(view); if (seen || !found) found = { frame: r, text, font: view.font(), styled: text.includes("\n") ? view.attributedText() : null };
    if (seen) break;
  }
  if (found) return found;
  const now = new Date(), two = n => String(n).padStart(2, "0");      // hidden, for example by a full screen video
  return { frame: [width * 0.165 - 21, hasIsland() ? 21 * zoom(width) : 12, 42, 20], text: two(now.getHours()) + ":" + two(now.getMinutes()), font: null };
}
// With Display Zoom everything is smaller, in points, than the phone's own size.
const zoom = width => width < 375 ? width / 393 : 1;
const hasIsland = () => { const [, , w, h] = ui.root.bounds().map(Number); return Number(ui.window.safeAreaInsets()[0]) > 0.1355 * Math.min(w, h); };
// Every part of the island with its corner radius: it grows with music, and a second activity makes a circle beside it.
function islands(width) {
  const found = [], keys = new Set();
  for (const view of views(ISLAND)) {
    if (!seenIn(view)) continue;
    const r = onScreen(view), key = r.map(Math.round).join();
    if (r[2] < 30 || r[3] < 30 || r[2] > width || r[3] > 400 || r[1] < 0 || r[1] > 90 || keys.has(key)) continue;
    keys.add(key); const radius = Number(view.layer().cornerRadius()); found.push({ frame: r, radius: radius > 4 ? Math.min(radius, r[3] / 2) : Math.min(44, r[3] / 2) });
  }
  if (found.length) return found.slice(0, 2);
  const z = zoom(width);
  return [{ frame: [width / 2 - 63 * z, (width > 400 && width < 430 || width > 435 ? 14 : 11) * z, 126 * z, 37 * z], radius: 18.5 * z }];      // at rest: the hole of the camera
}
function outline(button, radius) {
  const c = cls("UIButtonConfiguration").plainButtonConfiguration(), b = c.background();
  c.setCornerStyle_(-1); b.setCornerRadius_(radius); b.setBackgroundColor_(color("clearColor")); b.setStrokeColor_(color(state === "failed" ? "systemRedColor" : "systemBlueColor")); b.setStrokeWidth_(3); button.setConfiguration_(c);
}

// A button needs an object that it can tell. An operation is one, and it remembers that it was started.
function takeTouches() {
  const told = cls("NSInvocationOperation").alloc().call("initWithTarget:selector:object:", ui.window, "description", null), button = cls("UIButton").buttonWithType_(0), page = ui.under.view();
  if (ui.button) ui.button.removeFromSuperview();
  ui.button = button; ui.told = told; button.call("addTarget:action:forControlEvents:", told, "start", 64); page.addSubview_(button); ui.touched = "";
}
function place() {
  const [, , width, height] = ui.root.bounds().map(Number), turned = width > height; let how = state === "ask" ? STYLES[0] : style();
  if (how === "Dynamic Island" && (turned || !hasIsland())) how = "Behind the clock";
  if (!clock || steps % 5 === 0) clock = turned ? { frame: [width / 2 - 21, 6, 42, 20], text: "", font: null } : findClock(width);
  if (clock.edge === undefined) clock.edge = !turned && hasIsland() ? Math.min(...islands(width).map(p => p.frame[0]).filter(left => left > clock.frame[0] + clock.frame[2] - 2), Infinity) - 3 : Infinity;      // nothing goes past it
  const [x, y, w, h] = clock.frame, middle = y + h / 2, tint = color(state === "failed" ? "systemRedColor" : "systemBlueColor");
  const picture = state === "done" ? "checkmark" : state === "failed" ? "exclamationmark.triangle.fill" : state === "ask" ? "arrow.up" : how === "Symbol" ? "arrow.up" : null;
  const parts = how === "Dynamic Island" ? islands(width) : [];

  const look = [how, state, clock.text].join();
  if (ui.look !== look) {
    ui.look = look; ui.at = {}; ui.plate.setBackgroundColor_(tint); ui.symbol.setTintColor_(how === "Symbol" ? tint : color("whiteColor"));
    if (picture) ui.symbol.setImage_(cls("UIImage").systemImageNamed_(picture));
    ui.text.setFont_(clock.font || cls("UIFont").call("systemFontOfSize:weight:", 17, 0.3)); ui.text.setNumberOfLines_(2); ui.text.setTextAlignment_(1);
    if (clock.styled) ui.text.setAttributedText_(clock.styled); else ui.text.setText_(clock.text);
    ui.text.setTextColor_(color("whiteColor"));
    ui.text.setFrame_([0, 0, 300, 80]); ui.text.sizeToFit();      // it never gets wider than it was
  }
  // While something is sent the clock is written on the pill. A mark takes the clock's place, so the pill is no larger with it.
  const pill = how === "Behind the clock", size = ui.text.bounds().map(Number), wide = clock.text ? size[2] : 16, start = x + w / 2 - wide / 2;
  const pad = start + wide + 9 > clock.edge ? 6 : 9, tall = Math.max(24, clock.text ? size[3] + 4 : 0), left = Math.min(start, clock.edge - pad - wide);
  const plate = pill ? [left - pad, middle - tall / 2, wide + 2 * pad, tall] : how === "Dot" ? [Math.min(x + w + 5, clock.edge - 8), middle - 4, 8, 8] : null;
  if (move("plate", ui.plate, plate, plate && plate[3] / 2) && plate) ui.plate.layer().setCornerRadius_(plate[3] / 2);
  move("text", ui.text, pill && clock.text && !picture ? [left, middle - size[3] / 2, wide, size[3]] : null);
  move("symbol", ui.symbol, pill && picture ? [left + wide / 2 - 8, middle - 8, 16, 16] : how === "Symbol" ? [Math.min(x + w + 4, clock.edge - 16), middle - 8, 16, 16] : null);
  ui.rings.forEach((ring, i) => { const p = parts[i], f = p && p.frame; if (move("ring" + i, ring, f ? [f[0] - 4, f[1] - 4, f[2] + 8, f[3] + 8] : null, p && p.radius) && p) outline(ring, p.radius + 4); });
  if (state === "ask") {
    const from = turned ? x - 20 : 0, area = [from, 0, Math.min(x + w + 20, clock.edge) - from, Math.max(44, y + h + 14)].map(round), key = area.join();
    if (ui.touched !== key) { ui.touched = key; ui.touch.setFrame_(area); ui.button.setFrame_([0, 0, area[2], area[3]]); ui.touch.setHidden_(false); }
  }
  if (told !== how) { told = how; log("indicator:", how + ", clock", clock.frame.map(Math.round).join(" ") + (clock.font ? "" : " (not found)"), "island", parts.map(p => p.frame.map(Math.round).join(" ")).join(" + ") || (clock.edge < width ? "from " + Math.round(clock.edge + 3) : "-")); }
}
function enter(next) { if (next === "ask") takeTouches(); else dismiss(); state = next; steps = 0; fade(1, 0.08); place(); }
let question = null;                           // what a touch starts
function dismiss() { question = null; if (ui) ui.touch.setHidden_(true); }
function leave() { dismiss(); state = null; fade(0, 0.12); after(0.15, () => { if (!state) ui.window.setHidden_(true); }); }
function tick() {
  ticking = false; if (!state) return;
  safely(() => {
    steps++;
    if (state === "ask") {
      const run = question;
      if (ui.told.isFinished()) { leave(); if (run) after(0, run); }
      else if (steps >= ASK) { log("not touched, not sent"); leave(); } else place();
    } else if (state === "sending" && result !== null && steps >= SHORTEST) { const ok = result; result = null; enter(ok ? "done" : "failed"); }
    else if (state !== "sending" && steps >= (state === "done" ? DONE : FAILED)) {
      if (active > 0) enter("sending"); else leave();
    } else { if (state === "sending" && steps % 3 === 0) fade(steps % 6 ? 0.45 : 1, 0.28); place(); }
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
  begin() { active++; if (state !== "sending") showLight("sending"); },
  end(ok) { active = Math.max(0, active - 1); if (state === "sending") result = result === false ? false : ok; else if (!ok) showLight("failed"); },
  fail() { showLight("failed"); },
  ask(run) { showLight("ask"); if (state === "ask") question = run; },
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
// Sends data to the server. `byHand`: the user asked for it and feels how it went.
function upload(path, headers, data, seconds, what, byHand) {
  const base = String(pref("url") || "").trim().replace(/\/+$/, ""), far = address(pref("away")), job = { path, headers, data, seconds, what };
  const begin = byHand => { light.begin(); return (ok, ...words) => { log(...words); light.end(ok); if (byHand || !ok && !failing) tap(ok); failing = !ok; }; };
  if (!far) return deliver(job, base, begin(byHand));
  const fromAway = byHand => { const end = begin(byHand); overTailscale(far, end, done => deliver(job, far, done)); };
  atHome(base, (home, name) => {
    if (home) { const end = begin(byHand); deliver(job, base, (ok, ...words) => { if (ok) remember(name); end(ok, ...words); }); }
    else if (byHand) fromAway(true);
    else { log("away from home: touch the arrow on the clock to send the", what); light.ask(() => fromAway(true)); }
  });
}

// ---- away from home ----
// There the PC is reached over Tailscale, which is connected for this and put back afterwards. A network that only looks
// like the one at home never gets anything: it is known by its name, or the PC has to answer there first, without the token.
const TAILSCALE = "io.tailscale.ipn.ios", CONNECTING = 20, LINGER = 3, MANUAL = ["Tailscale On", "Tailscale Off"];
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
let store = null;
const notes = () => store = store || make("NSUserDefaults", "initWithSuiteName:", "com.ngd.dittolink");      // kept on the phone
const homes = () => { const typed = String(pref("home") || "").split(",").map(s => s.trim()).filter(Boolean); return typed.length ? typed : [attempt("home", () => notes().call("stringForKey:", "home"))].filter(Boolean).map(String); };
function remember(name) { if (name && !homes().length) attempt("home", () => { notes().call("setObject:forKey:", name, "home"); log("this Wi-Fi is remembered as the one at home"); }); }
function atHome(base, then) {
  const name = wifiName(), known = homes();
  if (name && known.length) return then(known.includes(name), name);
  answers(base, 1.5, ok => then(ok, name));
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
function turnTailscale(on) {
  const name = MANUAL[on ? 0 : 1];
  if (attempt("shortcut", () => runShortcut(name))) return true;
  if (attempt("Tailscale", () => { const o = tailscaleOffers(); return runOffer(o.provider, on ? o.on : o.off, on); })) return true;
  log("Tailscale cannot be turned", on ? "on" : "off", "from here: make a shortcut named", name, "with Tailscale's action in it"); return false;
}
let riders = 0, ours = false;                 // ours: it was off before
function overTailscale(far, end, go) {
  riders++;
  const done = (ok, ...words) => {
    end(ok, ...words); riders--;
    after(LINGER, () => { if (!riders && ours) { ours = false; turnTailscale(false); } });
  };
  const began = Date.now(), connect = () => {
    if (!turnTailscale(true)) return done(false, "not sent: Tailscale is off");
    ours = true;
    const wait = () => answers(far, 2, ok => {
      const s = (Date.now() - began) / 1000;
      if (ok) { log("the PC answers over Tailscale after", s.toFixed(1), "s"); return go(done); }
      if (s > CONNECTING) return done(false, "not sent: the PC does not answer over Tailscale. VPN:", vpnIsOn() === null ? "unknown" : vpnIsOn() ? "on" : "off");
      after(0.3, wait);
    });
    after(0.5, wait);
  };
  const on = vpnIsOn();
  if (on === false && !ours) return connect();
  answers(far, ours ? 5 : 3, ok => ok ? go(done) : on && !ours ? done(false, "not sent: a VPN is on, but the PC does not answer there") : connect());
}

function deliver({ path, headers, data, seconds, what }, base, end) {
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
  task.resume();
  waitFor(() => Number(task.call("state")) === 3, seconds, "sending", () => {
    const error = task.error(), response = task.response(), code = response ? Number(response.statusCode()) : 0;
    if (error) end(false, "not sent:", String(error.localizedDescription()));
    else if (code === 404) end(false, "the server on the PC is too old for this, update it");
    else end(code === 200, what, code === 200 ? "sent" : "refused by the PC, code " + code);
  }, () => end(false, "not sent"));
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

function look() {
  if (!pref("auto")) return;
  const count = Number(board().changeCount());
  if (count === seen) return;
  seen = count;
  sendCopied(false);
}

function sendNow() { seen = Number(board().changeCount()); sendCopied(true); }

// What was copied while sending was off is not sent afterwards.
function skipCurrent() { seen = Number(board().changeCount()); }

// A new style shows itself: sending, arrived, failed.
let wasStyle = style(), wasAuto = !!pref("auto");
function preview() { light.begin(); after(0.8, () => { light.end(true); after(1.5, () => { if (!active) light.fail(); }); }); }
onPrefs(() => {
  if (style() !== wasStyle) { wasStyle = style(); if (wasStyle) preview(); }
  const auto = !!pref("auto");
  if (auto && !wasAuto) skipCurrent();
  wasAuto = auto;
});
onSwitch(on => { if (on) skipCurrent(); else { state = null; active = 0; if (ui) { dismiss(); ui.window.setHidden_(true); } } });
every(0.5, look);
// jinsb has onPost only where the script lives in SpringBoard without it.
if (typeof onPost === "function") onPost(SEND_NOW, sendNow); else log("Send to PC does not work here: turn on Stay without jinsb");
if (address(pref("away"))) after(2, () => attempt("Tailscale", tailscaleOffers));
log("ready");
