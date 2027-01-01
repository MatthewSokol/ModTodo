// The tests window (/mtd tasks): every open test with its level, tier and fit; sorts like the Features
// tab (level, then fit by default); a row click offers that test now; DEMO rows offer nothing.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `ModTodoTasks = { generated = 1, tasks = {
  { id = "A/1", addon = "A", step = "1", rev = "r", added = 100, text = "Backlog fits", prio = 3 },
  { id = "A/2", addon = "A", step = "2", rev = "r", added = 200, text = "Blocks a release, needs the mailbox", tier = "release", needs = { frame = "mail" } },
  { id = "B/1.retest", addon = "B", step = "1.retest", rev = "r", added = 300, text = "Re-test the fix" },
  { id = "B/2", addon = "B", step = "2", rev = "r", added = 50, text = "Answered already" },
} }`;

function game() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.A = true; wow.loaded.B = true; wow.now = 5000
    NS.State({ id = "B/2", rev = "r" }).status = "done"
    function ids(rows) local t = {} for _, r in ipairs(rows) do t[#t+1] = r.task.id end return table.concat(t, ",") end`);
  return g;
}

test("default order: level, then fit; answered ones only when asked", () => {
  const g = game();
  assert.strictEqual(g.lua(`return ids(NS.TestRows())`), "B/1.retest,A/2,A/1");
  assert.strictEqual(g.lua(`return ids(NS.TestRows(true))`), "B/1.retest,A/2,A/1,B/2");
  assert.strictEqual(g.lua(`local r = NS.TestRows(); return r[1].tierText .. "|" .. r[2].tierText .. "|" .. r[2].fitText .. "|" .. r[3].tierText`),
    "Bug re-test|Blocks release|needs frame|Backlog");
});

test("headers sort like the Features tab, kept in ModTodoDB.sorts.tests; Default order resets", () => {
  const g = game();
  g.lua(`NS.commands.tasks.fn("")`);
  const click = (i) => g.lua(`NS.TestsWindow().heads[${i}].scripts.OnClick()`);
  click(6); // Queued: newest first
  assert.strictEqual(g.lua(`return ids(NS.TestRows())`), "B/1.retest,A/2,A/1");
  click(6); // oldest first
  assert.strictEqual(g.lua(`return ids(NS.TestRows())`), "A/1,A/2,B/1.retest");
  click(2); // Mod A to Z, then oldest
  assert.strictEqual(g.lua(`return NS.FeaturesSorting("tests")`), "mod up, added down, level up, fit up");
  assert.strictEqual(g.lua(`return ids(NS.TestRows())`), "A/1,A/2,B/1.retest");
  assert.strictEqual(g.lua(`return tostring(NS.TestsWindow().default:IsShown())`), "true");
  g.lua(`NS.TestsWindow().default.scripts.OnClick()`);
  assert.strictEqual(g.lua(`return NS.FeaturesSorting("tests") .. " " .. ids(NS.TestRows())`), "level up, fit up B/1.retest,A/2,A/1");
});

test("clicking a row offers that test now, even one waiting for a window; popups keep their own order", () => {
  const g = game();
  g.lua(`NS.commands.tasks.fn("")`);
  g.lua(`NS.TestsWindow().rows[2].scripts.OnClick(NS.TestsWindow().rows[2])`);
  assert.strictEqual(g.lua(`return NS.popup.tasks[1].id .. " " .. NS.popup.trigger .. " " .. #NS.popup.tasks`), "A/2 pick 1");
  assert.strictEqual(g.lua(`return NS.State({ id = "A/2", rev = "r" }).shown`), "1");
});

test("the demo shows made-up rows, marked DEMO, and offers nothing", () => {
  const g = game();
  g.lua(`NS.ShowTests({ { task = { id = "Demo/1" }, level = 1, mod = "Demo Mod", name = "Made up", tierText = "Blocks Beta", fitText = "fits now", added = 0, shown = 2 } })`);
  assert.strictEqual(g.lua(`return NS.TestsWindow().rows[1].cells[3]:GetText() .. " " .. tostring(NS.TestsWindow().demoMark:IsShown())`), "Made up true");
  g.lua(`NS.TestsWindow().rows[1].scripts.OnClick(NS.TestsWindow().rows[1])`);
  assert.strictEqual(g.lua(`return tostring(NS.popup)`), "nil");
});

test("the columns fit inside the list, the logo is in the corner, and mods show their titles at once", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = { { addon = "SampleBags", title = "Sample Bags" } },
    tasks = { { id = "S/1", addon = "SampleBags", step = "1", rev = "r", added = 1, text = "x" } } }` });
  g.lua(`wow.loaded.SampleBags = true; NS.ShowTests()`);
  assert.strictEqual(g.lua(`local w = 6 for _, c in ipairs(NS.TestsColumns()) do w = w + c[2] end return tostring(w <= NS.TestsWindow().content:GetWidth())`), "true");
  assert.strictEqual(g.lua(`return NS.TestRows(false)[1].mod`), "Sample Bags");
  assert.strictEqual(g.lua(`return type(NS.TestsWindow().logo)`), "table");
});
