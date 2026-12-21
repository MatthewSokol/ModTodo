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
  assert.strictEqual(g.lua(`local s = LagLens.providers.ModTodo("api"); return s.testsLoaded .. " " .. tostring(s.popup) .. " " .. type(s.worstTickMs) .. " " .. type(s.worstTickAgo)`), "1 false number number");
});

test("the slowest tick is kept for a full minute, not replaced by a later cheap one", () => {
  const g = load({ tasks: LL });
  // no precise clock in the stand-in: a tick's time is how far wow.now moves inside it (CanInterrupt runs each tick)
  g.lua(`NS.loaded = true; local cost = 0
    NS.CanInterrupt = function() wow.now = wow.now + cost / 1000; return false end
    function tickTaking(ms) wow.now = math.floor(wow.now) + 10; cost = ms; NS.Tick() end
    function worst() local s = LagLens.providers.ModTodo("api"); return s.worstTickMs .. "@" .. s.worstTickAgo end`);
  g.lua(`tickTaking(50); for _, ms in ipairs({ 1, 1, 40, 1, 1, 1 }) do tickTaking(ms) end`); // 50 at T, 40 at T+30, now T+60
  g.lua(`tickTaking(1)`); // T+70: the 50 ms tick is gone, the 40 ms one (40 s ago) is still the slowest
  assert.match(g.lua(`return worst()`), /^40(\.0)?@(39|40)$/); // (fengari prints floats as 40.0; the tick ended 0.04 s in)
  g.lua(`for i = 1, 3 do tickTaking(1) end`); // T+100: 70 s after the 40 ms tick
  assert.match(g.lua(`return worst()`), /^1(\.0)?@\d+$/); // only 1 ms ticks left in the minute
});

test("without LagLens nothing is wrapped", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, tasks = {} }` });
  assert.strictEqual(g.lua(`return tostring(LagLens)`), "nil");
  g.lua(`NS.loaded = true; NS.Tick()`);
});
