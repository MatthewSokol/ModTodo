#!/usr/bin/env node
// Each mod's release checklist is the source of truth for its tests. This reads them (TESTING.md,
// docs/release-checklist.md or docs/RELEASE.md in the mod's repo) and lines them up with the queue.
//
//   node tools/checklists.js                  per mod: open rows, playable rows, queued, not yet queued, stale
//   node tools/checklists.js --addon X        X's playable rows that aren't queued yet (to turn into tasks)
//   node tools/checklists.js --addon X --all  every open row, playable or not
//   node tools/checklists.js sync             close queued tasks whose row was ticked, retire ones whose row is gone,
//                                             and give queued tasks their row's tier ([beta], [release], [backlog])
//
// "Playable" is a first cut: open rows outside the release stage (3.x+),
// not Claude's own (auto executed), and not about setup (test profiles, zips, the pipeline, publishing).
// In a checklist that tags tiers ([beta], [release], [backlog] anywhere on the row), untagged rows are setup too.
// Read each one before queueing it; a row that changed since it was queued is listed as stale.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const { myMods, readQueue, writeQueue, buildTasks } = require("./store.js");

const FILES = ["TESTING.md", "docs/release-checklist.md", "docs/RELEASE.md"];
const SETUP = /<env>|wow-env|profile (clean|upgrade|disable|only|zip)|snapshot|\.zip\b|pipeline\.js|CurseForge|Wago|WoWInterface|release-check|\bthe gate\b/i;

const sig = (text) => crypto.createHash("sha1").update(text.replace(/\s+/g, " ").trim()).digest("hex").slice(0, 8);

function checklistOf(mod) {
  for (const f of FILES) { const p = path.join(mod.dir, f); if (fs.existsSync(p)) return p; }
  return null;
}

// A row's tier, from a [beta], [release] or [backlog] tag anywhere in it (taken out of its text, so adding
// one doesn't make the row look changed). No tag: backlog. beta: the bar for a Beta; release: the bar for
// promoting one to Release; backlog: the testing backlog, which never blocks.
const TIERS = ["beta", "release", "backlog"];
const TIER_TAG = /\s*`?\[(beta|release|backlog)\]`?/i;

// "- [ ] 2.2.1.3 text `tags`" or "- 2.1.1 text" -> { id, text, ticked, tier }
function rows(file) {
  const out = [];
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*[-*]\s+(?:\[([ xX])\]\s+)?(\d+(?:\.[0-9A-Za-z]+)+)\s+(.+?)\s*$/);
    if (!m) continue;
    const t = m[3].match(TIER_TAG);
    out.push({ id: m[2], text: m[3].replace(TIER_TAG, "").trim(), ticked: /x/i.test(m[1] || ""), tier: t ? t[1].toLowerCase() : undefined });
  }
  return out;
}
// A tier tag makes a row a test whatever its section number (only untagged rows in 3.x+ are left out).
const playable = (r) => !r.ticked && (r.tier || !/^[3-9]\./.test(r.id)) &&!/auto executed/.test(r.text) && !SETUP.test(r.text);

function rowFor(addon, step) {
  const mod = myMods().find((m) => m.addon === addon);
  const file = mod && checklistOf(mod);
  return file ? rows(file).find((r) => r.id === step) || null : null;
}

// queued tasks vs the checklist: ticked rows, gone rows, rows changed since they were queued
// A unit's rows are numbered 2.2.<PR>.n and queued on its branch, before main (or whatever is checked
// out) has them. Such a task isn't gone while PR #<PR> is open in that repo. If gh can't say (offline,
// no remote), keep it too: never retire a task on a guess. MODTODO_PR_STATE='{"<repo dir name>#36":"OPEN"}'
// stands in for gh in tests.
const prCache = new Map();
function prOpen(dir, step) {
  const m = /^2\.2\.(\d+)\.[0-9A-Za-z]+/.exec(step);
  if (!m) return false;
  const key = `${path.basename(dir)}#${m[1]}`;
  if (!prCache.has(key)) {
    let open;
    if (process.env.MODTODO_PR_STATE) open = JSON.parse(process.env.MODTODO_PR_STATE)[key] === "OPEN";
    else {
      try {
        open = execFileSync("gh", ["pr", "view", m[1], "--json", "state", "-q", ".state"],
          { cwd: dir, encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "ignore"] }).trim() === "OPEN";
      } catch { open = true; } // gh couldn't say: keep it
    }
    prCache.set(key, open);
  }
  return prCache.get(key);
}

// [beta] and [release] rows block a release: they stay on its checklist and are never offered in game.
// Once a Beta, a promotion or the deadline leaves one unticked, its session retags it [backlog] and it's
// queued (or a held task comes back by itself).
const blocking = (tier) => tier === "beta" || tier === "release";

// Queued tasks that no longer match their row: gone, ticked, changed, blocking (a [beta] or [release] row:
// held, its answers kept), unheld (a held task whose row is [backlog] now) or tier (an old tier to clear).
function stale(mod, list, q) {
  const byId = new Map(list.map((r) => [r.id, r]));
  const out = [];
  for (const t of q.tasks) {
    if (t.addon !== mod.addon || (t.status !== "open" && t.status !== "held")) continue;
    const r = byId.get(t.step);
    if (!r) {
      if (t.status === "open" && blocking(t.tier)) out.push({ t, why: "blocking" }); // a page checklist's --tier
      else if (!prOpen(mod.dir, t.step)) out.push({ t, why: "gone" });
    } else if (r.ticked) out.push({ t, why: "ticked" });
    else if (t.status === "held") { if (!blocking(r.tier)) out.push({ t, why: "unheld", r }); }
    else if (blocking(r.tier)) out.push({ t, why: "blocking", r }); // held first: a reworded [beta] row is still not offered
    else if (t.row && t.row !== sig(r.text)) out.push({ t, why: "changed", r });
    else if (t.tier) out.push({ t, why: "tier", r });
  }
  return out;
}

function main() {
  const args = process.argv.slice(2);
  const opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
  const addon = opt("--addon");
  const q = readQueue();
  const mods = myMods().filter((m) => !addon || m.addon === addon);
  if (args[0] === "sync") {
    let n = 0;
    for (const mod of mods) {
      const file = checklistOf(mod);
      // a checklist kept only on a page: the tools can't read its rows, so only a --tier beta/release task is held
      const found = file ? stale(mod, rows(file), q) : stale(mod, [], q).filter((x) => x.why === "blocking");
      for (const { t, why, r } of found) {
        if (why === "changed") { if (t.tier) { delete t.tier; n++; } console.log(`${t.id}: its row changed since it was queued; re-add it with the new text`); continue; }
        if (why === "tier") { delete t.tier; console.log(`${t.id}: tier backlog (from the checklist)`); n++; continue; }
        if (why === "blocking") { t.status = "held"; if (r) t.tier = r.tier; console.log(`${t.id}: held (a [${t.tier}] row blocks a release; it stays on the checklist)`); n++; continue; }
        if (why === "unheld") { t.status = "open"; delete t.tier; console.log(`${t.id}: open again (its row is backlog now)`); n++; continue; }
        t.status = why === "ticked" ? "done" : "removed";
        console.log(`${t.id}: ${t.status} (row ${why})`);
        n++;
      }
    }
    if (n) { writeQueue(q); buildTasks(); } else console.log("Nothing to close.");
    return;
  }
  for (const mod of mods) {
    const file = checklistOf(mod);
    if (!file) { if (!addon) console.log(`${mod.addon.padEnd(28)} no checklist file`); continue; }
    const list = rows(file);
    const queued = new Set(q.tasks.filter((t) => t.addon === mod.addon && t.status !== "removed" && t.status !== "held").map((t) => t.step));
    // once a checklist tags tiers, its untagged rows are setup steps (the pipeline, profiles), not tests
    const tiered = list.some((r) => r.tier);
    // only the testing backlog is offered: [beta] and [release] rows stay on the release checklist
    const play = list.filter((r) => playable(r) && (!tiered || r.tier) && !blocking(r.tier));
    const todo = play.filter((r) => !queued.has(r.id));
    const st = stale(mod, list, q);
    if (!addon) {
      console.log(`${mod.addon.padEnd(28)} ${String(list.filter((r) => !r.ticked).length).padStart(3)} open, ${String(play.length).padStart(3)} playable, ` +
        `${String(todo.length).padStart(3)} not queued${st.length ? `, ${st.length} stale` : ""}  (${path.relative(mod.dir, file)})`);
      continue;
    }
    console.log(`${mod.addon}: ${path.relative(mod.dir, file)}`);
    for (const r of args.includes("--all") ? list.filter((x) => !x.ticked) : todo) console.log(`  ${r.id.padEnd(12)} ${blocking(r.tier) ? `[${r.tier}] ` : ""}${r.text}`);
    for (const { t, why, r } of st) console.log(why === "tier" ? `  tier: ${t.id} is ${t.tier}, its row says backlog (sync applies it)`
      : why === "blocking" ? `  blocking: ${t.id} is a [${(r && r.tier) || t.tier}] row, never offered in game (sync holds it)`
      : why === "unheld" ? `  unheld: ${t.id}'s row is backlog now (sync offers it again)` : `  stale: ${t.id} (row ${why})`);
  }
}

module.exports = { rows, playable, rowFor, sig, checklistOf, TIERS, blocking, stale };
if (require.main === module) main();
