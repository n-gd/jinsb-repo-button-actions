const assert = require("assert"), { obj, view, load } = require("./fake.js");
const WORDS = '<tt itunes:timing="Word"><body><div><p begin="1.5" end="4.0"><span begin="1.5" end="2">One</span> <span begin="2" end="4">&amp; two</span></p><p begin="1:02.5" end="1:04">Three</p></div></body></tt>';
function phone({ answers, playing = true }) {     // answers: what each of the two ways gives: text, an error, or nothing ever
  const state = { at: 0, asked: [] }, answer = a => obj("result", {}, typeof a === "string" ? { result: obj("response", {}, { lyricsContent: a }), error: null } : { result: null, error: obj("error", {}, { domain: "Lyrics", code: -3007, description: "bad https://example.com/secret" }) });
  let current; const op = i => ({ alloc: () => obj("new", { init: () => obj("op", { start: () => { state.asked.push(i); current.state.promiseResult = answer(answers[i]); } }) }) });
  const data = obj("metadata", { calculatedPlaybackPosition: () => state.at }, { lyricsAdamID: 7, iTunesStoreIdentifier: 7, hasLyricsAvailable: true, lyricsAvailable: true, duration: 100, playbackRate: 1 });
  const classes = {
    MRNowPlayingRequest: { localNowPlayingItem: () => playing ? obj("item", {}, { identifier: "a", metadata: data }) : null }, UIScreen: { mainScreen: () => view("UIScreen", {}, { frame: [0, 0, 320, 693] }) },
    AMSPromise: { alloc: () => obj("new", { init: () => current = obj("promise", { isFinished: () => true, completionHandlerAdapter: () => "block" }) }) },
    MPStoreLyricsMusicKitRequestOperation: op(0), MPStoreLyricsRequestOperation: op(1),
    UILabel: { alloc: () => view("UILabel") }, UIFont: { "boldSystemFontOfSize:": n => n } };
  const icon = obj("icon", {}, { widgets: [1, 2], gridSizeClass: "medium", indexOfActiveDataSource: 0 }), top = view("top"), stack = view("stack", { "convertRect:toView:": () => [14, 90, 292, 141], window: () => 1 }, { frame: [0, 0, 292, 141], delegate: obj("host", {}, { widgetIcon: icon, className: "SBHWidgetStackViewController" }) });
  top.call("addSubview:", stack);
  const w = load("com.ngd.lyricsprobe", { classes, views: { SBHWidgetStackScrollView: [stack] } }); w.run();
  const text = at => { state.at = at; w.repeats[1](); const p = top.state.subviews[1]; return p ? p.state.subviews[0].state.text : null; };
  return { w, state, top, text };
}
{ // the first way fails, the second gives lyrics; the line follows the song; no address and no lyrics in the log
  const p = phone({ answers: [null, WORDS] }); assert.deepEqual(p.state.asked, [0, 1]); const all = p.w.logs.join("\n");
  assert(/RESULT lyrics: YES with MPStoreLyricsRequestOperation.*timing Word - 2 lines with a time, 1 with words - first line 1.5 to 4, words at 1.5 2/.test(all), all); assert(!/example|One|Three/.test(all), all);
  p.w.repeats[0](); assert.equal(p.text(0), "…"); assert.equal(p.text(3), "One & two"); assert.equal(p.text(63), "Three");
  p.w.turn(false); assert.equal(p.text(63), null);
}
{ const p = phone({ answers: [null, null] }); assert(p.w.logs.some(l => l.includes("none of the ways"))); p.w.repeats[0](); assert.equal(p.text(3), null); }
{ const p = phone({ answers: [], playing: false }); assert.equal(p.text(0), null); assert.deepEqual(p.state.asked, []); }
console.log("LyricsProbe ok");
