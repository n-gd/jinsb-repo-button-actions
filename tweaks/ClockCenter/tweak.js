// Clock Center for jinsb, iOS 27: lowers the clock with a date under it ("2nd", a tweak of jinsb) until both are level with the
// Dynamic Island and the battery.
//
// The status bar places the clock by its first line, so a second line leaves the two too high. Each item of the bar has a
// transform of its own next to those iOS uses for its animations; the shift goes there and stays through all updates. A
// clock of one line keeps its place.
const VERSION = "1.0";
const LABEL = "STUIStatusBarStringView", PLAIN = [1, 0, 0, 1, 0, 0];
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel);
const quietly = f => { try { f(); } catch (e) { log("failed:", String(e && e.message || e)); } };
const clocks = cls("NSHashTable").call("weakObjectsHashTable");       // the items seen so far, which may go away
let on = true, told = false;

const shift = () => [1, 0, 0, 1, Number(pref("right")) || 0, Number(pref("down")) || 0];
const twoLines = view => has(view, "numberOfLines") && Number(view.numberOfLines()) === 2;
function place(item) { const ours = on && twoLines(item.view()); item.call("setViewTransform:", ours ? shift() : PLAIN); return ours; }
function placeAll() {
  for (const item of clocks.allObjects() || []) quietly(() => place(item));
  if (!clocks.count()) for (const view of views(LABEL)) quietly(() => { if (twoLines(view)) view.call("setTransform:", on ? shift() : PLAIN); });      // no update since the start: until then the label itself
}
hook("STUIStatusBarTimeItem", "applyUpdate:toDisplayItem:", (self, orig, update, item) => {
  const result = orig();
  if (on && item) quietly(() => { if (!has(item, "setViewTransform:")) return; if (!clocks.call("containsObject:", item)) clocks.call("addObject:", item); if (place(item) && !told) { told = true; log("the clock is placed"); } });
  return result;
});
onPrefs(placeAll);
onSwitch(now => { on = now; placeAll(); });
after(0.5, placeAll);
log("Clock Center", VERSION, "is here:", views(LABEL).filter(twoLines).length, "clocks with a date");
