// The popup panel: which answers each row offers, notes, closing and combat.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `SideQuestTasks = { generated = 1764000000, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1764000000, text = "manual" },
  { id = "A/2", addon = "AddonA", step = "2", rev = "r1", added = 1764000001, text = "proven", proof = { sv = "AddonADB", step = "acc-x" } },
} }`;

function popped() {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; wow.now = 5000
    function advance(s) wow.now = wow.now + s; for _, t in ipairs(wow.timers) do if not t.done and t.at <= wow.now then t.done = true; t.fn() end end end
    function row(i) return NS.panelRows[i] end
    NS.Pop("manual")`);
  return g;
}

module.exports = { popped };

test("a manual task offers Passed, a self-confirming one offers Did it", () => {
  const g = popped();
  assert.strictEqual(g.lua(`return tostring(row(1).buttons.passed:IsShown()) .. tostring(row(1).buttons.did:IsShown())`), "truefalse");
  assert.strictEqual(g.lua(`return tostring(row(2).buttons.passed:IsShown()) .. tostring(row(2).buttons.did:IsShown())`), "falsetrue");
  assert.strictEqual(g.lua(`return tostring(row(1).buttons.failed:IsShown()) .. tostring(row(2).buttons.failed:IsShown())`), "truetrue");
});

test("Failed needs a note; answering everything closes the panel and learns", () => {
  const g = popped();
  g.lua(`row(1).buttons.failed:Click()`);
  assert.strictEqual(g.lua(`return tostring(row(1).edit:IsShown())`), "true");
  g.lua(`row(1).edit:GetScript("OnEnterPressed")(row(1).edit)`); // empty: ignored
  assert.strictEqual(g.lua(`return tostring(NS.popup.answers["A/1"])`), "nil");
  g.lua(`row(1).edit:SetText("  nothing happened "); row(1).edit:GetScript("OnEnterPressed")(row(1).edit)`);
  g.lua(`row(2).buttons.did:Click(); advance(2)`);
  const out = g.lua(`local r = SideQuestDB.results
    return table.concat({ r[1].answer, r[1].note, r[2].answer, tostring(r[2].proven), tostring(NS.popup), tostring(SideQuestDB.learn.rest ~= nil) }, ",")`);
  assert.strictEqual(out, "failed,nothing happened,did,false,nil,true");
});

test("the X counts what's left as Bad time; combat hides, quiet brings it back", () => {
  const g = popped();
  g.lua(`fire("PLAYER_REGEN_DISABLED"); wow.combat = true`);
  assert.strictEqual(g.lua(`return tostring(SideQuestPanel:IsShown())`), "false");
  g.lua(`wow.combat = false; fire("PLAYER_REGEN_ENABLED"); advance(25); wow.ticker.fn()`);
  assert.strictEqual(g.lua(`return tostring(SideQuestPanel:IsShown())`), "true");
  g.lua(`row(1).buttons.passed:Click()`);
  const out = g.lua(`SideQuestPanel.close:Click(); local r = SideQuestDB.results
    return r[#r].id .. " " .. r[#r].answer .. " " .. tostring(NS.popup)`);
  assert.strictEqual(out, "A/2 bad nil");
});
