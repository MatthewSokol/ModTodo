#!/usr/bin/env node
// Which groups your mods sit in (the daily priority window). A mod's automatic group comes from the rules in
// ns.PRIO_GROUPS (ModTodo/Priority.lua); groups.json, next to the queue, holds the exceptions.
//
//   node tools/groups.js                                  the groups, the exceptions, and the moves made in game
//   node tools/groups.js set --addon X --groups dev,debt  put a mod in one or more groups
//   node tools/groups.js auto --addon X                   back to its automatic group
//   node tools/groups.js accept [--addon X]               write the moves made in game into groups.json
//
// The game saves its moves at logout or /reload, and a move made there wins until groups.json says the same.
// When several mods were moved the same way, the rule is probably wrong: this says so, and never edits it.
const fs = require("fs");
const path = require("path");
const { load, arr } = require("./sv.js");
const { REPO, modTodoSVs, buildTasks, readGroups, writeGroups } = require("./store.js");

const ENOUGH = 3; // moves the same way before it's worth a rule

// The groups, read from the addon: [{ key, title }]
function groupDefs() {
  const lua = fs.readFileSync(path.join(REPO, "ModTodo", "Priority.lua"), "utf8");
  const table = lua.slice(lua.indexOf("ns.PRIO_GROUPS = {"));
  return [...table.slice(0, table.search(/^\}/m)).matchAll(/^\s*\{ key = "([^"]+)", title = "([^"]+)"/gm)].map((m) => ({ key: m[1], title: m[2] }));
}

// The newest pick per mod across clients and accounts that groups.json doesn't have:
// [{ addon, keys (null: automatic), auto (what the rule said), t }]
function moves(svs = modTodoSVs()) {
  const newest = new Map();
  for (const f of svs) {
    const db = load(f).ModTodoDB;
    for (const [addon, o] of Object.entries((db && db.prioGroups) || {})) {
      if (o && (!newest.has(addon) || (newest.get(addon).t || 0) < (o.t || 0))) newest.set(addon, o);
    }
  }
  const file = readGroups();
  return [...newest].map(([addon, o]) => ({ addon, keys: o.keys ? arr(o.keys) : null, auto: o.auto, t: o.t || 0 }))
    .filter((m) => String(m.keys || "") !== String(file[m.addon] || "")).sort((a, b) => a.addon.localeCompare(b.addon));
}

function moveLines(list) {
  const out = list.map((m) => `  ${m.addon.padEnd(32)} ${m.keys ? m.keys.join(", ") : "automatic"}  (the rule says ${m.auto})`);
  const same = {};
  for (const m of list) if (m.keys) (same[`${m.auto} -> ${m.keys.join(", ")}`] ||= []).push(m.addon);
  for (const [k, mods] of Object.entries(same)) {
    if (mods.length >= ENOUGH) out.push(`  ${mods.length} mods went ${k}: a rule in ns.PRIO_GROUPS (ModTodo/Priority.lua) may fit better. Ask before changing it.`);
  }
  return out;
}

function main() {
  const [cmd] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const opt = (k) => { const i = process.argv.indexOf("--" + k); return i >= 0 ? process.argv[i + 1] : undefined; };
  const die = (m) => { console.error(m); process.exit(1); };
  const defs = groupDefs(), file = readGroups(), addon = opt("addon");
  if (process.argv[2] === "set" || process.argv[2] === "auto") {
    if (!addon) die("--addon is required");
    if (process.argv[2] === "auto") delete file[addon];
    else {
      const keys = (opt("groups") || "").split(",").map((k) => k.trim()).filter(Boolean);
      const bad = keys.filter((k) => !defs.some((d) => d.key === k));
      if (!keys.length || bad.length) die(`--groups takes one or more of: ${defs.map((d) => d.key).join(", ")}${bad.length ? ` (not ${bad.join(", ")})` : ""}`);
      file[addon] = defs.map((d) => d.key).filter((k) => keys.includes(k)); // in the groups' order, like the game
    }
    writeGroups(file); buildTasks();
  } else if (process.argv[2] === "accept") {
    const list = moves().filter((m) => !addon || m.addon === addon);
    for (const m of list) { if (m.keys) file[m.addon] = m.keys; else delete file[m.addon]; }
    if (list.length) { writeGroups(file); buildTasks(); }
    console.log(`Accepted ${list.length} move${list.length === 1 ? "" : "s"} made in game.`);
  } else if (cmd) die(`unknown command ${cmd}: set, auto or accept`);
  else {
    console.log("Groups: " + defs.map((d) => `${d.key} (${d.title})`).join(", "));
    const set = Object.entries(file);
    console.log(set.length ? "Set in groups.json:" : "Nothing set in groups.json: every mod is in its automatic group.");
    for (const [a, keys] of set) console.log(`  ${a.padEnd(32)} ${keys.join(", ")}`);
    const list = moves();
    console.log(list.length ? "Moved in game, not in groups.json yet (tools/groups.js accept writes them):\n" + moveLines(list).join("\n") : "No new moves from the game.");
  }
}

module.exports = { groupDefs, moves, moveLines };
if (require.main === module) main();
