// Lyrics Probe for jinsb, iOS 27. iOS refuses to let SpringBoard fetch the lyrics through its own MusicKit (no developer
// token). So this version tests the two ways that are left:
//   A. "try anyway": is there a lyrics view drawn by iOS itself inside SpringBoard (the now-playing card)? We look for one.
//   B. the cookie way: with your Apple Music user token (media-user-token) and the web player's public token, ask
//      amp-api.music.apple.com for the timed lyrics (word by word) over plain HTTPS, the way a normal app would. This needs
//      no MusicKit, so it sidesteps the wall. If it works, the widget is possible.
// The network is done the way DittoLink does it (a session whose answers come back on the main queue), so nothing freezes.
// Your token is kept in a file, not in a setting, so it does not stay in the log. No lyrics text is ever logged: counts only.
const VERSION = "0.5", STACK = "SBHWidgetStackScrollView", EVENTS = ["_MRLyricsEventProtobuf", "_MRLyricsItemProtobuf"];
const LOOK = 2, DRAW = 0.2;
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const said = new Set(), once = text => { if (!said.has(text)) { said.add(text); log(text); } };
const gently = (what, fn) => { try { return fn(); } catch (e) { once(what + " failed: " + String(e && e.message || e)); return null; } };
let on = true, song = null, now = null, lines = null, panel = null, label = null, shown = null, heard = 0, lastHeard = 0;
let TOKEN = "", STORE = "fr", DEV = "";

// ---------------- the lyrics text (TTML) ----------------
const seconds = text => text.split(":").reduce((all, part) => all * 60 + parseFloat(part), 0);
const plain = text => text.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([\da-f]+);/gi, (m, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&amp;/g, "&");
const times = tag => { const at = name => { const m = new RegExp("\\s" + name + '="([\\d:.]+)s?"').exec(tag); return m ? seconds(m[1]) : null; }; return [at("begin"), at("end")]; };
function parse(ttml) {
  return [...ttml.matchAll(/<p(\s[^>]*)>([\s\S]*?)<\/p>/g)].map(([, tag, inside]) => {
    const [from, to] = times(tag), words = [...inside.matchAll(/<span(\s[^>]*)>([^<]*)<\/span>/g)].map(([, t, text]) => [...times(t), plain(text)]).filter(w => w[0] !== null);
    return { from, to, words, text: plain(inside).trim() };
  }).filter(l => l.from !== null && l.text);
}

// ---------------- the network (answers come back on the main queue, so no freeze) ----------------
let session = null; const readers = new Map();
function openSession() {
  const ended = (task, ok) => { const n = Number(task.taskIdentifier()), r = readers.get(n); readers.delete(n); if (r) r.then(ok ? task.response() : null, r.data); };
  const R = newClass("LyricsProbeReader", "NSObject", {
    "URLSession:dataTask:didReceiveData:": ["v@:@@@", (self, orig, s, task, data) => { const r = readers.get(Number(task.taskIdentifier())); if (r) r.data.appendData_(data); }],
    "URLSession:task:didCompleteWithError:": ["v@:@@@", (self, orig, s, task, error) => ended(task, !error)] });
  return cls("NSURLSession").call("sessionWithConfiguration:delegate:delegateQueue:", cls("NSURLSessionConfiguration").ephemeralSessionConfiguration(), R.alloc().init(), cls("NSOperationQueue").mainQueue());
}
function get(url, headers, secs, then) {                 // then(status, text); status 0 = no answer
  const ok = gently("request", () => {
    session = session || openSession(); const u = cls("NSURL").URLWithString_(url); if (!u) { then(0, null); return true; }
    const req = cls("NSMutableURLRequest").requestWithURL_(u); req.setTimeoutInterval_(secs);
    req.call("setHTTPShouldHandleCookies:", false);      // send our own Cookie header as-is, do not let the session replace it
    for (const k in headers) req.call("setValue:forHTTPHeaderField:", headers[k], k);
    const task = session.dataTaskWithRequest_(req), n = Number(task.taskIdentifier());
    readers.set(n, { data: cls("NSMutableData").data(), then: (resp, data) => then(resp ? Number(resp.statusCode()) : 0, data ? String(cls("NSString").alloc().call("initWithData:encoding:", data, 4) || "") : null) });
    task.resume(); after(secs + 0.5, () => { if (readers.has(n)) { readers.delete(n); gently("cancel", () => task.call("cancel")); then(0, null); } }); return true;
  });
  if (!ok) then(0, null);
}

// ---------------- B. the cookie way ----------------
// What is pasted may come with its name, quotes or line breaks around it.
const cleanBearer = v => String(v || "").replace(/^[\s"']*(authorization\s*:)?\s*(bearer\s+)?/i, "").replace(/[\s"']/g, "");
const cleanUser = v => { const t = String(v || ""), m = /media-user-token["']?\s*[=:]\s*["']?([^;\s"']+)/i.exec(t); return m ? m[1] : t.replace(/[\s"';]/g, ""); };
const shape = t => /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(t) ? "looks right" : "does NOT look right (it should start with eyJ and have 2 dots)";
function devToken(then) {
  const typed = cleanBearer(pref("dev"));                  // the one pasted always wins over the one found earlier
  if (typed) { log("dev token: from the settings,", typed.length, "characters,", shape(typed)); return then(typed); }
  if (DEV) { log("dev token: the one found on its own, the setting is empty"); return then(DEV); }
  get("https://music.apple.com/us/browse", { "User-Agent": UA }, 6, (st, html) => {
    const files = html ? (html.match(/\/assets\/[^"']*\.js/g) || []) : []; const js = files.find(x => /index/.test(x)) || files[0];
    if (!js) { log("dev token: no JS bundle from music.apple.com (HTTP " + st + ")"); return then(null); }
    get("https://music.apple.com" + js, { "User-Agent": UA }, 8, (s2, code) => {
      const all = code ? (code.match(/eyJ[\w-]{20,}\.[\w-]{20,}\.[\w-]{20,}/g) || []) : []; DEV = all.sort((a, b) => b.length - a.length)[0] || "";
      log("dev token:", DEV ? "found, length " + DEV.length : "not in the bundle (HTTP " + s2 + ")"); then(DEV || null);
    });
  });
}
function cookieWay(adamID, mine) {
  if (!TOKEN) return log("cookie: put your media-user-token in the settings to test this way");
  devToken(dev => {
    if (mine !== song || !on) return; if (!dev) return log("RESULT cookie: no developer token, cannot try");
    const h = { "Authorization": "Bearer " + dev, "Cookie": "media-user-token=" + TOKEN, "Origin": "https://music.apple.com", "Referer": "https://music.apple.com/" };
    const kinds = ["syllable-lyrics", "lyrics"];
    function tryKind(i) {
      const kind = kinds[i]; if (!kind || mine !== song || !on) return;
      get("https://amp-api.music.apple.com/v1/catalog/" + STORE + "/songs/" + adamID + "/" + kind, h, 7, (st, body) => {
        if (mine !== song || !on) return;
        let j = null; try { j = JSON.parse(body); } catch (e) {}
        if (!body || !j) return log("cookie", kind, "HTTP", st, body ? "(not JSON: " + body.slice(0, 80).replace(/https?:\S+/g, "(url)") + ")" : "no answer"), tryKind(i + 1);
        if (j.errors) return log("cookie", kind, "HTTP", st, "error", JSON.stringify(j.errors).replace(/https?:\S+/g, "(url)").slice(0, 200)), tryKind(i + 1);
        const attr = j.data && j.data[0] && j.data[0].attributes, ttml = attr && attr.ttml;
        if (!ttml) return log("cookie", kind, "HTTP", st, "no ttml, keys", Object.keys(attr || {}).join(",") || "(none)"), tryKind(i + 1);
        lines = parse(String(ttml)); const first = lines[0];
        log("RESULT cookie: YES with", kind, "- HTTP", st, "-", String(ttml).length, "chars, timing", (/timing="(\w+)"/.exec(ttml) || [])[1] || "?", "-", lines.length, "lines,", lines.filter(l => l.words.length).length, "with words", first ? "- first " + first.from + " to " + first.to : "");
      });
    }
    tryKind(0);
  });
}

// ---------------- A. a lyrics view iOS draws inside SpringBoard ----------------
function scanLyricViews() {
  const wins = ask(cls("UIApplication").sharedApplication(), "windows") || []; let n = 0;
  const walk = v => { if (!v || n > 6000) return; n++; const cn = String(v.className()); if (/lyric/i.test(cn)) once("Route A: a view named " + cn + " is on screen"); for (const s of ask(v, "subviews") || []) walk(s); };
  gently("scan", () => { for (const w of wins) walk(w); });
}

// ---------------- what plays ----------------
function check() {
  if (!on) return;
  gently("what plays", () => {
    const N = cls("MRNowPlayingRequest"), item = ask(N, "localNowPlayingItem"), data = ask(item, "metadata"); now = data || null;
    const app = ask(ask(ask(N, "localNowPlayingPlayerPath"), "client"), "bundleIdentifier"), id = item ? String(ask(item, "identifier")) : null;
    if (!data) { if (song !== null) log("nothing plays"); song = null; lines = null; once("no song yet: N " + !!N + ", item " + !!item); return; }
    if (id === song) return; song = id; lines = null;
    const adam = Number(ask(data, "iTunesStoreIdentifier")) || Number(ask(data, "lyricsAdamID")) || 0;
    log("new song from", String(app), "- lyrics:", ask(data, "hasLyricsAvailable") ? !!ask(data, "lyricsAvailable") : "not told", "- store number:", adam || "none", "- at", Math.round(Number(ask(data, "calculatedPlaybackPosition"))), "of", Math.round(Number(ask(data, "duration"))), "- lyric events so far:", heard);
    if (adam) cookieWay(adam, id); else log("cookie: this song has no Apple Music number");
  });
  gently("the stack", findStack); if (song) scanLyricViews();
}

// ---------------- the lyrics events Music broadcasts ----------------
function listen() {
  for (const name of EVENTS) gently("hook " + name, () => log(name, "mergeFrom: hooked:", hook(name, "mergeFrom:", (self, orig, from) => {
    orig(from); gently("a lyric event", () => { heard++; const t = has(self, "startTime") ? Number(self.call("startTime")) : "?"; if (Date.now() - lastHeard > 1500) { lastHeard = Date.now(); log("RESULT lyric event heard in SpringBoard:", heard, "so far, time", t, "- class", name); } });
  })));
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

// ---------------- the token, kept out of the log ----------------
function file(name) { const u = gently("docs dir", () => cls("NSFileManager").defaultManager().call("URLsForDirectory:inDomains:", 9, 1)); return u && u.length ? String(u[0].path()) + "/" + name : null; }
function loadToken() {
  STORE = String(pref("store") || "fr").trim() || "fr";
  const typed = cleanUser(pref("user")), path = file(".aml");
  if (typed) { if (path) gently("saving the token", () => cls("NSString").stringWithString_(typed).call("writeToFile:atomically:encoding:error:", path, true, 4, null)); gently("clearing the setting", () => pref("user", "")); TOKEN = typed; }
  else if (path) TOKEN = String(gently("reading the token", () => cls("NSString").call("stringWithContentsOfFile:encoding:error:", path, 4, null)) || "").trim();
  log("settings: store", STORE, "- token", TOKEN ? "set (" + TOKEN.length + " characters, kept in a file)" + (/^eyJ/.test(TOKEN) ? " - this looks like the Bearer, not the user token" : "") : "empty");
}

log("Lyrics Probe", VERSION, "is here"); loadToken(); listen(); after(1, check); every(LOOK, check); every(DRAW, draw);
onPrefs(() => { loadToken(); song = null; });      // the song playing is tried again with the new settings
onSwitch(v => { on = v; if (!v) { clear(); song = now = lines = null; } });
