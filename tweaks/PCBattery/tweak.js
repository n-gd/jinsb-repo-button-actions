// PC Battery for jinsb, iOS 27. Adds the battery of a Windows PC to iOS's Batteries widget.
//
// The widget shows every accessory that iOS's power service knows. CUPowerSource adds one there, as AirPods do, and
// SpringBoard may use it. It goes when it is invalidated, or when SpringBoard ends. The level comes from a Gist on GitHub, where
// server/battery on the PC writes it. An operation queue reads it, so that nothing slow runs on SpringBoard's main thread.
const EVERY = 120, SOON = 20, OLD = 45 * 60, PATIENCE = 20;      // seconds. The PC writes every 30 minutes even if nothing changes
// The widget has a fixed set of pictures, and no computer. It chooses by category, or for Apple's devices by their number:
// [category, connection, vendor, product]. If a number is not known there, the category decides.
const ICONS = {
  Keyboard: ["Keyboard"], Mouse: ["Mouse"], Trackpad: ["Trackpad"], "Game controller": ["Game Controller"], Speaker: ["Speaker"], Headphones: ["Headphone"],
  "Apple TV": ["Keyboard", "Bluetooth", 76, 29455], HomePod: ["Speaker", "Bluetooth", 76, 29715], Phone: ["Battery Case", "USB", 1452, 5016], Bluetooth: ["Battery Case"],
};
// Computers are drawn here: the widget has no picture for this category and connection and leaves the ring empty, and a view
// over the widget fills it. That is done for the medium widget, whose four rings have known places (parts of its size).
const DRAWN = { MacBook: "macbook", Laptop: "laptopcomputer", "PC tower": "pc", Desktop: "desktopcomputer" }, UNKNOWN = ["Computer", "Wi-Fi"];
const RINGS = { first: 0.1515, step: 0.2323, y: 0.368, width: 0.11, height: 0.19 }, HOST = "CHUISWidgetHostViewController", ID = "com.ngd.pcbattery";
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
let broken = false, source = null, looks = "", next = 0, asking = 0, last = null, said = "";

const text = key => String(pref(key) || "").trim();
const queue = cls("NSOperationQueue").alloc().init();
function address() {                            // the page of the Gist will do as well
  const t = text("url"), page = /^https:\/\/gist\.github\.com\/([\w-]+)\/([0-9a-f]+)/i.exec(t);
  return page ? `https://gist.githubusercontent.com/${page[1]}/${page[2]}/raw/battery.json` : /^https:\/\/[^\/\s]+\/\S+$/i.test(t) ? t : "";
}
const chosen = () => text("icon").split(" (")[0], symbol = () => !broken && DRAWN[chosen()] && cls("UIImage").systemImageNamed_(DRAWN[chosen()]);
const look = () => [chosen() in ICONS || symbol() ? chosen() : "Keyboard", text("name") || "PC"];
const say = (...words) => { const line = words.join(" "); if (line !== said) { said = line; log(line); } };      // not once a minute
const screenIsOn = () => ask(ask(cls("SBBacklightController"), "sharedInstanceForMainDisplay"), "screenIsOn") !== false;

function hide() { const old = source; source = null; erase(); if (old) try { old.invalidate(); } catch (e) { log("not taken away:", String(e)); } }
function show(level, plugged) {
  if (source && looks !== look().join()) hide();
  if (!source) {
    if (!cls("CUPowerSource")) cls("NSBundle").bundleWithPath_("/System/Library/PrivateFrameworks/CoreUtils.framework").load();
    const s = cls("CUPowerSource").alloc().init(), [icon, name] = look(), [category, connection = "Bluetooth", vendor, product] = ICONS[icon] || UNKNOWN; looks = look().join();
    s.setType_("Accessory Source"); s.setTransportType_(connection); s.setAccessoryCategory_(category); s.setName_(name); if (vendor) { s.setVendorID_(vendor); s.setProductID_(product); }
    s.setGroupID_(ID); s.setAccessoryID_(ID); s.setMaxCapacity_(100); s.setPresent_(true); source = s;
  }
  source.setChargeLevel_(level >= 100 ? 1 : (level + 0.5) / 100);      // iOS cuts the rest off: 0.29 would become 28
  source.setCharging_(plugged); source.setState_(plugged ? "AC Power" : "Battery Power");
  const code = Number(source.publish()); if (code) { hide(); return say("iOS did not take it, code", code); }
  say("the PC is in the Batteries widget as " + look()[0]); safely(draw, true);
}

// ---------------- the picture of a computer, over the widget ----------------
function safely(fn, x) {                         // if it cannot be drawn, the PC stays, as a keyboard
  try { fn(x); } catch (e) { broken = true; erase(); next = 0; log("the picture cannot be drawn:", String(e && e.message || e)); }
}
let drawn = [], place = -1, scanned = 0, told = "";      // the views, and the ring of the PC
function erase() { for (const v of drawn) v.removeFromSuperview(); drawn = []; place = -1; }
function ring() {                               // the widget shows iOS's list in its own order, the first four
  if (!cls("BCBatteryDeviceController")) cls("NSBundle").bundleWithPath_("/System/Library/PrivateFrameworks/BatteryCenter.framework").load();
  const list = cls("BCBatteryDeviceController").alloc().init().connectedDevices() || [];
  return list.findIndex(d => [ask(d, "accessoryIdentifier"), ask(d, "matchIdentifier")].some(x => String(x) === ID));
}
function isOurs(host) { const w = ask(host, "widget"), e = ask(w, "extensionIdentity"); return /batteries/i.test(String(ask(e, "extensionBundleIdentifier") || "")); }
function settle(v) {                            // on its ring
  const [, , w, h] = v.superview().bounds(), fits = place >= 0 && place < 4 && w > 200 && w > 1.6 * h; v.setHidden_(!fits); if (!fits) return;
  const a = w * RINGS.width, b = h * RINGS.height, f = [w * (RINGS.first + RINGS.step * place) - a / 2, h * RINGS.y - b / 2, a, b], now = v.frame();
  if (f.some((x, i) => Math.abs(x - now[i]) > 0.1)) v.setFrame_(f);
}
function cover(host) {
  const over = host.view(); if (drawn.some(v => over.isEqual_(v.superview()))) return;
  const picture = symbol(), v = cls("UIImageView").alloc().initWithFrame_([0, 0, 0, 0]), color = cls("UIColor");
  v.setImage_(picture.imageWithConfiguration_(cls("UIImageSymbolConfiguration").configurationWithPointSize_(44)).imageWithRenderingMode_(2)); v.setContentMode_(1); v.setUserInteractionEnabled_(false);
  const tint = ask(host, "tintParameters"); v.setTintColor_(ask(tint, "isClearGlass") || ask(tint, "isAccentedGlass") ? color.whiteColor() : color.labelColor()); over.addSubview_(v); drawn.push(v); settle(v);
}
function draw(all) {
  if (!source || !DRAWN[look()[0]]) return;
  drawn = drawn.filter(v => v.window() || (v.removeFromSuperview(), false)); place = ring();
  if (all || Date.now() > scanned + 10000) { scanned = Date.now(); for (const v of views(HOST + "View")) { const host = v.nextResponder(); if (isOurs(host)) cover(host); } }
  drawn.forEach(settle); const line = !drawn.length ? "no Batteries widget in sight yet" : place < 0 ? "iOS does not list the PC" : drawn.every(v => v.isHidden()) ? "the picture is only for the medium widget, and its four rings" : "picture drawn on ring " + (place + 1);
  if (line !== told) { told = line; log(line); }
}
hook(HOST, "viewWillAppear:", (self, orig, animated) => { orig(animated); safely(host => { if (source && DRAWN[look()[0]] && isOurs(host)) cover(host); }, self); });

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
function again() { broken = false; told = ""; asking++; next = 0; said = ""; last = null; }

onPrefs(again);
onSwitch(on => { again(); if (!on) hide(); });
every(2, () => { update(); if (source && screenIsOn()) safely(draw, false); });
log("ready");
