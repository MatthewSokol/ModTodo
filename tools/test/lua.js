// Loads ModTodo's Lua files (in TOC order) into fengari with tools/test/stub.lua standing in for the game.
// fengari is Lua 5.3; the addon sticks to what 5.1 and 5.3 share.
const fs = require("fs");
const path = require("path");
const { lua, lauxlib, lualib, to_luastring } = require("fengari");

const ROOT = path.join(__dirname, "..", "..");
const ADDON = path.join(ROOT, "ModTodo");

function tocFiles() {
  return fs.readFileSync(path.join(ADDON, "ModTodo.toc"), "utf8").split(/\r?\n/)
    .map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && l.endsWith(".lua"));
}

// Run a chunk of Lua source; throws with the Lua error message on failure. Returns a string result, if any.
function run(L, src, name, nargs = 0) {
  if (lauxlib.luaL_loadbuffer(L, to_luastring(src), null, to_luastring("@" + name)) !== lua.LUA_OK) {
    throw new Error(lua.lua_tojsstring(L, -1));
  }
  if (nargs) lua.lua_insert(L, -(nargs + 1));
  if (lua.lua_pcall(L, nargs, 1, 0) !== lua.LUA_OK) throw new Error(lua.lua_tojsstring(L, -1));
  const out = lua.lua_isstring(L, -1) ? lua.lua_tojsstring(L, -1) : null;
  lua.lua_pop(L, 1);
  return out;
}

// A fresh game: stub, then every TOC file with (addonName, ns) like the client passes, then ADDON_LOADED.
// `tasks` (Lua source) runs before the files when given, standing in for Tasks.lua.
// whatsnew: leave the Welcome / What's new popup due (by default it counts as seen, so it doesn't hold
// back the popups other tests are about)
function load({ tasks, whatsnew } = {}) {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  run(L, fs.readFileSync(path.join(__dirname, "stub.lua"), "utf8"), "stub.lua");
  run(L, "NS = {}", "ns");
  if (tasks) run(L, tasks, "Tasks.lua");
  for (const f of tocFiles()) {
    if (f === "Tasks.lua") continue;
    lua.lua_pushstring(L, to_luastring("ModTodo"));
    lua.lua_getglobal(L, to_luastring("NS"));
    run(L, fs.readFileSync(path.join(ADDON, f), "utf8"), f, 2);
  }
  run(L, 'fire("ADDON_LOADED", "ModTodo")' + (whatsnew ? "" : '; ModTodoDB.lastSeenVersion = "99.0.0"') + '; fire("PLAYER_LOGIN")', "login");
  return { L, lua: (src) => run(L, src, "test") };
}

module.exports = { load, tocFiles };
