// The engine and scheduler, driven through the stubbed game: who gets offered when, answers, proofs, learning.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `ModTodoTasks = { generated = 1764000000, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1764000000, text = "plain one" },
  { id = "A/2", addon = "AddonA", step = "2", rev = "r1", added = 1764000001, text = "mage only", needs = { class = "MAGE" } },
  { id = "A/3", addon = "AddonA", step = "3", rev = "r1", added = 1764000002, text = "at the mailbox", needs = { frame = "mail" } },
  { id = "A/4", addon = "AddonA", step = "4", rev = "r1", added = 1764000003, text = "warrior", needs = { class = "WARRIOR" } },
  { id = "A/5", addon = "AddonA", step = "5", rev = "r1", added = 1764000004, text = "proven", proof = { sv = "AddonADB", step = "acc-x" } },
  { id = "B/1", addon = "AddonB", step = "1", rev = "r1", added = 1764000000, text = "addon not loaded" },
} }`;

function game() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.now = 5000; ModTodoDB.dueAt = time() + 600`);
  // helpers: advance the clock and run the ticker; ids of the open popup
  g.lua(`
    function advance(s) wow.now = wow.now + s; for _, t in ipairs(wow.timers) do if not t.done and t.at <= wow.now then t.done = true; t.fn() end end end
    function tick() advance(10); wow.ticker.fn() end
    function popupIds() if not NS.popup then return "" end local t = {} for _, x in ipairs(NS.popup.tasks) do t[#t+1] = x.id end return table.concat(t, ",") end
    function taskById(id) for _, t in ipairs(NS.Tasks()) do if t.id == id then return t end end end`);
  return g;
}

test("no timed popup during the login grace, then the best-fitting batch", () => {
  const g = game();
  assert.strictEqual(g.lua(`tick(); return popupIds()`), "");
  // the mage task ranks first; warrior, mailbox and not-loaded tasks are left out; default batch is 3
  assert.strictEqual(g.lua(`advance(600); tick(); return popupIds()`), "A/2,A/1,A/5");
});

test("never in or just after combat or while dead; typing in chat doesn't count", () => {
  const g = game();
  g.lua(`advance(700)`);
  assert.strictEqual(g.lua(`fire("PLAYER_REGEN_DISABLED"); wow.combat = true; tick(); return popupIds()`), "");
  assert.strictEqual(g.lua(`wow.combat = false; fire("PLAYER_REGEN_ENABLED"); tick(); return popupIds()`), "");
  assert.strictEqual(g.lua(`wow.dead = true; advance(30); tick(); return popupIds()`), "");
  assert.notStrictEqual(g.lua(`wow.dead = false; wow.typing = true; tick(); return popupIds()`), "");
});

test("opening a mailbox offers the mailbox task right away", () => {
  const g = game();
  g.lua(`fire("MAIL_SHOW"); advance(2)`);
  assert.strictEqual(g.lua(`return popupIds()`), "A/3");
});

test("answers: passed closes, bad time snoozes, wrong scenario hides here only", () => {
  const g = game();
  const out = g.lua(`
    local ctx = NS.Snapshot("t")
    NS.Answer(taskById("A/1"), "passed")
    NS.Answer(taskById("A/2"), "bad")
    NS.Answer(taskById("A/4"), "wrong", "not a warrior")
    local r = ModTodoDB.results
    return table.concat({ tostring((NS.Offerable(taskById("A/1"), ctx))), tostring((NS.Offerable(taskById("A/2"), ctx))),
      tostring((NS.Offerable(taskById("A/4"), ctx))), #r, r[3].note, r[3].ctx.class, tostring(r[3].ctx.name) }, " ")`);
  assert.strictEqual(out, "false false false 3 not a warrior MAGE nil");
  // after the snooze, "bad time" comes back
  assert.strictEqual(g.lua(`advance(3600 + 1); return tostring((NS.Offerable(taskById("A/2"), NS.Snapshot())))`), "true");
});

test("did it: claimed until the journal proves it; a proof alone closes a task", () => {
  const g = game();
  assert.strictEqual(g.lua(`NS.Answer(taskById("A/5"), "did"); return NS.State(taskById("A/5")).status`), "claimed");
  g.lua(`AddonADB = { journal = { { t = 1764000000 + wow.now, step = "acc-x", ok = true } } }`);
  assert.strictEqual(g.lua(`NS.WatchProofs(); local r = ModTodoDB.results; return NS.State(taskById("A/5")).status .. " " .. tostring(r[#r].auto) .. " " .. tostring(r[#r].claimed)`), "done true true");
});

test("old journal entries don't count", () => {
  const g = game();
  g.lua(`AddonADB = { journal = { { t = 1763999999, step = "acc-x", ok = true } } }; NS.WatchProofs()`);
  assert.strictEqual(g.lua(`return tostring(NS.State(taskById("A/5")).status)`), "nil");
});

test("learning: quick full answers grow the batch, ignored popups shrink it", () => {
  const g = game();
  const grown = g.lua(`for i = 1, 6 do NS.Learn("rest", 3, 3, true) end return NS.BatchSize("rest")`);
  assert.strictEqual(grown, "4");
  const shrunk = g.lua(`for i = 1, 12 do NS.Learn("field", 3, 0, false) end return NS.BatchSize("field")`);
  assert.strictEqual(shrunk, "1");
  assert.strictEqual(g.lua(`ModTodoDB.opts.learn = false; return NS.BatchSize("field")`), "3");
});

test("a new task revision starts fresh", () => {
  const g = game();
  assert.strictEqual(g.lua(`local t = taskById("A/1"); NS.Answer(t, "passed"); t.rev = "r2"; return tostring(NS.State(t).status)`), "nil");
});

test("/mtd now works from the chat box (it is still open while a command runs)", () => {
  const g = game();
  g.lua(`wow.typing = true; SlashCmdList.MODTODO("now")`);
  assert.notStrictEqual(g.lua(`return popupIds()`), "");
});

test("a task that expects Failed passes when you click Failed with a note", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, tasks = {
    { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1, text = "click Failed", expect = "failed" } } }` });
  g.lua(`wow.loaded.AddonA = true`);
  g.lua(`NS.Answer(NS.Tasks()[1], "failed", "")`);
  assert.strictEqual(g.lua(`return NS.State(NS.Tasks()[1]).status`), "failed", "no note: still a failure");
  g.lua(`NS.Answer(NS.Tasks()[1], "failed", "the box works")`);
  assert.strictEqual(g.lua(`local r = ModTodoDB.results; return NS.State(NS.Tasks()[1]).status .. " " .. tostring(r[#r].expected)`), "done true");
});

test("Bad time nudges that test down a little and quiets popups for a while", () => {
  const g = game();
  g.lua(`advance(700)`);
  const rank = (id) => g.lua(`for _, c in ipairs(NS.Candidates(NS.Snapshot("t"))) do if c.task.id == "${id}" then return c.rank end end return "gone"`);
  const before = rank("A/2");
  g.lua(`NS.Answer(taskById("A/2"), "bad")`);
  assert.strictEqual(g.lua(`tick(); return popupIds()`), "", "no popup right after Bad time");
  g.lua(`fire("MAIL_SHOW"); advance(2)`);
  assert.strictEqual(g.lua(`return popupIds()`), "", "not even for a window you open");
  g.lua(`fire("MAIL_CLOSED"); advance(10 * 60)`);
  assert.notStrictEqual(g.lua(`tick(); return popupIds()`), "", "back after 10 minutes");
  assert.strictEqual(rank("A/2"), "gone", "that test waits an hour");
  g.lua(`advance(3600)`);
  assert.strictEqual(Number(rank("A/2")), Number(before) - 1, "then comes back one lower");
  g.lua(`NS.Answer(taskById("A/2"), "bad"); NS.Answer(taskById("A/2"), "bad"); NS.Answer(taskById("A/2"), "bad"); advance(3601)`);
  assert.strictEqual(Number(rank("A/2")), Number(before) - 3, "at most 3 lower");
});

test("every test has a time estimate; the login popup prefers a minute or less", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, tasks = {
    { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1, text = "long", mins = 8 },
    { id = "A/2", addon = "AddonA", step = "2", rev = "r1", added = 2, text = "guess" },
    { id = "A/3", addon = "AddonA", step = "3", rev = "r1", added = 3, text = "short", mins = 0.5 },
    { id = "A/4", addon = "AddonA", step = "4", rev = "r1", added = 4, text = "quick", quick = true },
  } }` });
  g.lua(`wow.loaded.AddonA = true`);
  assert.strictEqual(g.lua(`local t = {} for _, x in ipairs(NS.Tasks()) do t[#t+1] = NS.MinutesText(NS.Minutes(x)) end return table.concat(t, ",")`),
    "~8 min,~3 min,<1 min,~1 min");
  g.lua(`NS.Pop("login", nil, { max = 2, quickFirst = true })`);
  assert.strictEqual(g.lua(`local t = {} for _, x in ipairs(NS.popup.tasks) do t[#t+1] = x.id end return table.concat(t, ",")`), "A/3,A/4");
});
