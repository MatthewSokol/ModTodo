// Builds dist/ModTodo-<version>.zip for a GitHub release: the addon folder with an empty Tasks.lua, so
// nobody's tests, mods or features ship in it. Run tools/build-tasks.js after installing to fill it.
// Usage: node tools/package.js [version]   (default: git describe)
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const REPO = path.join(__dirname, "..");
const version = () => process.argv[2] || execFileSync("git", ["describe", "--tags", "--always"], { cwd: REPO, encoding: "utf8" }).trim();
const EMPTY = "-- Empty: tools/build-tasks.js fills this file with your open tests, your mods and their features.\n" +
  "-- The game reads it at login and /reload.\nModTodoTasks = { generated = 0, mods = {}, tasks = {}, features = {}, backlog = {} }\n";

function main() {
const dist = path.join(REPO, "dist");
const stage = path.join(dist, "stage");
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(path.join(stage, "ModTodo"), { recursive: true });
const DEV_ONLY = ["Tasks.lua", "DemoShots.lua"]; // Tasks.lua ships empty (below); DemoShots.lua is dev-only
for (const f of fs.readdirSync(path.join(REPO, "ModTodo"))) {
  if (DEV_ONLY.includes(f)) continue;
  let data = fs.readFileSync(path.join(REPO, "ModTodo", f));
  if (f.endsWith(".toc")) data = Buffer.from(data.toString("utf8").replace("@project-version@", version())
    .replace(/#@do-not-package@[\s\S]*?#@end-do-not-package@\r?\n?/g, ""));
  fs.writeFileSync(path.join(stage, "ModTodo", f), data);
}
fs.writeFileSync(path.join(stage, "ModTodo", "Tasks.lua"), EMPTY);

const zip = path.join(dist, `ModTodo-${version()}.zip`);
fs.rmSync(zip, { force: true });
// bsdtar (Windows 10+, macOS) writes zips with -a; elsewhere fall back to zip.
const bsdtar = process.platform === "win32" ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
try { execFileSync(bsdtar, ["-a", "-cf", zip, "ModTodo"], { cwd: stage, stdio: "ignore" }); }
catch { execFileSync("zip", ["-qr", zip, "ModTodo"], { cwd: stage, stdio: "ignore" }); }
fs.rmSync(stage, { recursive: true, force: true });
console.log(path.relative(REPO, zip));
}
if (require.main === module) main();
module.exports = { EMPTY };
