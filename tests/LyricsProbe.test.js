const assert = require("assert"), { obj, view, load } = require("./fake.js");
const WORDS = '<tt itunes:timing="Word"><body><div><p begin="1.5" end="4.0"><span begin="1.5" end="2">One</span> <span begin="2" end="4">&amp; two</span></p><p begin="1:02.5" end="1:04">Three</p></div></body></tt>';
const SECRET = "MUTOKEN_do_not_leak_0123456789abcdef";
const JWT = "eyJ" + "A".repeat(40) + "." + "B".repeat(40) + "." + "C".repeat(40);
function net(map) {                                   // a fake network: first matching URL substring wins
  let delegate = null;
  const classes = {
    NSURL: { "URLWithString:": s => obj("url", { absoluteString: () => s }, { u: String(s) }) },
    NSMutableURLRequest: { "requestWithURL:": u => obj("req", { "setValue:forHTTPHeaderField:": () => {} }, { u: String(u.state.u), timeoutInterval: 0 }) },
    NSMutableData: { data: () => { const parts = []; return obj("md", { "appendData:": d => parts.push(String(d.state.s)), length: () => parts.join("").length }, { parts }); } },
    NSString: { alloc: () => obj("s", { "initWithData:encoding:": d => d.state.parts ? d.state.parts.join("") : String(d.state.s || "") }),
      "stringWithString:": x => obj("s", { "writeToFile:atomically:encoding:error:": () => true }, { s: String(x) }), "stringWithContentsOfFile:encoding:error:": () => null },
    NSFileManager: { defaultManager: () => obj("fm", { "URLsForDirectory:inDomains:": () => [obj("u", { path: () => "/tmp/lp" })] }) },
    NSURLSessionConfiguration: { ephemeralSessionConfiguration: () => obj("cfg") }, NSOperationQueue: { mainQueue: () => obj("q") },
    NSURLSession: { "sessionWithConfiguration:delegate:delegateQueue:": (c, d) => { delegate = d; let id = 1;
      const sess = obj("session", { "dataTaskWithRequest:": req => { const url = req.state.u, n = id++; let found = false;
        const task = obj("task", { taskIdentifier: () => n, cancel: () => {}, response: () => found ? obj("resp", { statusCode: () => 200 }) : null, error: () => found ? null : obj("err"),
          resume: () => { const key = Object.keys(map).find(k => url.includes(k)); found = key !== undefined;
            if (found) delegate.call("URLSession:dataTask:didReceiveData:", sess, task, obj("chunk", {}, { s: map[key] }));
            delegate.call("URLSession:task:didCompleteWithError:", sess, task, found ? null : obj("err")); } });
        return task; } }); return sess; } },
    MRNowPlayingRequest: { localNowPlayingItem: () => obj("item", {}, { identifier: "song1", metadata: obj("meta", { calculatedPlaybackPosition: () => 3 }, { hasLyricsAvailable: true, lyricsAvailable: true, iTunesStoreIdentifier: 123, duration: 100 }) }),
      localNowPlayingPlayerPath: () => obj("p", {}, { client: obj("c", {}, { bundleIdentifier: "com.apple.Music" }) }) },
    UIApplication: { sharedApplication: () => obj("app", { windows: () => [] }) }, UIScreen: { mainScreen: () => view("UIScreen", {}, { frame: [0, 0, 320, 693] }) },
    UILabel: { alloc: () => view("UILabel") }, UIFont: { "boldSystemFontOfSize:": n => n }, _MRLyricsEventProtobuf: {}, _MRLyricsItemProtobuf: {} };
  return classes;
}
{ // the cookie way: music.apple.com -> developer token -> amp-api -> timed lyrics; token never logged
  const map = { "music.apple.com/us/browse": '<script src="/assets/index-x.js"></script>', "/assets/index-x.js": 'a="' + JWT + '";', "/songs/123/syllable-lyrics": JSON.stringify({ data: [{ attributes: { ttml: WORDS } }] }) };
  const w = load("com.ngd.lyricsprobe", { classes: net(map), prefs: { user: SECRET } }); w.run();
  const all = w.logs.join("\n");
  assert(/settings: store fr - token set \(36 characters/.test(all), "token not loaded: " + all);
  assert(/dev token: found, length \d+/.test(all), "no dev token: " + all);
  assert(/RESULT cookie: YES with syllable-lyrics - HTTP 200 - \d+ chars, timing Word - 2 lines, 1 with words/.test(all), "cookie did not work: " + all);
  assert(!all.includes(SECRET), "THE TOKEN LEAKED INTO THE LOG");
  assert(!/One|Three|&\s*two/.test(all), "lyric text leaked: " + all);
  assert(/_MRLyricsEventProtobuf mergeFrom: hooked:/.test(all), all);
}
{ // no token: a clear hint, nothing crashes
  const w = load("com.ngd.lyricsprobe", { classes: net({}) }); w.run();
  assert(w.logs.some(l => /token empty/.test(l)), w.logs.join("\n"));
  assert(w.logs.some(l => /put your media-user-token in the settings/.test(l)), w.logs.join("\n"));
}
{ // amp-api refuses (bad token): the error is reported, no crash, no leak
  const map = { "music.apple.com/us/browse": '<script src="/assets/index-x.js"></script>', "/assets/index-x.js": 'a="' + JWT + '";', "/songs/123/syllable-lyrics": JSON.stringify({ errors: [{ status: "401", title: "Unauthorized" }] }), "/songs/123/lyrics": JSON.stringify({ errors: [{ status: "401" }] }) };
  const w = load("com.ngd.lyricsprobe", { classes: net(map), prefs: { user: SECRET } }); w.run();
  const all = w.logs.join("\n");
  assert(/cookie syllable-lyrics HTTP 200 error.*401/.test(all), "error not reported: " + all);
  assert(!all.includes(SECRET), "token leaked on error");
}
console.log("LyricsProbe ok");
