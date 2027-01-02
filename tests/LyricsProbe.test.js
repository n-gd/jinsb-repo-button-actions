const assert = require("assert"), { obj, view, load } = require("./fake.js");
const WORDS = '<tt itunes:timing="Word"><body><div><p begin="1.5" end="4.0"><span begin="1.5" end="2">One</span> <span begin="2" end="4">&amp; two</span></p><p begin="1:02.5" end="1:04">Three</p></div></body></tt>';
function phone({ scheme = "file", text = WORDS, playing = true } = {}) {
  const state = { at: 0 };
  const url = obj("url", {}, { scheme, absoluteString: scheme + ":///x.ttml" });
  const data = obj("metadata", { calculatedPlaybackPosition: () => state.at }, { hasLyricsAvailable: true, lyricsAvailable: true, hasLyricsURL: !!text, lyricsURL: url, duration: 100, playbackRate: 1 });
  const item = obj("item", {}, { identifier: "a", metadata: data });
  const classes = {
    MRNowPlayingRequest: { localNowPlayingItem: () => playing ? item : null, localNowPlayingPlayerPath: () => obj("path", {}, { client: obj("c", {}, { bundleIdentifier: "com.apple.Music" }) }) },
    NSData: { "dataWithContentsOfURL:": () => text ? obj("d", {}, { bytes: text }) : null },
    NSString: { alloc: () => obj("s", { "initWithData:encoding:": d => d.state.bytes }) },
    NSBundle: { "bundleWithPath:": () => obj("b", { load: () => true }) },
    UIScreen: { mainScreen: () => view("UIScreen", {}, { frame: [0, 0, 320, 693] }) },
    UILabel: { alloc: () => view("UILabel") }, UIFont: { "boldSystemFontOfSize:": n => n },
    _MRLyricsEventProtobuf: {}, _MRLyricsItemProtobuf: {} };
  const icon = obj("icon", {}, { widgets: [1, 2, 3], gridSizeClass: "medium" }), top = view("top");
  const stack = view("stack", { "convertRect:toView:": () => [14, 90, 292, 141], window: () => 1 }, { frame: [0, 0, 292, 141], delegate: obj("host", {}, { widgetIcon: icon }) });
  top.call("addSubview:", stack);
  const w = load("com.ngd.lyricsprobe", { classes, views: { SBHWidgetStackScrollView: [stack] } }); w.run();
  const text2 = at => { state.at = at; w.repeats[1](); const p = top.state.subviews[1]; return p ? p.state.subviews[0].state.text : null; };
  return { w, state, top, text: text2 };
}
{ // a readable file URL gives timed lyrics; the line follows the song; no lyric text in the log
  const p = phone(); const all = p.w.logs.join("\n");
  assert(/RESULT lyrics: YES from the file.*timing Word - 2 lines with a time, 1 with words/.test(all), all);
  assert(/_MRLyricsEventProtobuf mergeFrom: hooked:/.test(all), all);
  assert(!/One|Three|&\s*two/.test(all), all);
  p.w.repeats[0](); assert.equal(p.text(0), "…"); assert.equal(p.text(3), "One & two"); assert.equal(p.text(63), "Three");
  p.w.turn(false); assert.equal(p.text(63), null);
}
{ const p = phone({ scheme: "https" }); assert(p.w.logs.some(l => /lyricsURL: https .* not read/.test(l))); assert(p.top.state.subviews.length === 1); }
{ const p = phone({ text: "" }); assert(p.w.logs.some(l => /has a URL: false/.test(l))); }
{ // a lyric event decoded in SpringBoard is counted
  const p = phone({ text: "" }); const h = p.w.hooks["_MRLyricsEventProtobuf mergeFrom:"];
  const ev = obj("ev", {}, { startTime: 12.5 }); h(ev, () => {}, obj("from")); assert(p.w.logs.some(l => /lyric event heard in SpringBoard: 1 so far, this one's time 12.5/.test(l)));
}
console.log("LyricsProbe ok");
