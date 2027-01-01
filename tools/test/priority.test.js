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
  // a column header sorts the view only: downloads, most first
  g.lua(`NS.PrioHeads()[4].scripts.OnClick()`);
  assert.strictEqual(g.lua(`return shown() .. " | " .. order()`), "AddonA,AddonB,AddonC,AddonD | AddonA,AddonB,AddonC,AddonD");
  g.lua(`NS.PrioHeads()[5].scripts.OnClick()`); // last touched, newest first; none at the end
  assert.match(g.lua(`return tostring(NS.PrioApply():IsShown()) .. " " .. NS.PrioApplyTip()`), /^true .*sorted by Last touched/);
  assert.strictEqual(g.lua(`return shown()`), "AddonB,AddonA,AddonC,AddonD");
  g.lua(`NS.PrioApply().scripts.OnClick()`);
  assert.strictEqual(g.lua(`return order() .. " " .. NS.PrioViewKey()`), "AddonB,AddonA,AddonC,AddonD order asc", "Replace my order copies it");
});

test("without predictions the day keeps your last order", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = { { addon = "AddonA", title = "A" }, { addon = "AddonB", title = "B" } }, tasks = {} }` });
  g.lua(`ModTodoDB.prio = { order = { "AddonB", "AddonA" }, at = 1, day = "2000-01-01" }; NS.ShowPriority("daily")`);
  assert.strictEqual(g.lua(`return table.concat(NS.PrioAddons(), ",")`), "AddonB,AddonA");
});

test("mods sit in groups that fold, and the arrows move a mod within its group", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = {
    { addon = "Dev1", title = "Dev1" }, { addon = "Debt1", title = "Debt1" }, { addon = "Dev2", title = "Dev2" },
    { addon = "Debt2", title = "Debt2" }, { addon = "Clear", title = "Clear" }, { addon = "New", title = "New" } },
    features = {
      { addon = "Dev1", name = "a", status = "released", at = 1 }, { addon = "Dev1", name = "b", status = "indev", at = 1 },
      { addon = "Dev2", name = "c", status = "beta", at = 1 }, { addon = "Debt1", name = "d", status = "released", at = 1 },
      { addon = "Debt2", name = "e", status = "released", at = 1 }, { addon = "Clear", name = "f", status = "released", at = 1 } },
    tasks = {
      { id = "Debt1/1", addon = "Debt1", step = "1", rev = "r", added = 1, text = "x" },
      { id = "Debt2/1", addon = "Debt2", step = "1", rev = "r", added = 1, text = "x" },
      { id = "Theirs/1", addon = "Theirs", step = "1", rev = "r", added = 1, text = "x" } } }` });
  g.lua(`ModTodoDB.prio = { order = { "Dev1", "Debt1", "Dev2", "Debt2", "Clear", "New", "Theirs" }, at = 1, day = "2000-01-01" }
    function groups() local t = {} for _, e in ipairs(NS.PrioGroups()) do
      t[#t + 1] = e.key .. (e.folded and "-" or "+") .. e.tests .. ":" .. table.concat(e.mods, ",") end return table.concat(t, " ") end
    function order() return table.concat(NS.PrioAddons(), ",") end
    function visible() local n = 0 for _, r in ipairs(NS.PrioRows()) do if r:IsShown() then n = n + 1 end end return n end
    NS.ShowPriority("manual")`);
  assert.strictEqual(g.lua(`return groups()`), "dev+0:Dev1,Dev2,New debt+2:Debt1,Debt2 clear-0:Clear others-1:Theirs");
  assert.strictEqual(g.lua(`return visible()`), "5", "folded groups show only their heading");
  g.lua(`NS.PrioHeadings()[1].scripts.OnClick(NS.PrioHeadings()[1])`);
  assert.strictEqual(g.lua(`return visible()`), "2");
  assert.strictEqual(g.lua(`return tostring(ModTodoDB.prioFold.dev)`), "true", "remembered");
  g.lua(`NS.PrioHeadings()[1].scripts.OnClick(NS.PrioHeadings()[1])`);
  assert.strictEqual(g.lua(`return visible()`), "5");
  // Dev2 goes up past Dev1, not just past the Testing debt mod between them
  assert.strictEqual(g.lua(`return tostring(NS.MoveInGroup("Dev2", -1)) .. " " .. order()`), "true Dev2,Dev1,Debt1,Debt2,Clear,New,Theirs");
  assert.strictEqual(g.lua(`return tostring(NS.MoveInGroup("Dev2", -1))`), "false", "already first in its group");
  assert.strictEqual(g.lua(`return tostring(NS.MoveInGroup("Dev1", 1)) .. " " .. order()`), "true Dev2,Debt1,Debt2,Clear,New,Dev1,Theirs");
  assert.strictEqual(g.lua(`return tostring(NS.MoveInGroup("Theirs", 1))`), "false");
});

test("the priority window stops growing and scrolls with many mods", () => {
  const mods = Array.from({ length: 45 }, (_, i) => `{ addon = "M${i}", title = "M${i}" }`).join(",");
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = { ${mods} }, tasks = {} }` });
  g.lua(`NS.ShowPriority("manual")`);
  assert.ok(g.lua(`return NS.PriorityFrame():GetHeight()`) < 500);
  assert.strictEqual(g.lua(`return #NS.PrioRows()`), "45");
});

test("the groups are a table to edit: a new row with its own rule takes its mods", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, mods = {
    { addon = "Big", title = "Big", score = 1, downloads = 90 }, { addon = "Small", title = "Small", score = 1, downloads = 3 } }, tasks = {} }` });
  g.lua(`table.insert(NS.PRIO_GROUPS, 1, { key = "popular", title = "Popular", tip = "x", has = function(m) return (m.downloads or 0) >= 50 end })
    NS.ShowPriority("manual")`);
  assert.strictEqual(g.lua(`local t = {} for _, e in ipairs(NS.PrioGroups()) do t[#t + 1] = e.key .. ":" .. table.concat(e.mods, ",") end return table.concat(t, " ")`), "popular:Big dev:Small");
});

const GROUPED = (extra = "") => `ModTodoTasks = { generated = 1, ${extra} mods = {
    { addon = "A", title = "A" }, { addon = "B", title = "B" }, { addon = "C", title = "C" }, { addon = "X", title = "X" }, { addon = "Y", title = "Y" } },
    features = { { addon = "X", name = "x", status = "released", at = 1 }, { addon = "Y", name = "y", status = "released", at = 1 } },
    tasks = { { id = "X/1", addon = "X", step = "1", rev = "r", added = 1, text = "x" }, { id = "Y/1", addon = "Y", step = "1", rev = "r", added = 1, text = "y" } } }`;
const SHOW = `ModTodoDB.prio = { order = { "A", "B", "C", "X", "Y" }, at = 1, day = "2000-01-01" }
    function groups() local t = {} for _, e in ipairs(NS.PrioGroups()) do t[#t + 1] = e.key .. ":" .. table.concat(e.mods, ",") end return table.concat(t, " ") end
    function order() return table.concat(NS.PrioAddons(), ",") end
    NS.ShowPriority("manual")`;

test("dragging: reorder inside a group, or drop into another one", () => {
  const g = load({ tasks: GROUPED() });
  g.lua(SHOW);
  assert.strictEqual(g.lua(`return groups()`), "dev:A,B,C debt:X,Y");
  // a real drag of C (line 4) to just under the In development heading, through the row's own scripts
  g.lua(`local win = NS.PriorityFrame()
    for _, f in ipairs({ win.scroll, win.content }) do f.GetTop = function() return 400 end; f.GetBottom = function() return 64 end; f.GetEffectiveScale = function() return 1 end end
    UIParent.GetEffectiveScale = function() return 1 end
    win.scroll.GetVerticalScroll = function() return 0 end; win.scroll.GetVerticalScrollRange = function() return 0 end
    over = true; win.IsMouseOver = function() return over end
    local made = {}; local create = CreateFrame
    CreateFrame = function(...) local f = create(...); made[#made + 1] = f; return f end
    function dragTo(row, y)
      GetCursorPosition = function() return 10, 400 - y end
      row.scripts.OnDragStart(row)
      for _, f in ipairs(made) do if f.scripts.OnUpdate then ghost = f end end
      ghost.scripts.OnUpdate(ghost, 0.01); row.scripts.OnDragStop(row)
    end
    rows = NS.PrioRows()
    dragTo(rows[3], 26)`);
  assert.strictEqual(g.lua(`return order() .. " " .. NS.PrioViewKey()`), "C,A,B,X,Y order asc");
  g.lua(`over = false; dragTo(rows[1], 70)`);
  assert.strictEqual(g.lua(`return order()`), "C,A,B,X,Y", "let go outside the window: nothing moves");
  // onto another group's heading (line 5): changes its group, keeps its place
  g.lua(`over = true; dragTo(rows[1], 4 * 24 + 5)`);
  assert.strictEqual(g.lua(`return groups() .. " | " .. order()`), "dev:A,B debt:C,X,Y | C,A,B,X,Y");
  assert.strictEqual(g.lua(`local p = ModTodoDB.prioGroups.C; return p.keys[1] .. " " .. p.auto`), "debt dev");
  // between two mods of another group: takes that place too
  assert.strictEqual(g.lua(`return tostring(NS.DropMod("A", "dev", "debt", "X", false)) .. " " .. groups() .. " | " .. order()`), "true dev:B debt:C,X,A,Y | C,B,X,A,Y");
});

test("right-click ticks several groups; a mod keeps at least one; automatic undoes it", () => {
  const g = load({ tasks: GROUPED() });
  g.lua(SHOW);
  g.lua(`local r = NS.PrioRows()[1]; r.scripts.OnMouseUp(r, "RightButton")
    function item(text) for _, i in ipairs(wow.menu) do if i.text == text then return i end end end`);
  assert.strictEqual(g.lua(`return wow.menu[1].text .. " " .. tostring(item("In development").checked) .. " " .. tostring(item("In development").disabled)`), "A true true", "its only group can't be unticked");
  g.lua(`item("Testing debt").func()`);
  assert.strictEqual(g.lua(`return groups()`), "dev:A,B,C debt:A,X,Y", "listed in both");
  assert.match(g.lua(`return NS.PrioRows()[1].cells[2]:GetText()`), /\*/, "marked as your choice");
  g.lua(`NS.ToggleGroup("A", "dev")`);
  assert.strictEqual(g.lua(`return groups() .. " " .. tostring(NS.ToggleGroup("A", "debt"))`), "dev:B,C debt:A,X,Y false");
  g.lua(`NS.GroupMenu("A"); item("Automatic (In development)").func()`);
  assert.strictEqual(g.lua(`return groups() .. " " .. tostring(ModTodoDB.prioGroups.A)`), "dev:A,B,C debt:X,Y nil");
});

test("groups.json places a mod; your pick in game wins until the file says the same", () => {
  const g = load({ tasks: GROUPED('groups = { B = { "debt" }, C = { "gone" } },') });
  g.lua(SHOW);
  assert.strictEqual(g.lua(`return groups()`), "dev:A,C debt:B,X,Y", "a group that no longer exists is ignored");
  g.lua(`NS.SetGroups("B", { "debt", "dev" })`);
  assert.strictEqual(g.lua(`return groups()`), "dev:A,B,C debt:B,X,Y");
  g.lua(`NS.SetGroups("B", nil)`);
  assert.strictEqual(g.lua(`return groups()`), "dev:A,B,C debt:X,Y", "automatic beats the file too");
  g.lua(`NS.SetGroups("A", { "debt" }); ModTodoTasks.groups = { A = { "debt" } }`);
  assert.strictEqual(g.lua(`return groups() .. " " .. tostring(ModTodoDB.prioGroups.A) .. tostring(ModTodoDB.prioGroups.B)`), "dev:B,C debt:A,X,Y nilnil", "the file caught up");
});
