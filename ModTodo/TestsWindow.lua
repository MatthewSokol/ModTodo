-- The Testing tab of the Priorities window (/mtd tasks), your open tests: P, Mod, Test, Tier, Fit, Queued, Offered. Sorting works like
-- the Features tab (Features.lua): a column click makes it the primary sort, earlier clicks break ties, a
-- second click reverses it; kept in ModTodoDB.sorts.tests, and Default order goes back to level, then fit.
-- Click a row to get that test's popup now, even out of order. Popups still come level first, then fit:
-- this window's sort only changes what you see here.
local _, ns = ...

local W, H, ROW, PAD, TOP = ns.WIN_W, ns.WIN_H, 22, 12, 68
local COLS = { { "P", 34, "level" }, { "Mod", 138, "mod" }, { "Test", 260, "name" }, { "Tier", 96, "tier" },
    { "Fit", 118, "fit" }, { "Queued", 80, "added" }, { "Offered", 74, "shown" } } -- together at most W - 60
local TIER = { bug = { 0, "Bug re-test" }, beta = { 1, "Blocks Beta" }, release = { 2, "Blocks release" } }
local UP, DOWN = " |TInterface\\ChatFrame\\UI-ChatIcon-ScrollUp-Up:14|t", " |TInterface\\ChatFrame\\UI-ChatIcon-ScrollDown-Up:14|t"
local win, Layout
local demo -- made-up rows while the demo tour shows this window

-- One row per test. fit sorts best first: tests that fit now (by how well), then ones waiting for a
-- need, then old ones kept quiet while their mod has something better to do (Priority.lua), then snoozed or wrong scenario, then answered or waiting for a check (shown only when asked).
function ns.TestRows(showAll)
    local ctx = ns.Snapshot("list")
    local rank = {}
    for _, c in ipairs(ns.Candidates(ctx)) do rank[c.task] = c.rank end
    local out, quiet, listed = {}, ns.QuietCheck(), ns.InList("testing")
    for _, task in ipairs(ns.Tasks()) do
        local offer, why = ns.Offerable(task, ctx)
        local fits, _, need = ns.Fits(task, ctx)
        local fit, label
        if offer and quiet(task) then fit, label = 15000, "|cff888888later|r"
        elseif offer and rank[task] then fit, label = -rank[task], "|cff55ff55fits now|r"
        elseif offer then fit, label = 10000, "needs " .. tostring(need)
        elseif why == "snoozed" or why == "wrong scenario here" then fit, label = 20000, why
        else fit, label = 30000, tostring(why) end
        if (showAll or fit < 20000) and (listed(task.addon or "?") or ns.Blocking(task)) then
            local tier = TIER[ns.Blocking(task) or ""] or { 3, "Backlog" }
            out[#out + 1] = { task = task, level = ns.Level(task, "task"), mod = ns.ModTitle(task.addon or "?"),
                name = ns.TaskText(task) or "", tier = tier[1], tierText = tier[2], fit = fit, fitText = label,
                added = task.added or 0, shown = ns.State(task).shown or 0 }
        end
    end
    return ns.SortRows(out, ns.SortKeys("tests"), nil, "row")
end

local function Headers()
    local s = ns.SortKeys("tests")[1]
    for i, b in ipairs(win.heads) do
        local c = COLS[i]
        b.label:SetText(c[1] .. (c[3] == s[1] and (ns.SortUp(s[1], s[2]) and UP or DOWN) or ""))
    end
    win.default:SetShown(not ns.SortIsDefault("tests"))
end

local function Row(i)
    local r = win.rows[i]
    if r then return r end
    r = CreateFrame("Button", nil, win.content)
    r:SetSize(W - 2 * PAD - 30, ROW); r:SetPoint("TOPLEFT", 0, -(i - 1) * ROW)
    r.bg = r:CreateTexture(nil, "BACKGROUND"); r.bg:SetAllPoints()
    r:SetHighlightTexture("Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD")
    r.cells = {}
    local x = 6
    for k, c in ipairs(COLS) do
        local fs = r:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
        fs:SetPoint("LEFT", x, 0); fs:SetWidth(c[2] - 10); fs:SetJustifyH("LEFT"); fs:SetWordWrap(false)
        r.cells[k], x = fs, x + c[2]
    end
    r:SetScript("OnClick", function(self)
        if demo then ns.Print("DEMO: this would offer that test.") return end
        local ok, why = ns.OfferTask(self.row.task)
        if not ok then ns.Print("not now: " .. tostring(why)) end
    end)
    r:SetScript("OnEnter", function(self)
        GameTooltip:SetOwner(self, "ANCHOR_CURSOR")
        GameTooltip:SetText(self.row.name, 1, 1, 1, 1, true)
        GameTooltip:AddLine(self.row.task.id .. ". Click to get its popup now.", 0.7, 0.7, 0.7, true)
        GameTooltip:Show()
    end)
    r:SetScript("OnLeave", function() GameTooltip:Hide() end)
    win.rows[i] = r
    return r
end

Layout = function()
    Headers()
    local list = demo or ns.TestRows(ModTodoDB.testsShowAll)
    for i, row in ipairs(list) do
        local r = Row(i)
        r.row = row
        r.bg:SetColorTexture(1, 1, 1, i % 2 == 0 and 0.06 or 0.02)
        local v = { ns.LevelText(row.level), row.mod, row.name, row.tierText, row.fitText,
            row.added > 0 and date("%Y-%m-%d", row.added) or "-", tostring(row.shown) }
        for k, fs in ipairs(r.cells) do fs:SetText(v[k]) end
        r:Show()
    end
    for i = #list + 1, #win.rows do win.rows[i]:Hide() end
    win.content:SetHeight(math.max(1, #list) * ROW)
    win.empty:SetShown(#list == 0)
    win.demoMark:SetShown(demo ~= nil and not ns.demoShots)
end

local function Build()
    win = CreateFrame("Frame", "ModTodoTests", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
    win:SetSize(W, H); win:SetPoint("CENTER", 0, 60); win:SetFrameStrata("DIALOG"); win:SetClampedToScreen(true)
    win:SetMovable(true); win:EnableMouse(true); win:RegisterForDrag("LeftButton")
    win:SetScript("OnDragStart", win.StartMoving); win:SetScript("OnDragStop", win.StopMovingOrSizing)
    win:SetBackdrop({ bgFile = "Interface\\Buttons\\WHITE8x8", edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border",
        edgeSize = 14, insets = { left = 4, right = 4, top = 4, bottom = 4 } })
    win:SetBackdropColor(0.05, 0.06, 0.08, 0.96); win:SetBackdropBorderColor(0.55, 0.6, 0.7, 1)
    tinsert(UISpecialFrames, "ModTodoTests")
    ns.TitleWithLogo(win, "Testing", PAD, -8)
    win.demoMark = win:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
    win.demoMark:SetPoint("TOP", 0, -10); win.demoMark:SetText("|cffff5555DEMO|r")
    local close = CreateFrame("Button", nil, win, "UIPanelCloseButton"); close:SetPoint("TOPRIGHT", 2, 2)
    -- on/off: also list answered, snoozed and waiting tests
    local cb = CreateFrame("CheckButton", nil, win, "UICheckButtonTemplate")
    cb:SetSize(22, 22); cb:SetPoint("TOPRIGHT", -200, -8)
    if cb.Text then cb.Text:SetText("") end
    local cbText = cb:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    cbText:SetPoint("LEFT", cb, "RIGHT", 2, 0); cbText:SetText("Show answered and snoozed")
    cb:SetScript("OnClick", function(self) ModTodoDB.testsShowAll = self:GetChecked() and true or nil; Layout() end)
    win.showAll = cb
    win.heads = {}
    local header = CreateFrame("Frame", nil, win); header:SetSize(W - 2 * PAD, ROW); header:SetPoint("TOPLEFT", PAD, -TOP + ROW + 2)
    local x = 0
    for i, c in ipairs(COLS) do
        local b = CreateFrame("Button", nil, header)
        b:SetSize(c[2] - 2, ROW); b:SetPoint("LEFT", x, 0)
        b:SetHighlightTexture("Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD")
        b.label = b:CreateFontString(nil, "OVERLAY", "GameFontNormal")
        b.label:SetPoint("LEFT", 6, 0); b.label:SetWidth(c[2] - 10); b.label:SetJustifyH("LEFT"); b.label:SetWordWrap(false)
        b:SetScript("OnClick", function() ns.ClickSort("tests", c[3]); Layout() end)
        b:SetScript("OnEnter", function(self)
            GameTooltip:SetOwner(self, "ANCHOR_TOP")
            GameTooltip:SetText("Sort by " .. c[1] .. "; click again to reverse. The order you had before breaks ties.", 1, 1, 1, 1, true)
            GameTooltip:Show()
        end)
        b:SetScript("OnLeave", function() GameTooltip:Hide() end)
        win.heads[i], x = b, x + c[2]
    end
    win.scroll = CreateFrame("ScrollFrame", "ModTodoTestsScroll", win, "UIPanelScrollFrameTemplate")
    win.scroll:SetPoint("TOPLEFT", PAD, -TOP); win.scroll:SetPoint("BOTTOMRIGHT", -PAD - 24, 40)
    win.content = CreateFrame("Frame", nil, win.scroll); win.content:SetSize(W - 2 * PAD - 30, ROW)
    win.scroll:SetScrollChild(win.content)
    win.rows = {}
    win.empty = win:CreateFontString(nil, "OVERLAY", "GameFontDisable")
    win.empty:SetPoint("TOPLEFT", PAD + 6, -TOP - 6); win.empty:SetText("No open tests. Tasks.lua is read at login and /reload.")
    local hint = win:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    hint:SetPoint("BOTTOMLEFT", PAD, 16)
    hint:SetText("Click a test to get it now. Later: kept quiet until its mod has shipped.")
    local done = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    done:SetSize(80, 22); done:SetPoint("BOTTOMRIGHT", -PAD, 10); done:SetText("Done")
    done:SetScript("OnClick", function() win:Hide() end)
    win.default = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    win.default:SetSize(110, 22); win.default:SetPoint("RIGHT", done, "LEFT", -6, 0); win.default:SetText("Default order")
    win.default:SetScript("OnClick", function() ns.ResetSort("tests"); Layout() end)
    win.default:SetScript("OnEnter", function(self)
        GameTooltip:SetOwner(self, "ANCHOR_TOP"); GameTooltip:SetText("Back to priority first (P0 at the top), then how well each fits now.", 1, 1, 1, 1, true); GameTooltip:Show()
    end)
    win.default:SetScript("OnLeave", function() GameTooltip:Hide() end)
    win:SetScript("OnHide", function() demo = nil end)
    ns.AddTabs(win, function() return "tests" end)
end

-- demo: made-up rows to show instead of your tests (the window marks itself DEMO and offers nothing)
function ns.ShowTests(rows)
    if not win then Build() end
    demo = rows
    win.showAll:SetChecked(ModTodoDB.testsShowAll and true or false)
    Layout()
    win:Show()
end
function ns.TestsShown() return win ~= nil and win:IsShown() end
function ns.TestsColumns() return COLS end
function ns.TestsWindow() return win end -- for the tests

ns.On("PLAYER_REGEN_DISABLED", function() if win and win:IsShown() then win:Hide() end end) -- never in combat
ns.commands.tasks = { help = "your open tests in a sortable window; click one to get it now", fn = function() ns.ShowTests() end }
