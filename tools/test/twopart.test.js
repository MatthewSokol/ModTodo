// Two-part tasks: do it now ("Done"), check it after the next /reload, or a fresh login.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `ModTodoTasks = { generated = 1, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1, text = "Set it, reload whenever", check = "After a reload it's still set", after = "reload", needs = { frame = "mail" } },
  { id = "A/2", addon = "AddonA", step = "2", rev = "r1", added = 2, text = "Mark it, then log another character", check = "On the other character it's marked", after = "login",
    proof = { sv = "AddonADB", step = "acc-x" } },
} }`;

function game() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.now = 5000
    function reload(fresh) fire("ADDON_LOADED", "ModTodo"); fire("PLAYER_ENTERING_WORLD", fresh and true or false, not fresh) end
    function task(i) return NS.Tasks()[i] end
    function row(i) return NS.panelRows[i] end
    function shown(i, k) return tostring(row(i).buttons[k]:IsShown()) end
    fire("PLAYER_ENTERING_WORLD", true, false)`);
  return g;
}

test("part 1 offers Done, without needing a reload, and part 2 waits for the next reload", () => {
  const g = game();
  g.lua(`fire("MAIL_SHOW"); NS.Pop("manual")`);
  assert.strictEqual(g.lua(`return row(1).head:GetText() .. " | " .. row(1).text:GetText()`), "AddonA 1  |cffffcc00SETUP|r (1 of 2)  |cffaaaaaa~3 min|r | Set it, reload whenever");
  assert.strictEqual(g.lua(`return shown(1, "started") .. shown(1, "passed") .. shown(1, "but") .. shown(1, "failed") .. shown(2, "did")`), "truefalsefalsetruefalse",
    "part 1: Done and Failed, no Passed; a proof proves part 2, so no Did it yet");
  g.lua(`row(1).buttons.started:Click()`);
  assert.match(g.lua(`return row(1).done:GetText()`), /check: after your next \/reload/);
  assert.strictEqual(g.lua(`return select(2, NS.Offerable(task(1), NS.Snapshot("x")))`), "check: after your next /reload");
  g.lua(`reload(false)`);
  assert.strictEqual(g.lua(`return NS.Part(task(1)) .. " " .. NS.TaskText(task(1))`), "b After a reload it's still set");
  assert.strictEqual(g.lua(`return tostring((NS.Fits(task(1), NS.Snapshot("x"))))`), "true", "part 2 has its own needs: none, so no mailbox");
});

test("an after-login check ignores a /reload and comes after a fresh login", () => {
  const g = game();
  g.lua(`NS.Answer(task(2), "started")`);
  g.lua(`reload(false)`);
  assert.strictEqual(g.lua(`return NS.Part(task(2))`), "wait");
  g.lua(`reload(true)`);
  assert.strictEqual(g.lua(`return NS.Part(task(2))`), "b");
  g.lua(`NS.popup = nil; NS.Pop("manual")`);
  assert.strictEqual(g.lua(`return shown(1, "did") .. shown(1, "started") .. row(1).head:GetText()`), "truefalseAddonA 2  |cff66ccffVALIDATION|r (2 of 2)  |cffaaaaaa~1 min|r");
  const r = g.lua(`local r = ModTodoDB.results[1] return r.answer .. " " .. r.id`);
  assert.strictEqual(r, "started A/2");
});

test("at the next reload, ready checks pop up first (P0), and part 1 says what it waits for", () => {
  const g = game();
  g.lua(`fire("MAIL_SHOW"); NS.Pop("manual")`);
  assert.match(g.lua(`return row(1).needs:GetText()`), /then check: after your next \/reload/);
  g.lua(`row(1).buttons.started:Click(); NS.PopupDone(); NS.panelRows[1]:Hide()`);
  g.lua(`reload(false); wow.now = wow.now + 31; wow.ticker.fn()`);
  assert.strictEqual(g.lua(`return NS.popup.trigger .. " " .. NS.popup.tasks[1].id .. " " .. #NS.popup.tasks`), "check A/1 1");
  assert.strictEqual(g.lua(`return NS.PanelTitle("check", 1)`), "Ready to check: 1 test from before");
  assert.match(g.lua(`return NS.PanelTitleText()`), /from before  |cffaaaaaa~1 min/, "the title adds up the time");
});

test("a check for a different character waits through a relog on the same one", () => {
  const g = load({ tasks: `ModTodoTasks = { generated = 1, tasks = {
    { id = "A/3", addon = "AddonA", step = "3", rev = "r1", added = 1, text = "Mark it", check = "It's marked here too", after = "other" } } }` });
  g.lua(`wow.loaded.AddonA = true
    function reload(fresh) fire("ADDON_LOADED", "ModTodo"); fire("PLAYER_ENTERING_WORLD", fresh and true or false, not fresh) end
    fire("PLAYER_ENTERING_WORLD", true, false); NS.Answer(NS.Tasks()[1], "started")`);
  assert.strictEqual(g.lua(`return select(2, NS.Offerable(NS.Tasks()[1], NS.Snapshot("x")))`), "check: log into a different character");
  g.lua(`reload(true)`);
  assert.strictEqual(g.lua(`return NS.Part(NS.Tasks()[1])`), "wait", "same character");
  g.lua(`wow.guid = "Player-1-00000002"; reload(true)`);
  assert.strictEqual(g.lua(`return NS.Part(NS.Tasks()[1])`), "b");
  assert.doesNotMatch(g.lua(`local r = ModTodoDB.results[1] local t = {} for k in pairs(r) do t[#t+1] = k end return table.concat(t, ",")`), /char|guid/i,
    "the character never reaches the results");
});
