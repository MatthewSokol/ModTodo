const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const run = (env) => JSON.parse(execFileSync(process.execPath, ["-e",
  "console.log(JSON.stringify(require(" + JSON.stringify(path.join(__dirname, "..", "config.js")) + ")))"],
  { env: { ...process.env, MODTODO_CODE: "", MODTODO_DATA: "", WOW_ROOT: "", ...env }, encoding: "utf8" }));

test("config file sets the folders, ~ means home, and an environment variable wins", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mtdcfg-"));
  const file = path.join(dir, "c.json");
  fs.writeFileSync(file, JSON.stringify({ codeDir: "~/addons", wowRoot: "D:\\Games\\WoW", checklistFiles: ["CHECKS.md"] }));
  const c = run({ MODTODO_CONFIG: file });
  assert.strictEqual(c.codeDir, path.join(os.homedir(), "addons"));
  assert.strictEqual(c.wowRoot, "D:\\Games\\WoW");
  assert.deepStrictEqual(c.checklistFiles, ["CHECKS.md"]);
  assert.strictEqual(run({ MODTODO_CONFIG: file, MODTODO_CODE: dir }).codeDir, dir);
});

test("without a config file the defaults hold", () => {
  const c = run({ MODTODO_CONFIG: path.join(os.tmpdir(), "no-such-modtodo.json") });
  assert.strictEqual(c.codeDir, path.join(os.homedir(), "code"));
  assert.deepStrictEqual(c.checklistFiles, ["TESTING.md", "docs/release-checklist.md", "docs/RELEASE.md"]);
  assert.strictEqual(c.wowRoot, "");
});
