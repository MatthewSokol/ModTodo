// The feature list in game: at every character login (not /reload), oldest status first, released hidden
// unless asked, a Totals tab, never in combat, and the login tests still come once it closes.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `ModTodoTasks = { generated = 1, features = {
  { addon = "A", mod = "Mod A", name = "New", status = "dev", at = 300 },
  { addon = "A", mod = "Mod A", name = "Old", status = "released", at = 100 },
  { addon = "B", mod = "Mod B", name = "Trying", status = "beta", at = 200 },
  { addon = "C", mod = "Mod C", name = "Done", status = "released", at = 50 },
}, tasks = {
  { id = "A/1", addon = "A", step = "1", rev = "r1", added = 1, text = "quick", quick = true },
} }`;

function game() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.A = true; wow.now = 5000; ModTodoDB.dueAt = time() + 600
    function advance(s) wow.now = wow.now + s; for _, t in ipairs(wow.timers) do if not t.done and t.at <= wow.now then t.done = true; t.fn() end end end
    function tick() advance(10); wow.ticker.fn() end
    function names(rows) local t = {} for _, f in ipairs(rows) do t[#t+1] = f.name end return table.concat(t, ",") end`);
  return g;
}

test("oldest status first; released only when asked", () => {
  const g = game();
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(false))`), "Trying,New");
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(true))`), "Done,Old,Trying,New");
});

test("totals per mod, least recently changed first, and overall with oldest, median and newest", () => {
  const g = game();
  assert.strictEqual(g.lua(`local mods, all = NS.FeatureTotals()
    local t = {} for _, m in ipairs(mods) do t[#t+1] = m.addon .. ":" .. m.total .. "/" .. m.dev .. "/" .. m.beta .. "/" .. m.released .. "@" .. m.last end
    return table.concat(t, " ") .. " | " .. all.total .. "/" .. all.dev .. "/" .. all.beta .. "/" .. all.released .. " " .. all.oldest .. "," .. all.median .. "," .. all.newest`),
  "C:1/0/0/1@50 B:1/0/1/0@200 A:2/1/0/1@300 | 4/1/1/2 50,200,300");
});

test("every login shows it once settled; the login tests come after it closes; a /reload shows nothing", () => {
  const g = game();
  g.lua(`fire("PLAYER_ENTERING_WORLD", true, false); tick()`);
  assert.strictEqual(g.lua(`return tostring(NS.FeaturesShown())`), "false", "waits to settle");
  g.lua(`advance(10); tick()`);
  assert.strictEqual(g.lua(`return tostring(NS.FeaturesShown())`), "true");
  g.lua(`advance(30); tick()`);
  assert.strictEqual(g.lua(`return tostring(NS.popup ~= nil)`), "false", "one window at a time");
  g.lua(`_G.ModTodoFeatures:Hide(); _G.ModTodoFeatures.scripts.OnHide(); advance(10); tick()`);
  assert.strictEqual(g.lua(`return NS.popup and NS.popup.trigger or "none"`), "login");

  const r = game();
  r.lua(`fire("PLAYER_ENTERING_WORLD", false, true); advance(60); tick()`);
  assert.strictEqual(r.lua(`return tostring(NS.FeaturesShown())`), "false");
});

test("combat hides it, and it waits for a quiet moment", () => {
  const g = game();
  g.lua(`wow.combat = true; fire("PLAYER_REGEN_DISABLED"); fire("PLAYER_ENTERING_WORLD", true, false); advance(30); tick()`);
  assert.strictEqual(g.lua(`return tostring(NS.FeaturesShown())`), "false", "not in combat");
  g.lua(`NS.ShowFeatures("manual"); fire("PLAYER_REGEN_DISABLED")`);
  assert.strictEqual(g.lua(`return tostring(NS.FeaturesShown())`), "false", "combat closes it");
});
