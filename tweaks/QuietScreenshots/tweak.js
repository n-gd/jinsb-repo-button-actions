// Quiet Screenshots for jinsb, iOS 27: apps are not told that you took a screenshot, so they do not ask to share it or count it.
//
// SpringBoard tells the app in front with an action sent to its scene. That one action is left out, nothing else.
// Where the notice is there for somebody else, who sent something that is not meant to be kept, it always goes through.
const VERSION = "1.0", NOTICE = "UIDidTakeScreenshotAction";
const OTHERS = {                                // these tell the other person, or are for pictures that disappear
  "com.toyopagroup.picaboo": "Snapchat", "com.burbn.instagram": "Instagram", "com.facebook.Messenger": "Messenger", "com.facebook.Facebook": "Facebook", "net.whatsapp.WhatsApp": "WhatsApp", "net.whatsapp.WhatsAppSMB": "WhatsApp Business",
  "ph.telegra.Telegraph": "Telegram", "org.whispersystems.signal": "Signal", "AlexisBarreyat.BeReal": "BeReal", "com.locket.Locket": "Locket", "com.viber": "Viber",
};
const ask = (o, sel, ...a) => o && o.call("respondsToSelector:", sel) ? o.call(sel, ...a) : null;
let on = true, seen = 0;
function appOf(scene) { return String(ask(ask(scene, "clientProcess"), "bundleIdentifier") || (/^sceneID:(.+)-[^-]+$/.exec(String(ask(scene, "identifier") || "")) || [])[1] || ""); }
const excepted = () => String(pref("except") || "").split(/[,\s]+/).filter(Boolean).map(s => s.toLowerCase());
function quiet(scene, actions) {                // whether this is the notice, and may be left out
  const list = (actions && ask(actions, "allObjects")) || []; if (!list.length || !list.every(a => a.isKindOfClass_(cls(NOTICE)))) return false; seen++;
  const app = appOf(scene); if (!app) { log("a screenshot, but of which app is not clear: told as usual"); return false; }
  const other = Object.keys(OTHERS).find(id => app.toLowerCase() === id.toLowerCase() || app.toLowerCase().startsWith(id.toLowerCase() + "."));
  if (other) { log("told as usual:", OTHERS[other]); return false; } if (excepted().includes(app.toLowerCase())) { log("told as usual, from your list:", app); return false; }
  log("not told:", app); return true;
}
if (!cls(NOTICE)) log("this iOS tells apps in another way");
else {
  hook("FBScene", "sendActions:", (self, orig, actions) => { let leave = false; if (on) try { leave = quiet(self, actions); } catch (e) { log("told as usual:", String(e && e.message || e)); } if (!leave) orig(); });
  // For the log: a screenshot whose notice did not pass here
  hook("SpringBoard", "screenCapturer:didCaptureScreenshotsOfWindowScenes:", (self, orig) => { const before = seen; orig(); if (on) after(1, () => { if (seen === before) log("a screenshot, no notice to an app seen"); }); });
  onSwitch(v => { on = v; });
  log("ready, version " + VERSION);
}
