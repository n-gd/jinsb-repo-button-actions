const assert = require("assert"), { obj, view, load } = require("./fake.js");
const ID = "com.ngd.lyricsprobe", PAGE = "com.ngd.lyrics.page", SECRET = "MUTOKEN_do_not_leak_0123456789abcdef", MINE = "eyJ" + "D".repeat(40) + "." + "E".repeat(40) + "." + "F".repeat(40);
const span = (a, b, t) => `<span begin="${a}" end="${b}">${t}</span>`;
const SONG = '<tt itunes:timing="Word"><head><metadata><ttm:agent type="person" xml:id="v1"/><ttm:agent type="person" xml:id="v2"/><ttm:agent type="group" xml:id="v1000"/></metadata></head><body>'
  + `<p begin="10" end="12" ttm:agent="v1">${span(10, 11, "One")} ${span(11, 12, "&amp; two")}</p>`
  + `<p begin="12" end="16" ttm:agent="v2">${span(12, 13, "Ot")}${span(13, 14, "her")}<span ttm:role="x-bg"> ${span(14, 15, "(ooh")} ${span(15, 16, "aah)")}</span></p>`
  + `<p begin="15" end="18" ttm:agent="v1000">${span(15, 18, "All")}</p><p begin="1:00.5" end="1:04" ttm:agent="v1">Three</p></body></tt>`;
const WORDS = /One|Other|ooh|aah|All|Three/;
let clock = 1000; Date.now = () => clock * 1000;

function phone({ ttml = { 123: SONG }, prefs = {}, code = 200, dots = 3 } = {}) {
  const p = { sent: [], launched: [], commands: [], song: 123, at: 0, playing: true, editing: false }; let delegate = null, n = 1;
  const url = u => obj("url", {}, { u }), widget = (id, source = 0, kind = "k") => { const w = obj("widget", { "copyWithSuggestionSource:": s => widget(id, s, kind) }, { uniqueIdentifier: id, suggestionSource: source, kind, extensionBundleIdentifier: "e", containerBundleIdentifier: "c", supportedGridSizeClasses: "sizes" }); return w; };
  const icon = (size, ids) => { const all = ids.map(id => widget(id)), i = obj("icon", { isWidgetIcon: () => true, widgets: () => all.slice(), iconDataSources: () => all.slice(), "firstIconDataSourceWithUniqueIdentifier:": id => all.find(w => w.state.uniqueIdentifier === id) || null,
    "addIconDataSource:": w => { all.push(w); }, "removeIconDataSource:": w => { all.splice(all.indexOf(w), 1); }, "hasIconDataSource:": w => all.includes(w), "setActiveDataSource:": w => { assert(all.includes(w)); i.state.active = w; } },
    { gridSizeClass: "SBHIconGridSizeClass" + size, stackChangeReason: 0, lastUserSelectedDataSource: null, active: null }); i.all = all; return i; };
  p.stack = icon("Medium", ["a", "b"].slice(0, dots)); p.icons = [icon("Small", ["s"]), icon("Medium", ["x"]), p.stack];
  const holder = view("holder", {}, { frame: [0, 0, 300, 140], window: "w" }); p.holder = holder; p.page = () => holder.state.subviews[0];
  const container = obj("container", { view: () => holder }, {}); Object.defineProperty(container.state, "widgetDataSource", { get: () => p.stack.all.find(w => w.state.uniqueIdentifier === PAGE) || p.stack.all[0] });
  const scroll = view("scroll", {}, { delegate: obj("vc", {}, { childViewControllers: [container] }) });
  const body = u => { const m = /songs\/(\d+)(\/.*)?$/.exec(u); if (!m) return [200, "jpg"]; if (code !== 200) return [code, "{}"]; if (!m[2]) return [200, JSON.stringify({ data: [{ attributes: { artwork: { bgColor: "102030", textColor1: "ffeedd", url: "https://x/{w}x{h}{c}.{f}" } } }] })];
    return m[2] === "/syllable-lyrics" && ttml[m[1]] ? [200, JSON.stringify({ data: [{ attributes: { ttml: ttml[m[1]] } }] })] : [404, "{}"]; };
  const text = () => { const parts = [], t = obj("text", { init: () => t, "appendAttributedString:": a => parts.push(a) }, { parts }); return t; };
  const made = (kind, known) => ({ alloc: () => view(kind, { window: () => "w", "addGestureRecognizer:": g => { p.tap = g; }, "sizeThatFits:": () => [100, 24], "bringSubviewToFront:": () => {}, ...known }) });
  const classes = {
    NSLocale: { preferredLanguages: () => ["fr-FR"] }, NSURL: { "URLWithString:": url }, NSOperationQueue: { mainQueue: () => "q" }, NSURLSessionConfiguration: { ephemeralSessionConfiguration: () => "cfg" },
    NSMutableURLRequest: { "requestWithURL:": u => { const h = {}; p.sent.push([u.state.u, h]); return obj("req", { "setHTTPShouldHandleCookies:": () => {}, "setValue:forHTTPHeaderField:": (v, k) => { h[k] = v; } }, { u: u.state.u }); } },
    NSMutableData: { data: () => { const d = obj("data", { "appendData:": x => { d.state.s += x; } }, { s: "" }); return d; } },
    NSString: { alloc: () => obj("s", { "initWithData:encoding:": d => d.state.s }), "stringWithString:": () => obj("s", { "writeToFile:atomically:encoding:error:": () => true }), "stringWithContentsOfFile:encoding:error:": () => null },
    NSFileManager: { defaultManager: () => obj("fm", { "URLsForDirectory:inDomains:": () => [obj("u", {}, { path: "/tmp/x" })] }) },
    NSURLSession: { "sessionWithConfiguration:delegate:delegateQueue:": (c, d) => { delegate = d; return obj("session", { "dataTaskWithRequest:": req => { const k = n++, [status, s] = body(req.state.u), task = obj("task", { resume: () => w.timers.push(() => { delegate.call("URLSession:dataTask:didReceiveData:", null, task, s); delegate.call("URLSession:task:didCompleteWithError:", null, task, null); }) }, { taskIdentifier: k, response: obj("r", {}, { statusCode: status }) }); return task; } }); } },
    MRNowPlayingRequest: { localIsPlaying: () => p.playing, localNowPlayingItem: () => p.song === null ? null : obj("item", {}, { identifier: "s" + p.song, metadata: obj("meta", {}, { calculatedPlaybackPosition: p.at, iTunesStoreIdentifier: p.song, hasPlaybackRate: true, playbackRate: p.playing ? 1 : 0 }) }) },
    SBIconController: { sharedInstance: () => obj("ic", {}, { iconManager: obj("m", { isEditing: () => p.editing }, { rootFolder: obj("root", {}, { lists: [obj("list", {}, { icons: p.icons })] }) }) }) },
    SBHWidget: { alloc: () => obj("new", { "initWithUniqueIdentifier:kind:extensionBundleIdentifier:containerBundleIdentifier:supportedGridSizeClasses:": (id, kind) => widget(id, 0, kind) }) },
    SBMediaController: { sharedInstance: () => obj("media", { "_sendMediaCommand:options:": (c, o) => { p.commands.push([c, o]); return true; } }) },
    UIApplication: { sharedApplication: () => obj("app", { "launchApplicationWithIdentifier:suspended:": id => p.launched.push(id) }) },
    UIView: made("UIView"), UILabel: made("UILabel"), UIImageView: made("UIImageView"), UIVisualEffectView: made("UIVisualEffectView"), UIBlurEffect: { "effectWithStyle:": () => "blur" }, UIImage: { "imageWithData:": () => "image" }, UIFont: { "boldSystemFontOfSize:": s => s },
    UITapGestureRecognizer: { alloc: () => obj("tap", { "initWithTarget:action:": t => obj("tap", { "locationInView:": () => [10, p.y] }, { target: t }) }) },
    NSMutableAttributedString: { alloc: text }, NSAttributedString: { alloc: () => obj("a", { "initWithString:attributes:": (s, a) => ({ s, a }) }) },
    CABasicAnimation: { "animationWithKeyPath:": k => obj("anim", {}, { k }) }, CAMediaTimingFunction: { "functionWithName:": x => x } };
  const w = load(ID, { classes, views: { SBHWidgetStackScrollView: [scroll] }, prefs: { user: SECRET, dev: MINE, ...prefs } }); p.w = w;
  p.step = (at, more = 1) => { clock += more; if (at !== undefined) p.at = at; w.run(); for (const f of w.repeats) f(); w.run(); for (const f of w.repeats) f(); };
  p.has = () => p.stack.all.some(x => x.state.uniqueIdentifier === PAGE);
  p.labels = () => p.page().state.subviews[2].state.subviews.map(l => ({ text: l.state.attributedText.state.parts.map(x => x.s).join(""), parts: l.state.attributedText.state.parts.map(x => [x.s, x.a.NSFont, x.a.NSColor[3]]), side: l.state.textAlignment, alpha: l.state.alpha, y: l.state.frame[1], h: l.state.frame[3] }));
  p.reel = () => p.page().state.subviews[2].state.frame[1]; p.lit = () => p.labels().filter(l => l.alpha === 1); w.run(); p.step(0); return p;
}
{ // the page: one more, marked as a suggestion, in the stack rather than the single widget; the request is the web player's
  const p = phone(), s = p.stack.all; assert(p.has(), p.w.logs.join("\n")); assert.equal(s.length, 3); assert.equal(s[2].state.suggestionSource, 1); assert.equal(p.stack.state.active, s[2]);
  assert.deepEqual(p.sent[0], ["https://amp-api.music.apple.com/v1/catalog/fr/songs/123/syllable-lyrics", { Authorization: "Bearer " + MINE, Cookie: "media-user-token=" + SECRET, Origin: "https://music.apple.com", Referer: "https://music.apple.com/" }]);
  assert.deepEqual(p.page().state.backgroundColor.slice(0, 3).map(x => Math.round(x * 255)), [16, 32, 48]);
  p.step(2); assert(/●/.test(p.lit()[0].text), "dots in the intro"); assert.equal(p.labels()[1].text, "One & two"); assert.equal(p.labels()[1].alpha, 0.4);
  // word by word, and the line in the middle of the page
  p.step(10.5); let l = p.lit(); assert.equal(l.length, 1); assert.deepEqual(l[0].parts, [["One ", 20, 1], ["& two", 20, 0.45]]); assert.equal(l[0].side, 0); assert.equal(p.reel() + l[0].y + l[0].h / 2, 70);
  p.step(14.5); l = p.lit(); assert.equal(l[0].side, 2, "the second voice on the other side"); assert.deepEqual(l[0].parts.map(x => x.slice(0, 2)), [["Other", 20], ["\n(ooh ", 14], ["aah)", 14]]);
  p.step(15.5); l = p.lit(); assert.deepEqual(l.map(x => x.side), [2, 1], "two at once"); assert.equal(p.reel() + (l[0].y + l[1].y + l[1].h) / 2, 70);
  p.step(30); assert(/●/.test(p.lit()[0].text), "dots in the break"); p.step(61); assert.equal(p.lit()[0].text, "Three"); p.step(90); assert.equal(p.labels().find(x => x.text === "Three").alpha, 1);
  p.step(11); assert.equal(p.lit()[0].text, "One & two", "back"); assert(p.w.logs.some(x => /5 lines|6 lines/.test(x) && /2 voices, word by word/.test(x)), p.w.logs.join("\n"));
  assert(!WORDS.test(p.w.logs.join("\n")) && !p.w.logs.join("\n").includes(SECRET) && !p.w.logs.join("\n").includes(MINE), "nothing private in the log");
  // pause: stays, fainter, then leaves; back on play
  p.playing = false; p.step(11); assert(p.has()); assert.equal(Math.max(...p.labels().map(x => x.alpha)), 0.6); p.step(11, 20); assert(p.has()); p.step(11, 15); assert(!p.has()); assert.equal(p.holder.state.subviews.length, 0);
  p.playing = true; p.step(11); assert(p.has());
  // switched off: nothing left
  p.w.turn(false); assert(!p.has()); p.step(12); assert(!p.has()); p.w.turn(true); p.w.run(); p.step(12); assert(p.has()); assert.equal(p.stack.all.length, 3);
}
{ // the next songs: without lyrics, with them again, not from Apple Music, nothing
  const p = phone(); p.song = 5; p.at = 1; p.step(); assert(!p.has()); assert(p.w.logs.some(l => /no timed lyrics/.test(l)));
  const asked = p.sent.length; p.song = 123; p.step(); assert(p.has()); assert.equal(p.sent.length, asked, "known already"); p.song = 0; p.step(); assert(!p.has()); p.song = null; p.step(); assert(!p.has());
}
{ // removed by the user: it stays away until the next song. Editing: nothing moves
  const p = phone({ ttml: { 123: SONG, 7: SONG } }); p.stack.all.pop(); p.step(5); p.step(6); assert(!p.has()); p.editing = true; p.song = 7; p.step(1); p.step(2); assert(!p.has()); p.editing = false; p.step(3); assert(p.has());
  p.editing = true; p.song = null; p.step(); assert(p.has()); p.editing = false; p.step(); assert(!p.has());
}
{ // refused tokens: said once on the page, which then leaves; new ones are used at once
  const p = phone({ code: 401 }); assert(p.has()); assert(/jetons/.test(p.lit()[0].text)); p.step(5, 25); assert(!p.has()); p.song = 8; p.step(1); assert(!p.has());
  p.w.set("dev", "authorization: Bearer " + MINE.replace(/D/g, "Z") + "\n"); p.step(1); assert.equal(p.sent[p.sent.length - 1][1].Authorization, "Bearer " + MINE.replace(/D/g, "Z"));
}
{ // no tokens
  const p = phone({ prefs: { user: "", dev: "" } }); assert(!p.has()); assert.equal(p.sent.length, 0); assert(p.w.logs.some(l => /paste both tokens/.test(l)));
}
{ // settings: size, tap, alignment, offset, blurred cover; the turn of the stack
  const p = phone({ prefs: { front: "Never", back: "Blurred cover", align: "Center", duet: false } }); assert(p.has()); assert.equal(p.stack.state.active, null); assert.equal(p.page().state.subviews[0].state.image, "image");
  p.step(12.5); assert.equal(p.lit()[0].side, 1); p.w.set("shift", -1000); p.step(12.5); assert.equal(p.lit()[0].text, "One & two"); p.w.set("shift", 0); p.w.set("words", false); p.step(10.1); assert.deepEqual(p.lit()[0].parts, [["One & two", 20, 1]]);
  const touch = () => p.tap.state.target.call("touched:", p.tap); touch(); assert.deepEqual(p.launched, ["com.apple.Music"]);
  p.w.set("tap", "Jump to the line"); p.step(10.1); const next = p.labels().find(l => /Other/.test(l.text)); p.y = next.y + 3; touch(); assert.deepEqual(p.commands, [[24, { kMRMediaRemoteOptionPlaybackPosition: 12 }]]);
  p.w.set("size", "Small"); p.step(10.1); assert(!p.has()); assert.equal(p.icons[0].all.length, 2); p.w.set("size", "Large"); p.step(10.1); assert.equal(p.icons[0].all.length, 1); assert(p.w.logs.some(l => /no widget of the size Large/.test(l)));
}
console.log("Lyrics ok");
