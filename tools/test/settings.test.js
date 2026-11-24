// The settings and export windows.
const test = require("node:test");
const assert = require("node:assert");
const { popped } = require("./panel.test.js");

test("settings and export windows open", () => {
  const g = popped();
  g.lua(`row(1).buttons.passed:Click(); SlashCmdList.SIDEQUEST("options"); SlashCmdList.SIDEQUEST("export")`);
  const text = g.lua(`return NS.ExportText()`);
  assert.match(text, /AddonA ; 1 ; passed/);
  assert.strictEqual(g.lua(`return tostring(SideQuestSettings:IsShown()) .. tostring(SideQuestExport:IsShown())`), "truetrue");
});
