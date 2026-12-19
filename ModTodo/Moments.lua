-- Learning bad moments from your answers. A moment is what popped the tests up (the timer, a window
-- such as the mailbox, a place, login) and where you were (resting, out in the world, in an instance).
-- Bad time's reason says what to blame besides: the time of day ("busy with work"), what you were doing
-- (questing, farming, a dungeon), who you were with (a dungeon group), or that you only had a minute
-- ("not enough time": quick tests only then). External testing blames nothing: it just pauses popups.
-- A Bad time (or the X) counts fully, an ignored popup that faded half, answering anything counts as a
-- good moment for all of them. Once one has gone badly most of the time (3 popups or more), tests stop
-- popping up on their own there. It fades with time (half every 3 days), so it's tried again later and
-- can learn you're free now. /mtd now always works, and when you answer tests there it counts as good.
local _, ns = ...

local RATE = 0.35                -- how fast each popup moves the estimate
local BAD_AT, MIN_N = 0.6, 3     -- skip a moment once it's this bad after this many popups
local HALF_LIFE = 3 * 86400

-- Bad time's reasons, in the order the menu shows them.
ns.BAD_REASONS = {
    { key = "external", label = "Busy: external testing or dev", tip = "You're testing or developing something else. Nothing pops up on its own for an hour; nothing is learned." },
    { key = "questing", label = "Questing", tip = "Mod Todo learns to wait while you're questing (quests taken, progressed or turned in lately)." },
    { key = "farming", label = "Farming", tip = "Mod Todo learns to wait while you're farming (looting again and again)." },
    { key = "dungeon", label = "Dungeon or nearby", tip = "Mod Todo learns to wait in and around dungeons, and in this kind of group." },
    { key = "work", label = "Busy with work", tip = "Mod Todo learns this time of day (weekday or weekend) is busy." },
    { key = "short", label = "Not enough time", tip = "Only quick tests for the next hour, and Mod Todo learns this time of day is short on time." },
    { key = "other", label = "Other...", tip = "Write why (Enter saves, Esc cancels).", note = "Why is it a bad time?" },
}
ns.BAD_REASON = {}
for _, r in ipairs(ns.BAD_REASONS) do ns.BAD_REASON[r.key] = r end

local function Key(trigger, bucket) return tostring(trigger) .. "/" .. tostring(bucket) end
local function DB() ModTodoDB.moments = ModTodoDB.moments or {}; return ModTodoDB.moments end
local ASKED = { manual = true, check = true, reload = true } -- popups you asked for, or that must come

-- The other things a moment is learned by.
local function When(ctx) return "when/" .. (ctx.weekend and "weekend" or "weekday") .. "/" .. tostring(ctx.part) end
local function Keys(ctx)
    return { when = When(ctx), with = "with/" .. tostring(ctx.company), doing = ctx.doing and ("doing/" .. ctx.doing),
        short = "short/" .. When(ctx):sub(6) }
end
ns.MomentKeys = Keys

local function Badness(key)
    local m = DB()[key]
    if not m then return 0, 0 end
    return m.bad * 0.5 ^ ((time() - (m.at or time())) / HALF_LIFE), m.n
end
local function IsBad(key)
    if not key then return false end
    local bad, n = Badness(key)
    return n >= MIN_N and bad >= BAD_AT
end
local function Learn(key, obs)
    if not key then return end
    local db = DB()
    local m = db[key] or { bad = 0, n = 0 }
    local was = Badness(key)
    m.bad, m.n, m.at = was + RATE * (obs - was), m.n + 1, time()
    db[key] = m
    ns.Log("verbose", string.format("moment %s: %.2f bad after %d popups", key, m.bad, m.n))
end

-- How bad the moment is now: the learned rate, faded by the time since it was learned.
function ns.MomentBadness(trigger, bucket) return Badness(Key(trigger, bucket)) end

function ns.BadMoment(trigger, bucket)
    if ASKED[trigger] then return false end
    return IsBad(Key(trigger, bucket))
end

-- Should a popup that you didn't ask for wait now? Returns true and what was learned.
function ns.BadNow(trigger, bucket, ctx)
    if ASKED[trigger] then return false end
    if ns.BadMoment(trigger, bucket) then return true, Key(trigger, bucket) end
    local k = Keys(ctx)
    if IsBad(k.when) then return true, k.when end
    if ctx.company ~= "solo" and IsBad(k.with) then return true, k.with end
    if IsBad(k.doing) then return true, k.doing end
    return false
end

-- Quick tests only: you just said "not enough time", or usually do at this time of day.
function ns.ShortOnTime(ctx)
    return (ns.shortUntil and GetTime() < ns.shortUntil) or IsBad(Keys(ctx).short)
end

-- After a popup: 1 if you said Bad time to it (or closed it) and answered nothing, 0.5 if it faded
-- untouched or you answered some and put off the rest, 0 if you answered without a Bad time.
function ns.LearnMoment(p)
    local bads, why = 0, {}
    for id, a in pairs(p.answers) do
        if a == "bad" then
            bads = bads + 1
            why[(p.reasons and p.reasons[id]) or "none"] = true
        end
    end
    local k = Keys(p.ctx or ns.Snapshot(p.trigger))
    if p.trigger == "manual" then -- you asked for tests and answered them: a good moment
        if p.answered > 0 and bads == 0 then
            for _, key in pairs({ k.when, k.with, k.doing, Key("timer", p.bucket) }) do Learn(key, 0) end
        end
        return
    end
    if ASKED[p.trigger] then return end
    local obs = (bads > 0 and p.answered == 0) and 1 or ((p.answered == 0 or bads > 0) and 0.5 or 0)
    if obs == 0 then
        for _, key in pairs({ Key(p.trigger, p.bucket), k.when, k.with, k.doing, k.short }) do Learn(key, 0) end
        return
    end
    if why.none or why.other or bads == 0 then Learn(Key(p.trigger, p.bucket), obs) end
    if why.work then Learn(k.when, obs) end
    if why.short then Learn(k.short, obs) end
    for _, d in ipairs({ "questing", "farming", "dungeon" }) do
        if why[d] then Learn("doing/" .. d, obs) end
    end
    if why.dungeon and p.ctx and p.ctx.company ~= "solo" then Learn(k.with, obs) end
end

-- /mtd moments: what it has learned.
ns.commands.moments = { help = "moments where you're usually busy (learned from Bad time)", fn = function(rest)
    if rest == "reset" then ModTodoDB.moments = {}; ns.Print("forgot every learned moment.") return end
    local rows = {}
    for key, m in pairs(DB()) do
        rows[#rows + 1] = { key = key, bad = (Badness(key)), n = m.n, skip = IsBad(key) }
    end
    table.sort(rows, function(a, b) return a.bad > b.bad end)
    if #rows == 0 then ns.Print("nothing learned yet.") return end
    ns.Print("moments (how often it was a bad time, after how many popups):")
    for _, r in ipairs(rows) do
        DEFAULT_CHAT_FRAME:AddMessage(string.format("  %s: %d%% of %d%s", r.key, math.floor(r.bad * 100 + 0.5), r.n,
            r.skip and (r.key:find("^short/") and " |cffff8800- quick tests only|r" or " |cffff8800- skipped for now|r") or ""))
    end
    ns.Print("/mtd moments reset forgets them.")
end }
