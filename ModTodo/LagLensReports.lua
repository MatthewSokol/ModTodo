-- LagLens (optional): what Mod Todo does each tick, for a lag snapshot to explain a hitch. Counts: ticks,
-- rarity samples (every tick-6, Fits for each situational task), rankings (Candidates over every task) and
-- proof checks. State: tests loaded (what each tick's loops walk), whether a popup or any Mod Todo window
-- is open, and the slowest tick in the last minute with its age. No names, no task text. With no LagLens, nothing here runs. API: LagLens/API.md.
local _, ns = ...
local LL = LagLens
local ADDON = "ModTodo"
if not (LL and (LL.Count or LL.Provide)) then return end

local now = GetTimePreciseSec or (debugprofilestop and function() return debugprofilestop() / 1000 end) or GetTime -- never debugprofilestart()
-- the last ticks' times, in a ring: one tick every 10 s (Scheduler.lua), so at most 7 in a minute
local WINDOW, SLOTS = 60, 7
local tickMs, tickAt, slot = {}, {}, 0

local function Wrap(name, key, timed)
    local fn = ns[name]
    if type(fn) ~= "function" then return end
    ns[name] = function(...)
        if LL.Count then LL.Count(ADDON, key, 1) end
        if not timed then return fn(...) end
        local t0 = now()
        fn(...)
        slot = slot % SLOTS + 1
        tickMs[slot], tickAt[slot] = (now() - t0) * 1000, GetTime()
    end
end
-- before ns.WhenLoaded starts the ticker with ns.Tick (Scheduler.lua), so the ticker gets the wrapped one
Wrap("Tick", "tick", true)
Wrap("SampleRarity", "rarity scan")
Wrap("Candidates", "ranking")
Wrap("WatchProofs", "proof check")

if LL.Provide then
    LL.Provide(ADDON, function()
        local t, worst, at = GetTime(), nil, nil
        for i = 1, SLOTS do
            local a = tickAt[i]
            if a and t - a <= WINDOW and (not worst or tickMs[i] > worst) then worst, at = tickMs[i], a end
        end
        return {
            testsLoaded = #ns.Tasks(),
            popup = ns.popup ~= nil,
            windowOpen = (ns.FeaturesShown and ns.FeaturesShown()) or (ns.TestsShown and ns.TestsShown())
                or (ns.PriorityShown and ns.PriorityShown()) or (ModTodoSettings and ModTodoSettings:IsShown())
                or (ModTodoExport and ModTodoExport:IsShown()) or false,
            worstTickMs = worst and math.floor(worst * 10 + 0.5) / 10 or 0,
            worstTickAgo = at and math.floor(t - at) or -1,
        }
    end)
end
