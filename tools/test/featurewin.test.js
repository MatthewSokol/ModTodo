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
  { addon = "D", mod = "Mod D", name = "Early", status = "alpha", at = 250 },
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
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(false))`), "Trying,Early,New");
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(true))`), "Done,Old,Trying,Early,New");
});

test("totals per mod, least recently changed first, and overall with oldest, median and newest", () => {
  const g = game();
  assert.strictEqual(g.lua(`local mods, all = NS.FeatureTotals()
    local t = {} for _, m in ipairs(mods) do t[#t+1] = m.addon .. ":" .. m.total .. "/" .. m.dev .. "/" .. m.alpha .. "/" .. m.beta .. "/" .. m.released .. "@" .. m.last end
    return table.concat(t, " ") .. " | " .. all.total .. "/" .. all.dev .. "/" .. all.alpha .. "/" .. all.beta .. "/" .. all.released .. " " .. all.oldest .. "," .. all.median .. "," .. all.newest`),
  "C:1/0/0/0/1@50 B:1/0/0/1/0@200 D:1/0/1/0/0@250 A:2/1/0/0/1@300 | 5/1/1/1/2 50,225,300");
});

test("both tabs draw", () => {
  const g = game();
  g.lua(`NS.ShowFeatures("manual", "totals"); NS.ShowFeatures("manual", "list")`);
  assert.strictEqual(g.lua(`return tostring(NS.FeaturesShown())`), "true");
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

test("any column sorts both ways; Since (oldest first) is the default", () => {
  const g = game();
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(true))`), "Done,Old,Trying,Early,New", "Since, oldest first");
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(true, "at", true))`), "New,Early,Trying,Old,Done");
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(true, "name"))`), "Done,Early,New,Old,Trying");
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(true, "status"))`), "New,Early,Trying,Done,Old", "by how far along, then date");
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(true, "mod", true))`), "Early,Done,Trying,Old,New", "Mod D..A, a mod's rows oldest first");
  // clicking headers: Feature, then Feature again (reversed); the Totals tab keeps its own order
  g.lua(`NS.ShowFeatures("manual", "list"); local h = NS.FeaturesHeads()
    h.list[2].scripts.OnClick(); h.list[2].scripts.OnClick()
    NS.ShowFeatures("manual", "totals"); h.totals[2].scripts.OnClick()`);
  assert.strictEqual(g.lua(`return NS.FeaturesSorting()`), "name desc / total asc");
  assert.strictEqual(g.lua(`local mods = NS.FeatureTotals(); NS.SortRows(mods, "total", true); return mods[1].addon`), "A");
});
