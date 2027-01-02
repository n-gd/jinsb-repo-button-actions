// AOD Button for jinsb, iOS 27: Always On Display as a fourth button under the large brightness slider of Control Center.
//
// iOS keeps the buttons there (Dark Mode, Night Shift, True Tone) in a list and spreads them over the width itself, so ours is
// one more of the same class in that list. All of them are then made smaller, so that the words of four fit.
const VERSION = "1.0", BACK = "CCUICustomContentModuleBackgroundViewController", DISPLAY = "CCUIDisplayBackgroundViewController", CELL = "CCUILabeledRoundButtonViewController";
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const french = String((ask(cls("NSLocale"), "preferredLanguages") || [])[0] || "").startsWith("fr");
const T = french ? { on: "Activé", off: "Désactivé", plain: "Sans fond d'écran" } : { on: "On", off: "Off", plain: "No wallpaper" };
let on = true, panels = [], Hand = null, feel = null; const told = new Set();      // panels: { owner, list (iOS's buttons), cell (ours), look, small }
function safely(what, fn) { try { return fn(); } catch (e) { const text = what + " does not work: " + String(e && e.message || e); if (!told.has(text)) { told.add(text); log(text); } } }

// ---------------- the setting ----------------
const always_on = () => cls("SBDefaults").localDefaults().alwaysOnDefaults();
function change(what) {
  const d = always_on(), was = !!d.enableAlwaysOn(); if (what === "tap") d.setEnableAlwaysOn_(!was); else if (!was) return; else d.setShowWallpaperInAlwaysOn_(!d.showWallpaperInAlwaysOn());
  feel = feel || cls("UIImpactFeedbackGenerator").alloc().initWithStyle_(1); feel.impactOccurred(); const now = always_on(); log("Always On is", now.enableAlwaysOn() ? "on," : "off,", "its wallpaper", now.showWallpaperInAlwaysOn() ? "on" : "off"); panels.forEach(dress);
}

// ---------------- the button ----------------
function dress(p) {
  if (!p.cell) return; const d = always_on(), lit = !!d.enableAlwaysOn(), text = !lit ? T.off : d.showWallpaperInAlwaysOn() ? T.on : T.plain, name = String(pref("name") || "AOD"), look = [lit, text, name].join("\n");
  p.cell.setEnabled_(lit); if (p.look === look) return; p.look = look; p.cell.setTitle_(name); p.cell.setSubtitle_(text);
}
function make() {
  const plain = cls("UIImage").systemImageNamed_("lock.iphone") || cls("UIImage").systemImageNamed_("iphone"), sized = plain.imageByApplyingSymbolConfiguration_(cls("UIImageSymbolConfiguration").configurationWithPointSize_(24));
  const cell = cls(CELL).alloc().call("initWithGlyphImage:highlightColor:", sized.call("imageWithTintColor:renderingMode:", cls("UIColor").whiteColor(), 1), cls("UIColor").systemIndigoColor()), key = (cell.setLabelsVisible_(true), cell.setToggleStateOnTap_(false), cell.button());
  Hand = Hand || newClass("GDAlwaysOnHand", "NSObject", { "tapped:": ["v@:@", () => { safely("the button", () => change("tap")); }], "held:": ["v@:@", (self, orig, g) => { if (Number(g.call("state")) === 1 && pref("hold") !== false) safely("holding", () => change("hold")); }] }).alloc().init();
  const hold = cls("UILongPressGestureRecognizer").alloc().call("initWithTarget:action:", Hand, "held:"); key.addGestureRecognizer_(hold); key.call("addTarget:action:forControlEvents:", Hand, "tapped:", 64); return cell;
}
const isDisplay = o => !!cls(DISPLAY) && !!o.isKindOfClass_(cls(DISPLAY)), panelOf = o => panels.find(p => p.owner.isEqual_(o)), wanted = () => on && pref("button") !== false;
const cells = p => p.cell ? [...p.list, p.cell] : p.list;
function prepare(owner, list) {                // what the list of iOS becomes
  let p = panelOf(owner); if (!p) { panels = panels.filter(x => x.owner.view().window()); p = { owner, list: [], cell: null, look: "", small: false }; panels.push(p); }
  p.list = list; if (wanted()) { p.cell = p.cell || make(); dress(p); } else p.cell = null; return cells(p);
}

// ---------------- smaller ----------------
function natural(p) { if (!p.small) return; p.small = false; for (const c of cells(p)) c.view().setTransform_([1, 0, 0, 1, 0, 0]); }      // iOS lays them out at their own size
function shrink(p) {
  const scale = on ? Math.min(100, Math.max(50, Number(pref("size")) || 80)) / 100 : 1, all = cells(p).map(c => c.view()); if (scale === 1 || !all.length) return; const at = all.map(v => v.center()), step = at.length > 1 ? Math.abs(at[1][0] - at[0][0]) : 0;
  all.forEach((v, i) => { const [x, y, w, h] = v.bounds(), wide = step > 20 ? (step - 4) / scale : w; v.setBounds_([x, y, wide, h]); v.setCenter_([at[i][0], at[i][1] - h * (1 - scale) / 2]); v.setTransform_([scale, 0, 0, scale, 0, 0]); }); p.small = true;      // side by side: as much room for the words as there is, and the top stays where it was
}
if (typeof newClass !== "function") log("not possible here: script tweaks have to stay without jinsb (see the gear on its Log tab)");
else if (!cls(BACK) || !cls(CELL) || !has(always_on(), "setEnableAlwaysOn:")) log("this iOS has other buttons under the brightness slider, or another Always On setting");
else {
  hook(BACK, "setFooterButtons:", (self, orig, list) => {
    let all = null; if (on && isDisplay(self)) all = safely("the fourth button", () => prepare(self, [...(list || [])])); if (!all) return orig(list); orig(all);
    if (!told.has("there")) { told.add("there"); log("the buttons under the brightness slider:", all.length); }
  });
  hook(BACK, "_updateFooterButtonsLayoutIfNecessary", (self, orig) => {
    if (on && isDisplay(self) && !panelOf(self)) safely("the fourth button", () => self.setFooterButtons_(self.valueForKey_("footerButtons")));      // it was there before this tweak
    const p = panelOf(self); if (p) safely("the size", () => natural(p)); orig(); if (p && on) safely("the size", () => { dress(p); shrink(p); });
  });
  const again = () => { for (const p of [...panels]) safely("the settings", () => { natural(p); const list = p.list; if (!on) panels = panels.filter(x => x !== p); p.owner.setFooterButtons_(list); p.owner.view().setNeedsLayout(); }); };
  onPrefs(again); onSwitch(v => { on = v; feel = null; again(); });
  log("ready, version " + VERSION + ": hold the brightness slider in Control Center. Always On is", always_on().enableAlwaysOn() ? "on" : "off");
}
