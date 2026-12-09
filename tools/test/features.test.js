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
    { title: "Fix a crash", headRefName: "fix/crash", createdAt: "2026-12-04T10:00:00Z" },
    { title: "CI tweak", headRefName: "chore/ci", createdAt: "2026-12-04T10:00:00Z" }]);
  assert.deepStrictEqual(dev.map((d) => [d.name, d.status]), [["Ledger tab", "indev"]]);
});
