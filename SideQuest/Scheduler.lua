-- When to offer tests: a timed popup every gapMin-gapMax minutes, and right away when a window or place
-- a task waits for comes up. Never in or just after combat, dead, on a taxi, in a cutscene or while typing.
local _, ns = ...

local TICK = 10              -- seconds between checks
local AFTER_COMBAT = 20      -- quiet seconds after combat before anything pops up
local LOGIN_GRACE = 10 * 60  -- no timed popup in the first minutes after logging in or reloading
local LOGIN_SETTLE = 30      -- the login popup waits this long after you're in the world
local LOGIN_WINDOW = 10 * 60 -- and gives up if no quiet moment comes this soon
local LOGIN_TESTS = 2        -- at most this many tests at login
local RETRY = 10 * 60        -- a timed popup with nothing that fits tries again this much later
local REOFFER = 30 * 60      -- a situational task offered and left alone waits this long

-- Is now a good moment to interrupt? Returns ok, and why not.
function ns.CanInterrupt()
    if ns.inCombat or InCombatLockdown() or UnitAffectingCombat("player") then return false, "in combat" end
    if GetTime() - ns.lastCombatEnd < AFTER_COMBAT then return false, "just out of combat" end
    if UnitIsDeadOrGhost("player") then return false, "dead" end
    if UnitOnTaxi("player") then return false, "on a flight" end
    if (CinematicFrame and CinematicFrame:IsShown()) or (MovieFrame and MovieFrame:IsShown()) then return false, "cutscene" end
    if IsEncounterInProgress and IsEncounterInProgress() then return false, "boss fight" end
    if ChatEdit_GetActiveWindow and ChatEdit_GetActiveWindow() then return false, "typing" end
    return true
end

local function NextGap()
    local lo, hi = ns.Opt("gapMin"), ns.Opt("gapMax")
    if hi < lo then hi = lo end
    return math.random(lo, hi) * 60
end

-- Situational tasks that fit now and haven't been offered lately.
local function FreshSituational(task)
    local s = ns.State(task)
    return ns.IsSituational(task) and time() - (s.lastShown or 0) > REOFFER
end

function ns.Tick()
    if not ns.loaded then return end
    ns.ticks = (ns.ticks or 0) + 1
    if ns.ticks % 3 == 0 then ns.WatchProofs() end
    if ns.popup then
        if ns.PanelResume then ns.PanelResume() end -- back after combat, once things are quiet
        return
    end
    if not ns.CanInterrupt() then return end
    local db = SideQuestDB
    -- Logging on to a character: one or two quick tests once things settle, then the hourly rhythm.
    if ns.loginAt and GetTime() >= ns.loginAt then
        local tooLate = GetTime() - ns.loginAt > LOGIN_WINDOW
        if not tooLate and not IsInInstance() and ns.Pop("login", nil, { max = LOGIN_TESTS, quickFirst = true }) then
            db.dueAt = time() + NextGap()
        end
        ns.loginAt = nil
        if ns.popup then return end
    end
    if ns.Opt("opportunities") and ns.Pop("place", FreshSituational) then return end
    if time() < (db.dueAt or 0) then return end
    -- Inside an instance only situational tasks (those that asked for it) interrupt.
    local inInstance = IsInInstance()
    if not inInstance and ns.Pop("timer") then
        db.dueAt = time() + NextGap()
    else
        db.dueAt = time() + RETRY
    end
end

-- A window opened (mailbox, AH, ...): offer the tasks waiting for it, after a moment so it settles.
table.insert(ns.onFrameOpened, function(kind)
    if not ns.loaded or not ns.Opt("opportunities") then return end
    C_Timer.After(1.5, function()
        if ns.popup or not ns.openFrames[kind] or not ns.CanInterrupt() then return end
        ns.Pop(kind, function(task)
            local f = task.needs and task.needs.frame
            return f ~= nil and tostring(f):lower():find(kind, 1, true) ~= nil and FreshSituational(task)
        end)
    end)
end)

ns.WhenLoaded(function()
    local db = SideQuestDB
    db.dueAt = math.max(db.dueAt or 0, time() + LOGIN_GRACE)
    ns.ticker = C_Timer.NewTicker(TICK, ns.Tick)
end)

-- A real login (not a /reload) queues the login popup for when things settle.
ns.On("PLAYER_ENTERING_WORLD", function(_, isInitialLogin)
    if isInitialLogin and ns.Opt("loginTests") then ns.loginAt = GetTime() + LOGIN_SETTLE end
end)

-- ---- commands ----
ns.commands.now = { help = "show tests that fit right now", fn = function()
    local ok, why = ns.CanInterrupt()
    if not ok and why ~= "just out of combat" then ns.Print("not now: " .. why) return end
    if ns.popup then if ns.ShowPanel then ns.ShowPanel(ns.popup) end return end
    if not ns.Pop("manual") then ns.Print("no open tests fit right now. /sq list shows why.") end
end }

ns.commands.list = { help = "open tests and whether each fits now", fn = function()
    local ctx = ns.Snapshot("list")
    local n = 0
    for _, task in ipairs(ns.Tasks()) do
        local offer, why = ns.Offerable(task, ctx)
        local fits, _, need = ns.Fits(task, ctx)
        if offer or why == "snoozed" or why == "wrong scenario here" then
            n = n + 1
            local mark = (offer and fits) and "|cff55ff55fits|r" or ("|cffaaaaaa" .. (offer and ("needs " .. need) or why) .. "|r")
            DEFAULT_CHAT_FRAME:AddMessage(string.format("  %s %s - %s [%s]", task.addon or "?", task.step or task.id, task.text or "", mark))
        end
    end
    ns.Print(n == 0 and "no open tests. Tasks.lua is read at login and /reload." or (n .. " open tests."))
end }

ns.commands.status = { help = "next popup, batch size and counts", fn = function()
    local c = ns.Counts()
    local due = (SideQuestDB.dueAt or 0) - time()
    ns.Print(string.format("%d open, %d done, %d waiting for proof, %d failed. Next timed popup in %d min.",
        c.open, c.done, c.claimed, c.failed, math.max(0, math.floor(due / 60))))
    local parts = {}
    for _, b in ipairs({ "rest", "field", "instance" }) do parts[#parts + 1] = b .. " " .. ns.BatchSize(b) end
    ns.Print("tests per popup (" .. (ns.Opt("learn") and "learned" or "fixed") .. "): " .. table.concat(parts, ", "))
    local gen = SideQuestTasks and SideQuestTasks.generated
    if gen then ns.Print("tasks built " .. date("%Y-%m-%d %H:%M", gen) .. ".") end
end }
