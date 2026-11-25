// A test that asks for a /reload must still be answerable after it: the open popup comes back.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `SideQuestTasks = { generated = 1764000000, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1764000000, text = "reload me", needs = { reload = true } },
  { id = "A/2", addon = "AddonA", step = "2", rev = "r1", added = 1764000001, text = "answered before" },
  { id = "A/3", addon = "AddonA", step = "3", rev = "r1", added = 1764000002, text = "not in that popup" },
} }`;

const HELPERS = `wow.loaded.AddonA = true; wow.now = 5000; wow.resting = true
  function advance(s) wow.now = wow.now + s; for _, t in ipairs(wow.timers) do if not t.done and t.at <= wow.now then t.done = true; t.fn() end end end
  function tick() advance(10); wow.ticker.fn() end
  function popupIds() if not NS.popup then return "" end local t = {} for _, x in ipairs(NS.popup.tasks) do t[#t+1] = x.id end return table.concat(t, ",") end`;

// What the game saved at the /reload: a popup with A/1 and A/2 open, A/2 already answered.
function reloaded(at) { // at: seconds relative to now
  const g = load({ tasks: "wow.now = 5000 " + TASKS + `
    SideQuestDB = { openPopup = { ids = { "A/1", "A/2" }, at = time() + (${at}) },
      state = { ["A/2"] = { rev = "r1", shown = 1, status = "done" } } }` });
  g.lua(HELPERS);
  return g;
}

test("a popup open at the reload comes back, without what's answered", () => {
  const g = reloaded(-10);
  g.lua(`fire("PLAYER_ENTERING_WORLD", false, true); tick()`);
  assert.strictEqual(g.lua(`return popupIds() .. " " .. NS.popup.trigger`), "A/1 reload");
  assert.strictEqual(g.lua(`return NS.PanelTitle("reload", 1)`), "Picking up where you left off: 1 test");
});

test("a stale popup (over 30 minutes old) stays gone", () => {
  const g = reloaded(-31 * 60);
  g.lua(`fire("PLAYER_ENTERING_WORLD", false, true); tick()`);
  assert.strictEqual(g.lua(`return popupIds()`), "");
});

test("the open popup is saved, and forgotten once it closes", () => {
  const g = load({ tasks: TASKS });
  g.lua(HELPERS);
  g.lua(`NS.Pop("manual")`);
  assert.match(g.lua(`return table.concat(SideQuestDB.openPopup.ids, ",")`), /A\/1/);
  g.lua(`NS.PopupDone()`);
  assert.strictEqual(g.lua(`return tostring(SideQuestDB.openPopup)`), "nil");
});
