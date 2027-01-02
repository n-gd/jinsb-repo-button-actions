// Pattern Lock for jinsb, iOS 27: a pattern to draw in place of the passcode keypad.
//
// The passcode stays the one of iOS. The points are its keys 1 to 9 without their digits: when the finger leaves the screen the
// keys of the points are pressed in that order, on iOS's own keypad, which is still there but hidden. So nothing is
// stored, and nothing about what was drawn may ever go into the log. A drawing with another number of points than the
// passcode has digits is not handed over: it does not count as an attempt. If it has too many, those that the finger only
// crossed on its way are left out.
// Only for passcodes of 4 or 6 digits. After a restart iOS's keypad is there until the first unlock.
const VERSION = "1.7";
const LOCK = "SBUIPasscodeLockViewWithKeypad", SIMPLE = "SBUIPasscodeLockViewSimpleFixedDigitKeypad", PAD = "SBUIPasscodeLockNumberPad", WORDS = "SBUIPasscodeLockViewWithKeyboard";
const COLORS = { White: [1, 1, 1], Blue: [0.25, 0.6, 1], Green: [0.3, 0.85, 0.45], Orange: [1, 0.6, 0.2], Pink: [1, 0.4, 0.65], Purple: [0.7, 0.45, 1] }, RED = [1, 0.27, 0.23], GREEN = COLORS.Green;
const SYMBOLS = { Heart: "heart.fill", Star: "star.fill" };
const SHORT = "Short trail", FIRST = 0.6;      // in distances between two keys: how near a point the finger may come down. Further on a setting says how near; from 0.44 on the way from 1 to 6 would touch the 2 and the 5
const LINE = 5, HOLD = 0.7, TAG = 260128, UNSEEN = 18, WRONG = "com.ngd.patternlock.wrong";      // UNSEEN: what iOS itself sets on a layer that is to be left out of screenshots and recordings
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const french = String((ask(cls("NSLocale"), "preferredLanguages") || [])[0] || "").startsWith("fr");
const TITLE = french ? "Dessine ton schéma" : "Draw your pattern", BACK = french ? "Schéma" : "Pattern";
let on = true, broken = false, told = false, other = false, misses = 0, shown = [], Hand = null, feel = null, bump = null, wall = null, fading = null, fades = [];
// shown: { lock, pad, inner, over, swap, keys, dots, near, lines, live, points, marks, seen, at, when, inside, turn, digits, flash, flashes, visible }. seen: which points were lit for those drawn

const paint = (rgb, a = 1) => cls("UIColor").call("colorWithRed:green:blue:alpha:", ...rgb, a), color = () => pref("color") === "Wallpaper" ? wallpaper() : COLORS[pref("color")] || COLORS.White;
// The color of the wallpaper of the Lock Screen, as bright as it gets: on top of itself it could not be seen otherwise
function wallpaper() {
  if (wall) return wall; wall = COLORS.White; try { const c = cls("SBWallpaperController").sharedInstance().valueForKey_("wallpaperPresenter").averageColorForVariant_(0), rgb = [c.redComponent(), c.greenComponent(), c.blueComponent()].map(Number), most = Math.max(...rgb); if (most > 0.02 && rgb.every(isFinite)) wall = rgb.map(x => Math.min(1, x / most)); } catch (x) { log("the color of the wallpaper is not known:", String(x && x.message || x)); } return wall;
}
const bare = e => (pref("points") === false || !!pref("flash")) && !(e && e.flash), button = () => pref("button") !== false, decoy = () => !!pref("decoy"), said = () => pref("words") !== false, pixel = n => Math.round(n * 3) / 3;
const trace = () => pref("trace") || SHORT, isSimple = o => !!cls(SIMPLE) && o.isKindOfClass_(cls(SIMPLE)), of = lock => shown.find(e => e.lock.isEqual_(lock));
const number = (key, normal) => { const v = pref(key); return v === null || v === undefined || v === "" || !isFinite(v) ? normal : Number(v); };
const near = () => Math.min(0.42, Math.max(0.2, number("area", 36) / 100)), dot = () => number("size", 14), big = () => dot() + 10, faint = () => number("opacity", 85) / 100, strong = () => number("drawn", 100) / 100;
// Whatever goes wrong here, iOS's keypad comes back
function safely(what, fn, ...a) { try { return fn(...a); } catch (e) { broken = true; log(what + " does not work, the keypad is back:", String(e && e.message || e)); for (const x of [...shown]) try { leave(x); } catch (y) { } } }

// ---------------- the points ----------------
function round(size, rgb) { const v = cls("UIView").alloc().initWithFrame_([0, 0, size, size]); v.setUserInteractionEnabled_(false); v.setBackgroundColor_(paint(rgb)); v.layer().setCornerRadius_(size / 2); return v; }
function shape(i) {                             // what a point looks like: a view, a symbol or an emoji
  const kind = pref("shape") || "Round"; let v;
  if (kind === "Emoji") { const all = letters(pref("emoji")); v = cls("UILabel").alloc().initWithFrame_([0, 0, 10, 10]); v.setText_(all[i % all.length]); v.setTextAlignment_(1); v.layer().setMasksToBounds_(true); v.setUserInteractionEnabled_(false); return { view: v, kind: "emoji" }; }
  if (SYMBOLS[kind]) { const image = cls("UIImage").systemImageNamed_(SYMBOLS[kind]); if (image) { v = cls("UIImageView").alloc().initWithFrame_([0, 0, 10, 10]); v.setImage_(image); v.setContentMode_(1); return { view: v, kind: "symbol" }; } }
  v = round(dot(), COLORS.White); if (kind === "Diamond") { const c = Math.SQRT1_2; v.setTransform_([c, c, -c, c, 0, 0]); } return { view: v, kind: kind === "Square" || kind === "Diamond" ? "square" : "round" };
}
function letters(text) { text = String(text || "").replace(/\s/g, "") || "❤️"; try { return [...new Intl.Segmenter().segment(text)].map(x => x.segment); } catch (x) { return [text]; } }      // an emoji can be several characters
function look(e, i, lit, rgb) {
  const { view: v, kind } = e.dots[i], size = (lit ? big() : dot()) * (kind === "emoji" || kind === "symbol" ? 1.7 : 1), much = lit ? strong() : faint(), tint = paint(rgb || (lit || pref("same") ? color() : COLORS.White), much), seen = lit || !bare(e); v.setBounds_([0, 0, size, size]);
  if (kind === "symbol") v.setTintColor_(tint); else { v.layer().setCornerRadius_(kind === "square" ? size * 0.18 : size / 2); v.setBackgroundColor_(kind !== "emoji" ? tint : rgb ? paint(rgb, 0.7) : cls("UIColor").clearColor()); }
  if (kind === "emoji") v.setFont_(cls("UIFont").systemFontOfSize_(size * 0.78)); v.setAlpha_(!seen ? 0 : kind === "emoji" ? much : 1);
}
// The points show for a moment and go again: enough to know where they are
function flash(e) {
  if (!pref("flash") || e.digits) return; e.flash = true; const n = ++e.flashes, lit = () => trace() === "Hidden" ? [] : trace() === SHORT ? e.seen.slice(-1) : e.seen; e.dots.forEach((d, i) => { if (!lit().includes(i)) look(e, i, false); });
  after(number("flashtime", 0.6), () => { if (n !== e.flashes || !shown.includes(e)) return; e.flash = false; const now = lit(); fades = e.dots.filter((d, i) => !now.includes(i)).map(d => d.view); fading = fading || callback(() => { for (const v of fades) v.setAlpha_(0); }); safely("fading", () => cls("UIView").call("animateWithDuration:animations:", 0.25, fading)); });
}
// The passcode was right: a wave over all points. It says nothing about which ones were drawn
function wave(e) {
  const turn = ++e.turn; for (const v of [...e.lines, e.live]) if (v) v.removeFromSuperview(); e.lines = []; e.live = null; e.points = []; e.marks = []; e.seen = []; const from = Math.min(...e.dots.map(d => d.place[0] + d.place[1]));
  e.dots.forEach((d, i) => { const go = () => { if (e.turn === turn && shown.includes(e)) safely("the wave", look, e, i, true, GREEN); }, late = (d.place[0] + d.place[1] - from) * 0.0008; if (late > 0) after(late, go); else go(); }); after(1.5, () => { if (e.turn === turn && shown.includes(e)) safely("clearing", clear, e); });
}
function stretch(v, [x, y], [X, Y]) {           // a line between two places
  const long = Math.hypot(X - x, Y - y), c = long ? (X - x) / long : 1, s = long ? (Y - y) / long : 0;
  v.setBounds_([0, 0, long + LINE, LINE]); v.setCenter_([(x + X) / 2, (y + Y) / 2]); v.setTransform_([c, s, -s, c, 0, 0]);
}
function line(e, rgb) { const v = round(LINE, rgb || color()); v.setAlpha_(0.8 * strong()); e.over.call("insertSubview:atIndex:", v, 0); return v; }
function clear(e) {
  e.turn++; for (const v of [...e.lines, e.live]) if (v) v.removeFromSuperview(); e.lines = []; e.live = null; e.points = []; e.marks = []; e.seen = []; e.at = null; e.inside = -1;
  e.dots.forEach((d, i) => look(e, i, false));
}
function wrong(e) {                             // red for a moment
  const turn = ++e.turn; if (trace() !== "Hidden") { for (const v of e.lines) v.setBackgroundColor_(paint(RED)); for (const i of trace() === SHORT ? bare(e) ? [] : e.dots.keys() : new Set(e.seen)) look(e, i, true, RED); }      // a short trail does not show afterwards what was drawn
  e.points = []; e.marks = []; e.seen = []; if (e.live) { e.live.removeFromSuperview(); e.live = null; } after(0.6, () => { if (e.turn === turn && shown.includes(e)) safely("clearing", clear, e); });
}
function add(e, i, at = e.dots[i].place, when = Date.now()) {
  const before = e.seen[e.seen.length - 1]; e.points.push(i); e.marks.push({ from: at, to: at, since: when, stay: Infinity }); let s = i;
  if (decoy()) { const others = [...e.dots.keys()].filter(k => k !== i && k !== before); s = others[Math.floor(Math.random() * others.length)]; } e.seen.push(s);      // for whoever watches the screen: another point lights up than the one that counts
  if (pref("bump") && digits(pref("bumps")).includes("1234567890"[i])) { bump = bump || cls("UIImpactFeedbackGenerator").alloc().initWithStyle_(2); bump.impactOccurred(); }      // some can be felt apart from the others
  else if (pref("haptic")) { feel = feel || cls("UISelectionFeedbackGenerator").alloc().init(); feel.selectionChanged(); }
  const moved = before !== undefined && before !== s; if (trace() === SHORT && moved) look(e, before, false);
  if (trace() !== "Hidden") look(e, s, true); if (trace() === SHORT && decoy()) { for (const v of e.lines) v.removeFromSuperview(); e.lines = []; }
  if (moved && (trace() === "Line and points" || trace() === SHORT && decoy())) { const v = line(e); stretch(v, e.dots[before].place, e.dots[s].place); e.lines.push(v); }
  if (pref("hold")) { const turn = ++e.turn; after(HOLD, () => { if (e.turn === turn && e.inside === i) safely("holding", add, e, i); }); }
}
// Points that only look like the others: they may light up and vibrate, but are left out of what is handed over. Which ones
// they are says which digits the passcode does not have, so that is never logged either.
const digits = text => String(text === null || text === undefined ? "" : text), fake = i => digits(pref("fakes")).includes("1234567890"[i]), real = e => { const keep = e.points.map((_, k) => k).filter(k => !fake(e.points[k])); return { points: keep.map(k => e.points[k]), marks: keep.map(k => e.marks[k]) }; };
function reach(e, x, y, when) {                       // on a point? It is left a little further out than it is entered
  if (e.inside >= 0) { const [a, b] = e.dots[e.inside].place; if (Math.hypot(x - a, y - b) < e.near * e.room) return; e.inside = -1; const m = e.marks[e.marks.length - 1]; if (m) { m.to = [x, y]; m.stay = when - m.since; } if (pref("hold")) e.turn++; }
  const far = d => Math.hypot(x - d.place[0], y - d.place[1]) / e.near; let i = e.dots.findIndex(d => far(d) < near()); e.room = near() + 0.05;
  if (i < 0 && !e.at) { const all = e.dots.map(far), least = Math.min(...all); if (least < FIRST) { i = all.indexOf(least); e.room = least + 0.1; } }      // where the finger comes down the nearest one is meant: who sees no points misses a little
  if (i < 0 || fake(i) && pref("react") === false) return;
  e.inside = i; if (pref("again") || !e.points.includes(i)) add(e, i, [x, y], when);
}
function follow(e, x, y) {                      // a fast finger jumps: all places in between count
  const now = Date.now(), was = e.at ? e.when : now, [a, b] = e.at || [x, y], steps = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / 6)); for (let n = 1; n <= steps; n++) reach(e, a + (x - a) * n / steps, b + (y - b) * n / steps, was + (now - was) * n / steps);
  e.at = [x, y]; e.when = now; if (!["Line and points", SHORT].includes(trace()) || !e.points.length || decoy()) return; if (!e.live) e.live = line(e); stretch(e.live, e.dots[e.points[e.points.length - 1]].place, e.at);
}
// The points that are meant. From one corner to the other the finger has to cross the middle: with too many points those go
// that it crossed straight on. If more were crossed than are too many, the quickest go, but only if they were clearly quicker.
// Otherwise null: a guess could cost an attempt.
function crossed(e, k) {
  const p = e.points, m = e.marks; if (!k || k >= p.length - 1 || p[k - 1] === p[k] || p[k + 1] === p[k]) return false;
  const [ax, ay, bx, by] = [m[k].from[0] - m[k - 1].to[0], m[k].from[1] - m[k - 1].to[1], m[k + 1].from[0] - m[k].to[0], m[k + 1].from[1] - m[k].to[1]];
  return (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1) > 0.8;
}
// Was the finger clearly slower on it than on the way there and away again? Then it is meant, however straight the line is.
function slowed(e, k) {
  const m = e.marks, [a, b, c] = [m[k - 1], m[k], m[k + 1]], far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), way = far(a.to, b.from) + far(b.to, c.from), time = b.since - a.since - a.stay + c.since - b.since - b.stay;
  return b.stay > 120 && way > 0 && b.stay > 1.8 * far(b.from, b.to) * time / way;
}
function meant(e, count) {
  const extra = e.points.length - count; if (extra <= 0) return extra ? null : e.points; if (pref("crossed") === false) return null;
  const list = e.points.map((_, k) => k).filter(k => crossed(e, k) && !slowed(e, k)).sort((a, b) => e.marks[a].stay - e.marks[b].stay); if (list.length < extra) return null;
  if (list.length > extra && !(e.marks[list[extra - 1]].stay < e.marks[list[extra]].stay * 0.6)) return null;
  const out = list.slice(0, extra); return e.points.filter((_, k) => !out.includes(k));
}
function finish(e) {
  const field = e.lock._entryField(); e.turn++; e.inside = -1; if (!e.points.length) return clear(e); const points = meant(real(e), Number(field.maxNumbersAllowed()));
  if (!points) { cls("UINotificationFeedbackGenerator").alloc().init().notificationOccurred_(2); if (e.points.length > 2) post(WRONG); return wrong(e); }
  const sounds = e.lock.playsKeypadSounds(); e.lock.setPlaysKeypadSounds_(false); if (e.live) { e.live.removeFromSuperview(); e.live = null; }
  try {
    field.reset(); const turn = e.turn; after(3, () => { if (e.turn === turn && shown.includes(e)) safely("clearing", clear, e); });
    for (const i of points) { const key = e.dots[i].key; e.lock.call("passcodeLockNumberPad:keyDown:", e.pad, key); e.lock.call("passcodeLockNumberPad:keyUp:", e.pad, key); }      // iOS checks after the last one
  } finally { e.lock.setPlaysKeypadSounds_(sounds); }
}
function drawn(gesture) {
  const e = shown.find(x => x.over.isEqual_(gesture.view())), state = Number(gesture.call("state")); if (!e || !on) return;
  if (state === 1) clear(e); if (state === 1 || state === 2) { const [x, y] = gesture.locationInView_(e.over); follow(e, x, y); } else if (state === 3) finish(e); else clear(e);
}

// ---------------- on iOS's keypad ----------------
function places(e) {                            // the points lie where the keys are
  const wanted = pref("zero") ? "1234567890" : "123456789", found = {}; for (const [i, key] of e.keys.entries()) { const c = String(ask(key, "stringCharacter") || (e.keys.length === 12 ? "123456789 0 "[i] : "")); if (/^\d$/.test(c)) found[c] = key; }
  if ([...wanted].some(c => !found[c])) throw new Error("keys are missing");
  const at = key => key.superview().call("convertPoint:toView:", key.center(), e.over), list = [...wanted].map(c => ({ key: found[c], place: at(found[c]).map(pixel) }));
  const key = JSON.stringify(list.map(d => d.place)); if (e.places === key) return; e.places = key; for (const d of e.dots) d.view.removeFromSuperview();
  e.dots = list; let near = 1e9; list.forEach((a, i) => list.slice(i + 1).forEach(b => { near = Math.min(near, Math.hypot(a.place[0] - b.place[0], a.place[1] - b.place[1])); })); e.near = near;
  for (const d of e.dots) { Object.assign(d, shape(e.dots.indexOf(d))); d.view.setCenter_(d.place); e.over.addSubview_(d.view); } clear(e);
}
function face(e) {                              // the pattern, or the digits
  e.over.setHidden_(e.digits); e.inner.setHidden_(!e.digits); e.lock._entryField().setAlpha_(e.digits || pref("circles") ? 1 : 0); e.swap.call("setTitle:forState:", !button() ? "" : e.digits ? BACK : "123", 0); title(e);
}
function title(e) {                             // (a message of iOS stays; the pattern works without the title, too)
  if (!has(e.lock, "_defaultStatusText") || !has(e.lock, "_setStatusText:")) return; const before = ask(e.lock, "_statusText"), plain = e.lock._defaultStatusText();
  if ([TITLE, e.plain].includes(String(before)) && String(before) !== String(plain)) e.lock._setStatusText_(plain);
}
function enter(lock) {
  const pad = lock._numberPad(), keys = (pad && ask(pad, "buttons")) || [], inner = keys.length ? keys[0].superview() : null;      // what holds the keys
  if (!inner || inner.isEqual_(pad)) throw new Error(!pad ? "no keypad" : !keys.length ? "a keypad without keys" : "the keys lie elsewhere");
  const old = pad.viewWithTag_(TAG); if (old) old.removeFromSuperview(); const old2 = pad.viewWithTag_(TAG + 1); if (old2) old2.removeFromSuperview();
  Hand = Hand || newClass("GDPatternHand", "NSObject", { "drawn:": ["v@:@", (self, orig, g) => { safely("drawing", drawn, g); }], "swap:": ["v@:@", (self, orig, b) => { if (button()) safely("the change", swap, b); }], "held:": ["v@:@", (self, orig, g) => { if (Number(g.call("state")) === 1) safely("the change", swap, g.view()); }] }).alloc().init();
  const [, , w, h] = pad.bounds(), over = cls("UIView").alloc().initWithFrame_([0, 0, w, h]), key = cls("UIButton").buttonWithType_(1), wide = button() ? 40 : 60, press = cls("UILongPressGestureRecognizer").alloc().call("initWithTarget:action:", Hand, "drawn:");
  press.setMinimumPressDuration_(0); over.setTag_(TAG); if (pref("unseen") !== false) over.layer().setDisableUpdateMask_(UNSEEN); over.addGestureRecognizer_(press); pad.call("insertSubview:aboveSubview:", over, inner);      // below Emergency and Cancel
  key.setTag_(TAG + 1); key.call("addTarget:action:forControlEvents:", Hand, "swap:", 64); key.setTintColor_(paint(COLORS.White)); key.setFrame_([w / 2 - wide, inner.frame()[1] + Number(pad.ancillaryButtonOffset()) - 22, wide * 2, 44]); pad.addSubview_(key);
  if (!button()) { const hold = cls("UILongPressGestureRecognizer").alloc().call("initWithTarget:action:", Hand, "held:"); hold.setMinimumPressDuration_(0.8); key.addGestureRecognizer_(hold); }
  const e = { lock, pad, inner, over, swap: key, keys, dots: [], lines: [], live: null, points: [], marks: [], seen: [], flash: false, flashes: 0, visible: true, at: null, inside: -1, turn: 0, digits: false, plain: "" };
  wall = null; shown.push(e); places(e); face(e); flash(e); if (!told) { told = true; log("the pattern is on the passcode screen"); }
}
function leave(e) {
  shown = shown.filter(x => x !== e); e.turn++; e.digits = true; e.points = []; e.over.removeFromSuperview(); e.swap.removeFromSuperview(); e.inner.setHidden_(false); e.lock._entryField().setAlpha_(1);
  title(e);
}
function swap(button) { const e = shown.find(x => x.swap.isEqual_(button)); if (!e) return; clear(e); e.lock._entryField().reset(); e.digits = !e.digits; face(e); flash(e); }
function unfit() { if (on && !other) { other = true; log("your passcode is not one of exactly 4 or 6 digits, so the pattern cannot be used: iOS's own screen stays"); } }
// iOS lays this screen out for the first time while it is still being made, without a keypad: it counts once it is in a window
function arrive(lock) {
  if (!on || broken || !lock || !lock.window()) return; if (!isSimple(lock)) return unfit(); const e = of(lock); if (e) return places(e);
  try { enter(lock); misses = 0; } catch (x) {
    for (const e of shown.filter(e => e.lock.isEqual_(lock))) leave(e);
    for (const tag of [TAG, TAG + 1]) { const half = lock.viewWithTag_(tag); if (half) half.removeFromSuperview(); }
    if (++misses === 1) { log("not yet:", String(x && x.message || x)); log("found:", names(lock, 0)); } if (misses >= 5) throw x; after(0.2, () => safely("the pattern", arrive, lock));
  }
}
// For the log, if the keypad is not where it should be: the kinds of views, never what stands on them
const names = (v, depth) => String(ask(v, "className") || "?") + (depth < 4 ? (l => l.length ? "(" + l.slice(0, 6).map(s => names(s, depth + 1)).join(" ") + (l.length > 6 ? " +" + (l.length - 6) : "") + ")" : "")(v.subviews() || []) : "");

if (typeof newClass !== "function") log("not possible here: script tweaks have to stay without jinsb (on by default in jinsb 2.6, see the gear on its Log tab)");
else if (!cls(SIMPLE) || !cls(PAD)) log("this iOS has another passcode screen");
else {
  hook(LOCK, "layoutSubviews", (self, orig) => { orig(); safely("the pattern", arrive, self); });
  hook("SBUIPasscodeLockViewBase", "didMoveToWindow", (self, orig) => { orig(); if (self.isKindOfClass_(cls(LOCK))) safely("the pattern", arrive, self); });
  if (cls(WORDS)) hook(WORDS, "layoutSubviews", (self, orig) => { orig(); unfit(); });      // a passcode with letters
  hook(LOCK, "resetForFailedPasscode", (self, orig) => { orig(); const e = of(self); if (e && !e.digits) safely("the end", wrong, e); });
  hook("SBUIPasscodeLockViewBase", "resetForSuccess", (self, orig) => { orig(); const e = of(self); if (on && e && !e.digits && pref("wave")) safely("the wave", wave, e); });
  hook(PAD, "setVisible:animated:", (self, orig, visible, animated) => { orig(visible, animated); if (visible) safely("the pattern", () => { const lock = ask(self, "delegate"); if (lock && lock.isKindOfClass_(cls(LOCK))) arrive(lock); }); const e = shown.find(x => x.pad.isEqual_(self)); if (e) safely("hiding", () => { e.over.setAlpha_(visible ? 1 : 0); e.swap.setAlpha_(visible ? 1 : 0); if (visible && !e.visible) flash(e); e.visible = !!visible; }); });
  hook("SBUIPasscodeLockViewBase", "_defaultStatusText", (self, orig) => { const plain = orig(), e = of(self); if (e) e.plain = String(plain); return on && !broken && isSimple(self) && !(e && e.digits) && said() ? TITLE : plain; });
  const all = () => { for (const lock of views(SIMPLE)) safely("the pattern", arrive, lock); };
  onPrefs(() => { broken = false; misses = 0; for (const e of [...shown]) safely("the settings", leave, e); all(); });
  onSwitch(v => { on = v; broken = false; misses = 0; feel = null; bump = null; if (v) all(); else for (const e of [...shown]) safely("the end", leave, e); });
  every(5, () => { for (const e of [...shown]) if (!e.lock.window()) { safely("the end", leave, e); e.lock.setNeedsLayout(); } });      // gone from the screen: if iOS shows it again, it asks for its layout first
  after(0, all); log("ready, version " + VERSION + ": shows on the passcode screen");
}
