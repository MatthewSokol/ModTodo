-- What the player is doing right now, and whether a task's needs fit it.
-- A snapshot holds no character, realm or player names: only class, level, places and states.
local _, ns = ...

-- ---- windows that are open (each one is also an opportunity) ----
local FRAMES = {
    mail = { "MAIL_SHOW", "MAIL_CLOSED" },
    auction = { "AUCTION_HOUSE_SHOW", "AUCTION_HOUSE_CLOSED" },
    merchant = { "MERCHANT_SHOW", "MERCHANT_CLOSED" },
    bank = { "BANKFRAME_OPENED", "BANKFRAME_CLOSED" },
    trainer = { "TRAINER_SHOW", "TRAINER_CLOSED" },
    trade = { "TRADE_SHOW", "TRADE_CLOSED" },
    flight = { "TAXIMAP_OPENED", "TAXIMAP_CLOSED" },
    guildbank = { "GUILDBANKFRAME_OPENED", "GUILDBANKFRAME_CLOSED" },
}
ns.FRAMES = FRAMES
-- The game's own window for each kind. A close event can go missing, so a window that was seen open and
-- is now hidden counts as closed. One that never showed (another addon replaced it) expires after a while.
local WINDOWS = {
    mail = { "MailFrame" }, auction = { "AuctionFrame", "AuctionHouseFrame" }, merchant = { "MerchantFrame" },
    bank = { "BankFrame" }, trainer = { "ClassTrainerFrame" }, trade = { "TradeFrame" },
    flight = { "TaxiFrame", "FlightMapFrame" }, guildbank = { "GuildBankFrame" },
}
local UNSEEN_MAX = 10 * 60
ns.openFrames = {} -- kind -> { at = GetTime() when opened, seen = its window was shown }
ns.frameUsed = {} -- kind -> GetTime() it last opened (for "mods in use")
ns.onFrameOpened = {} -- fn(kind), added by the scheduler
local function Shown(kind)
    for _, name in ipairs(WINDOWS[kind] or {}) do
        local w = _G[name]
        if w and w.IsShown and w:IsShown() then return true end
    end
    return false
end
function ns.PruneFrames()
    for kind, o in pairs(ns.openFrames) do
        if Shown(kind) then o.seen = true
        elseif o.seen or GetTime() - o.at > UNSEEN_MAX then ns.openFrames[kind] = nil end
    end
end
for kind, ev in pairs(FRAMES) do
    ns.On(ev[1], function()
        ns.openFrames[kind] = { at = GetTime(), seen = Shown(kind) }
        ns.frameUsed[kind] = GetTime()
        for _, fn in ipairs(ns.onFrameOpened) do fn(kind) end
    end)
    ns.On(ev[2], function() ns.openFrames[kind] = nil end)
end
ns.On("PLAYER_ENTERING_WORLD", function() wipe(ns.openFrames) end) -- a loading screen closes every window

-- ---- combat ----
ns.lastCombatEnd = 0
ns.On("PLAYER_REGEN_DISABLED", function() ns.inCombat = true end)
ns.On("PLAYER_REGEN_ENABLED", function() ns.inCombat = false; ns.lastCombatEnd = GetTime() end)
ns.loginTime = GetTime()

-- ---- when, who with, and what you're up to (for learning when tests are welcome) ----
-- Part of the day by the local clock: night (22-5), morning (5-12), afternoon (12-17), evening (17-22).
function ns.DayPart(hour)
    if hour >= 5 and hour < 12 then return "morning" end
    if hour >= 12 and hour < 17 then return "afternoon" end
    if hour >= 17 and hour < 22 then return "evening" end
    return "night"
end
-- Who you're grouped with, as counts only (never names): "solo", "friends" (any friend or guildie
-- along) or "pug" (strangers only).
function ns.Company()
    local n = GetNumGroupMembers and GetNumGroupMembers() or 0
    if not IsInGroup() or n == 0 then return "solo", 0, 0 end
    local prefix = IsInRaid() and "raid" or "party"
    local guild, friends = 0, 0
    for i = 1, IsInRaid() and n or (n - 1) do
        local unit = prefix .. i
        if UnitExists(unit) and not (UnitIsUnit and UnitIsUnit(unit, "player")) then
            if UnitIsInMyGuild and UnitIsInMyGuild(unit) then guild = guild + 1 end
            local guid = UnitGUID(unit)
            local friend = guid and C_FriendList and C_FriendList.IsFriend and C_FriendList.IsFriend(guid)
            if not friend and guid and C_BattleNet and C_BattleNet.GetAccountInfoByGUID then
                friend = C_BattleNet.GetAccountInfoByGUID(guid) ~= nil
            end
            if friend then friends = friends + 1 end
        end
    end
    return (guild + friends > 0) and "friends" or "pug", guild, friends
end
-- What you've been doing lately, from the game's own events: "dungeon" (in a dungeon or raid, or listed
-- in the group finder), "questing" (quests taken, progressed or turned in), "farming" (looting again
-- and again), or nil.
local RECENT = 5 * 60
local questAt, loots = -RECENT, {}
for _, ev in ipairs({ "QUEST_ACCEPTED", "QUEST_TURNED_IN", "QUEST_WATCH_UPDATE", "QUEST_COMPLETE" }) do
    ns.On(ev, function() questAt = GetTime() end)
end
ns.On("LOOT_OPENED", function()
    loots[#loots + 1] = GetTime()
    while #loots > 0 and GetTime() - loots[1] > RECENT do table.remove(loots, 1) end
end)
function ns.Doing()
    local inInstance, kind = IsInInstance()
    if inInstance and (kind == "party" or kind == "raid") then return "dungeon" end
    local listed = C_LFGList and C_LFGList.HasActiveEntryInfo and select(2, pcall(C_LFGList.HasActiveEntryInfo))
    if listed == true then return "dungeon" end
    if GetTime() - questAt < RECENT then return "questing" end
    local n = 0
    for _, t in ipairs(loots) do if GetTime() - t < RECENT then n = n + 1 end end
    if n >= 4 then return "farming" end
end

local GetItemCount = (C_Item and C_Item.GetItemCount) or GetItemCount
local IsLoaded = (C_AddOns and C_AddOns.IsAddOnLoaded) or IsAddOnLoaded
local function Known(id)
    if IsPlayerSpell and IsPlayerSpell(id) then return true end
    return IsSpellKnown and IsSpellKnown(id) or false
end

function ns.Snapshot(trigger)
    local inInstance, instanceType = IsInInstance()
    ns.PruneFrames()
    local frames = {}
    for k in pairs(ns.openFrames) do frames[#frames + 1] = k end
    table.sort(frames)
    local mapID = C_Map and C_Map.GetBestMapForUnit and C_Map.GetBestMapForUnit("player")
    local hour, wday = tonumber(date("%H")) or 12, tonumber(date("%w")) or 3
    local company, guildies, friends = ns.Company()
    return {
        hour = hour, part = ns.DayPart(hour), weekend = (wday == 0 or wday == 6),
        company = company, guildies = guildies, friends = friends, doing = ns.Doing(),
        class = select(2, UnitClass("player")),
        level = UnitLevel("player"),
        faction = UnitFactionGroup("player"),
        zone = GetRealZoneText() or "",
        subzone = GetSubZoneText() or "",
        mapID = mapID,
        rest = IsResting() and true or false,
        instance = inInstance and instanceType or "none",
        group = IsInRaid() and "raid" or (IsInGroup() and "party" or "solo"),
        groupSize = GetNumGroupMembers and GetNumGroupMembers() or 0,
        mounted = IsMounted() and true or false,
        frames = table.concat(frames, ","),
        sinceCombat = ns.inCombat and 0 or math.floor(GetTime() - ns.lastCombatEnd),
        sinceLogin = math.floor(GetTime() - ns.loginTime),
        activity = ns.Activity and select(2, ns.Activity()) or nil, -- "fishing", "casting", ...
        trigger = trigger,
    }
end

-- Where you are, for learning batch sizes separately: "instance", "rest" (city or inn) or "field".
function ns.Bucket(ctx)
    if ctx.instance ~= "none" then return "instance" end
    return ctx.rest and "rest" or "field"
end

-- A context signature for "Wrong scenario": the task stays hidden while this stays the same.
function ns.Signature(ctx) return ctx.class .. "/" .. ns.Bucket(ctx) .. "/" .. ctx.frames end

-- ---- matching ----
local function List(v)
    local t = {}
    for item in tostring(v):gmatch("[^,]+") do t[#t + 1] = strtrim(item) end
    return t
end
local function AnyIs(v, want)
    for _, x in ipairs(List(v)) do if x:upper() == tostring(want):upper() then return true end end
    return false
end
local function Contains(hay, needle) return hay:lower():find(tostring(needle):lower(), 1, true) ~= nil end

-- Each need: test(value, ctx) -> fits, and how much a fit raises the task's rank. Situational needs
-- (a window, a zone, an instance) rank highest: that's the rare chance the task is waiting for.
local NEEDS = {
    class = { 2, function(v, c) return AnyIs(v, c.class) end },
    level = { 0, function(v, c)
        local lo, hi = tostring(v):match("^(%d+)%-?(%d*)$")
        if not lo then return false end
        return c.level >= tonumber(lo) and (hi == "" or c.level <= tonumber(hi))
    end },
    faction = { 0, function(v, c) return AnyIs(v, c.faction) end },
    rest = { 1, function(v, c) return c.rest == (v and true or false) end },
    city = { 1, function(v, c) return c.rest == (v and true or false) end },
    wild = { 1, function(v, c) return (not c.rest and c.instance == "none") == (v and true or false) end },
    reload = { 0, function(v, c) return not v or c.rest end }, -- a reload only where it's harmless
    instance = { 3, function(v, c) return (v == "any" and c.instance ~= "none") or AnyIs(v, c.instance) end },
    zone = { 4, function(v, c)
        for _, z in ipairs(List(v)) do
            if tonumber(z) and tonumber(z) == c.mapID then return true end
            if not tonumber(z) and Contains(c.zone, z) then return true end
        end
        return false
    end },
    subzone = { 4, function(v, c)
        for _, z in ipairs(List(v)) do if Contains(c.subzone, z) then return true end end
        return false
    end },
    frame = { 5, function(v, c)
        for _, f in ipairs(List(v)) do if ns.openFrames[f:lower()] then return true end end
        return false
    end },
    group = { 1, function(v, c) return AnyIs(v, c.group) end },
    mounted = { 0, function(v, c) return c.mounted == (v and true or false) end },
    -- fishing right now (only plain fishing can be interrupted: with a lure on, nothing pops up)
    fishing = { 4, function(v, c) return (c.activity ~= nil and c.activity:find("fishing", 1, true) ~= nil) == (v and true or false) end },
    item = { 1, function(v) -- "itemID" or "itemID:count", several separated by commas (all needed)
        for _, it in ipairs(List(v)) do
            local id, n = it:match("^(%d+):?(%d*)$")
            if not id or (GetItemCount(tonumber(id)) or 0) < (tonumber(n) or 1) then return false end
        end
        return true
    end },
    spell = { 2, function(v)
        for _, s in ipairs(List(v)) do if tonumber(s) and Known(tonumber(s)) then return true end end
        return false
    end },
    money = { 0, function(v) return GetMoney() >= (tonumber(v) or 0) end },
    addon = { 0, function(v)
        for _, a in ipairs(List(v)) do if not IsLoaded(a) then return false end end
        return true
    end },
}
ns.NEEDS = NEEDS

-- Does the task fit this moment? Returns fits, rank, and (when it doesn't) the first need that failed.
-- The tested addon itself must be loaded, or there's nothing to test (the demo tour's mods are made up).
function ns.Fits(task, ctx)
    if not ns.demo and task.addon and task.addon ~= "" and not IsLoaded(task.addon) then return false, 0, "addon not loaded" end
    local rank = tonumber(task.priority) or 0
    for key, v in pairs(ns.TaskNeeds(task)) do
        local need = NEEDS[key]
        if not need then return false, 0, "unknown need " .. key end
        local ok, fits = pcall(need[2], v, ctx)
        if not ok or not fits then return false, 0, key end
        rank = rank + need[1]
    end
    return true, rank
end

-- Situational tasks wait for a place or window; the scheduler offers them as soon as they fit.
function ns.IsSituational(task)
    local n = ns.TaskNeeds(task)
    return n.frame ~= nil or n.zone ~= nil or n.subzone ~= nil or n.instance ~= nil or n.fishing ~= nil
end

-- A short, readable summary of a task's needs, for the panel and /mtd list.
function ns.DescribeNeeds(task)
    local parts = {}
    for k, v in pairs(ns.TaskNeeds(task)) do
        parts[#parts + 1] = (v == true) and k or (k .. " " .. tostring(v))
    end
    table.sort(parts)
    return table.concat(parts, ", ")
end
