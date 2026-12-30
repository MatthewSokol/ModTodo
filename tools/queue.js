#!/usr/bin/env node
// The ModTodo queue: tests from any addon's checklist, waiting for a natural moment in game.
// Every change rebuilds Tasks.lua (in the repo and every installed copy) unless --no-sync.
//
//   node tools/queue.js add --addon VendorFlip --step 2.2.3 --text "Mail a stack to an alt" \
//        [--need frame=mail] [--need class=MAGE] [--proof VendorFlipDB:acc-mail-sent] [--priority 1] [--quick] [--rare] [--tier beta|release|backlog] [--prio 0-5] [--pr 53,54] [--expect failed]
// --pr: the open PR(s) a row not yet on main comes from, when the checklist isn't numbered 2.2.<PR>.n:
// checklists.js sync keeps the task while one of them is open
//   node tools/queue.js add ... --text "Set X, then reload whenever" --check "After a reload, X is still set" //        [--after reload|login|other] [--check-need ...]   two parts: done now, checked after the next reload or login
//   node tools/queue.js time --addon VendorFlip --step 2.2.3 --mins 5 [--check-mins 1]   change only the estimate
//   node tools/queue.js list [--addon VendorFlip] [--all]
//   node tools/queue.js remove --addon VendorFlip --step 2.2.3      (also: done, reopen)
//   node tools/queue.js needs                                       (what --need accepts)
//   node tools/queue.js skip --addon VendorFlip --step 2.1.3 --why "needs a clean install"   (not a play test)
//
// --proof names the addon's SavedVariables table and the test-journal step id that proves the step;
// with it the panel offers "Did it" and the journal can close the task by itself. Without it: "Passed".
// --quick marks a test that takes under a minute: the login popup offers those first.
// --rare marks a test whose scenario rarely comes up (a zone, an instance, a trainer, a class or level
// seldom played): when it fits, the game offers it first and says it's a rare chance. Write it as the
// simplest, least disruptive steps (one short action, no setup or travel); add warns when it looks long.
// The game also learns on its own which tests rarely fit.
// --mins N: about how many minutes the test takes (decimals fine), shown on its row; --check-mins for a
// two-part task's check. Without them the game guesses 1 (quick, or a check) or 3. Estimates never make
// a task new, so its answers and state stay.
// --tier beta|release|backlog (or the row's tag): a [beta] or [release] row blocks a release, so the game
// offers it ahead of the testing backlog (bug re-tests, .retest rows, come before both).
// --expect failed: the test is to click Failed (say, to try the note box); Failed with a note then counts as a pass.
const { NEEDS, FRAMES, readQueue, writeQueue, lockQueue, revOf, buildTasks } = require("./store.js");
const { sig, rowFor, TIERS, blockersOf, isRetest } = require("./checklists.js");

function parse(argv) {
  const o = { _: [], need: [], "check-need": [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { o._.push(a); continue; }
    const k = a.slice(2);
    if (k === "all" || k === "no-sync" || k === "quick" || k === "rare" || k === "force") { o[k] = true; continue; }
    const v = argv[++i];
    if (v === undefined) fail(`--${k} needs a value`);
    if (k === "need" || k === "check-need") o[k].push(v); else o[k] = v;
  }
  return o;
}
function fail(msg) { console.error(msg); process.exit(2); }
const sentences = (s) => (String(s).match(/[.!?](\s|$)/g) || []).length || 1;
const rareTooLong = (s) => String(s).length > 160 || sentences(s) > 2;
// --mins / --check-mins: a positive number of minutes. keep: leave the other one as it was.
function setMins(t, o, keep) {
  for (const [k, f] of [["mins", "mins"], ["check-mins", "checkMins"]]) {
    if (o[k] === undefined) { if (!keep) delete t[f]; continue; }
    const m = Number(o[k]);
    if (!(m > 0) || m > 120) fail(`--${k} takes minutes, more than 0 and at most 120`);
    t[f] = m;
  }
  if (o["check-mins"] !== undefined && !o.check && !keep) fail("--check-mins goes with --check");
}

function parseNeeds(list) {
  const needs = {};
  for (const n of list) {
    const m = /^([a-z]+)(?:=(.*))?$/.exec(n);
    if (!m) fail(`--need ${n}: write key=value, or just key for true`);
    const [, key, raw] = m;
    if (!NEEDS.includes(key)) fail(`--need ${key}: unknown. Known: ${NEEDS.join(", ")}`);
    let v = raw === undefined || raw === "true" ? true : raw === "false" ? false : raw;
    if (key === "class" || key === "faction") v = String(v).toUpperCase();
    if (key === "faction") v = v[0] + v.slice(1).toLowerCase();
    if (key === "frame") for (const f of String(v).split(",")) if (!FRAMES.includes(f.trim())) fail(`frame ${f}: known frames are ${FRAMES.join(", ")}`);
    needs[key] = v;
  }
  return needs;
}

function find(q, o) {
  if (!o.addon || !o.step) fail("--addon and --step are required");
  return q.tasks.find((t) => t.id === `${o.addon}/${o.step}`);
}

const now = () => Math.floor(Date.now() / 1000);
const o = parse(process.argv.slice(2));
const cmd = o._[0];
// the whole command runs under the queue's lock, on its newest copy (list and needs only read)
const unlock = ["add", "time", "remove", "done", "reopen", "skip"].includes(cmd) ? lockQueue() : () => {};
const q = readQueue();
let changed = false;

if (cmd === "add") {
  if (!o.text) fail("--text is required: what to try, in a sentence");
  const existing = find(q, o);
  const t = existing || { id: `${o.addon}/${o.step}`, addon: o.addon, step: o.step };
  t.text = o.text;
  t.needs = parseNeeds(o.need);
  if (o.proof) {
    const [sv, step] = o.proof.split(":");
    if (!sv || !step) fail("--proof is SavedVariablesName:journalStepId");
    t.proof = { sv, step };
  } else delete t.proof;
  if (o.priority) t.priority = Number(o.priority); else delete t.priority;
  if (o.quick) t.quick = true; else delete t.quick;
  // the open PR(s) the row comes from, for a checklist not numbered 2.2.<PR>.n: sync keeps the task while one is open
  if (o.pr !== undefined) {
    const prs = String(o.pr).split(",").map((s) => s.trim().replace(/^#/, ""));
    if (!prs.every((s) => /^\d+$/.test(s))) fail("--pr takes PR numbers: --pr 53 or --pr 53,54");
    t.pr = prs.map(Number);
  }
  if (o.rare) t.rare = true; else delete t.rare;
  if (o.rare && rareTooLong(o.text)) {
    console.warn(`warning: ${o.addon}/${o.step} is a rare scenario, but its text looks long (${o.text.length} chars, ${sentences(o.text)} sentences).` +
      " Cut it to the simplest, least disruptive steps: one short action, no setup or travel; move the rest to a --check or another row.");
  }
  setMins(t, o);
  if (o.expect && o.expect !== "failed") fail("--expect takes only: failed");
  if (o.expect) t.expect = o.expect; else delete t.expect;
  if (o.build) t.build = o.build;
  // two parts: do it now (--text), check it after the next /reload or a fresh login (--check)
  if (o.after && !o.check) fail("--after goes with --check");
  if (o.after && !["reload", "login", "other"].includes(o.after)) fail("--after takes reload, login or other (a different character)");
  if (o.check) {
    t.check = o.check; t.after = o.after || "reload"; t.checkNeeds = parseNeeds(o["check-need"]);
    if (t.needs.reload) fail("a two-part task needs no --need reload: its check waits for your next reload by itself");
  } else { delete t.check; delete t.after; delete t.checkNeeds; }
  // the checklist row it came from, so checklists.js can tell when the row changes, is ticked or goes away
  const row = rowFor(t.addon, t.step);
  if (row) t.row = sig(row.text); else delete t.row;
  if (o.tier && !TIERS.includes(o.tier)) fail("--tier takes beta, release or backlog");
  const tier = o.tier || (row && row.tier);
  if (tier === "beta" || tier === "release") t.tier = tier; else delete t.tier;
  // its priority level (P0 fire ... P5+ simmering): the row's [Pn] tag, or --prio for a page checklist
  if (o.prio !== undefined && !/^\d$/.test(o.prio)) fail("--prio takes a level from 0 to 9 (P0 fire, P1 blocker, P2 required, P3 nice to have, P4 if it fits, P5+ simmering)");
  const prio = o.prio !== undefined ? Number(o.prio) : row && row.prio;
  if (prio !== undefined) t.prio = prio; else delete t.prio;
  // the testing backlog waits until nothing blocks the mod's release (an open task can still be updated)
  if (!t.tier && !isRetest(t.step) && !(existing && existing.status === "open") && !o.force) {
    const b = blockersOf(t.addon, q).filter((id) => id !== t.step);
    if (b.length) fail(`${t.id} is a testing backlog row, and ${t.addon} still has ${b.length} release-blocking test${b.length === 1 ? "" : "s"} (${b.slice(0, 8).join(", ")}${b.length > 8 ? ", ..." : ""}). Queue those first; backlog rows wait until none is left (--force overrides).`);
  }
  const rev = revOf(t);
  // a changed task is a new task: fresh answers, and only journal entries from now on prove it
  if (t.rev !== rev || t.status !== "open") { t.rev = rev; t.added = now(); t.status = "open"; }
  if (!existing) q.tasks.push(t);
  changed = true;
  console.log(`${existing ? "updated" : "added"} ${t.id} (rev ${t.rev})`);
} else if (cmd === "time") {
  const t = find(q, o);
  if (!t) fail(`no task ${o.addon}/${o.step}`);
  if (o.mins === undefined && o["check-mins"] === undefined) fail("--mins or --check-mins is required");
  setMins(t, o, true);
  changed = true;
  console.log(`${t.id}: ${t.mins ?? "?"} min${t.check ? `, check ${t.checkMins ?? "?"} min` : ""}`);
} else if (cmd === "skip") {
  // a checklist row that isn't a play test (setup, a gate, a second player): checklists.js stops offering it
  if (!o.why) fail("--why is required: why this row isn't a play test");
  const t = find(q, o) || q.tasks[q.tasks.push({ id: `${o.addon}/${o.step}`, addon: o.addon, step: o.step }) - 1];
  t.status = "skipped"; t.why = o.why;
  const row = rowFor(o.addon, o.step); // its row's level, so checklists.js doesn't call it stale
  if (row && row.prio !== undefined) t.prio = row.prio;
  changed = true;
  console.log(`${t.id}: skipped (${o.why})`);
} else if (cmd === "remove" || cmd === "done" || cmd === "reopen") {
  const t = find(q, o);
  if (!t) fail(`no task ${o.addon}/${o.step}`);
  t.status = { remove: "removed", done: "done", reopen: "open" }[cmd];
  if (cmd === "reopen") t.added = now();
  changed = true;
  console.log(`${t.id}: ${t.status}`);
} else if (cmd === "list") {
  const rows = q.tasks.filter((t) => (!o.addon || t.addon === o.addon) && (o.all || t.status === "open"));
  for (const t of rows) {
    const needs = Object.entries(t.needs || {}).map(([k, v]) => (v === true ? k : `${k}=${v}`)).join(" ");
    console.log(`${t.status.padEnd(7)} ${t.id.padEnd(24)} ${t.proof ? "auto " : "     "}${t.tier ? `${t.tier} ` : ""}${t.mins ? `${t.mins}m ` : ""}${t.quick ? "quick " : ""}${t.rare ? "RARE " : ""}${t.text ?? ""}${t.status === "skipped" && t.why ? `${t.text ? "  " : ""}(skipped: ${t.why})` : ""}${needs ? `  [${needs}]` : ""}`);
  }
  console.log(`${rows.length} task${rows.length === 1 ? "" : "s"}`);
} else if (cmd === "needs") {
  console.log("--need keys: " + NEEDS.join(", "));
  console.log("frame values: " + FRAMES.join(", "));
  console.log("examples: class=MAGE  level=20-60  wild  rest  reload  instance=raid  zone=Blackwing Lair  item=6948:1  spell=587  group=party");
} else if (cmd === "sync") {
  changed = true;
} else {
  console.log("usage: queue.js add|time|list|remove|done|reopen|needs|sync (see the top of tools/queue.js)");
  process.exit(cmd ? 2 : 0);
}

if (changed) {
  if (cmd !== "sync") writeQueue(q);
  unlock();
  if (!o["no-sync"]) buildTasks();
}
