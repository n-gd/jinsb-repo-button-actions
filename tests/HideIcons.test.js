const assert = require("assert"), { obj, load } = require("./fake.js");
function phone({ stored = null, prefs = {}, stubborn = false } = {}) {
  const p = { stored, asked: 0 }, icon = (id, o = {}) => obj("icon", { leafIdentifier: () => id, isBookmarkIcon: () => !!o.book, isUninstallSupported: () => !!o.free, isWidgetIcon: () => !!o.widget });
  const all = p.all = { work: icon("work", { book: true }), app: icon("app", { free: true }), phone: icon("phone"), widget: icon("w", { widget: true }) }; p.there = [all.work, all.app, all.phone];
  const manager = obj("manager", { iconModel: () => obj("model", { "leafIconForIdentifier:": id => Object.values(all).find(i => i.call("leafIdentifier") === id) || null }), rootFolder: () => obj("root", { "indexPathForIcon:": i => p.there.includes(i) ? "path" : null }),
    "updateVisibleIconsToShowLeafIcons:hideLeafIcons:": (show, hide) => { p.asked++; if (!stubborn) p.there = [...p.there.filter(i => !hide.includes(i)), ...show]; } });
  p.w = load("com.ngd.hideicons", { prefs, classes: { SBIconView: {}, SBIconController: { sharedInstance: () => obj("controller", { iconManager: () => manager }) }, NSLocale: { preferredLanguages: () => ["fr-FR"] }, NSUserDefaults: { alloc: () => obj("new", { "initWithSuiteName:": n => { assert.equal(n, "com.ngd.hideicons"); return obj("store", { "objectForKey:": () => p.stored, "setObject:forKey:": v => { p.stored = v; } }); } }) },
    SBSApplicationShortcutItem: { alloc: () => obj("new", { init: () => obj("item") }) }, SBSApplicationShortcutSystemIcon: { alloc: () => obj("new", { "initWithSystemImageName:": n => n }) } } });
  const view = i => obj("view", { icon: () => i }); p.menu = (i, own = ["own"]) => (p.w.hooks["SBIconView applicationShortcutItems"](view(i), () => own) || []).filter(x => x !== "own");
  p.tap = i => { const r = p.w.hooks["SBHIconManager iconView:shouldActivateApplicationShortcutItem:atIndex:"](view(i), () => "ios", view(i), p.menu(i)[0], 0); assert.equal(r, false); p.w.run(); }; p.has = i => p.there.includes(i); p.w.run(); return p;
}
{ // a bookmark goes, stays away, and comes back
  const p = phone(), { work, app, phone: dial, widget } = p.all; assert.equal(p.menu(work)[0].state.localizedTitle, "Masquer cette icône"); assert.equal(p.menu(work, null).length, 1); assert.equal(p.menu(dial).length, 1); assert.equal(p.menu(app).length, 0); assert.equal(p.menu(widget).length, 0);
  p.tap(work); assert(!p.has(work)); assert(p.has(app)); assert.deepEqual(p.stored, ["work"]); const n = p.asked; p.w.repeats.forEach(f => f()); assert.equal(p.asked, n); p.there.push(work); p.w.repeats.forEach(f => f()); assert(!p.has(work), "iOS had put it back");
  p.w.set("all", true); assert(p.has(work)); assert.equal(p.menu(work)[0].state.localizedTitle, "Ne plus masquer"); p.w.set("all", false); assert(!p.has(work)); p.w.set("all", true); p.tap(work); assert.deepEqual(p.stored, []); p.w.set("all", false); assert(p.has(work)); assert(!p.w.logs.some(l => /work|does not work/.test(l)));
  assert.equal(p.w.hooks["SBHIconManager iconView:shouldActivateApplicationShortcutItem:atIndex:"](null, () => "ios", null, obj("item", {}, { type: "other" }), 0), "ios"); p.w.set("menu", "Every icon"); assert.equal(p.menu(app).length, 1); p.w.set("menu", "None"); assert.equal(p.menu(work).length, 0); }
{ // after a respring; off; an app that is no longer there; iOS does not let go
  const p = phone({ stored: ["work", "deleted"] }); assert(!p.has(p.all.work)); p.w.turn(false); assert(p.has(p.all.work)); assert.equal(p.menu(p.all.work).length, 0); p.w.turn(true); assert(!p.has(p.all.work)); const q = phone({ stored: ["work"], stubborn: true }); assert(q.w.logs.some(l => l.includes("iOS kept: 1"))); }
console.log("HideIcons passed");
