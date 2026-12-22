// The demo tour (/mtd demo) and the Welcome / What's new popup.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const TASKS = `ModTodoTasks = { generated = 1, mods = { { addon = "RealMod", title = "Real Mod", iface = { 16001 } } }, tasks = {
  { id = "RealMod/1", addon = "RealMod", step = "1", rev = "r", added = 100, text = "My own test" },
} }`;

test("the tour swaps in made-up tests, saves nothing, and End tour puts yours back", () => {
  const g = load({ tasks: TASKS });
  g.lua(`ModTodoDB.chatLog = "basic"; ModTodoDB.opts.perPopup = 2; realDB = ModTodoDB`);
  g.lua(`NS.commands.demo.fn("")`);
  assert.strictEqual(g.lua(`return tostring(NS.demo) .. " " .. NS.DemoStepKey() .. " " .. tostring(NS.PanelShown())`), "true popup true");
  assert.strictEqual(g.lua(`return NS.Tasks()[1].addon .. " " .. #NS.Tasks()`), "SampleBags 6");
  assert.strictEqual(g.lua(`return tostring(ModTodoDB ~= realDB) .. " " .. ModTodoDB.opts.perPopup .. " " .. ModTodoDB.chatLog`), "true 2 basic");
  // answering in the tour writes only the throwaway copy and leaves no [MTD] line
  g.lua(`wow.printed = {}; LoggingChat = function() return true end; NS.Answer(NS.popup.tasks[1], "passed")`);
  assert.strictEqual(g.lua(`for _, m in ipairs(wow.printed) do if m:find("%[MTD%]") then return "beacon" end end return "quiet"`), "quiet");
  g.lua(`NS.commands.log.fn("off")`);
  // step through every step: each one prints its lines and shows the tour panel
  for (const key of ["answers", "tests", "features", "priority", "settings", "start"]) {
    g.lua(`NS.commands.demo.fn("next")`);
    assert.strictEqual(g.lua(`return NS.DemoStepKey()`), key);
  }
  assert.strictEqual(g.lua(`return tostring(NS.SettingsFrame():IsShown())`), "false"); // the last step has no frame
  g.lua(`NS.commands.demo.fn("next")`); // Done ends it
  assert.strictEqual(g.lua(`return tostring(NS.demo) .. " " .. tostring(ModTodoDB == realDB) .. " " .. NS.Tasks()[1].id`), "nil true RealMod/1");
  assert.strictEqual(g.lua(`return ModTodoDB.chatLog .. " " .. tostring(next(ModTodoDB.state) == nil)`), "basic true");
});

test("the DEMO marker sits on every frame the tour shows; screenshot mode is dev-only", () => {
  const g = load({ tasks: TASKS });
  g.lua(`NS.commands.demo.fn("features")`);
  assert.strictEqual(g.lua(`return NS.DemoStepKey()`), "features");
  g.lua(`wow.printed = {}; NS.demoShotsAllowed = nil; NS.commands.demo.fn("shots")`);
  assert.match(g.lua(`return wow.printed[#wow.printed]`), /dev builds only/);
  assert.strictEqual(g.lua(`return tostring(NS.demoShots)`), "nil");
  g.lua(`NS.demoShotsAllowed = true; NS.commands.demo.fn("shots")`);
  assert.strictEqual(g.lua(`return tostring(NS.demoShots)`), "true");
});

test("logging out mid-tour, combat, or a real mailbox ends it with your data back", () => {
  for (const ev of [`fire("PLAYER_LOGOUT")`, `wow.combat = true; fire("PLAYER_REGEN_DISABLED")`, `fire("MAIL_SHOW")`]) {
    const g = load({ tasks: TASKS });
    g.lua(`realDB = ModTodoDB; NS.commands.demo.fn("")`);
    g.lua(ev);
    assert.strictEqual(g.lua(`return tostring(NS.demo) .. " " .. tostring(ModTodoDB == realDB) .. " " .. NS.Tasks()[1].id`), "nil true RealMod/1", ev);
  }
});

test("the tour's made-up mods count as loaded, so its tests show how they fit", () => {
  const g = load({ tasks: TASKS });
  g.lua(`NS.commands.demo.fn("tests")`);
  assert.doesNotMatch(g.lua(`local t = {} for _, r in ipairs(NS.TestRows()) do t[#t+1] = r.fitText end return table.concat(t, "|")`), /addon not loaded/);
});

test("no popups of your own while the tour runs", () => {
  const g = load({ tasks: TASKS });
  g.lua(`NS.commands.demo.fn("tests")`);
  g.lua(`NS.Tick()`);
  assert.strictEqual(g.lua(`return tostring(NS.popup)`), "nil");
});

test("Welcome on a fresh install, What's new after an upgrade, nothing once seen", () => {
  const g = load({ tasks: TASKS, whatsnew: true });
  assert.strictEqual(g.lua(`return NS.WhatsNewDue()`), "welcome");
  g.lua(`NS.ShowWhatsNew("welcome"); NS.WhatsNewFrame():Hide(); NS.WhatsNewFrame().scripts.OnHide()`);
  assert.strictEqual(g.lua(`return tostring(NS.WhatsNewDue())`), "nil");
  // an older install: data from before, never saw a version
  g.lua(`ModTodoDB.lastSeenVersion = nil; ModTodoDB.sessions = 40`);
  assert.strictEqual(g.lua(`return NS.WhatsNewDue()`), "whatsnew");
  g.lua(`NS.ShowWhatsNew("whatsnew", "0.0.0")`);
  assert.match(g.lua(`return NS.WhatsNewFrame().title:GetText()`), /What's new in Mod Todo 1\.0\.0/);
  assert.match(g.lua(`return NS.WhatsNewFrame().body:GetText()`), /quiet moments/);
  g.lua(`NS.WhatsNewFrame().scripts.OnHide()`);
  assert.strictEqual(g.lua(`return tostring(NS.WhatsNewDue()) .. " " .. ModTodoDB.lastSeenVersion`), "nil 1.0.0");
  // Take the tour starts the full tour
  g.lua(`NS.ShowWhatsNew("whatsnew"); NS.WhatsNewFrame().tour.scripts.OnClick()`);
  assert.strictEqual(g.lua(`return NS.DemoStepKey()`), "popup");
});

test("versions compare by X.Y.Z only; the self-tests pass", () => {
  const g = load({ tasks: TASKS });
  assert.strictEqual(g.lua(`return tostring(NS.VersionNewer("1.1.0", "v1.0.9-3-gabc")) .. tostring(NS.VersionNewer("1.0.0", "v1.0.0-3-gabc")) .. tostring(NS.VersionNewer("0.1.0", "abc1234"))`),
    "truefalsetrue");
  g.lua(`wow.printed = {}; NS.commands.test.fn("")`);
  assert.doesNotMatch(g.lua(`return table.concat(wow.printed, "\\n")`), /FAIL/i);
});
