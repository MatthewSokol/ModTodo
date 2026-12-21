// tools/ready.js: is a mod's Beta ready to promote? Its newest shipped Beta (whatever is installed), 3 play
// days on it or on later dev builds that contain it, every [release] row ticked, no open problem; and its
// 7-day deadline.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "modtodo-ready-"));
const wow = path.join(tmp, "wow");
const code = path.join(tmp, "code");
const repo = path.join(code, "RepoA");
fs.mkdirSync(path.join(wow, "_forever_", "Interface", "AddOns", "AddonA"), { recursive: true });
fs.mkdirSync(path.join(repo, "AddonA"), { recursive: true });
fs.writeFileSync(path.join(repo, "AddonA", "AddonA.toc"), "## Interface: 16001\n## Title: Addon A\n");
const toc = (v) => fs.writeFileSync(path.join(wow, "_forever_", "Interface", "AddOns", "AddonA", "AddonA.toc"), `## Version: ${v}\n`);
const checklist = (rows) => fs.writeFileSync(path.join(repo, "TESTING.md"), rows.join("\n") + "\n");

// a real repo: a commit before the Beta, the Beta (tag v1.3.0), and a dev build after it
const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
const git = (a, date) => execFileSync("git", a, { cwd: repo, encoding: "utf8",
  env: { ...process.env, GIT_AUTHOR_DATE: date || ago(10), GIT_COMMITTER_DATE: date || ago(10) } }).trim();
git(["init", "-q", "-b", "main"]);
git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "before"]);
const before = git(["rev-parse", "--short", "HEAD"]);
git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "beta"]);
git(["-c", "user.name=t", "-c", "user.email=t@t", "tag", "v1.3.0"]);
git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "after"]);
const after = git(["rev-parse", "--short", "HEAD"]);

// two accounts' SavedVariables: their dates join
const sv = (acc, played) => {
  const dir = path.join(wow, "_forever_", "WTF", "Account", acc, "SavedVariables");
  fs.mkdirSync(dir, { recursive: true });
  const per = Object.entries(played).map(([v, days]) => `["${v}"] = { ["days"] = { ${days.map((d) => `"${d}"`).join(", ")} } }`);
  fs.writeFileSync(path.join(dir, "ModTodo.lua"), `ModTodoDB = { ["played"] = { ["AddonA"] = { ${per.join(", ")} } } }\n`);
};
const env = { ...process.env, MODTODO_DATA: path.join(tmp, "data"), WOW_ROOT: wow, MODTODO_CODE: code };
// GitHub's releases for RepoA, standing in for gh: v1.3.0 as a prerelease shipped that many days ago (null: none)
let shippedAgo = 2;
const releases = () => JSON.stringify({ RepoA: shippedAgo === null ? [] : [{ tagName: "v1.3.0", isPrerelease: true, publishedAt: ago(shippedAgo) }] });
const tool = (...a) => execFileSync(process.execPath, [path.join(__dirname, "..", "ready.js"), ...a],
  { env: { ...env, MODTODO_GH_RELEASES: releases() }, encoding: "utf8" });
const ready = () => JSON.parse(tool("--json"))[0];
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("days on the Beta and on later dev builds count; a build from before it doesn't", () => {
  toc(`v1.3.0-1-g${after}`); // a dev build is installed: the Beta still counts
  checklist(["- [x] 2.2.1.1 [release] Core works", "- [ ] 2.2.1.2 [release] New thing works", "- [ ] 2.2.1.3 [beta] Smoke"]);
  sv("ACC1", { "v1.3.0": ["2026-12-01"], [`v1.3.0-1-g${after}`]: ["2026-12-02"], [before]: ["2026-11-20"] });
  sv("ACC2", { [`v1.3.0-1-g${after}-dirty`]: ["2026-12-02"] });
  const r = ready();
  assert.deepStrictEqual([r.beta, r.source, r.days, r.daysOnBeta, r.daysOnDev], ["v1.3.0", "prerelease", 2, 1, 1]);
  assert.deepStrictEqual(r.missing, ["1 more play day", "1 [release] row: 2.2.1.2"]);
  assert.match(tool(), /Beta v1.3.0 +2 play days \(1 on the Beta, 1 on later dev builds\)/);
});

test("ready once 3 days, every [release] row and no problem", () => {
  sv("ACC2", { [`v1.3.0-1-g${after}`]: ["2026-12-03"] });
  checklist(["- [x] 2.2.1.1 [release] Core works", "- [x] 2.2.1.2 [release] New thing works", "- [ ] 2.2.1.2.fix Fix the crash"]);
  assert.deepStrictEqual(ready().missing, ["1 open problem"], "an open .fix row is a problem");
  checklist(["- [x] 2.2.1.1 [release] Core works", "- [x] 2.2.1.2 [release] New thing works"]);
  assert.strictEqual(ready().ready, true);
});

test("7 days after the Beta shipped: promote now, or blocked by an open problem", () => {
  checklist(["- [ ] 2.2.1.1 [release] Core works"]);
  shippedAgo = 5;
  let r = ready();
  assert.deepStrictEqual([r.deadlineDue, r.daysLeft, r.blockers], [false, 2, []]);
  shippedAgo = 8;
  r = ready();
  assert.deepStrictEqual([r.deadlineDue, r.blockers], [true, []], "unticked rows don't block the deadline, problems do");
  assert.match(tool(), /DEADLINE: promote now/);
  checklist(["- [ ] 2.2.1.1 [release] Core works", "- [ ] 2.2.1.1.fix Fix it"]);
  assert.deepStrictEqual(ready().blockers, ["1 open problem"]);
  assert.match(tool(), /DEADLINE: blocked by 1 open problem/);
});

test("a tag without a GitHub release is status unknown: never READY, never a DEADLINE", () => {
  shippedAgo = null;
  checklist(["- [x] 2.2.1.1 [release] Core works"]);
  const r = ready();
  assert.deepStrictEqual([r.unknown, r.ready, r.deadline, r.deadlineDue], [true, false, null, false]);
  const out = tool();
  assert.match(out, /status unknown: no GitHub release for v1.3.0/);
  assert.doesNotMatch(out, /READY|DEADLINE/);
});

test("no [release] rows to read is never READY", () => {
  shippedAgo = 2;
  checklist(["- [ ] 2.2.1.3 [beta] Smoke"]);
  assert.deepStrictEqual(ready().missing, ["no [release] rows in the checklist"]);
});

test("when two repos hold the addon, the one whose addon folder changed last wins", () => {
  const mirror = path.join(code, "AaMirror"); // first by name, older
  fs.mkdirSync(path.join(mirror, "AddonA"), { recursive: true });
  fs.writeFileSync(path.join(mirror, "AddonA", "AddonA.toc"), "## Title: Addon A\n");
  const g = (a) => execFileSync("git", a, { cwd: mirror, env: { ...process.env, GIT_AUTHOR_DATE: ago(30), GIT_COMMITTER_DATE: ago(30) } });
  g(["init", "-q"]); g(["add", "."]); g(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "old"]);
  git(["add", "."], ago(1)); git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "new"], ago(1));
  const mods = execFileSync(process.execPath, ["-e", `console.log(JSON.stringify(require(${JSON.stringify(path.join(__dirname, "..", "store.js"))}).myMods()))`], { env, encoding: "utf8" });
  assert.strictEqual(JSON.parse(mods).find((m) => m.addon === "AddonA").dir, repo);
  fs.rmSync(mirror, { recursive: true, force: true });
});

test("a prerelease named (Alpha) is an alpha: no Beta, no deadline, never READY", () => {
  const r = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, "..", "ready.js"), "--json"], { encoding: "utf8",
    env: { ...env, MODTODO_GH_RELEASES: JSON.stringify({ RepoA: [{ tagName: "v1.3.0", name: "Addon A v1.3.0 (Alpha)", isPrerelease: true, publishedAt: ago(30) }] }) } }))[0];
  assert.deepStrictEqual([r.beta, r.alpha, r.days, r.deadline, r.deadlineDue, r.ready, r.missing[0]],
    [null, "v1.3.0", 0, null, false, false, "alpha only, no Beta yet"]);
});

// what a day played with this installed version counts as: "beta", "dev" or null (not toward the Beta)
const kind = (v) => {
  shippedAgo = 2;
  sv("ACC1", { [v]: ["2026-12-04"] });
  sv("ACC2", {});
  const r = ready();
  return r.daysOnBeta ? "beta" : r.daysOnDev ? "dev" : null;
};

test("a build stamped with an exact candidate tag counts by the commit the tag names", () => {
  // dev-routine tags the Beta's commit candidate/v1.3.0 and v1.3.0: of two lightweight tags, git describe
  // (install.js's version stamp) names the candidate one
  git(["tag", "candidate/v1.3.0", "v1.3.0^{commit}"]);
  git(["tag", "candidate/v1.4.0", after]);
  git(["tag", "candidate/v1.2.0", before]);
  assert.strictEqual(kind("candidate/v1.3.0"), "beta", "the Beta's own commit");
  assert.strictEqual(kind("candidate/v1.3.0-dirty"), "dev", "the Beta's commit with local changes");
  assert.strictEqual(kind("v1.3.0-dirty"), "dev", "the Beta's tag with local changes");
  assert.strictEqual(kind("candidate/v1.4.0"), "dev", "a newer candidate that contains the Beta");
  assert.strictEqual(kind("candidate/v1.2.0"), null, "an older candidate that doesn't");
});

test("when git can't tell (a commit or tag not in the repo), the describe's own words decide", () => {
  assert.strictEqual(kind("v1.3.0-2-gdeadbee"), "dev", "built after the Beta's tag");
  assert.strictEqual(kind("candidate/v1.3.0-2-gdeadbee-dirty"), "dev", "built after its candidate tag");
  assert.strictEqual(kind("v1.2.0-2-gdeadbee"), null, "built after an older tag");
  git(["tag", "-d", "candidate/v1.3.0"]);
  assert.strictEqual(kind("candidate/v1.3.0"), "beta", "the Beta's candidate tag, gone from the repo");
  assert.strictEqual(kind("candidate/v1.5.0"), null, "a candidate the repo doesn't have");
});

test("a prerelease tagged vX.Y.Z-alphaN is vX.Y.Z's alpha, whatever its name", () => {
  const r = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, "..", "ready.js"), "--json"], { encoding: "utf8",
    env: { ...env, MODTODO_GH_RELEASES: JSON.stringify({ RepoA: [{ tagName: "v1.3.0-alpha1", name: "Addon A 1.3.0-alpha1", isPrerelease: true, publishedAt: ago(30) }] }) } }))[0];
  assert.deepStrictEqual([r.beta, r.alpha, r.deadline, r.missing[0]], [null, "v1.3.0", null, "alpha only, no Beta yet"]);
});
