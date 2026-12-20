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
const { myMods, readQueue, patchQueue, buildTasks } = require("./store.js");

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
// A row's priority level, from a [P2] tag (P0 fire ... P5+ simmering), also taken out of its text. No tag:
// undefined, which the game reads as the tier's default (re-tests and beta P1, release P2, else P3).
const PRIO_TAG = /\s*`?\[P(\d)\+?\]`?/i;

// "- [ ] 2.2.1.3 text `tags`" or "- 2.1.1 text" -> { id, text, ticked, tier }
function rows(file) {
  const out = [];
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*[-*]\s+(?:\[([ xX])\]\s+)?(\d+(?:\.[0-9A-Za-z]+)+)\s+(.+?)\s*$/);
    if (!m) continue;
    const t = m[3].match(TIER_TAG), p = m[3].match(PRIO_TAG);
    out.push({ id: m[2], text: m[3].replace(TIER_TAG, "").replace(PRIO_TAG, "").trim(), ticked: /x/i.test(m[1] || ""),
      tier: t ? t[1].toLowerCase() : undefined, prio: p ? Number(p[1]) : undefined });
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
// stands in for gh in tests. A checklist numbered another way names its PRs when the task is queued
// (queue.js add --pr 53,54): then the task stays while any of them is open, whatever its id.
const prCache = new Map();
function prOpen(dir, step, prs) {
  if (prs && prs.length) return prs.some((n) => prOpen1(dir, String(n)));
  const m = /^2\.2\.(\d+)\.[0-9A-Za-z]+/.exec(step);
  return m ? prOpen1(dir, m[1]) : false;
}
function prOpen1(dir, pr) {
  const key = `${path.basename(dir)}#${pr}`;
  if (!prCache.has(key)) {
    let open;
    if (process.env.MODTODO_PR_STATE) open = JSON.parse(process.env.MODTODO_PR_STATE)[key] === "OPEN";
    else {
      try {
        open = execFileSync("gh", ["pr", "view", pr, "--json", "state", "-q", ".state"],
          { cwd: dir, encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "ignore"] }).trim() === "OPEN";
      } catch { open = true; } // gh couldn't say: keep it
    }
    prCache.set(key, open);
  }
  return prCache.get(key);
}

// [beta] and [release] rows block a release: they're queued like the rest, carry their tier, and the game
// offers them first (after bug re-tests, the .retest rows), ahead of the testing backlog.
const blocking = (tier) => tier === "beta" || tier === "release";
const tierOf = (r) => (r && blocking(r.tier) ? r.tier : undefined);
const isRetest = (id) => /\.retest$/i.test(String(id));
// A mod's tests that still block a release: unticked [beta]/[release] and .retest rows on its checklist, and
// open queued tasks with a blocking tier or a .retest step (a page checklist only has those). Rows that
// aren't play tests (setup, a gate, a test profile: not playable, or skipped in the queue) don't count, since
// Mod Todo can't offer them. While any is left, the mod's testing backlog isn't queued: the user ships first.
function blockingRows(list, addon, q) {
  const skipped = new Set(q.tasks.filter((t) => t.addon === addon && (t.status === "skipped" || t.status === "removed")).map((t) => t.step));
  return list.filter((r) => !r.ticked && (blocking(r.tier) || isRetest(r.id)) && playable(r) && !skipped.has(r.id));
}
function blockersOf(addon, q) {
  const mod = myMods().find((m) => m.addon === addon);
  const file = mod && checklistOf(mod);
  const ids = new Set(file ? blockingRows(rows(file), addon, q).map((r) => r.id) : []);
  for (const t of q.tasks) if (t.addon === addon && t.status === "open" && (blocking(t.tier) || isRetest(t.step))) ids.add(t.step);
  return [...ids];
}

// Queued tasks that no longer match their row: gone, ticked, changed, unheld (held by an older Mod Todo,
// which kept blocking rows out of the game: open again, answers kept) or tier (the row's tier changed).
function stale(mod, list, q) {
  const byId = new Map(list.map((r) => [r.id, r]));
  const out = [];
  for (const t of q.tasks) {
    if (t.addon !== mod.addon) continue;
    const r = byId.get(t.step);
    // a skipped task keeps its row's level, so it sorts right if it's ever unskipped
    if (t.status === "skipped") { if (r && t.prio !== r.prio) out.push({ t, why: "prio", r }); continue; }
    if (t.status !== "open" && t.status !== "held") continue;
    if (t.status === "held" && (!r || !r.ticked)) { out.push({ t, why: "unheld", r }); continue; }
    if (!r) { if (!prOpen(mod.dir, t.step, t.pr)) out.push({ t, why: "gone" }); }
    else if (r.ticked) out.push({ t, why: "ticked" });
    else if (t.row && t.row !== sig(r.text)) out.push({ t, why: "changed", r });
    else if (t.tier !== tierOf(r) || t.prio !== r.prio) out.push({ t, why: "tier", r });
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
    const touched = new Set();
    for (const mod of mods) {
      const file = checklistOf(mod);
      // a checklist kept only on a page: the tools can't read its rows, so only a held task is opened again
      const found = file ? stale(mod, rows(file), q) : stale(mod, [], q).filter((x) => x.why === "unheld");
      for (const { t, why, r } of found) {
        touched.add(t);
        const setTier = (tier) => { if (tier) t.tier = tier; else delete t.tier; };
        const setPrio = () => { if (r && r.prio !== undefined) t.prio = r.prio; else delete t.prio; };
        if (why === "changed") { if (t.tier !== tierOf(r) || t.prio !== r.prio) { setTier(tierOf(r)); setPrio(); n++; } console.log(`${t.id}: its row changed since it was queued; re-add it with the new text`); continue; }
        if (why === "tier") { setTier(tierOf(r)); setPrio(); console.log(`${t.id}: tier ${t.tier || "backlog"}${t.prio !== undefined ? `, P${t.prio}` : ""} (from the checklist)`); n++; continue; }
        if (why === "prio") { setPrio(); touched.add(t); console.log(`${t.id}: level P${t.prio ?? "-"} (skipped; from the checklist)`); n++; continue; }
        if (why === "unheld") { t.status = "open"; if (r) { setTier(tierOf(r)); setPrio(); } console.log(`${t.id}: open again${t.tier ? ` ([${t.tier}] blocks a release: offered first)` : ""}`); n++; continue; }
        t.status = why === "ticked" ? "done" : "removed";
        console.log(`${t.id}: ${t.status} (row ${why})`);
        n++;
      }
    }
    if (n) {
      // worked out on the copy read at the start (checking rows and PRs takes a while); applied, field by
      // field, to the newest queue under its lock, so another tool's changes meanwhile aren't lost
      const patch = {};
      for (const t of touched) patch[t.id] = { _rev: t.rev, status: t.status, tier: t.tier, prio: t.prio };
      patchQueue(patch);
      buildTasks();
    } else console.log("Nothing to close.");
    return;
  }
  for (const mod of mods) {
    const file = checklistOf(mod);
    if (!file) { if (!addon) console.log(`${mod.addon.padEnd(28)} no checklist file`); continue; }
    const list = rows(file);
    const queued = new Set(q.tasks.filter((t) => t.addon === mod.addon && t.status !== "removed").map((t) => t.step));
    // once a checklist tags tiers, its untagged rows are setup steps (the pipeline, profiles), not tests
    const tiered = list.some((r) => r.tier);
    const play = list.filter((r) => playable(r) && (!tiered || r.tier));
    // backlog rows wait while anything still blocks the release
    const holdBacklog = blockingRows(list, mod.addon, q).length > 0;
    const todo = play.filter((r) => !queued.has(r.id) && (!holdBacklog || blocking(r.tier) || isRetest(r.id)));
    const st = stale(mod, list, q);
    if (!addon) {
      console.log(`${mod.addon.padEnd(28)} ${String(list.filter((r) => !r.ticked).length).padStart(3)} open, ${String(play.length).padStart(3)} playable, ` +
        `${String(todo.length).padStart(3)} not queued${st.length ? `, ${st.length} stale` : ""}  (${path.relative(mod.dir, file)})`);
      continue;
    }
    console.log(`${mod.addon}: ${path.relative(mod.dir, file)}${holdBacklog ? "  (release-blocking rows left: backlog rows wait until they're done)" : ""}`);
    for (const r of args.includes("--all") ? list.filter((x) => !x.ticked) : todo) console.log(`  ${r.id.padEnd(12)} ${blocking(r.tier) ? `[${r.tier}] ` : ""}${r.text}`);
    for (const { t, why, r } of st) console.log(why === "tier" ? `  tier: ${t.id} is ${t.tier || "backlog"} P${t.prio ?? "-"}, its row says ${tierOf(r) || "backlog"} P${r.prio ?? "-"} (sync applies it)`
      : why === "unheld" ? `  unheld: ${t.id} is held (sync offers it again)` : `  stale: ${t.id} (row ${why})`);
  }
}

module.exports = { rows, playable, rowFor, sig, checklistOf, TIERS, blocking, stale, blockersOf, isRetest };
if (require.main === module) main();
