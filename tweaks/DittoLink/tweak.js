// DittoLink for jinsb, iOS 27. Sends what is copied on the iPhone to the Ditto server on a PC (server/ditto).
//
// The script lives in SpringBoard, so nothing slow may run on its main thread. An operation queue reads the pasteboard
// and NSURLSession sends. A script cannot pass a block, so it looks from time to time whether they are done.

const MAX_TEXT = 1000000, MAX_DATA = 50000000;          // a copied file passes through SpringBoard's memory
const SEND_NOW = "com.ngd.dittolink.send";              // posted by the action "Send to PC" of Boutons
const IMAGES = ["public.png", "public.jpeg", "public.heic", "public.heif", "org.webmproject.webp", "public.tiff"];
const TEXTS = ["public.utf8-plain-text", "public.utf16-plain-text", "public.utf16-external-plain-text", "public.plain-text", "public.text"];

const board = () => cls("UIPasteboard").generalPasteboard();
const queue = cls("NSOperationQueue").alloc().init();
queue.setMaxConcurrentOperationCount_(1);

let seen = Number(board().changeCount());       // what was copied before the start is not sent

// Calls then() once done() is true, gives up after `seconds`.
function waitFor(done, seconds, what, then) {
  if (done()) return then();
  if (seconds <= 0) return log(what + ": no answer");
  after(0.25, () => waitFor(done, seconds - 0.25, what, then));
}

// iOS asks "Allow Paste" for each read. The question comes from the process "pasted" as an alert of SpringBoard. It is
// answered here only while a read of ours waits, once per read. What other apps ask is always shown.
let waiting = null;
function isOurs(item) {
  return !!waiting && !waiting.isFinished() && !!item && item.isKindOfClass_(cls("SBUserNotificationAlert")) && String(item.valueForKey_("alertSource")) === "pasted";
}
hook("SBAlertItemsController", "activateAlertItem:", (self, orig, item) => {
  let ours = false;
  try { ours = !!pref("allow") && isOurs(item); } catch (e) { log("the question could not be read:", String(e)); }
  if (!ours) return orig();
  waiting = null;
  after(0, () => item.call("_sendResponseAndCleanUp:", 1));
});

// The answer can take a while if the user gives it.
function read(selector, argument, use) {
  const change = seen;
  const op = cls("NSInvocationOperation").alloc().call("initWithTarget:selector:object:", board(), selector, argument);
  if (!op) return log("cannot read the pasteboard:", selector);
  waiting = op;
  queue.addOperation_(op);
  waitFor(() => op.isFinished(), 60, "pasteboard", () => {
    if (change === seen) use(op.result());      // otherwise something else was copied meanwhile
  });
}

function tap(ok) {
  try { cls("UINotificationFeedbackGenerator").alloc().init().notificationOccurred_(ok ? 0 : 2); } catch (e) { log("no vibration:", String(e)); }
}

// Posts data to the server. `byHand`: the user asked for it and feels how it went.
function upload(path, headers, data, seconds, what, byHand) {
  const end = (ok, ...words) => { log(...words); if (byHand) tap(ok); };
  const base = String(pref("url") || "").trim().replace(/\/+$/, ""), token = String(pref("token") || "").trim();
  if (!/^https?:\/\/[^\/\s]+$/.test(base) || !token) return end(false, "fill in the address of the PC and the token in the settings");
  const url = cls("NSURL").URLWithString_(base + path);
  if (!url || !data) return end(false, "the request could not be made");

  const request = cls("NSMutableURLRequest").requestWithURL_(url);
  request.setHTTPMethod_("POST");
  request.setTimeoutInterval_(30);              // without any progress
  for (const [name, value] of Object.entries({ ...headers, Authorization: "Bearer " + token })) request.call("setValue:forHTTPHeaderField:", value, name);
  request.setHTTPBody_(data);

  const task = cls("NSURLSession").sharedSession().dataTaskWithRequest_(request);
  task.resume();
  waitFor(() => Number(task.call("state")) === 3, seconds, "sending", () => {
    const error = task.error(), response = task.response(), code = response ? Number(response.statusCode()) : 0;
    if (error) end(false, "not sent:", String(error.localizedDescription()));
    else if (code === 404) end(false, "the server on the PC is too old for this, update it");
    else end(code === 200, what, code === 200 ? "sent" : "refused by the PC, code " + code);
  });
}

function sendText(text, byHand) {
  if (typeof text !== "string" || !text.length || text.length > MAX_TEXT) { log("no text that can be sent"); if (byHand) tap(false); return; }
  const json = cls("NSJSONSerialization").call("dataWithJSONObject:options:error:", { type: "text", content: text }, 0, null);
  upload("/ditto", { "Content-Type": "application/json" }, json, 30, "text", byHand);
}

function sendData(data, name, byHand) {
  const size = data ? Number(data.length()) : 0;
  if (!size || size > MAX_DATA) { log(size ? "too large to send from here, share it with the shortcut instead:" : "nothing came for", name, size, "bytes"); if (byHand) tap(false); return; }
  upload("/ditto/file", { "Content-Type": "application/octet-stream", "X-Filename": encodeURIComponent(name) }, data, 900, "file", byHand);
}

const extension = type => { const t = cls("UTType").typeWithIdentifier_(type), e = t && t.preferredFilenameExtension(); return e ? String(e) : ""; };

// What was copied, by its types. A file from Files has a file address, and a text or a link next to that is only its name.
function kindOf(types) {
  const isFile = types.includes("public.file-url"), image = IMAGES.find(t => types.includes(t));
  if (image) return { kind: "image", type: image };
  if (!isFile && types.some(t => TEXTS.includes(t))) return { kind: "text" };
  if (!isFile && types.includes("public.url")) return { kind: "link" };
  const type = types.find(t => !/url$/i.test(t) && extension(t));
  return type ? { kind: "file", type } : null;
}

function nameFor(providers, type) {
  let name = "";
  try { const first = (providers || [])[0]; name = first ? String(first.suggestedName() || "") : ""; } catch (e) { log("no name:", String(e)); }
  const ending = "." + extension(type).replace("jpeg", "jpg");
  name = name || "iphone_" + Date.now();
  return /\.[A-Za-z0-9]{1,8}$/.test(name) ? name : name + ending;
}

function sendCopied(byHand) {
  const pasteboard = board(), types = pasteboard.pasteboardTypes() || [], no = why => { log(why); if (byHand) tap(false); };
  if (types.some(type => /(Concealed|Transient)Type$/.test(type))) return no("left out: a password manager marks it as concealed");
  const what = types.length ? kindOf(types) : null;
  if (!what) return no("nothing that can be sent: " + types.join(", "));

  if (what.kind === "text") return read("string", null, text => sendText(text, byHand));
  if (what.kind === "link") return read("URL", null, url => sendText(url ? String(url.absoluteString()).replace(/^(tel|sms|mailto):/i, "") : "", byHand));
  if (!byHand && !pref(what.kind === "image" ? "images" : "files")) return;      // not even read: it can be large
  const count = Number(pasteboard.numberOfItems());
  if (count > 1) log("only the first of", count, "items is sent, share them with the shortcut to send all");
  read("itemProviders", null, providers => {
    const name = nameFor(providers, what.type);
    read("dataForPasteboardType:", what.type, data => sendData(data, name, byHand));
  });
}

function look() {
  if (!pref("auto")) return;
  const count = Number(board().changeCount());
  if (count === seen) return;
  seen = count;
  sendCopied(false);
}

function sendNow() { seen = Number(board().changeCount()); sendCopied(true); }

// What was copied while sending was off is not sent afterwards.
function skipCurrent() { seen = Number(board().changeCount()); }

let wasAuto = !!pref("auto");
onPrefs(() => {
  const auto = !!pref("auto");
  if (auto && !wasAuto) skipCurrent();
  wasAuto = auto;
});
onSwitch(on => { if (on) skipCurrent(); });
every(1, look);
// jinsb has onPost only where the script lives in SpringBoard without it.
if (typeof onPost === "function") onPost(SEND_NOW, sendNow); else log("Send to PC does not work here: turn on Stay without jinsb");
log("ready");
