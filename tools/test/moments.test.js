// Stale unreleased features lift a mod's tests; moments where you keep saying Bad time stop popping up.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

// wow.epoch + wow.now is "now" (1764005000); a day is 86400
const TASKS = `ModTodoTasks = { generated = 1, features = {
  { addon = "AddonA", name = "fresh", status = "dev", at = 1764005000 - 2 * 86400 },
  { addon = "AddonB", name = "stale", status = "beta", at = 1764005000 - 21 * 86400 },
  { addon = "AddonB", name = "old but out", status = "released", at = 1764005000 - 60 * 86400 },
}, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1, text = "a" },
  { id = "B/1", addon = "AddonB", step = "1", rev = "r1", added = 2, text = "b" },
} }`;

function game() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.loaded.AddonB = true; wow.now = 5000
    function first() return NS.Candidates(NS.Snapshot("x"))[1].task.id end
    function popup(answer) NS.Pop("timer"); for _, t in ipairs(NS.popup.tasks) do if answer then NS.Answer(t, answer) end end
      if answer == "passed" then for _, t in ipairs(NS.Tasks()) do NS.State(t).status = nil end end
      for _, t in ipairs(NS.Tasks()) do NS.State(t).snoozeUntil = nil end
      NS.PopupDone(); NS.quietUntil = nil end`);
  return g;
}

test("a mod whose unreleased features waited longest comes first, a point a week (released ones don't count)", () => {
  const g = game();
  assert.strictEqual(g.lua(`return NS.StaleDays("AddonB") .. " " .. NS.StaleDays("AddonA")`), "21 2");
  assert.strictEqual(g.lua(`return string.format("%.2f", NS.StaleWeight("AddonB"))`), "3.00");
  assert.strictEqual(g.lua(`return first()`), "B/1");
  g.lua(`ModTodoDB.prio = { order = { "AddonA" }, at = time(), day = "x" }`);
  assert.strictEqual(g.lua(`return first()`), "A/1", "your top mod (4) beats an unordered mod's 3 weeks of waiting (3)");
  g.lua(`ModTodoDB.prio.order = { "AddonA", "AddonB" }`);
  assert.strictEqual(g.lua(`return first()`), "B/1", "but your second mod (3) with 3 weeks waiting passes a fresh top mod");
});

test("three Bad times at one moment: it stops popping up there, other moments and /mtd now still work", () => {
  const g = game();
  g.lua(`popup("bad"); popup("bad")`);
  assert.strictEqual(g.lua(`return tostring(NS.BadMoment("timer", "rest"))`), "false", "two isn't enough");
  g.lua(`popup("bad")`);
  assert.strictEqual(g.lua(`return tostring(NS.BadMoment("timer", "rest"))`), "true");
  assert.strictEqual(g.lua(`return tostring(NS.Pop("timer"))`), "false");
  assert.strictEqual(g.lua(`return tostring(NS.BadMoment("timer", "field"))`), "false");
  assert.strictEqual(g.lua(`local ok = NS.Pop("manual"); NS.PopupDone(); return tostring(ok)`), "true", "you asked");
  g.lua(`wow.epoch = wow.epoch + 3 * 86400`);
  assert.strictEqual(g.lua(`return tostring(NS.BadMoment("timer", "rest"))`), "false", "faded after 3 days: tried again");
});

test("answering tests makes the moment good again", () => {
  const g = game();
  g.lua(`popup("bad"); popup("bad"); popup("bad"); wow.epoch = wow.epoch + 3 * 86400; popup("passed"); popup("passed")`);
  assert.ok(Number(g.lua(`return (NS.MomentBadness("timer", "rest"))`)) < 0.2);
});

// Bad time with a reason: pick it the way the menu does (one Bad time per popup).
function badWith(g, reason) {
  g.lua(`NS.Pop("timer"); for _, t in ipairs(NS.popup.tasks) do NS.Answer(t, "bad", nil, ${reason ? `"${reason}"` : "nil"}) end
    for _, t in ipairs(NS.Tasks()) do NS.State(t).snoozeUntil = nil end
    NS.PopupDone(); NS.quietUntil = nil; NS.shortUntil = nil`);
}

test("busy with work: the time of day learns it, other times and the weekend don't", () => {
  const g = game();
  g.lua(`wow.hour = 10; wow.wday = 2`);
  for (let i = 0; i < 3; i++) badWith(g, "work");
  assert.strictEqual(g.lua(`return tostring(NS.BadMoment("timer", "rest"))`), "false", "the place isn't to blame");
  assert.strictEqual(g.lua(`return tostring(NS.Pop("timer"))`), "false", "weekday mornings wait");
  g.lua(`wow.wday = 6`);
  assert.strictEqual(g.lua(`local ok = NS.Pop("timer"); NS.PopupDone(); return tostring(ok)`), "true", "a weekend morning is fine");
});

test("questing: waits only while you're questing", () => {
  const g = game();
  for (let i = 0; i < 3; i++) badWith(g, "questing");
  assert.strictEqual(g.lua(`local ok = NS.Pop("timer"); NS.PopupDone(); return tostring(ok)`), "true", "not questing now");
  g.lua(`fire("QUEST_ACCEPTED")`);
  assert.strictEqual(g.lua(`return tostring(NS.Pop("timer"))`), "false");
});

test("external testing pauses an hour and learns nothing; not enough time offers quick tests only", () => {
  const g = game();
  g.lua(`NS.Pop("timer"); NS.Answer(NS.popup.tasks[1], "bad", nil, "external"); NS.PopupDone()`);
  assert.ok(Number(g.lua(`return NS.quietUntil - GetTime()`)) >= 3600);
  assert.strictEqual(g.lua(`local n = 0; for _ in pairs(ModTodoDB.moments) do n = n + 1 end; return n`), "0");
  g.lua(`NS.quietUntil = nil; for _, t in ipairs(NS.Tasks()) do NS.State(t).snoozeUntil = nil end
    ModTodoTasks.tasks[1].mins = 1; ModTodoTasks.tasks[2].mins = 5
    NS.Pop("timer"); NS.Answer(NS.popup.tasks[1], "bad", nil, "short"); NS.PopupDone()
    for _, t in ipairs(NS.Tasks()) do NS.State(t).snoozeUntil = nil end`);
  assert.strictEqual(g.lua(`NS.Pop("timer"); local ids = {}; for _, t in ipairs(NS.popup.tasks) do ids[#ids + 1] = t.id end; NS.PopupDone(); return table.concat(ids, " ")`), "A/1");
});

test("answering tests you asked for (/mtd now) makes that time of day and the timer good again", () => {
  const g = game();
  g.lua(`wow.hour = 10`);
  for (let i = 0; i < 3; i++) badWith(g, "work");
  g.lua(`wow.epoch = wow.epoch + 86400
    for i = 1, 2 do NS.Pop("manual"); NS.Answer(NS.popup.tasks[1], "passed"); NS.PopupDone()
      for _, t in ipairs(NS.Tasks()) do NS.State(t).status = nil end end`);
  assert.ok(Number(g.lua(`return ModTodoDB.moments["when/weekday/morning"].bad`)) < 0.6);
});

test("the Bad time button drops down the reasons; a pick answers with it, Other asks why", () => {
  const g = game();
  g.lua(`NS.Pop("timer"); local r = NS.panelRows[1]; r.buttons.bad:Click()`);
  assert.strictEqual(g.lua(`local t = {}; for _, i in ipairs(wow.menu) do t[#t + 1] = i.text end; return table.concat(t, "|")`),
    "Busy: external testing or dev|Questing|Farming|Dungeon or nearby|Busy with work|Not enough time|Other...");
  g.lua(`wow.menu[3].func()`);
  assert.strictEqual(g.lua(`local r = ModTodoDB.results; return r[#r].answer .. "/" .. r[#r].reason`), "bad/farming");
  g.lua(`local r = NS.panelRows[2]; r.buttons.bad:Click(); wow.menu[7].func()`);
  assert.strictEqual(g.lua(`return tostring(NS.panelRows[2].edit:IsShown())`), "true");
  g.lua(`local e = NS.panelRows[2].edit; e:SetText("raid night"); e.scripts.OnEnterPressed(e)`);
  assert.strictEqual(g.lua(`local r = ModTodoDB.results; return r[#r].reason .. ": " .. r[#r].note`), "other: raid night");
});

test("a rare scenario comes first, says so, and still pops up where you're usually busy", () => {
  const g = game();
  g.lua(`ModTodoTasks.tasks[2].needs = { zone = "Stormwind" }`);
  g.lua(`for i = 1, 120 do wow.zone = (i % 50 == 0) and "Stormwind City" or "Elwynn Forest"; NS.SampleRarity() end; wow.zone = "Stormwind City"`);
  assert.strictEqual(g.lua(`return tostring(NS.IsRare(ModTodoTasks.tasks[2])) .. " " .. tostring(NS.IsRare(ModTodoTasks.tasks[1]))`), "true false");
  for (let i = 0; i < 3; i++) badWith(g, "work");
  g.lua(`for _, t in ipairs(NS.Tasks()) do local s = NS.State(t); s.bad = nil; s.snoozeUntil = nil end`);
  assert.strictEqual(g.lua(`NS.Pop("timer"); local ids = {}; for _, t in ipairs(NS.popup.tasks) do ids[#ids + 1] = t.id end; return table.concat(ids, " ")`),
    "B/1", "busy then: the rare chance only");
  assert.match(g.lua(`return NS.PanelTitleText()`), /Rare chance/);
  assert.match(g.lua(`return NS.panelRows[1].head:GetText()`), /RARE CHANCE/);
  g.lua(`NS.Answer(NS.popup.tasks[1], "bad", nil, "questing")`);
  assert.ok(Number(g.lua(`return NS.State(ModTodoTasks.tasks[2]).snoozeUntil - time()`)) <= 600, "Bad time on a rare chance waits 10 minutes");
});

test("a mod you're using right now (its window, or its test journal) lifts its tests for 10 minutes", () => {
  const g = game();
  g.lua(`ModTodoTasks.tasks[1].needs = { frame = "mail" }; ModTodoTasks.tasks[1].proof = nil
    ModTodoTasks.tasks[2].proof = { sv = "AddonBDB", step = "x" }`);
  assert.strictEqual(g.lua(`return tostring(NS.InUse("AddonA")) .. " " .. tostring(NS.InUse("AddonB"))`), "false false");
  g.lua(`fire("MAIL_SHOW"); fire("MAIL_CLOSED")`);
  assert.strictEqual(g.lua(`return tostring(NS.InUse("AddonA"))`), "true", "you just used the mailbox");
  g.lua(`wow.now = wow.now + 601`);
  assert.strictEqual(g.lua(`return tostring(NS.InUse("AddonA"))`), "false");
  g.lua(`AddonBDB = { journal = { { t = time() - 60, step = "trade" } } }`);
  assert.strictEqual(g.lua(`return tostring(NS.InUse("AddonB"))`), "true", "its journal wrote a minute ago");
  assert.ok(Number(g.lua(`return NS.AddonWeight("AddonB") - NS.AddonWeight("AddonA")`)) >= 2);
});

test("a task's level shows on its row; picking another in the dropdown keeps it and sorts by it", () => {
  const g = game();
  g.lua(`ModTodoTasks.tasks[2].prio = 4; NS.Pop("manual")`);
  assert.match(g.lua(`return NS.panelRows[1].level.text:GetText()`), /P3/);
  g.lua(`NS.panelRows[1].level:Click(); wow.menu[2].func(); NS.PopupDone()`);
  assert.match(g.lua(`return NS.panelRows[1].level.text:GetText()`), /P1/);
  assert.strictEqual(g.lua(`local o = ModTodoDB.levels["task:A/1"]; return o.p .. " " .. o.step`), "1 1");
  assert.strictEqual(g.lua(`return first()`), "A/1");
});
