-- Once a day (from noon, at a quiet moment): which mods ship next? Up/down arrows order them, and one can
-- be Urgent. Tests are weighted by it (ns.AddonWeight). Also /mtd priority and a button in settings.
local _, ns = ...

local ASK_HOUR = 12 -- not before noon, local time
local W, ROW, PAD = 380, 24, 12
local win, rows = nil, {}

local function Today() return date("%Y-%m-%d") end

-- Due today? Only with two or more mods to order, from noon, once.
function ns.PrioDue()
    local p = ModTodoDB.prio
    if p and p.day == Today() then return false end
    if tonumber(date("%H")) < ASK_HOUR then return false end
    return #ns.PrioAddons() >= 2
end

function ns.PriorityShown() return win ~= nil and win:IsShown() end

local Layout
local function Arrow(parent, up)
    local b = CreateFrame("Button", nil, parent)
    b:SetSize(20, 20)
    local tex = up and "Interface\\Buttons\\UI-ScrollBar-ScrollUpButton-" or "Interface\\Buttons\\UI-ScrollBar-ScrollDownButton-"
    b:SetNormalTexture(tex .. "Up"); b:SetPushedTexture(tex .. "Down"); b:SetDisabledTexture(tex .. "Disabled")
    b:SetHighlightTexture(tex .. "Highlight", "ADD")
    return b
end

local function Row(i)
    local r = rows[i]
    if r then return r end
    r = CreateFrame("Frame", nil, win)
    r:SetSize(W - 2 * PAD, ROW)
    r.num = r:CreateFontString(nil, "OVERLAY", "GameFontNormal"); r.num:SetPoint("LEFT", 0, 0); r.num:SetWidth(18)
    r.name = r:CreateFontString(nil, "OVERLAY", "GameFontHighlight"); r.name:SetPoint("LEFT", 20, 0)
    r.name:SetWidth(W - 2 * PAD - 20 - 112); r.name:SetJustifyH("LEFT"); r.name:SetWordWrap(false)
    r.urgent = CreateFrame("Button", nil, r, "UIPanelButtonTemplate"); r.urgent:SetSize(62, 20); r.urgent:SetPoint("RIGHT", 0, 0)
    r.down = Arrow(r, false); r.down:SetPoint("RIGHT", r.urgent, "LEFT", -4, 0)
    r.up = Arrow(r, true); r.up:SetPoint("RIGHT", r.down, "LEFT", -2, 0)
    r.up:SetScript("OnClick", function() ns.MoveAddon(r.addon, -1); Layout() end)
    r.down:SetScript("OnClick", function() ns.MoveAddon(r.addon, 1); Layout() end)
    r.urgent:SetScript("OnClick", function() ns.SetUrgent(r.addon); Layout() end)
    rows[i] = r
    return r
end

Layout = function()
    local list, p = ns.PrioAddons(), ModTodoDB.prio
    p.at = time() -- any look at the list counts as having set an order
    for i, addon in ipairs(list) do
        local r = Row(i)
        r.addon = addon
        r:SetPoint("TOPLEFT", PAD, -34 - (i - 1) * ROW)
        r.num:SetText(i .. ".")
        local n = ns.OpenCount(addon)
        local stale = ns.StaleDays and ns.StaleDays(addon)
        local extra = {}
        if n > 0 then extra[#extra + 1] = string.format("%d test%s", n, n == 1 and "" or "s") end
        if stale then extra[#extra + 1] = string.format("waiting %d day%s", stale, stale == 1 and "" or "s") end
        r.name:SetText(ns.ModTitle(addon) .. (#extra > 0 and ("  |cff888888(" .. table.concat(extra, ", ") .. ")|r") or ""))
        local urgent = p.urgent == addon
        r.urgent:SetText(urgent and "|cffff5555Urgent|r" or "Urgent")
        if r.up.SetEnabled then r.up:SetEnabled(i > 1); r.down:SetEnabled(i < #list) end
        r:Show()
    end
    for i = #list + 1, #rows do rows[i]:Hide() end
    win.empty:SetShown(#list == 0)
    win:SetHeight(34 + math.max(1, #list) * ROW + 40)
end

local function Build()
    win = CreateFrame("Frame", "ModTodoPriority", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
    win:SetSize(W, 120)
    win:SetPoint("CENTER", UIParent, "CENTER", 0, 120)
    win:SetFrameStrata("DIALOG")
    win:SetClampedToScreen(true)
    win:SetMovable(true); win:EnableMouse(true); win:RegisterForDrag("LeftButton")
    win:SetScript("OnDragStart", win.StartMoving)
    win:SetScript("OnDragStop", win.StopMovingOrSizing)
    win:SetBackdrop({ bgFile = "Interface\\Buttons\\WHITE8x8", edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border",
        edgeSize = 14, insets = { left = 4, right = 4, top = 4, bottom = 4 } })
    win:SetBackdropColor(0.05, 0.06, 0.08, 0.95)
    win:SetBackdropBorderColor(0.55, 0.6, 0.7, 1)
    tinsert(UISpecialFrames, "ModTodoPriority") -- Esc closes it
    local title = win:CreateFontString(nil, "OVERLAY", "GameFontNormal")
    title:SetPoint("TOPLEFT", PAD, -12)
    title:SetText("Which mods ship next?")
    local close = CreateFrame("Button", nil, win, "UIPanelCloseButton")
    close:SetPoint("TOPRIGHT", 2, 2)
    win.empty = win:CreateFontString(nil, "OVERLAY", "GameFontDisable")
    win.empty:SetPoint("TOPLEFT", PAD, -38)
    win.empty:SetText("No mods found: run tools/build-tasks.js.")
    local done = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    done:SetSize(80, 22); done:SetPoint("BOTTOMRIGHT", -PAD, 10); done:SetText("Done")
    done:SetScript("OnClick", function() win:Hide() end)
    win.done = done
    local hint = win:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    hint:SetPoint("BOTTOMLEFT", PAD, 16)
    hint:SetText("Top mods' tests come first.")
end

function ns.ShowPriority(trigger)
    if not win then Build() end
    local p = ModTodoDB.prio or {}
    ModTodoDB.prio = p
    p.order = p.order or {}
    p.day = Today()
    Layout()
    win:Show()
    ns.Log("basic", "mod priorities (" .. (trigger or "manual") .. ")")
end

ns.On("PLAYER_REGEN_DISABLED", function() if win then win:Hide() end end) -- asked again tomorrow, or /mtd priority

ns.commands.priority = { help = "order your mods for the next rollout", fn = function() ns.ShowPriority("manual") end }

-- ---- play days: the release bar is 3 days played with a Beta installed ----
-- Per mod and installed version (its TOC Version), the local dates you played with it loaded: counted after
-- 5 minutes in the world, then every 10, so a quick /reload-and-out doesn't count. Dates only, never names.
-- tools/ready.js joins them across clients and accounts.
local Meta = (C_AddOns and C_AddOns.GetAddOnMetadata) or GetAddOnMetadata
local IsLoaded = (C_AddOns and C_AddOns.IsAddOnLoaded) or IsAddOnLoaded
local PLAYED_AFTER, PLAYED_EVERY, KEEP_DAYS, KEEP_VERSIONS = 300, 600, 30, 5

local function Prune(per)
    local vs = {}
    for v, e in pairs(per) do vs[#vs + 1] = { v = v, last = e.days[#e.days] or "" } end
    if #vs <= KEEP_VERSIONS then return end
    table.sort(vs, function(a, b) return a.last > b.last end)
    for i = KEEP_VERSIONS + 1, #vs do per[vs[i].v] = nil end
end

function ns.MarkPlayed()
    if not ModTodoDB then return end
    ModTodoDB.played = ModTodoDB.played or {}
    local today = Today()
    for _, m in ipairs((ModTodoTasks and ModTodoTasks.mods) or {}) do
        local v = IsLoaded(m.addon) and Meta and Meta(m.addon, "Version")
        if v and v ~= "" then
            local per = ModTodoDB.played[m.addon] or {}
            ModTodoDB.played[m.addon] = per
            local e = per[v] or { days = {} }
            per[v] = e
            if e.days[#e.days] ~= today then
                table.insert(e.days, today)
                if #e.days > KEEP_DAYS then table.remove(e.days, 1) end
            end
            Prune(per)
        end
    end
end

local function PlayedTick() ns.MarkPlayed(); C_Timer.After(PLAYED_EVERY, PlayedTick) end
ns.On("PLAYER_LOGIN", function() C_Timer.After(PLAYED_AFTER, PlayedTick) end)
