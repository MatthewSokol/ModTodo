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
    h.list[3].scripts.OnClick(); h.list[3].scripts.OnClick()
    NS.ShowFeatures("manual", "totals"); h.totals[8].scripts.OnClick()`);
  assert.strictEqual(g.lua(`return NS.FeaturesSorting()`), "name down, level up / total down, last down");
  assert.strictEqual(g.lua(`local mods = NS.FeatureTotals(); NS.SortRows(mods, "total", true); return mods[1].addon`), "A");
});

test("in development is a stage of the list; the backlog has its own tab, waited longest first; Totals counts both", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, features = {
    { addon = "A", mod = "Mod A", name = "Building", status = "indev", at = 400 },
    { addon = "A", mod = "Mod A", name = "Merged", status = "dev", at = 300 },
  }, backlog = {
    { addon = "A", mod = "Mod A", name = "Idea", ver = "Later", status = "backlog", at = 50 },
    { addon = "E", mod = "Mod E", name = "Older idea", ver = "Next", status = "backlog", at = 20 },
  }, tasks = {} }` });
  g.lua(`function names(rows) local t = {} for _, f in ipairs(rows) do t[#t+1] = f.name end return table.concat(t, ",") end`);
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(false, "status"))`), "Building,Merged", "in development comes before not released");
  assert.strictEqual(g.lua(`return names(NS.BacklogRows())`), "Older idea,Idea");
  assert.strictEqual(g.lua(`local mods, all = NS.FeatureTotals()
    local t = {} for _, m in ipairs(mods) do t[#t+1] = m.addon .. ":" .. m.backlog .. "/" .. m.indev .. "/" .. m.dev .. "/" .. m.total end
    return table.concat(t, " ") .. " | " .. all.backlog .. "/" .. all.indev .. "/" .. all.total .. " " .. all.oldest .. "," .. all.newest`),
  "E:1/0/0/0 A:1/1/1/2 | 2/1/2 400,400", "a mod with only backlog has no last change and stays out of newest/median/oldest");
  assert.strictEqual(g.lua(`return tostring(NS.StaleDays("A") ~= nil) .. " " .. tostring(NS.StaleDays("E"))`), "true nil",
    "only built, unreleased features count toward staleness");
  // the tabs along the bottom; clicking Backlog switches to it
  g.lua(`NS.ShowFeatures("manual", "list"); local tabs = NS.FeaturesTabs(); tabs[3].scripts.OnClick()`);
  assert.strictEqual(g.lua(`local t = NS.FeaturesTabs(); local n = {} for i, x in ipairs(t) do n[i] = x.which end return table.concat(n, ",")`), "priority,tests,backlog,list,totals");
  assert.strictEqual(g.lua(`return tostring(_G.ModTodoFeaturesBacklog.shown)`), "true");
  assert.strictEqual(g.lua(`return tostring(_G.ModTodoFeaturesList.shown)`), "false");
});

test("priority levels: the lists sort by level first (untagged P3); a level you pick wins, a backlog item's until BACKLOG.md says the same", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, features = {
    { addon = "A", mod = "Mod A", name = "Old", status = "dev", at = 100 },
    { addon = "A", mod = "Mod A", name = "Urgent", status = "dev", at = 300, prio = 1 },
    { addon = "A", mod = "Mod A", name = "Someday", status = "dev", at = 50, prio = 5 },
  }, backlog = { { addon = "A", mod = "Mod A", name = "Idea", ver = "Later", status = "backlog", at = 50 } }, tasks = {} }` });
  g.lua(`function names(rows) local t = {} for _, f in ipairs(rows) do t[#t+1] = f.name end return table.concat(t, ",") end`);
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(false))`), "Urgent,Old,Someday");
  g.lua(`NS.SetLevel(ModTodoTasks.features[1], "feature", 0)`);
  assert.strictEqual(g.lua(`return names(NS.FeatureRows(false))`), "Old,Urgent,Someday");
  assert.match(g.lua(`local k, o = next(ModTodoDB.levels); return k .. " P" .. o.p .. " was " .. o.was`), /^feature:A\|Old P0 was 3$/);
  // a feature's level comes from its stage, so yours stays even when the stage says the same
  g.lua(`ModTodoTasks.features[1].prio = 0`);
  assert.strictEqual(g.lua(`return NS.Level(ModTodoTasks.features[1], "feature") .. " " .. tostring(next(ModTodoDB.levels))`), "0 feature:A|Old");
  g.lua(`ModTodoDB.levels = nil`);
  // the dropdown lists P0 to P5+, the current one ticked
  g.lua(`NS.ShowFeatures("manual", "backlog"); NS.LevelMenu(UIParent, ModTodoTasks.backlog[1], "backlog")`);
  assert.strictEqual(g.lua(`local t = {} for _, i in ipairs(wow.menu) do t[#t+1] = (i.checked and "*" or "") .. i.text:match("P%d%+?") end return table.concat(t, " ")`), "P0 P1 P2 *P3 P4 P5+");
  g.lua(`wow.menu[3].func()`);
  assert.strictEqual(g.lua(`return NS.Level(ModTodoTasks.backlog[1], "backlog")`), "2");
  // the session wrote it into BACKLOG.md: the next Tasks.lua says P2, and the override goes
  g.lua(`ModTodoTasks.backlog[1].prio = 2`);
  assert.strictEqual(g.lua(`return NS.Level(ModTodoTasks.backlog[1], "backlog") .. " " .. tostring(next(ModTodoDB.levels))`), "2 nil");
});

test("sorting like most sites: click Mod, Since twice, then P gives P0 first, then oldest, then Mod A to Z; kept, and Default resets", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, features = {
    { addon = "B", mod = "Mod B", name = "b-new-p2", status = "beta", at = 300, prio = 2 },
    { addon = "A", mod = "Mod A", name = "a-old-p2", status = "beta", at = 100, prio = 2 },
    { addon = "B", mod = "Mod B", name = "b-old-p2", status = "beta", at = 100, prio = 2 },
    { addon = "C", mod = "Mod C", name = "c-new-p1", status = "dev", at = 400, prio = 1 },
    { addon = "A", mod = "Mod A", name = "a-mid-p1", status = "dev", at = 200, prio = 1 },
  } }` });
  g.lua(`function names(rows) local t = {} for _, f in ipairs(rows) do t[#t+1] = f.name end return table.concat(t, ",") end
    NS.ShowFeatures("manual", "list")`);
  const rows = () => g.lua(`return names(NS.FeatureRows(false, ModTodoDB.sorts and ModTodoDB.sorts.list))`);
  assert.strictEqual(rows(), "a-mid-p1,c-new-p1,a-old-p2,b-old-p2,b-new-p2", "default: P0 first, then oldest");
  assert.strictEqual(g.lua(`return tostring(NS.FeaturesDefault():IsShown())`), "false");
  const click = (i) => g.lua(`NS.FeaturesHeads().list[${i}].scripts.OnClick()`);
  click(2); // Mod: A to Z
  assert.strictEqual(g.lua(`return NS.FeaturesSorting("list")`), "mod up, level up");
  click(5); // Since: newest first
  assert.strictEqual(g.lua(`return NS.FeaturesSorting("list")`), "at up, mod up, level up");
  assert.strictEqual(rows(), "c-new-p1,b-new-p2,a-mid-p1,a-old-p2,b-old-p2");
  click(5); // again: oldest first
  click(1); // P: P0 first
  assert.strictEqual(g.lua(`return NS.FeaturesSorting("list")`), "level up, at down, mod up");
  assert.strictEqual(rows(), "a-mid-p1,c-new-p1,a-old-p2,b-old-p2,b-new-p2");
  assert.match(g.lua(`return NS.FeaturesHeads().list[1].label:GetText()`), /^P .*ScrollUp/);
  assert.strictEqual(g.lua(`return NS.FeaturesHeads().list[5].label:GetText()`), "Since", "only the first column gets an arrow");
  assert.strictEqual(g.lua(`return tostring(NS.FeaturesDefault():IsShown())`), "true");
  // kept for the next session; the Backlog tab keeps its own
  assert.strictEqual(g.lua(`return #ModTodoDB.sorts.list .. " " .. tostring(ModTodoDB.sorts.backlog)`), "3 nil");
  g.lua(`NS.FeaturesDefault().scripts.OnClick()`);
  assert.strictEqual(g.lua(`return NS.FeaturesSorting("list") .. " " .. tostring(ModTodoDB.sorts.list)`), "level up nil");
});
