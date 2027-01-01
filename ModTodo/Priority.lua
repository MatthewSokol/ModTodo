-- Once a day (from noon, at a quiet moment): which mods ship next? Up/down arrows order them, and one can
-- be Urgent. Tests are weighted by it (ns.AddonWeight). Also /mtd priority and a button in settings.
-- Each day starts from the predicted order (wow-mod-dev's priority.js, through Tasks.lua: a score from your
-- requests and the mod's downloads), unless you already set one today. The order you save is what
-- priority.js learns from. Columns show the score, downloads and last touched; clicking one sorts the view
-- only, and "Use this order" copies a sorted view into your order.
-- The mods sit in groups that fold (ns.PrioGroups), in a list that scrolls, so the window keeps its size.
local _, ns = ...

local ASK_HOUR = 12 -- not before noon, local time
local W, ROW, PAD, TOP = 664, 24, 12, 58
local SHOWN = 14 -- lines before the list scrolls
local FAR = 3 -- a mod you moved this many places from its prediction says so
-- { header, width, sort key }; the first click on a column sorts best first (highest score, most
-- downloads, most recently touched), the next reverses it
local COLS = { { "#", 26, "order" }, { "Mod", 252, "title" }, { "Score", 56, "score" }, { "Downloads", 76, "downloads" },
    { "Last touched", 96, "touched" } }
local win, rows, headings = nil, {}, {}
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

-- Places from the predicted order, among this client's mods (only those with a prediction).
local function PredictedRanks()
    local out = {}
    for i, a in ipairs(ns.PrioView("score", true)) do if ns.Predicted(a) then out[a] = i end end
    return out
end

-- ---- groups: yours to change ----
-- THE PLACE TO EDIT. These four are a starting point: you, or your coding agent, can rename them, change
-- their rules, or add and remove rows to match how you work. They show in this order; a mod goes into the
-- first group whose `has` says yes, and into the last group if none does.
--   key    names the group in ModTodoDB.prioFold (folded or not); keep it unique
--   title  the heading; tip: its tooltip; fold = true: starts folded
--   has(m) m.addon, m.title, m.mine (in the task list's mods, so you develop it), m.tests (open tests),
--          m.inFlight (a feature in an open pull request, not released, Alpha or Beta), m.shipped (a released
--          feature), and for a mod with a prediction m.score, m.downloads, m.touched ("YYYY-MM-DD")
-- For example, a group of mods people actually use:
--   { key = "popular", title = "Popular", tip = "50 downloads or more.", has = function(m) return (m.downloads or 0) >= 50 end },
ns.PRIO_GROUPS = {
    { key = "dev", title = "In development", has = function(m) return m.mine and (m.inFlight or not m.shipped) end,
        tip = "Your mods with a feature on the way: an open pull request, not released yet, Alpha or Beta. A mod with nothing released yet is here too." },
    { key = "debt", title = "Testing debt", has = function(m) return m.mine and m.tests > 0 end,
        tip = "Your mods with every feature released, and tests still open." },
    { key = "clear", title = "Nothing to test", fold = true, has = function(m) return m.mine end,
        tip = "Your mods with every feature released and no open tests." },
    { key = "others", title = "Other people's addons", fold = true, has = function() return true end,
        tip = "Addons that aren't yours, with tests queued." },
}
local IN_FLIGHT = { indev = true, dev = true, alpha = true, beta = true }

-- { addon = group key }, and { addon = open tests }, for these mods.
local function GroupOf(list)
    local info, tests, out = {}, {}, {}
    for _, a in ipairs(list) do info[a] = { addon = a, title = ns.ModTitle(a), tests = 0 } end
    local mods = (ModTodoTasks and ModTodoTasks.mods) or {}
    for _, m in ipairs(mods) do
        local i = info[m.addon]
        if i then i.mine, i.score, i.downloads, i.touched = true, m.score, m.downloads, m.touched end
    end
    for _, f in ipairs(ns.Features()) do
        local i = info[f.addon]
        if i and IN_FLIGHT[f.status] then i.inFlight = true elseif i and f.status == "released" then i.shipped = true end
    end
    for _, t in ipairs(ns.Tasks()) do
        local i = info[t.addon or ""]
        if i and ns.State(t).status ~= "done" then i.tests = i.tests + 1 end
    end
    for _, a in ipairs(list) do
        local m = info[a]
        tests[a] = m.tests
        if #mods == 0 then m.mine, m.shipped = true, true end -- a hand-made task list without mods: all yours
        out[a] = ns.PRIO_GROUPS[#ns.PRIO_GROUPS].key
        for _, g in ipairs(ns.PRIO_GROUPS) do if g.has(m) then out[a] = g.key; break end end
    end
    return out, tests
end

-- The view in groups, empty ones left out: { { key, title, tip, folded, mods = { addon, ... }, tests = n } }
function ns.PrioGroups(list)
    list = list or ns.PrioView()
    local group, tests = GroupOf(list)
    local out, fold = {}, ModTodoDB.prioFold or {}
    for _, g in ipairs(ns.PRIO_GROUPS) do
        local e = { key = g.key, title = g.title, tip = g.tip, mods = {}, tests = 0, folded = g.fold or false }
        if fold[g.key] ~= nil then e.folded = fold[g.key] end
        for _, a in ipairs(list) do
            if group[a] == g.key then e.mods[#e.mods + 1] = a; e.tests = e.tests + (tests[a] or 0) end
        end
        if #e.mods > 0 then out[#out + 1] = e end
    end
    return out, tests, group
end

-- Past the next mod of its own group, up (-1) or down (+1) your order; false at the group's end.
function ns.MoveInGroup(addon, delta)
    local list = ns.PrioAddons()
    local group, from = GroupOf(list), nil
    for i, a in ipairs(list) do if a == addon then from = i end end
    local to = from and from + delta
    while to and list[to] and group[list[to]] ~= group[addon] do to = to + delta end
    if not to or not list[to] then return false end
    table.insert(list, to, table.remove(list, from))
    SetOrder(list)
    return true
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
    ns.MoveInGroup(addon, delta)
    Layout()
end

local function Row(i)
    local r = rows[i]
    if r then return r end
    r = CreateFrame("Frame", nil, win.content)
    r:SetSize(W - 2 * PAD - 24, ROW)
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

-- A group's heading: click it to fold or unfold.
local function Heading(i)
    local h = headings[i]
    if h then return h end
    h = CreateFrame("Button", nil, win.content)
    h:SetSize(W - 2 * PAD - 24, ROW)
    h.bg = h:CreateTexture(nil, "BACKGROUND"); h.bg:SetAllPoints(); h.bg:SetColorTexture(1, 1, 1, 0.08)
    h.sign = h:CreateTexture(nil, "ARTWORK"); h.sign:SetSize(16, 16); h.sign:SetPoint("LEFT", 2, 0)
    h:SetHighlightTexture("Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD")
    h.label = h:CreateFontString(nil, "OVERLAY", "GameFontNormal")
    h.label:SetPoint("LEFT", 24, 0); h.label:SetJustifyH("LEFT")
    h:SetScript("OnClick", function(self)
        ModTodoDB.prioFold = ModTodoDB.prioFold or {}
        ModTodoDB.prioFold[self.group.key] = not self.group.folded
        Layout()
    end)
    h:SetScript("OnEnter", function(self)
        GameTooltip:SetOwner(self, "ANCHOR_TOP"); GameTooltip:SetText(self.group.tip, 1, 1, 1, 1, true); GameTooltip:Show()
    end)
    h:SetScript("OnLeave", function() GameTooltip:Hide() end)
    headings[i] = h
    return h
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
    local ranks = PredictedRanks()
    local groups, tests, groupOf = ns.PrioGroups(list)
    local first, last = {}, {} -- each group's ends in your order: no arrow past them
    for _, a in ipairs(mine) do local g = groupOf[a]; first[g] = first[g] or a; last[g] = a end
    local line, used = 0, 0
    local function Place(f) f:SetPoint("TOPLEFT", 0, -line * ROW); f:Show(); line = line + 1 end
    local function Mod(addon)
        used = used + 1
        local r = Row(used)
        r.addon = addon
        local n = tests[addon] or 0
        local stale = ns.StaleDays and ns.StaleDays(addon)
        local extra = {}
        if n > 0 then extra[#extra + 1] = string.format("%d test%s", n, n == 1 and "" or "s") end
        if stale then extra[#extra + 1] = string.format("waiting %d day%s", stale, stale == 1 and "" or "s") end
        local rank = ranks[addon]
        local far = rank and math.abs(rank - place[addon]) >= FAR
        if far then extra[#extra + 1] = "predicted #" .. rank end
        local m = ns.Predicted(addon)
        local v = { place[addon] .. ".", ns.ModTitle(addon) .. (#extra > 0 and ("  |cff888888(" .. table.concat(extra, ", ") .. ")|r") or ""),
            m and string.format("%.1f", m.score) or "-", m and m.downloads and tostring(m.downloads) or "-", m and m.touched or "-" }
        for k, fs in ipairs(r.cells) do fs:SetText(v[k]) end
        r.tip = far and string.format("You placed this %d places from its prediction (#%d). Your order teaches the predictions.",
            math.abs(rank - place[addon]), rank) or nil
        r.urgent:SetText(p.urgent == addon and "|cffff5555Urgent|r" or "Urgent")
        local g = groupOf[addon]
        if r.up.SetEnabled then r.up:SetEnabled(first[g] ~= addon); r.down:SetEnabled(last[g] ~= addon) end
        Place(r)
    end
    for i, g in ipairs(groups) do
        local h = Heading(i)
        h.group = g
        h.sign:SetTexture(g.folded and "Interface\\Buttons\\UI-PlusButton-Up" or "Interface\\Buttons\\UI-MinusButton-Up")
        h.label:SetText(string.format("%s  |cff888888%d mod%s, %d test%s|r", g.title, #g.mods, #g.mods == 1 and "" or "s", g.tests, g.tests == 1 and "" or "s")
            .. (g.folded and p.urgent and groupOf[p.urgent] == g.key and ("  |cffff5555Urgent: " .. ns.ModTitle(p.urgent) .. "|r") or ""))
        Place(h)
        if not g.folded then for _, a in ipairs(g.mods) do Mod(a) end end
    end
    for i = used + 1, #rows do rows[i]:Hide() end
    for i = #groups + 1, #headings do headings[i]:Hide() end
    win.empty:SetShown(#list == 0)
    win.apply:SetShown(not SameOrder(list, mine))
    win.content:SetHeight(math.max(1, line) * ROW)
    win:SetHeight(TOP + math.min(SHOWN, math.max(1, line)) * ROW + 44)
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
    win.scroll = CreateFrame("ScrollFrame", "ModTodoPriorityScroll", win, "UIPanelScrollFrameTemplate")
    win.scroll:SetPoint("TOPLEFT", PAD, -TOP); win.scroll:SetPoint("BOTTOMRIGHT", -PAD - 24, 44)
    win.content = CreateFrame("Frame", nil, win.scroll); win.content:SetSize(W - 2 * PAD - 24, ROW)
    win.scroll:SetScrollChild(win.content)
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
    win.scroll:SetVerticalScroll(0)
    win:Show()
    ns.Log("basic", "mod priorities (" .. (trigger or "manual") .. ")")
end

ns.On("PLAYER_REGEN_DISABLED", function() if win then win:Hide() end end) -- asked again tomorrow, or /mtd priority

ns.commands.priority = { help = "order your mods for the next rollout", fn = function() ns.ShowPriority("manual") end }

-- for the tests
function ns.PrioViewKey() return view.key .. " " .. (view.desc and "desc" or "asc") end
function ns.PrioHeads() return win and win.heads end
function ns.PrioHeadings() return headings end
function ns.PrioRows() return rows end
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
