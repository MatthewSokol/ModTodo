// Runs the addon's own self-tests (/mtd test) outside the game, against the stubbed API.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

test("every TOC file loads and the self-tests pass", () => {
  const g = load();
  const out = g.lua(`
    local fails = {}
    for _, t in ipairs(NS.tests) do
      local ok, err = pcall(t.fn)
      if not ok then fails[#fails + 1] = t.name .. ": " .. tostring(err) end
    end
    return table.concat(fails, "\\n")`);
  assert.strictEqual(out, "", out);
});

test("slash help lists the commands", () => {
  const g = load();
  const out = g.lua(`SlashCmdList.MODTODO(""); return table.concat(wow.printed, "\\n")`);
  assert.match(out, /\/mtd test/);
  assert.match(out, /\/mtd log/);
});
