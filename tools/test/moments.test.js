// Stale unreleased features lift a mod's tests; moments where you keep saying Bad time stop popping up.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

// wow.epoch + wow.now is "now" (1764005000); a day is 86400
const TASKS = `ModTodoTasks = { generated = 1, features = {
  { addon = "AddonA", name = "fresh", status = "dev", at = 1764005000 - 2 * 86400 },
  { addon = "AddonB", name = "stale", status = "beta", at = 1764005000 - 21 * 86400 },
  { addon = "AddonB", name = "old but out", status = "released", at = 1764005000 - 60 * 86400 },
}, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1, text = "a" },
  { id = "B/1", addon = "AddonB", step = "1", rev = "r1", added = 2, text = "b" },
} }`;

function game() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.loaded.AddonB = true; wow.now = 5000
    function first() return NS.Candidates(NS.Snapshot("x"))[1].task.id end
    function popup(answer) NS.Pop("timer"); for _, t in ipairs(NS.popup.tasks) do if answer then NS.Answer(t, answer) end end
      if answer == "passed" then for _, t in ipairs(NS.Tasks()) do NS.State(t).status = nil end end
      for _, t in ipairs(NS.Tasks()) do NS.State(t).snoozeUntil = nil end
      NS.PopupDone(); NS.quietUntil = nil end`);
  return g;
}

test("a mod whose unreleased features waited longest comes first, a point a week (released ones don't count)", () => {
  const g = game();
  assert.strictEqual(g.lua(`return NS.StaleDays("AddonB") .. " " .. NS.StaleDays("AddonA")`), "21 2");
  assert.strictEqual(g.lua(`return string.format("%.2f", NS.StaleWeight("AddonB"))`), "3.00");
  assert.strictEqual(g.lua(`return first()`), "B/1");
  g.lua(`ModTodoDB.prio = { order = { "AddonA" }, at = time(), day = "x" }`);
  assert.strictEqual(g.lua(`return first()`), "A/1", "your top mod (4) beats an unordered mod's 3 weeks of waiting (3)");
  g.lua(`ModTodoDB.prio.order = { "AddonA", "AddonB" }`);
  assert.strictEqual(g.lua(`return first()`), "B/1", "but your second mod (3) with 3 weeks waiting passes a fresh top mod");
});

test("three Bad times at one moment: it stops popping up there, other moments and /mtd now still work", () => {
  const g = game();
  g.lua(`popup("bad"); popup("bad")`);
  assert.strictEqual(g.lua(`return tostring(NS.BadMoment("timer", "rest"))`), "false", "two isn't enough");
  g.lua(`popup("bad")`);
  assert.strictEqual(g.lua(`return tostring(NS.BadMoment("timer", "rest"))`), "true");
  assert.strictEqual(g.lua(`return tostring(NS.Pop("timer"))`), "false");
  assert.strictEqual(g.lua(`return tostring(NS.BadMoment("timer", "field"))`), "false");
  assert.strictEqual(g.lua(`local ok = NS.Pop("manual"); NS.PopupDone(); return tostring(ok)`), "true", "you asked");
  g.lua(`wow.epoch = wow.epoch + 3 * 86400`);
  assert.strictEqual(g.lua(`return tostring(NS.BadMoment("timer", "rest"))`), "false", "faded after 3 days: tried again");
});

test("answering tests makes the moment good again", () => {
  const g = game();
  g.lua(`popup("bad"); popup("bad"); popup("bad"); wow.epoch = wow.epoch + 3 * 86400; popup("passed"); popup("passed")`);
  assert.ok(Number(g.lua(`return (NS.MomentBadness("timer", "rest"))`)) < 0.2);
});
