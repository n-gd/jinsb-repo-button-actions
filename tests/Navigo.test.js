const assert = require("assert"), { obj, load } = require("./fake.js");
// a record as the card gives it: date, time, which fields, then the fields
const SIZES = { 2: 8, 4: 8, 8: 16, 11: 16 }, bits = (v, n) => v.toString(2).padStart(n, "0");
function record(day, minutes, fields) { const days = Math.round((Date.UTC(...day) - Date.UTC(1997, 0, 1)) / 864e5); let s = bits(days, 14) + bits(minutes, 11) + bits(Object.keys(fields).reduce((a, i) => a + 2 ** i, 0), 28); for (const i in fields) s += bits(fields[i], SIZES[i]); s = s.padEnd(232, "0"); return s.match(/.{8}/g).map(b => parseInt(b, 2)); }
function phone({ active = true, navigo = true, closed = false } = {}) {
  const p = { sent: [], ended: 0, polling: false }, queue = obj("queue", { "isEqual:": q => q === queue }), kvc = { "_ivarDescription": () => "<NFHardwareManager: 0x12>:\nin NFHardwareManager:\n\t_queue (NSObject<OS_dispatch_queue>*): <secret 0x99>\n\t_type (unsigned long): 7", "setValue:forKey:": function (v, k) { if (closed) throw new Error("NSUnknownKeyException"); p[k] = v; }, "valueForKey:": k => p[k] };
  const data = b => obj("data", { "base64EncodedStringWithOptions:": () => Buffer.from(b).toString("base64") }, { b });
  const trips = [record([2027, 0, 2], 8 * 60 + 5, { 2: 0x31, 4: 3, 8: 0x2aa3 }), record([2027, 0, 1], 1439, { 2: 0x52, 4: 2, 8: 0x3455 }), record([2026, 11, 31], 600, { 2: 0x11, 4: 3, 11: 91 })];
  const session = obj("session", { ...kvc, isActive: () => active, startPolling: () => p.polling = true, endSession: () => { p.ended++; }, "connectTag:": () => true, "transceive:": d => { const c = [...Buffer.from(d.state.s, "base64")]; p.sent.push(Buffer.from(c).toString("hex"));
    if (c[1] === 0xa4) return data(navigo ? [1, 2, 0x90, 0] : [0x6a, 0x82]); if (c[4] !== 29) return data([0x6c, 29]); return data([...trips[c[2] - 1], 0x90, 0]); } }, { delegate: null });
  const classes = { NSOperationQueue: { mainQueue: () => obj("main", {}, { underlyingQueue: queue }) }, NSData: { alloc: () => obj("d", { "initWithBase64EncodedString:options:": s => obj("d", {}, { s }) }) },
    NFHardwareManager: { sharedHardwareManager: () => obj("m", { ...kvc, "startReaderSession:": f => { w.timers.push(f); return session; } }) }, NFSession: {} };
  const w = load("com.ngd.navigo", { classes }); p.w = w; p.card = () => session.state.delegate.call("readerSession:didDetectTags:", session, ["tag"]); p.log = () => w.logs.join("\n"); p.session = session;
  return p;
}
{ // the reader opens, the card's three trips are read
  const p = phone(); assert.equal(p.ended, 0); p.w.values.go = true; p.w.prefs(); const [start, timeout] = p.w.timers.splice(0); start(); p.w.timers.splice(0).forEach(f => f()); assert(p.polling, p.log()); assert(/RESULT reader: YES/.test(p.log())); p.card();
  assert.equal(p.sent[0], "00a40400083154" + "49432e49434100"); assert.deepEqual(p.sent.slice(1, 3), ["00b2014400", "00b201441d"]);
  assert(/a Navigo, 3 trips/.test(p.log()), p.log()); assert(/2027-01-02 08:05 Metro \(in\) Poissonnière/.test(p.log()), p.log()); assert(/2027-01-01 23:59 Train \/ RER \(out\) Val de Fontenay/.test(p.log()), p.log()); assert(/2026-12-31 10:00 Bus \(in\) no station line 91/.test(p.log()), p.log());
  assert.equal(p.ended, 1, "closed after the card"); timeout(); assert.equal(p.ended, 1);
}
{ // refused by nfcd: said, closed
  const p = phone({ active: false }); p.w.values.go = true; p.w.prefs(); p.w.timers.splice(0)[0](); p.w.timers.splice(0).forEach(f => f()); assert(/RESULT reader: NO/.test(p.log())); assert(!p.polling); assert.equal(p.ended, 1);
}
{ // no card, another card, switched off
  let p = phone(); p.w.values.go = true; p.w.prefs(); let t = p.w.timers.splice(0); t[0](); p.w.timers.splice(0).forEach(f => f()); t[1](); assert(/no card seen/.test(p.log())); assert.equal(p.ended, 1);
  p = phone({ navigo: false }); p.w.values.go = true; p.w.prefs(); p.w.timers.splice(0)[0](); p.w.timers.splice(0).forEach(f => f()); p.card(); assert(/not a Navigo/.test(p.log())); assert.equal(p.ended, 1);
  p = phone(); p.w.values.go = true; p.w.prefs(); p.w.turn(false); assert.equal(p.ended, 1);
}
{ // the answers cannot be received: nothing is started, and the log tells names, no values
  const p = phone({ closed: true }); p.w.values.go = true; p.w.prefs(); assert.equal(p.w.timers.length, 0); assert(/not known yet/.test(p.log())); assert(/variables: _queue \(NSObject<OS_dispatch_queue>\*\), _type \(unsigned long\)/.test(p.log()), p.log()); assert(!/secret/.test(p.log()));
}
console.log("Navigo passed");
