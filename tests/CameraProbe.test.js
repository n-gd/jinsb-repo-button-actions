const assert = require("assert"), { obj, load } = require("./fake.js");
const store = { CAMUserPreferenceCaptureDevice: 0, SharedLibraryLastLocation: "SECRET", CAMResetDate: "SECRET", Hint: 1 }, named = (kind, state) => obj(kind, {}, state);
// works: whether a press by name does something; needs: apps name their buttons only with the setting on
function phone({ works = true, needs = true, half = true } = {}) {
  const p = { setting: null, touches: [], pressed: 0 };
  const request = { alloc: () => obj("new", { "initWithQueryDictionary:": q => named("r", { requestedCaptureDevice: { front: 1, backsuperwide: 5 }[q.capturedevice] || 0, requestedCaptureMode: 0 }) }) };
  const button = obj("element", { press: () => { p.pressed++; return works; } }, { label: "0,5", frame: [100, 600, 40, 40] });
  const classes = {
    LNMetadataProvider: { new: () => obj("provider", { "enumsForBundleIdentifier:error:": () => [named("enum", { identifier: "Device", cases: [named("case", { identifier: "back" }), named("case", { identifier: "front" })] })],
      "actionIdentifiersForBundleIdentifier:error:": () => ["StartCaptureIntent"], "actionForBundleIdentifier:andActionIdentifier:error:": () => named("action", { parameters: [named("p", { name: "device", isOptional: true })] }) }) },
    NSBundle: { "bundleWithPath:": () => obj("bundle", { load: () => { classes.CAMURLConfigurationRequest = request; classes.CAMUserPreferences = { "respondsToSelector:": () => true, "instancesRespondToSelector:": () => true }; } }) },
    NSUserDefaults: { standardUserDefaults: () => obj("defaults", { "persistentDomainForName:": () => ({ ...store }) }), alloc: () => obj("new", { "initWithSuiteName:": () => obj("suite", { "objectForKey:": () => p.setting, "setObject:forKey:": v => { p.setting = v; }, "removeObjectForKey:": () => { p.setting = null; }, synchronize: () => {} }) }) },
    AXElement: { "respondsToSelector:": () => true, primaryApp: () => named("app", { visibleElements: needs && !p.setting ? [] : [named("e", { label: "Photo 15" }), ...half ? [button] : []] }) },
    AXEventRepresentation: { "touchRepresentationWithHandType:location:": (type, at) => [type, ...at] }, AXBackBoardServer: { server: () => obj("server", { "postEvent:systemEvent:": e => p.touches.push(e) }) },
  };
  global.post = () => {}; p.w = load("com.ngd.cameraprobe", { classes }); p.all = () => p.w.logs.join("\n"); p.w.run();
  p.go = id => { p.w.hooks["SpringBoard frontDisplayDidChange:"]({}, () => {}, id && obj("display", { bundleIdentifier: () => id })); p.w.run(); };
  return p;
}
{ const p = phone(); assert(p.all().includes("INTENT StartCaptureIntent: device?")); assert(p.all().includes("CHOICE Device: back, front")); assert(p.all().includes("front = 1/0, backsuperwide = 5/0"));
  p.go("com.apple.camera"); assert.equal(p.pressed, 1); assert.deepEqual(p.touches, []); assert.equal(p.setting, null);      // put back
  store.CAMUserPreferenceCaptureDevice = 5; store.SharedLibraryLastLocation = "SECRET2"; p.go(null); assert(p.all().includes("CHANGED: CAMUserPreferenceCaptureDevice 0 -> 5"));
  const again = p.all().split("all results again")[1]; for (const s of ["INTENT", "CHOICE", "LINKS", "PRESS: 0,5 at 100 600 40 40 -> true"]) assert(again.includes(s), s); assert(!p.all().includes("SECRET")); assert(!p.all().includes("failed"), p.all());
  p.go("com.apple.camera"); assert.equal(p.pressed, 1); }
{ const p = phone({ works: false, needs: false }); p.go("com.apple.camera"); assert.deepEqual(p.touches, [[1, 120, 620], [6, 120, 620]]); }
{ const p = phone({ half: false }); p.go("com.apple.camera"); assert(p.all().includes("no 0.5x button found")); assert.equal(p.setting, null); assert.deepEqual(p.touches, []); }
console.log("CameraProbe passed");
