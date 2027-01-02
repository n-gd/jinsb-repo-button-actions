// PC Battery for jinsb, iOS 27. Adds the battery of a Windows PC to iOS's Batteries widget.
//
// The widget shows every accessory that iOS's power service knows. CUPowerSource adds one there, as AirPods do, and
// SpringBoard may use it. It goes when it is invalidated, or when SpringBoard ends. The level comes from a Gist on GitHub, where
// server/battery on the PC writes it. An operation queue reads it, so that nothing slow runs on SpringBoard's main thread.
const EVERY = 120, SOON = 20, OLD = 45 * 60, PATIENCE = 20;      // seconds. The PC writes every 30 minutes even if nothing changes
const ICONS = { Keyboard: "Keyboard", Mouse: "Mouse", "Game controller": "Game Controller", Speaker: "Speaker" };
// iOS has no computer of its own there, but it asks which type "Bluetooth product 76:N" is and draws the symbol of that type.
// The app PC Icons (app/ in the repository) declares these. Without it the widget falls back to the keyboard.
const APPLE = 76, COMPUTERS = { MacBook: 64101, Laptop: 64102, "PC tower": 64103, Desktop: 64104 };
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
let source = null, looks = "", next = 0, asking = 0, last = null, said = "";

const text = key => String(pref(key) || "").trim();
const queue = cls("NSOperationQueue").alloc().init();
function address() {                            // the page of the Gist will do as well
  const t = text("url"), page = /^https:\/\/gist\.github\.com\/([\w-]+)\/([0-9a-f]+)/i.exec(t);
  return page ? `https://gist.githubusercontent.com/${page[1]}/${page[2]}/raw/battery.json` : /^https:\/\/[^\/\s]+\/\S+$/i.test(t) ? t : "";
}
const look = () => [ICONS[text("icon")] || ICONS.Keyboard, text("name") || "PC", ICONS[text("icon")] ? 0 : COMPUTERS[text("icon")] || COMPUTERS.MacBook];
function isDeclared(number) {
  try { const type = cls("UTType").call("_typeWithBluetoothProductID:vendorID:", number, APPLE); return !!type && !!type.isDeclared(); } catch (e) { return false; }
}
const say = (...words) => { const line = words.join(" "); if (line !== said) { said = line; log(line); } };      // not once a minute
const screenIsOn = () => ask(ask(cls("SBBacklightController"), "sharedInstanceForMainDisplay"), "screenIsOn") !== false;

function hide() { const old = source; source = null; if (old) try { old.invalidate(); } catch (e) { log("not taken away:", String(e)); } }
function show(level, plugged) {
  if (source && looks !== look().join()) hide();
  if (!source) {
    if (!cls("CUPowerSource")) cls("NSBundle").bundleWithPath_("/System/Library/PrivateFrameworks/CoreUtils.framework").load();
    const s = cls("CUPowerSource").alloc().init(), [icon, name, number] = look(); looks = look().join();
    s.setType_("Accessory Source"); s.setTransportType_("Bluetooth"); s.setAccessoryCategory_(icon); s.setName_(name); if (number) { s.setVendorID_(APPLE); s.setProductID_(number); }
    s.setGroupID_("com.ngd.pcbattery"); s.setAccessoryID_("com.ngd.pcbattery"); s.setMaxCapacity_(100); s.setPresent_(true); source = s;
  }
  source.setChargeLevel_(level >= 100 ? 1 : (level + 0.5) / 100);      // iOS cuts the rest off: 0.29 would become 28
  source.setCharging_(plugged); source.setState_(plugged ? "AC Power" : "Battery Power");
  const code = Number(source.publish()); if (code) { hide(); return say("iOS did not take it, code", code); }
  const number = look()[2]; say("the PC is in the Batteries widget" + (!number ? "" : isDeclared(number) ? " as " + (text("icon") || "MacBook") : " as a keyboard: for the other icon install the app PC Icons"));
}

function answered(data) {
  let found = null;
  if (data) try { found = JSON.parse(String(cls("NSString").alloc().call("initWithData:encoding:", data, 4))); } catch (e) { }
  if (!data) { next = Date.now() + SOON * 1000; say("no answer from GitHub"); }      // what is shown stays until it is old
  else if (!found || !(found.level >= 0 && found.level <= 100) || !(found.time > 0)) { hide(); last = null; return say("no battery at this address"); }
  else last = found;
  if (!last) return;
  const age = Date.now() / 1000 - last.time;
  if (age > OLD && !pref("keep")) { hide(); return say("the PC has written nothing for 45 minutes, taken away"); }
  if (!data && source) return;
  show(Math.round(last.level), !!last.charging && age <= OLD);
}
function update() {
  if (Date.now() < next || !screenIsOn()) return;
  const base = address(); if (!base) { hide(); return say("put the address that the PC gave you in the settings"); }
  next = Date.now() + EVERY * 1000; const turn = ++asking;      // an answer to an older question is dropped
  const url = cls("NSURL").URLWithString_(base + "?t=" + Math.floor(Date.now() / 60000));      // not the copy that iOS keeps
  const op = cls("NSInvocationOperation").alloc().call("initWithTarget:selector:object:", cls("NSData"), "dataWithContentsOfURL:", url); queue.addOperation_(op);
  const wait = left => {
    if (turn !== asking) return;
    const over = op.isFinished(); if (!over && left > 0) return after(0.2, () => wait(left - 0.2));
    try { answered(over ? op.result() : null); } catch (e) { hide(); say("error:", String(e && e.message || e)); }
  };
  wait(PATIENCE);
}
function again() { asking++; next = 0; said = ""; last = null; }

onPrefs(again);
onSwitch(on => { again(); if (!on) hide(); });
every(2, update);
log("ready");
