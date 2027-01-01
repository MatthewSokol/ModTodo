// The desktop tools: queue -> Tasks.lua -> the game sees it; SavedVariables -> harvest.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const TOOLS = path.join(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "modtodo-"));
const wow = path.join(tmp, "wow");
const addonDir = path.join(wow, "_forever_", "Interface", "AddOns", "ModTodo");
const svDir = path.join(wow, "_forever_", "WTF", "Account", "ACCOUNT1", "SavedVariables");
fs.mkdirSync(addonDir, { recursive: true });
fs.mkdirSync(svDir, { recursive: true });
// a fake ~/code: two addon repos (one with a coloured title), a _skipped one, and a folder that isn't a repo
const code = path.join(tmp, "code");
for (const [repo, addon, title] of [["RepoA", "AddonA", "Addon A"], ["RepoZ", "AddonZ", "|cff00ff00Zed|r (for mages)"], ["_old", "Old", "Old"], ["loose", "Loose", "Loose"]]) {
  fs.mkdirSync(path.join(code, repo, addon), { recursive: true });
  if (repo !== "loose") fs.mkdirSync(path.join(code, repo, ".git"));
  fs.writeFileSync(path.join(code, repo, addon, addon + ".toc"), `## Interface: 11509\n## Title: ${title}\n`);
}
const env = { ...process.env, MODTODO_DATA: path.join(tmp, "data"), WOW_ROOT: wow, MODTODO_CODE: code };
const run = (tool, ...a) => execFileSync(process.execPath, [path.join(TOOLS, tool), ...a], { env, encoding: "utf8" });
const repoTasks = path.join(TOOLS, "..", "ModTodo", "Tasks.lua");
const before = fs.existsSync(repoTasks) ? fs.readFileSync(repoTasks) : null;
test.after(() => { if (before) fs.writeFileSync(repoTasks, before); else fs.rmSync(repoTasks, { force: true }); fs.rmSync(tmp, { recursive: true, force: true }); });

test("queue add writes Tasks.lua the addon can load", () => {
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.2.1", "--text", 'Mail a "stack" | anywhere', "--need", "frame=mail", "--need", "class=mage");
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.2.2", "--text", "Watch it work", "--proof", "AddonADB:acc-x", "--need", "wild");
  const lua = fs.readFileSync(path.join(addonDir, "Tasks.lua"), "utf8");
  assert.match(lua, /class = "MAGE"/);
  assert.match(lua, /\|\| anywhere/);
  const { load } = require("./lua.js");
  const g = load({ tasks: lua });
  assert.strictEqual(g.lua(`local t = NS.Tasks(); return #t .. " " .. t[1].text .. " " .. t[2].proof.sv .. " " .. tostring(t[2].needs.wild)`),
    '2 Mail a "stack" || anywhere AddonADB true');
  // every mod in ~/code reaches the priority list, with or without tests
  g.lua(`ModTodoDB.prio = { order = {} }; wow.iface = 11509`) // the fake TOCs are Classic Era;
  assert.strictEqual(g.lua(`local t = {} for _, a in ipairs(NS.PrioAddons()) do t[#t+1] = a .. "=" .. NS.ModTitle(a) end return table.concat(t, ",")`),
    "AddonA=Addon A,AddonZ=Zed");
  assert.match(run("queue.js", "list"), /2 tasks/);
});

test("queue rejects unknown needs and frames", () => {
  assert.throws(() => run("queue.js", "add", "--addon", "A", "--step", "1", "--text", "x", "--need", "near=mailbox"), /unknown/);
  assert.throws(() => run("queue.js", "add", "--addon", "A", "--step", "1", "--text", "x", "--need", "frame=postbox"));
});

test("harvest prints answers once and marks the queue", () => {
  const q = JSON.parse(fs.readFileSync(path.join(tmp, "data", "queue.json"), "utf8"));
  const rev = q.tasks.find((t) => t.id === "AddonA/2.2.1").rev;
  fs.writeFileSync(path.join(svDir, "ModTodo.lua"), `ModTodoDB = {
    ["results"] = {
      { ["id"] = "AddonA/2.2.1", ["addon"] = "AddonA", ["step"] = "2.2.1", ["rev"] = "${rev}", ["answer"] = "passed", ["t"] = 1764000000,
        ["ctx"] = { ["class"] = "MAGE", ["level"] = 40, ["rest"] = true, ["instance"] = "none", ["zone"] = "Somewhere", ["frames"] = "mail" } },
      { ["id"] = "AddonA/2.2.2", ["addon"] = "AddonA", ["step"] = "2.2.2", ["rev"] = "old", ["answer"] = "wrong", ["note"] = "not now", ["t"] = 1764000100, ["ctx"] = {} },
      { ["id"] = "AddonA/2.3", ["addon"] = "AddonA", ["step"] = "2.3", ["rev"] = "x", ["answer"] = "bad", ["reason"] = "dungeon", ["t"] = 1764000150,
        ["ctx"] = { ["group"] = "party", ["company"] = "friends", ["part"] = "evening", ["weekend"] = true, ["doing"] = "dungeon" } },
    },
    ["learn"] = { ["rest"] = { ["avg"] = 2.4, ["n"] = 3 } },
    ["levels"] = { ["task:AddonA/2.2.1"] = { ["p"] = 1, ["t"] = 1764000300, ["kind"] = "task", ["addon"] = "AddonA", ["step"] = "2.2.1", ["was"] = 3 } },
    ["state"] = { ["AddonA/2.9"] = { ["samples"] = 200, ["fits"] = 2 }, ["AddonA/2.8"] = { ["samples"] = 200, ["fits"] = 50 } },
    ["prio"] = { ["order"] = { "AddonZ", "Gone", "AddonA" }, ["urgent"] = "AddonA", ["at"] = 1764000200, ["day"] = "2025-11-24" },
  }`);
  const out = run("harvest.js");
  assert.match(out, /Mod priorities for the next rollout \(set [^)]+\): 1\. AddonZ, 2\. AddonA \(URGENT\)$/m, "a mod no longer in ~/code is left out");
  assert.match(out, /2\.2\.1\s+passed .*resting, MAGE 40, Somewhere, open: mail/);
  assert.match(out, /note: not now/);
  assert.match(out, /2\.3\s+bad \(dungeon\)\s.*party \(friends\), dungeon, weekend evening/);
  assert.match(out, /^  AddonA\/2\.9\s+fit 1% of 200 minutes checked$/m);
  assert.doesNotMatch(out, /AddonA\/2\.8\s+fit/);
  assert.match(out, /^  AddonA\s+P1 \(was P3\)  row 2\.2\.1/m);
  assert.match(out, /^Bad times: 1x dungeon \(weekend evening, friends\)$/m);
  assert.match(out, /rest 2\.4 \(3 popups\)/);
  // a run without --addon is a report: the addon's own run still sees everything, once
  assert.match(run("harvest.js"), /2\.2\.1\s+passed/);
  assert.match(run("harvest.js", "--addon", "AddonA"), /2\.2\.1\s+passed/);
  assert.match(run("harvest.js", "--addon", "AddonA"), /No new answers for AddonA/);
  assert.match(run("harvest.js", "--addon", "AddonA", "--all"), /2\.2\.1\s+passed/);
  // another addon's reads don't touch AddonA's
  run("harvest.js", "--addon", "AddonB");
  assert.match(run("harvest.js"), /2\.2\.1\s+passed/);
  assert.match(run("queue.js", "list", "--all"), /done\s+AddonA\/2\.2\.1/);
  assert.doesNotMatch(fs.readFileSync(path.join(addonDir, "Tasks.lua"), "utf8"), /2\.2\.1/);
});

test("migrate-sidequest renames the saved data and task ids", () => {
  const { rename } = require("../migrate-sidequest.js");
  const out = rename(`SideQuestDB = { state = { ["SideQuest/2.2.6"] = { status = "done" } }, results = { { addon = "SideQuest" }, { addon = "VendorFlip" } } }`);
  assert.strictEqual(out, `ModTodoDB = { state = { ["ModTodo/2.2.6"] = { status = "done" } }, results = { { addon = "ModTodo" }, { addon = "VendorFlip" } } }`);
});

test("checklists.js reads a mod's checklist, and sync closes tasks whose row was ticked or removed", () => {
  const file = path.join(code, "RepoA", "TESTING.md");
  fs.writeFileSync(file, [
    "- [ ] 1.1 `pipeline.js loop` passes `auto executed · after each change`",
    "- [ ] 2.1.2 Clean install: `<env> profile clean`",
    "- [ ] 2.2.1 Mail a stack at a mailbox",
    "- [ ] 2.2.2 Watch it work",
    "- [ ] 2.2.3 Sell junk at a vendor",
    "- 2.2.4 A row without a box",
  ].join("\n"));
  const out = run("checklists.js", "--addon", "AddonA");
  assert.match(out, /2\.2\.3\s+Sell junk/);
  assert.match(out, /2\.2\.4\s+A row without a box/);
  assert.doesNotMatch(out, /1\.1|2\.1\.2|2\.2\.1 /, "automated, setup and queued rows are left out");
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.2.3", "--text", "Sell junk");
  assert.match(run("queue.js", "list"), /AddonA\/2\.2\.3/);
  fs.writeFileSync(file, "- [x] 2.2.3 Sell junk at a vendor\n- [ ] 2.2.4 A row without a box, reworded\n");
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.2.4", "--text", "Row");
  fs.writeFileSync(file, "- [x] 2.2.3 Sell junk at a vendor\n- [ ] 2.2.4 A row reworded again\n");
  const s = run("checklists.js", "sync");
  assert.match(s, /AddonA\/2\.2\.3: done \(row ticked\)/);
  assert.match(s, /AddonA\/2\.2\.4: its row changed/);
  const list = run("queue.js", "list", "--all");
  assert.match(list, /done\s+AddonA\/2\.2\.3/);
});

test("harvest lists what to write back to each checklist row", () => {
  fs.writeFileSync(path.join(svDir, "ModTodo.lua"), `ModTodoDB = { ["results"] = {
    { ["id"] = "AddonA/2.2.4", ["addon"] = "AddonA", ["step"] = "2.2.4", ["rev"] = "x", ["answer"] = "passed", ["t"] = 1764001000, ["ctx"] = {} },
    { ["id"] = "AddonA/2.2.3", ["addon"] = "AddonA", ["step"] = "2.2.3", ["rev"] = "x", ["answer"] = "failed", ["note"] = "sold my hearthstone", ["t"] = 1764001100, ["ctx"] = {} },
    { ["id"] = "AddonA/9.9", ["addon"] = "AddonA", ["step"] = "9.9", ["rev"] = "x", ["answer"] = "wrong", ["t"] = 1764001200, ["ctx"] = {} },
    { ["id"] = "AddonA/2.2.2", ["addon"] = "AddonA", ["step"] = "2.2.2", ["rev"] = "x", ["answer"] = "bad", ["t"] = 1764001300, ["ctx"] = {} },
    { ["id"] = "AddonA/2.2.1", ["addon"] = "AddonA", ["step"] = "2.2.1", ["rev"] = "x", ["answer"] = "but", ["note"] = "bag icon lagged", ["t"] = 1764001400, ["ctx"] = {} },
  } }`);
  const out = run("harvest.js", "--addon", "AddonA");
  assert.match(out, /Write back to the checklist:/);
  assert.match(out, /tick\s+2\.2\.4\s+A row reworded again/);
  assert.match(out, /add problem\s+2\.2\.3\s+Sell junk at a vendor\n\s+problem: sold my hearthstone/);
  assert.match(out, /fix needs\s+9\.9\s+\(not on the checklist\)/);
  assert.doesNotMatch(out.split("Write back")[1], /2\.2\.2/, "Bad time needs nothing");
  assert.match(out, /2\.2\.1\s+passed, but/);
  assert.match(out, /tick \+ note\s+2\.2\.1\s+.*\n\s+but: bag icon lagged/);
});

test("queue add --check makes a two-part task, and refuses a reload need with it", () => {
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.3.1", "--text", "Set it", "--check", "Still set", "--after", "other", "--check-need", "frame=mail");
  const lua = fs.readFileSync(path.join(addonDir, "Tasks.lua"), "utf8");
  assert.match(lua, /check = "Still set", after = "other", checkNeeds = \{ frame = "mail" \}/);
  assert.throws(() => run("queue.js", "add", "--addon", "AddonA", "--step", "2.3.2", "--text", "x", "--check", "y", "--need", "reload"));
  assert.throws(() => run("queue.js", "add", "--addon", "AddonA", "--step", "2.3.3", "--text", "x", "--after", "login"));
});

test("blocking rows are queued with their tier; held tasks from the backlog-only days open again, answers kept", () => {
  const file = path.join(code, "RepoA", "TESTING.md");
  fs.writeFileSync(file, ["- [ ] 2.5.1 Core feature works [beta]", "- [ ] 2.5.2 Settings stick `[release]`", "- [ ] 2.5.3 Old corner [backlog]"].join("\n"));
  const listed = run("checklists.js", "--addon", "AddonA");
  assert.match(listed, /2\.5\.1\s+\[beta\] Core/);
  assert.doesNotMatch(listed, /2\.5\.3\s+Old corner/, "backlog rows wait while release-blocking rows are left");
  assert.match(listed, /backlog rows wait until they're done/);
  assert.throws(() => run("queue.js", "add", "--addon", "AddonA", "--step", "2.5.3", "--text", "Corner"), /still has 2 release-blocking tests \(2\.5\.1, 2\.5\.2\)/);
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.5.2", "--text", "Settings");
  assert.throws(() => run("queue.js", "add", "--addon", "AddonA", "--step", "2.5.9", "--text", "x", "--tier", "alpha"));
  const task = (id) => JSON.parse(fs.readFileSync(path.join(tmp, "data", "queue.json"), "utf8")).tasks.find((t) => t.id === "AddonA/" + id);
  assert.strictEqual(task("2.5.2").tier, "release");
  assert.match(fs.readFileSync(path.join(addonDir, "Tasks.lua"), "utf8"), /step = "2\.5\.2".*tier = "release"/);
  // held by the backlog-only Mod Todo: sync opens it again with its row's tier, keeping its rev and so its answers
  const q = JSON.parse(fs.readFileSync(path.join(tmp, "data", "queue.json"), "utf8"));
  q.tasks.push({ id: "AddonA/2.5.1", addon: "AddonA", step: "2.5.1", rev: "oldrev01", added: 1, text: "Core", needs: {}, status: "held", tier: "beta" });
  fs.writeFileSync(path.join(tmp, "data", "queue.json"), JSON.stringify(q));
  assert.match(run("checklists.js", "sync"), /AddonA\/2\.5\.1: open again \(\[beta\] blocks a release: offered first\)/);
  assert.deepStrictEqual([task("2.5.1").status, task("2.5.1").tier, task("2.5.1").rev], ["open", "beta", "oldrev01"]);
  // the row is retagged backlog after a promotion: sync follows it
  fs.writeFileSync(file, ["- [ ] 2.5.1 Core feature works [backlog]", "- [ ] 2.5.2 Settings stick `[release]`", "- [ ] 2.5.3 Old corner [backlog]"].join("\n"));
  assert.match(run("checklists.js", "sync"), /AddonA\/2\.5\.1: tier backlog/);
  assert.strictEqual(task("2.5.1").tier, undefined);
  // a blocking row that isn't a play test (skipped: setup, a test profile) doesn't hold the backlog back
  fs.writeFileSync(file, ["- [ ] 2.5.1 Core feature works [backlog]", "- [x] 2.5.2 Settings stick `[release]`", "- [ ] 2.5.3 Old corner [backlog]", "- [ ] 2.5.4 Clean install [beta]"].join("\n"));
  run("queue.js", "skip", "--addon", "AddonA", "--step", "2.5.4", "--why", "test profile");
  assert.match(run("checklists.js", "--addon", "AddonA"), /2\.5\.3\s+Old corner/);
  // once nothing blocks the release, the backlog can be queued
  fs.writeFileSync(file, ["- [ ] 2.5.1 Core feature works [backlog]", "- [x] 2.5.2 Settings stick `[release]`", "- [ ] 2.5.3 Old corner [backlog]"].join("\n"));
  run("checklists.js", "sync");
  assert.match(run("checklists.js", "--addon", "AddonA"), /2\.5\.3\s+Old corner/);
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.5.3", "--text", "Corner");
});

test("untagged levels: bug re-tests P1, [beta] and [release] rows P2, then the backlog", () => {
  const { load } = require("./lua.js");
  const g = load({ tasks: `ModTodoTasks = { generated = 1, features = { { addon = "AddonB", name = "x", status = "beta", at = 1 } }, tasks = {
    { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1, text = "backlog" },
    { id = "A/2", addon = "AddonA", step = "2", rev = "r1", added = 2, text = "beta", tier = "beta" },
    { id = "B/3", addon = "AddonB", step = "3", rev = "r1", added = 3, text = "release", tier = "release" },
    { id = "A/4", addon = "AddonA", step = "2.1.retest", rev = "r1", added = 4, text = "re-test" },
  } }` });
  g.lua(`wow.loaded.AddonA = true; wow.loaded.AddonB = true`);
  assert.strictEqual(g.lua(`local t = {} for _, c in ipairs(NS.Candidates(NS.Snapshot("x"))) do t[#t+1] = c.task.id end return table.concat(t, ",")`), "A/4,B/3,A/2,A/1",
    "untagged levels: a bug re-test P1, a [beta] or [release] row P2 (more with a Beta out), the backlog P3");
});

test("a tier tag can sit anywhere on the row; in a tiered checklist untagged rows are setup", () => {
  const { rows } = require("../checklists.js");
  const file = path.join(tmp, "tiers.md");
  fs.writeFileSync(file, ["- [ ] 2.1.1 `[beta]` After the id, in backticks", "- [ ] 2.1.2 [release] After the id",
    "- [ ] 2.1.3 In the middle [backlog] of it", "- [ ] 2.1.4 At the end `auto validated` [beta]", "- [ ] 2.1.5 No tag: a pipeline step"].join("\n"));
  assert.deepStrictEqual(rows(file).map((r) => `${r.tier}:${r.text}`), ["beta:After the id, in backticks", "release:After the id",
    "backlog:In the middle of it", "beta:At the end `auto validated`", "undefined:No tag: a pipeline step"]);
  fs.writeFileSync(path.join(code, "RepoZ", "TESTING.md"), ["- [ ] 2.1.1 [beta] Play this", "- [ ] 2.1.2 Pipeline step",
    "- [ ] 5.9 [release] Late section", "- [ ] 3.6 Zip uploaded to CurseForge [backlog]"].join("\n"));
  const out = run("checklists.js", "--addon", "AddonZ", "--all");
  assert.match(out, /2\.1\.1\s+\[beta\] Play this/);
  assert.match(out, /5\.9\s+\[release\] Late section/, "a tag counts in any section");
  const todo = run("checklists.js", "--addon", "AddonZ");
  assert.match(todo, /Play this/); assert.match(todo, /Late section/, "blocking rows are queued too");
  assert.doesNotMatch(todo, /Pipeline step/, "untagged rows in a tiered checklist are setup");
  assert.doesNotMatch(run("checklists.js", "--addon", "AddonZ"), /CurseForge/, "setup stays setup, tagged or not");
});

test("sync keeps a unit's 2.2.<PR>.n tasks while that PR is open, and retires them once it isn't", () => {
  fs.writeFileSync(path.join(code, "RepoA", "TESTING.md"), "- [ ] 2.2.4 A row\n");
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.2.36.1", "--text", "From the open PR's branch");
  const sync = (state) => execFileSync(process.execPath, [path.join(TOOLS, "checklists.js"), "sync"],
    { env: { ...env, MODTODO_PR_STATE: JSON.stringify(state) }, encoding: "utf8" });
  assert.doesNotMatch(sync({ "RepoA#36": "OPEN" }), /2\.2\.36\.1/);
  assert.match(run("queue.js", "list"), /AddonA\/2\.2\.36\.1/);
  assert.match(sync({ "RepoA#36": "MERGED" }), /AddonA\/2\.2\.36\.1: removed \(row gone\)/);
  // numbered another way (2.<PR>.n): the PRs given at queue time decide, not the id
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.53.1", "--text", "From PRs 53-58", "--pr", "53,58");
  assert.doesNotMatch(sync({ "RepoA#53": "MERGED", "RepoA#58": "OPEN" }), /2\.53\.1/);
  assert.match(sync({ "RepoA#53": "MERGED", "RepoA#58": "CLOSED" }), /AddonA\/2\.53\.1: removed \(row gone\)/);
});

test("queue skip takes the row's level, so the skipped task isn't stale", () => {
  fs.writeFileSync(path.join(code, "RepoA", "TESTING.md"), "- [ ] 1.9 [beta] [P1] Setup: a clean profile\n");
  run("queue.js", "skip", "--addon", "AddonA", "--step", "1.9", "--why", "setup");
  const t = JSON.parse(fs.readFileSync(path.join(tmp, "data", "queue.json"), "utf8")).tasks.find((x) => x.id === "AddonA/1.9");
  assert.strictEqual(t.prio, 1);
  assert.doesNotMatch(run("checklists.js", "--addon", "AddonA"), /AddonA\/1\.9 \(row prio\)/);
  // a row skipped without ever being queued has no text: the list shows why, not "undefined"
  const line = run("queue.js", "list", "--addon", "AddonA", "--all").split("\n").find((l) => l.includes("AddonA/1.9"));
  assert.match(line, /\(skipped: setup\)/);
  assert.doesNotMatch(line, /undefined/);
});

test("queue add --mins and queue time set the estimate without making the task new", () => {
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.4.1", "--text", "Do it", "--check", "Check it", "--mins", "4", "--check-mins", "0.5");
  const rev = () => JSON.parse(fs.readFileSync(path.join(tmp, "data", "queue.json"), "utf8")).tasks.find((t) => t.id === "AddonA/2.4.1").rev;
  const r1 = rev();
  assert.match(fs.readFileSync(path.join(addonDir, "Tasks.lua"), "utf8"), /mins = 4, checkMins = 0.5/);
  run("queue.js", "time", "--addon", "AddonA", "--step", "2.4.1", "--mins", "6");
  assert.match(fs.readFileSync(path.join(addonDir, "Tasks.lua"), "utf8"), /mins = 6, checkMins = 0.5/);
  assert.strictEqual(rev(), r1);
  assert.throws(() => run("queue.js", "time", "--addon", "AddonA", "--step", "2.4.1", "--mins", "0"));
  assert.throws(() => run("queue.js", "add", "--addon", "AddonA", "--step", "2.4.2", "--text", "x", "--check-mins", "1"));
});

test("predictions: read from priority.json into Tasks.lua; a missing or broken file means none", () => {
  const fs = require("fs"), os = require("os"), path = require("path");
  const { readPredictions } = require("../predict.js");
  const { tasksLua } = require("../store.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mtd-pred-"));
  const f = path.join(dir, "priority.json");
  fs.writeFileSync(f, JSON.stringify({ mods: [{ folder: "AddonA", score: 12.5, downloads: 40, lastTouched: "2026-12-13" },
    { folder: "AddonB", score: 3, downloads: 0, lastTouched: null }, { folder: "Bad" }] }));
  const p = readPredictions(f);
  assert.deepStrictEqual(Object.keys(p), ["AddonA", "AddonB"]);
  const { text } = tasksLua({ tasks: [] }, 1, [{ addon: "AddonA", title: "A" }, { addon: "AddonB", title: "B" }, { addon: "C", title: "C" }], [], [], p);
  assert.match(text, /addon = "AddonA", title = "A", iface = \{  \}, score = 12\.5, downloads = 40, touched = "2026-12-13" \}/);
  assert.match(text, /addon = "AddonB", title = "B", iface = \{  \}, score = 3, downloads = 0 \}/);
  assert.match(text, /addon = "C", title = "C", iface = \{  \} \}/);
  fs.writeFileSync(f, "{ not json");
  assert.deepStrictEqual(readPredictions(f), {});
  assert.deepStrictEqual(readPredictions(path.join(dir, "missing.json")), {});
});

test("sync opens a page checklist's held task again and leaves its other tasks alone", () => {
  const q = JSON.parse(fs.readFileSync(path.join(tmp, "data", "queue.json"), "utf8"));
  q.tasks.push({ id: "AddonP/1", addon: "AddonP", step: "1", rev: "r1", added: 1, text: "Page beta", needs: {}, status: "held", tier: "beta" },
    { id: "AddonP/2", addon: "AddonP", step: "2", rev: "r1", added: 1, text: "Page backlog", needs: {}, status: "open" });
  fs.writeFileSync(path.join(tmp, "data", "queue.json"), JSON.stringify(q));
  fs.mkdirSync(path.join(code, "RepoP", ".git"), { recursive: true });
  fs.mkdirSync(path.join(code, "RepoP", "AddonP"), { recursive: true });
  fs.writeFileSync(path.join(code, "RepoP", "AddonP", "AddonP.toc"), "## Title: P\n## Interface: 11509\n");
  const s = run("checklists.js", "sync");
  assert.match(s, /AddonP\/1: open again \(\[beta\]/);
  assert.doesNotMatch(s, /AddonP\/2/);
});

test("queue add --rare: written to Tasks.lua, kept apart from the revision, and a long text gets a warning", () => {
  const { spawnSync } = require("child_process");
  const add = (...a) => spawnSync(process.execPath, [path.join(TOOLS, "queue.js"), "add", "--addon", "AddonA", "--step", "2.5", ...a], { env, encoding: "utf8" });
  add("--text", "Open the trainer.", "--need", "frame=trainer");
  const rev = () => JSON.parse(fs.readFileSync(path.join(tmp, "data", "queue.json"), "utf8")).tasks.find((t) => t.id === "AddonA/2.5").rev;
  const r1 = rev();
  const ok = add("--text", "Open the trainer.", "--need", "frame=trainer", "--rare");
  assert.doesNotMatch(ok.stderr, /warning/);
  assert.match(fs.readFileSync(path.join(addonDir, "Tasks.lua"), "utf8"), /step = "2\.5".*rare = true/);
  assert.strictEqual(rev(), r1, "marking it rare keeps its answers");
  const long = add("--text", "Travel to the trainer. Learn a spell. Then open your spellbook. Check the new rank.", "--need", "frame=trainer", "--rare");
  assert.match(long.stderr, /rare scenario, but its text looks long .*simplest, least disruptive/);
});

test("priority levels: a row's [P2] tag (or --prio) reaches Tasks.lua, and sync follows a changed tag without resetting answers", () => {
  const file = path.join(code, "RepoA", "TESTING.md");
  fs.writeFileSync(file, ["- [ ] 2.6.1 Level me [backlog] [P4]"].join("\n"));
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.6.1", "--text", "Level me", "--force");
  const task = () => JSON.parse(fs.readFileSync(path.join(tmp, "data", "queue.json"), "utf8")).tasks.find((t) => t.id === "AddonA/2.6.1");
  const r1 = task().rev;
  assert.strictEqual(task().prio, 4);
  assert.match(fs.readFileSync(path.join(addonDir, "Tasks.lua"), "utf8"), /step = "2\.6\.1".*prio = 4/);
  fs.writeFileSync(file, ["- [ ] 2.6.1 Level me [backlog] [P1]"].join("\n"));
  assert.match(run("checklists.js", "sync"), /AddonA\/2\.6\.1: tier backlog, P1/);
  assert.deepStrictEqual([task().prio, task().rev], [1, r1]);
  run("queue.js", "add", "--addon", "AddonA", "--step", "2.6.9", "--text", "Page", "--prio", "2", "--force");
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, "data", "queue.json"), "utf8")).tasks.find((t) => t.id === "AddonA/2.6.9").prio, 2);
  assert.throws(() => run("queue.js", "add", "--addon", "AddonA", "--step", "2.6.9", "--text", "Page", "--prio", "x", "--force"));
});

test("many tools writing the queue at once lose nothing: adds and a sync side by side", async () => {
  const { spawn } = require("child_process");
  const go = (...a) => new Promise((ok) => {
    const p = spawn(process.execPath, [path.join(TOOLS, a[0]), ...a.slice(1)], { env: { ...env, MODTODO_NO_FETCH: "1" } });
    let err = ""; p.stderr.on("data", (d) => { err += d; });
    p.on("close", (c) => ok([c, err]));
  });
  const file = path.join(code, "RepoA", "TESTING.md");
  fs.writeFileSync(file, Array.from({ length: 12 }, (_, i) => `- [ ] 2.9.${i} Row ${i} [backlog] [P${i % 5}]`).join("\n"));
  const runs = await Promise.all([
    ...Array.from({ length: 12 }, (_, i) => go("queue.js", "add", "--addon", "AddonA", "--step", `2.9.${i}`, "--text", `Row ${i}`, "--no-sync", "--force")),
    go("checklists.js", "sync"),
  ]);
  for (const [c, err] of runs) assert.strictEqual(c, 0, err);
  const q = JSON.parse(fs.readFileSync(path.join(tmp, "data", "queue.json"), "utf8"));
  const got = q.tasks.filter((t) => /^2\.9\.\d+$/.test(t.step) && t.addon === "AddonA");
  assert.strictEqual(got.length, 12, "every add survived");
  assert.deepStrictEqual(got.map((t) => t.prio).sort(), [0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.ok(!fs.existsSync(path.join(tmp, "data", "queue.json.lock")), "the lock is gone");
});

test("groups.js: sets a mod's lists, shows the picks made in game, accepts them, and hints at a rule", () => {
  const sv = path.join(svDir, "ModTodo.lua"), old = fs.existsSync(sv) ? fs.readFileSync(sv) : null;
  const pick = (a, keys) => `["${a}"] = { ["auto"] = "testing,backlog", ["t"] = 1764000000, ${keys ? `["keys"] = { ${keys.map((k) => `"${k}"`).join(", ")} }, ` : ""}}`;
  fs.writeFileSync(sv, `ModTodoDB = { ["prioGroups"] = { ${pick("AddonA", ["testing", "old"])}, ${["P", "Q", "R"].map((a) => pick(a, ["backlog"])).join(", ")}, ${pick("AddonZ")}, ${pick("Gone", ["dev"])} } }\n`);
  try {
    assert.match(run("groups.js", "set", "--addon", "AddonZ", "--groups", "old,testing"), /Tasks\.lua/);
    assert.match(fs.readFileSync(path.join(addonDir, "Tasks.lua"), "utf8"), /groups = \{ \["AddonZ"\] = \{ "testing", "old" \} \}/);
    assert.throws(() => run("groups.js", "set", "--addon", "AddonZ", "--groups", "nope"));
    const list = run("groups.js");
    assert.match(list, /AddonA +testing, old  \(automatic: testing,backlog\)/);
    assert.match(list, /AddonZ +automatic/);
    assert.match(list, /3 mods went testing,backlog -> backlog: a rule/);
    assert.match(run("harvest.js", "--addon", "AddonA"), /Lists picked for mods in game/);
    assert.match(run("groups.js", "accept"), /Accepted 5 picks/);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(env.MODTODO_DATA, "groups.json"), "utf8")), { AddonA: ["testing", "old"], P: ["backlog"], Q: ["backlog"], R: ["backlog"] });
    assert.match(run("groups.js"), /No new picks/);
  } finally { if (old) fs.writeFileSync(sv, old); else fs.rmSync(sv); fs.rmSync(path.join(env.MODTODO_DATA, "groups.json"), { force: true }); }
});

test("a board's scores win: matched by repo folder or name, with what waits and why; nothing waiting still scores", () => {
  const { readBoard } = require("../predict.js"), { tasksLua } = require("../store.js");
  const f = path.join(fs.mkdtempSync(path.join(require("os").tmpdir(), "mtd-board-")), "board.json");
  fs.writeFileSync(f, JSON.stringify({ rows: [
    { id: "RepoA", name: "A", downloads: 7, lastWork: "2026-12-30T00:00:00Z", todo: true, ship: "Release", items: [], priority: { score: 61, why: ["quick win", "in progress"] } },
    { id: "elsewhere", name: "Mod B", todo: false, ship: null, items: [], shots: [{}, {}], cf: [{ todo: false }], priority: { score: 0, why: [], parts: { impact: 0.4, forgotten: 0.6 } } },
    { id: "RepoC", name: "C" } ] }));
  const mods = [{ addon: "A", title: "A", dir: "/x/RepoA" }, { addon: "B", title: "Mod B", dir: "/x/RepoB" }, { addon: "C", title: "C", dir: "/x/RepoC" }];
  const b = readBoard(mods, f);
  assert.deepStrictEqual(Object.keys(b), ["A", "B"]);
  assert.strictEqual(b.B.score, 25);
  const { text } = tasksLua({ tasks: [] }, 1, mods, [], [], b);
  assert.match(text, /scored = "board"/);
  assert.match(text, /addon = "A".*score = 61, downloads = 7, touched = "2026-12-30", pending = true, why = "quick win, in progress" \}/);
  assert.match(text, /addon = "B", title = "Mod B", iface = \{  \}, score = 25, pending = false, page = "2 screenshots" \}/);
  assert.deepStrictEqual(readBoard(mods, f + ".missing"), {});
});
