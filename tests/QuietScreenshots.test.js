const assert = require("assert"), { obj, load } = require("./fake.js");
const NOTICE = "UIDidTakeScreenshotAction";
function phone(prefs = {}) {
  const w = load("com.ngd.quietscreenshots", { classes: { [NOTICE]: {} }, prefs });
  const action = kind => obj("action", { "isKindOfClass:": c => c.kind === kind });
  const send = (app, kinds = [NOTICE], bySceneName = false) => { let told = false; const scene = obj("scene", bySceneName ? { identifier: () => app, clientProcess: () => null } : { clientProcess: () => obj("process", { bundleIdentifier: () => app }) });
    w.hooks["FBScene sendActions:"](scene, () => { told = true; }, obj("set", { allObjects: () => kinds.map(action) })); return told; };
  return { w, send };
}
{ const p = phone(); assert.equal(p.send("com.zhiliaoapp.musically"), false); assert.equal(p.send("sceneID:com.bank.app-default", [NOTICE], true), false); assert.equal(p.send("com.bank.app", ["Other"]), true); assert.equal(p.send("com.bank.app", ["Other", NOTICE]), true); assert.equal(p.send("com.bank.app", []), true); assert.equal(p.send("", [NOTICE]), true);
  for (const app of ["com.toyopagroup.picaboo", "com.burbn.instagram", "com.burbn.Instagram", "net.whatsapp.WhatsApp", "ph.telegra.Telegraph"]) assert.equal(p.send(app), true, app); p.w.turn(false); assert.equal(p.send("com.bank.app"), true); p.w.turn(true); assert.equal(p.send("com.bank.app"), false); }
{ const p = phone({ except: "com.a.b, COM.C.D" }); assert.equal(p.send("com.a.b"), true); assert.equal(p.send("com.c.d"), true); assert.equal(p.send("com.e.f"), false); }
{ // the log says it if the notice takes another way
  const p = phone(), shot = f => { p.w.hooks["SpringBoard screenCapturer:didCaptureScreenshotsOfWindowScenes:"](null, f); p.w.run(); }; shot(() => p.send("com.a.b")); assert(!p.w.logs.some(l => l.includes("no notice"))); shot(() => {}); assert(p.w.logs.some(l => l.includes("no notice"))); }
console.log("QuietScreenshots passed");
