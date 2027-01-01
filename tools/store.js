// Shared by the ModTodo tools: where the queue lives, where the game is, and writing Tasks.lua.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const config = require("./config");

const REPO = path.join(__dirname, "..");
const DATA = config.dataDir;
const QUEUE = path.join(DATA, "queue.json");
const FEATURES = path.join(DATA, "features.json"); // written by tools/features.js
const readCache = (k) => { try { return JSON.parse(fs.readFileSync(FEATURES, "utf8"))[k] || []; } catch { return []; } };
const readFeatures = () => readCache("features");
const readBacklog = () => readCache("backlog");

// The needs ModTodo understands (keep in step with NEEDS in ModTodo/Context.lua).
const NEEDS = ["class", "level", "faction", "rest", "city", "wild", "reload", "instance", "zone", "subzone",
  "frame", "group", "mounted", "fishing", "item", "spell", "money", "addon"];
const FRAMES = ["mail", "auction", "merchant", "bank", "trainer", "trade", "flight", "guildbank"];

// The lists you picked for a mod: { AddonFolder: ["testing", "backlog"] } (tools/groups.js).
const GROUPS = path.join(DATA, "groups.json");
const readGroups = () => (fs.existsSync(GROUPS) ? JSON.parse(fs.readFileSync(GROUPS, "utf8")) : {});
function writeGroups(g) {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(GROUPS, JSON.stringify(g, null, 2) + "\n");
}

function readQueue() {
  if (!fs.existsSync(QUEUE)) return { tasks: [] };
  return JSON.parse(fs.readFileSync(QUEUE, "utf8"));
}
// Many sessions write the queue at once: each write goes to a temp file renamed over the queue (never a
// half-written file), and every read-modify-write holds a lock file (lockQueue / updateQueue), so one
// tool's changes can't overwrite another's.
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function writeQueue(q) {
  fs.mkdirSync(DATA, { recursive: true });
  const tmp = `${QUEUE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(q, null, 2) + "\n");
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, QUEUE); return; } catch (e) { if (i >= 40 || !["EPERM", "EACCES", "EBUSY"].includes(e.code)) throw e; sleep(25); } // a reader has it open
  }
}
const LOCK_STALE = 60 * 1000; // a lock older than this was left by a tool that died
function lockQueue(waitMs = 120 * 1000) {
  const lock = QUEUE + ".lock";
  fs.mkdirSync(DATA, { recursive: true });
  const until = Date.now() + waitMs;
  for (;;) {
    try { fs.writeFileSync(lock, String(process.pid), { flag: "wx" }); break; } catch (e) {
      if (e.code !== "EEXIST") throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE) { fs.unlinkSync(lock); continue; } } catch { continue; }
      if (Date.now() > until) throw new Error(`the queue is busy (${lock} is held by another tool); try again`);
      sleep(30 + Math.random() * 70);
    }
  }
  let held = true;
  const release = () => { if (held) { held = false; try { fs.unlinkSync(lock); } catch { /* gone */ } } };
  process.once("exit", release);
  return release;
}
// Change the newest queue under the lock: fn(q) changes it in place (return false to skip writing).
function updateQueue(fn) {
  const release = lockQueue();
  try {
    const q = readQueue();
    const out = fn(q);
    if (out !== false) writeQueue(q);
    return out;
  } finally { release(); }
}
// Apply per-task field changes worked out on an older read: { id: { field: value or undefined } }. With
// _rev, only while the task is still that revision (re-added meanwhile: it's a new task, left alone).
function patchQueue(patch) {
  return updateQueue((q) => {
    let n = 0;
    for (const t of q.tasks) {
      const p = patch[t.id];
      if (!p || (p._rev && p._rev !== t.rev)) continue;
      for (const [k, v] of Object.entries(p)) { if (k === "_rev") continue; if (v === undefined) delete t[k]; else t[k] = v; }
      n++;
    }
    return n ? n : false;
  });
}

// A task's revision: changes when what it asks changes, so the game treats it as a new task.
const revOf = (t) => crypto.createHash("sha1").update(JSON.stringify(t.check ? [t.text, t.needs, t.proof, t.check, t.after, t.checkNeeds]
  : [t.text, t.needs, t.proof])).digest("hex").slice(0, 8);

// WoW client folders that have ModTodo installed.
function wowRoots() {
  if (config.wowRoot) return [config.wowRoot].filter((r) => fs.existsSync(r)); // only that one
  const roots = [];
  roots.push("C:\\Program Files (x86)\\World of Warcraft", "C:\\Program Files\\World of Warcraft");
  return roots.filter((r) => fs.existsSync(r));
}
function clients() {
  const out = [];
  for (const root of wowRoots()) {
    for (const c of fs.readdirSync(root)) if (/^_\w+_$/.test(c)) out.push(path.join(root, c));
  }
  return out;
}
// Every account's ModTodo.lua across the installed clients (or the one given).
function modTodoSVs(only) {
  if (only) return [only];
  const out = [];
  for (const c of clients()) {
    const acc = path.join(c, "WTF", "Account");
    if (!fs.existsSync(acc)) continue;
    for (const a of fs.readdirSync(acc)) {
      const p = path.join(acc, a, "SavedVariables", "ModTodo.lua");
      if (fs.existsSync(p)) out.push(p);
    }
  }
  return out;
}
const installedFolders = () => clients().map((c) => path.join(c, "Interface", "AddOns", "ModTodo")).filter((p) => fs.existsSync(p));

// ---- Tasks.lua ----
const luaStr = (s) => '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\n").replace(/\|/g, "||") + '"';
function luaValue(v) {
  if (v === true || v === false) return String(v);
  if (typeof v === "number") return String(v);
  if (v && typeof v === "object") {
    const keys = Object.keys(v).sort();
    return "{ " + keys.map((k) => `${/^[A-Za-z_]\w*$/.test(k) ? k : "[" + luaStr(k) + "]"} = ${luaValue(v[k])}`).join(", ") + " }";
  }
  return luaStr(v);
}
const FIELDS = ["id", "addon", "step", "rev", "added", "text", "needs", "proof", "priority", "quick", "expect", "check", "after", "checkNeeds", "mins", "checkMins", "tier", "rare", "prio"];

// The user's own addons: every git repo directly under ~/code (or MODTODO_CODE) with an addon folder
// whose TOC matches it (Repo/Addon/Addon.toc). Folders starting with _ or . are skipped. The priority
// window lists all of them, tests or not.
const CODE = config.codeDir;
const lastCommit = (dir, sub) => {
  try {
    return Number(require("child_process").execFileSync("git", ["log", "-1", "--format=%ct", "--", sub],
      { cwd: dir, encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "ignore"] }).trim()) || 0;
  } catch { return 0; }
};
function myMods(root = CODE) {
  const seen = new Map();
  if (!fs.existsSync(root)) return [];
  for (const repo of fs.readdirSync(root).sort()) {
    const dir = path.join(root, repo);
    // a linked worktree (.git is a file) is a side branch; the main checkout is the truth
    if (/^[_.]/.test(repo) || !fs.existsSync(path.join(dir, ".git")) || fs.statSync(path.join(dir, ".git")).isFile()) continue;
    for (const addon of fs.readdirSync(dir).sort()) {
      const toc = path.join(dir, addon, addon + ".toc");
      if (!fs.existsSync(toc)) continue;
      const src = fs.readFileSync(toc, "utf8");
      const m = src.match(/^## Title:\s*(.+?)\s*$/m);
      // the plain name: no colour codes, no "(Mage Water & Food)" or "(Classic)" after it
      const title = m ? m[1].replace(/\|c[0-9a-fA-F]{8}|\|r/g, "").replace(/\s*\([^)]*\)\s*$/, "") : addon;
      const iface = ((src.match(/^## Interface:\s*(.+?)\s*$/m) || [])[1] || "").split(/[,\s]+/).map(Number).filter(Boolean);
      // several repos can hold one addon (a public mirror, a dev repo, a stale worktree): keep the one whose
      // addon folder has the newest commit, the one being worked on; on a tie, the first by name
      const mod = { addon, title, iface, dir, touched: lastCommit(dir, addon) };
      if (!seen.has(addon) || mod.touched > seen.get(addon).touched) seen.set(addon, mod);
    }
  }
  return [...seen.values()].map(({ touched, ...m }) => m);
}

const FEATURE_FIELDS = ["addon", "mod", "name", "text", "ver", "status", "at", "prio"];
function tasksLua(q, now = Math.floor(Date.now() / 1000), mods = myMods(), features = readFeatures(), backlog = readBacklog(),
  predicted = require("./predict.js").readPredictions(undefined, mods)) {
  const pred = (m) => {
    const p = predicted[m.addon];
    if (!p) return "";
    return `, score = ${luaValue(p.score)}` + (p.downloads !== undefined ? `, downloads = ${luaValue(p.downloads)}` : "") +
      (p.touched ? `, touched = ${luaStr(p.touched)}` : "") + (p.pending !== undefined ? `, pending = ${p.pending}` : "") +
      (p.why ? `, why = ${luaStr(p.why)}` : "") + (p.page ? `, page = ${luaStr(p.page)}` : "");
  };
  const open = q.tasks.filter((t) => t.status === "open");
  const lines = [
    "-- Generated by tools/build-tasks.js from the ModTodo queue. Don't edit: run tools/queue.js instead.",
    "-- The game reads this file at login and /reload.",
    `ModTodoTasks = { generated = ${now},`,
    `scored = ${Object.values(predicted).some((p) => p.pending !== undefined) ? "\"board\"" : "nil"},`, // which scores these are
    `mods = { ${mods.map((m) => `{ addon = ${luaStr(m.addon)}, title = ${luaStr(m.title)}, iface = { ${(m.iface || []).join(", ")} }${pred(m)} }`).join(", ")} },`,
    `groups = { ${Object.entries(readGroups()).map(([a, keys]) => `[${luaStr(a)}] = { ${keys.map(luaStr).join(", ")} }`).join(", ")} },`,
    "features = {",
    ...features.map((f) => "  { " + FEATURE_FIELDS.filter((k) => f[k] !== undefined).map((k) => `${k} = ${luaValue(f[k])}`).join(", ") + " },"),
    "},",
    "backlog = {",
    ...backlog.map((f) => "  { " + FEATURE_FIELDS.filter((k) => f[k] !== undefined).map((k) => `${k} = ${luaValue(f[k])}`).join(", ") + " },"),
    "},",
    "tasks = {",
  ];
  for (const t of open) {
    const parts = FIELDS.filter((f) => t[f] !== undefined && t[f] !== null && !(typeof t[f] === "object" && !Object.keys(t[f]).length))
      .map((f) => `${f} = ${luaValue(t[f])}`);
    lines.push(`  { ${parts.join(", ")} },`);
  }
  lines.push("} }", "");
  return { text: lines.join("\n"), count: open.length };
}

// Write Tasks.lua into the repo's addon folder and every installed copy. Safe while the game runs:
// the game only reads it at login or /reload.
function buildTasks(log = console.log) {
  const { text, count } = tasksLua(readQueue());
  const targets = [path.join(REPO, "ModTodo"), ...installedFolders()];
  for (const dir of targets) fs.writeFileSync(path.join(dir, "Tasks.lua"), text);
  log(`Tasks.lua: ${count} open task${count === 1 ? "" : "s"} -> ${targets.length} folder${targets.length === 1 ? "" : "s"}` +
    (targets.length > 1 ? " (picked up at the next login or /reload)" : " (ModTodo isn't installed yet)"));
  return { count, targets };
}

module.exports = { REPO, DATA, QUEUE, FEATURES, readFeatures, readBacklog, readGroups, writeGroups, NEEDS, FRAMES, readQueue, writeQueue, lockQueue, updateQueue, patchQueue, revOf, clients, modTodoSVs, installedFolders, tasksLua, buildTasks, luaStr, myMods };
