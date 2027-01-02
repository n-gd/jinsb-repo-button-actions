// Hide Icons for jinsb, iOS 27: takes icons off the Home Screen that iOS does not let go, such as bookmarks a profile put there.
//
// Nothing is deleted. iOS can itself take icons off the Home Screen and put them back where they were (it does so for Screen
// Time), and this asks for just that. iOS puts a bookmark back whenever it builds the Home Screen anew, so it is looked after.
// What is hidden is the user's business: the log only says how many.
const VERSION = "1.0", ID = "com.ngd.hideicons", KEY = "hidden", ACTION = ID + ".turn", VIEW = "SBIconView", MANAGER = "SBHIconManager";
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const french = String((ask(cls("NSLocale"), "preferredLanguages") || [])[0] || "").startsWith("fr");
const T = french ? { hide: "Masquer cette icône", show: "Ne plus masquer" } : { hide: "Hide this icon", show: "Do not hide any more" };
const store = cls("NSUserDefaults").alloc().initWithSuiteName_(ID); let on = true, hidden = [...(store.objectForKey_(KEY) || [])].map(String); const told = new Set();
function safely(what, fn) { try { return fn(); } catch (e) { const text = what + " does not work: " + String(e && e.message || e); if (!told.has(text)) { told.add(text); log(text); } } }
const manager = () => ask(ask(cls("SBIconController"), "sharedInstance"), "iconManager"), name = icon => { const id = icon && ask(icon, "leafIdentifier"); return id ? String(id) : null; };
const gone = id => on && !pref("all") && hidden.includes(id);

// Brings the Home Screen in line with what is to be hidden: `ids` are looked at
function settle(ids) {
  const m = manager(); if (!m || !ids.length) return; const model = m.iconModel(), root = m.rootFolder(), show = [], hide = []; if (!root || !model) return;
  for (const id of ids) { const icon = model.leafIconForIdentifier_(id); if (!icon) continue; const there = !!root.indexPathForIcon_(icon); if (there && gone(id)) hide.push(icon); if (!there && !gone(id)) show.push(icon); }
  if (!show.length && !hide.length) return; m.call("updateVisibleIconsToShowLeafIcons:hideLeafIcons:", show, hide);
  const left = hide.filter(i => root.indexPathForIcon_(i)).length; log("hidden:", hide.length - left + ", back:", show.length + (left ? ", iOS kept: " + left : ""));
}
function turn(id) { const was = hidden.includes(id); hidden = was ? hidden.filter(x => x !== id) : [...hidden, id]; store.call("setObject:forKey:", hidden, KEY); safely("hiding", () => settle([id])); }
const kept = icon => !!ask(icon, "isBookmarkIcon") || !ask(icon, "isUninstallSupported");
function offers(icon) { const id = name(icon), where = pref("menu"); return !id || ask(icon, "isWidgetIcon") ? false : hidden.includes(id) || where === "Every icon" || where !== "None" && kept(icon); }

if (!cls(VIEW) || !manager() || !has(manager(), "updateVisibleIconsToShowLeafIcons:hideLeafIcons:")) log("this iOS has another Home Screen");
else {
  hook(VIEW, "applicationShortcutItems", (self, orig) => {
    const list = orig(); if (!on) return list; return safely("the menu", () => {
      const icon = self.icon(); if (!offers(icon)) return null; const mine = hidden.includes(name(icon)), item = cls("SBSApplicationShortcutItem").alloc().init();
      item.setType_(ACTION); item.setLocalizedTitle_(mine ? T.show : T.hide); item.setIcon_(cls("SBSApplicationShortcutSystemIcon").alloc().initWithSystemImageName_(mine ? "eye" : "eye.slash")); return [...(list || []), item];
    }) || list;
  });
  hook(MANAGER, "iconView:shouldActivateApplicationShortcutItem:atIndex:", (self, orig, view, item, index) => {
    if (safely("the menu", () => String(item.type())) !== ACTION) return orig(view, item, index); const id = safely("the menu", () => name(view.icon())); if (id && on) after(0.5, () => turn(id)); return false;      // the menu closes first
  });
  const look = () => safely("hiding", () => settle(hidden)); onPrefs(look); onSwitch(v => { on = v; look(); }); every(15, () => { if (on && hidden.length) look(); });
  after(0, look); log("ready, version " + VERSION + ": hold an icon on the Home Screen. Chosen to be hidden:", hidden.length);
}
