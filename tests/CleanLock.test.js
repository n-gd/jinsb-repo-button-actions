// node tests/CleanLock.test.js: iOS is told to hide the buttons, and asked to look again each time that changes.
const assert = require("assert"), { obj, view, load } = require("./fake");
let w, hidden = null, count = 0;
const v = view("CSQuickActionsView", { refreshSupportedButtons: () => { count++; const [value, on] = w.fixed._hidesButtonsForWidgetControls; hidden = !!(on && value); } });
w = load("com.johndie.cleanlock", { views: { CSQuickActionsView: [v] } });
w.run(); assert.equal(hidden, true);
w.turn(false); assert.equal(hidden, false);
w.turn(true); assert.equal(hidden, true);
const appear = w.hooks["CSQuickActionsViewController viewWillAppear:"]; let orig = 0; count = 0;
appear(obj("controller", { quickActionsViewIfLoaded: () => v }), () => orig++, true); assert.deepEqual([orig, count], [1, 1]);
appear(obj("controller", { quickActionsViewIfLoaded: () => null }), () => orig++, true); assert.deepEqual([orig, count], [2, 1]);
console.log("CleanLock passed");
