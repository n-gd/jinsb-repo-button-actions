const assert = require("assert"), { obj, load } = require("./fake.js");
const KEY = "VibrationDisabled", CACHE = "com.apple.accessibility.cache.VibrationDisabled", CHANGED = "com.apple.accessibility.vibration.disabled";
function phone(stored = {}, classKit = true) {
  const posted = [], taps = [];
  const defaults = obj("defaults", { "objectForKey:": k => k in stored ? stored[k] : null, "setObject:forKey:": (v, k) => { assert.equal(k, KEY); stored[k] = v; }, synchronize: () => true });
  const classes = { NSUserDefaults: { alloc: () => obj("new", { "initWithSuiteName:": d => { assert.equal(d, "com.apple.Accessibility"); return defaults; } }), standardUserDefaults: () => obj("standard", { "persistentDomainForName:": () => ({ ...stored }) }) },
    NSBundle: { "bundleWithPath:": () => obj("bundle", { load: () => true }) }, CNChangeNotifierDarwinWrapper: { new: () => obj("sender", { "postNotification:": n => posted.push(n) }) },
    UIImpactFeedbackGenerator: { alloc: () => obj("new", { "initWithStyle:": () => obj("tap", { impactOccurred: () => taps.push(1) }) }) } };
  if (classKit) classes.CLSDarwinNotificationCenter = { defaultCenter: () => obj("center", { "postNotificationName:": n => posted.push(n) }) };
  const w = load("com.ngd.vibrationprobe", { classes }); w.run();
  const front = id => { w.hooks["SpringBoard frontDisplayDidChange:"](null, () => {}, id && obj("app", { bundleIdentifier: () => id })); w.run(); };
  return { w, posted, taps, stored, front, said: t => w.logs.some(l => l.includes(t)) };
}
const p = phone();
assert.deepEqual([p.posted, p.taps, p.stored], [[], [], {}]);                 // nothing changes by itself
p.w.set("off", true);
assert.equal(p.stored[KEY], true); assert.equal(p.taps.length, 3); assert(p.said("stored is 1, 2 ways"));
assert(p.posted.lastIndexOf(CACHE) < p.posted.indexOf(CHANGED));              // the old value is forgotten before it is read again
p.w.set("off", true); assert.equal(p.taps.length, 3);
p.w.set("off", false); assert.equal(p.stored[KEY], false); assert.equal(p.taps.length, 6);
p.posted.length = 0; p.front("com.apple.Preferences"); p.stored[KEY] = true; p.front("jinsb");
assert(p.said("CHANGED in Settings: three taps. You should feel nothing")); assert.equal(p.taps.length, 9); assert.deepEqual(p.posted, []); assert.equal(p.stored[KEY], true);      // the change in Settings stays
p.front("com.apple.Preferences"); p.front("jinsb"); assert.equal(p.taps.length, 9);
const one = phone({ [KEY]: 1 }, false); assert(one.said("vibrations are off now")); one.w.set("off", true); assert.deepEqual(one.posted.slice(0, 2), [CACHE, CHANGED]);      // moved by hand: iOS is told again, even if the value is the same
console.log("VibrationProbe passed");
