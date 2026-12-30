#!/usr/bin/env node
// Your public mods' features and where each stands: not released, in a Beta, or released, with the date it
// got there. Mod Todo shows the list at every character login (/mtd features).
//
//   node tools/features.js            refresh the list (asks GitHub) and write Tasks.lua everywhere
//   node tools/features.js --print [--json]   print the saved list, oldest status first
//
// Public mod: its TOC has X-Curse-Project-ID (it's on CurseForge). Feature: a bullet under "### Added" in the
// mod's CHANGELOG.md, named by its bold lead ("**Ledger:** ..." -> Ledger). Status: a GitHub release (full)
// at or after the feature's version -> released; else a Beta (a prerelease not named "(Alpha)") -> beta;
// else an alpha (a prerelease named "(Alpha)") -> alpha; else (Unreleased, a candidate) -> dev. Date: the first such release's publish date, or for dev
// the day the line went into the changelog (git blame).
// In development: an open pull request from a feature/ or feat/ branch (fix/, chore/ and ci/ ones aren't new features),
// dated by when it opened. Backlog: BACKLOG.md items not done yet ("- [ ] ..." or a numbered "- 3.1 ..." line,
// under any section but Done), dated by when the line was added; kept apart from the features.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { DATA, FEATURES: CACHE, readFeatures, readBacklog, myMods, buildTasks } = require("./store.js");
const { releases, isAlpha } = require("./ready.js");

const cmp = (a, b) => String(a).replace(/^v/, "").localeCompare(String(b).replace(/^v/, ""), undefined, { numeric: true });

// "## [1.1.0] - 2026-11-30", "## 1.0.1 (2026-12-02)", "## [Unreleased]" -> sections of Added bullets
function parseChangelog(text) {
  const out = [];
  let ver, added = false, cur = null;
  text.split(/\r?\n/).forEach((l, i) => {
    const h2 = /^## \[?([^\]\s(]+)\]?/.exec(l);
    if (h2) { ver = /^unreleased$/i.test(h2[1]) ? null : h2[1]; added = false; cur = null; return; }
    if (/^### /.test(l)) { added = /^### Added/i.test(l); cur = null; return; }
    if (ver === undefined || !added) return;
    const b = /^[-*] (.*)/.exec(l);
    if (b) out.push(cur = { ver, line: i + 1, text: b[1] });
    else if (cur && /^\s+\S/.test(l)) cur.text += " " + l.trim();
    else cur = null;
  });
  return out;
}

// A priority level: "P2" leading the text (a backlog line: "- 10 P3 ...", "- [ ] P3 **Name:** ...") or a
// [P2] tag anywhere. Returns [level or undefined, text without it].
// A feature's level comes from where it stands, never from a tag (the changelog ships with the zip and
// goes onto CurseForge): waiting for its first Beta (a candidate, or only an alpha) P1, in a Beta waiting
// to be promoted P2, on an open feature PR P3; released ones have none. The user can still pick another
// in game.
const STAGE_LEVEL = { dev: 1, alpha: 1, beta: 2, indev: 3 };
function levelOf(text) {
  const m = /^P(\d)\+?\s+/.exec(text) || /\s*`?\[P(\d)\+?\]`?/.exec(text);
  return m ? [Number(m[1]), text.replace(m[0], m.index === 0 ? "" : " ").trim()] : [undefined, text];
}

function nameOf(text) {
  const t = text.replace(/\s+/g, " ").trim();
  const bold = /^\*\*(.+?)\*\*/.exec(t);
  // no bold lead: the first clause, before a colon, period, semicolon, dash or bracket
  let n = (bold ? bold[1] : t.split(/: |\. |; | - | \(/)[0]).replace(/[`*]/g, "").replace(/[:.,]\s*$/, "").trim();
  if (n.length > 60) n = n.slice(0, 60).replace(/[\s,/]+\S*$/, "") + "...";
  return n;
}

// The branch releases are cut from: origin's default branch (origin/HEAD, else origin/main or master), after a
// quiet fetch, so a checkout left on a feature branch can't hide a release. null without a remote: then the
// working tree is read, as before.
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
const gitOut = (dir, args) => execFileSync("git", args, { cwd: dir, env: GIT_ENV, encoding: "utf8", maxBuffer: 64 << 20,
  timeout: 30000, stdio: ["ignore", "pipe", "ignore"] });
const defaults = new Map();
function defaultRef(dir) {
  if (defaults.has(dir)) return defaults.get(dir);
  let ref = null;
  try {
    if (gitOut(dir, ["remote"]).split(/\r?\n/).includes("origin")) {
      if (!process.env.MODTODO_NO_FETCH) try { gitOut(dir, ["fetch", "--quiet", "origin"]); } catch { /* offline: last fetched */ }
      let head = null;
      try { head = gitOut(dir, ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"]).trim().replace(/^refs\/remotes\//, ""); } catch { /* not set */ }
      for (const r of [head, "origin/main", "origin/master"].filter(Boolean)) {
        try { gitOut(dir, ["rev-parse", "--verify", "--quiet", r + "^{commit}"]); ref = r; break; } catch { /* no such branch */ }
      }
    }
  } catch { /* not a repo */ }
  defaults.set(dir, ref);
  return ref;
}

// A file as the default branch has it ({ text, ref }), or the working tree's copy ({ text, ref: null }); null if neither.
function readMain(dir, file) {
  const ref = defaultRef(dir);
  if (ref) try { return { text: gitOut(dir, ["show", ref + ":" + file]), ref }; } catch { /* not on that branch */ }
  const p = path.join(dir, file);
  return fs.existsSync(p) ? { text: fs.readFileSync(p, "utf8"), ref: null } : null;
}

// line number -> unix time it was written, from git blame (uncommitted lines: now), at ref or in the working tree
function blame(dir, file, ref) {
  const out = {};
  try {
    const txt = execFileSync("git", ["blame", "--line-porcelain", ...(ref ? [ref] : []), "--", file], { cwd: dir, encoding: "utf8",
      maxBuffer: 64 << 20, timeout: 30000, stdio: ["ignore", "pipe", "ignore"] });
    let line, t;
    for (const l of txt.split("\n")) {
      const h = /^[0-9a-f]{40} \d+ (\d+)/.exec(l);
      if (h) line = Number(h[1]);
      else if (l.startsWith("author-time ")) { t = Number(l.slice(12)); out[line] = t; }
    }
  } catch { /* not committed */ }
  return out;
}

function featuresOf(mod, rels = releases(mod.dir), now = Math.floor(Date.now() / 1000)) {
  const log = readMain(mod.dir, "CHANGELOG.md");
  if (!log) return [];
  const when = blame(mod.dir, "CHANGELOG.md", log.ref);
  const first = (list) => list.length ? Math.min(...list.map((r) => Math.floor(Date.parse(r.publishedAt) / 1000))) : null;
  return parseChangelog(log.text).map((f) => {
    const after = f.ver ? rels.filter((r) => cmp(r.tagName, f.ver) >= 0) : [];
    const released = first(after.filter((r) => !r.isPrerelease));
    const beta = first(after.filter((r) => r.isPrerelease && !isAlpha(r)));
    const alpha = first(after.filter((r) => r.isPrerelease && isAlpha(r)));
    const status = released ? "released" : beta ? "beta" : alpha ? "alpha" : "dev";
    return { addon: mod.addon, mod: mod.title, name: nameOf(f.text), text: f.text.replace(/\s+/g, " ").slice(0, 400),
      ver: f.ver || "Unreleased", status, at: released || beta || alpha || when[f.line] || now, prio: STAGE_LEVEL[status] };
  });
}

const short = (t) => {
  const n = String(t).replace(/\s+/g, " ").trim();
  return n.length > 60 ? n.slice(0, 60).replace(/[\s,/]+\S*$/, "") + "..." : n;
};

// Open pull requests ([] without gh). MODTODO_GH_PRS='{"<repo dir name>":[{title,headRefName,createdAt}]}' stands in.
function openPRs(dir) {
  try {
    return process.env.MODTODO_GH_PRS ? JSON.parse(process.env.MODTODO_GH_PRS)[path.basename(dir)] || []
      : JSON.parse(execFileSync("gh", ["pr", "list", "--state", "open", "--limit", "100", "--json", "title,headRefName,createdAt"],
        { cwd: dir, encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "ignore"] }));
  } catch { return []; }
}
function inDevOf(mod, prs = openPRs(mod.dir)) {
  return prs.filter((p) => /^feat(ure)?\//.test(p.headRefName || "")).map((p) => ({ addon: mod.addon, mod: mod.title,
    name: short(p.title), text: p.title + " (" + p.headRefName + ")", ver: "open PR", status: "indev", prio: STAGE_LEVEL.indev, at: Math.floor(Date.parse(p.createdAt) / 1000) }));
}

function parseBacklog(text) {
  const out = [];
  let section = "", cur = null;
  text.split(/\r?\n/).forEach((l, i) => {
    const h = /^##+ (.+)/.exec(l);
    if (h) { section = h[1].trim(); cur = null; return; }
    const item = /^[-*] (?:\[ \] (.*)|(\d+(?:\.\d+)*[a-z]? .*))$/.exec(l);
    if (item && !/^done\b/i.test(section)) {
      const t = (item[1] || item[2]).replace(/^\d+(?:\.\d+)*[a-z]?\s+/, "");
      out.push(cur = { section: section.split(/ \(/)[0].slice(0, 14), line: i + 1, text: t });
    } else if (cur && /^\s+\S/.test(l)) cur.text += " " + l.trim();
    else cur = null;
  });
  return out;
}
function backlogOf(mod, now = Math.floor(Date.now() / 1000)) {
  const log = readMain(mod.dir, "BACKLOG.md");
  if (!log) return [];
  const when = blame(mod.dir, "BACKLOG.md", log.ref);
  return parseBacklog(log.text).map((b) => {
    const [prio, text] = levelOf(b.text);
    return { addon: mod.addon, mod: mod.title, name: nameOf(text),
      text: text.replace(/\s+/g, " ").slice(0, 400), ver: b.section, status: "backlog", at: when[b.line] || now, prio };
  });
}

const isPublic = (mod) => /^## X-Curse-Project-ID:\s*\d+/m.test(fs.readFileSync(path.join(mod.dir, mod.addon, mod.addon + ".toc"), "utf8"));

// Every public mod's features, oldest status first.
const byDate = (a, b) => a.at - b.at || a.mod.localeCompare(b.mod);
function collect(mods = myMods()) {
  return mods.filter(isPublic).flatMap((m) => [...featuresOf(m), ...inDevOf(m)]).sort(byDate);
}
function collectBacklog(mods = myMods()) {
  return mods.filter(isPublic).flatMap((m) => backlogOf(m)).sort(byDate);
}

// What changed between two lists: new features, status (or version) changes, and ones gone from a changelog.
// A new feature whose name had to be cut short has no bold lead in its changelog line: worth a look.
const LABEL = { backlog: "backlog", indev: "in development", dev: "not released", alpha: "alpha", beta: "Beta", released: "released" };
function diff(before, after) {
  // A backlog item may share a shipped feature's name ("Release box" in both): keep them apart.
  const key = (f) => (f.status === "backlog" ? "b|" : "f|") + f.addon + "|" + f.name;
  const old = new Map(before.map((f) => [key(f), f]));
  const out = [];
  for (const f of after) {
    const o = old.get(key(f));
    old.delete(key(f));
    if (!o) out.push(`  + ${f.mod}: ${f.name} (${LABEL[f.status]}, ${f.ver})` + (f.name.endsWith("...") ? "  check: no bold name in the changelog line" : ""));
    else if (o.status !== f.status || o.ver !== f.ver) out.push(`  ~ ${f.mod}: ${f.name}: ${LABEL[o.status]} ${o.ver} -> ${LABEL[f.status]} ${f.ver}`);
  }
  for (const o of old.values()) out.push(`  - ${o.mod}: ${o.name} (${o.status === "backlog" ? "done or gone from the backlog" : o.status === "indev" ? "PR closed or merged" : "gone from the changelog"})`);
  return out;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--print")) {
    const list = readFeatures();
    if (args.includes("--json")) return console.log(JSON.stringify(list, null, 2));
    for (const f of list) console.log(`${new Date(f.at * 1000).toISOString().slice(0, 10)}  ${f.status.padEnd(8)} ${f.mod.padEnd(28)} ${f.name}`);
    return;
  }
  const features = collect(), backlog = collectBacklog();
  const changes = diff([...readBacklog(), ...readFeatures()], [...backlog, ...features]);
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(CACHE, JSON.stringify({ at: Math.floor(Date.now() / 1000), features, backlog }, null, 1) + "\n");
  const n = (s) => features.filter((f) => f.status === s).length;
  console.log(`Backlog: ${backlog.length} items. Features: ${features.length} (${n("indev")} in development, ${n("dev")} not released, ${n("alpha")} alpha, ${n("beta")} in a Beta, ${n("released")} released)`);
  console.log(changes.length ? "Changed since the last refresh:\n" + changes.join("\n") : "No changes since the last refresh.");
  buildTasks();
}

module.exports = { parseChangelog, parseBacklog, nameOf, featuresOf, inDevOf, backlogOf, collect, collectBacklog, diff, refresh: main };
if (require.main === module) main();
