const assert = require("assert"), { obj, load } = require("./fake.js");
const RAW = "https://gist.githubusercontent.com/moi/abc123/raw/battery.json";
// p.sources: what iOS's power service was given; p.asked: the addresses read; p.gist: what is there, null = no answer
function phone({ prefs = {}, code = 0 } = {}) {
  const p = { declared: [], sources: [], asked: [], lit: true, now: 1.8e12, loaded: false, steps: 2 }, real = Date.now;
  p.put = (level, charging = false, age = 0) => { p.gist = JSON.stringify({ level, charging, time: Math.floor(p.now / 1000) - age }); }; p.put(76);
  const Source = { alloc: () => obj("new", { init: () => { const s = { open: false, levels: [] }, o = obj("source", { publish: () => { Object.assign(s, o.state, { open: !code }); s.levels.push(Math.trunc(o.state.chargeLevel * 100)); return code; }, invalidate: () => { s.open = false; } }); p.sources.push(s); return o; } }) };
  const classes = { SBBacklightController: { sharedInstanceForMainDisplay: () => obj("light", { screenIsOn: () => p.lit }) }, get CUPowerSource() { return p.loaded ? Source : undefined; }, NSURL: { "URLWithString:": u => u }, NSData: {}, UTType: { "_typeWithBluetoothProductID:vendorID:": (n, v) => { assert.equal(v, 76); return p.declared.includes(n) ? obj("type", { isDeclared: () => true }) : null; } },
    NSBundle: { "bundleWithPath:": path => { assert(path.endsWith("/CoreUtils.framework")); return obj("bundle", { load: () => { p.loaded = true; } }); } }, NSString: { alloc: () => obj("new", { "initWithData:encoding:": (d, n) => { assert.equal(n, 4); return d.state.text; } }) },
    NSOperationQueue: { alloc: () => obj("new", { init: () => obj("queue", { "addOperation:": o => p.asked.push(o.state.url) }) }) },
    NSInvocationOperation: { alloc: () => obj("new", { "initWithTarget:selector:object:": (c, sel, url) => { assert.equal(c.kind, "NSData"); assert.equal(sel, "dataWithContentsOfURL:"); let n = 0; return obj("operation", { isFinished: () => ++n > p.steps, result: () => p.gist === null ? null : obj("data", {}, { text: p.gist }) }, { url }); } }) } };
  const lazy = new Proxy({}, { ownKeys: () => Object.keys(classes), getOwnPropertyDescriptor: (t, k) => ({ enumerable: true, configurable: true, value: classes[k] }), get: (t, k) => classes[k] });
  p.w = load("com.ngd.pcbattery", { classes: lazy, prefs: { url: RAW, ...prefs } });
  p.at = run => { Date.now = () => p.now; try { run(); } finally { Date.now = real; } };
  p.pass = (seconds = 121) => { p.now += seconds * 1000; p.at(() => { p.w.repeats.forEach(f => f()); p.w.run(); }); };
  p.count = s => p.w.logs.filter(l => l.includes(s)).length; return p;
}
{ // every two minutes, only while the screen is on; every level arrives as it is
  const p = phone(); p.pass(); assert.match(p.asked[0], /^https:\/\/gist\.githubusercontent\.com\/moi\/abc123\/raw\/battery\.json\?t=\d+$/); const s = p.sources[0];
  assert.deepEqual([s.type, s.transportType, s.accessoryCategory, s.name, s.maxCapacity, s.charging, s.state, s.open], ["Accessory Source", "Bluetooth", "Keyboard", "PC", 100, false, "Battery Power", true]);
  p.pass(60); assert.equal(p.asked.length, 1); p.lit = false; p.pass(); assert.equal(p.asked.length, 1); p.lit = true; p.put(100, true); p.pass(2); assert.deepEqual([s.charging, s.state, s.chargeLevel], [true, "AC Power", 1]);
  s.levels.length = 0; const all = [...Array(101).keys()]; for (const n of all) { p.put(n); p.pass(); } assert.deepEqual(s.levels, all); assert.equal(p.sources.length, 1); assert.equal(p.count("Batteries widget"), 1); assert.equal(p.count("rror"), 0); }
{ // settings: at once, never two of them; the page of the Gist is understood
  const p = phone({ prefs: { url: "https://gist.github.com/moi/abc123" } }); p.pass(); assert(p.asked[0].startsWith(RAW)); p.w.set("icon", "Mouse"); p.w.set("name", "Tour"); p.pass(2); assert.deepEqual(p.sources.map(s => s.open), [false, true]); assert.deepEqual([p.sources[1].accessoryCategory, p.sources[1].name], ["Mouse", "Tour"]);
  p.w.set("url", ""); p.pass(2); assert(!p.sources[1].open); p.pass(); assert.equal(p.asked.length, 2); assert.equal(p.count("put the address"), 1); }
{ // a computer needs the app that declares its type; without it the category gives a keyboard
  const p = phone(); p.pass(); assert.deepEqual([p.sources[0].vendorID, p.sources[0].productID, p.sources[0].accessoryCategory], [76, 64101, "Keyboard"]); assert.equal(p.count("install the app"), 1); p.declared = [64101, 64103]; p.pass(); p.pass(); assert.equal(p.count("as MacBook"), 1);
  p.w.set("icon", "PC tower"); p.pass(2); assert.equal(p.sources[1].productID, 64103); assert.equal(p.count("as PC tower"), 1); p.w.set("icon", "Speaker"); p.pass(2); assert.deepEqual([p.sources[2].vendorID, p.sources[2].accessoryCategory], [undefined, "Speaker"]);
  const app = require("fs").readFileSync(require("path").join(__dirname, "../app/build.py"), "utf8"), script = require("fs").readFileSync(require("path").join(__dirname, "../tweaks/PCBattery/tweak.js"), "utf8");      // the same numbers in both
  const numbers = (text, line) => text.match(line)[0].match(/\b641\d\d\b/g); assert.deepEqual(numbers(app, /^ICONS = .*$/m), numbers(script, /COMPUTERS = .*$/m)); }
{ // no network: what is shown stays, and is asked again soon. The PC is off: it goes, or stays without the bolt if wanted
  const p = phone(); p.put(50, true); p.pass(); const s = p.sources[0]; p.gist = null; p.pass(); p.pass(21); assert.equal(p.asked.length, 3); assert(s.open); assert.equal(p.count("no answer"), 1); p.pass(2700); assert(!s.open); assert.equal(p.count("taken away"), 1);
  p.put(40, true, 3000); p.pass(); assert.equal(p.sources.length, 1); p.w.set("keep", true); p.pass(2); assert.deepEqual([p.sources[1].open, p.sources[1].charging, p.sources[1].levels[0]], [true, false, 40]); p.w.set("keep", false); p.pass(2); assert(!p.sources[1].open);
  p.put(41); p.pass(); assert(p.sources[2].open); p.w.turn(false); assert(!p.sources[2].open); p.w.turn(true); p.pass(2); assert(p.sources[3].open); }
{ // switched off while it is read, and GitHub that never answers
  let p = phone(); p.now += 1e6; p.at(() => p.w.repeats.forEach(f => f())); assert.equal(p.asked.length, 1); p.w.turn(false); assert.equal(p.sources.length, 0);
  p = phone(); p.steps = 1e9; p.pass(); assert.equal(p.sources.length, 0); assert.equal(p.count("no answer"), 1); }
{ // something else at the address, iOS's refusal: said once
  for (const text of ["404: Not Found", "{}", "null", '{"level":300,"time":1}']) { const p = phone(); p.gist = text; p.pass(); p.pass(); assert.equal(p.sources.length, 0); assert.equal(p.count("no battery at this address"), 1, text); }
  const p = phone({ code: -536870207 }); p.pass(); p.pass(); assert(!p.sources.some(s => s.open)); assert.equal(p.count("did not take it"), 1); }
console.log("PCBattery passed");
