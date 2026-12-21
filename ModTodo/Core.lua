-- ModTodo core: saved data, chat output and logging, event helper, slash commands.
local ADDON_NAME, ns = ...

local Meta = (C_AddOns and C_AddOns.GetAddOnMetadata) or GetAddOnMetadata
ns.VERSION = (Meta and Meta(ADDON_NAME, "Version")) or "?"

ns.DEFAULTS = {
    perPopup = 3,       -- starting batch size, and what learning resets to when you change it
    learn = true,       -- adjust the batch size to how many tasks you actually answer
    dailyPrio = true,   -- once a day, from noon, ask which mods ship next
    chatLog = true,     -- your first answer turns on the chat log; answers leave an [MTD] line for tools/chatlog.js
    gapMin = 50,        -- minutes between timed popups: a random gap in [gapMin, gapMax], about an hour
    gapMax = 70,
    loginTests = true,
    loginFeatures = true, -- your mods' features at every character login  -- one or two quick tests when you log on to a character
    opportunities = true, -- offer fitting tasks when you open a mailbox, the AH, ... or enter a task's zone
    sound = true,
    fadeMin = 3,        -- an untouched popup hides itself after this many minutes
}

function ns.Opt(key)
    local v = ModTodoDB and ModTodoDB.opts and ModTodoDB.opts[key]
    if v == nil then return ns.DEFAULTS[key] end
    return v
end
function ns.SetOpt(key, value) ModTodoDB.opts[key] = value end

-- ---- chat ----
local PREFIX = "|cff66ccffMod Todo|r: "
function ns.Print(msg) DEFAULT_CHAT_FRAME:AddMessage(PREFIX .. tostring(msg)) end

-- Chat logging: off, basic, verbose. Only a clean X.Y.Z / vX.Y.Z version is a release; everything else
-- (git describe output, @project-version@, "") is a dev build, which defaults to basic.
local LEVEL = { off = 0, basic = 1, verbose = 2 }
ns.LOG_LEVELS = LEVEL
function ns.IsDevBuild(v)
    if v == nil then
        if Meta and Meta(ADDON_NAME, "X-Dev-Build") then return true end
        v = ns.VERSION
    end
    return tostring(v):match("^v?%d+%.%d+%.%d+$") == nil
end
function ns.ChatLevel() return (ModTodoDB and ModTodoDB.chatLog) or (ns.IsDevBuild() and "basic" or "off") end
function ns.Log(level, msg)
    if LEVEL[ns.ChatLevel()] >= LEVEL[level] then ns.Print(msg) end
end

-- ---- events ----
-- Register only the events this client has (an unknown event name errors), and say which were skipped.
ns.skippedEvents = {}
function ns.RegisterEvents(frame, events)
    for _, e in ipairs(events) do
        if not pcall(frame.RegisterEvent, frame, e) then ns.skippedEvents[#ns.skippedEvents + 1] = e end
    end
end

-- Modules hook in here: ns.On("PLAYER_LOGIN", fn). One frame dispatches every event.
local handlers = {}
local events = CreateFrame("Frame")
events:SetScript("OnEvent", function(_, event, ...)
    for _, fn in ipairs(handlers[event] or {}) do fn(event, ...) end
end)
function ns.On(event, fn)
    if not handlers[event] then
        handlers[event] = {}
        ns.RegisterEvents(events, { event })
    end
    table.insert(handlers[event], fn)
end

-- ---- saved data ----
ns.On("ADDON_LOADED", function(_, name)
    if name ~= ADDON_NAME then return end
    ModTodoDB = ModTodoDB or {}
    local db = ModTodoDB
    db.opts = db.opts or {}
    db.state = db.state or {}     -- per task id: status, shown count, snoozes
    db.results = db.results or {} -- one entry per answer, read by tools/harvest.js
    db.learn = db.learn or {}     -- learned batch size per kind of place
    db.schema = 1
    -- every load of the UI (a login or a /reload) and every fresh login, for two-part tasks
    db.sessions = (db.sessions or 0) + 1; ns.session = db.sessions
    ns.login = db.logins or 0
    ns.loaded = true
    for _, fn in ipairs(ns.onLoaded or {}) do fn() end
end)
ns.On("PLAYER_ENTERING_WORLD", function(_, isInitialLogin)
    if isInitialLogin and ModTodoDB then ModTodoDB.logins = (ModTodoDB.logins or 0) + 1; ns.login = ModTodoDB.logins end
end)
function ns.WhenLoaded(fn)
    ns.onLoaded = ns.onLoaded or {}
    table.insert(ns.onLoaded, fn)
end

-- ---- slash commands ----
-- Modules add subcommands: ns.commands.now = { help = "...", fn = function(rest) end }.
ns.commands = {}
local ORDER = { "demo", "whatsnew", "now", "tasks", "list", "status", "features", "moments", "priority", "settings", "log", "ping", "export", "test" }

local function Help()
    ns.Print("commands (/mtd or /modtodo):")
    for _, k in ipairs(ORDER) do
        local c = ns.commands[k]
        if c then DEFAULT_CHAT_FRAME:AddMessage("  /mtd " .. k .. (c.args and (" " .. c.args) or "") .. " - " .. c.help) end
    end
end

ns.commands.log = {
    args = "off||basic||verbose", help = "chat logging level",
    fn = function(rest)
        if rest == "" then ns.Print("chat logging is " .. ns.ChatLevel()) return end
        if not LEVEL[rest] then ns.Print("use /mtd log off, basic or verbose") return end
        ModTodoDB.chatLog = rest
        ns.Print("chat logging set to " .. rest)
    end,
}

SLASH_MODTODO1, SLASH_MODTODO2 = "/mtd", "/modtodo"
SlashCmdList.MODTODO = function(msg)
    local cmd, rest = (msg or ""):match("^%s*(%S*)%s*(.-)%s*$")
    cmd = cmd:lower()
    if cmd == "options" then cmd = "settings" end
    if cmd == "prio" or cmd == "order" then cmd = "priority" end
    local c = ns.commands[cmd]
    if c then c.fn(rest) else Help() end
end

-- Two addons claiming one slash command means either may win, silently. Once everything has loaded,
-- say so if another addon also claims /mtd, so you know /modtodo always reaches this one.
function ns.SlashClashes()
    local mine, found = SLASH_MODTODO1:lower(), {}
    for key in pairs(SlashCmdList) do
        if key ~= "MODTODO" then
            for i = 1, 20 do
                local cmd = _G["SLASH_" .. key .. i]
                if not cmd then break end
                if type(cmd) == "string" and cmd:lower() == mine then found[#found + 1] = key end
            end
        end
    end
    table.sort(found)
    return found
end
ns.On("PLAYER_LOGIN", function()
    C_Timer.After(5, function()
        local found = ns.SlashClashes()
        if #found > 0 then
            ns.Print(string.format("|cffffaa00%s is also used by another addon (%s).|r If it opens something else, type /modtodo instead.",
                SLASH_MODTODO1, table.concat(found, ", ")))
        end
    end)
end)
