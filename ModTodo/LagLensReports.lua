-- LagLens (optional): what Mod Todo does each tick, for a lag snapshot to explain a hitch. Counts: ticks,
-- rarity samples (every tick-6, Fits for each situational task), rankings (Candidates over every task) and
-- proof checks. State: open tests, whether a popup or window is open, and the slowest tick in the last
-- minute with its age. No names, no task text. With no LagLens, nothing here runs. API: LagLens/API.md.
local _, ns = ...
local LL = LagLens
local ADDON = "ModTodo"
if not (LL and (LL.Count or LL.Provide)) then return end

local now = GetTimePreciseSec or (debugprofilestop and function() return debugprofilestop() / 1000 end) or GetTime -- never debugprofilestart()
local worstMs, worstAt = 0, 0 -- the slowest tick in the last minute
local WINDOW = 60

local function Wrap(name, key, timed)
    local fn = ns[name]
    if type(fn) ~= "function" then return end
    ns[name] = function(...)
        if LL.Count then LL.Count(ADDON, key, 1) end
        if not timed then return fn(...) end
        local t0 = now()
        fn(...)
        local ms = (now() - t0) * 1000
        local t = GetTime()
        if ms >= worstMs or t - worstAt > WINDOW then worstMs, worstAt = ms, t end
    end
end
-- before ns.WhenLoaded starts the ticker with ns.Tick (Scheduler.lua), so the ticker gets the wrapped one
Wrap("Tick", "tick", true)
Wrap("SampleRarity", "rarity scan")
Wrap("Candidates", "ranking")
Wrap("WatchProofs", "proof check")

if LL.Provide then
    LL.Provide(ADDON, function()
        local open = #ns.Tasks()
        local age = worstAt > 0 and math.floor(GetTime() - worstAt) or -1
        return {
            tests = open,
            popup = ns.popup ~= nil,
            windowOpen = (ns.FeaturesShown and ns.FeaturesShown()) or (ns.TestsShown and ns.TestsShown()) or false,
            worstTickMs = age >= 0 and age <= WINDOW and math.floor(worstMs * 10 + 0.5) / 10 or 0,
            worstTickAgo = age <= WINDOW and age or -1,
        }
    end)
end
