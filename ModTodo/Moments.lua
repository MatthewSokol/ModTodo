-- Learning bad moments from your answers. Each moment is what popped the tests up (the timer, a window
-- such as the mailbox, a place, login) and where you were (resting, out in the world, in an instance).
-- After every popup it learns how that moment went: a Bad time (or the X) counts fully, an ignored popup
-- that faded half, answering anything counts as a good moment. Once a moment has gone badly most of the
-- time (3 popups or more), tests stop popping up on their own there. It fades with time (half every 3
-- days), so a moment is tried again later and can learn you're free now. /mtd now always works.
local _, ns = ...

local RATE = 0.35                -- how fast each popup moves the estimate
local BAD_AT, MIN_N = 0.6, 3     -- skip a moment once it's this bad after this many popups
local HALF_LIFE = 3 * 86400

local function Key(trigger, bucket) return tostring(trigger) .. "/" .. tostring(bucket) end
local function DB() ModTodoDB.moments = ModTodoDB.moments or {}; return ModTodoDB.moments end
local ASKED = { manual = true, check = true, reload = true } -- popups you asked for, or that must come

-- How bad the moment is now: the learned rate, faded by the time since it was learned.
function ns.MomentBadness(trigger, bucket)
    local m = DB()[Key(trigger, bucket)]
    if not m then return 0, 0 end
    return m.bad * 0.5 ^ ((time() - (m.at or time())) / HALF_LIFE), m.n
end

function ns.BadMoment(trigger, bucket)
    if ASKED[trigger] then return false end
    local bad, n = ns.MomentBadness(trigger, bucket)
    return n >= MIN_N and bad >= BAD_AT
end

-- After a popup: 1 if you said Bad time to it (or closed it) and answered nothing, 0.5 if it faded
-- untouched or you answered some and put off the rest, 0 if you answered without a Bad time.
function ns.LearnMoment(p)
    if ASKED[p.trigger] then return end
    local bads = 0
    for _, a in pairs(p.answers) do if a == "bad" then bads = bads + 1 end end
    local obs = (bads > 0 and p.answered == 0) and 1 or ((p.answered == 0 or bads > 0) and 0.5 or 0)
    local key, db = Key(p.trigger, p.bucket), DB()
    local m = db[key] or { bad = 0, n = 0 }
    local was = ns.MomentBadness(p.trigger, p.bucket)
    m.bad, m.n, m.at = was + RATE * (obs - was), m.n + 1, time()
    db[key] = m
    ns.Log("verbose", string.format("moment %s: %.2f bad after %d popups", key, m.bad, m.n))
end

-- /mtd moments: what it has learned.
ns.commands.moments = { help = "moments where you're usually busy (learned from Bad time)", fn = function(rest)
    if rest == "reset" then ModTodoDB.moments = {}; ns.Print("forgot every learned moment.") return end
    local rows = {}
    for key, m in pairs(DB()) do
        local trigger, bucket = key:match("^(.-)/(.*)$")
        local bad = ns.MomentBadness(trigger, bucket)
        rows[#rows + 1] = { key = key, bad = bad, n = m.n, skip = ns.BadMoment(trigger, bucket) }
    end
    table.sort(rows, function(a, b) return a.bad > b.bad end)
    if #rows == 0 then ns.Print("nothing learned yet.") return end
    ns.Print("moments (how often it was a bad time, after how many popups):")
    for _, r in ipairs(rows) do
        DEFAULT_CHAT_FRAME:AddMessage(string.format("  %s: %d%% of %d%s", r.key, math.floor(r.bad * 100 + 0.5), r.n,
            r.skip and " |cffff8800- skipped for now|r" or ""))
    end
    ns.Print("/mtd moments reset forgets them.")
end }
