// When every one of an addon's tests has passed, SideQuest says so, big, once.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `SideQuestTasks = { generated = 1764000000, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1764000000, text = "one" },
  { id = "A/2", addon = "AddonA", step = "2", rev = "r1", added = 1764000000, text = "proven", proof = { sv = "AddonADB", step = "acc-x" } },
  { id = "B/1", addon = "AddonB", step = "1", rev = "r1", added = 1764000000, text = "other" },
} }`;

function game() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.loaded.AddonB = true; wow.now = 5000
    function taskById(id) for _, t in ipairs(NS.Tasks()) do if t.id == id then return t end end end
    function said() return table.concat(wow.printed, "\\n") end`);
  return g;
}

test("the last pass (here, a journal proof) announces it once", () => {
  const g = game();
  g.lua(`NS.Answer(taskById("A/1"), "passed")`);
  assert.strictEqual(g.lua(`return tostring(NS.allDone)`), "nil", "one still open");
  g.lua(`AddonADB = { journal = { { t = time(), step = "acc-x", ok = true } } }; NS.WatchProofs()`);
  assert.strictEqual(g.lua(`return tostring(NS.allDone)`), "AddonA");
  assert.match(g.lua(`return said()`), /All 2 AddonA tests passed!.*package and ship/);
  g.lua(`wow.printed = {}; NS.CheckAddonDone("AddonA")`);
  assert.doesNotMatch(g.lua(`return said()`), /tests passed/, "only once");
});

test("a failure, a claim or a snooze means not done", () => {
  for (const second of [`NS.Answer(taskById("A/2"), "failed", "broke")`, `NS.Answer(taskById("A/2"), "did")`, `NS.Answer(taskById("A/2"), "bad")`]) {
    const g = game();
    g.lua(`NS.Answer(taskById("A/1"), "passed"); ${second}`);
    assert.strictEqual(g.lua(`return tostring(NS.allDone)`), "nil", second);
  }
});
