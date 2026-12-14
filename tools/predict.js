// Predicted mod priority, from wow-mod-dev's priority.js: per mod a score (your requests, halving every 14
// days, times its CurseForge reach, nudged by the orders you set), downloads and when it was last touched.
// The daily priority window starts from it; priority.js learns from the order you save (ModTodoDB.prio).
// If the script fails or its file is missing, the window keeps your last order.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const FILE = process.env.MODTODO_PRIORITY || path.join(os.homedir(), ".claude", "wow-mod-priority", "priority.json");
const SCRIPT = process.env.MODTODO_PRIORITY_SCRIPT ?? path.join(os.homedir(), ".claude", "skills", "wow-mod-dev", "scripts", "priority.js");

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

// folder -> { score, downloads, touched }. Empty when there's no file or it can't be read.
function readPredictions(file = FILE) {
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

module.exports = { FILE, runPredictions, readPredictions };
