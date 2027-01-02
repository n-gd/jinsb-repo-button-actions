// Lyrics for jinsb, iOS 27: the timed lyrics of the song Music plays, on a page of their own in a widget stack.
// The page: iOS adds its Siri suggestions to a stack as one more data source of the stack's icon, marked as a suggestion.
// This does the same. iOS leaves suggestions out when it saves the Home Screen, so the stack itself never changes.
// What iOS shows there is a second copy of a widget the stack already has; the lyrics are drawn over it, on that page only.
// The lyrics: SpringBoard may not ask MusicKit, so amp-api.music.apple.com is asked the way the web player does it, with the
// user's own token and the web player's. Neither of them, nor any line of a song, is ever written to the log.
const VERSION = "1.0", PAGE = "com.ngd.lyrics.page", MUSIC = "com.apple.Music", STACK = "SBHWidgetStackScrollView", HOLDER = "SBHWidgetContainerViewController";
const SIZES = { Medium: "SBHIconGridSizeClassMedium", Large: "SBHIconGridSizeClassLarge", Small: "SBHIconGridSizeClassSmall" }, MOST = 10;
const STAY = { "10 s": 10, "30 s": 30, "1 min": 60, "5 min": 300, "Always": Infinity };
const BREAK = 5, INTRO = 3, PATIENCE = 8, MARGIN = 16, GAP = 10;      // seconds without a voice before the dots, ..., points
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const said = new Set(), once = text => { if (!said.has(text)) { said.add(text); log(text); } };
const gently = (what, fn) => { try { return fn(); } catch (e) { once(what + " failed: " + String(e && e.message || e)); return null; } };
const clock = () => Date.now() / 1000;
const french = /^fr/i.test(String((gently("language", () => ask(cls("NSLocale"), "preferredLanguages")) || [])[0] || ""));
const REFUSED = french ? "Apple refuse les jetons : recolle-les dans les réglages de Lyrics" : "Apple refuses the tokens: paste new ones in the settings of Lyrics";
let on = true;

// ---------------- the lyrics (TTML) ----------------
// -> { lines: [{ from, to, words: [[from, to, text]], behind: [the same], side, dots }], voices } ; side 0 first voice, 1 second, 2 all
const seconds = text => text.split(":").reduce((all, part) => all * 60 + parseFloat(part), 0);
const plain = text => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([\da-f]+);/gi, (m, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&amp;/g, "&");
const attribute = (tag, name) => (new RegExp("\\s" + name + '="([^"]*)"').exec(tag) || [])[1];
const time = (tag, name) => { const v = attribute(tag, name); return v === undefined ? null : seconds(v); };
function parseLine(tag, inside) {
  const words = [], behind = [], open = [];        // open: the <span>s around the text at hand
  for (const [, mark, text] of inside.matchAll(/(<[^>]*>)|([^<]+)/g)) {
    if (mark) { if (/^<\//.test(mark)) { if (/^<\/span/.test(mark)) open.pop(); } else if (/^<br/.test(mark)) (words.length ? words[words.length - 1] : [0, 0, ""])[2] += " "; else if (/^<span/.test(mark) && !/\/>$/.test(mark)) open.push(mark); continue; }
    const into = open.some(s => attribute(s, "ttm:role") === "x-bg") ? behind : words, own = open[open.length - 1], from = own ? time(own, "begin") : null, clean = plain(text).replace(/\s+/g, " ");
    if (from === null || !clean.trim()) { if (into.length) into[into.length - 1][2] += clean; else if (clean.trim()) into.push([null, null, clean]); } else into.push([from, time(own, "end"), clean]);
  }
  for (const list of [words, behind]) if (list.length) { list[0][2] = list[0][2].replace(/^\s+/, ""); list[list.length - 1][2] = list[list.length - 1][2].replace(/\s+$/, ""); }
  const timed = [...words, ...behind].filter(w => w[0] !== null);
  const from = time(tag, "begin") ?? (timed.length ? Math.min(...timed.map(w => w[0])) : null), to = time(tag, "end") ?? (timed.length ? Math.max(...timed.map(w => w[1] || w[0])) : null);
  if (!words.length && behind.length) words.push(...behind.splice(0));      // only voices behind: they are the line
  return { from, to, words, behind, agent: attribute(tag, "ttm:agent") || "" };
}
function parse(ttml) {
  const agents = {}; for (const [tag] of ttml.matchAll(/<ttm:agent\b[^>]*>/g)) agents[attribute(tag, "xml:id")] = attribute(tag, "type");
  const lines = [...ttml.matchAll(/<p(\s[^>]*)?>([\s\S]*?)<\/p>/g)].map(([, tag, inside]) => parseLine(tag || "", inside)).filter(l => l.from !== null && l.words.length).sort((a, b) => a.from - b.from), voices = [];
  for (const l of lines) { if (l.to === null || l.to < l.from) l.to = l.from; if (agents[l.agent] === "group") { l.side = 2; continue; } let n = voices.indexOf(l.agent); if (n < 0) n = voices.push(l.agent) - 1; l.side = n % 2; }
  const all = []; let silent = 0;                   // since when nobody sings
  for (const l of lines) { if (l.from - silent >= (silent ? BREAK : INTRO)) all.push(rest(silent, l.from)); all.push(l); silent = Math.max(silent, l.to); }
  return { lines: all, voices: voices.length };
}
function rest(from, to) { const step = (to - from) / 3; return { from, to, dots: true, side: 0, behind: [], words: [0, 1, 2].map(n => [from + n * step, from + (n + 1) * step, n < 2 ? "●  " : "●"]) }; }
// The lines sung at a time. Several at once in a duet. Between two lines the last one stays, up to the next.
function sung(lines, at) {
  const now = []; let last = -1; lines.forEach((l, i) => { if (l.from <= at) { last = i; if (at < l.to) now.push(i); } });
  return now.length ? now : last >= 0 ? [last] : [];
}

// ---------------- the network: answers come back on the main queue, so nothing freezes ----------------
let session = null; const readers = new Map();
function openSession() {
  const R = newClass("GDLyricsReader", "NSObject", {
    "URLSession:dataTask:didReceiveData:": ["v@:@@@", (self, orig, s, task, data) => { const r = readers.get(Number(task.taskIdentifier())); if (r) r.data.appendData_(data); }],
    "URLSession:task:didCompleteWithError:": ["v@:@@@", (self, orig, s, task, error) => { const n = Number(task.taskIdentifier()), r = readers.get(n); readers.delete(n); if (r) r.then(error ? 0 : Number(task.response().statusCode()), r.data); }] });
  return cls("NSURLSession").call("sessionWithConfiguration:delegate:delegateQueue:", cls("NSURLSessionConfiguration").ephemeralSessionConfiguration(), R.alloc().init(), cls("NSOperationQueue").mainQueue());
}
function get(url, headers, then) {             // then(status, NSData); status 0: no answer
  const sent = gently("a request", () => {
    session = session || openSession(); const r = cls("NSMutableURLRequest").requestWithURL_(cls("NSURL").URLWithString_(url)); r.setTimeoutInterval_(10);
    r.call("setHTTPShouldHandleCookies:", false);      // the cookie goes as it is given
    for (const k in headers) r.call("setValue:forHTTPHeaderField:", headers[k], k);
    const task = session.dataTaskWithRequest_(r); readers.set(Number(task.taskIdentifier()), { data: cls("NSMutableData").data(), then: (...a) => gently("an answer", () => then(...a)) }); task.resume(); return true;
  });
  if (!sent) then(0, null);
}
const json = data => { try { return JSON.parse(String(cls("NSString").alloc().call("initWithData:encoding:", data, 4) || "")); } catch (e) { return null; } };

// ---------------- the two tokens ----------------
let USER = "", STORE = "fr";
// What is pasted may come with its name, quotes or line breaks around it.
const cleanBearer = v => String(v || "").replace(/^[\s"']*(authorization\s*:)?\s*(bearer\s+)?/i, "").replace(/[\s"']/g, "");
const cleanUser = v => { const t = String(v || ""), m = /media-user-token["']?\s*[=:]\s*["']?([^;\s"']+)/i.exec(t); return m ? m[1] : t.replace(/[\s"';]/g, ""); };
const bearer = () => cleanBearer(pref("dev"));
function tokens() {                            // the user's own is kept in a file, for when its setting is emptied
  STORE = String(pref("store") || "fr").trim().toLowerCase() || "fr"; const typed = cleanUser(pref("user"));
  const folder = gently("the folder", () => cls("NSFileManager").defaultManager().call("URLsForDirectory:inDomains:", 9, 1)), path = folder && folder.length ? String(folder[0].path()) + "/.aml" : null;
  if (typed) { USER = typed; if (path) gently("keeping the token", () => cls("NSString").stringWithString_(typed).call("writeToFile:atomically:encoding:error:", path, true, 4, null)); }
  else if (path) USER = String(gently("reading the token", () => cls("NSString").call("stringWithContentsOfFile:encoding:error:", path, 4, null)) || "").trim();
  const b = bearer(); log("country", STORE + ", user token", USER ? USER.length + " characters" : "missing", "- developer token", !b ? "missing" : b.length + " characters" + (/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(b) ? "" : ", it does not look right: it should start with eyJ and have 2 dots"));
}
const known = new Map();                       // the last songs: store number => { lines, voices, back, ink, art }
let warned = false;
function load(s) {
  if (known.has(s.adam)) { s.words = known.get(s.adam); s.state = "ready"; return; }
  if (!USER || !bearer()) { s.state = "none"; return once("paste both tokens in the settings: there are no lyrics without them"); }
  const h = { "Authorization": "Bearer " + bearer(), "Cookie": "media-user-token=" + USER, "Origin": "https://music.apple.com", "Referer": "https://music.apple.com/" };
  const base = "https://amp-api.music.apple.com/v1/catalog/" + STORE + "/songs/" + s.adam, mine = () => on && song === s; s.state = "loading"; s.tries = (s.tries || 0) + 1;
  const first = (code, data) => { const j = code === 200 && json(data); return j && j.data && j.data[0] && j.data[0].attributes; };
  const ready = (kind, attributes) => {
    const words = parse(String(attributes.ttml)); if (!words.lines.length) { s.state = "none"; return log("this song has lyrics, but without times"); }
    s.words = words; s.state = "ready"; known.set(s.adam, words); if (known.size > 12) known.delete(known.keys().next().value);
    log("lyrics:", words.lines.length, "lines,", words.voices, words.voices === 1 ? "voice," : "voices,", words.lines.some(l => !l.dots && l.words.length > 1) ? "word by word" : "line by line"); colours(s, base, h, first); check();
  };
  const next = kinds => get(base + "/" + kinds[0], h, (code, data) => {
    if (!mine()) return; const attributes = first(code, data);
    if (attributes && attributes.ttml) return ready(kinds[0], attributes);
    if (code === 401 || code === 403) { s.state = "none"; log("Apple refuses the tokens, code", code); if (!warned) { warned = true; s.words = { voices: 1, lines: [{ from: 0, to: 1e9, side: 0, behind: [], words: [[null, null, REFUSED]] }] }; s.state = "ready"; s.until = clock() + 20; } return; }
    if (!code || code >= 500 || code === 429) { s.state = "none"; if (s.tries < 4) after(10, () => { if (mine() && s.state === "none") load(s); }); return log("no answer from Apple Music, code", code || "none"); }
    if (kinds.length > 1) return next(kinds.slice(1)); s.state = "none"; log("no timed lyrics for this song, code", code);
  });
  next(["syllable-lyrics", "lyrics"]);
}
const rgb = hex => /^[\da-f]{6}$/i.test(hex || "") ? [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) : null;
function colours(s, base, h, first) {          // Apple Music names the colours of each cover itself
  get(base, h, (code, data) => {
    const art = (first(code, data) || {}).artwork; if (!art) return once("no colours for this song, code " + (code || "none"));
    s.words.back = rgb(art.bgColor); s.words.ink = rgb(art.textColor1); s.words.art = String(art.url || "").replace("{w}", 300).replace("{h}", 300).replace("{c}", "bb").replace("{f}", "jpg"); if (song === s) dress();
  });
}

// ---------------- what plays ----------------
let song = null, playing = false, at0 = 0, set0 = 0, rate = 1, sure = false, still = null;
const position = () => at0 + (playing ? (clock() - set0) * rate : 0) + (Number(pref("shift")) || 0) / 1000;
function look() {
  const N = cls("MRNowPlayingRequest"), item = ask(N, "localNowPlayingItem"), data = ask(item, "metadata");
  if (!data) { song = null; playing = false; return; }
  const id = String(ask(item, "identifier")), adam = Number(ask(data, "iTunesStoreIdentifier")) || Number(ask(data, "lyricsAdamID")) || 0, local = ask(N, "localIsPlaying");
  rate = ask(data, "hasPlaybackRate") ? Number(data.playbackRate()) : 1; if (local) sure = true;      // (only believed once it has said yes)
  playing = rate > 0 && (!sure || !!local); at0 = Number(data.calculatedPlaybackPosition()) || 0; set0 = clock();
  if (song && song.id === id && song.adam === adam) return;
  song = { id, adam, began: clock(), state: "none" }; if (adam) load(song);      // (no number: not from Apple Music)
}

// ---------------- the page in the stack ----------------
let spot = null;                               // { icon, source, before }: where our page is
const manager = () => ask(ask(cls("SBIconController"), "sharedInstance"), "iconManager");
const list = o => Array.isArray(o) ? o : o ? o.call("allObjects") || [] : [];
const ours = icon => ask(icon, "firstIconDataSourceWithUniqueIdentifier:", PAGE);
function widgetIcons() { const root = ask(manager(), "rootFolder"); return list(ask(root, "lists")).map(l => list(ask(l, "icons")).filter(i => ask(i, "isWidgetIcon"))); }
function findIcon() {                          // the first page first, and a stack before a single widget
  const size = SIZES[pref("size")] || SIZES.Medium, pages = widgetIcons(); let full = false;
  for (const icons of pages) { const fits = icons.filter(i => String(i.gridSizeClass()) === size && list(ask(i, "widgets")).length), free = fits.filter(i => list(i.iconDataSources()).length < MOST); full = full || fits.length > free.length;
    const best = free.find(i => list(i.iconDataSources()).length > 1) || free[0]; if (best) return best; }
  once(full ? "the stack is full: iOS allows " + MOST + " widgets" : "no widget of the size " + (pref("size") || "Medium") + " on the Home Screen: add one first"); return null;
}
function add() {
  const icon = findIcon(); if (!icon) return; const model = list(icon.widgets())[0], W = cls("SBHWidget");
  const widget = W.alloc().call("initWithUniqueIdentifier:kind:extensionBundleIdentifier:containerBundleIdentifier:supportedGridSizeClasses:", PAGE, model.call("kind"), model.extensionBundleIdentifier(), ask(model, "containerBundleIdentifier"), ask(model, "supportedGridSizeClasses"));
  const source = widget.copyWithSuggestionSource_(1); if (Number(source.suggestionSource()) !== 1) throw new Error("it would be saved");
  spot = { icon, source, before: ask(icon, "lastUserSelectedDataSource") };
  ask(icon, "setStackChangeReason:", 2); icon.addIconDataSource_(source); if (!ours(icon)) { spot = null; throw new Error("iOS did not take the page"); }
  if (!said.has("kept")) { said.add("kept"); whenGone(icon, "removeFirstSuggestedIconDataSource", 0); }
  if (pref("front") !== "Never") icon.setActiveDataSource_(source);
  log("the lyrics page is in the stack,", list(icon.iconDataSources()).length, "pages with it");
}
function take(icon, source, before) {
  ask(icon, "setStackChangeReason:", 3); icon.removeIconDataSource_(source);
  if (before && !ask(icon, "lastUserSelectedDataSource") && ask(icon, "hasIconDataSource:", before)) ask(icon, "setLastUserSelectedDataSource:", before);
}
function drop() { const s = spot; spot = null; strip(); if (s) gently("taking the page out", () => { const source = ours(s.icon); if (source) take(s.icon, source, s.before); }); }
function sweep() { gently("looking for an old page", () => { for (const icon of widgetIcons().flat()) { const source = ours(icon); if (source) { take(icon, source, null); log("an old page was taken out"); } } }); }
function check() {
  if (!on) return; gently("what plays", look); const s = song, busy = !!ask(manager(), "isEditing");      // (nothing moves while the Home Screen is edited)
  if (playing) still = null; else if (still === null) still = clock();
  if (spot && !gently("the stack", () => ours(spot.icon))) { strip(); spot = null; if (s) s.closed = true; log("the page was removed from the stack: back at the next song"); }
  let want = !!s && !s.closed && s.state === "ready" && !(s.until < clock());
  if (want && !playing) want = !!spot && clock() - still < (STAY[pref("pause")] || 30);
  const wait = !!s && !!spot && playing && s.state === "loading" && clock() - s.began < PATIENCE;      // between two songs the page stays
  if (busy) { /* later */ } else if (want && !spot) { if (gently("adding the page", () => { add(); return true; }) === null) s.closed = true; }
  else if (!want && !wait && spot) drop();
  else if (want && spot.song !== s && spot.song && pref("front") === "At each song") gently("to the front", () => spot.icon.setActiveDataSource_(ours(spot.icon)));
  if (spot) { if (want) spot.song = s; gently("the page", () => { place(); if (!playing || !want) draw(); }); }      // (while it plays, the quick timer draws)
}

// ---------------- what is on the page ----------------
let page = null, Hand = null;                  // { view, back, art, blur, reel, w, h, rows: Map, of, seen }
const shade = (c, a) => cls("UIColor").call("colorWithRed:green:blue:alpha:", c[0], c[1], c[2], a);
const isOurs = c => String(ask(ask(c, "widgetDataSource"), "uniqueIdentifier")) === PAGE;
function place() {                             // iOS makes and drops the view of a page as the stack turns
  if (page && page.view.window()) return ask(page.view.superview(), "bringSubviewToFront:", page.view);
  for (const v of views(STACK)) for (const c of list(ask(ask(v, "delegate"), "childViewControllers"))) if (has(c, "widgetDataSource") && isOurs(c)) return attach(c);
}
function attach(c) {
  const holder = c.view(), [, , w, h] = holder.bounds().map(Number); if (!w || !h) return;
  if (!page || page.w !== w || page.h !== h) { strip(); page = build(w, h); dress(); }
  const round = Number(ask(holder, "_continuousCornerRadius")) || 22; if (has(page.view, "_setContinuousCornerRadius:")) page.view.call("_setContinuousCornerRadius:", round); else page.view.layer().setCornerRadius_(round);
  holder.addSubview_(page.view); page.seen = null; draw();
}
function build(w, h) {
  const box = () => cls("UIView").alloc().initWithFrame_([0, 0, w, h]), view = box(), reel = box(), art = cls("UIImageView").alloc().initWithFrame_([0, 0, w, h]), blur = cls("UIVisualEffectView").alloc().initWithFrame_([0, 0, w, h]);
  view.setClipsToBounds_(true); art.setContentMode_(2); art.setClipsToBounds_(true); blur.setEffect_(cls("UIBlurEffect").effectWithStyle_(2)); for (const v of [art, blur, reel]) view.addSubview_(v);
  Hand = Hand || newClass("GDLyricsHand", "NSObject", { "touched:": ["v@:@", (self, orig, g) => { gently("a touch", () => touched(g)); }] }).alloc().init();
  view.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().call("initWithTarget:action:", Hand, "touched:")); whenGone(view, "removeFromSuperview", 0);
  return { view, art, blur, reel, w, h, rows: new Map(), of: null, seen: null };
}
function strip() { const p = page; page = null; if (p) gently("clearing the page", () => p.view.removeFromSuperview()); }
function dress() {                             // the background; the text takes its colour when it is drawn
  const p = page; if (!p) return; const words = song && song.words || {}, style = pref("back"), blurred = style === "Blurred cover" && !!words.art;
  p.ink = style !== "Black" && !blurred && words.back && words.ink || [1, 1, 1]; p.view.setBackgroundColor_(shade(style === "Black" ? [0, 0, 0] : words.back || [0.11, 0.11, 0.12], 1));
  p.art.setHidden_(!blurred); p.blur.setHidden_(!blurred); empty(p);
  if (blurred && p.pictured !== words.art) { p.pictured = words.art; p.art.setImage_(null); get(words.art, {}, (code, data) => { if (code === 200 && page && page.pictured === words.art) page.art.setImage_(cls("UIImage").imageWithData_(data)); }); }
  draw();
}
function empty(p) { for (const r of p.rows.values()) r.label.removeFromSuperview(); p.rows.clear(); p.of = null; p.seen = null; p.top = null; }
const fontSize = () => Number(pref("text")) || 20;
// The words that were sung are full, the others faint. The voices behind are smaller, on a line of their own.
function write(r, at, live) {
  const l = r.line, count = ws => !live || pref("words") === false ? ws.length : ws.filter(w => w[0] === null || w[0] <= at).length, n = count(l.words), m = count(l.behind), key = (live ? "+" : "-") + n + "/" + m; if (r.key === key) return; r.key = key;
  const text = cls("NSMutableAttributedString").alloc().init(), put = (s, size, a) => { if (s) text.appendAttributedString_(cls("NSAttributedString").alloc().call("initWithString:attributes:", s, { NSFont: cls("UIFont").boldSystemFontOfSize_(size), NSColor: shade(page.ink, a) })); };
  const part = (ws, k, size, lead, full) => { const s = ws.slice(0, k).map(w => w[2]).join(""), t = ws.slice(k).map(w => w[2]).join(""); put(lead + s, size, full); put(t, size, full * 0.45); };
  part(l.words, n, l.dots ? fontSize() * 0.7 : fontSize(), "", 1); if (l.behind.length) part(l.behind, m, Math.round(fontSize() * 0.7), "\n", 0.8);
  r.label.setAttributedText_(text);
}
const SIDES = { Left: 0, Center: 1, Right: 2 };
function align(l, voices) {                    // a duet: the second voice on the other side, all together in the middle
  const own = SIDES[pref("align")] ?? 0; if (voices < 2 || pref("duet") === false) return own; return l.side === 2 ? 1 : l.side === 1 ? own === 2 ? 0 : 2 : own === 1 ? 0 : own;
}
function row(p, words, i) {
  let r = p.rows.get(i); if (r) return r; const line = words.lines[i], label = cls("UILabel").alloc().initWithFrame_([0, 0, 10, 10]), width = p.w - 2 * MARGIN;
  r = { line, label, key: "", y: 0, h: 0, alpha: -1 }; label.setNumberOfLines_(0); label.setTextAlignment_(align(line, words.voices)); write(r, 0, false); r.h = Math.ceil(Number(label.sizeThatFits_([width, 10000])[1]));
  const above = p.rows.get(i - 1), below = p.rows.get(i + 1); r.y = above ? above.y + above.h + GAP : below ? below.y - GAP - r.h : 0;
  label.setFrame_([MARGIN, r.y, width, r.h]); p.reel.addSubview_(label); p.rows.set(i, r); return r;
}
function glide(layer, key, by) {               // from where it was to where it is now
  const a = cls("CABasicAnimation").animationWithKeyPath_(key); a.setFromValue_(by); a.setToValue_(0); a.setAdditive_(true); a.setDuration_(0.35);
  a.setTimingFunction_(cls("CAMediaTimingFunction").functionWithName_("easeInEaseOut")); layer.call("addAnimation:forKey:", a, "GD" + key);
}
function draw() {
  const p = page, s = song; if (!on || !p || !spot) return;
  if (!s || s.state !== "ready" || !s.words) { if (p.of) empty(p); return; }
  const { lines } = s.words, at = position(), now = sung(lines, at); if (p.of !== s.words) { empty(p); p.of = s.words; }
  const live = i => now.includes(i) && !(lines[i].dots && at >= lines[i].to), focus = now.length ? now : [0], seen = focus.join() + (now.length ? "" : "?") + playing;
  if (p.seen !== seen) {
    p.seen = seen; const first = focus[0], last = focus[focus.length - 1], around = Number(pref("around") ?? 2), jump = !p.rows.has(first);
    if (jump) empty(p), p.of = s.words, p.seen = seen;
    for (let i = first; i <= Math.min(last + around, lines.length - 1); i++) row(p, s.words, i); for (let i = first - 1; i >= Math.max(0, first - around); i--) row(p, s.words, i);
    for (const [i, r] of [...p.rows]) { if (i < first - around - 1 || i > last + around) { r.label.removeFromSuperview(); p.rows.delete(i); continue; }
      const away = i < first ? first - i : i > last ? i - last : 0, lit = live(i), gone = lines[i].dots && i < first; const alpha = away > around || gone ? 0 : lit ? 1 : away ? [0, 0.4, 0.2][Math.min(away, 2)] : now.includes(i) ? 1 : 0.5, final = alpha * (playing ? 1 : 0.6);
      if (r.alpha !== final) { const old = r.alpha; r.alpha = final; r.label.setAlpha_(final); if (old >= 0 && !jump) glide(r.label.layer(), "opacity", old - final); } }
    // the middle of what is sung is the middle of the page, whatever its height; if two lines do not fit, the newest
    const a = p.rows.get(first), b = p.rows.get(last), tall = b.y + b.h - a.y > p.h, middle = ((tall ? b.y : a.y) + b.y + b.h) / 2, top = Math.round(p.h / 2 - middle), old = p.top;
    if (top !== old) { p.top = top; p.reel.setFrame_([0, top, p.w, p.h]); if (old !== null && !jump) glide(p.reel.layer(), "position.y", old - top); }
  }
  for (const [i, r] of p.rows) write(r, at, live(i));
}
function touched(g) {
  const what = pref("tap"), media = () => ask(cls("SBMediaController"), "sharedInstance"), command = (n, o) => media().call("_sendMediaCommand:options:", n, o);
  if (what === "Nothing") return; if (what === "Play / Pause") { command(2, {}); return after(0.3, check); }
  if (what === "Jump to the line") { const y = Number(g.locationInView_(page.reel)[1]), r = [...page.rows.values()].find(r => r.alpha > 0 && y >= r.y - GAP / 2 && y < r.y + r.h + GAP / 2); if (r && r.line.to < 1e9) { command(24, { kMRMediaRemoteOptionPlaybackPosition: r.line.from }); after(0.3, check); } return; }
  cls("UIApplication").sharedApplication().call("launchApplicationWithIdentifier:suspended:", MUSIC, false);
}

// ---------------- start ----------------
log("Lyrics", VERSION, "is here"); tokens(); sweep();
gently("the hook", () => hook(HOLDER, "viewWillAppear:", (self, orig, animated) => { orig(animated); if (on && spot) gently("the page", () => { if (isOurs(self)) attach(self); }); }));
after(1, check); every(1, check); every(0.1, () => { if (on && page && spot && playing) gently("drawing", draw); });
const accountNow = () => [pref("user"), pref("dev"), pref("store")].join("\n"); let account = accountNow(), size = pref("size");
onPrefs(() => {                                // what is changed shows at once
  if (account !== accountNow()) { account = accountNow(); tokens(); warned = false; known.clear(); song = null; }
  if (size !== pref("size")) { size = pref("size"); drop(); } if (song) song.closed = false; if (page) gently("the page", dress); check();
});
onSwitch(v => { on = v; if (v) check(); else { drop(); song = null; playing = false; } });
