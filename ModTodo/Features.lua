-- Your public mods' features and where each stands, at every character login (once things settle, at a
-- quiet moment) and with /mtd features. Features tab: oldest status first, not released in red, Beta in
-- yellow, released in green and hidden unless "Show released". Totals tab: counts per mod and overall.
-- The list comes from tools/features.js, through Tasks.lua.
local _, ns = ...

local W, H, ROW, PAD, TOP = 760, 460, 18, 12, 84
local BG = { dev = { 1, 0.74, 0.74 }, beta = { 1, 0.95, 0.66 }, released = { 0.72, 0.93, 0.72 } }
local LABEL = { dev = "Not released", beta = "Beta", released = "Released" }
local LIST_COLS = { { "Mod", 200 }, { "Feature", 330 }, { "Status", 90 }, { "Since", 80 } }
local TOTAL_COLS = { { "Mod", 230 }, { "Features", 70 }, { "Not released", 90 }, { "Beta", 60 }, { "Released", 70 }, { "Last change", 160 } }
local win
local tab, showReleased = "list", false

function ns.Features() return (ModTodoTasks and ModTodoTasks.features) or {} end
function ns.FeaturesShown() return win ~= nil and win:IsShown() end
local function Day(t) return (t and t > 0) and date("%Y-%m-%d", t) or "-" end

-- The list's rows: oldest status first; released ones only when asked.
function ns.FeatureRows(withReleased)
    local out = {}
    for _, f in ipairs(ns.Features()) do
        if withReleased or f.status ~= "released" then out[#out + 1] = f end
    end
    table.sort(out, function(a, b)
        if (a.at or 0) ~= (b.at or 0) then return (a.at or 0) < (b.at or 0) end
        return (a.mod or "") < (b.mod or "")
    end)
    return out
end

-- Per mod: counts and its last status change (least recent first). Overall: the sums, and the oldest,
-- median and newest of the mods' last changes.
function ns.FeatureTotals()
    local by, mods = {}, {}
    local all = { mod = "Total", total = 0, dev = 0, beta = 0, released = 0 }
    for _, f in ipairs(ns.Features()) do
        local m = by[f.addon]
        if not m then
            m = { addon = f.addon, mod = f.mod or f.addon, total = 0, dev = 0, beta = 0, released = 0, last = 0 }
            by[f.addon] = m; mods[#mods + 1] = m
        end
        m.total, all.total = m.total + 1, all.total + 1
        if m[f.status] then m[f.status], all[f.status] = m[f.status] + 1, all[f.status] + 1 end
        if (f.at or 0) > m.last then m.last = f.at end
    end
    table.sort(mods, function(a, b) if a.last ~= b.last then return a.last < b.last end return a.mod < b.mod end)
    local n = #mods
    if n > 0 then
        local mid = math.floor((n + 1) / 2)
        all.oldest, all.newest = mods[1].last, mods[n].last
        all.median = n % 2 == 1 and mods[mid].last or math.floor((mods[mid].last + mods[mid + 1].last) / 2)
    end
    return mods, all
end

-- ---- window ----
local function Cells(parent, cols, y, font)
    local cells, x = {}, 6
    for i, c in ipairs(cols) do
        local fs = parent:CreateFontString(nil, "OVERLAY", font or "GameFontHighlightSmall")
        fs:SetPoint("TOPLEFT", x, y); fs:SetWidth(c[2] - 8); fs:SetJustifyH("LEFT"); fs:SetWordWrap(false)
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
    r.bg = r:CreateTexture(nil, "BACKGROUND"); r.bg:SetAllPoints()
    r.cells = Cells(r, view.cols, -3)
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
        paint(r, item)
        r:Show()
    end
    for i = #list + 1, #view.rows do view.rows[i]:Hide() end
    view.content:SetHeight(math.max(1, #list) * ROW)
end

local Layout
local function View(name, cols)
    local v = { rows = {}, cols = cols }
    v.header = CreateFrame("Frame", nil, win); v.header:SetSize(W - 2 * PAD, ROW); v.header:SetPoint("TOPLEFT", PAD, -TOP + ROW + 2)
    for i, fs in ipairs(Cells(v.header, cols, -3, "GameFontNormalSmall")) do fs:SetText(cols[i][1]) end
    v.scroll = CreateFrame("ScrollFrame", name, win, "UIPanelScrollFrameTemplate")
    v.scroll:SetPoint("TOPLEFT", PAD, -TOP); v.scroll:SetPoint("BOTTOMRIGHT", -PAD - 24, 40)
    v.content = CreateFrame("Frame", nil, v.scroll); v.content:SetSize(W - 2 * PAD - 30, ROW)
    v.scroll:SetScrollChild(v.content)
    return v
end

local function Show(v, on) v.header:SetShown(on); v.scroll:SetShown(on) end

Layout = function()
    local isList = tab == "list"
    Show(win.list, isList); Show(win.totals, not isList)
    win.released:SetShown(isList)
    win.tabList:SetText(isList and "|cffffffffFeatures|r" or "Features")
    win.tabTotals:SetText(isList and "Totals" or "|cffffffffTotals|r")
    if isList then
        local list = ns.FeatureRows(showReleased)
        Fill(win.list, list, function(r, f)
            local c = BG[f.status] or BG.dev
            r.bg:SetColorTexture(c[1], c[2], c[3], 0.9)
            local v = { f.mod or f.addon, f.name, LABEL[f.status] or f.status, Day(f.at) }
            for i, fs in ipairs(r.cells) do fs:SetText(v[i]); fs:SetTextColor(0.1, 0.1, 0.1) end
            r.tip = (f.name or "") .. " (" .. (f.ver or "?") .. ")\n" .. (f.text or "")
        end)
        win.empty:SetShown(#list == 0)
        win.empty:SetText(#ns.Features() == 0 and "No features yet: run tools/features.js." or "Everything is released.")
    else
        local mods, all = ns.FeatureTotals()
        local list = {}
        for _, m in ipairs(mods) do list[#list + 1] = m end
        list[#list + 1] = all
        Fill(win.totals, list, function(r, m)
            local last = m.last and Day(m.last) or string.format("newest %s, median %s, oldest %s", Day(m.newest), Day(m.median), Day(m.oldest))
            local v = { m.mod, m.total, m.dev, m.beta, m.released, last }
            r.bg:SetColorTexture(1, 1, 1, m == all and 0.12 or 0.04)
            for i, fs in ipairs(r.cells) do fs:SetText(tostring(v[i])); fs:SetTextColor(1, 1, 1) end
            r.tip = m == all and "Last change: the newest, median and oldest of the mods' last status changes." or nil
        end)
        win.empty:SetShown(#mods == 0)
    end
end

local function TabButton(text, x, which)
    local b = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    b:SetSize(90, 22); b:SetPoint("TOPLEFT", x, -34); b:SetText(text)
    b:SetScript("OnClick", function() tab = which; Layout() end)
    return b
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
    local title = win:CreateFontString(nil, "OVERLAY", "GameFontNormal")
    title:SetPoint("TOPLEFT", PAD, -12)
    title:SetText("Your mods' features: what's not released yet")
    local close = CreateFrame("Button", nil, win, "UIPanelCloseButton")
    close:SetPoint("TOPRIGHT", 2, 2)
    win.tabList = TabButton("Features", PAD, "list")
    win.tabTotals = TabButton("Totals", PAD + 94, "totals")
    local cb = CreateFrame("CheckButton", nil, win, "UICheckButtonTemplate")
    cb:SetSize(22, 22); cb:SetPoint("TOPRIGHT", -150, -34)
    if cb.Text then cb.Text:SetText("") end
    local cbText = cb:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    cbText:SetPoint("LEFT", cb, "RIGHT", 2, 0); cbText:SetText("Show released")
    cb:SetScript("OnClick", function(self) showReleased = self:GetChecked() and true or false; Layout() end)
    win.released = cb
    win.list = View("ModTodoFeaturesList", LIST_COLS)
    win.totals = View("ModTodoFeaturesTotals", TOTAL_COLS)
    win.empty = win:CreateFontString(nil, "OVERLAY", "GameFontDisable")
    win.empty:SetPoint("TOPLEFT", PAD + 6, -TOP - 6)
    local hint = win:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    hint:SetPoint("BOTTOMLEFT", PAD, 16)
    hint:SetText("Oldest status first. Hover a row for the whole changelog line. /mtd features opens this.")
    local done = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    done:SetSize(80, 22); done:SetPoint("BOTTOMRIGHT", -PAD, 10); done:SetText("Done")
    done:SetScript("OnClick", function() win:Hide() end)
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

ns.commands.features = { args = "[totals]", help = "your public mods' features and their release status", fn = function(rest)
    ns.ShowFeatures("manual", rest == "totals" and "totals" or "list")
end }
