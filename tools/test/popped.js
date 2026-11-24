// A game with two tasks and an open popup, for the panel and settings tests.
const { load } = require("./lua.js");

const TASKS = `SideQuestTasks = { generated = 1764000000, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1764000000, text = "manual" },
  { id = "A/2", addon = "AddonA", step = "2", rev = "r1", added = 1764000001, text = "proven", proof = { sv = "AddonADB", step = "acc-x" } },
} }`;

function popped() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.now = 5000
    function advance(s) wow.now = wow.now + s; for _, t in ipairs(wow.timers) do if not t.done and t.at <= wow.now then t.done = true; t.fn() end end end
    function row(i) return NS.panelRows[i] end
    NS.Pop("manual")`);
  return g;
}

module.exports = { popped };
