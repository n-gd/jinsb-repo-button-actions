// Lyrics Probe for jinsb, iOS 27. Two questions before a lyrics widget is written:
//   1. Does SpringBoard get the lyrics of the song in Apple Music, with the time of each line and word? It asks with iOS's own
//      request, the signed-in account's. The answer comes on another thread, where no JavaScript may run: a promise of
//      AppleMediaServices takes it, and is looked at from here.
//   2. Is the widget stack on the Home Screen within reach? A black rectangle with the current line goes on top of it.
// Nothing is saved, and no lyrics go to the log: counts and times only.
const VERSION = "0.1", STACK = "SBHWidgetStackScrollView", ASKERS = ["MPStoreLyricsMusicKitRequestOperation", "MPStoreLyricsRequestOperation"];
const LOOK = 2, DRAW = 0.2, WAIT = 15;
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const said = new Set(), once = text => { if (!said.has(text)) { said.add(text); log(text); } };
const gently = (what, fn) => { try { return fn(); } catch (e) { once(what + " failed: " + String(e && e.message || e)); return null; } };
let on = true, song = null, now = null, lines = null, panel = null, label = null, shown = null, promise = null, asker = null;      // iOS does not hold the last two

function load(name, place) {
  if (!cls(name)) { const b = cls("NSBundle").bundleWithPath_("/System/Library/" + place + ".framework"); log(name, "was not loaded, loading:", !!ask(b, "load")); }
  return cls(name);
}

// ---------------- the lyrics ----------------
const seconds = text => text.split(":").reduce((all, part) => all * 60 + parseFloat(part), 0);      // 12.3, 1:02.3 or 1:00:02.3
const plain = text => text.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([\da-f]+);/gi, (m, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&amp;/g, "&");
const times = tag => { const at = name => { const m = new RegExp("\\s" + name + '="([\\d:.]+)s?"').exec(tag); return m ? seconds(m[1]) : null; }; return [at("begin"), at("end")]; };
function parse(ttml) {
  return [...ttml.matchAll(/<p(\s[^>]*)>([\s\S]*?)<\/p>/g)].map(([, tag, inside]) => {
    const [from, to] = times(tag), words = [...inside.matchAll(/<span(\s[^>]*)>([^<]*)<\/span>/g)].map(([, t, text]) => [...times(t), plain(text)]).filter(w => w[0] !== null);
    return { from, to, words, text: plain(inside).trim() };
  }).filter(l => l.from !== null && l.text);
}
function request(ids, n, mine) {                // one way after the other, until one gives lyrics
  const name = ASKERS[n]; if (!name) return log("RESULT lyrics: none of the ways worked");
  const next = () => { if (mine === song) request(ids, n + 1, mine); };
  const sent = gently(name, () => {
    const Op = load(name, "Frameworks/MediaPlayer"), P = load("AMSPromise", "PrivateFrameworks/AppleMediaServices"); if (!Op || !P) { log(name, "or AMSPromise is not there"); return false; }
    promise = P.alloc().init(); asker = Op.alloc().init(); asker.setSongAdamID_(ids[0]); asker.setResponseHandler_(promise.completionHandlerAdapter()); asker.start(); return true;
  });
  if (!sent) return next();
  const p = promise, began = Date.now();
  const look = () => {
    if (mine !== song || !on) return; const over = gently("waiting", () => !!p.isFinished());
    if (!over) { if (over === null || Date.now() - began > WAIT * 1000) { log(name, "no answer after", WAIT, "s"); return next(); } return after(0.3, look); }
    const got = gently("the answer", () => p.promiseResult()), ttml = gently("the text", () => ask(ask(got, "result"), "lyricsContent")), error = gently("the error", () => ask(got, "error"));
    if (!ttml) { log(name, "no lyrics:", error ? String(ask(error, "domain")) + " " + Number(ask(error, "code")) + " " + String(ask(error, "description")).replace(/https?:\S+/g, "(address)").slice(0, 500) : "no error either"); return next(); }
    const text = String(ttml); lines = parse(text); const first = lines[0];
    log("RESULT lyrics: YES with", name, "after", Date.now() - began, "ms,", text.length, "characters, timing", (/timing="(\w+)"/.exec(text) || [])[1] || "not told", "-", lines.length, "lines with a time,", lines.filter(l => l.words.length).length, "with words", first ? "- first line " + first.from + " to " + first.to + ", words at " + first.words.slice(0, 5).map(w => w[0]).join(" ") : "- starts " + text.slice(0, 80).replace(/>[^<]+</g, "><"));
  };
  after(0.3, look);
}

// ---------------- what plays ----------------
function check() {
  if (!on) return;
  gently("what plays", () => {
    const N = load("MRNowPlayingRequest", "PrivateFrameworks/MediaRemote"), item = ask(N, "localNowPlayingItem"), data = ask(item, "metadata"); now = data || null;
    const app = ask(ask(ask(N, "localNowPlayingPlayerPath"), "client"), "bundleIdentifier"), id = item ? String(ask(item, "identifier")) : null;
    if (!data) { if (song !== null) log("nothing plays"); song = null; lines = null; once("no song yet: N " + !!N + ", item " + !!item); return; }
    if (id === song) return; song = id; lines = null;
    const ids = ["lyricsAdamID", "iTunesStoreIdentifier", "iTunesStoreSubscriptionIdentifier"].map(k => Number(ask(data, k)) || 0);
    log("new song from", String(app), "- lyrics:", ask(data, "hasLyricsAvailable") ? !!ask(data, "lyricsAvailable") : "not told", "- numbers:", ids.map(i => i ? "yes" : "no").join(" "), "- at", Number(ask(data, "calculatedPlaybackPosition")), "of", Number(ask(data, "duration")), "- speed", Number(ask(data, "playbackRate")));
    const usable = ids.filter(Boolean); if (usable.length) request(usable, 0, id); else log("RESULT lyrics: this song has no Apple Music number");
  });
  gently("the stack", findStack);
}

// ---------------- the stack ----------------
const onScreen = v => v.call("convertRect:toView:", v.bounds(), null).map(Number);
function findStack() {
  const width = Number(cls("UIScreen").mainScreen().bounds()[2]), all = views(STACK).filter(v => v.call("window"));
  const found = all.map(v => ({ v, r: onScreen(v) })); if (!found.length) return once("no stack on screen yet");
  for (const { v, r } of found) {
    const host = ask(v, "delegate"), icon = ask(host, "widgetIcon"), widgets = ask(icon, "widgets");
    once("stack " + r.map(Math.round).join(" ") + ", size " + String(ask(icon, "gridSizeClass")) + ", widgets " + (Array.isArray(widgets) ? widgets.length : "?") + ", shown " + Number(ask(icon, "indexOfActiveDataSource")) + ", owner " + String(ask(host, "className")));
  }
  const fits = found.find(({ v, r }) => r[0] >= 0 && r[0] + r[2] <= width + 1 && r[2] > r[3] * 1.5 && (w => Array.isArray(w) && w.length > 1)(ask(ask(ask(v, "delegate"), "widgetIcon"), "widgets")));
  if (!fits || !lines || panel && panel.window()) return;
  clear(); const holder = fits.v.superview(), f = fits.v.frame().map(Number), color = cls("UIColor");
  panel = cls("UIView").alloc().initWithFrame_(f); panel.setBackgroundColor_(color.blackColor()); panel.setUserInteractionEnabled_(false); panel.layer().setCornerRadius_(22); panel.setClipsToBounds_(true);
  label = cls("UILabel").alloc().initWithFrame_([16, 0, f[2] - 32, f[3]]); label.setTextColor_(color.whiteColor()); label.setNumberOfLines_(0); label.setFont_(cls("UIFont").boldSystemFontOfSize_(20)); panel.addSubview_(label);
  holder.addSubview_(panel); whenGone(panel, "removeFromSuperview"); log("RESULT stack: rectangle placed on the stack at", fits.r.map(Math.round).join(" "));
}
function clear() { if (panel) gently("taking the rectangle away", () => panel.removeFromSuperview()); panel = label = shown = null; }
function draw() {
  if (!on || !panel) return; if (!lines || !now) return clear();
  gently("drawing", () => {
    const at = Number(now.calculatedPlaybackPosition()), line = lines.filter(l => l.from <= at).pop(), text = line ? line.text : "…"; if (text === shown) return; shown = text; label.setText_(text);
  });
}
log("Lyrics Probe", VERSION, "is here"); after(1, check); every(LOOK, check); every(DRAW, draw);
onSwitch(v => { on = v; if (!v) { clear(); song = now = lines = null; } });
