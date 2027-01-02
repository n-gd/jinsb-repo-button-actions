// Lyrics Probe for jinsb, iOS 27. iOS refuses to let SpringBoard DOWNLOAD the lyrics itself (the account's developer
// token is not given to SpringBoard). So this version tests the two ways that need no download:
//   1. The URL iOS already keeps with the song (lyricsURL). If it is a local file, SpringBoard may read it with no token.
//   2. The lyrics events the Music app broadcasts through MediaRemote while it plays (one per word or line, with a time).
//      We watch for those being decoded inside SpringBoard.
// It also finds the widget stack on the first page, and, if real timed lyrics turn up, draws the current line on it.
// Nothing is saved, and no lyrics text goes to the log: counts, times and lengths only.
const VERSION = "0.2", STACK = "SBHWidgetStackScrollView", EVENTS = ["_MRLyricsEventProtobuf", "_MRLyricsItemProtobuf"];
const LOOK = 2, DRAW = 0.2;
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const said = new Set(), once = text => { if (!said.has(text)) { said.add(text); log(text); } };
const gently = (what, fn) => { try { return fn(); } catch (e) { once(what + " failed: " + String(e && e.message || e)); return null; } };
let on = true, song = null, now = null, lines = null, panel = null, label = null, shown = null, heard = 0, lastHeard = 0;

function load(name, place) { if (!cls(name)) gently("loading " + name, () => cls("NSBundle").bundleWithPath_("/System/Library/" + place + ".framework").load()); return cls(name); }

// ---------------- the lyrics text (TTML), if a readable URL turns up ----------------
const seconds = text => text.split(":").reduce((all, part) => all * 60 + parseFloat(part), 0);
const plain = text => text.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([\da-f]+);/gi, (m, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&amp;/g, "&");
const times = tag => { const at = name => { const m = new RegExp("\\s" + name + '="([\\d:.]+)s?"').exec(tag); return m ? seconds(m[1]) : null; }; return [at("begin"), at("end")]; };
function parse(ttml) {
  return [...ttml.matchAll(/<p(\s[^>]*)>([\s\S]*?)<\/p>/g)].map(([, tag, inside]) => {
    const [from, to] = times(tag), words = [...inside.matchAll(/<span(\s[^>]*)>([^<]*)<\/span>/g)].map(([, t, text]) => [...times(t), plain(text)]).filter(w => w[0] !== null);
    return { from, to, words, text: plain(inside).trim() };
  }).filter(l => l.from !== null && l.text);
}
function tryURL(url, mine) {                      // a file: URL can be read with no token; anything else is only reported
    const scheme = String(ask(url, "scheme") || "?");
    if (scheme !== "file") return log("lyricsURL:", scheme, "(needs the network, maybe a token) - not read");
    const data = gently("reading lyricsURL", () => cls("NSData").dataWithContentsOfURL_(url)); if (!data) return log("lyricsURL: a file, but could not be read");
    const text = String(gently("decoding", () => cls("NSString").alloc().call("initWithData:encoding:", data, 4)) || ""); if (mine !== song) return;
    lines = parse(text); const first = lines[0];
    log("RESULT lyrics: YES from the file,", text.length, "characters, timing", (/timing="(\w+)"/.exec(text) || [])[1] || "not told", "-", lines.length, "lines with a time,", lines.filter(l => l.words.length).length, "with words", first ? "- first " + first.from + " to " + first.to : "");
}

// ---------------- what plays ----------------
function check() {
  if (!on) return;
  gently("what plays", () => {
    const N = load("MRNowPlayingRequest", "PrivateFrameworks/MediaRemote"), item = ask(N, "localNowPlayingItem"), data = ask(item, "metadata"); now = data || null;
    const app = ask(ask(ask(N, "localNowPlayingPlayerPath"), "client"), "bundleIdentifier"), id = item ? String(ask(item, "identifier")) : null;
    if (!data) { if (song !== null) log("nothing plays"); song = null; lines = null; once("no song yet: N " + !!N + ", item " + !!item); return; }
    if (id === song) return; song = id; lines = null;
    const url = ask(data, "hasLyricsURL") ? ask(data, "lyricsURL") : null;
    log("new song from", String(app), "- lyrics:", ask(data, "hasLyricsAvailable") ? !!ask(data, "lyricsAvailable") : "not told", "- has a URL:", !!url, "- at", Math.round(Number(ask(data, "calculatedPlaybackPosition"))), "of", Math.round(Number(ask(data, "duration"))), "- speed", Number(ask(data, "playbackRate")), "- lyric events so far:", heard);
    if (url) tryURL(url, id);
  });
  gently("the stack", findStack);
}

// ---------------- the lyrics events Music broadcasts ----------------
function listen() {                              // if these classes are ever built inside SpringBoard, lyrics events reach us
  for (const name of EVENTS) {
    const done = hook(name, "mergeFrom:", (self, orig, from) => {
      orig(from);
      gently("a lyric event", () => { heard++; const t = has(self, "startTime") ? Number(self.call("startTime")) : (has(self, "hasStartTime") && self.call("hasStartTime") ? "?" : "none");
        if (Date.now() - lastHeard > 1500) { lastHeard = Date.now(); log("RESULT lyric event heard in SpringBoard:", heard, "so far, this one's time", t, "- class", name); } });
    });
    log(name, "mergeFrom: hooked:", done);
  }
}

// ---------------- the stack ----------------
const onScreen = v => v.call("convertRect:toView:", v.bounds(), null).map(Number);
function findStack() {
  const width = Number(cls("UIScreen").mainScreen().bounds()[2]), all = views(STACK).filter(v => v.call("window"));
  const found = all.map(v => ({ v, r: onScreen(v) })); if (!found.length) return once("no stack on screen yet");
  for (const { v, r } of found) { const icon = ask(ask(v, "delegate"), "widgetIcon"), widgets = ask(icon, "widgets");
    once("stack " + r.map(Math.round).join(" ") + ", size " + String(ask(icon, "gridSizeClass")) + ", widgets " + (Array.isArray(widgets) ? widgets.length : "?")); }
  const fits = found.find(({ r, v }) => r[0] >= 0 && r[0] + r[2] <= width + 1 && r[2] > r[3] * 1.5 && (w => Array.isArray(w) && w.length > 1)(ask(ask(ask(v, "delegate"), "widgetIcon"), "widgets")));
  if (!fits || !lines || panel && panel.window()) return;
  clear(); const holder = fits.v.superview(), f = fits.v.frame().map(Number), color = cls("UIColor");
  panel = cls("UIView").alloc().initWithFrame_(f); panel.setBackgroundColor_(color.blackColor()); panel.setUserInteractionEnabled_(false); panel.layer().setCornerRadius_(22); panel.setClipsToBounds_(true);
  label = cls("UILabel").alloc().initWithFrame_([16, 0, f[2] - 32, f[3]]); label.setTextColor_(color.whiteColor()); label.setNumberOfLines_(0); label.setFont_(cls("UIFont").boldSystemFontOfSize_(20)); panel.addSubview_(label);
  holder.addSubview_(panel); whenGone(panel, "removeFromSuperview"); log("RESULT stack: rectangle placed at", fits.r.map(Math.round).join(" "));
}
function clear() { if (panel) gently("taking the rectangle away", () => panel.removeFromSuperview()); panel = label = shown = null; }
function draw() {
  if (!on || !panel) return; if (!lines || !now) return clear();
  gently("drawing", () => { const at = Number(now.calculatedPlaybackPosition()), line = lines.filter(l => l.from <= at).pop(), text = line ? line.text : "…"; if (text === shown) return; shown = text; label.setText_(text); });
}
log("Lyrics Probe", VERSION, "is here"); listen(); after(1, check); every(LOOK, check); every(DRAW, draw);
onSwitch(v => { on = v; if (!v) { clear(); song = now = lines = null; } });
