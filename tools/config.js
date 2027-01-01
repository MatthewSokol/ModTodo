// Settings for the Node tools. Each comes from, in order: its environment variable, modtodo.config.json
// in the repo (or the file MODTODO_CONFIG names), then the default. Copy modtodo.config.example.json to
// start. Prints nothing.
const fs = require("fs");
const os = require("os");
const path = require("path");

const FILE = process.env.MODTODO_CONFIG || path.join(__dirname, "..", "modtodo.config.json");
let file = {};
try { file = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch (e) {
  if (e.code !== "ENOENT") process.stderr.write(`modtodo: can't read ${FILE}: ${e.message}\n`);
}
const home = (p) => (typeof p === "string" && p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p);
const pick = (env, key, def) => home(process.env[env] || file[key] || def);

module.exports = {
  FILE,
  // Where your addon repos live: every git repo directly inside with Addon/Addon.toc is one of your mods.
  codeDir: pick("MODTODO_CODE", "codeDir", path.join(os.homedir(), "code")),
  // Where the shared queue and feature cache live.
  dataDir: pick("MODTODO_DATA", "dataDir",
    path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), ".local", "share"), "wow-mod-dev", "modtodo")),
  // The World of Warcraft install folder (holds _retail_, _classic_era_, ...). Empty: the usual places.
  wowRoot: pick("WOW_ROOT", "wowRoot", ""),
  // Each mod's checklist: the first of these files that exists in its repo.
  checklistFiles: Array.isArray(file.checklistFiles) && file.checklistFiles.length
    ? file.checklistFiles : ["TESTING.md", "docs/release-checklist.md", "docs/RELEASE.md"],
  // Optional: a priority prediction (see tools/predict.js). Empty script: skipped.
  priorityFile: pick("MODTODO_PRIORITY", "priorityFile", path.join(os.homedir(), ".claude", "wow-mod-priority", "priority.json")),
  // Optional: a board with a score per mod and what waits in it (see tools/predict.js). Wins over priorityFile.
  boardFile: pick("MODTODO_BOARD", "boardFile", path.join(os.homedir(), ".claude", "mods-board", "board.json")),
  priorityScript: process.env.MODTODO_PRIORITY_SCRIPT ?? home(file.priorityScript ??
    path.join(os.homedir(), ".claude", "skills", "wow-mod-dev", "scripts", "priority.js")),
};
