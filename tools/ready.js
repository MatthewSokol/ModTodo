#!/usr/bin/env node
// Is a mod's Beta ready to promote to Release? The bar (dev-routine "Betas"): at least 3 days played with
// that Beta (or a later dev build that contains it) installed, every [release] row ticked, no open problem, and no Lua errors from it (each mod's
// gate reads BugGrabber; this leaves that to the mod's session). Read-only, safe any time.
//
//   node tools/ready.js [--addon X] [--json] [--sv <ModTodo.lua>]
//
// Beta: the newest shipped one (GitHub prerelease, else the newest plain vX.Y.Z tag), whatever is installed. Play days: the dates ModTodo saw it loaded (5 minutes
// or more in the world), joined across clients and accounts. Problems: unticked .fix/.retest rows, the
// checklist's "Open problems: N", and tests that failed in Mod Todo and weren't re-queued.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { load } = require("./sv.js");
const { myMods, readQueue, clients, modTodoSVs } = require("./store.js");
const { rows, checklistOf } = require("./checklists.js");

const DAYS = 3;
const DEADLINE = 7; // a Beta not promoted or replaced within 7 days is promoted without asking, unless blocked
const DAY = 86400000;
const PLAIN = /^v\d+\.\d+\.\d+$/;
const norm = (v) => String(v).trim().replace(/^v/i, "");

const git = (dir, a) => execFileSync("git", a, { cwd: dir, encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "ignore"] }).trim();

// The mod's newest Beta, whatever build is installed. Only a GitHub prerelease is a Beta: a plain tag marks
// a Beta, a promoted Release and an old alpha alike, so a deadline never fires on a guess. Looks at the newest
// plain vX.Y.Z (GitHub release or tag): a prerelease -> { tag, shipped, source: "prerelease" }; a full
// release -> null (promoted, no Beta waiting); a prerelease named "(Alpha)" -> { tag, alpha: true }; no GitHub
// release -> { tag, unknown: true }.
// MODTODO_GH_RELEASES='{"<repo dir name>":[{tagName,name,isPrerelease,publishedAt}]}' stands in for gh (tests).
// A repo's GitHub releases with a plain vX.Y.Z tag ([] without gh, offline or no remote).
function releases(dir) {
  try {
    return (process.env.MODTODO_GH_RELEASES ? JSON.parse(process.env.MODTODO_GH_RELEASES)[path.basename(dir)] || []
      : JSON.parse(execFileSync("gh", ["release", "list", "--limit", "50", "--json", "tagName,name,isPrerelease,publishedAt"],
        { cwd: dir, encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "ignore"] }))).filter((r) => PLAIN.test(r.tagName));
  } catch { return []; }
}
const isAlpha = (r) => /\(Alpha\)/i.test(r.name || ""); // "<Name> vX.Y.Z (Alpha)": never a Beta

function beta(dir) {
  const rels = releases(dir); // none: every tag stays unknown
  let tags = [];
  try { tags = git(dir, ["tag", "-l", "v*"]).split(/\r?\n/).filter((t) => PLAIN.test(t)); } catch { /* not a repo */ }
  const tag = [...new Set([...tags, ...rels.map((r) => r.tagName)])].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
  if (!tag) return null;
  const rel = rels.find((r) => r.tagName === tag);
  if (!rel) return { tag, unknown: true };
  if (!rel.isPrerelease) return null;
  if (isAlpha(rel)) return { tag, alpha: true };
  return { tag, shipped: new Date(rel.publishedAt).toISOString(), source: "prerelease" };
}

// Does an installed build contain the Beta's code? The Beta itself; a dev build whose git describe hash
// has the tag as an ancestor (vX.Y.Z-N-g<hash>, candidate/...-g<hash>, or a bare hash); if the hash isn't
// in the repo, a describe that starts with the tag. A build from before the tag doesn't.
const ancestry = new Map();
function contains(dir, tag, v) {
  if (norm(v) === norm(tag)) return "beta";
  const m = /(?:^|-g)([0-9a-f]{7,40})(?:-dirty)?$/.exec(v);
  if (!m) return null;
  const key = `${dir}|${tag}|${m[1]}`;
  if (!ancestry.has(key)) {
    let ok;
    try { execFileSync("git", ["merge-base", "--is-ancestor", tag, m[1]], { cwd: dir, stdio: "ignore", timeout: 15000 }); ok = true; }
    catch (e) { ok = e.status === 1 ? false : new RegExp(`^v?${norm(tag).replace(/\./g, "\.")}-\d+-g`).test(v); }
    ancestry.set(key, ok);
  }
  return ancestry.get(key) ? "dev" : null;
}

// { addon: { normalized version: Set of dates } } from every ModTodo.lua
function playedDays(svs = modTodoSVs()) {
  const out = {};
  for (const f of svs) {
    const db = load(f).ModTodoDB;
    for (const [addon, per] of Object.entries((db && db.played) || {})) {
      for (const [v, e] of Object.entries(per || {})) {
        const set = ((out[addon] ||= {})[norm(v)] ||= new Set());
        for (const d of Object.values((e && e.days) || {})) set.add(d);
      }
    }
  }
  return out;
}

// The installed versions of an addon, across clients (usually one).
function installed(addon) {
  const vs = new Set();
  for (const c of clients()) {
    const toc = path.join(c, "Interface", "AddOns", addon, addon + ".toc");
    if (!fs.existsSync(toc)) continue;
    const m = fs.readFileSync(toc, "utf8").match(/^## Version:\s*(.+?)\s*$/m);
    if (m && !m[1].includes("@")) vs.add(m[1]);
  }
  return [...vs];
}

function problems(mod, list, q) {
  const fixes = list.filter((r) => !r.ticked && /\.(fix|retest)$/i.test(r.id)).map((r) => r.id);
  const file = checklistOf(mod);
  const header = file ? Number((fs.readFileSync(file, "utf8").match(/Open problems:\s*(\d+)/) || [])[1] || 0) : 0;
  const failed = q.tasks.filter((t) => t.addon === mod.addon && t.status === "failed").map((t) => t.step);
  return { count: Math.max(header, fixes.length) + failed.length, fixes, header, failed };
}

// One readiness entry per mod that has a Beta waiting or a build installed.
function readiness(mod, played = playedDays(), q = readQueue(), now = Date.now()) {
  const file = checklistOf(mod);
  const list = file ? rows(file) : [];
  const rel = list.filter((r) => r.tier === "release");
  const p = problems(mod, list, q);
  const inst = installed(mod.addon);
  const b = beta(mod.dir);
  if (!b && !inst.length) return [];
  // play days toward the Beta's soak: on the Beta itself, or on a later dev build that contains it
  const onBeta = new Set(), onDev = new Set();
  for (const [v, dates] of Object.entries(b && !b.unknown && !b.alpha ? played[mod.addon] || {} : {})) {
    const kind = contains(mod.dir, b.tag, v);
    for (const d of dates) if (kind === "beta") onBeta.add(d); else if (kind === "dev") onDev.add(d);
  }
  const days = [...new Set([...onBeta, ...onDev])].sort();
  const done = rel.filter((r) => r.ticked).length;
  const missing = [];
  if (!b) missing.push("no Beta shipped");
  else if (b.alpha) missing.push("alpha only, no Beta yet");
  else if (b.unknown) missing.push(`status unknown: no GitHub release for ${b.tag}`);
  if (days.length < DAYS) missing.push(`${DAYS - days.length} more play day${DAYS - days.length === 1 ? "" : "s"}`);
  // no [release] rows at all is a checklist this can't read (a page) or one not tagged yet: never READY on that
  if (!rel.length) missing.push(file ? "no [release] rows in the checklist" : "no checklist file to read [release] rows from");
  if (done < rel.length) missing.push(`${rel.length - done} [release] row${rel.length - done === 1 ? "" : "s"}: ${rel.filter((r) => !r.ticked).map((r) => r.id).join(", ")}`);
  if (p.count) missing.push(`${p.count} open problem${p.count === 1 ? "" : "s"}`);
  // the 7-day deadline. Blockers here are the open problems; Lua errors since it shipped and unanswered
  // bug reports are for the mod's session to check (its gate, its issues).
  const ship = b && b.shipped;
  const deadline = ship ? new Date(Date.parse(ship) + DEADLINE * DAY).toISOString() : null;
  const blockers = p.count ? [p.count + " open problem" + (p.count === 1 ? "" : "s")] : [];
  return [{ addon: mod.addon, beta: b && !b.alpha ? b.tag : null, source: b && !b.unknown && !b.alpha ? b.source : null, unknown: !!(b && b.unknown), alpha: b && b.alpha ? b.tag : null, installed: inst, days: days.length,
    daysOnBeta: onBeta.size, daysOnDev: days.length - [...onBeta].length, lastDay: days[days.length - 1] || null,
    release: { done, total: rel.length }, problems: p, ready: !missing.length, missing,
    shipped: ship || null, deadline, deadlineDue: !!deadline && now >= Date.parse(deadline),
    daysLeft: deadline ? Math.max(0, Math.ceil((Date.parse(deadline) - now) / DAY)) : null, blockers }];
}

const line = (r) => `${r.addon.padEnd(28)} ${(r.alpha ? "Alpha " + r.alpha : !r.beta ? "no Beta" : r.unknown ? r.beta + "?" : "Beta " + r.beta).padEnd(14)} ` +
  `${r.days} play day${r.days === 1 ? "" : "s"}${r.daysOnDev ? ` (${r.daysOnBeta} on the Beta, ${r.daysOnDev} on later dev builds)` : ""}  ` +
  `[release] ${r.release.done}/${r.release.total}  problems ${r.problems.count}  ` +
  (r.alpha ? "alpha only, no Beta yet" : r.unknown ? `status unknown: no GitHub release for ${r.beta}` : r.ready ? "READY to promote (check the gate for Lua errors)" : `not yet: ${r.missing.join("; ")}`) +
  (!r.shipped ? "" : !r.deadlineDue ? `  shipped ${r.shipped.slice(0, 10)}, ${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"} to the deadline`
    : r.blockers.length ? `  shipped ${r.shipped.slice(0, 10)}, DEADLINE: blocked by ${r.blockers.join("; ")}` : `  shipped ${r.shipped.slice(0, 10)}, DEADLINE: promote now (no blockers; check Lua errors and bug reports)`);


function main() {
  const args = process.argv.slice(2);
  const opt = (k) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : undefined; };
  const played = playedDays(modTodoSVs(opt("sv")));
  const q = readQueue();
  const out = myMods().filter((m) => !opt("addon") || m.addon === opt("addon")).flatMap((m) => readiness(m, played, q));
  if (args.includes("--json")) console.log(JSON.stringify(out, null, 2));
  else if (!out.length) console.log("Nothing installed" + (opt("addon") ? ` for ${opt("addon")}` : "") + ".");
  else for (const r of out) console.log(line(r));
}

module.exports = { readiness, playedDays, line, releases, isAlpha, DAYS, DEADLINE };
if (require.main === module) main();
