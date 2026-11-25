// Another addon claiming /mtd gets a one-line warning that points at /modtodo.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

function after(src) {
  const g = load({ tasks: src });
  g.lua(`wow.now = wow.now + 6; for _, t in ipairs(wow.timers) do if not t.done and t.at <= wow.now then t.done = true; t.fn() end end`);
  return g.lua(`return table.concat(wow.printed, " ")`);
}

test("no clash, no message", () => {
  assert.doesNotMatch(after(`SLASH_OTHER1 = "/other"; SlashCmdList = { OTHER = function() end }`), /also used/);
});

test("another addon's /MTD is named, case-insensitively", () => {
  assert.match(after(`SLASH_OTHERMTD1 = "/om"; SLASH_OTHERMTD2 = "/MTD"; SlashCmdList = { OTHERMTD = function() end }`),
    /\/mtd is also used by another addon \(OTHERMTD\).*\/modtodo/);
});
