// The chat log beacon: the first answer turns on the game's chat log, every answer leaves an [MTD]
// line, and tools/chatlog.js reads only those lines back.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawn } = require("child_process");
const { load } = require("./lua.js");

const TASKS = `ModTodoTasks = { generated = 1, tasks = {
  { id = "A/1", addon = "AddonA", step = "1", rev = "r1", added = 1, text = "a" },
  { id = "A/2", addon = "AddonA", step = "2", rev = "r1", added = 2, text = "b" },
} }`;
const lines = (g) => g.lua(`local t = {} for _, m in ipairs(wow.printed) do if m:find("[MTD]", 1, true) then t[#t+1] = m end end return table.concat(t, "\\n")`);

test("the first answer turns the chat log on once; each answer leaves an [MTD] line", () => {
  const g = load({ tasks: TASKS });
  g.lua(`wow.loaded.AddonA = true; local t = NS.Tasks(); NS.Answer(t[1], "failed", "broke here")`);
  assert.strictEqual(g.lua(`return tostring(wow.chatlog)`), "true");
  assert.match(g.lua(`return table.concat(wow.printed, " ")`), /chat log on/);
  g.lua(`LoggingChat(false); NS.Answer(NS.Tasks()[2], "passed")`);
  assert.strictEqual(g.lua(`return tostring(wow.chatlog)`), "false", "a /chatlog you typed off stays off this session");
  assert.deepStrictEqual(lines(g).split("\n"), ["|cff888888[MTD] A/1 failed: broke here|r", "|cff888888[MTD] A/2 passed|r"]);
});

test("the option off: no chat log, no lines", () => {
  const g = load({ tasks: TASKS });
  g.lua(`NS.SetOpt("chatLog", false); NS.Answer(NS.Tasks()[1], "passed"); SlashCmdList.MODTODO("ping")`);
  assert.strictEqual(g.lua(`return tostring(LoggingChat())`), "false");
  assert.strictEqual(lines(g), "");
});

test("chatlog.js prints only [MTD] lines, and --wait exits on the next one", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "modtodo-chat-"));
  const logs = path.join(tmp, "_forever_", "Logs");
  fs.mkdirSync(logs, { recursive: true });
  const file = path.join(logs, "WoWChatLog.txt");
  fs.writeFileSync(file, "11/25 14:00:00.000  [Aldren] whispers: hi\r\n11/25 14:00:01.000  |cff888888[MTD] AddonA/1 failed: x|r\r\n11/25 14:00:02.000  |cff888888[MTD] AddonB/1 passed|r\r\n");
  const env = { ...process.env, WOW_ROOT: tmp, MODTODO_CHATLOG_POLL_MS: "50" };
  const tool = path.join(__dirname, "..", "chatlog.js");
  const out = execFileSync(process.execPath, [tool, "--addon", "AddonA"], { env, encoding: "utf8" });
  assert.match(out, /14:00:01\.000  _forever_  AddonA\/1 failed: x/);
  assert.doesNotMatch(out, /Aldren|AddonB/);
  const p = spawn(process.execPath, [tool, "--wait"], { env });
  let got = "";
  p.stdout.on("data", (d) => { got += d; if (/Watching/.test(got) && !p.sent) p.sent = true, fs.appendFileSync(file, "11/25 14:05:00.000  [MTD] ping 14:05:00|r\r\n"); });
  const code = await new Promise((r) => p.on("exit", r));
  assert.strictEqual(code, 0);
  assert.match(got, /ping 14:05:00/);
  assert.doesNotMatch(got, /AddonA\/1/, "--wait shows only lines written after it started");
  fs.rmSync(tmp, { recursive: true, force: true });
});
