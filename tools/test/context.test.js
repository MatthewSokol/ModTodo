// The snapshot knows when you play, who you're with (counts only) and what you've been doing.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./lua.js");

const snap = (g, field) => g.lua(`return tostring(NS.Snapshot("x").${field})`);

test("time of day and weekend come from the local clock", () => {
  const g = load();
  g.lua(`wow.hour = 8; wow.wday = 2`);
  assert.strictEqual(snap(g, "part"), "morning");
  assert.strictEqual(snap(g, "weekend"), "false");
  g.lua(`wow.hour = 23; wow.wday = 6`);
  assert.strictEqual(snap(g, "part"), "night");
  assert.strictEqual(snap(g, "weekend"), "true");
  assert.strictEqual(g.lua(`return NS.DayPart(14) .. " " .. NS.DayPart(19) .. " " .. NS.DayPart(3)`), "afternoon evening night");
});

test("company: solo, strangers, or friends and guildies (as counts, never names)", () => {
  const g = load();
  assert.strictEqual(snap(g, "company"), "solo");
  g.lua(`wow.group = true; wow.mates = { {}, {} }`);
  assert.strictEqual(snap(g, "company"), "pug");
  g.lua(`wow.mates = { { guild = true }, { friend = true }, {} }`);
  assert.strictEqual(snap(g, "company"), "friends");
  assert.strictEqual(g.lua(`local c = NS.Snapshot("x"); return c.guildies .. " " .. c.friends`), "1 1");
});

test("doing: dungeon, questing or farming from the game's own events", () => {
  const g = load();
  assert.strictEqual(snap(g, "doing"), "nil");
  g.lua(`for i = 1, 4 do fire("LOOT_OPENED") end`);
  assert.strictEqual(snap(g, "doing"), "farming");
  g.lua(`fire("QUEST_TURNED_IN")`);
  assert.strictEqual(snap(g, "doing"), "questing", "quests win over the looting that comes with them");
  g.lua(`wow.now = wow.now + 301`);
  assert.strictEqual(snap(g, "doing"), "nil", "five quiet minutes and it's forgotten");
  g.lua(`wow.instance = "party"`);
  assert.strictEqual(snap(g, "doing"), "dungeon");
});
