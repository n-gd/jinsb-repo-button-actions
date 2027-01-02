const assert = require("assert"), { obj, view, load } = require("./fake.js");
// A passcode screen of iOS: a keypad with 1-9, blank, 0, blank, 90 x 80 points apart, and an entry field that counts the digits
function phone({ prefs = {}, digits = 6, simple = true, code = "147896", lang = "fr-FR" } = {}) {
  const p = { entered: [], failed: 0, ticks: 0, buzz: 0, sounds: [], text: "iOS" }, classes = {}, kinds = k => ({ "isKindOfClass:": c => c.kind === k || (k === "Simple" && c.kind === "SBUIPasscodeLockViewSimpleFixedDigitKeypad") });
  const same = v => { v.known["isEqual:"] = x => x === v; v.known["setTransform:"] = t => { v.state.transform = t; }; v.known["setBounds:"] = b => { v.state.size = b; }; v.known["insertSubview:atIndex:"] = (s, i) => { v.state.subviews.splice(i, 0, s); s.state.superview = v; };
    v.known["insertSubview:aboveSubview:"] = (s, below) => { v.state.subviews.splice(v.state.subviews.indexOf(below) + 1, 0, s); s.state.superview = v; }; v.known["addGestureRecognizer:"] = g => { g.state.view = v; v.state.gesture = g; }; v.known["setTitle:forState:"] = t => { v.state.title = t; };
    v.known["addTarget:action:forControlEvents:"] = (t, a, n) => { assert.equal(n, 64); v.state.press = () => t.call(a, v); }; return v; };
  const fresh = (kind, known, state) => same(view(kind, known, state)); let typed = "", auto = 1;
  const field = p.field = fresh("field", { maxNumbersAllowed: () => digits, reset: () => { typed = ""; } });
  const inner = p.inner = fresh("TPNumberPad", { ...kinds("TPNumberPad"), "convertPoint:toView:": ([x, y]) => [x + 10, y] }, { frame: [10, 0, 300, 320] });
  const key = (c, i) => { const k = fresh("key", { stringCharacter: () => c || null }, { center: [60 + 90 * (i % 3), 40 + 80 * Math.floor(i / 3)], superview: inner, digit: c }); inner.state.subviews.push(k); return k; }; const keys = [..."123456789", "", "0", ""].map(key);
  const pad = p.pad = fresh("pad", { buttons: () => keys, ancillaryButtonOffset: () => 400 }, { frame: [0, 0, 320, 430] }), cancel = fresh("cancel"); pad.call("addSubview:", inner); pad.call("addSubview:", cancel);
  const base = { _defaultStatusText: () => p.w.hooks["SBUIPasscodeLockViewBase _defaultStatusText"](lock, () => "Face ID ou code") };
  const lock = p.lock = fresh("lock", { ...kinds(simple ? "Simple" : "Long"), ...base, _entryField: () => field, _numberPad: () => pad, _statusText: () => p.text, "_setStatusText:": t => { p.text = t; }, window: () => p.gone ? null : "window", setNeedsLayout: () => { p.asked = true; }, playsKeypadSounds: () => p.sound !== false, "setPlaysKeypadSounds:": v => { p.sound = v; },
    "passcodeLockNumberPad:keyDown:": (a, k) => { assert.equal(a, pad); auto = 0; typed += k.state.digit; p.sounds.push(p.sound); }, "passcodeLockNumberPad:keyUp:": (a, k) => { auto = 1; if (typed.length >= digits) { p.entered.push(typed); if (typed !== code) { typed = ""; p.failed++; p.w.hooks["SBUIPasscodeLockViewWithKeypad resetForFailedPasscode"](lock, () => {}); } } } });
  p.text = "Face ID ou code"; Object.assign(classes, { NSLocale: { preferredLanguages: () => [lang] }, SBUIPasscodeLockViewSimpleFixedDigitKeypad: {}, SBUIPasscodeLockNumberPad: {}, SBUIPasscodeLockViewWithKeyboard: {}, TPNumberPad: {}, UIView: { alloc: () => fresh("UIView") }, UIButton: { "buttonWithType:": () => fresh("UIButton") },
    UILongPressGestureRecognizer: { alloc: () => obj("new", { "initWithTarget:action:": (t, a) => { const g = obj("gesture", { "locationInView:": () => g.state.at, isMine: () => 1 }); g.state.fire = () => t.call(a, g); return g; } }) },
    UISelectionFeedbackGenerator: { alloc: () => obj("new", { init: () => obj("feel", { selectionChanged: () => p.ticks++ }) }) }, UINotificationFeedbackGenerator: { alloc: () => obj("new", { init: () => obj("feel", { "notificationOccurred:": n => { assert.equal(n, 2); p.buzz++; } }) }) } });
  p.w = load("com.ngd.patternlock", { classes, prefs, views: { SBUIPasscodeLockViewSimpleFixedDigitKeypad: [lock] } });
  p.layout = () => p.w.hooks["SBUIPasscodeLockViewWithKeypad layoutSubviews"](lock, () => {}); p.over = () => pad.state.subviews.find(v => v.state.tag === 260128); p.swap = () => pad.state.subviews.find(v => v.state.tag === 260129);
  p.spot = c => { const k = keys.find(k => k.state.digit === c); return [k.state.center[0] + 10, k.state.center[1]]; };
  p.touch = (state, at) => { const g = p.over().state.gesture; g.state.state = state; g.state.at = at; g.state.fire(); };
  // straight from point to point, in as few reports as a fast finger gives
  p.draw = (path, { lift = true, wait = false } = {}) => { [...path].forEach((c, i) => { p.touch(i ? 2 : 1, p.spot(c)); if (wait) p.w.timers.splice(0).forEach(f => f()); }); if (lift) p.touch(3, p.spot(path[path.length - 1])); };
  p.native = () => !inner.state.hidden && field.state.alpha !== 0 && !p.over(); return p;
}
{ // what iOS gets is the passcode, and once; the digits are hidden, nothing of it is in the log
  const p = phone(); p.layout(); assert(p.inner.state.hidden); assert.equal(p.field.state.alpha, 0); assert.equal(p.text, "Dessine ton schéma"); assert(!p.over().state.hidden); const subs = p.pad.state.subviews; assert(subs.indexOf(p.over()) < subs.findIndex(v => v.kind === "cancel"));
  p.draw("147896"); assert.deepEqual(p.entered, ["147896"]); assert.equal(p.ticks, 6); assert.equal(p.buzz, 0); assert(p.sounds.every(s => s === false)); assert.equal(p.sound, true); p.layout(); assert.equal(subs.filter(v => v.state.tag === 260128).length, 1);
  p.draw("179"); assert.equal(p.entered.length, 1); assert.equal(p.buzz, 1); p.w.run(); assert(!p.w.logs.some(l => /147896|\d{2}/.test(l)), p.w.logs.join()); assert.equal(p.w.logs.length, 2); }
{ // points that a straight, fast stroke passes count: 1 to 7 is 1 4 7. Knight's moves and diagonals touch nothing else
  const p = phone({ code: "-" }); p.layout(); p.draw("1793"); assert.deepEqual(p.entered, []); p.draw("179"); assert.deepEqual(p.entered, []); const q = phone({ digits: 4, code: "-" }); q.layout(); for (const path of ["1627", "1843", "5948"]) { q.entered.length = 0; q.draw(path); assert.deepEqual(q.entered, [path]); }
  q.entered.length = 0; q.draw("196"); assert.deepEqual(q.entered, ["1596"]); }
{ // too few or too many points: no attempt. Wrong: one attempt, red, then clean again
  const p = phone(); p.layout(); p.draw("14"); p.draw("1478963"); assert.deepEqual(p.entered, []); assert.equal(p.buzz, 2); p.draw("147852"); assert.equal(p.failed, 1); const lines = () => p.over().state.subviews.filter(v => v.state.transform); assert(lines().length); assert.deepEqual(lines()[0].state.backgroundColor.slice(0, 3), [1, 0.27, 0.23]); p.w.run(); assert.equal(lines().length, 0); assert.equal(p.over().state.subviews.length, 9);
  p.draw("147", { lift: false }); p.touch(4, [0, 0]); assert.equal(lines().length, 0); p.draw("147896"); assert.deepEqual(p.entered, ["147852", "147896"]); }
{ // a point again, a 0, the same digit twice by holding
  const p = phone({ digits: 4, code: "1412" }); p.layout(); p.draw("1412"); assert.deepEqual(p.entered, ["1412"]); p.w.set("again", false); p.draw("1412"); assert.equal(p.entered.length, 1);
  const z = phone({ digits: 4, code: "2580", prefs: { zero: true } }); z.layout(); assert.equal(z.over().state.subviews.length, 10); z.draw("2580"); assert.deepEqual(z.entered, ["2580"]);
  const h = phone({ digits: 4, code: "1123", prefs: { hold: true } }); h.layout(); h.w.run(); h.touch(1, h.spot("1")); h.w.timers.shift()(); h.w.timers.length = 0; h.touch(2, h.spot("2")); h.w.timers.length = 0; h.touch(2, h.spot("3")); h.touch(3, h.spot("3")); assert.deepEqual(h.entered, ["1123"]); h.w.run(); }
{ // 123: the keypad and back; hidden drawing leaves no trace; other settings at once
  const p = phone({ prefs: { trace: "Hidden" }, lang: "en-US" }); p.layout(); assert.equal(p.text, "Draw your pattern"); p.draw("147", { lift: false }); assert.equal(p.over().state.subviews.filter(v => v.state.transform).length, 0); assert(p.over().state.subviews.every(v => v.state.backgroundColor[3] === 0.85)); p.touch(4, [0, 0]); assert.equal(p.swap().state.title, "123");
  p.swap().state.press(); assert(!p.inner.state.hidden); assert(p.over().state.hidden); assert.equal(p.field.state.alpha, 1); assert.equal(p.text, "Face ID ou code"); assert.equal(p.swap().state.title, "Pattern"); p.swap().state.press(); assert(p.inner.state.hidden); assert.equal(p.text, "Draw your pattern"); p.text = "Lockout"; p.swap().state.press(); assert.equal(p.text, "Lockout"); }
{ // off, gone from the screen, other passcodes, and a fault: iOS's keypad is back
  let p = phone(); p.layout(); p.w.turn(false); assert(p.native()); assert(!p.swap()); assert.equal(p.text, "Face ID ou code"); p.layout(); assert(p.native()); p.w.turn(true); p.layout(); assert(!p.native());
  p.gone = true; p.w.repeats.forEach(f => f()); assert(p.native()); assert(p.asked); p.gone = false; p.layout(); p.draw("147896"); assert.equal(p.entered.length, 1);
  p = phone({ simple: false }); p.layout(); p.layout(); assert.equal(p.w.logs.filter(l => l.includes("4 or 6 digits")).length, 1); assert(!p.over()); assert(!p.inner.state.hidden); p = phone(); p.field.known.maxNumbersAllowed = () => { throw new Error("gone"); }; p.layout(); p.draw("147896"); assert(p.native()); assert.equal(p.text, "Face ID ou code"); assert(p.w.logs.some(l => l.includes("the keypad is back"))); p.layout(); assert(p.native());
  p = phone(); p.layout(); p.w.hooks["SBUIPasscodeLockNumberPad setVisible:animated:"](p.pad, () => {}, false, false); assert.equal(p.over().state.alpha, 0); }
console.log("PatternLock passed");
