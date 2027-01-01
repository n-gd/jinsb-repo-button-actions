// DittoLink for jinsb, iOS 27. Sends what is copied on the iPhone to the Ditto server on a PC (server/ditto).
//
// The script lives in SpringBoard, so nothing slow may run on its main thread. An operation queue reads the pasteboard
// and NSURLSession sends. A script cannot pass a block, so it looks from time to time whether they are done.

const MAX_TEXT = 1000000, MAX_IMAGE = 20000000;
const IMAGES = [["public.png", "png"], ["public.jpeg", "jpg"], ["public.heic", "heic"]];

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

function send(body) {
  const base = String(pref("url") || "").trim().replace(/\/+$/, ""), token = String(pref("token") || "").trim();
  if (!/^https?:\/\/[^\/\s]+$/.test(base) || !token) return log("fill in the address of the PC and the token in the settings");
  const url = cls("NSURL").URLWithString_(base + "/ditto");
  const json = cls("NSJSONSerialization").call("dataWithJSONObject:options:error:", body, 0, null);
  if (!url || !json) return log("the request could not be made");

  const request = cls("NSMutableURLRequest").requestWithURL_(url);
  request.setHTTPMethod_("POST");
  request.setTimeoutInterval_(15);
  request.call("setValue:forHTTPHeaderField:", "application/json", "Content-Type");
  request.call("setValue:forHTTPHeaderField:", "Bearer " + token, "Authorization");
  request.setHTTPBody_(json);

  const task = cls("NSURLSession").sharedSession().dataTaskWithRequest_(request);
  task.resume();
  waitFor(() => Number(task.call("state")) === 3, 30, "sending", () => {
    const error = task.error(), response = task.response();
    if (error) return log("not sent:", String(error.localizedDescription()));
    const code = response ? Number(response.statusCode()) : 0;
    log(body.type, code === 200 ? "sent" : "refused by the PC, code " + code);
  });
}

function look() {
  if (!pref("auto")) return;
  const pasteboard = board(), count = Number(pasteboard.changeCount());
  if (count === seen) return;
  seen = count;

  const types = pasteboard.pasteboardTypes() || [];
  if (types.some(type => /(Concealed|Transient)Type$/.test(type))) return;      // a password manager

  const image = IMAGES.find(([type]) => types.includes(type));
  if (!image) {
    return read("string", null, text => {
      if (typeof text === "string" && text.length && text.length <= MAX_TEXT) send({ type: "text", content: text });
    });
  }
  if (!pref("images")) return;
  read("dataForPasteboardType:", image[0], data => {
    const size = data ? Number(data.length()) : 0;
    if (!size || size > MAX_IMAGE) return log("image left out,", size, "bytes");
    send({ type: "image", filename: "iphone_" + Date.now() + "." + image[1], content: data.base64EncodedStringWithOptions_(0) });
  });
}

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
log("ready");
