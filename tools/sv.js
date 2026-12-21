// Shared by the tools that read what the game saved: a minimal Lua table-literal parser for SavedVariables
// files, and a finder for the newest account's copy of one. Prints nothing.
const fs = require("fs");
const path = require("path");

const DEFAULT_WOW = path.join(require("./config").wowRoot || "C:\\Program Files (x86)\\World of Warcraft", "_forever_");

function parseLuaAssignments(src) {
  let i = 0;
  const out = {};
  const ws = () => {
    for (;;) {
      while (i < src.length && /\s/.test(src[i])) i++;
      if (src.startsWith("--", i)) { while (i < src.length && src[i] !== "\n") i++; continue; }
      break;
    }
  };
  const str = () => {
    const q = src[i++];
    let s = "";
    while (i < src.length && src[i] !== q) {
      if (src[i] === "\\") {
        const c = src[i + 1];
        if (c === "n") { s += "\n"; i += 2; }
        else if (c === "t") { s += "\t"; i += 2; }
        else if (c === "\n") { s += "\n"; i += 2; }
        else if (/[0-9]/.test(c)) { let n = ""; i++; while (n.length < 3 && /[0-9]/.test(src[i])) n += src[i++]; s += String.fromCharCode(+n); }
        else { s += c; i += 2; }
      } else s += src[i++];
    }
    i++;
    return s;
  };
  const value = () => {
    ws();
    const c = src[i];
    if (c === "{") return table();
    if (c === '"' || c === "'") return str();
    if (src.startsWith("true", i)) { i += 4; return true; }
    if (src.startsWith("false", i)) { i += 5; return false; }
    if (src.startsWith("nil", i)) { i += 3; return null; }
    const m = /^-?(0x[0-9a-fA-F]+|[0-9.]+(e[-+]?\d+)?|inf|nan)/i.exec(src.slice(i, i + 40));
    if (!m) throw new Error("unexpected '" + src.slice(i, i + 20) + "' at " + i);
    i += m[0].length;
    return Number(m[0]);
  };
  const table = () => {
    i++; // {
    const t = {};
    let n = 1;
    for (;;) {
      ws();
      if (src[i] === "}") { i++; return t; }
      if (src[i] === "[") {
        i++;
        const k = value();
        ws(); i++; // ]
        ws(); i++; // =
        t[k] = value();
      } else {
        const m = /^[A-Za-z_][A-Za-z0-9_]*\s*=/.exec(src.slice(i, i + 200));
        if (m) { const k = m[0].replace(/\s*=$/, ""); i += m[0].length; t[k] = value(); }
        else t[n++] = value();
      }
      ws();
      if (src[i] === "," || src[i] === ";") i++;
    }
  };
  for (;;) {
    ws();
    if (i >= src.length) break;
    const m = /^[A-Za-z_!][A-Za-z0-9_]*/.exec(src.slice(i, i + 200));
    if (!m) break;
    i += m[0].length;
    ws(); i++; // =
    out[m[0]] = value();
  }
  return out;
}

// A Lua array-like table (keys "1", "2", ...) as a JS array, in order.
const arr = (t) => (t ? Object.keys(t).filter((k) => /^\d+$/.test(k)).sort((a, b) => a - b).map((k) => t[k]) : []);

// The newest copy of SavedVariables/<file> across the client's accounts: { p, t } or null.
function newest(file, wow = DEFAULT_WOW) {
  const accounts = path.join(wow, "WTF", "Account");
  let best = null;
  for (const acc of fs.existsSync(accounts) ? fs.readdirSync(accounts) : []) {
    const p = path.join(accounts, acc, "SavedVariables", file);
    if (fs.existsSync(p)) { const t = fs.statSync(p).mtime; if (!best || t > best.t) best = { p, t }; }
  }
  return best;
}

// One SavedVariables file as { globalName: value }.
const load = (p) => parseLuaAssignments(fs.readFileSync(p, "latin1"));

module.exports = { DEFAULT_WOW, parseLuaAssignments, arr, newest, load };
