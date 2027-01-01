#!/usr/bin/env node
// Reads what ModTodo saved (at logout or /reload) and prints the answers, per addon. Read-only on the
// game's files, safe any time.
//
//   node tools/harvest.js --addon VendorFlip [--all] [--json]   new answers for that addon, then remembered as read
//   node tools/harvest.js [--sv <path to ModTodo.lua>]         every addon's answers, a report only: nothing is
//                                                                marked read, so each addon's session still sees its own
//
// What's been read is kept per addon, so one addon's session never hides another addon's answers.
// --all shows that addon's answers again, read or not.
//
// Each addon's block ends with what to write back to its checklist rows (tick, add problem, fix needs,
// check journal), with the row text. Only that mod's session writes its checklist.
//
// It also marks the queue: passed and proven tasks become done, failed ones failed, so the next Tasks.lua
// leaves them out. Requeue a fixed task (queue.js add with new text, or reopen) for a re-test.
const fs = require("fs");
const path = require("path");
const { load, arr } = require("./sv.js");
const { DATA, readQueue, patchQueue, modTodoSVs, buildTasks } = require("./store.js");
const { rowFor } = require("./checklists.js");
const { readiness, line } = require("./ready.js");

const args = process.argv.slice(2);
const flag = (k) => args.includes("--" + k);
const opt = (k) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : undefined; };
const SEEN = path.join(DATA, "harvested.json");

// An answer -> what to do on the checklist row. Bad time needs nothing.
function writeBack(r) {
  // Passed, but: the row passed; the note is about something nearby, a new problem of its own
  if (r.answer === "but") return r.journalFailed ? "add problem" : r.proven === false ? "check journal" : "tick + note";
  if (r.answer === "passed" || r.expected || (r.answer === "did" && r.proven)) return "tick";
  if (r.answer === "failed" || (r.answer === "did" && r.journalFailed)) return "add problem";
  if (r.answer === "wrong") return "fix needs";
  if (r.answer === "did") return "check journal";
  return null;
}

// { addon: [keys read] }. An older single list (before per-addon tracking) is dropped: it could hide answers.
const addon = opt("addon");
let seenByAddon = {};
try {
  const raw = JSON.parse(fs.readFileSync(SEEN, "utf8"));
  if (raw && !Array.isArray(raw)) seenByAddon = raw;
} catch { /* none yet */ }
const seen = new Set(addon && !flag("all") ? seenByAddon[addon] || [] : []);
const key = (r) => `${r.t}|${r.id}|${r.answer}`;
const results = [];
const learned = [], bads = [], rare = new Map(), levels = new Map();
let prio = null; // the newest order you set in game (any client or account)
for (const f of modTodoSVs(opt("sv"))) {
  const db = load(f).ModTodoDB;
  if (!db) continue;
  for (const r of arr(db.results)) if (!seen.has(key(r)) && (!opt("addon") || r.addon === opt("addon"))) results.push(r);
  if (db.learn) learned.push(db.learn);
  // priority levels you changed in game (the newest per item, across clients and accounts)
  for (const [k, o] of Object.entries(db.levels || {})) if (o && (!levels.has(k) || (levels.get(k).t || 0) < (o.t || 0))) levels.set(k, o);
  for (const r of arr(db.results)) if (r.answer === "bad") bads.push(r);
  // tests whose scenario rarely comes up in play (the game checks them once a minute)
  for (const [id, s] of Object.entries(db.state || {})) {
    if (s && s.samples >= 120 && (s.fits || 0) / s.samples < 0.03 && !s.status && (!opt("addon") || id.startsWith(opt("addon") + "/"))) {
      const prev = rare.get(id);
      if (!prev || prev.samples < s.samples) rare.set(id, s);
    }
  }
  if (db.prio && db.prio.at && (!prio || db.prio.at > prio.at)) prio = db.prio;
}
results.sort((a, b) => a.t - b.t);

if (flag("json")) {
  console.log(JSON.stringify(results, null, 2));
} else {
  const when = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ");
  const where = (c = {}) => [c.instance && c.instance !== "none" ? c.instance : c.rest ? "resting" : "field",
    `${c.class || "?"} ${c.level || "?"}`, c.zone, c.subzone, c.frames && `open: ${c.frames}`, c.mounted && "mounted",
    c.group && c.group !== "solo" && `${c.group}${c.company ? " (" + c.company + ")" : ""}`, c.doing,
    c.part && `${c.weekend ? "weekend" : "weekday"} ${c.part}`].filter(Boolean).join(", ");
  const byAddon = {};
  for (const r of results) (byAddon[r.addon || "?"] ||= []).push(r);
  for (const [addon, rs] of Object.entries(byAddon)) {
    console.log(addon);
    for (const r of rs) {
      const tag = r.answer === "did" ? (r.proven ? "did (proven)" : r.journalFailed ? "did (journal: FAILED)" : "did (unproven)") : r.answer === "but" ? "passed, but" : r.answer === "started" ? "part 1 done" : r.answer === "bad" && r.reason ? `bad (${r.reason})` : r.answer;
      console.log(`  ${String(r.step).padEnd(10)} ${(tag + (r.auto ? " auto" : "")).padEnd(22)} ${when(r.t)}  ${where(r.ctx)}` +
        (r.secs !== undefined ? `  ${r.secs}s` : "") + (r.note ? `\n             note: ${r.note}` : ""));
    }
    // what the mod's session writes back to its checklist (the source of truth), row by row
    const todo = rs.map((r) => [writeBack(r), r]).filter(([w]) => w);
    if (todo.length) console.log("  Write back to the checklist:");
    for (const [w, r] of todo) {
      const row = rowFor(addon, r.step);
      console.log(`    ${w.padEnd(12)} ${String(r.step).padEnd(10)} ${row ? row.text : "(not on the checklist)"}` +
        ((w === "add problem" || w === "tick + note") && r.note ? `\n                 ${w === "tick + note" ? "but" : "problem"}: ${r.note}` : ""));
    }
  }
  if (!results.length) console.log("No new answers" + (opt("addon") ? ` for ${opt("addon")}` : "") + ".");
  for (const l of learned) {
    const parts = Object.entries(l).map(([b, v]) => `${b} ${Number(v.avg).toFixed(1)} (${v.n} popups)`);
    if (parts.length) console.log("Learned tests per popup: " + parts.join(", "));
  }
  // levels you changed in game that the files don't say yet: the mod's session writes them in
  {
    const { readQueue: rq, readFeatures, readBacklog } = require("./store.js");
    const q = rq(), feats = [...readFeatures(), ...readBacklog()];
    const fileLevel = (k, o) => {
      if (o.kind === "task") { const t = q.tasks.find((x) => "task:" + x.id === k); return t && t.prio; }
      const f = feats.find((x) => x.addon === o.addon && x.name === o.name && (o.kind === "backlog") === (x.status === "backlog"));
      return f && f.prio;
    };
    // a feature's level comes from its stage, so there's nothing to write, unless BACKLOG.md has a line for it
    const backlogLine = (o) => readBacklog().find((x) => x.addon === o.addon && x.name === o.name);
    const todo = [...levels].filter(([k, o]) => (!opt("addon") || o.addon === opt("addon"))
      && (o.kind === "feature" ? backlogLine(o) && backlogLine(o).prio !== o.p : fileLevel(k, o) !== o.p));
    if (todo.length) {
      console.log("Priority levels changed in game (write each into the checklist row as [Pn], or the BACKLOG.md line as Pn; never into CHANGELOG.md):");
      for (const [k, o] of todo) {
        const where = o.kind === "task" ? `row ${o.step}  ${(rowFor(o.addon, o.step) || {}).text || ""}` : `BACKLOG.md "${o.name}"${o.kind === "feature" ? " (a feature's line there)" : ""}`;
        console.log(`  ${String(o.addon).padEnd(22)} P${o.p} (was P${o.was ?? 3})  ${where}`);
      }
    }
  }
  if (rare.size) {
    console.log("Rare in play (offered first when they fit; keep each to its simplest, least disruptive steps, and queue it --rare):");
    for (const [id, s] of rare) console.log(`  ${id.padEnd(28)} fit ${Math.round(100 * (s.fits || 0) / s.samples)}% of ${s.samples} minutes checked`);
  }
  // why it was a bad time, across every saved answer: what Mod Todo learns from (see /mtd moments)
  if (!opt("addon") && bads.length) {
    const count = {};
    for (const r of bads) {
      const c = r.ctx || {};
      const k = `${r.reason || "no reason"}${c.part ? ` (${c.weekend ? "weekend" : "weekday"} ${c.part}${c.company && c.company !== "solo" ? ", " + c.company : ""})` : ""}`;
      count[k] = (count[k] || 0) + 1;
    }
    console.log("Bad times: " + Object.entries(count).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}x ${k}`).join(", "));
  }
  if (prio) {
    const mine = new Set(require("./store.js").myMods().map((m) => m.addon)); // a dropped mod stays in the saved order
    const order = arr(prio.order).filter((a) => mine.has(a)).map((a, i) => `${i + 1}. ${a}${a === prio.urgent ? " (URGENT)" : ""}`);
    console.log(`Mod priorities for the next rollout (set ${when(prio.at)}): ${order.join(", ")}`);
  }
  // mods you moved to other groups in the priority window, which groups.json doesn't have yet
  {
    const groups = require("./groups.js");
    const list = groups.moves(modTodoSVs(opt("sv"))).filter((m) => !addon || m.addon === addon);
    if (list.length) console.log(["Mods moved to other groups in game (the Mod Todo session writes them in: tools/groups.js accept):", ...groups.moveLines(list)].join("\n"));
  }
  // the release bar for this mod's installed Beta (tools/ready.js)
  const mod = addon && require("./store.js").myMods().find((m) => m.addon === addon);
  if (mod) for (const r of readiness(mod)) console.log("Release bar: " + line(r).replace(/ {2,}/g, "  "));
}

// Mark the queue and remember what was shown.
const q = readQueue();
let marked = 0;
const patch = {};
for (const r of results) {
  const t = q.tasks.find((x) => x.id === r.id && x.rev === r.rev);
  if (!t || t.status !== "open") continue;
  const done = r.answer === "passed" || (r.answer === "but" && r.proven !== false && !r.journalFailed) || (r.answer === "did" && r.proven) || r.expected;
  const failed = (r.answer === "failed" && !r.expected) || ((r.answer === "did" || r.answer === "but") && r.journalFailed);
  if (done || failed) { t.status = done ? "done" : "failed"; t.answeredAt = r.t; patch[t.id] = { _rev: t.rev, status: t.status, answeredAt: r.t }; marked++; }
}
if (marked && !opt("sv")) { patchQueue(patch); buildTasks(() => {}); }
if (addon && !opt("sv")) {
  fs.mkdirSync(DATA, { recursive: true });
  const read = new Set(seenByAddon[addon] || []);
  for (const r of results) read.add(key(r));
  seenByAddon[addon] = [...read];
  fs.writeFileSync(SEEN, JSON.stringify(seenByAddon));
}
