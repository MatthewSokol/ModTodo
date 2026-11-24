// The SavedVariables reader parses what the game writes.
const test = require("node:test");
const assert = require("node:assert");
const { parseLuaAssignments, arr } = require("../sv.js");

test("parses a SavedVariables file", () => {
  const src = [
    "SideQuestDB = {",
    '\t["results"] = {',
    '\t\t{ ["answer"] = "passed", ["t"] = 1764000000, ["note"] = "a \\"quoted\\" note" }, -- [1]',
    "\t},",
    '\t["learn"] = { ["rest"] = { ["avg"] = 2.5 } },',
    "}",
  ].join("\n");
  const sv = parseLuaAssignments(src);
  const r = arr(sv.SideQuestDB.results);
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].answer, "passed");
  assert.strictEqual(r[0].note, 'a "quoted" note');
  assert.strictEqual(sv.SideQuestDB.learn.rest.avg, 2.5);
});
