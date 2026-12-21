-- Once a day (from noon, at a quiet moment): which mods ship next? Up/down arrows order them, and one can
-- be Urgent. Tests are weighted by it (ns.AddonWeight). Also /mtd priority and a button in settings.
-- Each day starts from the predicted order (wow-mod-dev's priority.js, through Tasks.lua: a score from your
-- requests and the mod's downloads), unless you already set one today. The order you save is what
-- priority.js learns from. Columns show the score, downloads and last touched; clicking one sorts the view
-- only, and "Use this order" copies a sorted view into your order.
local _, ns = ...

local ASK_HOUR = 12 -- not before noon, local time
local W, ROW, PAD, TOP = 640, 24, 12, 58
local FAR = 3 -- a mod you moved this many places from its prediction says so
-- { header, width, sort key }; the first click on a column sorts best first (highest score, most
-- downloads, most recently touched), the next reverses it
local COLS = { { "#", 26, "order" }, { "Mod", 252, "title" }, { "Score", 56, "score" }, { "Downloads", 76, "downloads" },
    { "Last touched", 96, "touched" } }
local win, rows = nil, {}
local view = { key = "score", desc = true }

local function Today() return date("%Y-%m-%d") end

-- Due today? Only with two or more mods to order, from noon, once.
function ns.PrioDue()
    local p = ModTodoDB.prio
    if p and p.day == Today() then return false end
    if tonumber(date("%H")) < ASK_HOUR then return false end
    return #ns.PrioAddons() >= 2
end

function ns.PriorityShown() return win ~= nil and win:IsShown() end
function ns.PriorityFrame() return win end

-- The prediction for a mod (score, downloads, touched), or nil.
function ns.Predicted(addon)
    for _, m in ipairs((ModTodoTasks and ModTodoTasks.mods) or {}) do
        if m.addon == addon then return m.score and m or nil end
    end
end

-- Your order rebuilt from a list (the listed mods first, the rest after in their old place).
local function SetOrder(list)
    local p, seen, out = ModTodoDB.prio, {}, {}
    for _, a in ipairs(list) do if not seen[a] then out[#out + 1] = a; seen[a] = true end end
    for _, a in ipairs(p.order or {}) do if not seen[a] then out[#out + 1] = a; seen[a] = true end end
    p.order = out
end

local function Value(addon, key, pos)
    if key == "order" then return pos[addon] end
    if key == "title" then return ns.ModTitle(addon):lower() end
    local m = ns.Predicted(addon)
    if key == "touched" then return m and m.touched or "" end
    return m and m[key] or -1
end

-- The mods as the view shows them: your order, or sorted by a column (ties keep your order).
function ns.PrioView(key, desc)
    local list, pos = ns.PrioAddons(), {}
    for i, a in ipairs(list) do pos[a] = i end
    key = key or view.key
    if desc == nil then desc = view.desc end
    if key == "order" and not desc then return list end
    table.sort(list, function(x, y)
        local vx, vy = Value(x, key, pos), Value(y, key, pos)
        if vx ~= vy then if desc then return vx > vy end return vx < vy end
        return pos[x] < pos[y]
    end)
    return list
end

-- Each day's starting point: the predicted order, highest score first; mods without a score keep their
-- place after them. Nothing changes without predictions.
function ns.ApplyPredicted()
    local list = ns.PrioView("score", true)
    if not ns.Predicted(list[1] or "") then return false end
    SetOrder(list)
    return true
end

-- Places from the predicted order, among this client's mods (nil without a prediction).
local function PredictedRank(addon)
    if not ns.Predicted(addon) then return nil end
    for i, a in ipairs(ns.PrioView("score", true)) do if a == addon then return i end end
end

local Layout
local function Arrow(parent, up)
    local b = CreateFrame("Button", nil, parent)
    b:SetSize(20, 20)
    local tex = up and "Interface\\Buttons\\UI-ScrollBar-ScrollUpButton-" or "Interface\\Buttons\\UI-ScrollBar-ScrollDownButton-"
    b:SetNormalTexture(tex .. "Up"); b:SetPushedTexture(tex .. "Down"); b:SetDisabledTexture(tex .. "Disabled")
    b:SetHighlightTexture(tex .. "Highlight", "ADD")
    return b
end

-- An arrow moves a mod in your order, so the view goes back to your order to show it.
local function Move(addon, delta)
    view.key, view.desc = "order", false
    ns.MoveAddon(addon, delta)
    Layout()
end

local function Row(i)
    local r = rows[i]
    if r then return r end
    r = CreateFrame("Frame", nil, win)
    r:SetSize(W - 2 * PAD, ROW)
    r.cells, r.x = {}, 0
    for k, c in ipairs(COLS) do
        local fs = r:CreateFontString(nil, "OVERLAY", k == 1 and "GameFontNormal" or "GameFontHighlight")
        fs:SetPoint("LEFT", r.x, 0); fs:SetWidth(c[2] - 6); fs:SetJustifyH("LEFT"); fs:SetWordWrap(false)
        r.cells[k], r.x = fs, r.x + c[2]
    end
    r.urgent = CreateFrame("Button", nil, r, "UIPanelButtonTemplate"); r.urgent:SetSize(62, 20); r.urgent:SetPoint("RIGHT", 0, 0)
    r.down = Arrow(r, false); r.down:SetPoint("RIGHT", r.urgent, "LEFT", -4, 0)
    r.up = Arrow(r, true); r.up:SetPoint("RIGHT", r.down, "LEFT", -2, 0)
    r.up:SetScript("OnClick", function() Move(r.addon, -1) end)
    r.down:SetScript("OnClick", function() Move(r.addon, 1) end)
    r.urgent:SetScript("OnClick", function() ns.SetUrgent(r.addon); Layout() end)
    r:EnableMouse(true)
    r:SetScript("OnEnter", function(self)
        if not self.tip then return end
        GameTooltip:SetOwner(self, "ANCHOR_RIGHT"); GameTooltip:SetText(self.tip, 1, 1, 1, 1, true); GameTooltip:Show()
    end)
    r:SetScript("OnLeave", function() GameTooltip:Hide() end)
    rows[i] = r
    return r
end

local UP, DOWN = " |TInterface\\ChatFrame\\UI-ChatIcon-ScrollUp-Up:14|t", " |TInterface\\ChatFrame\\UI-ChatIcon-ScrollDown-Up:14|t"
local function Headers()
    for k, b in ipairs(win.heads) do
        local c = COLS[k]
        local on = c[3] == view.key
        -- the arrow points the way values grow down the list
        b.label:SetText(c[1] .. (on and ((view.desc and c[3] ~= "order") and DOWN or UP) or ""))
    end
end

local function SameOrder(a, b)
    for i = 1, #a do if a[i] ~= b[i] then return false end end
    return true
end

Layout = function()
    local p = ModTodoDB.prio
    p.at = time() -- any look at the list counts as having set an order
    local mine, list = ns.PrioAddons(), ns.PrioView()
    local place = {}
    for i, a in ipairs(mine) do place[a] = i end
    Headers()
    for i, addon in ipairs(list) do
        local r = Row(i)
        r.addon = addon
        r:SetPoint("TOPLEFT", PAD, -TOP - (i - 1) * ROW)
        local n = ns.OpenCount(addon)
        local stale = ns.StaleDays and ns.StaleDays(addon)
        local extra = {}
        if n > 0 then extra[#extra + 1] = string.format("%d test%s", n, n == 1 and "" or "s") end
        if stale then extra[#extra + 1] = string.format("waiting %d day%s", stale, stale == 1 and "" or "s") end
        local rank = PredictedRank(addon)
        local far = rank and math.abs(rank - place[addon]) >= FAR
        if far then extra[#extra + 1] = "predicted #" .. rank end
        local m = ns.Predicted(addon)
        local v = { place[addon] .. ".", ns.ModTitle(addon) .. (#extra > 0 and ("  |cff888888(" .. table.concat(extra, ", ") .. ")|r") or ""),
            m and string.format("%.1f", m.score) or "-", m and m.downloads and tostring(m.downloads) or "-", m and m.touched or "-" }
        for k, fs in ipairs(r.cells) do fs:SetText(v[k]) end
        r.tip = far and string.format("You placed this %d places from its prediction (#%d). Your order teaches the predictions.",
            math.abs(rank - place[addon]), rank) or nil
        local urgent = p.urgent == addon
        r.urgent:SetText(urgent and "|cffff5555Urgent|r" or "Urgent")
        if r.up.SetEnabled then r.up:SetEnabled(place[addon] > 1); r.down:SetEnabled(place[addon] < #mine) end
        r:Show()
    end
    for i = #list + 1, #rows do rows[i]:Hide() end
    win.empty:SetShown(#list == 0)
    win.apply:SetShown(not SameOrder(list, mine))
    win:SetHeight(TOP + math.max(1, #list) * ROW + 44)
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
    win.heads = {}
    local x = PAD
    for k, c in ipairs(COLS) do
        local b = CreateFrame("Button", nil, win)
        b:SetSize(c[2] - 2, 20); b:SetPoint("TOPLEFT", x, -TOP + 24)
        b:SetHighlightTexture("Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD")
        b.label = b:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
        b.label:SetPoint("LEFT", 0, 0); b.label:SetWidth(c[2] - 4); b.label:SetJustifyH("LEFT"); b.label:SetWordWrap(false)
        b:SetScript("OnClick", function()
            if view.key == c[3] then view.desc = not view.desc
            else view.key, view.desc = c[3], c[3] ~= "order" and c[3] ~= "title" end
            Layout()
        end)
        b:SetScript("OnEnter", function(self)
            GameTooltip:SetOwner(self, "ANCHOR_TOP")
            GameTooltip:SetText(c[3] == "order" and "Your order (the arrows)." or ("Sort the view by " .. c[1] ..
                "; click again to reverse. Your order changes only with the arrows or Use this order."), 1, 1, 1, 1, true)
            GameTooltip:Show()
        end)
        b:SetScript("OnLeave", function() GameTooltip:Hide() end)
        win.heads[k], x = b, x + c[2]
    end
    win.empty = win:CreateFontString(nil, "OVERLAY", "GameFontDisable")
    win.empty:SetPoint("TOPLEFT", PAD, -TOP - 4)
    win.empty:SetText("No mods found: run tools/build-tasks.js.")
    local done = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    done:SetSize(80, 22); done:SetPoint("BOTTOMRIGHT", -PAD, 10); done:SetText("Done")
    done:SetScript("OnClick", function() win:Hide() end)
    win.done = done
    local apply = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    apply:SetSize(120, 22); apply:SetPoint("RIGHT", done, "LEFT", -6, 0); apply:SetText("Use this order")
    apply:SetScript("OnClick", function() SetOrder(ns.PrioView()); view.key, view.desc = "order", false; Layout() end)
    apply:SetScript("OnEnter", function(self)
        GameTooltip:SetOwner(self, "ANCHOR_TOP"); GameTooltip:SetText("Make the order shown here your order (the # column).", 1, 1, 1, 1, true); GameTooltip:Show()
    end)
    apply:SetScript("OnLeave", function() GameTooltip:Hide() end)
    win.apply = apply
    local hint = win:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    hint:SetPoint("BOTTOMLEFT", PAD, 16)
    hint:SetText("Starts from the predicted order. Top mods' tests come first.")
end

function ns.ShowPriority(trigger)
    if not win then Build() end
    local p = ModTodoDB.prio or {}
    ModTodoDB.prio = p
    p.order = p.order or {}
    -- a new day starts from the predictions; an order you set today stays
    if p.day ~= Today() then ns.ApplyPredicted() end
    p.day = Today()
    view.key, view.desc = "score", true
    Layout()
    win:Show()
    ns.Log("basic", "mod priorities (" .. (trigger or "manual") .. ")")
end

ns.On("PLAYER_REGEN_DISABLED", function() if win then win:Hide() end end) -- asked again tomorrow, or /mtd priority

ns.commands.priority = { help = "order your mods for the next rollout", fn = function() ns.ShowPriority("manual") end }

-- for the tests
function ns.PrioViewKey() return view.key .. " " .. (view.desc and "desc" or "asc") end
function ns.PrioHeads() return win and win.heads end
function ns.PrioApply() return win and win.apply end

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
