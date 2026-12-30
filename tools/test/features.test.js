// tools/features.js: your public mods' features (### Added bullets) and where each stands.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { parseChangelog, nameOf, featuresOf } = require("../features.js");

const LOG = `# Changelog

## [Unreleased]

### Added

- **Ledger:** a new tab with who you handed water,
  and their tip.

### Fixed

- **Not a feature:** a fix.

## [1.1.0] - 2026-11-30

### Added

- **Profiles:** named profiles.

## 1.0.0 (2026-11-14)

### Added

- A Self-test button in the stats window: the same checks as \`/aic selftest\`.
`;

test("Added bullets per version, with their wrapped lines; other sections aren't features", () => {
  const f = parseChangelog(LOG);
  assert.deepStrictEqual(f.map((x) => [x.ver, nameOf(x.text)]),
    [[null, "Ledger"], ["1.1.0", "Profiles"], ["1.0.0", "A Self-test button in the stats window"]]);
  assert.match(f[0].text, /water, and their tip/);
});

test("released, beta or dev, dated by the first release that carried it", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "modtodo-features-"));
  try {
    fs.writeFileSync(path.join(dir, "CHANGELOG.md"), LOG);
    const env = { ...process.env, GIT_AUTHOR_DATE: "2026-11-01T00:00:00Z", GIT_COMMITTER_DATE: "2026-11-01T00:00:00Z" };
    const git = (...a) => execFileSync("git", a, { cwd: dir, env, stdio: "ignore" });
    git("init", "-q"); git("add", "."); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "c");
    const rels = [
      { tagName: "v1.0.0", isPrerelease: false, publishedAt: "2026-11-20T10:00:00Z" },
      { tagName: "v1.1.0", isPrerelease: true, publishedAt: "2026-12-01T10:00:00Z" },
      { tagName: "v1.2.0", name: "Addon v1.2.0 (Alpha)", isPrerelease: true, publishedAt: "2026-12-02T10:00:00Z" },
    ];
    const got = featuresOf({ addon: "A", title: "Addon", dir }, rels).map((f) => [f.name, f.status, new Date(f.at * 1000).toISOString().slice(0, 10)]);
    assert.deepStrictEqual(got, [
      ["Ledger", "dev", "2026-11-01"], // not in any release: the day it went into the changelog (the alpha is older than it)
      ["Profiles", "beta", "2026-12-01"], // the alpha after it doesn't count
      ["A Self-test button in the stats window", "released", "2026-11-20"],
    ]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a refresh says what changed: new, status or version moved, gone", () => {
  const { diff } = require("../features.js");
  const f = (name, status, ver) => ({ addon: "A", mod: "Mod A", name, status, ver });
  assert.deepStrictEqual(diff([f("Kept", "dev", "Unreleased"), f("Moved", "dev", "Unreleased"), f("Gone", "beta", "1.0.0")],
    [f("Kept", "dev", "Unreleased"), f("Moved", "beta", "1.1.0"), f("A very long line...", "dev", "Unreleased")]), [
    "  ~ Mod A: Moved: not released Unreleased -> Beta 1.1.0",
    "  + Mod A: A very long line... (not released, Unreleased)  check: no bold name in the changelog line",
    "  - Mod A: Gone (gone from the changelog)",
  ]);
});

test("a backlog item named like a feature is reported on its own", () => {
  const { diff } = require("../features.js");
  const f = (name, status, ver) => ({ addon: "A", mod: "Mod A", name, status, ver });
  assert.deepStrictEqual(diff([f("Release box", "beta", "0.1.0"), f("Release box", "backlog", "")],
    [f("Release box", "released", "1.0.0")]), [
    "  ~ Mod A: Release box: Beta 0.1.0 -> released 1.0.0",
    "  - Mod A: Release box (done or gone from the backlog)",
  ]);
});

test("an alpha (a prerelease named (Alpha)) gets its own status", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "modtodo-features-"));
  try {
    fs.writeFileSync(path.join(dir, "CHANGELOG.md"), "## [0.0.1] - 2026-11-29\n\n### Added\n\n- **Rolls:** roll.\n");
    const got = featuresOf({ addon: "A", title: "Addon", dir },
      [{ tagName: "v0.0.1", name: "Addon v0.0.1 (Alpha)", isPrerelease: true, publishedAt: "2026-11-30T10:00:00Z" }]);
    assert.deepStrictEqual([got[0].status, new Date(got[0].at * 1000).toISOString().slice(0, 10)], ["alpha", "2026-11-30"]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("backlog: unticked and numbered items, any section but Done, with wrapped lines; open feature/ PRs are in development", () => {
  const { parseBacklog, inDevOf } = require("../features.js");
  const items = parseBacklog(["# Backlog", "## Next", "- [ ] **AH tab:** a tab", "  in the AH.", "- [x] **Old:** done",
    "## Later (not needed yet)", "- 3.1 Location tiers", "## Done", "- [ ] **Stray:** left in Done"].join("\n"));
  assert.deepStrictEqual(items.map((i) => [i.section, i.text]), [["Next", "**AH tab:** a tab in the AH."], ["Later", "Location tiers"]]);
  const dev = inDevOf({ addon: "A", title: "Addon" }, [
    { title: "Ledger tab", headRefName: "feature/ledger", createdAt: "2026-12-03T10:00:00Z" },
    { title: "Lag reports", headRefName: "feat/lag", createdAt: "2026-12-03T11:00:00Z" },
    { title: "Fix a crash", headRefName: "fix/crash", createdAt: "2026-12-04T10:00:00Z" },
    { title: "CI tweak", headRefName: "chore/ci", createdAt: "2026-12-04T10:00:00Z" }]);
  assert.deepStrictEqual(dev.map((d) => [d.name, d.status]), [["Ledger tab", "indev"], ["Lag reports", "indev"]]);
});

test("the changelog and backlog come from origin's default branch, not a checkout left on a feature branch", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "modtodo-features-"));
  try {
    const env = { ...process.env, GIT_AUTHOR_DATE: "2026-11-01T00:00:00Z", GIT_COMMITTER_DATE: "2026-11-01T00:00:00Z" };
    const run = (cwd, ...a) => execFileSync("git", a, { cwd, env, stdio: "ignore" });
    const dir = path.join(root, "work"), bare = path.join(root, "origin.git");
    fs.mkdirSync(dir);
    run(dir, "init", "-q", "-b", "main");
    fs.writeFileSync(path.join(dir, "CHANGELOG.md"), "# Changelog\n\n## [Unreleased]\n\n### Added\n- **Ledger:** a tab.\n");
    fs.writeFileSync(path.join(dir, "BACKLOG.md"), "# Backlog\n\n## Next\n- [ ] **Old idea:** one.\n");
    run(dir, "add", "."); run(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "c");
    run(dir, "switch", "-q", "-c", "feature/x");
    // main moves on through another checkout: the release is cut there and pushed
    run(root, "clone", "-q", "--bare", dir, bare);
    run(bare, "symbolic-ref", "HEAD", "refs/heads/main"); // GitHub's default branch
    run(dir, "remote", "add", "origin", bare);
    const other = path.join(root, "other");
    run(root, "clone", "-q", "-b", "main", bare, other);
    fs.writeFileSync(path.join(other, "CHANGELOG.md"), "# Changelog\n\n## [Unreleased]\n\n## [1.1.0]\n\n### Added\n- **Ledger:** a tab.\n");
    fs.writeFileSync(path.join(other, "BACKLOG.md"), "# Backlog\n\n## Next\n- [x] **Old idea:** one.\n- [ ] **New idea:** two.\n");
    run(other, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "release"); run(other, "push", "-q", "origin", "main");
    const rels = [{ tagName: "v1.1.0", isPrerelease: true, publishedAt: "2026-12-01T10:00:00Z" }];
    const mod = { addon: "A", title: "Addon", dir };
    assert.deepStrictEqual(featuresOf(mod, rels).map((f) => [f.name, f.status, f.ver, f.prio]), [["Ledger", "beta", "1.1.0", 2]]);
    const { backlogOf } = require("../features.js");
    assert.deepStrictEqual(backlogOf(mod).map((b) => b.name), ["New idea"]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("priority levels: a leading P2 on a backlog line or a [P1] tag, taken out of the name", () => {
  const { parseBacklog, nameOf } = require("../features.js");
  const items = parseBacklog(["## Next", "- 10 P3 Seen history", "- [ ] P1 **AH tab:** a tab", "- [ ] **Plain:** no level `[P4]`"].join("\n"));
  const lv = (t) => { const m = /^P(\d)\+?\s+/.exec(t) || /\s*`?\[P(\d)\+?\]`?/.exec(t); return m && Number(m[1]); };
  assert.deepStrictEqual(items.map((i) => lv(i.text)), [3, 1, 4]);
  assert.strictEqual(nameOf("Seen history"), "Seen history");
});
