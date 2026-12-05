#!/usr/bin/env node
// Is a mod's Beta ready to promote to Release? The bar (dev-routine "Betas"): at least 3 days played with
// that version installed, every [release] row ticked, no open problem, and no Lua errors from it (each mod's
// gate reads BugGrabber; this leaves that to the mod's session). Read-only, safe any time.
//
//   node tools/ready.js [--addon X] [--json] [--sv <ModTodo.lua>]
//
// Version: the TOC Version installed in each client. Play days: the dates ModTodo saw it loaded (5 minutes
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

// When the Beta shipped: the GitHub release for its tag, else the tag's own date (the pushed vX.Y.Z tag is
// what CurseForge packages). MODTODO_SHIPPED='{"<repo dir name>#v1.3.0":"2026-12-01T00:00:00Z"}' stands in for both.
function shipped(dir, version) {
  const tag = "v" + norm(version);
  if (process.env.MODTODO_SHIPPED) return JSON.parse(process.env.MODTODO_SHIPPED)[path.basename(dir) + "#" + tag] || null;
  const opts = { cwd: dir, encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "ignore"] };
  for (const [cmd, a] of [["gh", ["release", "view", tag, "--json", "publishedAt", "-q", ".publishedAt"]],
    ["git", ["for-each-ref", "refs/tags/" + tag, "--format=%(creatordate:iso-strict)"]]]) {
    try { const out = execFileSync(cmd, a, opts).trim(); if (out) return new Date(out).toISOString(); } catch { /* next */ }
  }
  return null;
}
const norm = (v) => String(v).trim().replace(/^v/i, "");
const isRelease = (v) => /^\d+\.\d+\.\d+$/.test(norm(v));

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

// One readiness entry per installed version of the mod.
function readiness(mod, played = playedDays(), q = readQueue(), now = Date.now()) {
  const file = checklistOf(mod);
  const list = file ? rows(file) : [];
  const rel = list.filter((r) => r.tier === "release");
  const p = problems(mod, list, q);
  return installed(mod.addon).map((version) => {
    const days = [...((played[mod.addon] || {})[norm(version)] || [])].sort();
    const done = rel.filter((r) => r.ticked).length;
    const missing = [];
    if (!isRelease(version)) missing.push("a dev build, not a Beta");
    if (days.length < DAYS) missing.push(`${DAYS - days.length} more play day${DAYS - days.length === 1 ? "" : "s"}`);
    if (done < rel.length) missing.push(`${rel.length - done} [release] row${rel.length - done === 1 ? "" : "s"}: ${rel.filter((r) => !r.ticked).map((r) => r.id).join(", ")}`);
    if (p.count) missing.push(`${p.count} open problem${p.count === 1 ? "" : "s"}`);
    // the 7-day deadline. Blockers here are the open problems; Lua errors since it shipped and unanswered
    // bug reports are for the mod's session to check (its gate, its issues).
    const ship = isRelease(version) ? shipped(mod.dir, version) : null;
    const deadline = ship ? new Date(Date.parse(ship) + DEADLINE * DAY).toISOString() : null;
    const blockers = p.count ? [p.count + " open problem" + (p.count === 1 ? "" : "s")] : [];
    return { addon: mod.addon, version, days: days.length, lastDay: days[days.length - 1] || null,
      release: { done, total: rel.length }, problems: p, ready: !missing.length, missing,
      shipped: ship, deadline, deadlineDue: !!deadline && now >= Date.parse(deadline),
      daysLeft: deadline ? Math.max(0, Math.ceil((Date.parse(deadline) - now) / DAY)) : null, blockers };
  });
}

const line = (r) => `${r.addon.padEnd(28)} ${r.version.padEnd(28)} ${r.days} play day${r.days === 1 ? " " : "s"}  ` +
  `[release] ${r.release.done}/${r.release.total}  problems ${r.problems.count}  ` +
  (r.ready ? "READY to promote (check the gate for Lua errors)" : `not yet: ${r.missing.join("; ")}`) +
  (!r.shipped ? "" : !r.deadlineDue ? `  shipped ${r.shipped.slice(0, 10)}, ${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"} to the deadline`
    : r.blockers.length ? `  DEADLINE: blocked by ${r.blockers.join("; ")}` : "  DEADLINE: promote now (no blockers; check Lua errors and bug reports)");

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

module.exports = { readiness, playedDays, line, DAYS, DEADLINE };
if (require.main === module) main();
