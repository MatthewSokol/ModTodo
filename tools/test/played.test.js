// Play days per mod and installed version, for the release bar (3 days played on a Beta).
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `ModTodoTasks = { generated = 1, tasks = {}, mods = {
  { addon = "AddonA", title = "A" }, { addon = "AddonB", title = "B" } } }`;

function game() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.version = { AddonA = "v1.3.0" }; wow.day = "2026-12-01"
    local realDate = date
    date = function(fmt, t) if fmt == "%Y-%m-%d" then return wow.day end return realDate(fmt, t) end
    function advance(s) wow.now = wow.now + s; for _, t in ipairs(wow.timers) do if not t.done and t.at <= wow.now then t.done = true; t.fn() end end end
    function days(a, v) local e = ModTodoDB.played and ModTodoDB.played[a] and ModTodoDB.played[a][v]; return e and table.concat(e.days, ",") or "" end`);
  return g;
}

test("a day counts after 5 minutes in the world, once per day, per loaded mod and version", () => {
  const g = game();
  g.lua(`advance(299)`);
  assert.strictEqual(g.lua(`return days("AddonA", "v1.3.0")`), "", "not before 5 minutes");
  g.lua(`advance(1)`);
  assert.strictEqual(g.lua(`return days("AddonA", "v1.3.0")`), "2026-12-01");
  g.lua(`advance(600)`);
  assert.strictEqual(g.lua(`return days("AddonA", "v1.3.0")`), "2026-12-01", "the same day once");
  g.lua(`wow.day = "2026-12-02"; advance(600)`);
  assert.strictEqual(g.lua(`return days("AddonA", "v1.3.0")`), "2026-12-01,2026-12-02", "past midnight counts the new day");
  assert.strictEqual(g.lua(`return tostring(ModTodoDB.played.AddonB)`), "nil", "a mod that isn't loaded isn't counted");
});

test("a new version starts its own count, and only the newest five versions are kept", () => {
  const g = game();
  for (let i = 1; i <= 7; i++) g.lua(`wow.version.AddonA = "v1.${i}.0"; wow.day = "2026-12-0${i}"; NS.MarkPlayed()`);
  assert.strictEqual(g.lua(`return days("AddonA", "v1.7.0")`), "2026-12-07");
  assert.strictEqual(g.lua(`local n = 0; for _ in pairs(ModTodoDB.played.AddonA) do n = n + 1 end; return tostring(n)`), "5");
  assert.strictEqual(g.lua(`return days("AddonA", "v1.2.0")`), "", "the oldest dropped");
});
