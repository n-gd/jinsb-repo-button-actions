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
  const url = u => obj("url", {}, { u }), widget = (id, source = 0, kind = "k") => { const w = obj("widget", { "copyWithSuggestionSource:": s => widget(id, s, kind) }, { uniqueIdentifier: id, suggestionSource: source, kind, extensionBundleIdentifier: "e", containerBundleIdentifier: kind === "tips" ? "com.apple.tips" : "com.apple.weather", supportedGridSizeClasses: "sizes" }); return w; };
  const icon = (size, ids) => { const all = ids.map(id => widget(id)), i = obj("icon", { isWidgetIcon: () => true, widgets: () => all.slice(), iconDataSources: () => all.slice(), "firstIconDataSourceWithUniqueIdentifier:": id => all.find(w => w.state.uniqueIdentifier === id) || null,
    "addIconDataSource:": w => { all.push(w); }, "removeIconDataSource:": w => { const go = () => { if (all.includes(w)) all.splice(all.indexOf(w), 1); }, h = p.w && p.w.hooks["SBLeafIcon removeIconDataSource:"]; h ? h(i, go, w) : go(); }, "hasIconDataSource:": w => all.includes(w), "setActiveDataSource:": w => { assert(all.includes(w)); i.state.active = w; } },
    { gridSizeClass: "SBHIconGridSizeClass" + size, stackChangeReason: 0, lastUserSelectedDataSource: null, active: null }); i.all = all; return i; };
  p.stack = icon("Medium", ["a", "b"].slice(0, dots)); p.icons = [icon("Small", ["s"]), icon("Medium", ["x"]), p.stack];
  const holder = view("holder", {}, { frame: [0, 0, 300, 140], window: "w" }); p.holder = holder; p.page = () => holder.state.subviews[0];
  const container = obj("container", { view: () => holder }, {}); Object.defineProperty(container.state, "widgetDataSource", { get: () => p.stack.all.find(w => w.state.uniqueIdentifier === PAGE) || p.stack.all[0] });
  const scroll = view("scroll", {}, { delegate: obj("vc", {}, { childViewControllers: [container] }) });
  const body = u => { const m = /songs\/(\d+)(\/.*)?$/.exec(u); if (!m) return [200, "jpg"]; if (code !== 200) return [code, "{}"]; if (!m[2]) return [200, JSON.stringify({ data: [{ attributes: { artwork: { bgColor: "102030", textColor1: "ffeedd", url: "https://x/{w}x{h}{c}.{f}" } } }] })];
    return m[2] === "/syllable-lyrics" && ttml[m[1]] ? [200, JSON.stringify({ data: [{ attributes: { ttml: ttml[m[1]] } }] })] : [404, "{}"]; };
  const text = () => { const t = obj("text", { "initWithString:attributes:": (s, a) => { t.state.s = s; t.state.each = Array.from({ length: s.length }, () => ({ ...a })); return t; },
    "addAttribute:value:range:": (k, v, [at, n]) => { assert(n > 0 && at + n <= t.state.s.length); for (let i = at; i < at + n; i++) t.state.each[i][k] = v; } }, {}); return t; };
  const runs = t => { const out = []; t.state.each.forEach((a, i) => { const last = out[out.length - 1], size = a.NSFont, alpha = a.NSColor[3], c = t.state.s[i]; if (last && last[1] === size && last[2] === alpha) last[0] += c; else out.push([c, size, alpha]); }); return out; };
  const made = (kind, known) => ({ alloc: () => view(kind, { window: () => "w", "addGestureRecognizer:": g => { p.tap = g; }, "sizeThatFits:": () => [100, 24], "bringSubviewToFront:": () => {}, ...known }) });
  const classes = {
    NSLocale: { preferredLanguages: () => ["fr-FR"] }, NSURL: { "URLWithString:": url }, NSOperationQueue: { mainQueue: () => "q" }, NSURLSessionConfiguration: { ephemeralSessionConfiguration: () => "cfg" },
    NSMutableURLRequest: { "requestWithURL:": u => { const h = {}; p.sent.push([u.state.u, h]); return obj("req", { "setHTTPShouldHandleCookies:": () => {}, "setValue:forHTTPHeaderField:": (v, k) => { h[k] = v; } }, { u: u.state.u }); } },
    NSMutableData: { data: () => { const d = obj("data", { "appendData:": x => { d.state.s += x; } }, { s: "" }); return d; } },
    NSString: { alloc: () => obj("s", { "initWithData:encoding:": d => d.state.s }), "stringWithString:": t => t, "stringWithContentsOfFile:encoding:error:": () => p.file || null }, NSJSONSerialization: { "dataWithJSONObject:options:error:": o => JSON.stringify(o) },
    NSFileManager: { defaultManager: () => obj("fm", { "createFileAtPath:contents:attributes:": (at, d) => { p.kept = d; return true; }, "URLsForDirectory:inDomains:": () => [obj("u", {}, { path: "/tmp/x" })] }) },
    NSURLSession: { "sessionWithConfiguration:delegate:delegateQueue:": (c, d) => { delegate = d; return obj("session", { "dataTaskWithRequest:": req => { const k = n++, [status, s] = body(req.state.u), task = obj("task", { resume: () => w.timers.push(() => { delegate.call("URLSession:dataTask:didReceiveData:", null, task, s); delegate.call("URLSession:task:didCompleteWithError:", null, task, null); }) }, { taskIdentifier: k, response: obj("r", {}, { statusCode: status }) }); return task; } }); } },
    MRNowPlayingRequest: { localIsPlaying: () => p.playing, localNowPlayingItem: () => p.song === null ? null : obj("item", {}, { identifier: "s" + p.song, metadata: obj("meta", {}, { calculatedPlaybackPosition: p.at, iTunesStoreIdentifier: p.song, hasPlaybackRate: true, playbackRate: p.playing ? 1 : 0 }) }) },
    SBIconController: { sharedInstance: () => obj("ic", {}, { iconManager: obj("m", { isEditing: () => p.editing, widgetExtensionProvider: () => obj("wp", { "sbh_defaultDescriptorForContainerBundleIdentifier:": app => app === "com.apple.tips" ? obj("d", {}, { kind: "tips", extensionBundleIdentifier: "com.apple.tips.w" }) : null }),
      "supportedGridSizeClassesForWidgetWithKind:extensionBundleIdentifier:containerBundleIdentifier:": () => obj("sizes", { "containsGridSizeClass:": () => true }) }, { rootFolder: obj("root", {}, { lists: [obj("list", {}, { icons: p.icons })] }) }) }) },
    SBHWidget: { alloc: () => obj("new", { "initWithUniqueIdentifier:kind:extensionBundleIdentifier:containerBundleIdentifier:supportedGridSizeClasses:": (id, kind) => widget(id, 0, kind) }) },
    SBMediaController: { sharedInstance: () => obj("media", { "_sendMediaCommand:options:": (c, o) => { p.commands.push([c, o]); return true; } }) },
    UIApplication: { sharedApplication: () => obj("app", { "launchApplicationWithIdentifier:suspended:": id => p.launched.push(id) }, { connectedScenes: obj("set", {}, { allObjects: [obj("scene"), obj("scene", {}, { ambientPresentationController: obj("c", { "valueForKey:": k => { assert.equal(k, "transientOverlay"); return p.overlay(); } }, { isPresented: !!p.early }) })] }) }) },
    UIView: made("UIView"), UILabel: made("UILabel"), UIImageView: made("UIImageView"), UIVisualEffectView: made("UIVisualEffectView"), UIBlurEffect: { "effectWithStyle:": () => "blur" }, UIImage: { "imageWithData:": () => obj("image", { "imageByPreparingThumbnailOfSize:": s => "small " + s }) }, UIFont: { "systemFontOfSize:weight:": s => s },
    UITapGestureRecognizer: { alloc: () => obj("tap", { "initWithTarget:action:": t => obj("tap", { "locationInView:": () => [10, p.y] }, { target: t }) }) },
    NSMutableAttributedString: { alloc: text }, NSMutableParagraphStyle: { alloc: () => { const s = obj("style", { init: () => s }); return s; } }, CAFilter: { "filterWithType:": t => obj("filter", { "setValue:forKey:": () => {} }, { t }) },
    NSData: { alloc: () => obj("d", { "initWithBase64EncodedString:options:": s => s }) },
    CABasicAnimation: { "animationWithKeyPath:": k => obj("anim", {}, { k }) }, CAMediaTimingFunction: { "functionWithControlPoints::::": () => "curve" } };
  p.on = true; p.ac = true; p.resets = 0; p.held = 0; p.locked = false; p.sheet = view("sheet", { "insertSubview:atIndex:": (v, i) => { assert.equal(i, 0); p.sheet.call("addSubview:", v); } }, { frame: [0, 0, 320, 693] }); p.content = view("content", { "bringSubviewToFront:": v => { const s = p.content.state; s.subviews = [...s.subviews.filter(x => x !== v), v]; } }, { frame: [0, 0, 693, 320] }); const one = (k, known) => ({ sharedInstance: () => obj(k, known) });
  Object.assign(classes, { SBBacklightController: one("light", { screenIsOn: () => p.on, backlightState: () => 3 }), SBUIController: one("ui", { isOnAC: () => p.ac }), SBIdleTimerGlobalCoordinator: one("idle", { "resetIdleTimerForReason:": () => { p.resets++; } }),
    SBLockScreenManager: one("locks", { isLockScreenVisible: () => p.locked, coverSheetViewController: () => obj("cs", {}, { mainPageContentViewController: obj("main", { view: () => p.sheet }) }) }),
    BLSDisableFlipbookAttribute: { disableFlipbook: () => "live" }, BLSAssertion: { "acquireWithExplanation:observer:attributes:": (e, o, a) => { assert.deepEqual(a, ["live"]); p.held++; return obj("assertion", { invalidate: () => { p.held--; } }); } } });
  const nightPage = (n, k) => { const h = view("holder", {}, { frame: [0, 0, 250, 250], window: "w" }), c = obj("container", { view: () => h }, {}); Object.defineProperty(c.state, "widgetDataSource", { get: () => p.nights[n].all[k()] }); return [h, c]; };
  p.nights = [icon("Small", ["left"]), icon("Small", ["r1", "r2"])]; p.pages = p.nights.map((i, n) => nightPage(n, () => i.all.length - 1)); p.configuring = null; const none = { childViewControllers: [] };
  p.info = obj("info", { "isKindOfClass:": () => true, stackConfigurationViewController: () => p.configuring, iconManager: () => obj("im", { isEditing: () => false, widgetExtensionProvider: () => null, rootFolder: () => obj("root", {}, { lists: [obj("list", {}, { icons: p.nights })] }) }) }); classes.AMUIInfographViewController = {};
  p.show = up => { const h = w.hooks["AMUIInfographViewController view" + (up ? "DidAppear:" : "WillDisappear:")]; h(p.info, () => { p.saved = p.nights.map(i => i.all.map(x => x.state.uniqueIdentifier)); }, true); };
  p.standby = up => w.hooks["SBAmbientTransientOverlayViewController viewDid" + (up ? "Appear:" : "Disappear:")](p.overlay(), () => {}, true); p.over = "com.apple.Music"; p.overlay = () => obj("ambient", { "isKindOfClass:": () => false, contentView: () => p.content, "valueForKey:": () => obj("activities", {}, { primaryActivityItem: obj("item", {}, { descriptor: obj("d", {}, { platterTargetBundleIdentifier: p.over }) }) }) });
  p.words = v => v.state.subviews[2].state.subviews[0].state.subviews.filter(l => l.state.alpha === 1).map(l => l.state.attributedText.state.s);
  const w = load(ID, { classes, views: { SBHWidgetStackScrollView: [scroll, view("scroll", {}, { delegate: obj("vc", {}, { childViewControllers: p.pages.map(x => x[1]) }) })] }, prefs: { user: SECRET, dev: MINE, ...prefs } }); p.w = w;
  p.step = (at, more = 1) => { clock += more; if (at !== undefined) p.at = at; w.run(); for (const f of w.repeats) f(); w.run(); for (const f of w.repeats) f(); };
  p.has = () => p.stack.all.some(x => x.state.uniqueIdentifier === PAGE);
  p.labels = () => p.page().state.subviews[2].state.subviews[0].state.subviews.map(l => ({ text: l.state.attributedText.state.s, parts: runs(l.state.attributedText), space: l.state.attributedText.state.each.map(a => a.NSParagraphStyle.state.paragraphSpacingBefore), scale: (l.state.transform || [1])[0], side: l.state.textAlignment, alpha: l.state.alpha, y: l.state.frame[1], h: l.state.frame[3] }));
  p.reel = () => p.page().state.subviews[2].state.subviews[0].state.frame[1]; p.lit = () => p.labels().filter(l => l.alpha === 1); w.run(); p.step(0); return p;
}
{ // the page: one more, marked as a suggestion, in the stack rather than the single widget; the request is the web player's
  const p = phone(), s = p.stack.all; assert(p.has(), p.w.logs.join("\n")); assert.equal(s.length, 3); assert.equal(s[2].state.suggestionSource, 1); assert.equal(p.stack.state.active, s[2]);
  assert.deepEqual(p.sent[0], ["https://amp-api.music.apple.com/v1/catalog/fr/songs/123/syllable-lyrics", { Authorization: "Bearer " + MINE, Cookie: "media-user-token=" + SECRET, Origin: "https://music.apple.com", Referer: "https://music.apple.com/" }]);
  assert.deepEqual(p.page().state.backgroundColor.slice(0, 3).map(x => Math.round(x * 255)), [16, 32, 48]);
  p.step(2); assert(/●/.test(p.lit()[0].text), "dots in the intro"); assert.equal(p.labels()[1].text, "One & two"); assert.equal(p.labels()[1].alpha * p.labels()[1].parts[0][2], 0.26); assert(p.labels()[1].scale < 1);
  // word by word, and the line in the middle of the page
  p.step(10.5); let l = p.lit(); assert.equal(l.length, 1); assert.equal(l[0].scale, 1); assert.deepEqual([l[0].parts[0], l[0].parts[l[0].parts.length - 1]], [["O", 20, 1], ["e & two", 20, 0.5]]); p.step(11); assert.deepEqual(p.lit()[0].parts, [["One ", 20, 1], ["& two", 20, 0.5]]); p.step(10.5); assert.equal(l[0].side, 0); assert(Math.abs(p.reel() + l[0].y + l[0].h / 2 - 70) <= 0.5);
  p.step(14.5); l = p.lit(); assert.equal(l[0].side, 2, "the second voice on the other side"); assert.deepEqual(l[0].parts[0], ["Other", 20, 1]); assert.equal(l[0].parts[l[0].parts.length - 1][1], 14); assert.equal(l[0].space[0], 0); assert.equal(l[0].space[7], 8, "the voices behind keep a distance"); assert.equal(p.labels().find(x => x.text === "One & two").alpha, 0.26);
  p.step(15.5); l = p.lit(); assert.deepEqual(l.map(x => x.side), [2, 1], "two at once"); assert(Math.abs(p.reel() + (l[0].y + l[1].y + l[1].h) / 2 - 70) <= 0.5);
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
  const count = () => p.sent.filter(x => /amp-api/.test(x[0])).length, asked = count(); p.song = 123; p.step(); assert(p.has()); assert.equal(count(), asked, "known already"); p.song = 0; p.step(); p.step(0, 3); assert(!p.has()); p.song = 123; p.step(); assert(p.has()); p.song = null; p.step(); assert(p.has(), "a moment without an answer"); p.step(0, 6); assert(!p.has());
}
{ // Siri changes its suggestions: ours stays, its own go. Should iOS remove it another way, it is put back
  const p = phone(), h = p.w.hooks, mine = p.stack.all[2], sort = () => h["SBLeafIcon removeIconDataSourcesPassingTest:"](p.stack, () => { for (const w of [...p.stack.all]) if (w.state.uniqueIdentifier !== "a" && w.state.uniqueIdentifier !== "b") p.stack.call("removeIconDataSource:", w); });
  sort(); assert(p.stack.all.includes(mine)); assert.equal(h["SBHWidget icon:displayNameForLocation:"](mine, () => "Tips"), "Paroles"); assert.equal(h["SBHWidget icon:displayNameForLocation:"](p.stack.all[0], () => "Weather"), "Weather"); assert.equal(mine.call("kind"), "tips");
  p.stack.all.pop(); p.step(5); assert(p.has(), "put back"); p.w.set("name", "Karaoke"); p.step(5); assert(p.has()); assert.equal(h["SBHWidget icon:displayNameForLocation:"](p.stack.all[2], () => "Tips"), "Karaoke");
  p.w.turn(false); assert(!p.has());
}
{ // removed by the user: it stays away until the next song. Editing: nothing moves
  const p = phone({ ttml: { 123: SONG, 7: SONG } }); p.w.hooks["SBHIconManager hideSuggestedWidgetFromStack:"](null, () => p.stack.all.pop()); p.step(5); p.step(6); assert(!p.has()); p.editing = true; p.song = 7; p.step(1); p.step(2); assert(!p.has()); p.editing = false; p.step(3); assert(p.has());
  p.editing = true; p.song = null; p.step(); p.step(0, 6); assert(p.has()); p.editing = false; p.step(); assert(!p.has());
}
{ // refused tokens: said once on the page, which then leaves; new ones are used at once
  const p = phone({ code: 401 }); assert(p.has()); assert(/jetons/.test(p.lit()[0].text)); p.step(5, 25); assert(!p.has()); p.song = 8; p.step(1); assert(!p.has());
  p.w.set("dev", "authorization: Bearer " + MINE.replace(/D/g, "Z") + "\n"); p.step(1); assert.equal(p.sent[p.sent.length - 1][1].Authorization, "Bearer " + MINE.replace(/D/g, "Z"));
}
{ // no tokens
  const p = phone({ prefs: { user: "", dev: "" } }); assert(!p.has()); assert.equal(p.sent.length, 0); assert(p.w.logs.some(l => /paste both tokens/.test(l)));
}
{ // settings: size, tap, alignment, offset, blurred cover; the turn of the stack
  const p = phone({ prefs: { front: "Never", back: "Blurred cover", align: "Center", duet: false } }); assert(p.has()); assert.equal(p.stack.state.active, null); assert.equal(p.page().state.subviews[0].state.image, "small 40,40");
  p.step(12.5); assert.equal(p.lit()[0].side, 1); p.w.set("shift", -1000); p.step(12.5); assert.equal(p.lit()[0].text, "One & two"); p.w.set("shift", 0); p.w.set("words", false); p.step(10.1); assert.deepEqual(p.lit()[0].parts, [["One & two", 20, 1]]);
  const touch = () => p.tap.state.target.call("touched:", p.tap); touch(); assert.deepEqual(p.launched, ["com.apple.Music"]);
  p.w.set("tap", "Jump to the line"); p.step(10.1); const next = p.labels().find(l => /Other/.test(l.text)); p.y = next.y + 3; touch(); assert.deepEqual(p.commands, [[24, { kMRMediaRemoteOptionPlaybackPosition: 12 }]]);
  p.w.set("size", "Small"); p.step(10.1); assert(!p.has()); assert.equal(p.icons[0].all.length, 2); p.w.set("size", "Large"); p.step(10.1); assert.equal(p.icons[0].all.length, 1); assert(p.w.logs.some(l => /no widget of the size Large/.test(l)));
}
{ // StandBy: over everything, big, the screen stays on; a tap shows StandBy until the next song
  const p = phone({ ttml: { 123: SONG, 7: SONG }, prefs: { night: "Full screen" } }), all = () => p.content.state.subviews; assert.equal(all().length, 0); assert.equal(p.held, 0); p.standby(true); p.w.run(); p.step(10.5); assert.equal(all().length, 1, p.w.logs.join("\n")); assert.deepEqual(all()[0].state.frame, [0, 0, 693, 320]); assert.deepEqual(p.words(all()[0]), ["One & two"]); assert(p.resets > 0); assert.equal(p.held, 1);
  const size = all()[0].state.subviews[2].state.subviews[0].state.subviews.find(l => l.state.alpha === 1).state.attributedText.state.each[0].NSFont; assert.equal(size, 34);
  p.step(61); assert.deepEqual(p.words(all()[0]), ["Three"]); p.w.set("night", "Off"); assert.equal(all().length, 0); p.w.set("night", "Full screen"); assert.equal(all().length, 1);
  const target = p.tap.state.target; target.call("touched:", obj("tap", {}, { view: all()[0] })); assert.equal(all().length, 0); p.step(12); assert.equal(all().length, 0); assert.deepEqual(p.launched, []); p.song = 7; p.step(10.5); p.step(10.5); assert.equal(all().length, 1);
  p.playing = false; p.step(10.5); assert.equal(all().length, 1); assert.equal(p.held, 0); const n = p.resets; p.step(10.5, 20); assert.equal(p.resets, n, "paused: the screen may sleep"); p.step(10.5, 20); assert.equal(all().length, 0); p.playing = true; p.step(10.5); assert.equal(all().length, 1); p.standby(false); assert.equal(all().length, 0); p.step(10.5); assert.equal(p.held, 0);
  p.standby(true); p.step(10.5); p.w.turn(false); assert.equal(all().length, 0); assert.equal(p.held, 0);
}
{ // StandBy that was open before the tweak; the player of iOS goes below the lyrics, a timer does not; the token is kept
  const p = phone({ prefs: { night: "Full screen" } }), all = () => p.content.state.subviews; assert.deepEqual(JSON.parse(p.kept), [SECRET]); p.early = true; p.step(10.5); assert.equal(all().length, 1, p.w.logs.join("\n")); const mine = all()[0]; p.content.call("addSubview:", view("player")); p.step(10.5); assert.equal(all()[1], mine); p.over = "com.apple.mobiletimer"; p.content.call("addSubview:", view("timer")); p.step(10.5); assert.equal(all()[1], mine); assert.equal(all().length, 3); assert(!p.w.logs.some(l => /failed/.test(l)), p.w.logs.join("\n"));
}
{ // StandBy: one more page in its right stack, out again before iOS saves the stacks; Siri leaves it alone; arranged by the user: out
  const p = phone({ ttml: { 123: SONG, 7: SONG } }), ids = n => p.nights[n].all.map(x => x.state.uniqueIdentifier), on = n => p.pages[n][0].state.subviews, N = PAGE + ".night"; p.standby(true); p.step(10.5); p.show(true); p.step(10.5);
  assert.deepEqual(ids(1), ["r1", "r2", N], p.w.logs.join("\n")); assert.deepEqual(ids(0), ["left"]); const mine = p.nights[1].all[2]; assert.equal(mine.state.suggestionSource, 1); assert.equal(p.nights[1].state.active, mine); assert.equal(p.content.state.subviews.length, 0, "nothing over StandBy"); assert.equal(on(1).length, 1); assert.deepEqual(on(1)[0].state.frame, [0, 0, 250, 250]); assert.deepEqual(p.words(on(1)[0]), ["One & two"]); assert(p.resets > 0);
  p.w.hooks["SBLeafIcon removeIconDataSourcesPassingTest:"](p.nights[1], () => p.nights[1].call("removeIconDataSource:", mine)); assert.equal(ids(1).length, 3); p.step(61); assert.deepEqual(p.words(on(1)[0]), ["Three"]); p.song = 7; p.step(10.5); p.step(10.5); assert.deepEqual(ids(1), ["r1", "r2", N]); assert.deepEqual(p.words(on(1)[0]), ["One & two"]);
  p.configuring = obj("sheet"); p.step(10.5); assert.deepEqual(ids(1), ["r1", "r2"]); assert.equal(on(1).length, 0); p.configuring = null; p.step(10.5); assert.equal(ids(1).length, 3); p.w.set("night", "Widget on the left"); assert.deepEqual([ids(0), ids(1)], [["left", N], ["r1", "r2"]]); p.step(10.5); assert.equal(on(0).length, 1); assert.equal(on(1).length, 0); p.w.set("night", "Right half"); assert.equal(ids(1).length, 3); assert.equal(ids(0).length, 1);
  p.show(false); assert.deepEqual(p.saved, [["left"], ["r1", "r2"]], "what iOS saves"); p.step(10.5); assert.equal(ids(1).length, 2); p.show(true); assert.equal(ids(1).length, 3); p.playing = false; p.step(10.5); assert.equal(ids(1).length, 3); p.step(10.5, 40); p.step(10.5); assert.equal(ids(1).length, 2); p.playing = true; p.step(10.5); assert.equal(ids(1).length, 3); p.w.turn(false); assert.equal(ids(1).length, 2); assert(!p.w.logs.some(l => /failed/.test(l)), p.w.logs.join("\n"));
}
{ // the Lock Screen: behind the notifications, no touches, without a widget too; kept on only when charging; an always-on screen moves once a second
  const p = phone({ prefs: { size: "Large" } }), all = () => p.sheet.state.subviews; assert(!p.has()); p.locked = true; p.step(10.5); assert.equal(all().length, 1, p.w.logs.join("\n")); assert.deepEqual(all()[0].state.frame, [12, 205, 296, 200]); assert.equal(all()[0].state.userInteractionEnabled, false); assert.equal(all()[0].state.backgroundColor[3], 0); assert.deepEqual(p.words(all()[0]), ["One & two"]); assert(p.resets > 0);
  p.ac = false; const n = p.resets; p.step(10.5, 4); p.step(10.5, 4); assert.equal(p.resets, n); p.w.set("lockOn", "Always"); p.step(10.5, 4); assert(p.resets > n);
  p.on = false; const m = p.resets; p.step(61, 4); assert.equal(p.resets, m, "a sleeping screen is not woken"); assert.deepEqual(p.words(all()[0]), ["Three"]); p.w.set("aod", false); p.step(11, 4); assert.equal(p.held, 0); p.on = true;
  p.w.set("lock", false); assert.equal(all().length, 0); p.w.set("lock", true); assert.equal(all().length, 1); p.locked = false; p.step(12); assert.equal(all().length, 0); assert(!p.w.logs.some(l => /failed/.test(l)), p.w.logs.join("\n"));
}
console.log("Lyrics ok");
