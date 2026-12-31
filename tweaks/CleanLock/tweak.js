// CleanLock for jinsb, iOS 27: hides the flashlight and camera buttons of the Lock Screen.
//
// iOS can hide these buttons itself: refreshSupportedButtons hides them when _hidesButtonsForWidgetControls says yes,
// and shows them again when it says no.
const VERSION = "1.0.1";
const VIEW = "CSQuickActionsView";
const turn = always(VIEW, "_hidesButtonsForWidgetControls", 1);
const refresh = () => { const all = views(VIEW); for (const view of all) view.refreshSupportedButtons(); return all.length; };

hook("CSQuickActionsViewController", "viewWillAppear:", (self, orig) => {
  orig();
  const view = self.quickActionsViewIfLoaded();
  if (view) view.refreshSupportedButtons();
});
onSwitch(value => { turn(!!value); refresh(); });
after(1, () => log("CleanLock", VERSION, "ready,", refresh(), "views refreshed"));
