-- Demo tour: /mtd demo shows Mod Todo with made-up mods and tests in its real popup and windows, step by
-- step (Back, Next, End tour). While it runs, Mod Todo reads a throwaway copy of its saved data and a
-- made-up task list, so answers, sorting and settings change nothing real; pop-ups of your own tests and
-- [MTD] chat lines pause. Ending it (End tour, /mtd demo off, a /reload or logging out) puts your own
-- data back. Every window says DEMO above it, unless the dev-only screenshot mode hides it.
local _, ns = ...

local DAY = 86400
-- Made-up mods, tests, features and backlog: names no real addon or character uses.
local function DemoData(now)
    local mods = {
        { addon = "SampleBags", title = "Sample Bags", iface = { 16001, 11509 }, score = 72, pending = true, why = "players would notice, in progress", downloads = 140, touched = date("%Y-%m-%d", now - 2 * DAY) },
        { addon = "DemoMailer", title = "Demo Mailer", iface = { 16001, 11509 }, score = 58, pending = true, why = "a lot waiting", downloads = 52, touched = date("%Y-%m-%d", now - 9 * DAY) },
        { addon = "ExampleQuests", title = "Example Quests", iface = { 16001, 11509 }, score = 31, pending = false, why = "forgotten", downloads = 18, touched = date("%Y-%m-%d", now - 30 * DAY) },
        { addon = "PracticeTimers", title = "Practice Timers", iface = { 16001, 11509 }, score = 44, pending = true, why = "quick win", downloads = 75, touched = date("%Y-%m-%d", now - 1 * DAY) },
    }
    local function T(addon, step, text, extra)
        local t = { id = addon .. "/" .. step, addon = addon, step = step, rev = "demo", added = now - 3 * DAY, text = text }
        for k, v in pairs(extra or {}) do t[k] = v end
        return t
    end
    local tasks = {
        T("SampleBags", "1.2.retest", "Open your bags: the junk slot glows grey again after the fix.", { quick = true, mins = 0.5 }),
        T("SampleBags", "2.1", "Sort your bags with the broom button: soul shards stay in the shard bag.", { tier = "beta", mins = 1 }),
        T("DemoMailer", "1.4", "At a mailbox, send one stack to an alt with the Mail button: one letter goes out.", { tier = "release", needs = { frame = "mail" }, mins = 2 }),
        T("DemoMailer", "1.5", "Reload, then open the mailbox: the alt list is still in your order.",
            { check = "After the reload, the alt list keeps your order.", after = "reload", mins = 1 }),
        T("ExampleQuests", "3.2", "Accept any quest: its line in the tracker shows the zone first.", { quick = true, mins = 0.5, prio = 3 }),
        T("ExampleQuests", "3.3", "In a city, open the quest log: the Share all button is greyed outside a group.", { needs = { city = true }, prio = 4 }),
        T("PracticeTimers", "1.3", "Start a two-minute timer, then log out and in: it's still counting.", { prio = 4 }),
        T("BorrowedFrames", "1.1", "Target a friend: the sample fix keeps the portrait on the left.", { quick = true, mins = 0.5, prio = 4 }), -- not in mods: someone else's addon
    }
    local function F(addon, mod, name, ver, status, days, prio)
        return { addon = addon, mod = mod, name = name, text = name, ver = ver, status = status, at = now - days * DAY, prio = prio }
    end
    local features = {
        F("SampleBags", "Sample Bags", "Junk slot glow", "0.3.0", "dev", 4, 1),
        F("SampleBags", "Sample Bags", "Broom button sorts by type", "0.2.0", "beta", 12, 2),
        F("DemoMailer", "Demo Mailer", "One-click stack mail", "1.1.0", "alpha", 6, 1),
        F("DemoMailer", "Demo Mailer", "Alt list in your order", "1.0.0", "released", 40),
        F("ExampleQuests", "Example Quests", "Zone first in the tracker", "open PR", "indev", 2, 3),
        F("ExampleQuests", "Example Quests", "Share all button", "0.4.0", "released", 25),
        F("PracticeTimers", "Practice Timers", "Timers survive a logout", "1.2.0", "released", 21),
    }
    local backlog = {
        F("SampleBags", "Sample Bags", "Bank tab colours", "Next", "backlog", 20, 3),
        F("DemoMailer", "Demo Mailer", "Return-to-sender reminder", "Later", "backlog", 45, 4),
    }
    return { generated = now, scored = "demo", mods = mods, tasks = tasks, features = features, backlog = backlog }
end

-- ---- swapping the data ----
local real -- { tasks = ModTodoTasks, db = ModTodoDB } while the demo runs
local function Swap()
    real = { tasks = ModTodoTasks, db = ModTodoDB, popup = ns.popup }
    local db = ModTodoDB or {}
    local opts = {}
    for k, v in pairs(db.opts or {}) do opts[k] = v end
    ModTodoTasks = DemoData(time())
    ModTodoDB = { opts = opts, state = {}, results = {}, learn = {}, schema = db.schema, sessions = db.sessions,
        logins = db.logins, chatLog = db.chatLog, sorts = {}, levels = {}, prio = { order = { "SampleBags", "DemoMailer", "ExampleQuests", "PracticeTimers" } },
        testsShowAll = false }
    ns.popup = nil
end
local function Unswap()
    if not real then return end
    ModTodoTasks, ModTodoDB, ns.popup = real.tasks, real.db, real.popup
    real = nil
end
function ns.DemoOn() return real ~= nil end
-- Logging out during the demo: put your data back before the game saves it.
ns.On("PLAYER_LOGOUT", function() ns.demo = nil; Unswap() end)

-- ---- the DEMO marker ----
local marked = {}
function ns.DemoMark(frame)
    if not frame then return end
    if not marked[frame] then
        local m = frame:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
        m:SetPoint("BOTTOM", frame, "TOP", 0, 2)
        m:SetText("|cffff5555DEMO|r")
        marked[frame] = m
    end
    marked[frame]:SetShown(ns.demo ~= nil and not ns.demoShots)
end
local function RefreshMarks() for f in pairs(marked) do ns.DemoMark(f) end end

-- ---- the steps ----
local function ClosePanel() if ns.ClosePanel then ns.ClosePanel() end end
local function HideWindows(keepPanel)
    if not keepPanel then ClosePanel() end
    for _, get in ipairs({ ns.TestsWindow, ns.FeaturesFrame, ns.PriorityFrame, ns.SettingsFrame }) do
        local f = get and get()
        if f then f:Hide() end
    end
end
local function Popup()
    if ns.popup then return ns.PanelFrame and ns.PanelFrame() end
    local list = ns.Tasks()
    ns.popup = { tasks = { list[1], list[2], list[3] }, trigger = "login", bucket = "demo", shownAt = GetTime(), answered = 0,
        answers = {}, reasons = {}, noLearn = true }
    ns.ShowPanel(ns.popup)
    return ns.PanelFrame and ns.PanelFrame()
end

local STEPS = {
    { key = "popup", show = Popup, lines = {
        "This popup is Mod Todo at work: tests from your mods' checklists, offered at a quiet moment.",
        "It comes once you've settled in after logging on, about once an hour, and when you open a mailbox, the AH or a vendor a test needs. Never in combat, dead, on a flight or mid-cast.",
    } },
    { key = "answers", show = Popup, lines = {
        "Each test has its answers: Passed, Passed but... and Failed (with a note), Wrong scenario, and Bad time (pick why; Mod Todo learns when you're busy).",
        "Tags say what blocks a release: BUG RE-TEST first, then BLOCKS BETA and BLOCKS RELEASE. Try a button: in the tour nothing is saved.",
    } },
    { key = "tests", show = function() ClosePanel(); ns.commands.tasks.fn(""); return ns.TestsWindow() end, lines = {
        "/mtd tasks lists every open test: its level (P0 to P5), mod, tier, how well it fits right now, and when it was queued.",
        "Click a column to sort; click a test to get its popup now.",
    } },
    { key = "features", show = function() ns.ShowFeatures("demo", "list"); return ns.FeaturesFrame() end, lines = {
        "/mtd features: your mods' features and where each stands, from in development to alpha, Beta and released, oldest first.",
        "The tabs along the bottom are one window: Priorities, Testing, Backlog, Features and Totals.",
    } },
    { key = "priority", show = function() ns.ShowPriority("demo"); return ns.PriorityFrame() end, lines = {
        "/mtd priority, also shown once a day: your mods in priority order, each with its next step and why it's there.",
        "The next step decides what you're offered: a mod with a release to finish gets only the tests that block it, and a quiet one gets its old tests. Drag a mod to correct the order; right-click it to choose its lists.",
        "The next-step rules are a starting point: you or your coding agent can change them in one small table (Priority.lua).",
    } },
    { key = "settings", show = function() local f = ns.SettingsFrame and ns.SettingsFrame(); if not (f and f:IsShown()) then ns.commands.settings.fn("") end; return ns.SettingsFrame() end, lines = {
        "/mtd settings: how many tests per popup, how often, what pops up at login, sound, and chat logging.",
    } },
    { key = "start", lines = {
        "To start for real: queue your own tests with the tools in the repo (docs/tools.md), then log in or /reload.",
        "/mtd demo replays this tour; /mtd help lists every command.",
    } },
}

-- ---- the tour panel ----
local tour
local function BuildTour()
    tour = CreateFrame("Frame", "ModTodoTour", UIParent, "BackdropTemplate")
    tour:SetSize(280, 140)
    tour:SetFrameStrata("DIALOG")
    if tour.SetBackdrop then
        tour:SetBackdrop({ bgFile = "Interface\\Tooltips\\UI-Tooltip-Background", edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border", edgeSize = 12,
            insets = { left = 3, right = 3, top = 3, bottom = 3 } })
        tour:SetBackdropColor(0, 0, 0, 0.9)
    end
    tour:SetMovable(true); tour:EnableMouse(true); tour:RegisterForDrag("LeftButton")
    tour:SetScript("OnDragStart", function(f) f:StartMoving(); f.dragged = true end)
    tour:SetScript("OnDragStop", function(f) f:StopMovingOrSizing() end)
    tour.title = ns.TitleWithLogo(tour, "", 8, -6, nil, 18)
    tour.count = tour:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    tour.count:SetPoint("TOPRIGHT", -10, -9)
    tour.text = tour:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    tour.text:SetPoint("TOPLEFT", 10, -26); tour.text:SetWidth(260); tour.text:SetJustifyH("LEFT")
    local function Btn(label, x, fn)
        local b = CreateFrame("Button", nil, tour, "UIPanelButtonTemplate")
        b:SetSize(76, 20); b:SetPoint("BOTTOMLEFT", x, 8); b:SetText(label); b:SetScript("OnClick", fn)
        return b
    end
    tour.back = Btn("Back", 10, function() ns.DemoStep(-1) end)
    tour.next = Btn("Next", 100, function() ns.DemoStep(1) end)
    tour.stop = Btn("End tour", 190, function() ns.DemoEnd() end)
    ns.DemoMark(tour)
end

local function Place(anchor)
    if tour.dragged then return end
    tour:ClearAllPoints()
    local right = anchor and anchor.GetRight and anchor:GetRight()
    local screen = (GetScreenWidth and GetScreenWidth()) or 1920
    if anchor and right and right + 290 < screen then tour:SetPoint("TOPLEFT", anchor, "TOPRIGHT", 8, 0)
    elseif anchor then tour:SetPoint("TOPRIGHT", anchor, "TOPLEFT", -8, 0)
    else tour:SetPoint("TOP", UIParent, "TOP", 0, -120) end
end

local step = 0
function ns.DemoStepKey() return STEPS[step] and STEPS[step].key end
local function Show(i)
    local s = STEPS[i]
    if not s then return end
    step = i
    HideWindows(s.key == "popup" or s.key == "answers") -- one window per step
    local frame = s.show and s.show()
    ns.DemoMark(frame)
    if not tour then BuildTour() end
    tour.title:SetText("Mod Todo tour")
    tour.count:SetText(i .. "/" .. #STEPS)
    tour.text:SetText(table.concat(s.lines, "\n\n"))
    tour:SetHeight(60 + (tour.text:GetStringHeight() or 60))
    tour.back:SetEnabled(i > 1)
    tour.next:SetText(i < #STEPS and "Next" or "Done")
    Place(frame)
    tour:Show()
    RefreshMarks()
    for _, line in ipairs(s.lines) do ns.Print(line) end -- tour lines print whatever the chat-logging level
end

function ns.DemoStart(key)
    if InCombatLockdown() then ns.Print("not in combat: try the tour once you're out of it.") return end
    if not ns.demo then
        HideWindows()
        Swap()
        ns.demo = true
        ns.Print("|cffff5555DEMO|r: made-up mods and tests. Nothing you click here is saved.")
    end
    local i = 1
    for n, s in ipairs(STEPS) do if s.key == key then i = n end end
    if tour then tour.dragged = nil end
    Show(i)
end
function ns.DemoStep(delta)
    if not ns.demo then return end
    if step + delta > #STEPS then ns.DemoEnd() return end
    Show(math.max(1, step + delta))
end
function ns.DemoEnd()
    if not ns.demo then ns.Print("the demo isn't running.") return end
    HideWindows()
    if tour then tour:Hide() end
    ns.demo, step = nil, 0
    Unswap()
    RefreshMarks()
    ns.Print("tour ended: your own tests are back.")
end
ns.On("PLAYER_REGEN_DISABLED", function() if ns.demo then ns.DemoEnd() end end) -- the tour never stays up in combat
-- Opening a real mailbox, AH or vendor ends it: those are places a real test could be offered.
for _, e in ipairs({ "MAIL_SHOW", "AUCTION_HOUSE_SHOW", "MERCHANT_SHOW", "BANKFRAME_OPENED" }) do
    ns.On(e, function() if ns.demo then ns.DemoEnd() end end)
end

ns.commands.demo = { args = "[next||back||off||<step>]", help = "a tour of Mod Todo with made-up tests", fn = function(rest)
    rest = (rest or ""):lower()
    if rest == "next" then ns.DemoStep(1)
    elseif rest == "back" then ns.DemoStep(-1)
    elseif rest == "off" or rest == "end" then ns.DemoEnd()
    elseif rest == "shots" then
        if not ns.demoShotsAllowed then ns.Print("screenshot mode is for dev builds only.") return end
        ns.demoShots = not ns.demoShots
        RefreshMarks()
        ns.Print("screenshot mode " .. (ns.demoShots and "on: DEMO markers hidden." or "off."))
    elseif rest == "list" then
        local keys = {}
        for _, s in ipairs(STEPS) do keys[#keys + 1] = s.key end
        ns.Print("tour steps: " .. table.concat(keys, ", "))
    else
        ns.DemoStart(rest ~= "" and rest or nil)
    end
end }
