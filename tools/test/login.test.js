// Logging on to a character: one or two quick tests once things settle, then about an hour between popups.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `SideQuestTasks = { generated = 1764000000, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1764000000, text = "slow one" },
  { id = "A/2", addon = "AddonA", step = "2", rev = "r1", added = 1764000001, text = "slow two" },
  { id = "A/3", addon = "AddonA", step = "3", rev = "r1", added = 1764000002, text = "quick", quick = true },
  { id = "A/4", addon = "AddonA", step = "4", rev = "r1", added = 1764000003, text = "mage", needs = { class = "MAGE" } },
} }`;

function game() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.now = 5000; SideQuestDB.dueAt = time() + 600
    function advance(s) wow.now = wow.now + s; for _, t in ipairs(wow.timers) do if not t.done and t.at <= wow.now then t.done = true; t.fn() end end end
    function tick() advance(10); wow.ticker.fn() end
    function popupIds() if not NS.popup then return "" end local t = {} for _, x in ipairs(NS.popup.tasks) do t[#t+1] = x.id end return table.concat(t, ",") end`);
  return g;
}

test("a real login offers up to two tests, quick ones first, after settling", () => {
  const g = game();
  g.lua(`fire("PLAYER_ENTERING_WORLD", true, false); tick()`);
  assert.strictEqual(g.lua(`return popupIds()`), "", "waits to settle");
  g.lua(`advance(20); tick()`);
  assert.strictEqual(g.lua(`return popupIds() .. " " .. NS.popup.trigger`), "A/3,A/4 login");
  assert.strictEqual(g.lua(`return NS.PanelTitle("login", 2)`), "Welcome back: 2 quick tests");
  // the next timed popup is about an hour away (the stub's random picks the minimum, 50 min)
  assert.strictEqual(g.lua(`return tostring(SideQuestDB.dueAt - time())`), "3000");
});

test("a /reload offers nothing at login", () => {
  const g = game();
  g.lua(`fire("PLAYER_ENTERING_WORLD", false, true); advance(40); tick()`);
  assert.strictEqual(g.lua(`return popupIds()`), "");
});

test("the login popup waits for a quiet moment, and gives up after 10 minutes", () => {
  const g = game();
  g.lua(`fire("PLAYER_ENTERING_WORLD", true, false); fire("PLAYER_REGEN_DISABLED"); wow.combat = true; advance(40); tick()`);
  assert.strictEqual(g.lua(`return popupIds()`), "");
  g.lua(`wow.combat = false; fire("PLAYER_REGEN_ENABLED"); advance(30); tick()`);
  assert.strictEqual(g.lua(`return NS.popup and NS.popup.trigger or ""`), "login");
  const late = game();
  late.lua(`fire("PLAYER_ENTERING_WORLD", true, false); wow.dead = true; advance(700); tick(); wow.dead = false; tick()`);
  assert.notStrictEqual(late.lua(`return NS.popup and NS.popup.trigger or ""`), "login");
});

test("turning login tests off skips them", () => {
  const g = game();
  g.lua(`SideQuestDB.opts.loginTests = false; fire("PLAYER_ENTERING_WORLD", true, false); advance(40); tick()`);
  assert.strictEqual(g.lua(`return popupIds()`), "");
});
