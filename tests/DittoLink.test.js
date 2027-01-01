const assert = require("assert"), { obj, load } = require("./fake.js");
const TEXT = "public.utf8-plain-text", SELECTORS = ["string", "URL", "itemProviders", "dataForPasteboardType:"];
const UTIS = { "com.adobe.pdf": "pdf", "public.jpeg": "jpeg", "public.png": "png", "public.zip-archive": "zip", "public.vcard": "vcf", "public.plain-text": "txt", "com.apple.quicktime-movie": "mov" };
// values: what each selector gives; asks: iOS puts its question before each read
function phone({ prefs = {}, status = 200, error = null } = {}) {
  const p = { count: 5, types: [], values: {}, items: 1, read: [], sent: [], taps: [], asks: false, allowed: 0 };
  const board = obj("board", { changeCount: () => p.count, pasteboardTypes: () => p.types, numberOfItems: () => p.items });
  const request = url => { const r = { url, headers: {} }; const o = obj("request", { "setHTTPMethod:": m => { r.method = m; }, "setTimeoutInterval:": () => {},
    "setValue:forHTTPHeaderField:": (v, k) => { r.headers[k] = v; }, "setHTTPBody:": b => { r.body = b; } }); o.state.request = r; return o; };
  const classes = {
    UIPasteboard: { generalPasteboard: () => board },
    NSOperationQueue: { alloc: () => obj("new", { init: () => obj("queue", { "setMaxConcurrentOperationCount:": () => {}, "addOperation:": () => {} }) }) },
    NSInvocationOperation: { alloc: () => obj("new", { "initWithTarget:selector:object:": (target, sel, type) => { assert.equal(target.id, board.id); assert(SELECTORS.includes(sel), sel); p.read.push(sel); let asked = 0, done = !p.asks;
      p.answer = () => { done = true; }; return obj("operation", { isFinished: () => done && ++asked > 2, result: () => p.values[sel] ?? null }); } }) },
    SBUserNotificationAlert: {}, UTType: { "typeWithIdentifier:": t => t in UTIS ? obj("type", { preferredFilenameExtension: () => UTIS[t] }) : null },
    UINotificationFeedbackGenerator: { alloc: () => obj("new", { init: () => obj("tap", { "notificationOccurred:": n => p.taps.push(n) }) }) },
    NSURL: { "URLWithString:": u => u }, NSJSONSerialization: { "dataWithJSONObject:options:error:": o => JSON.stringify(o) }, NSMutableURLRequest: { "requestWithURL:": request },
    NSURLSession: { sharedSession: () => obj("session", { "dataTaskWithRequest:": r => obj("task", { resume: () => p.sent.push(r.state.request), state: () => 3,
      error: () => error && obj("error", { localizedDescription: () => error }), response: () => error ? null : obj("response", { statusCode: () => status }) }) }) } };
  p.w = load("com.ngd.dittolink", { classes, prefs: { url: "http://pc.local:2243/", token: "secret", ...prefs } });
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
console.log("DittoLink passed");
