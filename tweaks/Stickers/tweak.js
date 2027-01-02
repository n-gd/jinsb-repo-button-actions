// Stickers for jinsb, iOS 27: the stickers of Stickerboard (github.com/apsun/Stickerboard) in a panel over any app, to
// send them and to put them in order.
//
// How Stickerboard keeps them: plain picture files in its app group. A folder is a page of its keyboard, and the only order
// is that of the names. So order is a number in front of a name here ("0001~ cat.png", "01~ Cats"). Its button "Import"
// replaces that whole folder by what lies in the app's Documents: every change is made there too.
// The swipe on the keyboard, the panel over every app and the pasting are done the way ClipLog of jinsb does them.
const VERSION = "1.5", TOGGLE = "com.ngd.stickers.toggle", APP = "com.crossbowffs.stickerboard", INSIDE = "/Library/Application Support/com.crossbowffs.stickerboard";
const PICTURE = /\.(png|jpe?g|gif|webp|heic|heif|tiff?|bmp)$/i, TYPES = [["com.compuserve.gif", "gif"], ["public.png", "png"], ["public.jpeg", "jpg"], ["public.heic", "heic"], ["org.webmproject.webp", "webp"], ["public.tiff", "tiff"]];
const has = (o, sel) => !!o && !!o.call("respondsToSelector:", sel), ask = (o, sel, ...a) => has(o, sel) ? o.call(sel, ...a) : null;
const said = new Set(), once = text => { if (!said.has(text)) { said.add(text); log(text); } };
const safely = (what, fn) => { try { return fn(); } catch (e) { log(what + " failed: " + String(e && e.message || e)); return null; } };
const french = /^fr/i.test(String((safely("language", () => ask(cls("NSLocale"), "preferredLanguages")) || [])[0] || ""));
const T = french ? { root: "Sans dossier", trash: "Corbeille", faves: "Favoris", pack: "Dossier", none: "Stickerboard n'a pas été trouvé", empty: "Aucun sticker ici", copied: "Copié", moved: "Rangé", noCopy: "Aucune image copiée", added: "Ajouté", failed: "Ça n'a pas marché : regarde le journal", hint: "Touche un dossier pour y ranger la sélection", edit: "Touche pour sélectionner, reste appuyé pour déplacer", sure: "Encore une fois pour supprimer pour de bon", many: "30 à la fois au maximum", noApple: "iOS a refusé : regarde le journal", first: "Sélectionne d'abord des stickers", name: "Nom du dossier", cancel: "Annuler", binned: "Mis à la corbeille" }
  : { root: "No folder", trash: "Trash", faves: "Favourites", pack: "Folder", none: "Stickerboard was not found", empty: "No stickers here", copied: "Copied", moved: "Moved", noCopy: "No picture is copied", added: "Added", failed: "That did not work: see the log", hint: "Tap a folder to put the selection there", edit: "Tap to select, hold to move", sure: "Once more to delete for good", many: "30 at a time at most", noApple: "iOS refused: see the log", first: "Select stickers first", name: "Name of the folder", cancel: "Cancel", binned: "Moved to the trash" };
let on = true;
const number = (key, normal) => Number(pref(key)) || normal, list = o => Array.isArray(o) ? o : o ? o.call("allObjects") || [] : [];

// ---------------- the files ----------------
const fm = () => cls("NSFileManager").defaultManager(), exists = p => !!fm().fileExistsAtPath_(p), entries = p => fm().call("contentsOfDirectoryAtPath:error:", p, null);
const dirOf = rel => rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "", last = rel => rel.slice(rel.lastIndexOf("/") + 1), join = (dir, name) => dir ? dir + "/" + name : name;
const bare = name => name.replace(/^\d{2,4}~ /, ""), pad = (n, size) => String(n).padStart(size, "0");
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }) || (a < b ? -1 : a > b ? 1 : 0);
let home = null;                               // { base, keys: what the keyboard shows, files: Documents or null, trash }
function locate() {
  if (home && exists(home.base)) return home; home = null;
  const proxies = [cls("LSApplicationProxy").applicationProxyForIdentifier_(APP)], look = p => {       // a sideloaded app can have another identifier, and its group too
    const groups = ask(p, "groupContainerURLs") || {}; for (const name of Object.keys(groups)) { const at = String(groups[name].path()); if (exists(at + INSIDE) || /stickerboard/i.test(name)) return [at, p]; } return null; };
  let found = safely("the app", () => look(proxies[0]));
  if (!found) for (const p of safely("the apps", () => list(cls("LSApplicationWorkspace").defaultWorkspace().allInstalledApplications())) || []) if (/stickerboard/i.test(String(ask(p, "bundleIdentifier"))) && (found = safely("the app", () => look(p)))) break;
  if (!found) { const all = "/private/var/mobile/Containers/Shared/AppGroup"; for (const d of safely("the groups", () => entries(all)) || []) if (exists(all + "/" + d + INSIDE)) { found = [all + "/" + d, null]; break; } }
  if (!found) { once("Stickerboard was not found: no app group of it can be seen"); return null; }
  const base = found[0] + INSIDE, data = ask(ask(found[1], "dataContainerURL"), "path"); home = { base, keys: base + "/Stickers", files: data ? data + "/Documents" : null, trash: base + "/Trash" };
  folder(home.keys); return home;
}
function folder(path) { if (!exists(path)) fm().call("createDirectoryAtPath:withIntermediateDirectories:attributes:error:", path, true, null, null); return exists(path); }
function put(how, from, to) { return !exists(to) && !!fm().call(how + "ItemAtPath:toPath:error:", from, to, null); }      // never over something
const copy = (from, to) => put("copy", from, to), move = (from, to) => put("move", from, to), remove = path => !!fm().call("removeItemAtPath:error:", path, null);
const under = root => exists(root) ? list(fm().call("subpathsOfDirectoryAtPath:error:", root, null)).map(String).filter(p => !/(^|\/)\./.test(p)) : [];
let packs = [], now = 0;                       // [{ dir, name, files: [path in the folder], trash }]
const shown = () => packs[now] || { dir: "", name: "", files: [] }, rootOf = pack => pack.trash ? home.trash : home.keys, pathOf = (pack, rel) => rootOf(pack) + "/" + rel;
function reload(stay) {
  const at = stay === undefined ? shown().dir : stay, by = new Map(), all = under(home.keys);
  for (const rel of all) { const dir = PICTURE.test(rel) ? dirOf(rel) : rel; if (!PICTURE.test(rel) && !entries(home.keys + "/" + rel)) continue; if (!by.has(dir)) by.set(dir, []); if (dir !== rel) by.get(dir).push(rel); }
  for (const dir of [...by.keys()]) if (dir && !by.get(dir).length && all.some(r => r.startsWith(dir + "/"))) by.delete(dir);      // only a way to others
  packs = [...by.keys()].sort(natural).map(dir => ({ dir, name: dir ? dir.split("/").map(bare).join(" - ") : T.root, files: by.get(dir).sort((a, b) => natural(last(a), last(b))) }));
  const gone = under(home.trash).filter(r => PICTURE.test(r)).sort(natural); if (gone.length) packs.push({ dir: ":trash", name: T.trash, files: gone, trash: true });
  now = Math.max(0, packs.findIndex(p => p.dir === at));
}
// Before the first change: a copy of everything (APFS copies without taking up room), and what only the keyboard has goes to
// Documents, or "Import" would delete it.
function prepare() {
  if (home.ready) return true; const safe = home.base + "/Backup"; if (!exists(safe) && !copy(home.keys, safe)) { log("no copy could be made first, so nothing is changed"); return false; }
  if (home.files && exists(home.files)) {
    const mine = under(home.keys).filter(r => PICTURE.test(r)), there = new Set(under(home.files).filter(r => PICTURE.test(r))), set = new Set(mine), spare = new Map(); let added = 0, put = 0;
    for (const r of there) if (!set.has(r)) spare.set(last(r), spare.has(last(r)) ? null : r);       // in another folder there: it follows
    for (const r of mine) if (!there.has(r)) { folder(join(home.files, dirOf(r))); const other = spare.get(last(r)); if (other && fm().call("contentsEqualAtPath:andPath:", home.files + "/" + other, home.keys + "/" + r)) { spare.set(last(r), null); if (move(home.files + "/" + other, home.files + "/" + r)) put++; } else if (copy(home.keys + "/" + r, home.files + "/" + r)) added++; }
    log("the Files folder of Stickerboard:", added, "copied,", put, "moved, so that Import keeps them");
  } else log("the Files folder of Stickerboard cannot be reached: do not use its Import button");
  return home.ready = true;
}
const roots = () => [home.keys, ...(home.files && exists(home.files) ? [home.files] : [])];
// Moves and new names, [from, to] in the folder. What takes the place of another one waits under a third name meanwhile.
function shift(plan) {
  plan = plan.filter(([a, b]) => a !== b); if (!plan.length) return true; if (!prepare()) return false; let good = true;
  for (const root of roots()) {
    const todo = plan.filter(([a]) => exists(root + "/" + a)), from = new Set(todo.map(([a]) => a)), late = [];
    for (const [a, b] of todo) { folder(root + "/" + dirOf(b)); if (!from.has(b)) { late.push([a, b]); continue; } const wait = join(dirOf(b), "wait-" + late.length + "-" + last(b)); late.push([move(root + "/" + a, root + "/" + wait) ? wait : a, b]); }
    for (const [a, b] of late) if (!move(root + "/" + a, root + "/" + b)) { good = false; log("a sticker could not be moved", root === home.keys ? "in the keyboard" : "in Files"); }
    for (const dir of new Set(todo.map(([a]) => dirOf(a)))) for (let d = dir; d; d = dirOf(d)) { const left = entries(root + "/" + d); if (!left || list(left).some(n => n !== ".DS_Store") || plan.some(([, b]) => b.startsWith(d + "/"))) break; remove(root + "/" + d); }
  }
  const kept = plan.map(([a, b]) => [b, thumbs.get(home.keys + "/" + a)]); for (const [a] of plan) thumbs.delete(home.keys + "/" + a); for (const [b, t] of kept) if (t && good) thumbs.set(home.keys + "/" + b, t); return good;
}
function free(dir, name, taken = new Set()) {  // a name nothing has yet, in both places
  const dot = name.lastIndexOf("."), stem = name.slice(0, dot), end = name.slice(dot); let rel = join(dir, name); for (let i = 2; taken.has(rel) || roots().some(r => exists(r + "/" + rel)); i++) rel = join(dir, stem + " " + i + end); taken.add(rel); return rel;
}
const arrange = (dir, files) => shift(files.map((rel, i) => [rel, join(dir, pad(i + 1, 4) + "~ " + bare(last(rel)))]));       // the order of a folder
function orderPacks(order) {                   // the order of the pages: every folder gets its number
  const plan = []; order.forEach((p, i) => { const dir = pad(i + 1, 2) + "~ " + p.name.replace(/\//g, "-"); p.to = dir; for (const rel of p.files) plan.push([rel, join(dir, last(rel))]); });
  const good = shift(plan); for (const p of order) if (!p.files.length && p.to !== p.dir) for (const r of roots()) if (exists(r + "/" + p.dir)) move(r + "/" + p.dir, r + "/" + p.to); return good;
}
function newPack(name) { if (!prepare()) return null; const used = packs.map(p => p.name); let n = name, i = 1; if (!n) do n = T.pack + " " + i++; while (used.includes(n));
  const dir = pad(packs.reduce((m, p) => Math.max(m, Number((/^(\d\d)~ /.exec(p.dir) || [])[1]) || 0), 0) + 1, 2) + "~ " + n; for (const r of roots()) folder(r + "/" + dir); return dir; }
function into(dir, rels, from) {               // stickers of the folder `from` to another one
  const taken = new Set(); if (!from.trash) return shift(rels.map(r => [r, free(dir, bare(last(r)), taken)])); if (!prepare()) return false;
  return rels.map(r => { const to = free(dir, bare(last(r)), taken), ok = move(home.trash + "/" + r, home.keys + "/" + to); if (ok && home.files) { folder(join(home.files, dir)); copy(home.keys + "/" + to, home.files + "/" + to); } return ok; }).every(Boolean);
}
function bin(rels) {
  if (!prepare() || !folder(home.trash)) return false;
  return rels.map(r => { let name = bare(last(r)), i = 2; while (exists(home.trash + "/" + name)) name = i++ + " " + bare(last(r)); const ok = move(home.keys + "/" + r, home.trash + "/" + name); if (ok && home.files && exists(home.files + "/" + r)) remove(home.files + "/" + r); return ok; }).every(Boolean);
}
function duplicate(dir, rels) {                // for the favourites
  if (!prepare()) return false; const taken = new Set(); return rels.map(r => { const to = free(dir, bare(last(r)), taken), ok = copy(home.keys + "/" + r, home.keys + "/" + to); if (ok && home.files) copy(home.keys + "/" + to, home.files + "/" + to); return ok; }).every(Boolean);
}

// ---------------- pictures ----------------
const thumbs = new Map(), queue = []; let busy = false, picture = null, drawer = null;
const open = path => cls("UIImage").imageWithContentsOfFile_(path), fit = (size, most) => { const k = Math.min(1, most / Math.max(size[0], size[1], 1)); return [Math.max(1, Math.round(size[0] * k)), Math.max(1, Math.round(size[1] * k))]; };
function thumb(path, use) {                    // one after the other, so that scrolling stays smooth
  const t = thumbs.get(path); if (t) return use(t); queue.push([path, use]); if (!busy) { busy = true; after(0.01, next); }
}
function next() {
  const job = queue.pop(); if (!job || !ui || !ui.open) { queue.length = 0; busy = false; return; }      // what is on the screen now first
  safely("a small picture", () => { let t = thumbs.get(job[0]); if (!t) { const i = open(job[0]); if (!i) return; t = i.call("imageByPreparingThumbnailOfSize:", fit(i.size().map(Number), 220)) || i; if (thumbs.size > 400) thumbs.delete(thumbs.keys().next().value); thumbs.set(job[0], t); } job[1](t); }); after(0.01, next);
}
function png(image, most) {                    // drawn anew, as PNG
  const size = fit(image.size().map(Number).map(v => v * (Number(image.scale()) || 1)), most), f = cls("UIGraphicsImageRendererFormat").preferredFormat(); f.setScale_(1); f.setOpaque_(false);
  drawer = drawer || callback(() => { if (picture) picture[0].drawInRect_([0, 0, ...picture[1]]); }); picture = [image, size]; try { return [cls("UIGraphicsImageRenderer").alloc().call("initWithSize:format:", size, f).PNGDataWithActions_(drawer), size]; } finally { picture = null; }
}
const ending = path => (/\.([^.]+)$/.exec(path) || [])[1].toLowerCase(), bytes = path => cls("NSData").dataWithContentsOfFile_(path);

// ---------------- sending ----------------
// Command-V, as ClipLog does it: SpringBoard makes the key events, and the field that has the keyboard pastes.
let client = 0n, copied = -1;              // copied: the number of the pasteboard with a sticker of ours on it
function pasteKeys() {
  const tools = typeof __jinsb === "object" && __jinsb && __jinsb.tools, C = tools && tools.C; if (typeof C !== "function") { once("this jinsb does not let a script press keys: paste by hand"); return false; }
  const nothing = C("CFAllocatorGetDefault"); client = client || C("IOHIDEventSystemClientCreate", nothing); if (!client) { once("iOS gives no way to press keys: paste by hand"); return false; }
  [[0xE3, 1], [0x19, 1], [0x19, 0], [0xE3, 0]].forEach(([key, down], i) => after(0.15 + i * 0.04, () => safely("pasting", () => {
    const e = C("IOHIDEventCreateKeyboardEvent", nothing, C("mach_absolute_time"), 7n, BigInt(key), BigInt(down), 0n); if (!e) throw new Error("no key event");
    try { C("IOHIDEventSetSenderID", e, 0x8000000817319375n); C("IOHIDEventSystemClientDispatchEvent", client, e); } finally { C("CFRelease", e); } }))); return true;
}
function send(path) {
  const kind = ending(path), most = { "Large": 512, "Medium": 320, "Small": 160 }[pref("size")], asIs = kind === "gif" || !most && /^(png|jpe?g)$/.test(kind), data = asIs ? bytes(path) : png(open(path), most || 2048)[0]; if (!data) throw new Error("the file cannot be read");
  cls("UIPasteboard").generalPasteboard().call("setData:forPasteboardType:", data, kind === "gif" ? "com.compuserve.gif" : asIs && kind !== "png" ? "public.jpeg" : "public.png"); copied = Number(cls("UIPasteboard").generalPasteboard().changeCount());
  if (pref("haptic") !== false) safely("the tap", () => cls("UIImpactFeedbackGenerator").alloc().initWithStyle_(0).impactOccurred());
  const closes = pref("closes") !== false; if (closes) close(); else tell(T.copied); if (pref("paste") !== false) after(closes ? 0.15 : 0.02, () => safely("pasting", pasteKeys));
}
// Apple's own stickers. Only a few programs of iOS may put one there, and SpringBoard is none of them. So this goes the way of
// "Add Sticker" in Photos: iOS shows its drawer of stickers, which belongs to a program that may, and the drawer is handed the
// pictures. It answers each one, but jinsb cannot pass on whether with an error.
const PICKER = "_UIStickerPickerViewController", PART = "_UIStickerRepresentation"; let drawerOf = null, answered = null, Guest = null;      // drawerOf: { window, picker, todo, sent, answers, ready, over }
function parts(path) {                         // what iOS makes of a picture: one of up to 900 points, and a small one for the keyboard
  const image = open(path); if (!image) return null; let [data, size] = png(image, 618); if (Number(data.length()) > 500000) [data, size] = png(image, 400); const [small, little] = png(image, 100);
  return [[data, size, "still"], [small, little, "keyboard"]].map(([d, s, role]) => cls(PART).alloc().call("initWithData:type:size:role:", d, "public.png", s, "com.apple.stickers.role." + role));
}
function toApple(paths) {
  if (drawerOf || !cls(PICKER) || !cls(PART)) { log("the sticker drawer of iOS is", drawerOf ? "busy" : "not there"); return false; }
  const window = cls("UIWindow").alloc().initWithWindowScene_(scene()), under = cls("UIViewController").alloc().init(), picker = cls(PICKER).alloc().init(), d = drawerOf = { window, picker, todo: [...paths], all: paths.length, sent: 0, answers: 0, ready: false, over: false };
  Guest = Guest || newClass("GDStickersGuest", "NSObject", { "stickerPickerViewControllerDidLoad": ["v@:", () => { safely("the sticker drawer", () => { const d = drawerOf; if (d && !d.ready) { d.ready = true; after(0.6, () => hand1(d)); } }); }], "stickerPickerViewControllerDidDismiss": ["v@:", () => { safely("the sticker drawer", () => endDrawer(drawerOf)); }] }).alloc().init();
  answered = answered || callback(() => { if (drawerOf) drawerOf.answers++; });
  try {
    window.setWindowLevel_(1102); window.setBackgroundColor_(color("clearColor")); window.setRootViewController_(under); window.setHidden_(false); picker.setDelegate_(Guest); picker.setSourceView_(under.view()); picker.setSourceRect_([0, 0, 1, 1]); under.call("presentViewController:animated:completion:", picker, false, null);
  } catch (e) { endDrawer(d); throw e; }
  after(8, () => { if (!d.ready && !d.over) { log("the sticker drawer of iOS did not open"); endDrawer(d); } }); return true;
}
function hand1(d) {                            // the next one, once the drawer has answered the one before
  if (d.over) return; const path = d.todo.shift(); if (!path) { log("the sticker drawer of iOS was given", d.sent, "of", d.all + ", it answered", d.answers); return after(1.2, () => endDrawer(d)); }
  const given = safely("a sticker for the drawer", () => { const p = parts(path), root = d.window.rootViewController().view(); if (!p) return false; const view = make("UIImageView", [120, 120, 80, 80]); view.setImage_(open(path)); view.setContentMode_(1); d.picker.call("addStickerWithRepresentations:previewView:originatingView:completion:", p, view, root, answered); d.sent++; return true; });
  const had = d.answers; let left = 20; const wait = () => { if (d.over) return; if (!given || d.answers > had || left-- <= 0) return after(0.3, () => hand1(d)); after(0.2, wait); }; wait();
}
function endDrawer(d) { if (!d || d.over) return; d.over = true; if (drawerOf === d) drawerOf = null; safely("closing the drawer", () => { if (d.picker.presentingViewController()) d.picker.dismissCard(); }); after(0.5, () => d.window.setHidden_(true)); }
// What is copied is read on a queue: SpringBoard would stand still while another app has to hand it over, or iOS asks.
let waiting = null; const reading = cls("NSOperationQueue").alloc().init(); reading.setMaxConcurrentOperationCount_(1);
function addCopied() {
  const board = cls("UIPasteboard").generalPasteboard(), types = list(board.pasteboardTypes()).map(String), kind = TYPES.find(([t]) => types.includes(t)); if (!kind) return tell(T.noCopy);
  const pack = shown(), op = waiting = cls("NSInvocationOperation").alloc().call("initWithTarget:selector:object:", board, "dataForPasteboardType:", kind[0]); reading.addOperation_(op); let left = 100;
  const look = () => { if (!op.isFinished()) return left-- > 0 ? after(0.1, () => safely("adding", look)) : tell(T.failed); if (waiting === op) waiting = null; const data = op.result(); if (!data) return tell(T.noCopy); if (!prepare()) return tell(T.failed);
    const dir = pack.trash ? "" : pack.dir, rel = free(dir, "sticker-" + new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-") + "." + kind[1]), good = roots().map(r => { folder(r + "/" + dir); return !!data.call("writeToFile:atomically:", r + "/" + rel, true); })[0]; log("a copied picture was", good ? "added" : "not added"); refresh(dir); tell(good ? T.added : T.failed); }; look();
}
// iOS also asks whether an app may paste what the Home Screen copied: that is answered as long as a sticker from here is on the
// pasteboard. As soon as anything else is copied, iOS asks as always.
safely("the question of iOS", () => hook("SBAlertItemsController", "activateAlertItem:", (self, orig, item) => {
  const ours = safely("the question of iOS", () => { if (!item || !item.isKindOfClass_(cls("SBUserNotificationAlert")) || String(item.valueForKey_("alertSource")) !== "pasted") return false; if (waiting && !waiting.isFinished()) { waiting = null; return true; }
    return on && pref("allow") !== false && copied >= 0 && Number(cls("UIPasteboard").generalPasteboard().changeCount()) === copied; }); if (!ours) return orig(); once("the question whether an app may paste was answered"); after(0, () => item.call("_sendResponseAndCleanUp:", 1));
}));

// ---------------- the panel ----------------
let ui = null, hand = null, editing = false, sure = false; const chosen = new Set();
const color = name => cls("UIColor")[name](), make = (name, frame) => cls(name).alloc().initWithFrame_(frame), symbol = (name, size) => cls("UIImage").call("systemImageNamed:withConfiguration:", name, cls("UIImageSymbolConfiguration").configurationWithPointSize_(size));
const COMMANDS = { 1: "close", 2: "add", 3: "left", 4: "right", 5: "rename", 6: "fave", 7: "apple", 8: "bin", 9: "done", 10: "fresh", 11: "edit" }, TABS = 100;
function scene() { let best = null, most = -1; for (const s of list(cls("UIApplication").sharedApplication().connectedScenes())) { if (!s.isKindOfClass_(cls("UIWindowScene"))) continue; const n = (Number(s.activationState()) === 0 ? 1 : 0) + (String(s.session().role()) === "UIWindowSceneSessionRoleApplication" ? 2 : 0); if (n > most) { most = n; best = s; } } return best; }
const turned = () => { const o = Number(ask(cls("UIApplication").sharedApplication(), "activeInterfaceOrientation")); return o >= 1 && o <= 4 ? o : 1; }, locked = () => !!ask(ask(cls("SBLockScreenManager"), "sharedInstance"), "isUILocked");
// A window made here does not turn with the interface: this is a rectangle of the interface for it.
function fixed([x, y, w, h], [sw, sh], o) { const dx = x + w / 2 - sw / 2, dy = y + h / 2 - sh / 2, side = o >= 3, [a, b] = o === 2 ? [-dx, -dy] : o === 3 ? [-dy, dx] : o === 4 ? [dy, -dx] : [dx, dy], [W, H] = side ? [sh, sw] : [sw, sh], [p, q] = side ? [h, w] : [w, h]; return [W / 2 + a - p / 2, H / 2 + b - q / 2, p, q]; }
function frames() { const s = cls("UIScreen").mainScreen().bounds().slice(2).map(Number), o = turned(), W = Math.min(s[0], 480), H = Math.round(s[1] * number("tall", 55) / 100), x = (s[0] - W) / 2; return { o, W, H, key: [o, W, H, s[0], s[1]].join(), up: fixed([x, s[1] - H, W, H], s, o), down: fixed([x, s[1], W, H], s, o) }; }
function slide(window, frame, seconds) { const V = cls("UIView"); V.call("beginAnimations:context:", null, null); V.setAnimationDuration_(seconds); window.setFrame_(frame); V.commitAnimations(); }
function button(tag, name, frame, tint) { const b = cls("UIButton").buttonWithType_(1); b.setFrame_(frame); b.setTag_(tag); b.call("setImage:forState:", symbol(name, 18), 0); if (tint) b.setTintColor_(color(tint)); b.call("addTarget:action:forControlEvents:", hand, "pressed:", 64); return b; }
function makeHand() {
  const quiet = (what, fn) => (self, orig, ...a) => { safely(what, () => fn(...a)); };
  hand = hand || newClass("GDStickersHand", "NSObject", {
    "pressed:": ["v@:@", quiet("a button", b => pressed(Number(b.tag())))], "held:": ["v@:@", quiet("holding", held)], "down:": ["v@:@", quiet("closing", () => close())],
    "touched:": ["v@:@", quiet("the keyboard", () => { const open = begun; begun = null; if (open) open(); })], "gestureRecognizerShouldBegin:": ["B@:@", (self, orig, g) => !!safely("the keyboard", () => fromKeyboard(g))],
    "collectionView:numberOfItemsInSection:": ["q@:@q", () => shown().files.length], "collectionView:cellForItemAtIndexPath:": ["@@:@@", (self, orig, grid, path) => cell(grid, path)],
    "collectionView:didSelectItemAtIndexPath:": ["v@:@@", quiet("a tap", (grid, path) => tapped(Number(path.item())))], "collectionView:canMoveItemAtIndexPath:": ["B@:@@", () => editing && !shown().trash],
    "collectionView:moveItemAtIndexPath:toIndexPath:": ["v@:@@@", quiet("moving", (grid, a, b) => { const p = shown(), [f] = p.files.splice(Number(a.item()), 1); p.files.splice(Number(b.item()), 0, f); const files = [...p.files]; after(0.05, () => safely("moving", () => { chosen.clear(); const good = arrange(p.dir, files); refresh(p.dir); if (!good) tell(T.failed); })); })],
  }).alloc().init(); return hand;
}
function build(f, s) {
  makeHand(); const window = cls("UIWindow").alloc().initWithWindowScene_(s), W = f.W, H = f.H, panel = make("UIView", [0, 0, W, H]), back = cls("UIVisualEffectView").alloc().initWithEffect_(cls("UIBlurEffect").effectWithStyle_(8)); window.setWindowLevel_(1101); window.setBackgroundColor_(color("clearColor")); window.setClipsToBounds_(true); window.layer().setCornerRadius_(22);
  back.setFrame_([0, 0, W, H]); panel.addSubview_(back); const grip = make("UIView", [W / 2 - 20, 6, 40, 5]); grip.setBackgroundColor_(color("tertiaryLabelColor")); grip.layer().setCornerRadius_(2.5); panel.addSubview_(grip);
  const tabs = make("UIScrollView", [8, 16, W - 100, 44]), line = make("UILabel", [14, 60, W - 28, 18]); tabs.setShowsHorizontalScrollIndicator_(false); line.setFont_(cls("UIFont").systemFontOfSize_(12)); line.setTextColor_(color("secondaryLabelColor")); panel.addSubview_(tabs); panel.addSubview_(line);
  panel.addSubview_(button(2, "plus.circle.fill", [W - 88, 16, 42, 44])); panel.addSubview_(button(1, "xmark.circle.fill", [W - 46, 16, 42, 44], "secondaryLabelColor"));
  const n = Math.round(number("columns", 4)), flow = cls("UICollectionViewFlowLayout").alloc().init(), side = Math.floor((W - 16 - (n - 1) * 6) / n); flow.setItemSize_([side, side]); flow.setMinimumInteritemSpacing_(5); flow.setMinimumLineSpacing_(6); flow.setSectionInset_([4, 8, 24, 8]);
  const grid = cls("UICollectionView").alloc().call("initWithFrame:collectionViewLayout:", [0, 82, W, H - 82], flow); grid.setBackgroundColor_(color("clearColor")); grid.call("registerClass:forCellWithReuseIdentifier:", cls("UICollectionViewCell"), "s"); grid.setDataSource_(hand); grid.setDelegate_(hand); grid.setAlwaysBounceVertical_(true);
  const hold = cls("UILongPressGestureRecognizer").alloc().call("initWithTarget:action:", hand, "held:"), down = cls("UISwipeGestureRecognizer").alloc().call("initWithTarget:action:", hand, "down:"); hold.setMinimumPressDuration_(0.3); grid.addGestureRecognizer_(hold); down.setDirection_(8); panel.addGestureRecognizer_(down); panel.addSubview_(grid);
  const bar = make("UIView", [0, H - 62, W, 62]), tools = [[3, "arrow.left"], [4, "arrow.right"], [5, "pencil"], [6, "star"], ...(cls(PICKER) && cls(PART) ? [[7, "apple.logo"]] : []), [8, "trash", "systemRedColor"], [9, "checkmark.circle.fill"]]; bar.setBackgroundColor_(color("secondarySystemBackgroundColor")); tools.forEach(([tag, name, tint], i) => bar.addSubview_(button(tag, name, [i * W / tools.length, 2, W / tools.length, 42], tint))); bar.setHidden_(true); panel.addSubview_(bar);
  window.addSubview_(panel); whenGone(window, "setHidden:", 1); return { window, panel, tabs, line, grid, bar, side, key: f.key + "/" + n, made: [], open: false, W, H };
}
function lay(f) { const side = f.o >= 3, a = { 2: [-1, 0, 0, -1, 0, 0], 3: [0, 1, -1, 0, 0, 0], 4: [0, -1, 1, 0, 0, 0] }[f.o] || [1, 0, 0, 1, 0, 0]; ui.panel.setTransform_([1, 0, 0, 1, 0, 0]); ui.panel.setBounds_([0, 0, f.W, f.H]); ui.panel.setCenter_(side ? [f.H / 2, f.W / 2] : [f.W / 2, f.H / 2]); ui.panel.setTransform_(a); }
function show() {
  if (!on) return; if (ui && ui.open) return close(); if (locked()) return once("not opened while the phone is locked"); const s = scene(), f = frames(); if (!s) throw new Error("no scene");
  if (ui && ui.key !== f.key + "/" + Math.round(number("columns", 4))) { ui.window.setHidden_(true); ui = null; } ui = ui || build(f, s); ui.window.setWindowScene_(s); lay(f); ui.window.setFrame_(f.down); ui.open = true; ui.down = f.down; ui.at = f.key; editing = false; chosen.clear();
  if (!locate()) { packs = []; refreshView(); tell(T.none); } else { const first = pref("start") === "First folder"; reload(first ? "" : undefined); if (first) now = 0; refreshView(); } ui.window.setHidden_(false); slide(ui.window, f.up, 0.28); watch(ui);
}
function close() { const u = ui; if (!u || !u.open) return; u.open = false; slide(u.window, u.down, 0.22); after(0.26, () => { if (!u.open) u.window.setHidden_(true); }); }
function watch(u) { after(0.5, () => { if (u !== ui || !u.open) return; if (safely("the panel", () => locked() || frames().key !== u.at) !== false) return close(); watch(u); }); }
let words = 0; const tell = text => { if (!ui) return; const n = ++words; ui.line.setText_(text); after(2.5, () => { if (n === words) caption(); }); };
function caption() { if (!ui) return; const p = shown(); ui.line.setText_(editing ? chosen.size ? chosen.size + " · " + T.hint : p.name + " · " + T.edit : p.files.length ? p.name + " · " + p.files.length : packs.length ? p.name + " · " + T.empty : T.empty); }
function refresh(dir) { reload(dir); if (ui) refreshView(); }
function refreshView() {
  for (const v of ui.made) v.removeFromSuperview(); ui.made = []; let x = 0; const names = pref("tabs") === "Names", add = (tag, width, dress) => { const b = cls("UIButton").buttonWithType_(names ? 1 : 0); b.setFrame_([x, 2, width, 40]); b.setTag_(tag); b.layer().setCornerRadius_(10); b.call("addTarget:action:forControlEvents:", hand, "pressed:", 64); dress(b); ui.tabs.addSubview_(b); ui.made.push(b); x += width + 4; };
  packs.forEach((p, i) => add(TABS + i, names ? 24 + 9 * p.name.length : 44, b => { b.setBackgroundColor_(color(i === now ? "tertiarySystemFillColor" : "clearColor")); b.setAccessibilityLabel_(p.name); if (names) return b.call("setTitle:forState:", p.name, 0); b.call("setImage:forState:", symbol(p.trash ? "trash" : "folder", 18), 0); b.setImageEdgeInsets_([5, 7, 5, 7]); b.imageView().setContentMode_(1); if (!p.trash && p.files.length) { const u = ui; thumb(pathOf(p, p.files[0]), t => { if (u === ui) b.call("setImage:forState:", t, 0); }); } }));
  add(editing ? 10 : 11, 44, b => b.call("setImage:forState:", symbol(editing ? "folder.badge.plus" : "slider.horizontal.3", 18), 0)); ui.tabs.setContentSize_([x, 44]); ui.bar.setHidden_(!editing); ui.grid.setFrame_([0, 82, ui.W, ui.H - 82 - (editing ? 62 : 0)]); sure = false; ui.grid.reloadData(); caption();
}
function cell(grid, path) {
  const c = grid.call("dequeueReusableCellWithReuseIdentifier:forIndexPath:", "s", path); safely("a cell", () => {
    const i = Number(path.item()), p = shown(), rel = p.files[i], s = ui.side; let v = c.contentView().viewWithTag_(7), m = c.contentView().viewWithTag_(8); if (!v) { v = make("UIImageView", [4, 4, s - 8, s - 8]); v.setTag_(7); v.setContentMode_(1); c.contentView().addSubview_(v); m = make("UIImageView", [s - 26, s - 26, 22, 22]); m.setTag_(8); m.setImage_(symbol("checkmark.circle.fill", 18)); c.contentView().addSubview_(m); }
    const picked = chosen.has(rel), at = pathOf(p, rel), mark = i + 1; m.setHidden_(!picked); v.setAlpha_(picked ? 0.5 : 1); c.setTag_(mark); if (!thumbs.has(at)) v.setImage_(null); thumb(at, t => { if (Number(c.tag()) === mark && shown().files[i] === rel) v.setImage_(t); }); }); return c;
}
function tapped(i) { const p = shown(), rel = p.files[i]; if (!rel) return; if (!editing) { if (p.trash) return pressed(11); return send(pathOf(p, rel)); } if (chosen.has(rel)) chosen.delete(rel); else chosen.add(rel); sure = false; ui.grid.reloadItemsAtIndexPaths_([cls("NSIndexPath").call("indexPathForItem:inSection:", i, 0)]); caption(); }
function held(g) {
  const state = Number(g.state()), where = g.locationInView_(ui.grid).map(Number), path = ui.grid.indexPathForItemAtPoint_(where); if (!editing) { if (state !== 1) return; editing = true; chosen.clear(); if (path) chosen.add(shown().files[Number(path.item())]); return refreshView(); }
  if (state === 1) { if (path) ui.grid.beginInteractiveMovementForItemAtIndexPath_(path); } else if (state === 2) ui.grid.updateInteractiveMovementTargetPosition_(where); else if (state === 3) ui.grid.endInteractiveMovement(); else ui.grid.cancelInteractiveMovement();
}
function pressed(tag) {
  const p = shown(), rels = p.files.filter(r => chosen.has(r));
  if (tag >= TABS) { const to = packs[tag - TABS]; if (!to) return; if (editing && rels.length && to !== p) { if (to.trash) return pressed(8); const good = into(to.dir, rels, p); chosen.clear(); refresh(p.dir); return tell(good ? T.moved : T.failed); } chosen.clear(); now = tag - TABS; ui.grid.setContentOffset_([0, 0]); return refreshView(); }
  const what = COMMANDS[tag]; if (what !== "bin") sure = false; if (!home && what !== "close") return tell(T.none);
  if (what === "close") return close(); if (what === "add") return addCopied(); if (what === "edit") { editing = true; return refreshView(); } if (what === "done") { editing = false; chosen.clear(); return refreshView(); }
  if (what === "fresh") { const dir = newPack(); if (!dir) return tell(T.failed); const good = !rels.length || into(dir, rels, p); chosen.clear(); refresh(dir); return good ? undefined : tell(T.failed); }
  if (what === "left" || what === "right") { const order = packs.filter(x => x.dir && !x.trash), i = order.indexOf(p), j = i + (what === "left" ? -1 : 1); if (i < 0 || j < 0 || j >= order.length) return; order.splice(j, 0, order.splice(i, 1)[0]); const good = orderPacks(order); chosen.clear(); refresh(p.to); return good ? undefined : tell(T.failed); }
  if (what === "rename") return p.dir && !p.trash ? rename(p) : undefined; if (!rels.length && what === "bin" && !p.trash && p.dir && !p.files.length) { for (const r of roots()) if (exists(r + "/" + p.dir) && !list(entries(r + "/" + p.dir)).length) remove(r + "/" + p.dir); return refresh(""); }
  if (!rels.length) return tell(T.first);
  if (what === "fave") { const f = packs.find(x => x.name === T.faves && !x.trash), dir = f ? f.dir : newPack(T.faves), good = !!dir && !p.trash && duplicate(dir, rels); chosen.clear(); refresh(p.dir); return tell(good ? T.added + " · " + T.faves : T.failed); }
  if (what === "apple") { if (rels.length > 30) return tell(T.many); if (!toApple(rels.map(r => pathOf(p, r)))) return tell(T.noApple); chosen.clear(); return close(); }
  if (what === "bin") { if (p.trash && !sure) { sure = true; return tell(T.sure); } const good = p.trash ? rels.map(r => remove(home.trash + "/" + r)).every(Boolean) : bin(rels); chosen.clear(); refresh(p.dir); return tell(good ? p.trash ? "OK" : T.binned : T.failed); }
}
// The name of a folder is asked in a window of its own: it needs the keyboard, which the app underneath has until then.
let asks = null, answer = [];
function rename(p) {
  const window = cls("UIWindow").alloc().initWithWindowScene_(scene()), under = cls("UIViewController").alloc().init(), alert = cls("UIAlertController").call("alertControllerWithTitle:message:preferredStyle:", T.name, null, 1); window.setWindowLevel_(1102); window.setBackgroundColor_(color("clearColor")); window.setRootViewController_(under); alert.addTextFieldWithConfigurationHandler_(null); list(alert.textFields())[0].setText_(p.name); asks = { window, alert, p };
  if (!answer.length) answer = [() => { const a = asks; asks = null; if (a) after(0.3, () => a.window.setHidden_(true)); }, () => { const a = asks, name = a && String(list(a.alert.textFields())[0].text() || "").trim().replace(/[\/:]/g, "-").replace(/^\.+/, ""); answer[2](); if (!name || name === a.p.name || packs.some(x => x.name === name)) return; const order = packs.filter(x => x.dir && !x.trash), one = order.find(x => x.dir === a.p.dir); if (!one) return; one.name = name; const good = orderPacks(order); refresh(one.to); if (!good) tell(T.failed); }].map(fn => callback(() => safely("the name", fn))), answer[2] = () => { const a = asks; asks = null; if (a) after(0.3, () => a.window.setHidden_(true)); };
  const action = (title, kind, fn) => alert.addAction_(cls("UIAlertAction").call("actionWithTitle:style:handler:", title, kind, fn)); action(T.cancel, 1, answer[0]); action("OK", 0, answer[1]); window.makeKeyAndVisible(); under.call("presentViewController:animated:completion:", alert, true, null);
}

// ---------------- the keyboard ----------------
// Under the space bar, between the globe and the microphone, there is nothing: the left half of that and the right half open
// something each. Elsewhere the keyboard keeps all its own gestures, unless a swipe anywhere is chosen.
const WAYS = { "Tap or swipe under the space bar": "tap swipe", "Tap under the space bar": "tap", "Swipe up under the space bar": "swipe", "Swipe up anywhere on the keyboard": "up", "Swipe down anywhere on the keyboard": "down", "Only with Boutons": "" }, NORMAL = Object.keys(WAYS)[0], LOW = 68;
const way = () => WAYS[pref("way") || NORMAL] || "", OPENS = { "Stickers": show, "PC clipboard (DittoLink)": () => post("com.ngd.dittolink.history"), "Nothing": null }; let touches = null, begun = null;      // one recognizer for each direction: the window of the system gestures does not turn with the interface
function zone([x, y]) {                        // (the phone upright: lying down there is no such room)
  const [w, h] = cls("UIScreen").mainScreen().bounds().slice(2).map(Number); if (turned() !== 1 || y < h - LOW || x < w * 0.2 || x > w * 0.8) return null; return OPENS[x < w / 2 ? pref("left") || "Stickers" : pref("right") || "PC clipboard (DittoLink)"] || null;
}
function fromKeyboard(g) {
  const how = way(); if (!on || !how || ui && ui.open) return false; const tap = String(g.name()) === "tap", low = /tap|swipe/.test(how); if (tap ? !how.includes("tap") : how === "tap") return false;
  if (!tap) { const up = [0, 0, 1, 3, 2][turned()], side = { 4: 0, 8: 1, 2: 2, 1: 3 }[Number(g.direction())]; if (side !== (how === "down" ? up ^ 1 : up)) return false; }
  const screen = cls("UIScreen").mainScreen(), v = g.view(), p = v.call("convertPoint:toCoordinateSpace:", g.locationInView_(v), screen.fixedCoordinateSpace()).map(Number), opens = low ? zone(p) : show; if (!opens || locked()) return false;
  const keyboard = ask(ask(cls("UIApplication").sharedApplication(), "systemUIScenesCoordinator"), "inputUISceneController"); if (!has(keyboard, "pointInScreenFixedCoordinateSpace:isInsideKeyboardContentOnDisplay:")) { once("the keyboard cannot be found on this iOS: use the action Stickers of Boutons"); return false; }
  if (!keyboard.call("pointInScreenFixedCoordinateSpace:isInsideKeyboardContentOnDisplay:", p, screen.displayIdentity())) return false; begun = opens; return true;
}
function watchKeyboard() {
  const how = on ? way() : ""; if (!touches && !how) return;
  if (!touches) {
    makeHand(); const manager = cls("_UISystemGestureManager").sharedInstance(), display = cls("UIScreen").mainScreen().displayIdentity();
    touches = [4, 8, 2, 1, 0].map(direction => { const g = cls(direction ? "UISwipeGestureRecognizer" : "UITapGestureRecognizer").alloc().call("initWithTarget:action:", hand, "touched:"); g.setName_(direction ? "swipe" : "tap"); g.setDelegate_(hand); g.setDelaysTouchesEnded_(false);
      if (direction) { g.setDirection_(direction); safely("a long swipe", () => { g.call("setValue:forKey:", 110, "minimumPrimaryMovement"); g.call("setValue:forKey:", 90, "maximumSecondaryMovement"); g.call("setValue:forKey:", 0.8, "maximumDuration"); }); } manager.call("addGestureRecognizer:toDisplayWithIdentity:", g, display); return g; }); log("the keyboard opens the stickers:", pref("way") || NORMAL);
  }
  touches.forEach((g, i) => g.setEnabled_(i === 4 ? how.includes("tap") : !!how && how !== "tap"));
}

// ---------------- start ----------------
log("Stickers", VERSION, "is here");
function probe() {                             // may SpringBoard write there? Nothing else of the phone is touched
  if (!locate()) return; const at = home.base + "/.gd-test", wrote = !!fm().call("createFileAtPath:contents:attributes:", at, cls("NSMutableData").data(), null); if (wrote) remove(at); reload("");
  log("RESULT folder: found,", packs.filter(p => !p.trash).length, "folders,", packs.reduce((n, p) => n + (p.trash ? 0 : p.files.length), 0), "stickers, writing:", wrote ? "YES" : "NO", ", Files folder:", home.files && exists(home.files) ? "YES" : "NO");
}
if (typeof newClass !== "function" || typeof onPost !== "function") log("not possible here: script tweaks have to stay without jinsb (on by default in jinsb 2.6, see the gear on its Log tab)");
else { onPost(TOGGLE, () => safely("the panel", show)); after(2, () => { safely("the folder", probe); safely("the keyboard", watchKeyboard); }); }
onPrefs(() => { safely("the keyboard", watchKeyboard); if (ui && ui.open) close(); });
onSwitch(v => { on = v; if (!v) { close(); endDrawer(drawerOf); } safely("the keyboard", watchKeyboard); });
