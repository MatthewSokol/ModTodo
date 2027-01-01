-- Your public mods' features and where each stands, at every character login (once things settle, at a
-- quiet moment) and with /mtd features. Three of the Priorities window's tabs (along the bottom edge; the
-- other two are Priority.lua and TestsWindow.lua):
--   Features: in development (open feature/ PRs) in blue, not released in red, alpha in orange, Beta in
--     yellow, released in green and hidden unless "Show released". Oldest status first.
--   Backlog: each mod's BACKLOG.md items not done yet, by level, then the mods you haven't touched longest.
--   Totals: counts per mod and stage, and overall.
-- Each row has a soft tint and a bar of its colour. Click a column header to sort by it, again to reverse.
-- The lists come from tools/features.js, through Tasks.lua.
local _, ns = ...

local W, H, ROW, PAD, TOP = ns.WIN_W, ns.WIN_H, 22, 12, 68
local BG = { backlog = { 0.72, 0.72, 0.76 }, indev = { 0.55, 0.75, 1 }, dev = { 1, 0.6, 0.6 }, alpha = { 1, 0.75, 0.5 },
    beta = { 1, 0.9, 0.5 }, released = { 0.6, 0.9, 0.6 } }
local LABEL = { backlog = "Backlog", indev = "In development", dev = "Not released", alpha = "Alpha", beta = "Beta", released = "Released" }
-- { header, width, sort key }. Click a header to sort by it; click it again to reverse.
local LIST_COLS = { { "P", 40, "level" }, { "Mod", 180, "mod" }, { "Feature", 378, "name" }, { "Status", 110, "status" }, { "Since", 90, "at" } }
local BACKLOG_COLS = { { "P", 40, "level" }, { "Mod", 180, "mod" }, { "Item", 328, "name" }, { "List", 76, "ver" }, { "Waiting", 84, "at" }, { "Mod quiet", 90, "idle" } }
local TOTAL_COLS = { { "Mod", 160, "mod" }, { "Backlog", 62, "backlog" }, { "In dev", 56, "indev" }, { "Not released", 84, "dev" },
    { "Alpha", 50, "alpha" }, { "Beta", 48, "beta" }, { "Released", 70, "released" }, { "Features", 64, "total" }, { "Last change", 100, "last" } }
local STAGES = { "backlog", "indev", "dev", "alpha", "beta", "released" }
local STATUS_RANK = { backlog = 0, indev = 1, dev = 2, alpha = 3, beta = 4, released = 5 } -- how far along it is
local TABS = { { "priority", "Priorities" }, { "tests", "Testing" }, { "backlog", "Backlog" }, { "list", "Features" }, { "totals", "Totals" } }
local TITLES = { list = "Features: what's waiting", backlog = "Backlog", totals = "Totals" }
local win
local tab, showReleased = "list", false
-- Sorting works the way most sites do: click a column to sort by it, and the order you had before breaks
-- its ties (the column clicked last wins, the earlier ones follow in the order they were clicked); click
-- it again to reverse. A column's first click: P0 first, A to Z, newest first for dates, highest first
-- for counts. The arrow: up is P0 first, A to Z, newest first, lowest first. Each tab's sort is kept in
-- ModTodoDB.sorts; Default goes back to priority, then oldest (Totals: least recent change first).
-- The tests window (TestsWindow.lua) shares all of this: its default is level, then fit.
local DATE_KEYS = { at = true, last = true, added = true }
local COUNT_KEYS = { backlog = true, indev = true, dev = true, alpha = true, beta = true, released = true, total = true, shown = true, idle = true }
local DEFAULT_SORT = { list = { { "level", false } }, backlog = { { "level", false }, { "idle", true } }, totals = { { "last", false } },
    tests = { { "level", false }, { "fit", false } } }
local MAX_KEYS = 4
local function FirstDesc(k) return (DATE_KEYS[k] or COUNT_KEYS[k]) and true or false end
local function Up(k, desc) if DATE_KEYS[k] then return desc end return not desc end
local function SortKeys(which)
    local saved = ModTodoDB and ModTodoDB.sorts and ModTodoDB.sorts[which]
    if type(saved) == "table" and saved[1] then return saved end
    local out = {}
    for i, k in ipairs(DEFAULT_SORT[which]) do out[i] = { k[1], k[2] } end
    return out
end
local function IsDefault(which) return not (ModTodoDB and ModTodoDB.sorts and ModTodoDB.sorts[which]) end
local function ClickSort(which, key)
    local keys = SortKeys(which)
    if keys[1][1] == key then keys[1][2] = not keys[1][2]
    else
        for i = #keys, 1, -1 do if keys[i][1] == key then table.remove(keys, i) end end
        table.insert(keys, 1, { key, FirstDesc(key) })
        while #keys > MAX_KEYS do table.remove(keys) end
    end
    ModTodoDB.sorts = ModTodoDB.sorts or {}
    ModTodoDB.sorts[which] = keys
end
ns.SortKeys, ns.ClickSort, ns.SortIsDefault, ns.SortUp = SortKeys, ClickSort, IsDefault, Up
function ns.ResetSort(which) if ModTodoDB.sorts then ModTodoDB.sorts[which] = nil end end

-- Sort rows by one field (key, desc) or several ({ { key, desc }, ... }, the first wins); ties go by date
-- (oldest first), then mod, then name.
function ns.SortRows(list, key, desc, kind)
    local keys = type(key) == "table" and key or { { key or "level", desc and true or false } }
    local function val(x, k)
        local v = x[k]
        if k == "level" then if kind == "row" then return x.level end return kind and ns.Level(x, kind) or 3 end
        if k == "status" then return STATUS_RANK[v] or 0 end
        if type(v) == "string" then return v:lower() end
        return v or 0
    end
    table.sort(list, function(a, b)
        for _, s in ipairs(keys) do
            local va, vb = val(a, s[1]), val(b, s[1])
            if va ~= vb then if s[2] then return va > vb end return va < vb end
        end
        for _, k in ipairs({ "at", "last", "mod", "name" }) do
            local ta, tb = val(a, k), val(b, k)
            if ta ~= tb then return ta < tb end
        end
        return false
    end)
    return list
end

function ns.Features() return (ModTodoTasks and ModTodoTasks.features) or {} end
function ns.Backlog() return (ModTodoTasks and ModTodoTasks.backlog) or {} end
function ns.FeaturesShown() return win ~= nil and win:IsShown() end
function ns.FeaturesFrame() return win end
local function Day(t) return (t and t > 0) and date("%Y-%m-%d", t) or "-" end
local function Waited(t)
    if not t or t <= 0 then return "-" end
    local d = math.max(0, math.floor((time() - t) / 86400))
    return d .. (d == 1 and " day" or " days")
end

-- The list's rows, oldest status first unless another column is asked; released ones only when asked.
function ns.FeatureRows(withReleased, key, desc)
    local out = {}
    for _, f in ipairs(ns.Features()) do
        if withReleased or f.status ~= "released" then out[#out + 1] = f end
    end
    return ns.SortRows(out, key or "level", desc, "feature")
end

function ns.BacklogRows(key, desc)
    local out, info, shown = {}, ns.ModInfo(), ns.InList("backlog")
    for _, b in ipairs(ns.Backlog()) do
        if shown(b.addon) then b.idle = info[b.addon] and info[b.addon].idle or nil; out[#out + 1] = b end
    end
    return ns.SortRows(out, key or "level", desc, "backlog")
end

-- Per mod: counts per stage, its features (in development onward), and its last status change (least
-- recent first; backlog items aren't status changes). Overall: the sums, and the oldest, median and newest
-- of the mods' last changes.
function ns.FeatureTotals()
    local by, mods = {}, {}
    local all = { mod = "Total", total = 0 }
    for _, s in ipairs(STAGES) do all[s] = 0 end
    local function Mod(f)
        local m = by[f.addon]
        if not m then
            m = { addon = f.addon, mod = f.mod or f.addon, total = 0, last = 0 }
            for _, s in ipairs(STAGES) do m[s] = 0 end
            by[f.addon] = m; mods[#mods + 1] = m
        end
        return m
    end
    for _, f in ipairs(ns.Features()) do
        local m = Mod(f)
        m.total, all.total = m.total + 1, all.total + 1
        if m[f.status] then m[f.status], all[f.status] = m[f.status] + 1, all[f.status] + 1 end
        if (f.at or 0) > m.last then m.last = f.at end
    end
    for _, b in ipairs(ns.Backlog()) do
        local m = Mod(b)
        m.backlog, all.backlog = m.backlog + 1, all.backlog + 1
    end
    table.sort(mods, function(a, b) if a.last ~= b.last then return a.last < b.last end return a.mod < b.mod end)
    local lasts = {}
    for _, m in ipairs(mods) do if m.last > 0 then lasts[#lasts + 1] = m.last end end
    local n = #lasts
    if n > 0 then
        local mid = math.floor((n + 1) / 2)
        all.oldest, all.newest = lasts[1], lasts[n]
        all.median = n % 2 == 1 and lasts[mid] or math.floor((lasts[mid] + lasts[mid + 1]) / 2)
    end
    return mods, all
end

-- ---- window ----
local function Cells(parent, cols, y, font)
    local cells, x = {}, 12
    for i, c in ipairs(cols) do
        local fs = parent:CreateFontString(nil, "OVERLAY", font or "GameFontHighlight")
        fs:SetPoint("LEFT", x, y); fs:SetWidth(c[2] - 10); fs:SetJustifyH("LEFT"); fs:SetWordWrap(false)
        cells[i], x = fs, x + c[2]
    end
    return cells
end

local function Row(view, i)
    local r = view.rows[i]
    if r then return r end
    r = CreateFrame("Frame", nil, view.content)
    r:SetSize(W - 2 * PAD - 30, ROW)
    r:SetPoint("TOPLEFT", 0, -(i - 1) * ROW)
    r.bg = r:CreateTexture(nil, "BACKGROUND"); r.bg:SetPoint("TOPLEFT", 0, -1); r.bg:SetPoint("BOTTOMRIGHT", 0, 1)
    r.bar = r:CreateTexture(nil, "BORDER"); r.bar:SetPoint("TOPLEFT", 0, -1); r.bar:SetPoint("BOTTOMLEFT", 0, 1); r.bar:SetWidth(4)
    r.cells = Cells(r, view.cols, 0)
    r:EnableMouse(true)
    r:SetScript("OnEnter", function(self)
        if not self.tip then return end
        GameTooltip:SetOwner(self, "ANCHOR_CURSOR"); GameTooltip:SetText(self.tip, 1, 1, 1, 1, true); GameTooltip:Show()
    end)
    r:SetScript("OnLeave", function() GameTooltip:Hide() end)
    view.rows[i] = r
    return r
end

local function Fill(view, list, paint)
    for i, item in ipairs(list) do
        local r = Row(view, i)
        paint(r, item, i)
        r:Show()
    end
    for i = #list + 1, #view.rows do view.rows[i]:Hide() end
    view.content:SetHeight(math.max(1, #list) * ROW)
end

-- A coloured row: soft tint (a little stronger every other row), a bar, and the stage's colour on one cell.
local GREY, WHITE = { 0.72, 0.74, 0.78 }, { 0.95, 0.95, 0.95 }
local function Paint(r, i, stage, values, colored)
    local c = BG[stage] or BG.dev
    r.bg:SetColorTexture(c[1], c[2], c[3], i % 2 == 0 and 0.13 or 0.09)
    r.bar:SetColorTexture(c[1], c[2], c[3], 1); r.bar:Show()
    for k, fs in ipairs(r.cells) do
        local col = k == colored and c or (k == 3 and WHITE or GREY)
        fs:SetText(values[k]); fs:SetTextColor(col[1], col[2], col[3])
    end
end
-- The level cell is a button: click it for a dropdown to change the item's level.
local function LevelCell(r, item, kind)
    if not rawget(r, "levelBtn") then -- (rawget: the tests' stand-in frames answer any field)
        r.levelBtn = CreateFrame("Button", nil, r)
        r.levelBtn:SetSize(36, ROW); r.levelBtn:SetPoint("LEFT", 6, 0)
        r.levelBtn:SetScript("OnClick", function(self) ns.LevelMenu(self, self.item, self.kind, function() Layout() end) end)
        r.levelBtn:SetScript("OnEnter", function(self)
            GameTooltip:SetOwner(self, "ANCHOR_TOP")
            GameTooltip:SetText("Priority level: click to change it. The mod's session writes it into its checklist or backlog.", 1, 1, 1, 1, true)
            GameTooltip:Show()
        end)
        r.levelBtn:SetScript("OnLeave", function() GameTooltip:Hide() end)
    end
    r.levelBtn.item, r.levelBtn.kind = item, kind
    r.levelBtn:Show()
    r.cells[1]:SetText(ns.LevelText(ns.Level(item, kind)) .. " v")
end

local Layout
local UP, DOWN = " |TInterface\\ChatFrame\\UI-ChatIcon-ScrollUp-Up:14|t", " |TInterface\\ChatFrame\\UI-ChatIcon-ScrollDown-Up:14|t"
local function Headers(v, which)
    local s = SortKeys(which)[1]
    for i, b in ipairs(v.heads) do
        local c = v.cols[i]
        b.label:SetText(c[1] .. (c[3] == s[1] and (Up(s[1], s[2]) and UP or DOWN) or ""))
    end
    win.default:SetShown(not IsDefault(which))
end

local function View(name, cols, which)
    local v = { rows = {}, cols = cols, heads = {} }
    v.header = CreateFrame("Frame", nil, win); v.header:SetSize(W - 2 * PAD, ROW); v.header:SetPoint("TOPLEFT", PAD, -TOP + ROW + 2)
    local x = 6
    for i, c in ipairs(cols) do
        local b = CreateFrame("Button", nil, v.header)
        b:SetSize(c[2] - 2, ROW); b:SetPoint("LEFT", x, 0)
        b:SetHighlightTexture("Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD")
        b.label = b:CreateFontString(nil, "OVERLAY", "GameFontNormal")
        b.label:SetPoint("LEFT", 6, 0); b.label:SetWidth(c[2] - 10); b.label:SetJustifyH("LEFT"); b.label:SetWordWrap(false)
        b:SetScript("OnClick", function() ClickSort(which, c[3]); Layout() end)
        b:SetScript("OnEnter", function(self)
            GameTooltip:SetOwner(self, "ANCHOR_TOP")
            GameTooltip:SetText("Sort by " .. c[1] .. "; click again to reverse. The order you had before breaks ties.", 1, 1, 1, 1, true)
            GameTooltip:Show()
        end)
        b:SetScript("OnLeave", function() GameTooltip:Hide() end)
        v.heads[i], x = b, x + c[2]
    end
    v.scroll = CreateFrame("ScrollFrame", name, win, "UIPanelScrollFrameTemplate")
    v.scroll:SetPoint("TOPLEFT", PAD, -TOP); v.scroll:SetPoint("BOTTOMRIGHT", -PAD - 24, 40)
    v.content = CreateFrame("Frame", nil, v.scroll); v.content:SetSize(W - 2 * PAD - 30, ROW)
    v.scroll:SetScrollChild(v.content)
    return v
end

local function Show(v, on) v.header:SetShown(on); v.scroll:SetShown(on) end

local HINTS = {
    list = "Click a column to sort by it (the order before breaks ties), again to reverse. Click P to change one.",
    backlog = "Each mod's BACKLOG.md items not done yet. Click a column to sort by it; click P to change one.",
    totals = "Features count in development onward; backlog items are counted apart.",
}

-- ---- the tabs ----
-- One window to you, three frames underneath: a tab of another frame opens it where this one is.
local function Selected(frame)
    for _, t in ipairs(frame.tabs) do
        local selected = t.which == frame.tabNow()
        if t.plain then t:SetEnabled(not selected) else pcall(selected and PanelTemplates_SelectTab or PanelTemplates_DeselectTab, t) end
    end
end
function ns.OpenTab(which, from)
    local x, y = from:GetLeft(), from:GetTop()
    local get = which == "priority" and ns.PriorityFrame or which == "tests" and ns.TestsWindow or ns.FeaturesFrame
    if get() ~= from then from:Hide() end
    if which == "priority" then ns.ShowPriority("tab") elseif which == "tests" then ns.ShowTests() else ns.ShowFeatures("tab", which) end
    local to = get()
    if to ~= from and x and y then to:ClearAllPoints(); to:SetPoint("TOPLEFT", UIParent, "BOTTOMLEFT", x, y) end
    if ns.demo then ns.DemoMark(to) end
end

Layout = function()
    Show(win.list, tab == "list"); Show(win.backlog, tab == "backlog"); Show(win.totals, tab == "totals")
    win.released:SetShown(tab == "list")
    win.hint:SetText(HINTS[tab])
    Selected(win)
    win.title:SetText(TITLES[tab])
    if tab == "list" then
        Headers(win.list, "list")
        local list = ns.FeatureRows(showReleased, SortKeys("list"))
        Fill(win.list, list, function(r, f, i)
            Paint(r, i, f.status, { "", f.mod or f.addon, f.name, LABEL[f.status] or f.status, Day(f.at) }, 4)
            LevelCell(r, f, "feature")
            r.tip = (f.name or "") .. " (" .. (f.ver or "?") .. ")\n" .. (f.text or "")
        end)
        win.empty:SetShown(#list == 0)
        win.empty:SetText(#ns.Features() == 0 and "No features yet: run tools/features.js." or "Everything is released.")
    elseif tab == "backlog" then
        Headers(win.backlog, "backlog")
        local list = ns.BacklogRows(SortKeys("backlog"))
        Fill(win.backlog, list, function(r, b, i)
            Paint(r, i, "backlog", { "", b.mod or b.addon, b.name, b.ver or "", Waited(b.at), b.idle and (b.idle .. (b.idle == 1 and " day" or " days")) or "-" }, 4)
            LevelCell(r, b, "backlog")
            r.tip = (b.name or "") .. " (" .. (b.ver or "backlog") .. ", added " .. Day(b.at) .. ")\n" .. (b.text or "")
        end)
        win.empty:SetShown(#list == 0)
        win.empty:SetText("Nothing waiting in your mods' backlogs.")
    else
        Headers(win.totals, "totals")
        local mods, all = ns.FeatureTotals()
        local list = {}
        for _, m in ipairs(mods) do list[#list + 1] = m end
        ns.SortRows(list, SortKeys("totals")) -- the mods only: the summary rows stay below
        -- the total, then the newest, median and oldest of the mods' last changes, each on its own row
        list[#list + 1] = all
        if all.newest then
            list[#list + 1] = { mod = "Newest last change", last = all.newest, summary = true }
            list[#list + 1] = { mod = "Median last change", last = all.median, summary = true }
            list[#list + 1] = { mod = "Oldest last change", last = all.oldest, summary = true }
        end
        Fill(win.totals, list, function(r, m, i)
            local v
            if m.summary then v = { m.mod, "", "", "", "", "", "", "", Day(m.last) }
            else v = { m.mod, m.backlog, m.indev, m.dev, m.alpha, m.beta, m.released, m.total, m == all and "" or Day(m.last) } end
            local gold = m == all or m.summary
            r.bg:SetColorTexture(1, 1, 1, gold and 0.1 or (i % 2 == 0 and 0.06 or 0.03))
            r.bar:Hide()
            for k, fs in ipairs(r.cells) do
                fs:SetText(tostring(v[k]))
                if gold then fs:SetTextColor(1, 0.82, 0) else fs:SetTextColor(0.92, 0.92, 0.92) end
            end
            r.tip = m.summary and "Across your mods: each mod's last status change, and this one of them." or nil
        end)
        win.empty:SetShown(#mods == 0)
        win.empty:SetText("No features yet: run tools/features.js.")
    end
end

-- Real tabs hanging off the bottom edge, like the character window's; plain buttons if this client lacks
-- the tab template.
-- now(): the tab a frame is showing.
function ns.AddTabs(win, now)
    win.tabs, win.tabNow = {}, now
    local useTabs = PanelTemplates_TabResize and PanelTemplates_SelectTab and PanelTemplates_DeselectTab
    for i, t in ipairs(TABS) do
        local name, b = (win:GetName() or "ModTodo") .. "Tab" .. i, nil
        if useTabs then
            b = CreateFrame("Button", name, win, "PanelTabButtonTemplate")
            if not (b.Text or _G[name .. "Text"]) then useTabs = false; b:Hide(); b = nil end
        end
        if b then
            b:SetText(t[2])
            pcall(PanelTemplates_TabResize, b, 0)
            if i == 1 then b:SetPoint("TOPLEFT", win, "BOTTOMLEFT", 8, 2)
            else b:SetPoint("TOPLEFT", win.tabs[i - 1], "TOPRIGHT", b.LeftActive and 3 or -15, 0) end
        else
            b = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
            b:SetSize(90, 22); b:SetText(t[2]); b.plain = true
            b:SetPoint("TOPLEFT", win, "BOTTOMLEFT", 8 + (i - 1) * 94, -2)
        end
        b.which = t[1]
        b:SetScript("OnClick", function() ns.OpenTab(t[1], win) end)
        win.tabs[i] = b
    end
    Selected(win)
end

local function Build()
    win = CreateFrame("Frame", "ModTodoFeatures", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
    win:SetSize(W, H)
    win:SetPoint("CENTER", UIParent, "CENTER", 0, 60)
    win:SetFrameStrata("DIALOG")
    win:SetClampedToScreen(true)
    win:SetMovable(true); win:EnableMouse(true); win:RegisterForDrag("LeftButton")
    win:SetScript("OnDragStart", win.StartMoving)
    win:SetScript("OnDragStop", win.StopMovingOrSizing)
    win:SetBackdrop({ bgFile = "Interface\\Buttons\\WHITE8x8", edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border",
        edgeSize = 14, insets = { left = 4, right = 4, top = 4, bottom = 4 } })
    win:SetBackdropColor(0.05, 0.06, 0.08, 0.96)
    win:SetBackdropBorderColor(0.55, 0.6, 0.7, 1)
    tinsert(UISpecialFrames, "ModTodoFeatures") -- Esc closes it
    win.title = ns.TitleWithLogo(win, "", PAD, -8)
    local close = CreateFrame("Button", nil, win, "UIPanelCloseButton")
    close:SetPoint("TOPRIGHT", 2, 2)
    local cb = CreateFrame("CheckButton", nil, win, "UICheckButtonTemplate")
    cb:SetSize(22, 22); cb:SetPoint("TOPRIGHT", -150, -8)
    if cb.Text then cb.Text:SetText("") end
    local cbText = cb:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    cbText:SetPoint("LEFT", cb, "RIGHT", 2, 0); cbText:SetText("Show released")
    cb:SetScript("OnClick", function(self) showReleased = self:GetChecked() and true or false; Layout() end)
    win.released = cb
    win.list = View("ModTodoFeaturesList", LIST_COLS, "list")
    win.backlog = View("ModTodoFeaturesBacklog", BACKLOG_COLS, "backlog")
    win.totals = View("ModTodoFeaturesTotals", TOTAL_COLS, "totals")
    win.empty = win:CreateFontString(nil, "OVERLAY", "GameFontDisable")
    win.empty:SetPoint("TOPLEFT", PAD + 6, -TOP - 6)
    win.hint = win:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    win.hint:SetPoint("BOTTOMLEFT", PAD, 16)
    local done = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    done:SetSize(80, 22); done:SetPoint("BOTTOMRIGHT", -PAD, 10); done:SetText("Done")
    done:SetScript("OnClick", function() win:Hide() end)
    -- back to the default order, shown only when the tab is sorted another way
    win.default = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    win.default:SetSize(110, 22); win.default:SetPoint("RIGHT", done, "LEFT", -6, 0); win.default:SetText("Default order")
    win.default:SetScript("OnClick", function() if ModTodoDB.sorts then ModTodoDB.sorts[tab] = nil end; Layout() end)
    win.default:SetScript("OnEnter", function(self)
        GameTooltip:SetOwner(self, "ANCHOR_TOP")
        GameTooltip:SetText(tab == "totals" and "Back to least recent change first." or tab == "backlog" and "Back to priority first (P0 at the top), then the mods you haven't touched longest." or "Back to priority first (P0 at the top), then oldest.", 1, 1, 1, 1, true)
        GameTooltip:Show()
    end)
    win.default:SetScript("OnLeave", function() GameTooltip:Hide() end)
    ns.AddTabs(win, function() return tab end)
    -- the login tests wait while this is open, and still come once it closes
    win:SetScript("OnHide", function() if ns.loginAt then ns.loginAt = math.max(ns.loginAt, GetTime() + 5) end end)
end

function ns.ShowFeatures(trigger, which)
    if not win then Build() end
    if which then tab = which end
    Layout()
    win:Show()
    ns.Log("basic", "feature list (" .. (trigger or "manual") .. ")")
end

-- Every character login (not a /reload): once things settle, at a quiet moment (Scheduler's tick).
ns.On("PLAYER_ENTERING_WORLD", function(_, isInitialLogin)
    if isInitialLogin and ns.Opt("loginFeatures") and #ns.Features() > 0 then ns.featuresAt = GetTime() + 20 end
end)
ns.On("PLAYER_REGEN_DISABLED", function() if win and win:IsShown() then win:Hide() end end) -- never in combat

ns.commands.features = { args = "[backlog||totals]", help = "your public mods' features, backlog and release status", fn = function(rest)
    ns.ShowFeatures("manual", (rest == "totals" or rest == "backlog") and rest or "list")
end }

-- ---- staleness: how long a mod's unreleased features have waited ----
-- Days since the oldest status change among its built features that aren't released (not released, alpha
-- or Beta; work in development and backlog items have nothing to test yet): the longer they wait, the more
-- its tests are lifted, a point a week, at most STALE_MAX. Your order still counts more (top mod 4), and
-- Urgent beats it.
local STALE_MAX, STALE_WEEK = 3, 7 * 86400
local WAITING = { dev = true, alpha = true, beta = true }
function ns.StaleDays(addon)
    local oldest
    for _, f in ipairs(ns.Features()) do
        if f.addon == addon and WAITING[f.status] and f.at and (not oldest or f.at < oldest) then oldest = f.at end
    end
    return oldest and math.max(0, math.floor((time() - oldest) / 86400)) or nil
end
function ns.StaleWeight(addon)
    local d = ns.StaleDays(addon)
    if not d then return 0 end
    return math.min(STALE_MAX, d * 86400 / STALE_WEEK)
end

-- for the tests: the header buttons, the tabs, and the sort of each tab
function ns.FeaturesHeads() return { list = win and win.list.heads, backlog = win and win.backlog.heads, totals = win and win.totals.heads } end
function ns.FeaturesTabs() return win and win.tabs end
function ns.FeaturesSorting(which)
    local function one(w)
        local parts = {}
        for _, s in ipairs(SortKeys(w)) do parts[#parts + 1] = s[1] .. (Up(s[1], s[2]) and " up" or " down") end
        return table.concat(parts, ", ")
    end
    if which then return one(which) end
    return one("list") .. " / " .. one("totals")
end
function ns.FeaturesDefault() return win and win.default end
