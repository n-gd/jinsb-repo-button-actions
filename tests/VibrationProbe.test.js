const assert = require("assert"), { obj, load } = require("./fake.js");
const ANCHOR = "com.apple.accessibility.cache.alwaysshowvolume", KEY = "VibrationDisabled";
const data = buffer => obj("NSData", { length: () => buffer.length, buffer: () => buffer, "base64EncodedStringWithOptions:": () => buffer.toString("base64"),
  "subdataWithRange:": ([at, n]) => { assert(at >= 0 && at + n <= buffer.length); return data(buffer.subarray(at, at + n)); },
  "rangeOfData:options:range:": (what, o, [at, n]) => { assert(at + n <= buffer.length); const i = buffer.subarray(at, at + n).indexOf(what.buffer()); return i < 0 ? [9e18, 0] : [at + i, what.buffer().length]; } });
function phone(files, stored = {}) {
  const posted = [], taps = [], writes = [];
  const defaults = obj("defaults", { "objectForKey:": k => k in stored ? stored[k] : null, "setObject:forKey:": (v, k) => { stored[k] = v; writes.push([k, v]); }, synchronize: () => true });
  const w = load("com.ngd.vibrationprobe", { classes: {
    NSUserDefaults: { alloc: () => obj("new", { "initWithSuiteName:": d => { assert.equal(d, "com.apple.Accessibility"); return defaults; } }) },
    NSBundle: { "bundleWithPath:": () => obj("bundle", { load: () => true }) }, CNChangeNotifierDarwinWrapper: { new: () => obj("sender", { "postNotification:": n => posted.push(n) }) },
    NSData: { alloc: () => obj("new", { "initWithBase64EncodedString:options:": b => data(Buffer.from(b, "base64")) }), "dataWithContentsOfFile:options:error:": (p, o) => { assert.equal(o, 8); return data(files[p.split("/").pop()]); } },
    NSFileManager: { defaultManager: () => obj("files", { "contentsOfDirectoryAtPath:error:": d => d.startsWith("/System/Cryptexes") ? Object.keys(files) : null }) },
    UIImpactFeedbackGenerator: { alloc: () => obj("new", { "initWithStyle:": () => obj("tap", { impactOccurred: () => taps.push(1) }) }) } } });
  w.run();
  return { w, posted, taps, writes, stored, said: t => w.logs.some(l => l.includes(t)) };
}
const pad = n => Buffer.alloc(n, 120), REAL = "com.apple.accessibility.made.up.vibration.name";
const library = Buffer.concat([pad(5000), Buffer.from("\0" + KEY + "\0" + REAL + "\0other\0"), pad(1000), Buffer.from("\0" + ANCHOR + "\0"), pad(3000)]);
{ // the real name is found, in the second file, and used
  const p = phone({ "dyld_shared_cache_arm64e": pad(9000), "dyld_shared_cache_arm64e.01": library, "dyld_shared_cache_arm64e.symbols": library, "other": library });
  assert(p.said("looking in 2 files")); assert(p.said("FOUND: " + KEY + " | " + REAL)); assert.deepEqual(p.writes, []); assert.deepEqual(p.posted, []);
  p.w.set("off", true); assert.deepEqual(p.writes, [[KEY, 1]]); assert.deepEqual(p.posted, [REAL]); assert.equal(p.taps.length, 3); assert(p.said("is now 1 and told iOS with the real name"));
  p.w.set("off", true); assert.equal(p.writes.length, 1); p.w.set("off", false); assert.deepEqual(p.writes[1], [KEY, 0]);
}
{ // a name across the border of two pieces is still seen
  const big = Buffer.concat([pad(32 * 1024 * 1024 - 20), Buffer.from("\0" + ANCHOR + "\0" + REAL + "\0"), pad(100)]); assert(phone({ dyld_shared_cache_arm64e: big }).said("FOUND: " + REAL)); }
{ // not found: the usual patterns
  const p = phone({ dyld_shared_cache_arm64e: pad(100) }, { [KEY]: 1 }); assert(p.said("vibrations are off now")); assert(p.said("was not found")); p.w.set("off", false); assert.deepEqual(p.writes, [[KEY, 0]]); assert(p.posted.length > 3 && p.posted.every(n => n.startsWith("com.apple.accessibility."))); }
console.log("VibrationProbe passed");
