#!/usr/bin/env node
// Writes ModTodo/Tasks.lua from the queue, in the repo and every installed copy. Safe while the game runs.
// Also refreshes the predicted mod priority (tools/predict.js) and your public mods' feature list
// (tools/features.js) first, unless --tasks-only.
if (process.argv.includes("--tasks-only")) require("./store.js").buildTasks();
else {
  const { readBoard, runPredictions } = require("./predict.js");
  if (!Object.keys(readBoard(require("./store.js").myMods())).length) runPredictions(); // the board has its own scores
  require("./features.js").refresh(); }
