// Lyrics for jinsb, iOS 27: the timed lyrics of the song Music plays, on a page of their own in a widget stack, on
// the Lock Screen and in StandBy. On the Lock Screen they are a view of their own, in what SpringBoard shows itself.
// The page: iOS adds its Siri suggestions to a stack as one more data source of the stack's icon, marked as a suggestion.
// This does the same. iOS leaves suggestions out when it saves the Home Screen, so the stack itself never changes.
// iOS only takes a page with a real widget, so it gets one of a seldom used app; the lyrics are drawn over it.
// The lyrics: SpringBoard may not ask MusicKit, so amp-api.music.apple.com is asked the way the web player does it, with the
// user's own token and the web player's. Neither of them, nor any line of a song, is ever written to the log.
const VERSION = "1.5", PAGE = "com.ngd.lyrics.page", NIGHTPAGE = PAGE + ".night", MUSIC = "com.apple.Music", STACK = "SBHWidgetStackScrollView", HOLDER = "SBHWidgetContainerViewController";
const SIZES = { Medium: "SBHIconGridSizeClassMedium", Large: "SBHIconGridSizeClassLarge", Small: "SBHIconGridSizeClassSmall" }, MOST = 10;
const STAY = { "10 s": 10, "30 s": 30, "1 min": 60, "5 min": 300, "Always": Infinity };
const BREAK = 5, INTRO = 3, PATIENCE = 8, MARGIN = 16, GAP = 11;      // seconds without a voice before the dots, ..., points
const UNSUNG = 0.5, NEAR = [1, 0.26, 0.14], SMALL = 0.94, CLEAR = 0.56;      // how bright: words to come, lines around; the size of those; the part of the page that is not faded
// a picture, 1 x 100: see-through at the top and at the bottom. (A gradient layer wants CGColors, which a script must not pass.)
const FADE = "iVBORw0KGgoAAAANSUhEUgAAAAEAAABkCAYAAABHLFpgAAAAaUlEQVR42mNggAJmEMEJIgRBhAyI0AARZiDCFUSEgog0EFEOIjpAxEwQsQpE7AIRJ0HEdRDxGES8AxHfQMQfEPF/lCBA/IEH2Dt4IF6HB+wueGDPhEdAOTxSQuERZQaPPBl4hHLCI5kBAHGiTbP3Csd7AAAAAElFTkSuQmCC";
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
  if (typed) { USER = typed; if (path) gently("keeping the token", () => cls("NSFileManager").defaultManager().call("createFileAtPath:contents:attributes:", path, cls("NSJSONSerialization").call("dataWithJSONObject:options:error:", [typed], 0, null), null)); }
  else if (path) USER = String(gently("reading the token", () => cls("NSString").call("stringWithContentsOfFile:encoding:error:", path, 4, null)) || "").replace(/^\["|"\]$/g, "").trim();
  const b = bearer(); log("country", STORE + ", user token", USER ? USER.length + " characters" : "missing", "- developer token", !b ? "missing" : b.length + " characters" + (/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(b) ? "" : ", it does not look right: it should start with eyJ and have 2 dots"));
}
const known = new Map();                       // the last songs: store number => { lines, voices, back, art }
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
    s.words.back = rgb(art.bgColor); s.words.art = String(art.url || "").replace("{w}", 300).replace("{h}", 300).replace("{c}", "bb").replace("{f}", "jpg"); if (song === s) for (const p of [page, extra.night, extra.lock]) dress(p);
  });
}

// ---------------- what plays ----------------
let song = null, lost = 0, playing = false, at0 = 0, set0 = 0, rate = 1, sure = false, still = null;
const position = () => at0 + (playing ? (clock() - set0) * rate : 0) + (Number(pref("shift")) || 0) / 1000;
function look() {
  const N = cls("MRNowPlayingRequest"), item = ask(N, "localNowPlayingItem"), data = ask(item, "metadata");
  if (!data) { lost = lost || clock(); if (clock() - lost >= 5) { song = null; playing = false; } return; }      // (it is missing for a moment now and then)
  lost = 0;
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
// The widget behind the lyrics: of an app that has none on the Home Screen, so that nothing is there twice.
const SELDOM = ["com.apple.tips", "com.apple.stocks", "com.apple.iBooks", "com.apple.tv", "com.apple.podcasts", "com.apple.freeform", "com.apple.news", "com.apple.Home", "com.apple.shortcuts", "com.apple.reminders", "com.apple.mobilenotes", "com.apple.Maps", MUSIC];
function lend(icon, m = manager(), icons = widgetIcons().flat()) {      // -> [kind, extension, app, sizes]
  const size = String(icon.gridSizeClass()), provider = ask(m, "widgetExtensionProvider"), there = new Set(icons.flatMap(i => list(i.widgets())).map(w => String(ask(w, "containerBundleIdentifier") || "") + " " + String(ask(w, "extensionBundleIdentifier") || "")));
  for (const app of SELDOM) { const found = gently("the widget of " + app, () => {
    if ([...there].some(t => t.startsWith(app + " ") || t.includes(" " + app + "."))) return null; const d = ask(provider, "sbh_defaultDescriptorForContainerBundleIdentifier:", app); if (!d) return null;
    const kind = d.call("kind"), extension = d.extensionBundleIdentifier(), owner = ask(ask(d, "extensionIdentity"), "containerBundleIdentifier") || app, sizes = m.call("supportedGridSizeClassesForWidgetWithKind:extensionBundleIdentifier:containerBundleIdentifier:", kind, extension, owner);
    return sizes.containsGridSizeClass_(size) ? [kind, extension, owner, sizes] : null; }); if (found) { once("behind the lyrics: the widget of " + app); return found; } }
  const w = list(icon.widgets())[0]; once("behind the lyrics: a widget of the stack, no other one fits"); return [w.call("kind"), w.extensionBundleIdentifier(), ask(w, "containerBundleIdentifier"), ask(w, "supportedGridSizeClasses")];
}
function add() {
  const icon = findIcon(); if (!icon) return;
  const widget = cls("SBHWidget").alloc().call("initWithUniqueIdentifier:kind:extensionBundleIdentifier:containerBundleIdentifier:supportedGridSizeClasses:", PAGE, ...lend(icon));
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
  if (spot && !gently("the stack", () => ours(spot.icon))) { strip(); spot = null; if (s && (busy || (s.back = (s.back || 0) + 1) > 5)) s.closed = true; log("the page was removed from the stack:", s && s.closed ? "back at the next song" : "it is put back"); }
  else if (spot && Number(ask(gently("the stack", () => ours(spot.icon)), "suggestionSource")) !== 1) drop();      // (kept by the user with "Add to stack": it would be saved)
  let want = !!s && !s.closed && s.state === "ready" && !(s.until < clock());
  if (want && !playing) want = !!spot && clock() - still < (STAY[pref("pause")] || 30);
  const wait = !!s && !!(spot || nightSpot || extra.night || extra.lock) && playing && (s.state === "loading" && clock() - s.began < PATIENCE || !s.adam && clock() - s.began < 2);      // between two songs the page stays
  if (busy) { /* later */ } else if (want && !spot) { if (gently("adding the page", () => { add(); return true; }) === null) s.closed = true; }
  else if (!want && !wait && spot) drop();
  else if (want && spot.song !== s && spot.song && pref("front") === "At each song") gently("to the front", () => spot.icon.setActiveDataSource_(ours(spot.icon)));
  const sings = !!s && s.state === "ready" && !(s.until < clock()); gently("the other screens", () => elsewhere(wait || sings && (playing || !!(nightSpot || extra.night || extra.lock) && clock() - still < (STAY[pref("pause")] || 30)), s));
  if (spot) { if (want) spot.song = s; gently("the page", () => { place(); if (!playing || !want) draw(page); }); }      // (while it plays, the quick timer draws)
}

// ---------------- what is on the page ----------------
let page = null, Hand = null;                  // { view, art, veil, stage, fade, reel, w, h, rows: Map, of, seen, top }
const shade = (c, a) => cls("UIColor").call("colorWithRed:green:blue:alpha:", c[0], c[1], c[2], a);
const isOurs = c => String(ask(ask(c, "widgetDataSource"), "uniqueIdentifier")) === PAGE;
function place() {                             // iOS makes and drops the view of a page as the stack turns
  if (page && page.view.window()) return ask(page.view.superview(), "bringSubviewToFront:", page.view);
  for (const v of views(STACK)) for (const c of list(ask(ask(v, "delegate"), "childViewControllers"))) if (has(c, "widgetDataSource") && isOurs(c)) return attach(c);
}
function attach(c) {
  const holder = c.view(), [, , w, h] = holder.bounds().map(Number); if (!w || !h) return;
  if (!page || page.w !== w || page.h !== h) { strip(); page = build(w, h); dress(page); }
  const round = Number(ask(holder, "_continuousCornerRadius")) || 22; if (has(page.view, "_setContinuousCornerRadius:")) page.view.call("_setContinuousCornerRadius:", round); else page.view.layer().setCornerRadius_(round);
  holder.addSubview_(page.view); page.seen = null; draw(page);
}
function build(w, h, own = {}) {
  const box = (kind, out = 0) => cls(kind || "UIView").alloc().initWithFrame_([-out, -out, w + 2 * out, h + 2 * out]), view = box(), art = box("UIImageView", 40), veil = box(), stage = box(), fade = box("UIImageView"), reel = box();
  view.setClipsToBounds_(true); art.setContentMode_(2); art.setClipsToBounds_(true); for (const v of [art, veil, stage]) view.addSubview_(v); stage.addSubview_(reel);
  gently("the faded edges", () => { fade.setImage_(cls("UIImage").imageWithData_(cls("NSData").alloc().call("initWithBase64EncodedString:options:", FADE, 0))); stage.setMaskView_(fade); });
  Hand = Hand || newClass("GDLyricsHand", "NSObject", { "touched:": ["v@:@", (self, orig, g) => { gently("a touch", () => touched(g)); }] }).alloc().init();
  view.addGestureRecognizer_(cls("UITapGestureRecognizer").alloc().call("initWithTarget:action:", Hand, "touched:")); whenGone(view, "removeFromSuperview", 0);
  return { margin: MARGIN, size: fontSize, back: () => pref("back"), ...own, view, art, veil, stage, fade, reel, w, h, rows: new Map(), of: null, seen: null, top: null };
}
function strip() { const p = page; page = null; if (p) { p.gone = true; gently("clearing the page", () => p.view.removeFromSuperview()); } }
// The background: the cover so blurred that only its colours are left, each where it is on the cover, and darker, for white
// text. Until it is there, or without one, the main colour of the cover.
function dress(p) {
  if (!p) return; const words = song && song.words || {}, style = p.back(), bare = style === "None", black = bare || style === "Black", base = words.back || [0.2, 0.17, 0.26], light = base[0] * 0.3 + base[1] * 0.59 + base[2] * 0.11, blurred = style === "Blurred cover";
  p.view.setBackgroundColor_(shade(black ? [0, 0, 0] : base, bare ? 0 : 1)); p.veil.setBackgroundColor_(shade([0, 0, 0], black ? 0 : 0.2 + 0.4 * light)); p.art.setHidden_(black || !words.art); empty(p);
  const picture = words.art + blurred; if (!black && words.art && p.pictured !== picture) {
    p.pictured = picture; p.art.setImage_(null); get(words.art, {}, (code, data) => { if (code !== 200 || p.gone || p.pictured !== picture) return;
      const image = cls("UIImage").imageWithData_(data), few = blurred ? 40 : 10; p.art.setImage_(gently("a small cover", () => image.call("imageByPreparingThumbnailOfSize:", [few, few])) || image);
      gently("the blur", () => { const filter = (type, key, v) => { const f = cls("CAFilter").filterWithType_(type); f.call("setValue:forKey:", v, key); return f; }, l = p.art.layer(); l.setFilters_([filter("gaussianBlur", "inputRadius", blurred ? 8 : 28), filter("colorSaturate", "inputAmount", 1.5)]); l.setShouldRasterize_(true); }); });
  }
  draw(p);
}
function empty(p) { for (const r of p.rows.values()) r.label.removeFromSuperview(); p.rows.clear(); p.of = null; p.seen = null; p.top = null; }
const fontSize = () => Number(pref("text")) || 20;
const heavy = (size, weight) => { const F = cls("UIFont"); return has(F, "systemFontOfSize:weight:") ? F.call("systemFontOfSize:weight:", size, weight) : F.boldSystemFontOfSize_(size); };
const inks = {}, ink = (behind, level) => inks[behind + level] = inks[behind + level] || shade([1, 1, 1], (UNSUNG + (1 - UNSUNG) * level / 4) * (behind ? 0.8 : 1));
// Every letter has a time of its own, so the light runs through a word. Arabic, Hindi, ... join their letters: whole words.
function spell(line) {                         // -> { text, cut: where the voices behind begin, signs: [{ at, size, from, to, behind }] }
  const signs = []; let text = "", cut = -1; const whole = pref("words") === false;
  const add = (words, behind) => { for (const [a, b, t] of words) { const from = a === null || whole ? line.from : a, to = a === null || whole ? line.from : Math.max(b || 0, a + 0.05), letters = to > from && /^[\s\p{P}\p{N}\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u0300-\u036f]*$/u.test(t) ? t.match(/[^\u0300-\u036f][\u0300-\u036f]*/gu) || [t] : [t];
    const step = (to - from) / letters.length; letters.forEach((c, i) => { signs.push({ at: text.length, size: c.length, from: from + i * step, to: letters.length > 1 ? from + Math.min(letters.length, i + 2) * step : from, behind }); text += c; }); } };
  add(line.words, 0); if (line.behind.length) { text += "\n"; cut = text.length; add(line.behind, 1); } return { text, cut, signs };
}
function compose(r, side, size) {
  const { text, cut, signs } = r.spelt = spell(r.line), style = before => { const s = cls("NSMutableParagraphStyle").alloc().init(); s.setAlignment_(side); s.setParagraphSpacingBefore_(before); return s; };
  const t = r.text = cls("NSMutableAttributedString").alloc().call("initWithString:attributes:", text, { NSFont: heavy(r.line.dots ? size * 0.7 : size, 0.56), NSColor: ink(0, 0), NSParagraphStyle: style(0) });
  if (cut >= 0) { const back = [cut, text.length - cut]; t.call("addAttribute:value:range:", "NSFont", heavy(Math.round(size * 0.72), 0.3), back); t.call("addAttribute:value:range:", "NSParagraphStyle", style(Math.round(size * 0.4)), back); t.call("addAttribute:value:range:", "NSColor", ink(1, 0), back); }      // a little lower than the main voice
  r.levels = signs.map(() => 0); r.label.setAttributedText_(t);
}
function light(r, at) {                        // only what has changed is sent to iOS
  const { signs } = r.spelt; let run = null, changed = false; const end = () => { if (run) r.text.call("addAttribute:value:range:", "NSColor", ink(run.behind, run.level), [run.at, run.size]); run = null; };
  signs.forEach((c, i) => { const level = at >= c.to ? 4 : at <= c.from ? 0 : Math.round(4 * (at - c.from) / (c.to - c.from)); if (level === r.levels[i]) return end(); r.levels[i] = level; changed = true;
    if (run && run.level === level && run.behind === c.behind && run.at + run.size === c.at) run.size += c.size; else { end(); run = { at: c.at, size: c.size, level, behind: c.behind }; } });
  end(); if (changed) r.label.setAttributedText_(r.text);
}
const SIDES = { Left: 0, Center: 1, Right: 2 };
function align(l, voices) {                    // a duet: the second voice on the other side, all together in the middle
  const own = SIDES[pref("align")] ?? 0; if (voices < 2 || pref("duet") === false) return own; return l.side === 2 ? 1 : l.side === 1 ? own === 2 ? 0 : 2 : own === 1 ? 0 : own;
}
function row(p, words, i, at) {
  let r = p.rows.get(i); if (r) return r; const line = words.lines[i], label = cls("UILabel").alloc().initWithFrame_([0, 0, 10, 10]), width = p.w - 2 * p.margin, side = align(line, words.voices);
  r = { line, label, y: 0, h: 0, alpha: -1, scale: 1 }; label.setNumberOfLines_(0); label.setTextAlignment_(side); compose(r, side, p.size()); light(r, at); r.h = Math.ceil(Number(label.sizeThatFits_([width, 10000])[1]));
  const above = p.rows.get(i - 1), below = p.rows.get(i + 1); r.y = above ? above.y + above.h + GAP : below ? below.y - GAP - r.h : 0;
  label.layer().setAnchorPoint_([side / 2, 0.5]); if (p.back() === "None") { label.setShadowColor_(shade([0, 0, 0], 0.45)); label.setShadowOffset_([0, 1]); } label.setFrame_([p.margin, r.y, width, r.h]); p.reel.addSubview_(label); p.rows.set(i, r); return r;
}
let curve = null;
function glide(layer, key, from, to, add) {    // from where it was to where it is now
  curve = curve || gently("the curve", () => cls("CAMediaTimingFunction").call("functionWithControlPoints::::", 0.3, 0.8, 0.3, 1)) || cls("CAMediaTimingFunction").functionWithName_("easeOut");
  const a = cls("CABasicAnimation").animationWithKeyPath_(key); a.setFromValue_(from); a.setToValue_(to); if (add) a.setAdditive_(true); a.setDuration_(0.55); a.setTimingFunction_(curve); layer.call("addAnimation:forKey:", a, "GD" + key);
}
function draw(p) {
  const s = song; if (!on || !p) return;
  if (!s || s.state !== "ready" || !s.words) { if (p.of) empty(p); return; }
  const { lines } = s.words, at = position(), now = sung(lines, at); if (p.of !== s.words) { empty(p); p.of = s.words; }
  const focus = now.length ? now : [0], over = now.length === 1 && lines[now[0]].dots && at >= lines[now[0]].to, seen = focus.join() + (now.length ? "" : "?") + playing + over;
  if (p.seen !== seen) {
    const first = focus[0], last = focus[focus.length - 1], around = Number(pref("around") ?? 2), jump = !p.rows.has(first); if (jump) { empty(p); p.of = s.words; } p.seen = seen;
    for (let i = first; i <= Math.min(last + around, lines.length - 1); i++) row(p, s.words, i, at); for (let i = first - 1; i >= Math.max(0, first - around); i--) row(p, s.words, i, at);
    for (const [i, r] of [...p.rows]) { if (i < first - around - 1 || i > last + around) { r.label.removeFromSuperview(); p.rows.delete(i); continue; }
      // the words of a line to come are fainter by themselves: with this it is as bright as a line that has been
      const away = i < first ? first - i : i > last ? i - last : focus.includes(i) ? 0 : 1, gone = away > around || lines[i].dots && (i < first || over), alpha = gone ? 0 : NEAR[Math.min(away, 2)] / (away && lines[i].from > at ? UNSUNG : 1) * (playing ? 1 : 0.6), scale = away ? SMALL : 1, l = r.label.layer();
      if (r.alpha !== alpha) { const old = r.alpha; r.alpha = alpha; r.label.setAlpha_(alpha); if (old >= 0 && !jump) glide(l, "opacity", old - alpha, 0, true); }
      if (r.scale !== scale) { const old = r.scale; r.scale = scale; r.label.setTransform_([scale, 0, 0, scale, 0, 0]); if (!jump) glide(l, "transform.scale", old, scale); } }
    // the middle of what is sung is the middle of the page, whatever its height; if two lines do not fit, the newest
    const a = p.rows.get(first), b = p.rows.get(last), from = b.y + b.h - a.y > p.h ? b : a, high = b.y + b.h - from.y, top = Math.round(p.h / 2 - from.y - high / 2), old = p.top, clear = Math.max(p.h, Math.round(high / CLEAR));
    p.fade.setFrame_([0, (p.h - clear) / 2, p.w, clear]);      // what is sung is never faded
    if (top !== old) { p.top = top; p.reel.setFrame_([0, top, p.w, p.h]); if (old !== null && !jump) glide(p.reel.layer(), "position.y", old - top, 0, true); }
  }
  for (const r of p.rows.values()) light(r, at);
}
function touched(g) {
  const tag = Number(ask(ask(g, "view"), "tag")), mine = tag === NIGHT + 1 ? extra.night : page; if (extra.night && tag === NIGHT) { if (song) song.away = true; leave("night"); return; }
  const what = pref("tap"), media = () => ask(cls("SBMediaController"), "sharedInstance"), command = (n, o) => media().call("_sendMediaCommand:options:", n, o);
  if (what === "Nothing") return; if (what === "Play / Pause") { command(2, {}); return after(0.3, check); }
  if (what === "Jump to the line") { const y = Number(g.locationInView_(mine.reel)[1]), r = [...mine.rows.values()].find(r => r.alpha > 0 && y >= r.y - GAP / 2 && y < r.y + r.h + GAP / 2); if (r && r.line.to < 1e9) { command(24, { kMRMediaRemoteOptionPlaybackPosition: r.line.from }); after(0.3, check); } return; }
  cls("UIApplication").sharedApplication().call("launchApplicationWithIdentifier:suspended:", MUSIC, false);
}

// ---------------- StandBy and the Lock Screen ----------------
// StandBy is a view controller of SpringBoard over everything: the lyrics go on top, and a tap shows what is below. On the
// Lock Screen they lie behind the notifications and never take a touch.
// An always-on screen shows pictures made in advance, so lyrics would stand still; iOS has a switch against that, for as
// long as someone asks for it.
const NIGHT = 270111, extra = { night: null, lock: null }; let ambient = null, asks = null, woke = 0;
const shared = name => ask(cls(name), "sharedInstance"), lit = () => { const b = shared("SBBacklightController"); return !has(b, "screenIsOn") || !!b.screenIsOn(); };
function leave(name) { const p = extra[name]; extra[name] = null; if (p) { p.gone = true; gently("leaving", () => p.view.removeFromSuperview()); } }
function bring(name, holder, frame, own, put) {
  let p = extra[name]; const where = frame.join();
  if (p && (p.where !== where || !p.view.superview())) { leave(name); p = null; }
  if (!p) { p = build(frame[2], frame[3], own); p.where = where; p.view.setFrame_(frame); put(holder, p.view); extra[name] = p; p.song = song; dress(p); once("the lyrics are " + (name === "night" ? "in StandBy" : "on the Lock Screen") + ", " + frame.map(Math.round).join(" ")); }
  else if (p.song !== song || p.worn !== (song && song.words)) { p.song = song; dress(p); } p.worn = song && song.words;
}
// The widgets of StandBy are two stacks, side by side, made of the same parts as those of the Home Screen: the lyrics are one
// more page there too. They are taken out before StandBy closes, because that is when iOS saves the stacks, and while the
// user arranges them.
const NIGHTS = ["Widget on the right", "Widget on the left", "Full screen", "Off"]; let info = null, nightSpot = null;      // info: what shows the two stacks. nightSpot: { icon, before, song, closed }
const same = (a, b) => !!a && !!b && String(a.call("hash")) === String(b.call("hash")), isNight = c => String(ask(ask(c, "widgetDataSource"), "uniqueIdentifier")) === NIGHTPAGE, oursNight = icon => ask(icon, "firstIconDataSourceWithUniqueIdentifier:", NIGHTPAGE);
function findInfo(c, deep = 0) { if (!c || deep > 6) return null; const C = cls("AMUIInfographViewController"); if (C && c.isKindOfClass_(C)) return c; for (const k of list(ask(c, "childViewControllers"))) { const f = findInfo(k, deep + 1); if (f) return f; } return null; }
function takeNight() {
  const s = nightSpot; nightSpot = null; if (!s) return; leave("night"); gently("taking the page out of StandBy", () => { const source = oursNight(s.icon); if (source) take(s.icon, source, s.before); });
}
function nightWidget(s) {
  info = info || findInfo(ambient); if (!info) return takeNight(); const m = ask(info, "iconManager"), rows = list(ask(ask(m, "rootFolder"), "lists")), icons = rows.length ? list(rows[0].icons()).filter(i => ask(i, "isWidgetIcon")) : [];
  if (ask(info, "stackConfigurationViewController") || ask(m, "isEditing")) return takeNight(); const left = /left/i.test(pref("night") || ""), icon = left ? icons[0] : icons[icons.length - 1]; if (!icon) { takeNight(); return once("StandBy shows no widgets here"); }
  if (nightSpot && !same(nightSpot.icon, icon)) takeNight();
  if (nightSpot && !oursNight(icon)) { nightSpot = null; leave("night"); if (s && (s.nights = (s.nights || 0) + 1) > 5) s.noNight = true; }
  if (!nightSpot) {
    if (s && s.noNight) return; const old = oursNight(icon); if (old) take(icon, old, null); if (list(icon.iconDataSources()).length >= MOST) return once("the stack in StandBy is full: iOS allows " + MOST + " widgets");
    const source = cls("SBHWidget").alloc().call("initWithUniqueIdentifier:kind:extensionBundleIdentifier:containerBundleIdentifier:supportedGridSizeClasses:", NIGHTPAGE, ...lend(icon, m, icons)).copyWithSuggestionSource_(1); if (Number(source.suggestionSource()) !== 1) throw new Error("it would be saved");
    const before = ask(icon, "lastUserSelectedDataSource"); ask(icon, "setStackChangeReason:", 2); icon.addIconDataSource_(source); if (!oursNight(icon)) { if (s) s.noNight = true; throw new Error("iOS did not take the page"); }
    nightSpot = { icon, before, song: s }; if (pref("front") !== "Never") icon.setActiveDataSource_(source); log("the lyrics are a widget of StandBy,", left ? "left," : "right,", list(icon.iconDataSources()).length, "pages with them");
  } else if (s && nightSpot.song !== s) { nightSpot.song = s; if (pref("front") === "At each song") icon.setActiveDataSource_(oursNight(icon)); }
  placeNight();
}
function placeNight() {
  const p = extra.night; if (p && p.view.window() && p.song === song && p.worn === (song && song.words)) return ask(p.view.superview(), "bringSubviewToFront:", p.view);
  for (const v of views(STACK)) for (const c of list(ask(ask(v, "delegate"), "childViewControllers"))) if (has(c, "widgetDataSource") && isNight(c)) return attachNight(c);
}
function attachNight(c) {
  const holder = c.view(), [, , w, h] = holder.bounds().map(Number); if (!w || !h) return; const round = Number(ask(holder, "_continuousCornerRadius")) || 22;
  if (extra.night && !same(extra.night.holder, holder)) leave("night");
  bring("night", holder, [0, 0, w, h], { holder, margin: 14, size: () => Number(pref("nightText")) || 34, back: () => pref("nightBack") || "Cover colour" }, (a, v) => { v.setTag_(NIGHT + 1); v.layer().setCornerRadius_(round); a.addSubview_(v); });
}
function above(night) {                        // iOS puts the player of the song on top later: the lyrics go over that one, but not over a timer or a call
  const views = night.subviews(); if (String(views[views.length - 1]) === String(extra.night.view)) return;
  const of = String(ask(ask(ask(ambient.valueForKey_("activityViewController"), "primaryActivityItem"), "descriptor"), "platterTargetBundleIdentifier")); if (/music|media|nowplaying/i.test(of)) { once("the player of iOS was over the lyrics in StandBy"); night.bringSubviewToFront_(extra.night.view); } else once("in StandBy something lies over the lyrics: " + of);
}
function openStandBy() {                       // it may have been there before the tweak
  for (const s of cls("UIApplication").sharedApplication().connectedScenes().allObjects()) { const c = ask(s, "ambientPresentationController"); if (c && ask(c, "isPresented")) return c.valueForKey_("transientOverlay"); } return null;
}
function elsewhere(show, s) {
  if (show && !ambient) gently("finding StandBy", () => { const found = openStandBy(); if (found) { ambient = found; log("StandBy was open already"); } });
  const room = pref("night") || NIGHTS[0], full = room === "Full screen", night = show && ambient && full && !(s && s.away) ? ask(ambient, "contentView") || ask(ambient, "view") : null;
  if (show && ambient && !full && room !== "Off") gently("the widget in StandBy", () => nightWidget(s)); else takeNight();
  if (!full && room !== "Off") { if (!nightSpot) leave("night"); } else if (night) { const [, , w, h] = night.bounds().map(Number);
    bring("night", night, [0, 0, w, h], { margin: 64, size: () => Number(pref("nightText")) || 34, back: () => pref("nightBack") || "Cover colour" }, (a, v) => { v.setTag_(NIGHT); a.addSubview_(v); }); gently("what lies over StandBy", () => above(night)); } else leave("night");
  const locks = shared("SBLockScreenManager"), sheet = show && !ambient && pref("lock") !== false && ask(locks, "isLockScreenVisible") ? ask(ask(ask(locks, "coverSheetViewController"), "mainPageContentViewController"), "view") : null;
  if (sheet) { const [, , w, h] = sheet.bounds().map(Number), tall = Number(pref("lockTall")) || 200, round = 24;
    bring("lock", sheet, [12, Math.round(h * (Number(pref("lockAt")) || 44) / 100 - tall / 2), w - 24, tall], { size: () => Number(pref("lockText")) || 22, back: () => pref("lockBack") || "None" }, (a, v) => { v.setUserInteractionEnabled_(false); v.layer().setCornerRadius_(round); a.call("insertSubview:atIndex:", v, 0); }); } else leave("lock");
  const here = [extra.night, extra.lock].filter(Boolean), bright = !here.length || lit(), slow = pref("aod") !== false;
  if (here.length && !bright) once("the screen sleeps, its state is " + String(ask(shared("SBBacklightController"), "backlightState")));
  for (const p of here) if (!playing || !bright && slow) draw(p);      // (else the quick timer draws)
  still1Hz(slow && playing && here.length > 0);
  const power = () => { const u = shared("SBUIController"); return has(u, "isOnAC") ? !!u.isOnAC() : false; }, stays = pref("lockOn") || "When charging";
  if (playing && bright && clock() - woke >= 3 && (extra.night && pref("nightOn") !== false || extra.lock && (stays === "Always" || stays === "When charging" && power()))) { woke = clock(); gently("keeping the screen on", () => shared("SBIdleTimerGlobalCoordinator").call("resetIdleTimerForReason:", "Lyrics")); }
}
function still1Hz(want) {
  if (want && !asks) asks = gently("the always-on screen", () => cls("BLSAssertion").call("acquireWithExplanation:observer:attributes:", "Lyrics", null, [cls("BLSDisableFlipbookAttribute").disableFlipbook()])) || "refused";
  else if (!want && asks) { const a = asks; asks = null; if (a !== "refused") gently("the always-on screen", () => a.invalidate()); }
}
function watchNight() {
  hook("SBAmbientTransientOverlayViewController", "viewDidAppear:", (self, orig, animated) => { orig(animated); ambient = self; log("StandBy is open,", !on ? "the tweak is off" : pref("night") === "Off" ? "its lyrics are off in the settings" : playing ? "a song plays" : "no song plays"); if (on) gently("StandBy", check); });
  hook("SBAmbientTransientOverlayViewController", "viewDidDisappear:", (self, orig, animated) => { orig(animated); if (ambient && String(ambient) !== String(self)) return; ambient = null; info = null; takeNight(); leave("night"); });
  const Info = "AMUIInfographViewController"; hook(Info, "viewDidAppear:", (self, orig, animated) => { orig(animated); info = self; if (on) gently("StandBy", check); });
  hook(Info, "viewWillDisappear:", (self, orig, animated) => { if (same(info, self)) { info = null; takeNight(); } orig(animated); });
}

// ---------------- what iOS does with the page ----------------
// Each time Siri thinks again about what to suggest, iOS takes every suggestion out of the stacks that is not Siri's. Ours
// stays. What the user removes is removed, and comes back at the next song.
const isPage = w => [PAGE, NIGHTPAGE].includes(String(ask(w, "uniqueIdentifier")));
function keepPage() {
  let sorting = false; const byHand = (self, orig) => { orig(); gently("a change of the stack", () => { if (on && spot && !ours(spot.icon)) { strip(); spot = null; if (song) song.closed = true; log("the lyrics were removed by hand: back at the next song"); } }); };
  hook("SBLeafIcon", "removeIconDataSourcesPassingTest:", (self, orig) => { sorting = on && !!(spot || nightSpot); try { orig(); } finally { sorting = false; } });
  hook("SBLeafIcon", "removeIconDataSource:", (self, orig, source) => { if (sorting && isPage(source)) return once("Siri changed its suggestions: the lyrics stay"); orig(); });
  hook("SBHIconManager", "hideSuggestedWidgetFromStack:", byHand); hook("SBHIconManager", "iconView:configurationDidUpdateWithInteraction:", byHand);
}
const title = () => String(pref("name") || "").trim() || (french ? "Paroles" : "Lyrics");

// ---------------- start ----------------
log("Lyrics", VERSION, "is here"); tokens(); sweep(); gently("keeping the page", keepPage);
gently("the name", () => hook("SBHWidget", "icon:displayNameForLocation:", (self, orig) => on && isPage(self) ? title() : orig()));
gently("the hook", () => hook(HOLDER, "viewWillAppear:", (self, orig, animated) => { orig(animated); if (on && spot) gently("the page", () => { if (isOurs(self)) attach(self); }); if (on && nightSpot) gently("the page in StandBy", () => { if (isNight(self)) attachNight(self); }); }));
gently("StandBy", watchNight);
after(1, check); every(1, check); every(0.06, () => { if (!on || !playing) return; if (page && spot) gently("drawing", () => draw(page)); if (extra.night || extra.lock) gently("drawing", () => { if (lit()) { draw(extra.night); draw(extra.lock); } }); });
const accountNow = () => [pref("user"), pref("dev"), pref("store")].join("\n"); let account = accountNow(), size = pref("size"), named = title();
onPrefs(() => {                                // what is changed shows at once
  if (account !== accountNow()) { account = accountNow(); tokens(); warned = false; known.clear(); song = null; }
  if (size !== pref("size") || named !== title()) { size = pref("size"); named = title(); drop(); } if (song) { song.closed = false; song.noNight = false; song.nights = 0; } if (page) gently("the page", () => dress(page)); leave("night"); leave("lock"); check();
});
onSwitch(v => { on = v; if (v) check(); else { drop(); takeNight(); leave("night"); leave("lock"); still1Hz(false); song = null; playing = false; } });
