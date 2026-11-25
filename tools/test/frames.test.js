// A window counts as open only while it is: a lost close event can't leave "mailbox open" behind.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

function game() {
  const g = load();
  g.lua(`MailFrame = { shown = false, IsShown = function(self) return self.shown end }
    function frames() return NS.Snapshot("x").frames or "" end`);
  return g;
}
const frames = (g) => g.lua(`local f = NS.Snapshot("x").frames; return type(f) == "table" and table.concat(f, ",") or tostring(f or "")`);

test("the mailbox closing without MAIL_CLOSED still counts as closed", () => {
  const g = game();
  g.lua(`MailFrame.shown = true; fire("MAIL_SHOW")`);
  assert.match(frames(g), /mail/);
  g.lua(`MailFrame.shown = false`); // walked away; no MAIL_CLOSED
  assert.doesNotMatch(frames(g), /mail/);
});

test("a replaced mail window (never shown) expires after 10 minutes", () => {
  const g = game();
  g.lua(`fire("MAIL_SHOW")`);
  assert.match(frames(g), /mail/);
  g.lua(`wow.now = wow.now + 601`);
  assert.doesNotMatch(frames(g), /mail/);
});

test("a loading screen closes every window", () => {
  const g = game();
  g.lua(`MailFrame.shown = true; fire("MAIL_SHOW"); fire("PLAYER_ENTERING_WORLD", false, false)`);
  assert.doesNotMatch(frames(g), /mail/);
});
