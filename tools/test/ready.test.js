// tools/ready.js: is a mod's Beta ready to promote? 3 play days on the installed version, every [release]
// row ticked, no open problem.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "modtodo-ready-"));
const wow = path.join(tmp, "wow");
const code = path.join(tmp, "code");
const toc = (v) => fs.writeFileSync(path.join(wow, "_forever_", "Interface", "AddOns", "AddonA", "AddonA.toc"), `## Version: ${v}\n`);
fs.mkdirSync(path.join(wow, "_forever_", "Interface", "AddOns", "AddonA"), { recursive: true });
fs.mkdirSync(path.join(code, "RepoA", "AddonA"), { recursive: true });
fs.mkdirSync(path.join(code, "RepoA", ".git"));
fs.writeFileSync(path.join(code, "RepoA", "AddonA", "AddonA.toc"), "## Interface: 16001\n## Title: Addon A\n");
const checklist = (rows) => fs.writeFileSync(path.join(code, "RepoA", "TESTING.md"), rows.join("\n") + "\n");
// two accounts' SavedVariables: their dates join (2026-12-02 in both counts once)
const sv = (acc, days) => {
  const dir = path.join(wow, "_forever_", "WTF", "Account", acc, "SavedVariables");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "ModTodo.lua"), `ModTodoDB = { ["played"] = { ["AddonA"] = { ["v1.3.0"] = { ["days"] = { ${days.map((d) => `"${d}"`).join(", ")} } } } } }\n`);
};
const env = { ...process.env, MODTODO_DATA: path.join(tmp, "data"), WOW_ROOT: wow, MODTODO_CODE: code };
const ready = () => JSON.parse(execFileSync(process.execPath, [path.join(__dirname, "..", "ready.js"), "--json"], { env, encoding: "utf8" }))[0];
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("ready once 3 days are played on the installed Beta, its [release] rows ticked and no problem open", () => {
  toc("v1.3.0");
  checklist(["- [x] 2.2.1.1 [release] Core works", "- [ ] 2.2.1.2 [release] New thing works", "- [ ] 2.2.1.3 [beta] Smoke"]);
  sv("ACC1", ["2026-12-01", "2026-12-02"]);
  sv("ACC2", ["2026-12-02"]);
  let r = ready();
  assert.deepStrictEqual([r.version, r.days, r.release.done, r.release.total, r.ready], ["v1.3.0", 2, 1, 2, false]);
  assert.deepStrictEqual(r.missing, ["1 more play day", "1 [release] row: 2.2.1.2"]);
  sv("ACC2", ["2026-12-03"]);
  checklist(["- [x] 2.2.1.1 [release] Core works", "- [x] 2.2.1.2 [release] New thing works", "- [ ] 2.2.1.2.fix Fix the crash"]);
  r = ready();
  assert.deepStrictEqual(r.missing, ["1 open problem"], "an open .fix row is a problem");
  checklist(["- [x] 2.2.1.1 [release] Core works", "- [x] 2.2.1.2 [release] New thing works"]);
  assert.strictEqual(ready().ready, true);
});

test("a dev build or a different version doesn't count", () => {
  toc("v1.3.0-2-gabc1234");
  const r = ready();
  assert.strictEqual(r.days, 0, "days played on v1.3.0 aren't this build's");
  assert.match(r.missing[0], /dev build/);
});
