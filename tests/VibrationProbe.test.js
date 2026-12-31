const assert = require("assert"), { obj, load } = require("./fake.js");
let stored = { ReduceMotionEnabled: 1 };
const app = id => obj("SBApplication", { bundleIdentifier: () => id });
const w = load("com.ngd.vibrationprobe", { classes: {
  NSUserDefaults: { standardUserDefaults: () => obj("defaults", { "persistentDomainForName:": d => { assert.equal(d, "com.apple.Accessibility"); return { ...stored }; } }) },
  AXSettings: { _shortMethodDescription: () => "- (BOOL) a;\n- (void) setVibrationThing:(BOOL)x;\n" } } });
w.run();
const said = t => w.logs.some(l => l.includes(t));
assert(said("1 accessibility settings. About vibration: none yet")); assert(said("AXSettings: - (void) setVibrationThing:")); assert(said("AXTouchAndReachability is not there")); assert(said("can post: AXSettings"));
const front = id => { w.hooks["SpringBoard frontDisplayDidChange:"](null, () => {}, id && app(id)); w.run(); };
front("com.apple.Preferences"); stored.SomeVibrationKey = true; front("jinsb");
assert(said("CHANGED: SomeVibrationKey: undefined -> true"));
front("a.b"); assert.equal(w.logs.filter(l => l.includes("CHANGED")).length, 1);
const button = obj("button", { className: () => "CCUISomeModule" }), hook = w.hooks["CCUIToggleModule contentViewControllerForContext:"];
assert.equal(hook(button, () => "view"), "view"); hook(button, () => "view"); w.run();
assert.equal(w.logs.filter(l => l === "Control Center switch: CCUISomeModule").length, 1);
console.log("VibrationProbe passed");
