const assert = require("assert"), { obj, view, load } = require("./fake");
const AT = (x, y) => [1, 0, 0, 1, x, y];
function phone(lines = 2, shown = []) {
  const list = [], table = obj("table", { allObjects: () => list, count: () => list.length, "containsObject:": o => list.includes(o), "addObject:": o => { list.push(o); } });
  const label = n => view("STUIStatusBarStringView", {}, { numberOfLines: n, transform: AT(0, 0) }), item = n => { const v = label(n); return obj("item", { view: () => v }, { viewTransform: AT(0, 0) }); };
  const views = shown.map(label), w = load("com.ngd.clockcenter", { classes: { NSHashTable: { weakObjectsHashTable: () => table } }, views: { STUIStatusBarStringView: views } }); w.run();
  const update = it => w.hooks["STUIStatusBarTimeItem applyUpdate:toDisplayItem:"](null, () => "result", "update", it);
  return { w, item: item(lines), views, update, list };
}
{ // moved at each update, once in the list; iOS gets its answer
  const p = phone(); assert.equal(p.update(p.item), "result"); p.update(p.item); assert.deepEqual(p.item.state.viewTransform, AT(0, 5)); assert.equal(p.list.length, 1);
  p.w.set("down", 7.5); assert.deepEqual(p.item.state.viewTransform, AT(0, 7.5)); p.w.set("right", -3); assert.deepEqual(p.item.state.viewTransform, AT(-3, 7.5));
  p.w.turn(false); assert.deepEqual(p.item.state.viewTransform, AT(0, 0)); p.update(p.item); assert.deepEqual(p.item.state.viewTransform, AT(0, 0)); p.w.turn(true); assert.deepEqual(p.item.state.viewTransform, AT(-3, 7.5));
}
{ // one line stays where it is, also when the date goes away
  let p = phone(1); p.update(p.item); assert.deepEqual(p.item.state.viewTransform, AT(0, 0)); p = phone(2); p.update(p.item); p.item.view().state.numberOfLines = 1; p.update(p.item); assert.deepEqual(p.item.state.viewTransform, AT(0, 0));
}
{ // at the start, before the first update, the label itself; other labels are left alone. An item iOS 27 may have changed: no error
  const p = phone(2, [2, 1]); assert.deepEqual(p.views.map(v => v.state.transform), [AT(0, 5), AT(0, 0)]); p.w.turn(false); assert.deepEqual(p.views[0].state.transform, AT(0, 0));
  const q = phone(); q.update(obj("other")); q.update(null); assert.equal(q.list.length, 0);
}
console.log("ClockCenter passed");
