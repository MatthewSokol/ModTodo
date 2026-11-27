// The popup panel: which answers each row offers, notes, closing and combat.
const test = require("node:test");
const assert = require("node:assert");
const { popped } = require("./popped.js");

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
  const out = g.lua(`local r = ModTodoDB.results
    return table.concat({ r[1].answer, r[1].note, r[2].answer, tostring(r[2].proven), tostring(NS.popup), tostring(ModTodoDB.learn.rest ~= nil) }, ",")`);
  assert.strictEqual(out, "failed,nothing happened,did,false,nil,true");
});

test("the X counts what's left as Bad time; combat hides, quiet brings it back", () => {
  const g = popped();
  g.lua(`fire("PLAYER_REGEN_DISABLED"); wow.combat = true`);
  assert.strictEqual(g.lua(`return tostring(ModTodoPanel:IsShown())`), "false");
  g.lua(`wow.combat = false; fire("PLAYER_REGEN_ENABLED"); advance(25); wow.ticker.fn()`);
  assert.strictEqual(g.lua(`return tostring(ModTodoPanel:IsShown())`), "true");
  g.lua(`row(1).buttons.passed:Click()`);
  const out = g.lua(`ModTodoPanel.close:Click(); local r = ModTodoDB.results
    return r[#r].id .. " " .. r[#r].answer .. " " .. tostring(NS.popup)`);
  assert.strictEqual(out, "A/2 bad nil");
});

test("Passed, but: the step passes, and the note about what else misbehaved is required", () => {
  const g = popped();
  assert.strictEqual(g.lua(`return row(1).buttons.but:GetText() .. "|" .. row(2).buttons.but:GetText()`), "Passed, but...|Did it, but...");
  g.lua(`row(1).buttons.but:Click(); row(1).edit:GetScript("OnEnterPressed")(row(1).edit)`); // empty: ignored
  assert.strictEqual(g.lua(`return tostring(NS.popup.answers["A/1"])`), "nil");
  g.lua(`row(1).edit:SetText("the tooltip flickered"); row(1).edit:GetScript("OnEnterPressed")(row(1).edit)`);
  const out = g.lua(`local r = ModTodoDB.results[#ModTodoDB.results]
    return table.concat({ r.answer, r.note, tostring(NS.State(NS.popup.tasks[1]).status), row(1).done:GetText() }, ",")`);
  assert.strictEqual(out, "but,the tooltip flickered,done,|cff55ff55Passed|r|cffffcc00, but|r");
});
