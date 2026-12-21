-- When to offer tests: a timed popup every gapMin-gapMax minutes, and right away when a window or place
-- a task waits for comes up. Never in or just after combat, dead, on a taxi, in a cutscene or mid-cast.
-- Typing in chat is not activity: the panel never takes keyboard focus, and /mtd commands are typed in chat.
local _, ns = ...

local TICK = 10              -- seconds between checks
local AFTER_COMBAT = 20      -- quiet seconds after combat before anything pops up
local LOGIN_GRACE = 10 * 60  -- no timed popup in the first minutes after logging in or reloading
local LOGIN_SETTLE = 30      -- the login popup waits this long after you're in the world
local LOGIN_WINDOW = 10 * 60 -- and gives up if no quiet moment comes this soon
local LOGIN_TESTS = 2        -- at most this many tests at login
local RETRY = 10 * 60        -- a timed popup with nothing that fits tries again this much later
local REOFFER = 30 * 60      -- a situational task offered and left alone waits this long
local REOFFER_RARE = 10 * 60 -- (a rare chance, only this long)

-- What you're doing with your hands: "busy" (don't interrupt), "semi" (a light interruption is fine) or nil,
-- and a word for it. Plain fishing is downtime; fishing with a lure on the pole is focused fishing.
local function FishingName()
    if C_Spell and C_Spell.GetSpellInfo then
        local info = C_Spell.GetSpellInfo(7620)
        return info and info.name
    end
    return GetSpellInfo and GetSpellInfo(7620)
end
function ns.Activity()
    if UnitCastingInfo and UnitCastingInfo("player") then return "busy", "casting" end
    local channel = UnitChannelInfo and UnitChannelInfo("player")
    if not channel then return nil end
    if channel == FishingName() then
        if GetWeaponEnchantInfo and GetWeaponEnchantInfo() then return "busy", "fishing with a lure" end
        return "semi", "fishing"
    end
    return "busy", "channeling"
end

-- Is now a good moment to interrupt? Returns ok, why not, and whether only a light interruption fits
-- (then a popup shows a single test, quick ones first).
function ns.CanInterrupt()
    if ns.inCombat or InCombatLockdown() or UnitAffectingCombat("player") then return false, "in combat" end
    if GetTime() - ns.lastCombatEnd < AFTER_COMBAT then return false, "just out of combat" end
    if UnitIsDeadOrGhost("player") then return false, "dead" end
    if UnitOnTaxi("player") then return false, "on a flight" end
    if (CinematicFrame and CinematicFrame:IsShown()) or (MovieFrame and MovieFrame:IsShown()) then return false, "cutscene" end
    if IsEncounterInProgress and IsEncounterInProgress() then return false, "boss fight" end
    local activity, what = ns.Activity()
    if activity == "busy" then return false, what end
    return true, nil, activity == "semi"
end

local SEMI = { max = 1, quickFirst = true, noLearn = true } -- a one-test popup says nothing about batch size

local function NextGap()
    local lo, hi = ns.Opt("gapMin"), ns.Opt("gapMax")
    if hi < lo then hi = lo end
    return math.random(lo, hi) * 60
end

-- Situational tasks that fit now and haven't been offered lately.
local function FreshSituational(task)
    local s = ns.State(task)
    return (ns.IsSituational(task) or task.rare) and time() - (s.lastShown or 0) > (ns.IsRare(task) and REOFFER_RARE or REOFFER)
end

function ns.Tick()
    if not ns.loaded then return end
    ns.ticks = (ns.ticks or 0) + 1
    if ns.ticks % 3 == 0 then ns.WatchProofs() end
    if ns.ticks % 6 == 0 then ns.SampleRarity() end
    if ns.demo then return end -- the demo tour: nothing of yours pops up until it ends
    if ns.WhatsNewShown and ns.WhatsNewShown() then return end -- one popup at a time
    if ns.popup then
        if ns.PanelResume then ns.PanelResume() end -- back after combat, once things are quiet
        return
    end
    if (ns.PriorityShown and ns.PriorityShown()) or (ns.FeaturesShown and ns.FeaturesShown()) then return end -- one window at a time
    local ok, _, semi = ns.CanInterrupt()
    if not ok then return end
    local light = semi and SEMI or nil
    local db = ModTodoDB
    if ns.restorePending then -- the popup that was open before a /reload comes back first
        ns.restorePending = nil
        if ns.RestorePopup() then return end
    end
    -- P0: checks whose doing was done before this reload or login come first, once things settle.
    if ns.checkAt and GetTime() >= ns.checkAt then
        ns.checkAt = nil
        if ns.Pop("check", function(task) return ns.Part(task) == "b" end, { max = 5, noLearn = true }) then return end
    end
    -- Logging on to a character: your mods' features first, then the login tests once it closes.
    if ns.featuresAt and GetTime() >= ns.featuresAt then
        ns.featuresAt = nil
        ns.ShowFeatures("login")
        return
    end
    -- You just said Bad time: nothing more pops up on its own for a little while.
    if ns.quietUntil and GetTime() < ns.quietUntil then return end
    -- Logging on to a character: one or two quick tests once things settle, then the hourly rhythm.
    if ns.loginAt and GetTime() >= ns.loginAt then
        local tooLate = GetTime() - ns.loginAt > LOGIN_WINDOW
        if not tooLate and not IsInInstance() and ns.Pop("login", nil, light or { max = LOGIN_TESTS, quickFirst = true }) then
            db.dueAt = time() + NextGap()
        end
        ns.loginAt = nil
        if ns.popup then return end
    end
    -- Once a day, from noon: which mods ship next? Not mid-fishing or in an instance.
    if ns.Opt("dailyPrio") and not semi and not IsInInstance() and ns.PrioDue() then ns.ShowPriority("daily") return end
    if ns.Opt("opportunities") and ns.Pop("place", FreshSituational, light) then return end
    if time() < (db.dueAt or 0) then return end
    -- Inside an instance only situational tasks (those that asked for it) interrupt.
    local inInstance = IsInInstance()
    if not inInstance and ns.Pop("timer", nil, light) then
        db.dueAt = time() + NextGap()
    else
        db.dueAt = time() + RETRY
    end
end

-- A window opened (mailbox, AH, ...): offer the tasks waiting for it, after a moment so it settles.
table.insert(ns.onFrameOpened, function(kind)
    if not ns.loaded or not ns.Opt("opportunities") then return end
    C_Timer.After(1.5, function()
        ns.PruneFrames()
        if ns.popup or not ns.openFrames[kind] or not ns.CanInterrupt() then return end
        if ns.quietUntil and GetTime() < ns.quietUntil then return end
        ns.Pop(kind, function(task)
            local f = ns.TaskNeeds(task).frame
            return f ~= nil and tostring(f):lower():find(kind, 1, true) ~= nil and FreshSituational(task)
        end)
    end)
end)

ns.WhenLoaded(function()
    local db = ModTodoDB
    db.dueAt = math.max(db.dueAt or 0, time() + LOGIN_GRACE)
    ns.restorePending = db.openPopup ~= nil
    ns.ticker = C_Timer.NewTicker(TICK, ns.Tick)
end)

-- A real login (not a /reload) queues the login popup for when things settle.
ns.On("PLAYER_ENTERING_WORLD", function(_, isInitialLogin)
    if isInitialLogin and ns.Opt("loginTests") then ns.loginAt = GetTime() + LOGIN_SETTLE end
    ns.checkAt = GetTime() + LOGIN_SETTLE -- any login or /reload: part-2 checks that are now due
end)

-- ---- commands ----
ns.commands.now = { help = "show tests that fit right now", fn = function()
    local ok, why = ns.CanInterrupt()
    if not ok and why ~= "just out of combat" then ns.Print("not now: " .. why) return end
    if ns.popup then if ns.ShowPanel then ns.ShowPanel(ns.popup) end return end
    if not ns.Pop("manual") then ns.Print("no open tests fit right now. /mtd list shows why.") end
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
            DEFAULT_CHAT_FRAME:AddMessage(string.format("  %s %s (%s) - %s [%s]", task.addon or "?", task.step or task.id, ns.MinutesText(ns.Minutes(task)), ns.TaskText(task) or "", mark))
        end
    end
    ns.Print(n == 0 and "no open tests. Tasks.lua is read at login and /reload." or (n .. " open tests."))
end }

ns.commands.status = { help = "next popup, batch size and counts", fn = function()
    local c = ns.Counts()
    local due = (ModTodoDB.dueAt or 0) - time()
    ns.Print(string.format("%d open, %d done, %d waiting for proof, %d failed. Next timed popup in %d min.",
        c.open, c.done, c.claimed, c.failed, math.max(0, math.floor(due / 60))))
    local parts = {}
    for _, b in ipairs({ "rest", "field", "instance" }) do parts[#parts + 1] = b .. " " .. ns.BatchSize(b) end
    ns.Print("tests per popup (" .. (ns.Opt("learn") and "learned" or "fixed") .. "): " .. table.concat(parts, ", "))
    local gen = ModTodoTasks and ModTodoTasks.generated
    if gen then ns.Print("tasks built " .. date("%Y-%m-%d %H:%M", gen) .. ".") end
end }
