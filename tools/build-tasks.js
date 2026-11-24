#!/usr/bin/env node
// Writes SideQuest/Tasks.lua from the queue, in the repo and every installed copy. Safe while the game runs.
require("./store.js").buildTasks();
