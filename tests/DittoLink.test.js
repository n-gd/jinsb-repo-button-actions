const assert = require("assert"), { obj, load } = require("./fake.js");
function phone({ prefs = {}, status = 200, error = null } = {}) {
  const p = { count: 5, types: [], content: null, sent: [] };
  const board = obj("board", { changeCount: () => p.count, pasteboardTypes: () => p.types });
  const request = url => { const r = { url, headers: {} }; const o = obj("request", { "setHTTPMethod:": m => { r.method = m; }, "setTimeoutInterval:": () => {},
    "setValue:forHTTPHeaderField:": (v, k) => { r.headers[k] = v; }, "setHTTPBody:": b => { r.body = JSON.parse(b); } }); o.state.request = r; return o; };
  const classes = {
    UIPasteboard: { generalPasteboard: () => board },
    NSOperationQueue: { alloc: () => obj("new", { init: () => obj("queue", { "setMaxConcurrentOperationCount:": () => {}, "addOperation:": op => op.start() }) }) },
    NSInvocationOperation: { alloc: () => obj("new", { "initWithTarget:selector:object:": (target, sel) => { assert.equal(target.id, board.id); assert(["string", "dataForPasteboardType:"].includes(sel)); let asked = 0, result;
      return obj("operation", { start: () => { result = p.content; }, isFinished: () => ++asked > 2, result: () => result }); } }) },
    NSURL: { "URLWithString:": u => u }, NSJSONSerialization: { "dataWithJSONObject:options:error:": o => JSON.stringify(o) }, NSMutableURLRequest: { "requestWithURL:": request },
    NSURLSession: { sharedSession: () => obj("session", { "dataTaskWithRequest:": r => obj("task", { resume: () => p.sent.push(r.state.request), state: () => 3,
      error: () => error && obj("error", { localizedDescription: () => error }), response: () => error ? null : obj("response", { statusCode: () => status }) }) }) } };
  p.w = load("com.ngd.dittolink", { classes, prefs: { url: "http://pc.local:2243/", token: "secret", ...prefs } });
  p.tick = () => { p.w.repeats.forEach(f => f()); p.w.run(); };
  p.copy = (content, ...types) => { p.count++; p.types = types.length ? types : ["public.utf8-plain-text"]; p.content = content; p.tick(); };
  return p;
}
const image = obj("data", { length: () => 10, "base64EncodedStringWithOptions:": () => "QUJD" });
{ // a copied text is sent once, and nothing that was there before
  const p = phone(); p.tick(); assert.equal(p.sent.length, 0);
  p.copy("héllo"); p.tick();
  assert.deepEqual(p.sent, [{ url: "http://pc.local:2243/ditto", method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer secret" }, body: { type: "text", content: "héllo" } }]);
  assert(p.w.logs.includes("text sent")); assert(!p.w.logs.join().includes("héllo") && !p.w.logs.join().includes("secret")); }
{ // passwords stay on the phone
  const p = phone(); p.copy("pw", "public.utf8-plain-text", "org.nspasteboard.ConcealedType"); assert.equal(p.sent.length, 0); }
{ // images only if wanted
  const p = phone(); p.copy(image, "public.jpeg"); assert.equal(p.sent.length, 0);
  p.w.set("images", true); p.copy(image, "public.jpeg"); assert.equal(p.sent[0].body.type, "image"); assert.match(p.sent[0].body.filename, /\.jpg$/); }
{ // switched off: nothing is sent, also not later
  const p = phone(); p.w.set("auto", false); p.copy("private"); p.w.set("auto", true); p.tick(); assert.equal(p.sent.length, 0); p.copy("new"); assert.equal(p.sent.length, 1);
  p.count++; p.w.turn(true); p.tick(); assert.equal(p.sent.length, 1); }
{ // the log says what went wrong
  let p = phone({ error: "App Transport Security" }); p.copy("x"); assert(p.w.logs.some(l => l.includes("App Transport Security")));
  p = phone({ status: 401 }); p.copy("x"); assert(p.w.logs.some(l => l.includes("401")));
  for (const prefs of [{ url: "" }, { token: "" }, { url: "pc.local" }]) { p = phone({ prefs }); p.copy("x"); assert.equal(p.sent.length, 0); assert(p.w.logs.some(l => l.startsWith("fill in"))); } }
console.log("DittoLink passed");
