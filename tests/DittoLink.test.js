const assert = require("assert"), { obj, view, load } = require("./fake.js");
const TEXT = "public.utf8-plain-text", SELECTORS = ["string", "URL", "itemProviders", "dataForPasteboardType:"];
const UTIS = { "com.adobe.pdf": "pdf", "public.jpeg": "jpeg", "public.png": "png", "public.zip-archive": "zip", "public.vcard": "vcf", "public.plain-text": "txt", "com.apple.quicktime-movie": "mov" };
// The screen for the indicator. p.seen: what each step showed; p.island, p.clock: what SpringBoard has there
function screen(p) {
  p.screen = [0, 0, 402, 874]; p.inset = 62; p.seen = []; p.windows = []; p.button = [];
  const rect = { "convertRect:toView:": r => r };
  p.view = (kind, frame, known = {}, state = {}) => { const v = view(kind, { ...rect, window: () => p.windows[0] || true, isHidden: () => false, bounds: () => v.state.frame, ...known }, { alpha: 1, ...state }); v.state.frame = frame; return v; };
  p.time = (text, frame) => p.view("clock", frame, { text: () => text, });
  p.clock = [p.time("14:52", [50, 24, 42, 20])];
  p.island = (...frames) => frames.map(([f, radius]) => p.view("island", f, { layer: () => obj("layer", { cornerRadius: () => radius }) }));
  p.islands = [];
  const scene = obj("scene", { "isKindOfClass:": () => true, activationState: () => 0, session: () => obj("session", { role: () => "UIWindowSceneSessionRoleApplication" }) });
  const plain = name => ({ alloc: () => { const v = view(name, { bounds: () => v.state.frame }); return v; } });
  const ui = {
    UIApplication: { sharedApplication: () => obj("app", { connectedScenes: () => obj("set", { allObjects: () => [scene] }) }) }, UIWindowScene: {}, UIScreen: { mainScreen: () => obj("screen", { bounds: () => p.screen }) },
    UIWindow: { alloc: () => { const w = view("UIWindow", { "initWithWindowScene:": s => { w.state.scene = s; return w; }, windowScene: () => w.state.scene, safeAreaInsets: () => [p.inset, 0, 34, 0] }); w.state.hidden = true; p.windows.push(w); return w; } },
    UIViewController: { alloc: () => obj("new", { init: () => { const root = view("root", { bounds: () => p.screen }); p.root = p.root || root; return obj("page", { view: () => root }); } }) },
    UIView: { ...plain("UIView"), "beginAnimations:context:": () => {}, "setAnimationDuration:": () => {}, commitAnimations: () => {} }, UIImageView: plain("UIImageView"),
    UIButton: { "buttonWithType:": () => { const b = view("UIButton", { "addTarget:action:forControlEvents:": (o, sel, n) => { assert.equal(sel, "start"); assert.equal(n, 64); p.touched = () => o.start(); } }); p.button.push(b); return b; } },
    UIButtonConfiguration: { plainButtonConfiguration: () => { const b = obj("background"); return obj("configuration", { background: () => b }); } },
    UIColor: { "colorWithWhite:alpha:": (...c) => c, clearColor: () => "clear", whiteColor: () => "white", systemBlueColor: () => "blue", systemRedColor: () => "red", systemGrayColor: () => "gray", systemGreenColor: () => "green" }, UIImage: { "systemImageNamed:": n => n, "systemImageNamed:withConfiguration:": n => n }, UIFont: { "systemFontOfSize:weight:": n => "system " + n },
  };
  return ui;
}
// What the indicator shows now: { plate, text, symbol, rings }, each with its frame, or null if hidden
function shown(p) {
  if (!p.windows.length || p.windows[0].state.hidden) return null;
  const [plate, symbol, ...rings] = p.root.state.subviews, one = (v, more) => v.state.hidden ? null : { frame: v.state.frame, ...more };
  return { plate: one(plate, { color: plate.state.backgroundColor }), symbol: one(symbol, { image: symbol.state.image, tint: symbol.state.tintColor }),
    rings: rings.map(r => one(r, r.state.configuration && { color: r.state.configuration.background().state.strokeColor, radius: r.state.configuration.background().state.cornerRadius })).filter(Boolean) };
}
// Runs the timers one after the other and notes each new picture
function play(p) { const pictures = []; for (let i = 0; p.w.timers.length; i++) { assert(i < 900, "endless"); p.w.timers.shift()(); const s = JSON.stringify(shown(p)); if (s !== JSON.stringify(pictures.at(-1) ?? 0)) pictures.push(JSON.parse(s)); } return pictures; }
// The network. p.wifi: its name; p.there: which addresses answer; p.vpn: whether a VPN is on; p.runs: what was done with Tailscale
const HOME = "http://pc.local:2243", FAR = "http://100.64.0.1:2243";
// iOS's VPN settings. p.rules: what is saved, null = SpringBoard cannot see them; p.refuse: changes are not taken; p.history: each change
const rule = (action, more = {}) => obj("rule", { action: () => action, interfaceTypeMatch: () => more.on || 0, SSIDMatch: () => more.wifi || null });
const IGNORE = 4, listed = rules => rules && rules.map(r => r.action() + (r.SSIDMatch() ? "@" + r.SSIDMatch() : "")).join();
function onDemand(p, made) {
  Object.assign(p, { rules: undefined, demand: true, chosen: true, history: [] });
  const init = action => ({ alloc: () => obj("new", { init: () => rule(action) }) });
  return { NEOnDemandRuleConnect: init(1), NEOnDemandRuleDisconnect: init(2),
    NSKeyedArchiver: { "archivedDataWithRootObject:requiringSecureCoding:error:": list => obj("data", {}, { list }) }, NSKeyedUnarchiver: made("initForReadingFromData:error:", d => obj("reader", { "setRequiresSecureCoding:": () => {}, "decodeObjectForKey:": k => { assert.equal(k, "root"); return d.state.list; } })),
    NEConfigurationManager: made("init", () => { let all = []; return obj("manager", {
      "loadConfigurationsWithCompletionQueue:handler:": (q, told) => { assert.equal(q, "main"); let rules = p.rules, demand = p.demand;
        const vpn = obj("vpn", { onDemandRules: () => rules, isOnDemandEnabled: () => demand, isEnabled: () => p.chosen, "setOnDemandRules:": r => { rules = r; }, "setOnDemandEnabled:": d => { demand = d; } });
        all = p.rules === undefined ? [] : [obj("other", { VPN: () => null, application: () => "com.apple.x" }), obj("config", { VPN: () => vpn, application: () => "io.tailscale.ipn.ios" })]; told(); },
      "valueForKeyPath:": k => { assert.equal(k, "loadedConfigurations.@allValues"); return all; },
      "saveConfiguration:withCompletionQueue:handler:": (c, q, told) => { assert.equal(q, "main"); if (!p.refuse) { const v = c.VPN(); p.rules = v.onDemandRules(); p.demand = v.isOnDemandEnabled(); p.history.push(listed(p.rules));
        if (p.demand && p.rules && p.rules.length === 1 && !p.rules[0].SSIDMatch()) { if (p.rules[0].action() === 1) p.vpn = true; if (p.rules[0].action() === 2) p.vpn = false; } } told(); } }); }) };
}
function net(p) {
  Object.assign(p, { wifi: "Casa", vpn: false, pings: [], runs: [], kept: {}, ids: ["ConnectIntent", "DisconnectIntent", "GetStatusIntent"], cuts: [], pc: true }); p.there = url => p.pc && (url.startsWith(FAR) ? p.vpn : p.wifi === "Casa");
  const run = what => { p.runs.push(what); if (/disconnect|off$/i.test(what)) p.vpn = false; else p.vpn = true; };
  const made = (sel, f) => ({ alloc: () => obj("new", { [sel]: f }) });
  return { SBWiFiManager: { sharedInstance: () => obj("wifi", { currentNetworkName: () => p.wifi }) }, NSUserDefaults: made("initWithSuiteName:", () => obj("defaults", { "stringForKey:": k => p.kept[k] ?? null, "objectForKey:": k => p.kept[k] ?? null, "setObject:forKey:": (v, k) => { p.kept[k] = v; }, "removeObjectForKey:": k => { delete p.kept[k]; }, synchronize: () => true })),
    ...onDemand(p, made),
    LNMetadataProvider: { new: () => obj("provider", { "actionIdentifiersForBundleIdentifier:error:": b => { assert.equal(b, "io.tailscale.ipn.ios"); return p.ids; }, "actionForBundleIdentifier:andActionIdentifier:error:": (b, id) => obj("intent", { parameters: () => [], identifier: () => id }) }) },
    LNAction: made("initWithMetadata:bundleIdentifier:parameters:", intent => intent), WFLinkActionWorkflowRunnerClient: made("initWithLinkAction:bundleIdentifier:runSource:", a => obj("runner", { start: () => run(a.identifier()) })),
    VCVoiceShortcutClient: { standardClient: () => obj("client", { "accessibilityWorkflowsWithError:": () => p.cuts.map(n => obj("cut", { name: () => n, identifier: () => n })) }) }, WFAccessibilityWorkflowRunnerClient: made("initWithWorkflowIdentifier:", n => obj("runner", { start: () => run(n) })) };
}
// values: what each selector gives; asks: iOS puts its question before each read
function phone({ prefs = {}, status = 200, error = null, kept = {}, more = {} } = {}) {
  const p = { count: 5, types: [], values: {}, items: 1, read: [], sent: [], taps: [], asks: false, allowed: 0 };
  const board = obj("board", { changeCount: () => p.count, pasteboardTypes: () => p.types, numberOfItems: () => p.items });
  const request = url => { const r = { url, headers: {} }; const o = obj("request", { "setHTTPMethod:": m => { r.method = m; }, "setTimeoutInterval:": () => {},
    "setValue:forHTTPHeaderField:": (v, k) => { r.headers[k] = v; }, "setHTTPBody:": b => { r.body = b; } }); o.state.request = r; return o; };
  const classes = {
    UIPasteboard: { generalPasteboard: () => board },
    NSOperationQueue: { alloc: () => obj("new", { init: () => obj("queue", { "setMaxConcurrentOperationCount:": () => {}, "addOperation:": () => {} }) }), mainQueue: () => obj("queue", { underlyingQueue: () => "main" }) },
    NSInvocationOperation: { alloc: () => obj("new", { "initWithTarget:selector:object:": (target, sel, type) => { if (sel === "description") { let told = false; return obj("touch", { start: () => { told = true; }, isFinished: () => told }); } assert.equal(target.id, board.id); assert(SELECTORS.includes(sel), sel); p.read.push(sel); let asked = 0, done = !p.asks;
      p.answer = () => { done = true; }; return obj("operation", { isFinished: () => done && ++asked > 2, result: () => p.values[sel] ?? null }); } }) },
    SBUserNotificationAlert: {}, UTType: { "typeWithIdentifier:": t => t in UTIS ? obj("type", { preferredFilenameExtension: () => UTIS[t] }) : null },
    UINotificationFeedbackGenerator: { alloc: () => obj("new", { init: () => obj("tap", { "notificationOccurred:": n => p.taps.push(n) }) }) },
    NSURL: { "URLWithString:": u => u }, NSJSONSerialization: { "dataWithJSONObject:options:error:": o => JSON.stringify(o) }, NSMutableURLRequest: { "requestWithURL:": request },
    ...screen(p),
    NSURLSession: { sharedSession: () => obj("session", { "dataTaskWithRequest:": r => { const q = r.state.request, ping = q.url.endsWith("/ditto/stats"), lost = () => ping && !p.there(q.url); let slow = false; return obj("task", { resume: () => { assert(!ping || !q.headers.Authorization, "a token in a question"); (ping ? p.pings : p.sent).push(q); slow = !ping && !!p.slow; }, state: () => slow ? 0 : 3, cancel: () => { slow = false; if (!ping) p.stopped = (p.stopped || 0) + 1; },
      error: () => lost() ? obj("error") : error && obj("error", { localizedDescription: () => error }), response: () => error || lost() ? null : obj("response", { statusCode: () => ping ? 401 : status }) }); } }) },
    ...net(p), ...more }; Object.assign(p.kept, kept);
  const views = { get STUIStatusBar() { return p.vpn === null ? [] : [obj("bar", { currentData: () => obj("data", { vpnEntry: () => obj("entry", { isEnabled: () => p.vpn, boolValue: () => p.vpn }) }) })]; }, get STUIStatusBarStringView() { return p.clock; }, get SBSystemApertureContainerView() { return p.islands; } };
  p.w = load("com.ngd.dittolink", { classes, views, prefs: { url: "http://pc.local:2243/", token: "secret", ...prefs } });
  p.tick = () => { p.w.repeats.forEach(f => f()); p.w.run(); };
  p.put = (types, values) => { p.count++; p.types = types; p.values = values; };
  p.copy = (types, values) => { p.put(types, values); p.tick(); };
  p.text = t => p.copy([TEXT], { string: t });
  p.push = () => { p.w.posts["com.ngd.dittolink.send"](); p.w.run(); };
  p.texts = () => p.sent.map(r => JSON.parse(r.body).content);
  p.logged = s => p.w.logs.some(l => l.includes(s));
  return p;
}
// an alert of SpringBoard: true if iOS shows it
const alert = (p, source = "pasted", kind = "SBUserNotificationAlert") => { let shown = false;
  const item = obj(kind, { "isKindOfClass:": c => c.kind === kind, "valueForKey:": () => source, "_sendResponseAndCleanUp:": n => { assert.equal(n, 1); p.allowed++; p.answer(); } });
  p.w.hooks["SBAlertItemsController activateAlertItem:"](obj("alerts"), () => { shown = true; }, item); return shown; };
const ask = (p, text) => { p.asks = true; p.put([TEXT], { string: text }); p.w.repeats.forEach(f => f()); };      // copied, iOS's question comes next
const data = (size = 10) => obj("data", { length: () => size }), named = name => [obj("provider", { suggestedName: () => name })];
{ // a copied text is sent once, and nothing that was there before
  const p = phone(); p.tick(); assert.equal(p.sent.length, 0); p.text("héllo"); p.tick();
  assert.deepEqual(p.sent, [{ url: "http://pc.local:2243/ditto", method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer secret" }, body: JSON.stringify({ type: "text", content: "héllo" }) }]);
  assert(p.logged("text sent")); assert(!p.logged("héllo") && !p.logged("secret")); assert.deepEqual(p.taps, []); }
{ // phone numbers and links, with or without a text next to them; rich text stays text
  const p = phone(), url = u => obj("url", { absoluteString: () => u });
  p.text("0612345678"); p.copy(["public.url", TEXT], { string: "https://a.b/" }); p.copy(["public.url"], { URL: url("https://c.d/") }); p.copy(["public.url"], { URL: url("tel:+33612345678") });
  p.copy(["com.apple.notes.richtext", "public.rtf", TEXT], { string: "note" }); assert.deepEqual(p.texts(), ["0612345678", "https://a.b/", "https://c.d/", "+33612345678", "note"]); }
{ // passwords stay on the phone, also by hand
  const p = phone(); p.copy([TEXT, "org.nspasteboard.ConcealedType"], { string: "pw" }); p.push(); assert.equal(p.read.length, 0); assert.deepEqual(p.taps, [2]); }
{ // images and files go by themselves only if wanted, and are not even read before
  const p = phone(); p.copy(["public.jpeg"], { "dataForPasteboardType:": data() }); p.copy(["com.adobe.pdf"], { "dataForPasteboardType:": data() }); assert.equal(p.read.length, 0);
  p.w.set("images", true); const d = data(); p.copy(["public.jpeg"], { "dataForPasteboardType:": d }); assert.equal(p.sent[0].url, "http://pc.local:2243/ditto/file"); assert.equal(p.sent[0].body.id, d.id); assert.match(p.sent[0].headers["X-Filename"], /^iphone_\d+\.jpg$/);
  p.w.set("files", true); p.copy(["com.adobe.pdf"], { "dataForPasteboardType:": data(), itemProviders: named("Été 1") }); assert.equal(p.sent[1].headers["X-Filename"], encodeURIComponent("Été 1.pdf")); }
{ // by hand: everything, with a vibration
  const p = phone({ prefs: { auto: false } }), types = ["public.file-url", "public.url", "public.zip-archive"];
  p.copy(types, { itemProviders: named("a.zip"), "dataForPasteboardType:": data() }); assert.equal(p.sent.length, 0); p.push(); assert.equal(p.sent[0].headers["X-Filename"], "a.zip"); assert.deepEqual(p.taps, [0]);
  p.copy(["public.vcard"], { itemProviders: named("Léa"), "dataForPasteboardType:": data() }); p.push(); assert.equal(p.sent[1].headers["X-Filename"], encodeURIComponent("Léa.vcf"));
  p.copy(["public.file-url", "public.plain-text"], { itemProviders: named("todo.txt"), "dataForPasteboardType:": data() }); p.push(); assert.equal(p.sent[2].headers["X-Filename"], "todo.txt");
  p.put([TEXT], { string: "x" }); p.push(); assert.equal(p.sent.length, 4); p.items = 3; p.put(types, { "dataForPasteboardType:": data() }); p.push(); assert(p.logged("only the first of 3")); }
{ // by hand, and it does not work out
  const p = phone(); p.copy([], {}); p.push(); p.copy(["com.apple.secret"], {}); p.push(); p.copy(["com.apple.quicktime-movie"], { "dataForPasteboardType:": data(6e7) }); p.push(); p.copy(["com.adobe.pdf"], {}); p.push(); assert.equal(p.sent.length, 0); assert.deepEqual(p.taps, [2, 2, 2, 2]);
  const old = phone({ status: 404 }); old.copy(["com.adobe.pdf"], { "dataForPasteboardType:": data() }); old.push(); assert(old.logged("too old")); assert.deepEqual(old.taps, [2]); }
{ // switched off: nothing is sent, also not later
  const p = phone(); p.w.set("auto", false); p.text("private"); p.w.set("auto", true); p.tick(); assert.equal(p.sent.length, 0); p.text("new"); assert.equal(p.sent.length, 1);
  p.count++; p.w.turn(true); p.tick(); assert.equal(p.sent.length, 1); }
{ // iOS's question is answered for a read of ours, once, and the text goes out
  const p = phone(); assert.equal(alert(p), true); ask(p, "x"); assert.equal(alert(p, "other"), true); assert.equal(alert(p, "pasted", "SBAlertItem"), true); assert.equal(p.allowed, 0);
  assert.equal(alert(p), false); assert.equal(alert(p), true); p.w.run(); assert.equal(p.allowed, 1); assert.equal(p.sent.length, 1); assert.equal(alert(p), true); }
{ // a read that is over does not answer for another app, nor does the tweak with the setting off
  let p = phone(); p.text("x"); assert.equal(alert(p), true); p = phone({ prefs: { allow: false } }); ask(p, "x"); assert.equal(alert(p), true); p.answer(); p.w.run(); assert.equal(p.sent.length, 1); }
{ // the log says what went wrong
  let p = phone({ error: "App Transport Security" }); p.text("x"); assert(p.logged("App Transport Security")); p = phone({ status: 401 }); p.text("x"); assert(p.logged("401"));
  for (const prefs of [{ url: "" }, { token: "" }, { url: "pc.local" }]) { p = phone({ prefs }); p.text("x"); assert.equal(p.sent.length, 0); assert(p.logged("fill in")); } }
// ---- the indicator ----
const sendShown = (p, text = "x") => { p.put([TEXT], { string: text }); p.w.repeats.forEach(f => f()); return play(p); };
{ // behind the clock: blue, a check mark, gone; over everything, and touches go through
  const p = phone(), [nothing, sending, done, ...rest] = sendShown(p); assert.equal(nothing, null);
  assert.deepEqual(sending, { plate: { frame: [41, 22, 60, 24], color: "blue" }, symbol: { frame: [63, 26, 16, 16], image: "arrow.up", tint: "white" }, rings: [] });
  assert.equal(done.plate.color, "blue"); assert.equal(done.symbol.image, "checkmark"); assert.deepEqual(rest, [null]);
  assert.equal(p.windows.length, 2); assert(p.windows[1].state.hidden); assert.equal(p.windows[0].state.windowLevel, 1e9); assert.equal(p.windows[0].state.userInteractionEnabled, false); sendShown(p); assert.equal(p.windows.length, 2); assert(!p.logged("Error")); }
{ // it failed: red with a triangle; away from home only the first one vibrates
  const p = phone({ error: "offline" }), pictures = sendShown(p), last = pictures.at(-2); assert.equal(last.plate.color, "red"); assert.equal(last.symbol.image, "exclamationmark.triangle.fill"); assert.equal(pictures.at(-1), null);
  sendShown(p); assert.deepEqual(p.taps, [2]); }
{ // something that cannot be sent shows at once; nothing shows for a copy that is left out
  const p = phone(); p.copy([TEXT, "org.nspasteboard.ConcealedType"], { string: "pw" }); assert.equal(p.windows.length, 0); p.w.posts["com.ngd.dittolink.send"](); assert.equal(play(p)[0].plate.color, "red"); }
{ // the clock of 2nd, seconds and a date, on a phone with Display Zoom while music plays (iPhone 16, 320 points wide)
  const zoomed = light => { const p = phone({ prefs: { light } }); p.screen = [0, 0, 320, 693]; p.inset = 48; p.clock = [p.time("16:47:57\n01/01", [26, 7, 39, 28])]; p.islands = p.island([[101, 11, 190, 37], 18.5]); return p; };      // the island counts 393 points across, its window 320
  let p = zoomed("Behind the clock"), all = sendShown(p).filter(Boolean); assert.equal(all.length, 2); assert(p.logged("island from 82")); assert(!p.logged("not found"));
  for (const s of all) { const [x, , w, h] = s.plate.frame; assert(x >= 0 && x + w <= 80 && x <= 26 && x + w >= 65 && h >= 28, String(s.plate.frame)); }
  const [, done] = all, mark = done.symbol.frame; assert.equal(mark[0] + 8, done.plate.frame[0] + done.plate.frame[2] / 2);
  for (const s of sendShown(zoomed("Dot")).filter(Boolean)) assert(s.plate.frame[0] + 8 <= 80); for (const s of sendShown(zoomed("Symbol")).filter(Boolean)) assert(s.symbol.frame[0] + 16 <= 80);
  p = zoomed("Dynamic Island"); assert.deepEqual(sendShown(p)[1].rings.map(r => r.frame), [[78, 5, 162.5, 38]]);
  p = zoomed("Behind the clock"); p.clock = [p.time("16:47:57", [26, 7, 39, 28]), p.time("1.25 MB/s", [26, 7, 39, 28])]; p.clock[0].known.isHidden = () => true; sendShown(p); assert(!p.logged("not found")); }
{ // the phone is unlocked: iOS puts the same things back after an empty pasteboard. Nothing red, nothing sent twice
  const p = phone({ prefs: { files: true, images: true } }), reds = () => play(p).filter(s => s && s.plate && s.plate.color === "red").length, step = (types, values) => { p.put(types, values); p.w.repeats.forEach(f => f()); return reds(); };
  const png = obj("data", { length: () => 10 }); step([TEXT], { string: "a" }); assert.equal(step([], {}), 0); assert.equal(step([TEXT], { string: "a" }), 0); assert.equal(p.sent.length, 1);
  step([TEXT], { string: "a" }); assert.equal(p.sent.length, 2);      // copied again by the user
  step(["public.png"], { itemProviders: named("x"), "dataForPasteboardType:": png }); assert.equal(p.sent.length, 3); step([], {}); assert.equal(step(["public.png"], { itemProviders: named("x"), "dataForPasteboardType:": null }), 0);
  step([], {}); step(["public.png"], { itemProviders: named("x"), "dataForPasteboardType:": png }); assert.equal(p.sent.length, 3); step([], {}); step([TEXT], { string: "b" }); assert.equal(p.sent.length, 4);
  p.put([], {}); p.w.posts["com.ngd.dittolink.send"](); assert(reds() > 0); }      // asked for by hand: it says so
{ // dot and symbol beside the clock
  let p = phone({ prefs: { light: "Dot" } }), s = sendShown(p)[1]; assert.deepEqual(s, { plate: { frame: [97, 30, 8, 8], color: "blue" }, symbol: null, rings: [] });
  p = phone({ prefs: { light: "Symbol" } }); s = sendShown(p).filter(Boolean).map(x => [x.symbol.image, x.symbol.tint, x.plate]); assert.deepEqual(s, [["arrow.up", "blue", null], ["checkmark", "blue", null]]); }
{ // around the island as it is: wide with music, a circle beside it for a second activity, each window counted once
  const p = phone({ prefs: { light: "Dynamic Island" } }); p.islands = p.island([[76, 14, 250, 37], 18.5], [[76, 14, 250, 37], 18.5], [[334, 14, 37, 37], 18.5], [[0, 0, 402, 874], 0]);
  const s = sendShown(p)[1]; assert.equal(s.plate, null); assert.deepEqual(s.rings, [{ frame: [72, 10, 258, 45], color: "blue", radius: 22.5 }, { frame: [330, 10, 45, 45], color: "blue", radius: 22.5 }]);
  p.islands = p.island([[11, 14, 380, 160], 44]); assert.deepEqual(sendShown(p)[1].rings, [{ frame: [7, 10, 388, 168], color: "blue", radius: 48 }]);
  p.islands = []; assert.deepEqual(sendShown(p)[1].rings[0].frame, [134, 10, 134, 45]); }
{ // it follows while the island changes
  const p = phone({ prefs: { light: "Dynamic Island" } }); p.islands = p.island([[138, 14, 126, 37], 18.5]); p.put([TEXT], { string: "x" }); p.w.repeats.forEach(f => f());
  for (let i = 0; i < 400 && !(shown(p) && shown(p).rings.length); i++) p.w.timers.shift()(); p.islands = p.island([[76, 14, 250, 37], 18.5]); p.w.timers.shift()(); p.w.timers.shift()(); assert.equal(shown(p).rings[0].frame[2], 258); play(p); }
{ // no island, or the phone is turned: the clock's place instead. Full screen video hides the clock: the time is written anyway
  let p = phone({ prefs: { light: "Dynamic Island" } }); p.inset = 47; let s = sendShown(p)[1]; assert.equal(s.rings.length, 0); assert.equal(s.symbol.image, "arrow.up");
  p = phone({ prefs: { light: "Dynamic Island" } }); p.screen = [0, 0, 874, 402]; s = sendShown(p)[1]; assert.equal(s.rings.length, 0); assert(s.plate);
  p = phone(); p.clock = []; assert(sendShown(p)[1].plate); assert(p.logged("not found")); }
{ // off, or broken: things are sent all the same
  let p = phone({ prefs: { light: "Off" } }); sendShown(p); assert.equal(p.windows.length, 0); assert.equal(p.sent.length, 1);
  p = phone(); p.clock = [obj("strange")]; sendShown(p); assert.equal(p.sent.length, 1); assert(p.logged("indicator:")); assert.equal(shown(p), null); }
{ // a new style shows itself, other settings do not
  const p = phone(); p.w.values.images = true; p.w.prefs(); assert.equal(p.windows.length, 0); p.w.values.light = "Dot"; p.w.prefs(); const colors = play(p).filter(Boolean).map(s => s.plate && s.plate.color); assert(colors.includes("blue") && colors.includes("red")); assert.equal(p.sent.length, 0); assert.deepEqual(p.taps, []); }
// ---- away from home ----
const AWAY = { away: "100.64.0.1", home: "Casa" }, hosts = p => p.sent.map(r => r.url.replace("/ditto", ""));
// Copies a text. touch: whether the arrow is touched; the pictures of the indicator come back
function copyAway(p, { touch = true, text = "x" } = {}) {
  p.put([TEXT], { string: text }); p.w.repeats.forEach(f => f()); const pictures = []; let asked = 0;
  for (let i = 0; p.w.timers.length; i++) { assert(i < 3000, "endless"); p.w.timers.shift()(); const w = p.windows[1]; if (w && !w.state.hidden) { asked++; if (touch && asked === 3) p.touched(); } const s = shown(p); if (s && s.symbol) pictures.push(s.symbol.image); }
  return { asked: asked > 0, pictures: [...new Set(pictures)] };
}
{ // at home as before, and only after the PC has answered
  const p = phone({ prefs: AWAY }); assert(!copyAway(p).asked); assert.deepEqual(hosts(p), [HOME]); assert.equal(p.pings.length, 1); assert.deepEqual(p.runs, []);
  p.pc = false; const r = copyAway(p); assert(!r.asked); assert.deepEqual(r.pictures, ["arrow.up", "exclamationmark.triangle.fill"]); assert.equal(p.sent.length, 1); assert.deepEqual(p.runs, []); }
{ // no name in the settings: home is where the PC answers
  const p = phone({ prefs: { away: "100.64.0.1" } }); assert(!copyAway(p).asked); p.wifi = "Cafe"; assert(copyAway(p).asked); assert.deepEqual(hosts(p), [HOME, FAR]); }
{ // elsewhere: an arrow, a touch, Tailscale on, sent, Tailscale off
  const p = phone({ prefs: AWAY }); p.wifi = "Cafe"; const r = copyAway(p); assert(r.asked); assert.deepEqual(r.pictures, ["arrow.up", "checkmark"]); assert.deepEqual(hosts(p), [FAR]); assert.deepEqual(p.runs, ["ConnectIntent", "DisconnectIntent"]); assert.equal(p.vpn, false); assert.deepEqual(p.taps, [0]);
  assert(p.pings.every(q => q.url.startsWith(FAR))); const [x, y, w, h] = p.windows[1].state.frame; assert(x === 0 && y === 0 && w < 130 && h >= 44 && h < 70, [x, y, w, h].join()); assert(!p.logged("indicator: Error") && !p.logged("TypeError")); }
{ // not touched: nothing leaves the phone, Tailscale stays off
  const p = phone({ prefs: AWAY }); for (const wifi of ["Cafe", "", null]) { p.wifi = wifi; assert(copyAway(p, { touch: false }).asked); } assert.deepEqual(p.sent, []); assert.deepEqual(p.runs, []); assert(p.windows[1].state.hidden && p.windows[0].state.hidden); }
{ // a button asks nothing; the indicator can be off and still asks
  const p = phone({ prefs: { ...AWAY, auto: false } }); p.wifi = "Cafe"; p.put([TEXT], { string: "x" }); p.push(); assert.equal(p.windows[1].state.hidden, true); assert.deepEqual(hosts(p), [FAR]);
  const q = phone({ prefs: { ...AWAY, light: "Off" } }); q.wifi = "Cafe"; assert(copyAway(q).asked); assert.deepEqual(hosts(q), [FAR]); assert(q.windows[0].state.hidden); }
{ // a VPN that was on stays on
  const p = phone({ prefs: AWAY }); p.wifi = "Cafe"; p.vpn = true; copyAway(p); assert.deepEqual(hosts(p), [FAR]); assert.deepEqual(p.runs, []);
  p.pc = false; const r = copyAway(p); assert(r.pictures.includes("exclamationmark.triangle.fill")); assert.deepEqual(p.runs, []); assert.equal(p.sent.length, 1); }
{ // two shortcuts do it too; without any way it turns red and says what to do
  const p = phone({ prefs: AWAY }); p.wifi = "Cafe"; p.ids = []; p.cuts = ["Tailscale on", "Tailscale Off"]; copyAway(p); assert.deepEqual(p.runs, ["Tailscale on", "Tailscale Off"]); assert.deepEqual(hosts(p), [FAR]);
  p.cuts = ["Tailscale On"]; p.ids = ["ConnectIntent", "DisconnectIntent"]; p.runs = []; copyAway(p); assert.deepEqual(p.runs, ["Tailscale On"]); assert.equal(p.vpn, true); p.vpn = false; p.ids = []; p.sent.pop();      // Tailscale itself is not asked
  p.cuts = []; const r = copyAway(p); assert(r.pictures.includes("exclamationmark.triangle.fill")); assert(p.logged("make a shortcut named Tailscale On")); assert.equal(p.sent.length, 1); }
{ // the home Wi-Fi typed by hand, several names
  const p = phone({ prefs: { ...AWAY, home: "4G,  ca sa" } }); assert(!copyAway(p).asked); p.wifi = "Autre"; assert(copyAway(p, { touch: false }).asked); assert.deepEqual(hosts(p), [HOME]); }
{ // VPN On Demand keeps Tailscale off: red soon, and it is not asked to disconnect
  const p = phone({ prefs: AWAY }); p.wifi = "Cafe"; Object.defineProperty(p, "vpn", { get: () => false, set: () => {} }); const now = Date.now; let t = now(), from = t; Date.now = () => t += 200; const r = copyAway(p); Date.now = now;
  assert.deepEqual(r.pictures, ["arrow.up", "exclamationmark.triangle.fill"]); assert(p.logged("VPN On Demand")); assert.deepEqual(p.runs, ["ConnectIntent"]); }
{ // the PC is off: red, and Tailscale goes off again
  const p = phone({ prefs: AWAY }); p.wifi = "Cafe"; p.pc = false; const now = Date.now; let t = now(); Date.now = () => t += 200; const r = copyAway(p); Date.now = now;
  assert.deepEqual(r.pictures, ["arrow.up", "exclamationmark.triangle.fill"]); assert.deepEqual(p.runs, ["ConnectIntent", "DisconnectIntent"]); assert.deepEqual(p.sent, []); }
{ // VPN On Demand: its rules are put aside, and come back with everything in them; Tailscale and shortcuts are not asked
  for (const demand of [true, false]) {
    const p = phone({ prefs: AWAY }), mine = [rule(2, { wifi: ["Casa"] }), rule(IGNORE)]; p.wifi = "Cafe"; p.cuts = ["Tailscale On"]; p.rules = mine; p.demand = demand; const r = copyAway(p);
    assert.deepEqual(r.pictures, ["arrow.up", "checkmark"]); assert.deepEqual(hosts(p), [FAR]); assert.deepEqual(p.runs, []); assert.deepEqual(p.history, ["1", "2", "2@Casa,4"]); assert.equal(p.rules, mine); assert.equal(p.demand, demand); assert.equal(p.vpn, false); assert.deepEqual(p.kept, {});
    assert(!p.logged("Error") && !p.logged("no method") && !p.logged("Casa"), p.w.logs.join("\n")); copyAway(p, { text: "y" }); assert.equal(p.sent.length, 2); assert.equal(p.rules, mine); } }
{ // no rules at all before
  const p = phone({ prefs: AWAY }); p.wifi = "Cafe"; p.rules = null; p.demand = false; copyAway(p); assert.equal(p.sent.length, 1); assert.equal(p.rules, null); assert.equal(p.demand, false); assert.deepEqual(p.kept, {}); }
{ // the PC is off: the rules come back all the same
  const p = phone({ prefs: AWAY }), mine = [rule(IGNORE)]; p.wifi = "Cafe"; p.rules = mine; p.pc = false; const now = Date.now; let t = now(); Date.now = () => t += 200; const r = copyAway(p); Date.now = now;
  assert(r.pictures.includes("exclamationmark.triangle.fill")); assert.equal(p.rules, mine); assert.equal(p.vpn, false); assert.deepEqual(p.kept, {}); }
{ // iOS does not take the change, or another VPN is chosen: the other ways are used, the rules stay
  for (const way of ["refuse", "chosen"]) { const p = phone({ prefs: AWAY }), mine = [rule(IGNORE)]; p.wifi = "Cafe"; p.rules = mine; if (way === "refuse") p.refuse = true; else p.chosen = false; copyAway(p);
    assert.deepEqual(p.runs, ["ConnectIntent", "DisconnectIntent"]); assert.equal(p.sent.length, 1); assert.equal(p.rules, mine); assert.deepEqual(p.kept, {}); } }
{ // SpringBoard ends in the middle: the rules come back at the next start, unless they were changed since
  const p = phone({ prefs: AWAY }), mine = [rule(2, { wifi: ["Casa"] }), rule(IGNORE)]; p.wifi = "Cafe"; p.rules = mine; p.put([TEXT], { string: "x" }); p.w.repeats.forEach(f => f());
  for (let i = 0; !p.sent.length; i++) { assert(i < 500); p.w.timers.shift()(); const w = p.windows[1]; if (w && !w.state.hidden) p.touched(); } assert.equal(listed(p.rules), "1"); const { kept } = p; assert.equal(kept.on, "yes");
  const q = phone({ prefs: AWAY, kept }); q.rules = [rule(1)]; q.vpn = true; q.w.run(); assert.equal(listed(q.rules), "2@Casa,4"); assert.equal(q.vpn, false); assert.deepEqual(q.kept, {});
  const r = phone({ prefs: AWAY, kept: { on: "yes", rules: obj("data", {}, { list: mine }) } }); r.rules = [rule(IGNORE)]; r.w.run(); assert.equal(listed(r.rules), "4"); assert.deepEqual(r.kept, {});
  p.w.timers.length = 0; p.w.turn(false); assert.equal(p.rules, mine); p.w.turn(true); assert.deepEqual(p.kept, {}); assert.equal(p.rules, mine); }      // switched off in the middle
// SpringBoard's own activities in the island. p.isles: those registered, each with the pictures it showed
function real({ away = false, take = true, ...rest } = {}) {
  const isles = [], made = (sel, f) => ({ alloc: () => obj("new", { [sel]: f }) }), hosts = { "registerElement:": e => { const i = { ...e.state, open: true, seen: e.state.seen }; isles.push(i); return take ? obj("assertion", { "invalidateWithReason:": () => { assert(i.open); i.open = false; } }) : null; } };
  const p = phone({ prefs: { light: "Dynamic Island", ...(away ? AWAY : {}) }, ...rest, more: {
    SBLockScreenManager: { sharedInstance: () => obj("lock", { systemApertureCoordinator: () => obj("coordinator", hosts) }) }, UIImageSymbolConfiguration: { "configurationWithPointSize:weight:": n => n },
    SBUISystemApertureContentProvider: { alloc: () => obj("new", { init: () => obj("content") }) }, SBUISystemApertureCustomContentProvider: made("initWithView:", v => v),
    SBActivityProvidedContentElement: made("initWithIdentifier:contentProvider:", (name, content) => { assert.equal(name.elementIdentifier(), "com.ngd.dittolink.sending"); assert.equal(name.clientIdentifier(), "com.apple.springboard"); const seen = [], v = content.state.leadingContentViewProvider, set = v.known;
      set["setImage:"] = x => { v.state.image = x; seen.push(x); }; return obj("element", {}, { minimumSupportedLayoutMode: 3, seen, content }); }) } });
  return Object.assign(p, { isles });
}
{ // a real activity: one for each sending, gone afterwards, and nothing else is drawn
  const p = real(); assert(!p.logged("ended")); p.put([TEXT], { string: "x" }); p.w.repeats.forEach(f => f()); let drawn = 0; for (let i = 0; p.w.timers.length; i++) { assert(i < 900); p.w.timers.shift()(); const s = shown(p); if (s && (s.plate || s.symbol || s.rings.length)) drawn++; }
  assert.equal(drawn, 0); assert.equal(p.isles.length, 1); assert.deepEqual(p.isles[0].seen, ["arrow.up", "checkmark"]); assert(!p.isles[0].open); assert.equal(p.isles[0].minimumSupportedLayoutMode, 2); assert.equal(p.isles[0].content.state.minimalContentViewProvider.state.image, "checkmark"); assert.deepEqual(p.kept, {});
  p.text("y"); assert.equal(p.isles.length, 2); assert(p.isles.every(i => !i.open)); assert(!p.logged("Error") && !p.logged("no method"), p.w.logs.join("\n")); }
{ const p = real({ error: "offline" }); p.text("x"); assert.deepEqual(p.isles[0].seen, ["arrow.up", "exclamationmark.triangle.fill"]); assert(!p.isles[0].open); }
{ // away from home: the arrow on the clock asks, the island shows the sending
  const p = real({ away: true }); p.wifi = "Cafe"; assert(copyAway(p).asked); assert.equal(p.sent.length, 1); assert.equal(p.isles.length, 1); assert(!p.isles[0].open); }
{ // switched off in the middle; iOS does not take it; SpringBoard ended over it: then the line, until the indicator is chosen again
  let p = real(); p.put([TEXT], { string: "x" }); p.w.repeats.forEach(f => f()); while (!p.isles.length) p.w.timers.shift()(); p.w.turn(false); assert(!p.isles[0].open);
  p = real({ take: false }); assert.equal(sendShown(p)[1].rings.length, 1); assert(p.logged("not taken"));
  p = real({ kept: { island: "trying" } }); assert(p.logged("SpringBoard ended")); assert.equal(sendShown(p)[1].rings.length, 1); assert.equal(p.isles.length, 0); p.w.set("light", "Dot"); p.w.set("light", "Dynamic Island"); assert.equal(p.isles.length, 1); assert(!p.isles[0].open); assert.deepEqual(p.kept, {}); }
// The list of the PC. p.ask: presses the button; p.sheet: what it shows; p.touch(i): touches a row; p.reply: the PC's answers by path
function desk({ prefs = {}, lang = "fr-FR", locked = false, ...rest } = {}) {
  const made = (sel, f) => ({ alloc: () => obj("new", { [sel]: f }) }), sheets = [], calls = [], copied = []; let p = null, tasks = 0;
  const anchors = { topAnchor: 1, bottomAnchor: 1, leadingAnchor: 1, trailingAnchor: 1, widthAnchor: 1, heightAnchor: 1 }, sides = () => Object.fromEntries(Object.keys(anchors).map(a => [a, () => obj("anchor", { "constraintEqualToAnchor:constant:": () => obj("constraint"), "constraintEqualToConstant:": () => obj("constraint") })]));
  const plain = (kind, more = () => ({})) => ({ alloc: () => { const v = view(kind, { ...sides() }); Object.assign(v.known, more(v)); return v; } });
  const Page = { alloc: () => obj("new", { init: () => { const root = view("root", { ...sides(), bounds: () => p.screen }); p.root = p.root || root; const c = obj("page", { view: () => root, sheetPresentationController: () => obj("sheet"), presentedViewController: () => c.shown || null,
    "presentViewController:animated:completion:": x => { c.shown = x; sheets.push(c); }, "dismissViewControllerAnimated:completion:": () => { c.shown = null; } }); return c; } }) };
  const more = { UIViewController: Page, UILabel: plain("label"), UIScrollView: plain("scroll", () => ({ contentLayoutGuide: () => obj("guide", sides()), frameLayoutGuide: () => obj("guide", sides()) })),
    UIStackView: plain("rows", v => ({ "addArrangedSubview:": s => v.known["addSubview:"](s) })), UISheetPresentationControllerDetent: { mediumDetent: () => 1, largeDetent: () => 2 }, NSLocale: { preferredLanguages: () => [lang] },
    SBLockScreenManager: { sharedInstance: () => obj("lock", { isUILocked: () => p.locked }) }, UIFont: { "preferredFontForTextStyle:": n => n }, UIImageSymbolConfiguration: { "configurationWithPointSize:weight:": n => n },
    UIImage: { "systemImageNamed:": n => n, "systemImageNamed:withConfiguration:": n => obj("symbol", { "imageWithTintColor:renderingMode:": () => n }), "imageWithData:scale:": d => "picture " + d }, UIAction: { "actionWithTitle:image:identifier:handler:": (t, i, d, run) => run },
    NSMutableData: { data: () => { const d = obj("data", { "appendData:": x => { d.state.text += x; }, length: () => d.state.text.length }); d.state.text = ""; return d; } }, NSString: made("initWithData:encoding:", (d, n) => { assert.equal(n, 4); return d.state.text; }), NSData: made("initWithBase64EncodedString:options:", t => t),
    NSItemProvider: made("initWithItem:typeIdentifier:", (d, t) => obj("provider", {}, { text: d.state.text, type: t })), NSURLSessionConfiguration: { ephemeralSessionConfiguration: () => 1 } };
  p = phone({ prefs, ...rest, more }); p.locked = locked; const P = p.w.classes;
  P.UIColor = { ...P.UIColor, secondaryLabelColor: () => 1, labelColor: () => 1, systemBackgroundColor: () => 1 }; P.UTType = { ...P.UTType, "typeWithFilenameExtension:": e => obj("type", { identifier: () => ({ pdf: "com.adobe.pdf" })[e] || "dyn.x" }) };
  P.UIButtonConfiguration = { plainButtonConfiguration: () => obj("configuration", { background: () => obj("background") }) }; P.UIButton = { ...P.UIButton, "buttonWithConfiguration:primaryAction:": (c, run) => view("row", {}, { c: c.state, run }) };
  const board = P.UIPasteboard.generalPasteboard(), took = f => x => { copied.push(f(x)); p.count++; p.types = [TEXT]; p.values = { string: "from the PC" }; }; board.known["setString:"] = took(t => t); board.known["setItemProviders:"] = took(l => [l[0].state.suggestedName, l[0].state.type, l[0].state.text]); board.known["setData:forPasteboardType:"] = (d, t) => took(() => [t, d.state.text])();
  p.reply = { list: [200, JSON.stringify({ items: [{ id: 9, kind: "text", title: "bonjour", more: "la suite" }, { id: 8, kind: "image", title: "", more: "", width: 40, height: 30, thumb: "AAA" }, { id: 7, kind: "file", title: "Été 1.pdf", count: 1, size: 1234567 }, { id: 6, kind: "file", title: "a.txt", count: 3 }, { id: 5, kind: "image", title: "", more: "" }] })], raw: [200, "salut 👋", "text", ""] };
  P.NSURLSession = { ...P.NSURLSession, "sessionWithConfiguration:delegate:delegateQueue:": (c, told) => obj("session", { "dataTaskWithRequest:": r => { const id = ++tasks, q = r.state.request, a = p.reply[q.url.includes("/ditto/raw/") ? "raw" : "list"]; let gone = false;
    const task = obj("task", { taskIdentifier: () => id, cancel: () => { gone = true; }, response: () => a && obj("response", { statusCode: () => a[0], "valueForHTTPHeaderField:": k => k === "X-Kind" ? a[2] : a[3] }), resume: () => { calls.push(q); if (a === "never") return;
      p.w.timers.push(() => { if (gone) return; if (a) for (const part of [a[1].slice(0, 5), a[1].slice(5)]) told.call("URLSession:dataTask:didReceiveData:", 0, task, part); told.call("URLSession:task:didCompleteWithError:", 0, task, a ? null : obj("error")); }); } }); return task; } }) };
  const real = Date.now; p.clock2 = 1e12; p.run = (n = 40) => { Date.now = () => p.clock2; try { for (let i = 0; i < n && p.w.timers.length; i++) { p.clock2 += 50; p.w.timers.shift()(); } } finally { Date.now = real; } };
  p.ask = (n = 40) => { Date.now = () => p.clock2; try { p.w.posts["com.ngd.dittolink.history"](); } finally { Date.now = real; } p.run(n); };
  const find = v => v.kind === "rows" ? v : v.state.subviews.map(find).find(Boolean);
  p.sheet = () => { const s = sheets.at(-1); if (!s || !s.shown) return null; return find(s.shown.view()).state.subviews.map(v => v.kind === "label" ? v.state.text : [v.state.c.title, v.state.c.subtitle || "", v.state.c.image]); };
  p.touch = i => { const r = find(sheets.at(-1).shown.view()).state.subviews[i]; Date.now = () => p.clock2; try { r.state.run(); } finally { Date.now = real; } p.run(60); }; p.swipe = () => { sheets.at(-1).shown = null; p.run(60); };
  return Object.assign(p, { calls, copied, sheets });
}
{ // the list, then a text: copied here and not sent back
  const p = desk(); p.ask(); assert.deepEqual(p.sheet(), [["bonjour", "la suite", "text.alignleft"], ["Image", "40 × 30", "picture AAA"], ["Été 1.pdf", "1.2 Mo", "doc"], ["a.txt", "3 fichiers", "doc"], ["Image", "", "photo"]]);
  assert.deepEqual([p.calls[0].url, p.calls[0].headers.Authorization], [HOME + "/ditto/list?limit=20", "Bearer secret"]); p.touch(0); assert.equal(p.calls[1].url, HOME + "/ditto/raw/9"); assert.deepEqual(p.copied, ["salut 👋"]); assert.deepEqual(p.taps, [0]); assert.equal(p.sheet(), null);
  p.w.repeats[0](); p.w.run(); assert.equal(p.sent.length, 0); p.text("autre"); assert.equal(p.sent.length, 1); assert(!p.logged("salut") && !p.logged("bonjour") && !p.logged("secret")); assert(!p.logged("no method") && !p.logged("rror"), p.w.logs.join("\n")); }
{ // an image and a file with its name; in English
  const p = desk({ lang: "en-GB", prefs: { listed: "50" } }); p.ask(); assert(p.calls[0].url.endsWith("limit=50")); assert.equal(p.sheet()[2][1], "1.2 MB"); p.reply.raw = [200, "PNG", "image", ""]; p.touch(1); p.ask(); p.reply.raw = [200, "%PDF", "file", "%C3%89t%C3%A9%201.pdf"]; p.touch(2); assert.deepEqual(p.copied, [["public.png", "PNG"], ["Été 1.pdf", "com.adobe.pdf", "%PDF"]]); }
{ // closed by a swipe, by the same button, and when the phone is locked; not opened while it is
  const p = desk(); p.ask(); p.swipe(); p.ask(); assert.equal(p.sheets.length, 2); assert.equal(p.sheet().length, 5); p.ask(60); assert.equal(p.sheet(), null); p.ask(); p.locked = true; p.run(60); assert.equal(p.sheet(), null); assert(p.windows.every(w => w.state.hidden)); assert.equal(p.w.timers.length, 0);
  p.ask(); assert.equal(p.sheets.length, 3); assert.deepEqual(p.taps, [2]); assert.equal(p.copied.length, 0); }
{ // what can go wrong is said in the list
  const says = (reply, text, prefs) => { const p = desk({ prefs }); p.reply.list = reply; p.ask(60); const s = p.sheet(); assert.deepEqual(s, [text]); };
  says([404, "{}"], "Mets à jour le serveur sur le PC"); says([401, "{}"], "Le PC a refusé"); says(null, "Le PC ne répond pas"); says([200, '{"items":[]}'], "Rien dans Ditto"); says([200, "x"], "Le PC a refusé"); says(null, "Remplis l'adresse du PC et le jeton dans les réglages", { token: "" });
  const p = desk(); p.ask(); p.reply.raw = [410, "{}"]; p.touch(0); assert.equal(p.copied.length, 0); assert.deepEqual(p.taps, [2]); p.ask(); p.reply.raw = "never"; p.touch(0); p.run(400); assert.equal(p.copied.length, 0); assert.deepEqual(p.taps, [2, 2]); }
{ // away from home Tailscale stays for as long as the list is open, and goes afterwards
  for (const how of ["touch", "swipe"]) { const p = desk({ prefs: AWAY }); p.wifi = "Cafe"; p.ask(60); assert.equal(p.vpn, true); assert.equal(p.sheet().length, 5); assert(p.calls[0].url.startsWith(FAR)); if (how === "touch") p.touch(0); else p.swipe(); p.run(200); assert.equal(p.vpn, false); assert.equal(p.copied.length, how === "touch" ? 1 : 0); } }
{ const p = desk(); p.ask(); p.w.turn(false); assert.equal(p.sheet(), null); assert(p.windows.every(w => w.state.hidden)); }
{ // Send to PC again during a long sending stops it, and the indicator goes without red. Not in the first second, and not what has arrived
  const now = Date.now; let clock = 1e12; Date.now = () => clock; try {
    const p = phone(), file = () => p.put(["com.adobe.pdf"], { "dataForPasteboardType:": data() }), press = p.w.posts["com.ngd.dittolink.send"], some = n => { for (let i = 0; i < n && p.w.timers.length; i++) p.w.timers.shift()(); };
    p.slow = true; file(); press(); some(60); assert.equal(p.sent.length, 1); assert(shown(p)); clock += 5000; press(); assert.equal(p.stopped, 1); const seen = play(p).filter(Boolean); assert.deepEqual(seen.at(-1).symbol.image, "xmark"); assert(!JSON.stringify(seen).includes("exclamationmark")); assert(p.logged("stopped, the file was not sent")); assert.equal(shown(p), null); assert(!p.logged("not sent:")); assert.equal(p.sent.length, 1); assert.deepEqual(p.taps, [0]);
    p.slow = false; file(); press(); p.w.run(); assert.equal(p.sent.length, 2); clock += 5000; file(); press(); p.w.run(); assert.equal(p.sent.length, 3); assert.equal(p.stopped, 1);
    p.slow = true; file(); press(); some(60); file(); press(); some(60); assert.equal(p.sent.length, 5); assert.equal(p.stopped, 1); p.w.timers.length = 0; p.w.turn(false); p.slow = false; p.w.timers.length = 0; p.w.turn(true); clock += 5000; file(); press(); p.w.run(); assert.equal(p.sent.length, 6);
    const q = phone({ prefs: AWAY }); q.wifi = "Cafe"; q.pc = false; q.put([TEXT], { string: "x" }); q.w.posts["com.ngd.dittolink.send"](); for (let i = 0; i < 90; i++) q.w.timers.shift()(); clock += 5000; q.w.posts["com.ngd.dittolink.send"](); q.w.run(); assert(q.logged("stopped, the text was not sent")); assert.equal(q.vpn, false); assert.equal(q.sent.length, 0);
    const r = real(); r.slow = true; r.put([TEXT], { string: "x" }); r.w.posts["com.ngd.dittolink.send"](); for (let i = 0; i < 60; i++) r.w.timers.shift()(); clock += 5000; r.w.posts["com.ngd.dittolink.send"](); r.w.run(); assert.deepEqual(r.isles.map(i => i.seen), [["arrow.up", "xmark"]]); assert(!r.isles[0].open);      // the cross also in the real activity
  } finally { Date.now = now; } }
{ // files of other tweaks: sent at home only, without the indicator, and away only once they have arrived
  const box = { "b.jpg": data(), "a b.jpg": data(), ".x": data() }, folder = "/tmp/com.ngd.dittolink.outbox/", more = { NSData: { "dataWithContentsOfFile:": f => box[f.slice(folder.length)] }, NSFileManager: { defaultManager: () => obj("files", { temporaryDirectory: () => obj("url", { path: () => "/tmp" }), "contentsOfDirectoryAtPath:error:": () => Object.keys(box), "removeItemAtPath:error:": f => { assert(f.startsWith(folder)); delete box[f.slice(folder.length)]; } }) } };
  const go = p => { p.w.posts["com.ngd.dittolink.outbox"](); p.w.run(); }, away = phone({ prefs: AWAY, more }); away.wifi = "Cafe"; go(away); assert.equal(away.sent.length, 0); assert.equal(Object.keys(box).length, 3); const bad = phone({ more, status: 500 }); go(bad); assert.equal(bad.sent.length, 1); assert.equal(Object.keys(box).length, 3);
  const p = phone({ more }); go(p); assert.deepEqual(p.sent.map(r => r.headers["X-Filename"]), ["a%20b.jpg", "b.jpg"]); assert.deepEqual(Object.keys(box), [".x"]); assert.equal(p.windows.length, 0); assert.deepEqual(p.taps, []); go(p); assert.equal(p.sent.length, 2); box["c.jpg"] = data(); p.w.repeats.at(-1)(); p.w.run(); assert.equal(p.sent.length, 3); }
console.log("DittoLink passed");
