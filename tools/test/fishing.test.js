// Fishing without a lure is downtime (a single quick test may pop up); with a lure, or any other cast or
// channel, nothing pops up until it ends.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `ModTodoTasks = { generated = 1764000000, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1764000000, text = "slow" },
  { id = "A/2", addon = "AddonA", step = "2", rev = "r1", added = 1764000001, text = "quick", quick = true },
  { id = "A/3", addon = "AddonA", step = "3", rev = "r1", added = 1764000002, text = "another" },
} }`;

function due() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.now = 5000; ModTodoDB.dueAt = time() - 1
    function tick() wow.now = wow.now + 10; wow.ticker.fn() end
    function popupIds() if not NS.popup then return "" end local t = {} for _, x in ipairs(NS.popup.tasks) do t[#t+1] = x.id end return table.concat(t, ",") end`);
  return g;
}

test("fishing without a lure: one quick test, and it doesn't teach the batch size", () => {
  const g = due();
  g.lua(`wow.channel = "Fishing"; tick()`);
  assert.strictEqual(g.lua(`return popupIds()`), "A/2");
  g.lua(`NS.panelRows[1].buttons.passed:Click(); NS.PopupDone()`);
  const r = g.lua(`local r = ModTodoDB.results; return r[#r].ctx.activity .. " " .. tostring(ModTodoDB.learn.rest)`);
  assert.strictEqual(r, "fishing nil");
});

test("fishing with a lure, casting or channeling: nothing pops up", () => {
  for (const setup of [`wow.channel = "Fishing"; wow.lure = true`, `wow.cast = "Hearthstone"`, `wow.channel = "Evocation"`]) {
    const g = due();
    g.lua(`${setup}; tick()`);
    assert.strictEqual(g.lua(`return popupIds()`), "", setup);
    assert.strictEqual(g.lua(`return select(2, NS.CanInterrupt())`), setup.includes("lure") ? "fishing with a lure" : setup.includes("cast") ? "casting" : "channeling");
  }
});

test("not fishing: the normal batch", () => {
  const g = due();
  g.lua(`tick()`);
  assert.strictEqual(g.lua(`return popupIds()`), "A/1,A/2,A/3");
});

test("a task that needs fishing waits until you fish, then comes first", () => {
  const g = load({ tasks: TASKS.replace(`text = "another" }`, `text = "fish", needs = { fishing = true } }`) });
  g.lua(`wow.loaded.AddonA = true; wow.now = 5000; ModTodoDB.dueAt = time() + 600
    function tick() wow.now = wow.now + 10; wow.ticker.fn() end`);
  g.lua(`tick()`);
  assert.strictEqual(g.lua(`return NS.popup and NS.popup.tasks[1].id or ""`), "", "not fishing: not offered");
  g.lua(`wow.channel = "Fishing"; tick()`);
  assert.strictEqual(g.lua(`return NS.popup.tasks[1].id .. " " .. #NS.popup.tasks .. " " .. NS.popup.trigger`), "A/3 1 place");
});
