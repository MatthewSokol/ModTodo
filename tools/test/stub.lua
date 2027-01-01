-- A tiny stand-in for the WoW API, enough to load ModTodo's files and run their logic outside the game.
-- Tests change `wow` (the fake world) and call `fire(event, ...)` to deliver events.
unpack = unpack or table.unpack
wow = {
    now = 1000, epoch = 1764000000, class = "MAGE", level = 40, faction = "Alliance", zone = "Stormwind City",
    subzone = "Trade District", mapID = 1453, resting = true, instance = "none", raid = false, group = false,
    mounted = false, dead = false, taxi = false, combat = false, items = {}, spells = {}, loaded = { ModTodo = true },
    printed = {}, timers = {},
}

local frames = {}
local Frame = {}
Frame.__index = function(_, k) return Frame[k] or function() end end
function Frame:RegisterEvent(e)
    if e:find("^GUILDBANK") then error("unknown event " .. e) end -- like a client without guild banks
    self.events[e] = true
end
function Frame:SetScript(name, fn) self.scripts[name] = fn end
function Frame:GetScript(name) return self.scripts[name] end
function Frame:Show() self.shown = true end
function Frame:Hide() self.shown = false end
function Frame:IsShown() return self.shown end
function Frame:SetShown(v) self.shown = v and true or false end
function Frame:IsVisible() return self.shown end
function Frame:GetFrameLevel() return 1 end
function Frame:GetWidth() return self.width or 100 end
function Frame:GetHeight() return self.height or 20 end
function Frame:SetWidth(w) self.width = w end
function Frame:SetHeight(h) self.height = h end
function Frame:SetSize(w, h) self.width, self.height = w, h end
function Frame:GetStringHeight() return 14 end
function Frame:SetText(t) self.text = t end
function Frame:GetText() return self.text end
function Frame:GetPoint() return "CENTER", nil, "CENTER", 0, 0 end
function Frame:CreateFontString() return CreateFrame("FontString") end
function Frame:CreateTexture() return CreateFrame("Texture") end
function Frame:GetChecked() return self.checked end
function Frame:SetChecked(v) self.checked = v end
function Frame:GetValue() return self.value end
function Frame:SetValue(v) self.value = v; local f = self.scripts.OnValueChanged; if f then f(self, v) end end
function Frame:Click() local f = self.scripts.OnClick; if f then f(self, "LeftButton") end end

function CreateFrame(kind, name, parent)
    local f = setmetatable({ kind = kind, events = {}, scripts = {}, shown = true, parent = parent }, Frame)
    frames[#frames + 1] = f
    if kind == "CheckButton" then f.Text = setmetatable({ kind = "FontString", events = {}, scripts = {}, shown = true }, Frame) end
    if name then _G[name] = f end
    return f
end
function fire(event, ...)
    for _, f in ipairs(frames) do
        if f.events[event] and f.scripts.OnEvent then f.scripts.OnEvent(f, event, ...) end
    end
end

UIParent = CreateFrame("Frame")
DEFAULT_CHAT_FRAME = { AddMessage = function(_, m) wow.printed[#wow.printed + 1] = m end }
SlashCmdList = {}
C_AddOns = {
    GetAddOnMetadata = function(a, k) if k == "Version" then return wow.version and wow.version[a] or "v0.0.0-1-gtest" end end,
    IsAddOnLoaded = function(a) return wow.loaded[a] and true or false end,
}
C_Timer = {
    After = function(s, fn) wow.timers[#wow.timers + 1] = { at = wow.now + s, fn = fn } end,
    NewTicker = function(s, fn) local t = { every = s, fn = fn, Cancel = function(self) self.cancelled = true end }; wow.ticker = t; return t end,
}
C_Map = { GetBestMapForUnit = function() return wow.mapID end }
function GetTime() return wow.now end
function time(t) if t then return os.time(t) end return wow.epoch + wow.now end
-- the hour is fixed at 9 AM (before the daily priority question) unless a test sets wow.hour
function date(fmt, t)
    if fmt == "%H" then return string.format("%02d", wow.hour or 9) end
    if fmt == "%w" then return tostring(wow.wday or 3) end
    return os.date(fmt, t)
end
-- the group: wow.mates = { { guild = true }, { friend = true }, {} } (party1, party2, ...)
function GetNumGroupMembers() return wow.mates and (#wow.mates + 1) or 0 end
function UnitExists(unit) local i = tonumber(unit:match("%d+$") or ""); return wow.mates ~= nil and i ~= nil and wow.mates[i] ~= nil end
function UnitIsInMyGuild(unit) local i = tonumber(unit:match("%d+$") or ""); return i and wow.mates and wow.mates[i] and wow.mates[i].guild or false end
function UnitGUID(unit)
    local i = unit and tonumber(unit:match("%d+$") or "")
    if i then return "Player-1-mate" .. i end
    return wow.guid or "Player-1-00000001"
end
C_FriendList = { IsFriend = function(guid) local i = tonumber(guid:match("mate(%d+)$") or ""); return i and wow.mates and wow.mates[i] and wow.mates[i].friend or false end }
function UnitClass() return "Mage", wow.class end
function UnitLevel() return wow.level end
function UnitFactionGroup() return wow.faction end
function UnitIsDeadOrGhost() return wow.dead end
function UnitOnTaxi() return wow.taxi end
function UnitAffectingCombat() return wow.combat end
function InCombatLockdown() return wow.combat end
function GetRealZoneText() return wow.zone end
function GetSubZoneText() return wow.subzone end
function IsResting() return wow.resting end
function IsInInstance() return wow.instance ~= "none", wow.instance end
function IsInRaid() return wow.raid end
function IsInGroup() return wow.group or wow.raid end
function IsMounted() return wow.mounted end
function GetItemCount(id) return wow.items[id] or 0 end
function IsPlayerSpell(id) return wow.spells[id] or false end
function GetMoney() return 0 end
function PlaySound() end
function strtrim(s) return (s:gsub("^%s+", ""):gsub("%s+$", "")) end
function ChatEdit_GetActiveWindow() return wow.typing end
SOUNDKIT = {}
math.random = function(a, b) if a and b then return a end return 0 end -- deterministic gaps: always the minimum

GameTooltip = CreateFrame("GameTooltip")
UISpecialFrames = {}
tinsert = table.insert
function wipe(t) for k in pairs(t) do t[k] = nil end return t end
function UIDropDownMenu_SetWidth() end
function UIDropDownMenu_Initialize(dd, fn) dd.init = fn end
function UIDropDownMenu_SetText(dd, t) dd.text = t end
function UIDropDownMenu_CreateInfo() return {} end
function UIDropDownMenu_AddButton(info) wow.menu = wow.menu or {}; table.insert(wow.menu, info) end
function ToggleDropDownMenu(level, value, dd) wow.menu = {}; dd.init(dd, level) end
function CloseDropDownMenus() end
function UnitCastingInfo() return wow.cast end
function UnitChannelInfo() return wow.channel end
function GetWeaponEnchantInfo() return wow.lure or false end
function GetBuildInfo() return "1.15.0", "1", "Nov 1 2025", wow.iface or 16001 end
function LoggingChat(on) if on ~= nil then wow.chatlog = on and true or false end return wow.chatlog or false end
function GetSpellInfo(id) if id == 7620 then return "Fishing" end end
