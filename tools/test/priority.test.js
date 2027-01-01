// Once a day (from noon) you order your mods; the top ones' tests come first, and one can be Urgent.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `ModTodoTasks = { generated = 1, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1, text = "a" },
  { id = "B/1", addon = "AddonB", step = "1", rev = "r1", added = 2, text = "b" },
  { id = "C/1", addon = "AddonC", step = "1", rev = "r1", added = 3, text = "c" },
  { id = "C/2", addon = "AddonC", step = "2", rev = "r1", added = 4, text = "c mail", needs = { frame = "mail" } },
} }`;

function game(hour = 13) {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.loaded.AddonB = true; wow.loaded.AddonC = true
    local realDate = date
    date = function(fmt, t) if fmt == "%H" then return string.format("%02d", ${hour}) end return realDate(fmt, t) end
    function order() return table.concat(NS.PrioAddons(), ",") end
    function first() local c = NS.Candidates(NS.Snapshot("x")); return c[1].task.id end`);
  return g;
}

test("arrows reorder the mods, and the top mod's tests come first", () => {
  const g = game();
  assert.strictEqual(g.lua(`return order()`), "AddonA,AddonB,AddonC");
  assert.strictEqual(g.lua(`return first()`), "A/1", "unordered: oldest first");
  g.lua(`NS.ShowPriority("manual"); NS.MoveAddon("AddonC", -1); NS.MoveAddon("AddonC", -1)`);
  assert.strictEqual(g.lua(`return order()`), "AddonC,AddonA,AddonB");
  assert.strictEqual(g.lua(`return tostring(NS.MoveAddon("AddonC", -1))`), "false", "already on top");
  assert.strictEqual(g.lua(`return first()`), "C/1");
});

test("only one mod is urgent, and urgent beats an open window for another mod", () => {
  const g = game();
  g.lua(`NS.ShowPriority("manual"); NS.SetUrgent("AddonA"); NS.SetUrgent("AddonB")`);
  assert.strictEqual(g.lua(`return ModTodoDB.prio.urgent`), "AddonB");
  g.lua(`fire("MAIL_SHOW")`);
  assert.strictEqual(g.lua(`return first()`), "B/1");
  g.lua(`NS.SetUrgent("AddonB")`);
  assert.strictEqual(g.lua(`return tostring(ModTodoDB.prio.urgent)`), "nil", "clicking it again clears it");
});

test("asked once a day, not before noon", () => {
  const morning = game(10);
  assert.strictEqual(morning.lua(`return tostring(NS.PrioDue())`), "false");
  const g = game(12);
  assert.strictEqual(g.lua(`return tostring(NS.PrioDue())`), "true");
  g.lua(`ModTodoDB.dueAt = time() + 600; wow.now = wow.now + 10; wow.ticker.fn()`);
  assert.strictEqual(g.lua(`return tostring(NS.PriorityShown())`), "true", "the tick asks");
  assert.strictEqual(g.lua(`return tostring(NS.PrioDue())`), "false", "once today");
});

test("only this client's mods are listed, and their tasks too", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = {
    { addon = "Both", title = "Both", iface = { 16001, 11509 } }, { addon = "Fv", title = "Forever", iface = { 16002 } },
    { addon = "Cl", title = "Classic", iface = { 11508 } }, { addon = "Old", title = "No interface" } },
    tasks = { { id = "Cl/1", addon = "Cl", step = "1", rev = "r", added = 1, text = "c" } } }` });
  assert.strictEqual(g.lua(`return table.concat(NS.PrioAddons(), ",")`), "Both,Fv,Old");
  g.lua(`wow.iface = 11509`);
  assert.strictEqual(g.lua(`return table.concat(NS.PrioAddons(), ",")`), "Both,Cl,Old");
});

test("every mod you ordered lifts its tests: below the top three your order still breaks ties", () => {
  const mods = ["M1", "M2", "M3", "M4", "M5", "M6"];
  const tasks = mods.map((m, i) => `{ id = "${m}/v", addon = "${m}", step = "v", rev = "r", added = ${10 - i}, text = "v", needs = { frame = "merchant" } },`
    + `{ id = "${m}/a", addon = "${m}", step = "a", rev = "r", added = ${10 - i}, text = "a" },`).join("\n");
  const g = load({ tasks: `ModTodoTasks = { generated = 1, tasks = { ${tasks} } }` });
  g.lua(`for _, m in ipairs({ "M1", "M2", "M3", "M4", "M5", "M6" }) do wow.loaded[m] = true end
    ModTodoDB.prio = { order = { "M1", "M2", "M3", "M4", "M5", "M6" }, at = 1 }
    function ids() local t = {} for _, c in ipairs(NS.Candidates(NS.Snapshot("x"))) do t[#t + 1] = c.task.id end return table.concat(t, ",") end`);
  // no window open: your order, top to bottom (M6 was queued first, so ties by age would put it first)
  assert.strictEqual(g.lua(`return ids()`), "M1/a,M2/a,M3/a,M4/a,M5/a,M6/a");
  g.lua(`fire("MERCHANT_SHOW")`);
  assert.match(g.lua(`return ids()`), /^M1\/v,M2\/v,M3\/v,M4\/v,M5\/v,M6\/v,/, "the vendor's tests first, in your order");
  // urgent beats even the top mod's vendor test, and the next mod takes the first slot's lift
  g.lua(`NS.SetUrgent("M5")`);
  assert.match(g.lua(`return ids()`), /^M5\/v,M5\/a,M1\/v,M2\/v,M3\/v,M4\/v,M6\/v/);
  g.lua(`wipe(NS.frameUsed)`); // (every mod here has a vendor test, so the open vendor lifted them all)
  assert.strictEqual(g.lua(`return NS.AddonWeight("M1") .. " " .. NS.AddonWeight("M2") .. " " .. (NS.AddonWeight("M4") < 1 and "small" or "big")`), "4 3 small");
});

test("each day starts from the predicted order; an order set today stays; sorting a column changes only the view", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = {
    { addon = "AddonA", title = "A", score = 5, downloads = 900, touched = "2026-12-01" },
    { addon = "AddonB", title = "B", score = 40, downloads = 10, touched = "2026-12-13" },
    { addon = "AddonC", title = "C", score = 12 },
    { addon = "AddonD", title = "D" },
  }, tasks = {} }` });
  g.lua(`function order() return table.concat(NS.PrioAddons(), ",") end
    function shown() return table.concat(NS.PrioView(), ",") end
    ModTodoDB.prio = { order = { "AddonD", "AddonA", "AddonC", "AddonB" }, at = 1, day = "2000-01-01" }`);
  g.lua(`NS.ShowPriority("daily")`);
  assert.strictEqual(g.lua(`return order()`), "AddonB,AddonC,AddonA,AddonD", "highest score first; no score after");
  assert.strictEqual(g.lua(`return NS.PrioViewKey()`), "order asc", "it opens in your own order");
  assert.strictEqual(g.lua(`return tostring(NS.PrioApply():IsShown())`), "false", "the view matches your order");
  // you move A to the top; opening again today keeps your order
  g.lua(`NS.MoveAddon("AddonA", -1); NS.MoveAddon("AddonA", -1); NS.ShowPriority("manual")`);
  assert.strictEqual(g.lua(`return order()`), "AddonA,AddonB,AddonC,AddonD");
  assert.strictEqual(g.lua(`return shown()`), "AddonA,AddonB,AddonC,AddonD", "reopened, it shows your order");
  assert.strictEqual(g.lua(`return tostring(NS.PrioApply():IsShown())`), "false", "so there is nothing to replace");
  // a column header sorts the view only: score, highest first; no score at the end
  g.lua(`NS.PrioHeads()[4].scripts.OnClick()`);
  assert.strictEqual(g.lua(`return shown() .. " | " .. order()`), "AddonB,AddonC,AddonA,AddonD | AddonA,AddonB,AddonC,AddonD");
  g.lua(`NS.PrioHeads()[2].scripts.OnClick(); NS.PrioHeads()[2].scripts.OnClick()`); // by name, Z to A
  assert.match(g.lua(`return tostring(NS.PrioApply():IsShown()) .. " " .. NS.PrioApplyTip()`), /^true .*sorted by Mod/);
  assert.strictEqual(g.lua(`return shown()`), "AddonD,AddonC,AddonB,AddonA");
  g.lua(`NS.PrioApply().scripts.OnClick()`);
  assert.strictEqual(g.lua(`return order() .. " " .. NS.PrioViewKey()`), "AddonD,AddonC,AddonB,AddonA order asc", "Replace my order copies it");
});

test("without predictions the day keeps your last order", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = { { addon = "AddonA", title = "A" }, { addon = "AddonB", title = "B" } }, tasks = {} }` });
  g.lua(`ModTodoDB.prio = { order = { "AddonB", "AddonA" }, at = 1, day = "2000-01-01" }; NS.ShowPriority("daily")`);
  assert.strictEqual(g.lua(`return table.concat(NS.PrioAddons(), ",")`), "AddonB,AddonA");
});

const day = (n) => `date("%Y-%m-%d", time() - ${n} * 86400)`;
// One mod per next step, and someone else's addon.
const STEPS = (extra = "") => `ModTodoTasks = { generated = 1, ${extra} mods = {
    { addon = "Fix", title = "Fix", score = 50, pending = true, touched = ${day(0)} },
    { addon = "Test", title = "Test", score = 40, pending = true, touched = ${day(40)} },
    { addon = "Ship", title = "Ship", score = 30, pending = true, why = "quick win", touched = ${day(1)} },
    { addon = "Cold", title = "Cold", score = 20, pending = false, touched = ${day(20)} },
    { addon = "Rest", title = "Rest", score = 10, pending = false, touched = ${day(3)} } },
    backlog = { { addon = "Cold", name = "cold idea", at = 5 }, { addon = "Rest", name = "rest idea", at = 1 } },
    tasks = {
      { id = "Fix/1.retest", addon = "Fix", step = "1.retest", rev = "r", added = 1, text = "x" },
      { id = "Fix/2", addon = "Fix", step = "2", rev = "r", added = 1, text = "x" },
      { id = "Test/1", addon = "Test", step = "1", rev = "r", added = 1, text = "x", tier = "release" },
      { id = "Test/2", addon = "Test", step = "2", rev = "r", added = 1, text = "x" },
      { id = "Ship/1", addon = "Ship", step = "1", rev = "r", added = 1, text = "x" },
      { id = "Cold/1", addon = "Cold", step = "1", rev = "r", added = 1, text = "x" },
      { id = "Rest/1", addon = "Rest", step = "1", rev = "r", added = 1, text = "x" },
      { id = "Theirs/1", addon = "Theirs", step = "1", rev = "r", added = 1, text = "x" } } }`;
const HELP = `for _, a in ipairs({ "Fix", "Test", "Ship", "Cold", "Rest", "Theirs" }) do wow.loaded[a] = true end
    function order() return table.concat((NS.PrioMine()), ",") end
    function steps() local t, info = {}, NS.ModInfo() for _, a in ipairs((NS.PrioMine())) do t[#t + 1] = a .. ":" .. NS.NextStep(info[a]).key end return table.concat(t, " ") end
    function offered() local t = {} for _, c in ipairs(NS.Candidates(NS.Snapshot("x"))) do t[#t + 1] = c.task.id end table.sort(t) return table.concat(t, " ") end
    NS.ShowPriority("manual")`;
const stepped = (extra) => { const g = load({ tasks: STEPS(extra) }); g.lua(HELP); return g; };

test("each mod has one next step, and only its tests are offered", () => {
  const g = stepped();
  assert.strictEqual(g.lua(`return steps()`), "Fix:fix Test:test Ship:ship Cold:fresh Rest:rest", "someone else's addon isn't listed");
  assert.strictEqual(g.lua(`return offered()`), "Cold/1 Fix/1.retest Test/1 Theirs/1", "old tests stay quiet");
  assert.match(g.lua(`return NS.PrioRows()[2].cells[3]:GetText()`), /Test to ship.*1 test/);
  assert.match(g.lua(`return NS.PrioRows()[3].cells[5]:GetText()`), /quick win/);
  // answering moves it along: the blocking test passes, so it can ship; a failed test means fix
  g.lua(`for _, t in ipairs(NS.Tasks()) do if t.id == "Test/1" then NS.State(t).status = "passed" elseif t.id == "Ship/1" then NS.State(t).status = "failed" end end
    ModTodoTasks.mods[5].page = "2 screenshots"`);
  assert.strictEqual(g.lua(`return steps()`), "Fix:fix Test:ship Ship:fix Cold:fresh Rest:page");
});

test("quiet tests: a raised level still comes; the Testing tab shows them as later, and a click gets one", () => {
  const g = stepped();
  g.lua(`function fit(id) for _, r in ipairs(NS.TestRows()) do if r.task.id == id then return r.fitText end end end`);
  assert.match(g.lua(`return fit("Rest/1")`), /later/);
  g.lua(`for _, t in ipairs(NS.Tasks()) do if t.id == "Rest/1" then NS.SetLevel(t, "task", 2) end end`);
  assert.match(g.lua(`return offered()`), /Rest\/1/);
  assert.strictEqual(g.lua(`for _, t in ipairs(NS.Tasks()) do if t.id == "Ship/1" then return tostring((NS.OfferTask(t))) end end`), "true");
});

test("without a board nothing is quiet, and an unreleased feature is what waits", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = { { addon = "A", title = "A" }, { addon = "B", title = "B" } },
    features = { { addon = "B", name = "x", status = "beta", at = 1 } },
    tasks = { { id = "A/1", addon = "A", step = "1", rev = "r", added = 1, text = "x" }, { id = "B/1", addon = "B", step = "1", rev = "r", added = 1, text = "x" } } }` });
  g.lua(HELP + ` wow.loaded.A = true; wow.loaded.B = true`);
  assert.strictEqual(g.lua(`return steps() .. " | " .. offered()`), "A:fresh B:ship | A/1 B/1");
});

test("the steps are a table to edit: a new row with its own rule takes its mods", () => {
  const g = stepped();
  g.lua(`table.insert(NS.NEXT_STEPS, 1, { key = "popular", title = "Ship first", color = "55ff55", has = function(m) return m.pending and m.score >= 40 end })`);
  assert.strictEqual(g.lua(`return steps()`), "Fix:popular Test:popular Ship:ship Cold:fresh Rest:rest");
});

test("the window keeps its size and scrolls with many mods", () => {
  const mods = Array.from({ length: 45 }, (_, i) => `{ addon = "M${i}", title = "M${i}" }`).join(",");
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = { ${mods} }, tasks = {} }` });
  g.lua(`NS.ShowPriority("manual")`);
  assert.ok(g.lua(`return NS.PriorityFrame():GetHeight()`) < 500);
  assert.strictEqual(g.lua(`return #NS.PrioRows()`), "45");
});

test("dragging and the arrows reorder; the correction outlives the day and fades", () => {
  const g = stepped();
  g.lua(`local win = NS.PriorityFrame()
    for _, f in ipairs({ win.scroll, win.content }) do f.GetTop = function() return 400 end; f.GetBottom = function() return 64 end; f.GetEffectiveScale = function() return 1 end end
    UIParent.GetEffectiveScale = function() return 1 end
    win.scroll.GetVerticalScroll = function() return 0 end; win.scroll.GetVerticalScrollRange = function() return 0 end
    over = true; win.IsMouseOver = function() return over end
    local made = {}; local create = CreateFrame
    CreateFrame = function(...) local f = create(...); made[#made + 1] = f; return f end
    function dragTo(i, y)
      local row = NS.PrioRows()[i]
      GetCursorPosition = function() return 10, 400 - y end
      row.scripts.OnDragStart(row)
      for _, f in ipairs(made) do if f.scripts.OnUpdate then ghost = f end end
      ghost.scripts.OnUpdate(ghost, 0.01); row.scripts.OnDragStop(row)
    end
    dragTo(5, 26)`); // Rest to just under the first line
  assert.strictEqual(g.lua(`return order() .. " " .. NS.PrioViewKey()`), "Fix,Rest,Test,Ship,Cold order asc");
  assert.strictEqual(g.lua(`return NS.Nudge("Rest") == 35 and "35" or "no"`), "35", "between 50 and 40, from 10");
  g.lua(`over = false; dragTo(1, 70)`);
  assert.strictEqual(g.lua(`return order()`), "Fix,Rest,Test,Ship,Cold", "let go outside the window: nothing moves");
  g.lua(`over = true; dragTo(1, 50)`);
  assert.strictEqual(g.lua(`return order()`), "Rest,Fix,Test,Ship,Cold");
  g.lua(`local r = NS.PrioRows()[5]; r.down.scripts.OnClick(r.down); r = NS.PrioRows()[5]; r.up.scripts.OnClick(r.up)`);
  assert.strictEqual(g.lua(`return order()`), "Rest,Fix,Test,Cold,Ship", "no further down than last; up one");
  // the next day starts from the scores with what's left of your corrections
  g.lua(`ModTodoDB.prioNudge = { Rest = { by = 35, t = time() - 7 * 86400 } }; ModTodoDB.prio.day = "2000-01-01"; NS.ShowPriority("manual")`);
  assert.strictEqual(g.lua(`return order() .. " " .. NS.Nudge("Rest")`), "Fix,Test,Ship,Rest,Cold 17.5");
  g.lua(`ModTodoDB.prioNudge.Rest.t = time() - 90 * 86400`);
  assert.strictEqual(g.lua(`return NS.Nudge("Rest") .. " " .. tostring(ModTodoDB.prioNudge.Rest)`), "0 nil", "faded away");
});

test("a new kind of score starts the order again, even on the same day", () => {
  const g = stepped();
  g.lua(`NS.PlaceMod("Rest", 1); ModTodoDB.prioNudge = nil; NS.ShowPriority("manual")`);
  assert.match(g.lua(`return order()`), /^Rest,/, "today's order stays");
  g.lua(`ModTodoTasks.scored = "board"; NS.ShowPriority("manual")`);
  assert.match(g.lua(`return order()`), /^Fix,Test,/);
});

test("right-click ticks lists: old tests now, out of Testing or Backlog; one always stays; automatic undoes it", () => {
  const g = stepped();
  g.lua(`local r = NS.PrioRows()[5]; r.scripts.OnMouseUp(r, "RightButton")
    function item(text) for _, i in ipairs(wow.menu) do if i.text == text then return i end end end
    function ideas() local t = {} for _, b in ipairs(NS.BacklogRows(NS.SortKeys("backlog"))) do t[#t + 1] = b.addon end return table.concat(t, ",") end`);
  assert.strictEqual(g.lua(`return wow.menu[1].text .. " " .. tostring(item("Show in Testing").checked) .. " " .. tostring(item("Offer its old tests now").checked)`), "Rest true false");
  assert.strictEqual(g.lua(`return ideas()`), "Cold,Rest", "the mod you haven't touched longest first");
  g.lua(`item("Offer its old tests now").func()`);
  assert.match(g.lua(`return offered()`), /Rest\/1/);
  assert.match(g.lua(`return NS.PrioRows()[5].cells[2]:GetText()`), /\*/, "marked as your choice");
  g.lua(`NS.ToggleList("Rest", "testing"); NS.ToggleList("Rest", "backlog")`);
  assert.strictEqual(g.lua(`return ideas() .. " " .. tostring(NS.ToggleList("Rest", "old")) .. " " .. offered()`), "Cold false Cold/1 Fix/1.retest Test/1 Theirs/1", "out of Testing: not offered");
  g.lua(`NS.ListMenu("Rest"); item("Automatic").func()`);
  assert.strictEqual(g.lua(`return ideas() .. " " .. tostring(ModTodoDB.prioGroups.Rest)`), "Cold,Rest nil");
});

test("groups.json sets a mod's lists; your pick in game wins until the file says the same", () => {
  const g = stepped('groups = { Rest = { "testing", "old" }, Ship = { "gone" } },');
  g.lua(`function lists(a) return table.concat((NS.ListsOf(a)), ",") end`);
  assert.strictEqual(g.lua(`return lists("Rest") .. " " .. lists("Ship") .. " " .. lists("Cold")`), "testing,old testing,backlog testing,backlog,old", "a list that no longer exists is ignored");
  g.lua(`NS.SetLists("Rest", { "backlog" })`);
  assert.strictEqual(g.lua(`return lists("Rest")`), "backlog");
  g.lua(`NS.SetLists("Rest", nil)`);
  assert.strictEqual(g.lua(`return lists("Rest")`), "testing,backlog", "automatic beats the file too");
  g.lua(`NS.SetLists("Fix", { "testing" }); ModTodoDB.prioGroups.Cold = { keys = { "dev", "debt" }, t = 1 }; ModTodoTasks.groups = { Fix = { "testing" } }`);
  assert.strictEqual(g.lua(`return lists("Fix") .. " " .. lists("Cold") .. " " .. tostring(ModTodoDB.prioGroups.Fix) .. tostring(ModTodoDB.prioGroups.Cold)`), "testing testing,backlog,old nilnil", "the file caught up, and a pick from an old version is dropped");
});

test("the tabs are one window: each opens where the last one was", () => {
  const g = stepped();
  g.lua(`local f = NS.PriorityFrame(); f.GetLeft = function() return 111 end; f.GetTop = function() return 222 end
    function open() return (NS.PriorityShown() and "P" or "") .. (NS.TestsShown() and "T" or "") .. (NS.FeaturesShown() and "F" or "") end
    f.tabs[2].scripts.OnClick()`);
  assert.strictEqual(g.lua(`return #NS.PriorityFrame().tabs .. " " .. open()`), "5 T");
  g.lua(`local t = NS.TestsWindow(); t.tabs[3].scripts.OnClick()`);
  assert.strictEqual(g.lua(`return open() .. " " .. NS.FeaturesFrame().tabNow()`), "F backlog");
  g.lua(`NS.FeaturesFrame().tabs[1].scripts.OnClick()`);
  assert.strictEqual(g.lua(`return open()`), "P");
});
