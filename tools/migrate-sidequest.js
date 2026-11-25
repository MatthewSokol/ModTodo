// One-off: carry the old name's data over to Mod Todo. Copies, never deletes: the old files stay put.
// The queue is copied any time; SavedVariables only with the game closed (it rewrites them on exit),
// so run it again after exiting.
//   - the queue folder wow-mod-dev/sidequest -> wow-mod-dev/modtodo, with "SideQuest" task ids renamed
//   - each account's SavedVariables/SideQuest.lua -> ModTodo.lua (SideQuestDB -> ModTodoDB)
// The old Interface/AddOns/SideQuest folder is listed, not touched: remove it yourself so it can't load too.
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const { DATA, clients } = require("./store.js");

const rename = (s) => s.replace(/SideQuestDB/g, "ModTodoDB").replace(/SideQuestTasks/g, "ModTodoTasks")
  .replace(/"SideQuest\//g, '"ModTodo/').replace(/"SideQuest"/g, '"ModTodo"');

function gameRunning() {
  if (process.platform !== "win32") return false;
  return /^"Wow(Classic[A-Z]?|B|T)?.exe"/im.test(execSync("tasklist /NH /FO CSV", { encoding: "utf8" }));
}

function main() {
  const OLD = path.join(path.dirname(DATA), "sidequest");
  for (const f of ["queue.json", "harvested.json"]) {
    const from = path.join(OLD, f), to = path.join(DATA, f);
    if (!fs.existsSync(from)) continue;
    if (fs.existsSync(to)) { console.log(`kept ${to} (already there)`); continue; }
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(to, rename(fs.readFileSync(from, "utf8")).replace(/"SideQuest":/g, '"ModTodo":'));
    console.log(`copied ${f} -> ${DATA}`);
  }
  const running = gameRunning();
  if (running) console.log("WoW is running: saved answers not copied. Exit the game fully, then run this again.");
  for (const c of clients()) {
    const acc = path.join(c, "WTF", "Account");
    if (fs.existsSync(acc)) for (const a of fs.readdirSync(acc)) {
      const sv = path.join(acc, a, "SavedVariables");
      const from = path.join(sv, "SideQuest.lua"), to = path.join(sv, "ModTodo.lua");
      if (!fs.existsSync(from) || running) continue;
      if (fs.existsSync(to)) { console.log(`kept ${to} (already there)`); continue; }
      fs.writeFileSync(to, rename(fs.readFileSync(from, "utf8")));
      console.log(`copied ${path.basename(c)} account SavedVariables to ModTodo.lua`);
    }
    const old = path.join(c, "Interface", "AddOns", "SideQuest");
    if (fs.existsSync(old)) console.log(`old addon still installed, remove it: ${old}`);
  }
}

if (require.main === module) main();
module.exports = { rename };
