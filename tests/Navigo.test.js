const assert = require("assert"), { obj, load } = require("./fake.js");
// a record as the card gives it: date, time, which fields, then the fields
const SIZES = { 2: 8, 4: 8, 8: 16, 11: 16 }, bits = (v, n) => v.toString(2).padStart(n, "0");
function record(day, minutes, fields) { const days = Math.round((Date.UTC(...day) - Date.UTC(1997, 0, 1)) / 864e5); let s = bits(days, 14) + bits(minutes, 11) + bits(Object.keys(fields).reduce((a, i) => a + 2 ** i, 0), 28); for (const i in fields) s += bits(fields[i], SIZES[i]); s = s.padEnd(232, "0"); return s.match(/.{8}/g).map(b => parseInt(b, 2)); }
function phone({ active = 0, navigo = "a0000004040125" } = {}) {      // active: how often it is asked before it has started
  const p = { sent: [], ended: 0, polling: false }; let asked = 0;
  const data = b => obj("data", { "base64EncodedStringWithOptions:": () => Buffer.from(b).toString("base64") }, { b });
  const trips = [record([2027, 0, 2], 8 * 60 + 5, { 2: 0x31, 4: 3, 8: 0x2aa3 }), record([2027, 0, 1], 1439, { 2: 0x52, 4: 2, 8: 0x3455 }), record([2026, 11, 31], 600, { 2: 0x11, 4: 3, 11: 91 })];
  const session = obj("session", { isActive: () => asked++ >= active, didEnd: () => false, startPolling: () => p.polling = true, endSession: () => { p.ended++; }, "connectTag:": () => true, "transceive:": d => { const c = [...Buffer.from(d.state.s, "base64")]; p.sent.push(Buffer.from(c).toString("hex"));
    if (c[1] === 0xa4) return data(navigo && p.sent[p.sent.length - 1].slice(10).startsWith(navigo) ? [1, 2, 0x90, 0] : [0x6a, 0x82]); if (navigo === null) return data([0x69, 0x85]); if (navigo === "" && c[0] !== 0x94) return data([0x6e, 0]); if (c[4] !== 29) return data([0x6c, 29]); return data([...trips[c[2] - 1], 0x90, 0]); } }, { delegate: null, state: 1 });
  const classes = { NSData: { alloc: () => obj("d", { "initWithBase64EncodedString:options:": s => obj("d", {}, { s }) }) },
    NFHardwareManager: { sharedHardwareManager: () => obj("m", { getHwSupport: () => 2, "startReaderSession:": f => { f(); return session; } }) } };
  const w = load("com.ngd.navigo", { classes }); p.w = w; p.card = () => session.state.delegate.call("readerSession:didDetectTags:", session, [obj("tag", {}, { type: 4, technology: 2 })]); p.log = () => w.logs.join("\n"); p.session = session;
  return p;
}
const open = p => { p.w.values.go = true; p.w.prefs(); let n = 0; while (p.w.timers.length && !p.polling && n++ < 40) p.w.timers.shift()(); return p; };
{ // the reader opens after a moment, the card's three trips are read
  const p = phone({ active: 3 }); assert.equal(p.ended, 0); open(p); assert(p.polling, p.log()); assert(/RESULT reader: YES/.test(p.log())); p.card();
  assert.equal(p.sent[0], "00a4040009a0000004040125090100"); assert.deepEqual(p.sent.slice(1, 3), ["00b2014400", "00b201441d"]);
  assert(/a Navigo, 3 trips/.test(p.log()), p.log()); assert(/2027-01-02 08:05 Metro \(in\) Poissonnière/.test(p.log()), p.log()); assert(/2027-01-01 23:59 Train \/ RER \(out\) Val de Fontenay/.test(p.log()), p.log()); assert(/2026-12-31 10:00 Bus \(in\) no station line 91/.test(p.log()), p.log());
  assert.equal(p.ended, 1, "closed after the card"); p.w.run(); assert.equal(p.ended, 1);
}
{ // refused by nfcd: said, closed. The reason of iOS too, when it gives one
  let p = open(phone({ active: 999 })); assert(/RESULT reader: NO.*state 1 ended false hardware 2/.test(p.log()), p.log()); assert(!p.polling); assert.equal(p.ended, 1);
  p = phone({ active: 999 }); p.w.values.go = true; p.w.prefs(); p.session.state.delegate.call("readerSessionDidEndUnexpectedly:reason:", p.session, "Not entitled"); assert(/iOS closed the reader: Not entitled/.test(p.log())); p.w.run(); assert.equal(p.ended, 1);
}
{ // no card, another card, switched off
  let p = open(phone()); p.w.run(); assert(/no card seen/.test(p.log())); assert.equal(p.ended, 1);
  p = open(phone({ navigo: null })); p.card(); assert(/not as a Navigo: Navigo 6a82, 1TIC.ICA 6a82.*no name 94 6985/.test(p.log())); assert.equal(p.ended, 1);
  for (const navigo of ["315449432e494341", ""]) { p = open(phone({ navigo })); p.card(); assert(/a Navigo, 3 trips/.test(p.log()), p.log()); }      // the older cards
  p = open(phone()); p.w.turn(false); assert.equal(p.ended, 1);
}
console.log("Navigo passed");
