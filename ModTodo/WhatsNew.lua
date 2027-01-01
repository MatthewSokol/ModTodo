-- Welcome and What's new: one small popup the first time Mod Todo loads after a fresh install (Welcome)
-- or an upgrade with highlights since the version you last saw (What's new), each with Take the tour.
-- /mtd whatsnew shows it again. ModTodoDB.lastSeenVersion is written when it closes.
local _, ns = ...

-- Highlights, newest first: at most three short lines per version, from its changelog's Added bullets.
ns.WhatsNew = {
    { v = "1.1.0",
        "/mtd priority: your mods in priority order, each with its next step. Drag to correct.",
        "Testing, Backlog, Features and Totals are now tabs of the same window.",
        "Old tests stay quiet while a mod has a release to finish.",
    },
    { v = "1.0.0",
        "Tests from your mods' checklists, offered at quiet moments while you play.",
        "/mtd tasks lists every open test; /mtd features shows where each feature stands.",
        "Priority levels P0 to P5 on every test, feature and backlog item.",
    },
}

-- "v1.2.0-3-gabc1234" -> 1, 2, 0; no X.Y.Z at all (a bare commit) -> 0, 0, 0
local function Parts(v)
    local a, b, c = tostring(v or ""):match("(%d+)%.(%d+)%.(%d+)")
    return tonumber(a) or 0, tonumber(b) or 0, tonumber(c) or 0
end
function ns.VersionNewer(x, y) -- is x newer than y (X.Y.Z parts only)?
    local a1, b1, c1 = Parts(x)
    local a2, b2, c2 = Parts(y)
    if a1 ~= a2 then return a1 > a2 end
    if b1 ~= b2 then return b1 > b2 end
    return c1 > c2
end

-- What to show: "welcome", or "whatsnew" with the entries newer than the version last seen, or nil.
function ns.WhatsNewDue()
    local db = ModTodoDB
    if not db or ns.demo then return nil end
    if not db.lastSeenVersion and (db.sessions or 0) <= 1 and not next(db.results or {}) then return "welcome" end
    local since = db.lastSeenVersion or "0.0.0"
    for _, e in ipairs(ns.WhatsNew) do if ns.VersionNewer(e.v, since) then return "whatsnew" end end
    return nil
end
function ns.WhatsNewEntries(since)
    local out, lines = {}, 0
    for _, e in ipairs(ns.WhatsNew) do
        if not since or ns.VersionNewer(e.v, since) then
            out[#out + 1] = e
            lines = lines + #e
            if lines >= 8 then break end
        end
    end
    return out
end

local win
local function Seen()
    local newest = ns.WhatsNew[1] and ns.WhatsNew[1].v
    local running = ns.VERSION
    if ModTodoDB then
        ModTodoDB.lastSeenVersion = (newest and ns.VersionNewer(newest, running)) and newest or running
    end
end
local function Build()
    win = CreateFrame("Frame", "ModTodoWhatsNew", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
    win:SetSize(380, 200)
    win:SetPoint("CENTER", 0, 120)
    win:SetFrameStrata("DIALOG")
    if win.SetBackdrop then
        win:SetBackdrop({ bgFile = "Interface\\DialogFrame\\UI-DialogBox-Background", edgeFile = "Interface\\DialogFrame\\UI-DialogBox-Border",
            edgeSize = 24, insets = { left = 6, right = 6, top = 6, bottom = 6 } })
    end
    win:SetMovable(true); win:EnableMouse(true); win:RegisterForDrag("LeftButton")
    win:SetScript("OnDragStart", win.StartMoving)
    win:SetScript("OnDragStop", win.StopMovingOrSizing)
    win:SetScript("OnHide", Seen)
    tinsert(UISpecialFrames, "ModTodoWhatsNew") -- Escape closes it
    win.icon = win:CreateTexture(nil, "ARTWORK")
    win.icon:SetSize(32, 32); win.icon:SetPoint("TOPLEFT", 16, -16)
    win.icon:SetTexture("Interface\\AddOns\\ModTodo\\Icon")
    win.title = win:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
    win.title:SetPoint("TOPLEFT", win.icon, "TOPRIGHT", 10, -2)
    win.body = win:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
    win.body:SetPoint("TOPLEFT", 18, -58); win.body:SetWidth(344); win.body:SetJustifyH("LEFT")
    win.tour = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    win.tour:SetSize(120, 22); win.tour:SetPoint("BOTTOMLEFT", 18, 16); win.tour:SetText("Take the tour")
    win.tour:SetScript("OnClick", function() win:Hide(); ns.DemoStart() end)
    win.close = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    win.close:SetSize(90, 22); win.close:SetPoint("BOTTOMRIGHT", -18, 16); win.close:SetText("Close")
    win.close:SetScript("OnClick", function() win:Hide() end)
end

-- kind: "welcome" or "whatsnew"; since: show entries newer than this (nil: all, as /mtd whatsnew does)
function ns.ShowWhatsNew(kind, since)
    if not win then Build() end
    if kind == "welcome" then
        win.title:SetText("Welcome to Mod Todo")
        win.body:SetText("Mod Todo offers tests of the addons you develop at quiet moments while you play: "
            .. "a test that fits where you are, never in combat.\n\nTake the tour to see it with made-up tests, "
            .. "or type /mtd for the commands.")
    else
        local entries = ns.WhatsNewEntries(since)
        local shown = entries[1] and entries[1].v
        local v = (shown and ns.VersionNewer(shown, ns.VERSION)) and shown or ns.VERSION
        win.title:SetText("What's new in Mod Todo " .. tostring(v):gsub("^v", ""))
        local lines = {}
        for _, e in ipairs(entries) do
            lines[#lines + 1] = "|cffffd100" .. e.v .. "|r"
            for _, l in ipairs(e) do lines[#lines + 1] = "  - " .. l end
        end
        if #entries < #ns.WhatsNew and not since then lines[#lines + 1] = "and more: see the changelog." end
        win.body:SetText(table.concat(lines, "\n"))
    end
    win:SetHeight(110 + (win.body:GetStringHeight() or 80))
    win:Show()
end
function ns.WhatsNewShown() return win ~= nil and win:IsShown() end
function ns.WhatsNewFrame() return win end

-- After login settles, once per version, never in combat or over a test popup.
local function Try(tries)
    local kind = ns.WhatsNewDue()
    if not kind then return end
    if InCombatLockdown() or ns.popup or ns.demo then
        if tries < 30 then C_Timer.After(20, function() Try(tries + 1) end) end
        return
    end
    ns.ShowWhatsNew(kind, ModTodoDB.lastSeenVersion or "0.0.0")
end
ns.On("PLAYER_ENTERING_WORLD", function(_, isInitialLogin, isReload)
    if isInitialLogin or isReload then C_Timer.After(6, function() Try(0) end) end
end)

ns.commands.whatsnew = { help = "what's new in this version (and the welcome tour)", fn = function()
    ns.ShowWhatsNew("whatsnew")
end }
