// The release zip's Tasks.lua is empty: the addon loads it, logs in quietly and offers nothing.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");
const { EMPTY } = require("../package.js");

test("the shipped empty Tasks.lua loads, and Mod Todo has no tests, mods or features", () => {
  const g = load({ tasks: EMPTY });
  assert.strictEqual(g.lua(`return #NS.Tasks() .. "," .. #NS.Features() .. "," .. #NS.Backlog()`), "0,0,0");
  assert.strictEqual(g.lua(`return #NS.TestRows()`), "0");
  g.lua(`NS.commands.tasks.fn("")`);
  assert.match(g.lua(`return NS.TestsWindow().empty:GetText()`), /No open tests/);
});
