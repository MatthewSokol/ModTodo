// Predicted mod priority, from wow-mod-dev's priority.js: per mod a score (your requests, halving every 14
// days, times its CurseForge reach, nudged by the orders you set), downloads and when it was last touched.
// The daily priority window starts from it; priority.js learns from the order you save (ModTodoDB.prio).
// If the script fails or its file is missing, the window keeps your last order.
//
// A board file (boardFile in the config) wins over all that when it lists any of your mods. It's JSON:
//   { rows: [ { id: "<repo folder>", name, downloads, lastWork: <ISO date>, todo, ship, items: [...], shots: [...], cf: [...],
//               priority: { score: 0-100, why: ["in progress", ...], parts: { impact, forgotten } } } ] }
// todo: anything waits for you; ship or items: changes wait for a release;
// shots: screenshots to take; cf: updates its page waits for (todo: false on one means it isn't for you). Make one any way you like.
const fs = require("fs");

const path = require("path");
const { execFileSync } = require("child_process");

const FILE = require("./config").priorityFile;
const SCRIPT = require("./config").priorityScript;
const BOARD = require("./config").boardFile;

// Ask priority.js for fresh predictions. Never throws: a failure only means the last file (or none) is used.
function runPredictions(log = console.log) {
  if (!SCRIPT || !fs.existsSync(SCRIPT)) { log("Predicted priority: priority.js not found, keeping the last predictions."); return false; }
  try {
    execFileSync(process.execPath, [SCRIPT], { stdio: "ignore", timeout: 60000 });
    return true;
  } catch (e) {
    log("Predicted priority: priority.js failed (" + (e.message || e).toString().split("\n")[0] + "), keeping the last predictions.");
    return false;
  }
}

// The board's rows for these mods ([{ addon, title, dir }]), matched by repo folder, else by name:
// folder -> { score, downloads, touched, pending, why }. Empty when there's no board or none match.
function readBoard(mods = [], file = BOARD) {
  const count = (list, what) => (list && list.length ? `${list.length} ${what}${list.length === 1 ? "" : "s"}` : "");
  const out = {}, plain = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  let rows;
  try { rows = JSON.parse(fs.readFileSync(file, "utf8")).rows; } catch { return out; }
  if (!Array.isArray(rows)) return out;
  for (const m of mods) {
    const r = rows.find((x) => m.dir && x.id === path.basename(m.dir)) || rows.find((x) => plain(x.name) && plain(x.name) === plain(m.title));
    const p = r && r.priority;
    if (!p || typeof p.score !== "number") continue;
    // The board scores a mod with nothing waiting 0. Here it still gets a small score, so that one players
    // use and you haven't touched for a while rises above one you just shipped.
    const parts = p.parts || {};
    const score = r.todo === false ? Math.round(25 * ((parts.impact || 0) + (parts.forgotten || 0))) : p.score;
    out[m.addon] = { score, downloads: Number.isFinite(r.downloads) ? r.downloads : undefined,
      touched: /^\d{4}-\d{2}-\d{2}/.test(r.lastWork || "") ? r.lastWork.slice(0, 10) : undefined,
      pending: !!(r.ship || (r.items || []).length), why: (p.why || []).join(", ") || undefined,
      page: [count(r.shots, "screenshot"), count((r.cf || []).filter((c) => c.todo !== false), "page update")].filter(Boolean).join(", ") || undefined };
  }
  return out;
}

// folder -> { score, downloads, touched }, from the board if it lists any of the mods. Empty when there's
// no file or it can't be read.
function readPredictions(file = FILE, mods = []) {
  const board = readBoard(mods);
  if (Object.keys(board).length) return board;
  const out = {};
  try {
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const m of j.mods || []) {
      if (!m || !m.folder || typeof m.score !== "number") continue;
      out[m.folder] = { score: m.score, downloads: Number.isFinite(m.downloads) ? m.downloads : undefined,
        touched: /^\d{4}-\d{2}-\d{2}$/.test(m.lastTouched || "") ? m.lastTouched : undefined };
    }
  } catch { /* no predictions yet */ }
  return out;
}

module.exports = { FILE, readBoard, runPredictions, readPredictions };
