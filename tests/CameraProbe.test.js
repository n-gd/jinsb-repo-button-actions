const assert = require("assert"), { obj, load } = require("./fake.js");
const store = { CAMUserPreferenceCaptureDevice: 0, SharedLibraryLastLocation: "SECRET", CAMResetDate: "SECRET", Hint: 1 };
const named = (kind, state) => obj(kind, {}, state);
let asked = 0;
const classes = {
  LNMetadataProvider: { new: () => obj("provider", { "enumsForBundleIdentifier:error:": () => [named("enum", { identifier: "Device", cases: [named("case", { identifier: "back" }), named("case", { identifier: "front" })] })],
    "actionIdentifiersForBundleIdentifier:error:": () => ["StartCaptureIntent"], "actionForBundleIdentifier:andActionIdentifier:error:": () => named("action", { parameters: [named("p", { name: "device", isOptional: true })] }) }) },
  NSBundle: { "bundleWithPath:": () => obj("bundle", { load: () => { classes.CAMURLConfigurationRequest = request; classes.CAMUserPreferences = { "respondsToSelector:": () => true, "instancesRespondToSelector:": () => true }; } }) },
  NSUserDefaults: { standardUserDefaults: () => obj("defaults", { "persistentDomainForName:": () => ({ ...store }) }) },
  AXElement: { "respondsToSelector:": () => true, primaryApp: () => named("app", { visibleElements: [named("e", { label: "0,5" })] }) },
};
const request = { alloc: () => obj("new", { "initWithQueryDictionary:": q => q.capturedevice === "front" ? named("r", { requestedCaptureDevice: 1, requestedCaptureMode: 0 }) : q.capturedevice === "backsuperwide" ? named("r", { requestedCaptureDevice: 5, requestedCaptureMode: 0 }) : named("r", { requestedCaptureDevice: 0, requestedCaptureMode: 0 }) }) };
const w = load("com.ngd.cameraprobe", { classes }), all = () => w.logs.join("\n"); w.run();
assert(all().includes("INTENT StartCaptureIntent: device?")); assert(all().includes("CHOICE Device: back, front")); assert(all().includes("front = 1/0, backsuperwide = 5/0")); assert(all().includes("CaptureDevice = 0"));
const go = id => { w.hooks["SpringBoard frontDisplayDidChange:"]({}, () => {}, id && obj("display", { bundleIdentifier: () => id })); w.run(); };
go("com.apple.camera"); assert(all().includes("SCREEN visibleElements: 1 0,5"));
store.CAMUserPreferenceCaptureDevice = 5; store.SharedLibraryLastLocation = "SECRET2"; go(null);
assert(all().includes("CHANGED: CAMUserPreferenceCaptureDevice 0 -> 5")); assert(all().includes("CHANGED: SharedLibraryLastLocation")); assert(!all().includes("SECRET")); assert(!all().includes("failed"), all());
{ const e = load("com.ngd.cameraprobe", { classes: { NSBundle: { "bundleWithPath:": () => null }, NSUserDefaults: classes.NSUserDefaults } }); e.run(); assert(!e.logs.join().includes("failed"), e.logs.join("\n")); }
console.log("CameraProbe passed");
