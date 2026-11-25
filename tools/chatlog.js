#!/usr/bin/env node
// Reads Mod Todo's "[MTD] ..." lines from the game's chat log (Logs\WoWChatLog.txt, written while
// /chatlog is on), so an answer is seen within minutes instead of at logout. Read-only, safe while the
// game runs. Only [MTD] lines are read: the rest of the log (other players' chat and names) is skipped.
//
//   node tools/chatlog.js [--addon VendorFlip]        every [MTD] line in the logs
//   node tools/chatlog.js --wait [--addon X]          wait for the next new [MTD] line, print it and exit
//                                                     (run as a background task: its exit is the ping)
//   node tools/chatlog.js --follow [--addon X]        print new [MTD] lines as they arrive, until stopped
const fs = require("fs");
const path = require("path");
const { clients } = require("./store.js");

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
const addon = opt("--addon");
const EVERY = Number(process.env.MODTODO_CHATLOG_POLL_MS || 2000);

const logs = () => clients().map((c) => path.join(c, "Logs", "WoWChatLog.txt"));

// "11/25 14:03:12.345  |cff888888[MTD] VendorFlip/2.1.4 failed: note|r" -> { at, msg, client }
function parse(line, file) {
  const i = line.indexOf("[MTD] ");
  if (i < 0) return null;
  const msg = line.slice(i + 6).replace(/\|c[0-9a-fA-F]{8}|\|r/g, "").trim();
  if (addon && !msg.startsWith(addon + "/")) return null;
  const at = (line.match(/^(\d+\/\d+ [\d:.]+)/) || [])[1] || "";
  return { at, msg, client: path.basename(path.dirname(path.dirname(file))) };
}
const show = (e) => console.log(`${e.at}  ${e.client}  ${e.msg}`);

function read(file, from = 0) {
  if (!fs.existsSync(file)) return { size: 0, lines: [] };
  const size = fs.statSync(file).size;
  if (size < from) from = 0; // the log was cleared or replaced
  if (size === from) return { size, lines: [] };
  const fd = fs.openSync(file, "r");
  const buf = Buffer.alloc(size - from);
  fs.readSync(fd, buf, 0, buf.length, from);
  fs.closeSync(fd);
  const end = buf.lastIndexOf(10) + 1; // a line still being written is read next time
  return { size: from + end, lines: buf.subarray(0, end).toString("utf8").split(/\r?\n/).map((l) => parse(l, file)).filter(Boolean) };
}

if (!flag("--wait") && !flag("--follow")) {
  let n = 0;
  for (const f of logs()) for (const e of read(f).lines) { show(e); n++; }
  if (!n) console.log("No [MTD] lines yet. In game: answer a test (or /mtd ping), with the chat log option on.");
} else {
  const seen = new Map(logs().map((f) => [f, read(f).size])); // only lines written from now on
  console.log(`Watching ${seen.size} chat log${seen.size === 1 ? "" : "s"} for [MTD] lines...`);
  const tick = () => {
    let got = false;
    for (const f of logs()) {
      const r = read(f, seen.get(f) || 0);
      seen.set(f, r.size);
      for (const e of r.lines) { show(e); got = true; }
    }
    if (got && flag("--wait")) process.exit(0);
    setTimeout(tick, EVERY);
  };
  tick();
}
