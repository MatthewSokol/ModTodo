// LagLens (optional): Mod Todo counts its ticks, rarity scans, rankings and proof checks, and provides a
// small state table; with no LagLens nothing changes.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const LL = `LagLens = { counts = {}, providers = {} }
function LagLens.Count(a, k, n) LagLens.counts[a .. "/" .. k] = (LagLens.counts[a .. "/" .. k] or 0) + n end
function LagLens.Provide(a, fn) LagLens.providers[a] = fn end
ModTodoTasks = { generated = 1, tasks = {
  { id = "A/1", addon = "A", step = "1", rev = "r", added = 1, text = "Open the mailbox", needs = { frame = "mail" } },
} }`;

test("with LagLens: counts each tick, scan and ranking, and provides plain numbers", () => {
  const g = load({ tasks: LL });
  g.lua(`wow.loaded.A = true; NS.loaded = true
    for i = 1, 6 do NS.Tick() end
    NS.Candidates(NS.Snapshot("test"))`);
  assert.strictEqual(g.lua(`return LagLens.counts["ModTodo/tick"] .. " " .. LagLens.counts["ModTodo/rarity scan"] .. " " .. tostring(LagLens.counts["ModTodo/ranking"] >= 1)`), "6 1 true");
  assert.strictEqual(g.lua(`local s = LagLens.providers.ModTodo("api"); return s.tests .. " " .. tostring(s.popup) .. " " .. type(s.worstTickMs) .. " " .. type(s.worstTickAgo)`), "1 false number number");
});

test("without LagLens nothing is wrapped", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, tasks = {} }` });
  assert.strictEqual(g.lua(`return tostring(LagLens)`), "nil");
  g.lua(`NS.loaded = true; NS.Tick()`);
});
