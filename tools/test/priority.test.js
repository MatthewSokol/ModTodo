// Once a day (from noon) you order your mods; the top ones' tests come first, and one can be Urgent.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `ModTodoTasks = { generated = 1, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1, text = "a" },
  { id = "B/1", addon = "AddonB", step = "1", rev = "r1", added = 2, text = "b" },
  { id = "C/1", addon = "AddonC", step = "1", rev = "r1", added = 3, text = "c" },
  { id = "C/2", addon = "AddonC", step = "2", rev = "r1", added = 4, text = "c mail", needs = { frame = "mail" } },
} }`;

function game(hour = 13) {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.loaded.AddonB = true; wow.loaded.AddonC = true
    local realDate = date
    date = function(fmt, t) if fmt == "%H" then return string.format("%02d", ${hour}) end return realDate(fmt, t) end
    function order() return table.concat(NS.PrioAddons(), ",") end
    function first() local c = NS.Candidates(NS.Snapshot("x")); return c[1].task.id end`);
  return g;
}

test("arrows reorder the mods, and the top mod's tests come first", () => {
  const g = game();
  assert.strictEqual(g.lua(`return order()`), "AddonA,AddonB,AddonC");
  assert.strictEqual(g.lua(`return first()`), "A/1", "unordered: oldest first");
  g.lua(`NS.ShowPriority("manual"); NS.MoveAddon("AddonC", -1); NS.MoveAddon("AddonC", -1)`);
  assert.strictEqual(g.lua(`return order()`), "AddonC,AddonA,AddonB");
  assert.strictEqual(g.lua(`return tostring(NS.MoveAddon("AddonC", -1))`), "false", "already on top");
  assert.strictEqual(g.lua(`return first()`), "C/1");
});

test("only one mod is urgent, and urgent beats an open window for another mod", () => {
  const g = game();
  g.lua(`NS.ShowPriority("manual"); NS.SetUrgent("AddonA"); NS.SetUrgent("AddonB")`);
  assert.strictEqual(g.lua(`return ModTodoDB.prio.urgent`), "AddonB");
  g.lua(`fire("MAIL_SHOW")`);
  assert.strictEqual(g.lua(`return first()`), "B/1");
  g.lua(`NS.SetUrgent("AddonB")`);
  assert.strictEqual(g.lua(`return tostring(ModTodoDB.prio.urgent)`), "nil", "clicking it again clears it");
});

test("asked once a day, not before noon", () => {
  const morning = game(10);
  assert.strictEqual(morning.lua(`return tostring(NS.PrioDue())`), "false");
  const g = game(12);
  assert.strictEqual(g.lua(`return tostring(NS.PrioDue())`), "true");
  g.lua(`ModTodoDB.dueAt = time() + 600; wow.now = wow.now + 10; wow.ticker.fn()`);
  assert.strictEqual(g.lua(`return tostring(NS.PriorityShown())`), "true", "the tick asks");
  assert.strictEqual(g.lua(`return tostring(NS.PrioDue())`), "false", "once today");
});

test("only this client's mods are listed, and their tasks too", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = {
    { addon = "Both", title = "Both", iface = { 16001, 11509 } }, { addon = "Fv", title = "Forever", iface = { 16002 } },
    { addon = "Cl", title = "Classic", iface = { 11508 } }, { addon = "Old", title = "No interface" } },
    tasks = { { id = "Cl/1", addon = "Cl", step = "1", rev = "r", added = 1, text = "c" } } }` });
  assert.strictEqual(g.lua(`return table.concat(NS.PrioAddons(), ",")`), "Both,Fv,Old");
  g.lua(`wow.iface = 11509`);
  assert.strictEqual(g.lua(`return table.concat(NS.PrioAddons(), ",")`), "Both,Cl,Old");
});

test("every mod you ordered lifts its tests: below the top three your order still breaks ties", () => {
  const mods = ["M1", "M2", "M3", "M4", "M5", "M6"];
  const tasks = mods.map((m, i) => `{ id = "${m}/v", addon = "${m}", step = "v", rev = "r", added = ${10 - i}, text = "v", needs = { frame = "merchant" } },`
    + `{ id = "${m}/a", addon = "${m}", step = "a", rev = "r", added = ${10 - i}, text = "a" },`).join("\n");
  const g = load({ tasks: `ModTodoTasks = { generated = 1, tasks = { ${tasks} } }` });
  g.lua(`for _, m in ipairs({ "M1", "M2", "M3", "M4", "M5", "M6" }) do wow.loaded[m] = true end
    ModTodoDB.prio = { order = { "M1", "M2", "M3", "M4", "M5", "M6" }, at = 1 }
    function ids() local t = {} for _, c in ipairs(NS.Candidates(NS.Snapshot("x"))) do t[#t + 1] = c.task.id end return table.concat(t, ",") end`);
  // no window open: your order, top to bottom (M6 was queued first, so ties by age would put it first)
  assert.strictEqual(g.lua(`return ids()`), "M1/a,M2/a,M3/a,M4/a,M5/a,M6/a");
  g.lua(`fire("MERCHANT_SHOW")`);
  assert.match(g.lua(`return ids()`), /^M1\/v,M2\/v,M3\/v,M4\/v,M5\/v,M6\/v,/, "the vendor's tests first, in your order");
  // urgent beats even the top mod's vendor test, and the next mod takes the first slot's lift
  g.lua(`NS.SetUrgent("M5")`);
  assert.match(g.lua(`return ids()`), /^M5\/v,M5\/a,M1\/v,M2\/v,M3\/v,M4\/v,M6\/v/);
  g.lua(`wipe(NS.frameUsed)`); // (every mod here has a vendor test, so the open vendor lifted them all)
  assert.strictEqual(g.lua(`return NS.AddonWeight("M1") .. " " .. NS.AddonWeight("M2") .. " " .. (NS.AddonWeight("M4") < 1 and "small" or "big")`), "4 3 small");
});

test("each day starts from the predicted order; an order set today stays; sorting a column changes only the view", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = {
    { addon = "AddonA", title = "A", score = 5, downloads = 900, touched = "2026-12-01" },
    { addon = "AddonB", title = "B", score = 40, downloads = 10, touched = "2026-12-13" },
    { addon = "AddonC", title = "C", score = 12 },
    { addon = "AddonD", title = "D" },
  }, tasks = {} }` });
  g.lua(`function order() return table.concat(NS.PrioAddons(), ",") end
    function shown() return table.concat(NS.PrioView(), ",") end
    ModTodoDB.prio = { order = { "AddonD", "AddonA", "AddonC", "AddonB" }, at = 1, day = "2000-01-01" }`);
  g.lua(`NS.ShowPriority("daily")`);
  assert.strictEqual(g.lua(`return order()`), "AddonB,AddonC,AddonA,AddonD", "highest score first; no score after");
  assert.strictEqual(g.lua(`return NS.PrioViewKey()`), "score desc");
  assert.strictEqual(g.lua(`return tostring(NS.PrioApply():IsShown())`), "false", "the view matches your order");
  // you move A to the top; opening again today keeps your order
  g.lua(`NS.MoveAddon("AddonA", -1); NS.MoveAddon("AddonA", -1); NS.ShowPriority("manual")`);
  assert.strictEqual(g.lua(`return order()`), "AddonA,AddonB,AddonC,AddonD");
  assert.strictEqual(g.lua(`return shown()`), "AddonB,AddonC,AddonA,AddonD", "the view is still sorted by score");
  assert.strictEqual(g.lua(`return tostring(NS.PrioApply():IsShown())`), "true", "and offers to use it");
  // a column header sorts the view only: downloads, most first
  g.lua(`NS.PrioHeads()[4].scripts.OnClick()`);
  assert.strictEqual(g.lua(`return shown() .. " | " .. order()`), "AddonA,AddonB,AddonC,AddonD | AddonA,AddonB,AddonC,AddonD");
  g.lua(`NS.PrioHeads()[5].scripts.OnClick()`); // last touched, newest first; none at the end
  assert.strictEqual(g.lua(`return shown()`), "AddonB,AddonA,AddonC,AddonD");
  g.lua(`NS.PrioApply().scripts.OnClick()`);
  assert.strictEqual(g.lua(`return order() .. " " .. NS.PrioViewKey()`), "AddonB,AddonA,AddonC,AddonD order asc", "Use this order copies it");
});

test("without predictions the day keeps your last order", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = { { addon = "AddonA", title = "A" }, { addon = "AddonB", title = "B" } }, tasks = {} }` });
  g.lua(`ModTodoDB.prio = { order = { "AddonB", "AddonA" }, at = 1, day = "2000-01-01" }; NS.ShowPriority("daily")`);
  assert.strictEqual(g.lua(`return table.concat(NS.PrioAddons(), ",")`), "AddonB,AddonA");
});
