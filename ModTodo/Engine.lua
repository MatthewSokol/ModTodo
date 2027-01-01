-- Tasks, their state, picking a batch, recording answers, journal proofs and learning the batch size.
-- Tasks come from Tasks.lua (ModTodoTasks.tasks), written by tools/build-tasks.js:
--   { id = "Addon/2.2.3", addon = "Addon", step = "2.2.3", rev = "...", text = "...", added = <time()>,
--     needs = { class = "MAGE", frame = "mail", ... }, proof = { sv = "AddonDB", step = "acc-x" }, priority = 0 }
local _, ns = ...

local RESULTS_MAX = 1000
local SNOOZE_BAD = 3600      -- "Bad time" hides that test this long,
local BAD_NUDGE, BAD_NUDGE_MAX = 1, 3 -- lowers its rank a little each time (at most this much),
local BAD_PAUSE = 10 * 60   -- and no other test pops up on its own for this long: you're likely busy
local EXTERNAL_PAUSE = 60 * 60 -- (an hour when you're busy testing or developing something else)
local SHORT_FOR = 60 * 60   -- "not enough time": quick tests only for this long
-- Rare scenarios: a test queued --rare, or one that fit under 3% of the minutes it was checked over 2 hours
-- of play or more, comes first when it fits, even where you're usually busy, and Bad time waits only 10 minutes.
local RARE_WEIGHT, RARE_MIN, RARE_FIT = 10, 120, 0.03
local IN_USE_WEIGHT, IN_USE_FOR = 2, 10 * 60 -- a mod you're using lifts its tests this much, for this long
local MAX_BATCH = 5
local RESTORE_MAX = 30 * 60 -- a popup left open over a /reload or relog comes back if it's this recent

ns.ANSWERS = { started = "Done (part 1)", did = "Did it", passed = "Passed", but = "Passed, but", failed = "Failed", wrong = "Wrong scenario", bad = "Bad time" }

function ns.Tasks() return (ModTodoTasks and ModTodoTasks.tasks) or {} end

-- What comes first: fixing known bugs (a .retest row checks a fix), then shipping (a [beta] or [release]
-- row blocks a release; more when the mod already has a Beta out), then the testing backlog.
local BUG_WEIGHT, BLOCK_WEIGHT, BETA_OUT_WEIGHT = 30, 15, 3
function ns.Blocking(task)
    if tostring(task.step or ""):lower():find("%.retest$") then return "bug" end
    if task.tier == "beta" or task.tier == "release" then return task.tier end
end
local betaOut, betaFrom
local function BetaOut(addon)
    local f = ModTodoTasks and ModTodoTasks.features
    if not betaOut or betaFrom ~= f then
        betaOut, betaFrom = {}, f
        for _, x in ipairs(f or {}) do if x.status == "beta" then betaOut[x.addon] = true end end
    end
    return betaOut[addon] or false
end
function ns.BlockWeight(task)
    local b = ns.Blocking(task)
    if b == "bug" then return BUG_WEIGHT end
    if b then return BLOCK_WEIGHT + (BetaOut(task.addon) and BETA_OUT_WEIGHT or 0) end
    return 0
end

-- A task's state. A new revision of the task (its text or needs changed) starts fresh.
function ns.State(task)
    local all = ModTodoDB.state
    local s = all[task.id]
    if not s or s.rev ~= task.rev then
        s = { rev = task.rev, shown = 0 }
        all[task.id] = s
    end
    return s
end

-- Two-part tasks (task.check): part 1 is doing it ("Done"), part 2 checking it once you have reloaded
-- (after = "reload") or logged in afresh, say on another character (after = "login"). You never have to
-- reload for it: part 2 just waits for the next time you do. after = "other": a fresh login on a different
-- character (told apart by a hash of the character, kept only in the task state, never in results).
-- When part 2 is ready it is P0: it comes first at the next reload or login.
local P0_WEIGHT = 20
function ns.CharKey()
    local g, h = (UnitGUID and UnitGUID("player")) or "", 5381
    for i = 1, #g do h = (h * 33 + g:byte(i)) % 4294967296 end
    return h
end
function ns.Part(task)
    if not task.check then return nil end
    local s = ns.State(task)
    if not s.started then return "a" end
    local fresh = (ns.login or 0) > (s.startLogin or 0)
    if task.after == "other" then return (fresh and ns.CharKey() ~= s.startChar) and "b" or "wait" end
    if task.after == "login" then return fresh and "b" or "wait" end
    return (ns.session or 0) > (s.startSession or 0) and "b" or "wait"
end
-- What part 2 waits for, in words.
function ns.WaitText(task)
    if task.after == "other" then return "log into a different character" end
    return "after your next " .. (task.after == "login" and "login" or "/reload")
end
function ns.TaskText(task) return ns.Part(task) == "b" and task.check or task.text end
-- About how long a test takes, in minutes: the queue's estimate (--mins, --check-mins for the check),
-- else 1 for a quick test or a check, 3 for the rest.
function ns.Minutes(task)
    if ns.Part(task) == "b" then return task.checkMins or 1 end
    return task.mins or (task.quick and 1) or 3
end
function ns.MinutesText(m)
    if m < 1 then return "<1 min" end
    return "~" .. (m == math.floor(m) and string.format("%d", m) or string.format("%.1f", m)) .. " min"
end
function ns.TaskNeeds(task)
    if ns.Part(task) == "b" then return task.checkNeeds or {} end
    return task.needs or {}
end

-- Can this task be offered now? Answered tasks are done for this revision; snoozed and "wrong scenario"
-- tasks wait. Returns offerable, and why not.
function ns.Offerable(task, ctx)
    local s = ns.State(task)
    if s.status then return false, s.status end
    if ns.Part(task) == "wait" then return false, "check: " .. ns.WaitText(task) end
    if (s.snoozeUntil or 0) > time() then return false, "snoozed" end
    if s.wrongSig and s.wrongSig == ns.Signature(ctx) then return false, "wrong scenario here" end
    return true
end

-- ---- mod priorities (asked once a day) ----
-- ModTodoDB.prio = { order = { "AddonA", ... }, urgent = "AddonA" or nil, day = "YYYY-MM-DD", at = time() }
local URGENT_WEIGHT = 10          -- beats any other mod's test, even one for the window you opened (5) from your top mod (4)
local POSITION_WEIGHT = { 4, 3, 2 } -- the top three mods in your order (not counting the urgent one)
-- every other mod you ordered gets less than 1, falling down the list: it never outweighs a situational
-- need, but it breaks ties in your order
local function Prio()
    ModTodoDB.prio = ModTodoDB.prio or { order = {} }
    return ModTodoDB.prio
end

-- Every mod you develop (Tasks.lua lists them, found in ~/code) plus any other mod with tests, in your
-- order; mods you haven't ordered yet go last, by name.
local titles, titlesOf = {}, nil -- read again when the task list changes (the demo tour swaps it)
function ns.ModTitle(addon)
    local mods = ModTodoTasks and ModTodoTasks.mods
    if titlesOf ~= mods then
        titles, titlesOf = {}, mods
        for _, m in ipairs(mods or {}) do if m.addon then titles[m.addon] = m.title end end
    end
    return titles[addon] or addon
end

ns.WIN_W, ns.WIN_H = 860, 480 -- every tab of the Priorities window is this big, so the tabs stay put

-- A window's upper left corner: the Mod Todo logo, then its title. x, y: the logo's top left.
function ns.TitleWithLogo(frame, text, x, y, font, size)
    local logo = frame:CreateTexture(nil, "ARTWORK")
    logo:SetSize(size or 20, size or 20); logo:SetPoint("TOPLEFT", x, y)
    logo:SetTexture("Interface\\AddOns\\ModTodo\\Icon")
    local title = frame:CreateFontString(nil, "OVERLAY", font or "GameFontNormal")
    title:SetPoint("LEFT", logo, "RIGHT", 6, 0)
    title:SetText(text or "")
    frame.logo = logo
    return title
end

-- A TOC's interface numbers fit this client when one shares its major.minor (16001 ~ 16002, 11509 ~ 11508).
function ns.ForThisClient(iface)
    if type(iface) ~= "table" or #iface == 0 then return true end
    local mine = math.floor((select(4, GetBuildInfo()) or 0) / 100)
    for _, n in ipairs(iface) do if math.floor(n / 100) == mine then return true end end
    return false
end
function ns.OpenCount(addon)
    local n = 0
    for _, task in ipairs(ns.Tasks()) do
        if task.addon == addon and ns.State(task).status ~= "done" then n = n + 1 end
    end
    return n
end
function ns.PrioAddons()
    local open, pos = {}, {}
    for i, a in ipairs(Prio().order) do pos[a] = pos[a] or i end
    local list = {}
    for _, m in ipairs((ModTodoTasks and ModTodoTasks.mods) or {}) do
        if m.addon and not open[m.addon] then
            open[m.addon] = true -- a mod for another client (its TOC's interfaces) is left out
            if ns.ForThisClient(m.iface) then list[#list + 1] = m.addon end
        end
    end
    for _, task in ipairs(ns.Tasks()) do
        local a = task.addon
        if a and not open[a] and ns.State(task).status ~= "done" then open[a] = true; list[#list + 1] = a end
    end
    table.sort(list, function(x, y)
        local px, py = pos[x] or math.huge, pos[y] or math.huge
        if px ~= py then return px < py end
        return x < y
    end)
    return list
end

-- Move a mod up (-1) or down (+1) the list. Mods with nothing to test keep their place after the rest.
function ns.MoveAddon(addon, delta)
    local list = ns.PrioAddons()
    for i, a in ipairs(list) do
        if a == addon then
            local j = i + delta
            if j < 1 or j > #list then return false end
            list[i], list[j] = list[j], list[i]
            local p, seen = Prio(), {}
            for _, x in ipairs(list) do seen[x] = true end
            for _, x in ipairs(p.order) do if not seen[x] then list[#list + 1] = x; seen[x] = true end end
            p.order = list
            return true
        end
    end
    return false
end

-- One mod at most is urgent; marking another moves it, marking the same one again clears it.
function ns.SetUrgent(addon)
    local p = Prio()
    p.urgent = (p.urgent ~= addon) and addon or nil
end

-- How much a mod's place lifts its tests when picking a batch: your order (or Urgent), plus how long its
-- unreleased features have waited (ns.StaleWeight, from the feature list).
-- A mod you're using right now lifts its tests too, so the test matches what you're doing.
local OrderWeight
function ns.AddonWeight(addon)
    return OrderWeight(addon) + (ns.StaleWeight and ns.StaleWeight(addon) or 0) + (ns.InUse(addon) and IN_USE_WEIGHT or 0)
end

-- In use: one of its tests' windows opened in the last 10 minutes, or its test journal (the
-- SavedVariables its tests' proofs name) wrote an entry in the last 10 minutes.
function ns.InUse(addon)
    if not addon then return false end
    for _, task in ipairs(ns.Tasks()) do
        if task.addon == addon then
            local f = ns.TaskNeeds(task).frame
            if f then
                for kind in tostring(f):lower():gmatch("[^,%s]+") do
                    local at = ns.frameUsed and ns.frameUsed[kind]
                    if at and GetTime() - at < IN_USE_FOR then return true end
                end
            end
            local db = task.proof and task.proof.sv and _G[task.proof.sv]
            local j = type(db) == "table" and db.journal
            local e = type(j) == "table" and j[#j]
            if type(e) == "table" and time() - (e.t or 0) < IN_USE_FOR then return true end
        end
    end
    return false
end
OrderWeight = function(addon)
    local p = Prio()
    if addon and p.urgent == addon then return URGENT_WEIGHT end
    if not p.at or not addon then return 0 end
    local ordered = {}
    for _, a in ipairs(p.order) do ordered[a] = true end
    if not ordered[addon] then return 0 end -- not ordered yet: no lift
    local list, i = ns.PrioAddons(), 0
    for _, a in ipairs(list) do
        if a ~= p.urgent then
            i = i + 1
            if a == addon then return POSITION_WEIGHT[i] or (1 - (i - #POSITION_WEIGHT) / (#list + 1)) end
        end
    end
    return 0
end

-- How rarely does the task's scenario come up? Checked once a minute (situational and --rare tasks).
function ns.SampleRarity()
    local ctx = ns.Snapshot("sample")
    for _, task in ipairs(ns.Tasks()) do
        local s = ns.State(task)
        if not s.status and (task.rare or ns.IsSituational(task)) then
            s.samples = (s.samples or 0) + 1
            if ns.Fits(task, ctx) then s.fits = (s.fits or 0) + 1 end
        end
    end
end
function ns.IsRare(task)
    if task.rare then return true end
    local s = ns.State(task)
    return (s.samples or 0) >= RARE_MIN and (s.fits or 0) / s.samples < RARE_FIT
end

-- Tasks that fit this moment, best first: situational fits plus the mod's priority, then least offered,
-- then oldest.
function ns.Candidates(ctx, filter)
    local list, weight = {}, {}
    local quiet = ns.QuietCheck and ns.QuietCheck() -- old tests of a mod with something better to do
    for _, task in ipairs(ns.Tasks()) do
        if ns.Offerable(task, ctx) and (not filter or filter(task)) and not (quiet and quiet(task)) then
            local fits, rank = ns.Fits(task, ctx)
            local a = task.addon or "?"
            if weight[a] == nil then weight[a] = ns.AddonWeight(task.addon) end
            if fits then
                local p0 = ns.Part(task) == "b" and P0_WEIGHT or 0 -- a check whose doing is done comes first
                local s = ns.State(task)
                local rare = ns.IsRare(task)
                local nudge = rare and 0 or math.min(BAD_NUDGE_MAX, (s.bad or 0) * BAD_NUDGE) -- you said Bad time to it
                list[#list + 1] = { task = task, rank = rank + weight[a] + p0 - nudge + (rare and RARE_WEIGHT or 0) + ns.BlockWeight(task), shown = s.shown, rare = rare,
                    level = ns.Level(task, "task") }
            end
        end
    end
    -- the priority level first (P0 on top, P5+ last); within a level, how well it fits now (bug re-tests,
    -- checks due, your Urgent mod and order, the window or place it waited for, rare chances), then least
    -- offered, then oldest
    table.sort(list, function(a, b)
        if a.level ~= b.level then return a.level < b.level end
        if a.rank ~= b.rank then return a.rank > b.rank end
        if a.shown ~= b.shown then return a.shown < b.shown end
        return (a.task.added or 0) < (b.task.added or 0)
    end)
    return list
end

-- ---- priority levels (P0 fire, P1 blocker, P2 required, P3 nice to have, P4 if it fits, P5+ simmering) ----
-- A task's level comes from its checklist row ([P2]); untagged, from its kind: a bug re-test P1, a [beta] or
-- [release] row P2, anything else P3. Features and backlog items carry theirs from the changelog and
-- BACKLOG.md. A level you change in game is kept in ModTodoDB.levels and wins until the file says the same.
ns.LEVELS = { "fire", "blocker", "required", "nice to have", "if it fits", "simmering" }
local LEVEL_COLOR = { [0] = "ff3333", "ff8833", "ffd200", "ffffff", "aaaaaa", "777777" }
function ns.LevelKey(item, kind)
    if kind == "task" then return "task:" .. tostring(item.id) end
    return kind .. ":" .. tostring(item.addon) .. "|" .. tostring(item.name)
end
local function FileLevel(item, kind)
    if item.prio then return item.prio end
    if kind == "task" then
        local b = ns.Blocking(item)
        if b == "bug" then return 1 end
        if b == "beta" or b == "release" then return 2 end
    end
    return 3
end
function ns.Level(item, kind)
    local all = ModTodoDB.levels
    local key = all and ns.LevelKey(item, kind)
    local o = key and all[key]
    if o then
        -- the file caught up: yours is written (a feature's level comes from its stage, not a file: yours stays)
        if kind ~= "feature" and item.prio == o.p then all[key] = nil else return o.p end
    end
    return FileLevel(item, kind)
end
function ns.LevelText(p) return string.format("|cff%sP%d%s|r", LEVEL_COLOR[math.min(p, 5)], p, p >= 5 and "+" or "") end
-- You picked a level: kept, and reported like an answer (an [MTD] line now, harvest.js's write-back later).
function ns.SetLevel(item, kind, p)
    ModTodoDB.levels = ModTodoDB.levels or {}
    local key = ns.LevelKey(item, kind)
    if FileLevel(item, kind) == p and not item.prio then ModTodoDB.levels[key] = nil
    else ModTodoDB.levels[key] = { p = p, t = time(), kind = kind, addon = item.addon, step = item.step, name = item.name, was = FileLevel(item, kind) } end
    local what = kind == "task" and tostring(item.id) or (tostring(item.addon) .. " " .. kind .. " \"" .. tostring(item.name) .. "\"")
    ns.Log("basic", what .. ": now " .. ns.LevelText(p))
    ns.Beacon("level " .. what .. " P" .. p)
end
-- The dropdown: P0 to P5+, the current one ticked. onPick runs after a change.
local levelMenu
function ns.LevelMenu(anchor, item, kind, onPick)
    if not levelMenu then levelMenu = CreateFrame("Frame", "ModTodoLevelMenu", UIParent, "UIDropDownMenuTemplate") end
    UIDropDownMenu_Initialize(levelMenu, function()
        local cur = ns.Level(item, kind)
        for p = 0, 5 do
            local info = UIDropDownMenu_CreateInfo()
            info.text = ns.LevelText(p) .. "  " .. ns.LEVELS[p + 1]
            info.checked = cur == p
            info.func = function()
                ns.SetLevel(item, kind, p)
                if onPick then onPick(p) end
            end
            UIDropDownMenu_AddButton(info)
        end
    end, "MENU")
    ToggleDropDownMenu(1, nil, levelMenu, anchor, 0, 0)
end

-- ---- batch size ----
function ns.BatchSize(bucket)
    local base = ns.Opt("perPopup")
    local l = ns.Opt("learn") and ModTodoDB.learn[bucket]
    local n = l and math.floor(l.avg + 0.5) or base
    return math.max(1, math.min(MAX_BATCH, n))
end

-- After a popup: how many tasks did you get through? All of them, quickly, means you could take one more;
-- an ignored popup counts as zero, more gently than "Bad time".
function ns.Learn(bucket, shown, answered, quick)
    if not ns.Opt("learn") or shown == 0 then return end
    local l = ModTodoDB.learn[bucket] or { avg = ns.Opt("perPopup"), n = 0 }
    local obs, rate = answered, 0.3
    if answered == shown and quick then obs = math.min(MAX_BATCH, answered + 1) end
    if answered == 0 then rate = 0.15 end
    l.avg = l.avg + rate * (obs - l.avg)
    l.n = l.n + 1
    ModTodoDB.learn[bucket] = l
end

-- ---- answers ----
local function Record(task, answer, note, extra)
    local p = ns.popup
    local r = {
        id = task.id, addon = task.addon, step = task.step, rev = task.rev, answer = answer,
        note = (note and note ~= "") and note or nil, t = time(), sq = ns.VERSION, ctx = ns.Snapshot(p and p.trigger),
    }
    if p and p.shownAt then r.secs = math.floor(GetTime() - p.shownAt) end
    for k, v in pairs(extra or {}) do r[k] = v end
    local res = ModTodoDB.results
    res[#res + 1] = r
    while #res > RESULTS_MAX do table.remove(res, 1) end
    return r
end

-- Find the step's newest journal entry written after the task was queued. Journals are kept by each
-- addon in its SavedVariables ({ t, v, step = "...", ok }); some use `ev` for the step id.
function ns.FindProof(task)
    local p = task.proof
    local db = p and p.sv and _G[p.sv]
    local j = type(db) == "table" and db.journal
    if type(j) ~= "table" then return nil end
    for i = #j, 1, -1 do
        local e = j[i]
        if type(e) == "table" then
            if (e.t or 0) < (task.added or 0) then return nil end
            if e.step == p.step or e.ev == p.step then return e end
        end
    end
end

-- answer: did, passed, but, failed, wrong or bad. "but" is a pass with a note about something nearby that
-- misbehaved: the step itself counts as passed (or, for a task with a proof, as "Did it"). "Did it" (tasks with a proof) and "Passed" (tasks without)
-- never both apply to one task.
-- reason (Bad time only): one of ns.BAD_REASONS' keys, or nil (the X).
function ns.Answer(task, answer, note, reason)
    local s = ns.State(task)
    local ctx = ns.Snapshot()
    if answer == "started" then -- part 1 of a two-part task
        s.started, s.startSession, s.startLogin, s.startChar, s.wrongSig, s.snoozeUntil = time(), ns.session, ns.login, ns.CharKey(), nil, nil
        Record(task, "started", note)
    elseif answer == "did" then
        -- proven now, or claimed until the journal shows it; a journal that says it failed wins
        local e = ns.FindProof(task)
        local proven = (e and e.ok ~= false) and true or false
        s.status = proven and "done" or (e and "failed" or "claimed")
        Record(task, "did", note, { proven = proven, journalFailed = (e and not proven) or nil })
    elseif answer == "passed" then
        s.status = "done"; Record(task, "passed", note)
    elseif answer == "but" then
        local e = task.proof and ns.FindProof(task)
        local proven -- nil without a proof; true or false with one
        if task.proof then proven = (e and e.ok ~= false) and true or false end
        s.status = (not task.proof or proven) and "done" or (e and "failed" or "claimed")
        Record(task, "but", note, { proven = proven, journalFailed = (task.proof and e and not proven) or nil })
    elseif answer == "failed" then
        -- a test whose point is clicking Failed (with a note) passes when you do just that
        local expected = task.expect == "failed" and note ~= nil and note ~= ""
        s.status = expected and "done" or "failed"; Record(task, "failed", note, { expected = expected or nil })
    elseif answer == "wrong" then
        s.wrongSig = ns.Signature(ctx); Record(task, "wrong", note)
    elseif answer == "bad" then
        s.snoozeUntil, s.bad = time() + (ns.IsRare(task) and BAD_PAUSE or SNOOZE_BAD), (s.bad or 0) + 1
        ns.quietUntil = GetTime() + (reason == "external" and EXTERNAL_PAUSE or BAD_PAUSE) -- (popups you ask for don't wait)
        if reason == "short" then ns.shortUntil = GetTime() + SHORT_FOR end
        Record(task, "bad", note, { reason = reason })
    else
        return
    end
    local p = ns.popup
    if p then
        p.answers[task.id] = answer
        if reason then p.reasons[task.id] = reason end
        if answer ~= "bad" then p.answered = p.answered + 1 end
    end
    ns.Log("verbose", task.id .. ": " .. ns.ANSWERS[answer])
    ns.Beacon(task.id .. " " .. answer .. (reason and ("/" .. reason) or "") .. ((note and note ~= "") and (": " .. note) or ""))
    ns.CheckAddonDone(task.addon)
end

-- ---- chat log beacon ----
-- With the chatLog option, your first answer each session turns on the game's own chat log (what
-- /chatlog does), and every answer leaves one "[MTD] ..." line in chat, so tools/chatlog.js on the
-- desktop sees it within minutes instead of at logout. Nothing else in the log is read.
local beaconOn = false
function ns.Beacon(msg)
    if ns.demo or not ns.Opt("chatLog") or not LoggingChat then return end -- the demo tour's answers aren't real
    if not beaconOn then
        beaconOn = true
        if not LoggingChat() then
            LoggingChat(true)
            ns.Print("chat log on, so Claude sees your answers right away. /chatlog turns it off.")
        end
    end
    DEFAULT_CHAT_FRAME:AddMessage("|cff888888[MTD] " .. msg .. "|r")
end

ns.commands.ping = { help = "leave a test line in the chat log", fn = function()
    if not ns.Opt("chatLog") then ns.Print("the chat log option is off (/mtd settings).") return end
    ns.Beacon("ping " .. date("%H:%M:%S") .. " " .. time())
end }

-- When the last of an addon's tests passes (every one done, none failed or waiting for proof), say so,
-- big: it may be ready to ship. Once per addon per Tasks.lua build.
function ns.CheckAddonDone(addon)
    if not addon then return end
    local n = 0
    for _, task in ipairs(ns.Tasks()) do
        if task.addon == addon then
            if ns.State(task).status ~= "done" then return end
            n = n + 1
        end
    end
    if n == 0 then return end
    local key = addon .. "@" .. tostring(ModTodoTasks and ModTodoTasks.generated)
    ModTodoDB.announced = ModTodoDB.announced or {}
    if ModTodoDB.announced[key] then return end
    ModTodoDB.announced[key] = time()
    ns.Print(string.format("|cff55ff55All %d %s tests passed!|r Take a break, then package and ship it. " ..
        "Its session will check the rest of the release checklist first.", n, addon))
    if RaidNotice_AddMessage and RaidWarningFrame then
        RaidNotice_AddMessage(RaidWarningFrame, addon .. ": every test passed. Take a break, then ship it!", { r = 0.3, g = 1, b = 0.4 })
    end
    if ns.Opt("sound") and SOUNDKIT and SOUNDKIT.READY_CHECK then PlaySound(SOUNDKIT.READY_CHECK) end
    ns.allDone = addon -- for the tests
end

-- Every so often, look for proofs of open and claimed tasks. A proof closes the task with no click.
function ns.WatchProofs()
    for _, task in ipairs(ns.Tasks()) do
        local s = task.proof and ns.State(task)
        if s and (s.status == nil or s.status == "claimed") then
            local e = ns.FindProof(task)
            if e then
                local ok = e.ok ~= false
                local was = s.status
                s.status = ok and "done" or "failed"
                Record(task, ok and "did" or "failed", (not ok) and ("journal: " .. tostring(e.info or "failed")) or nil,
                    { auto = true, proven = ok, claimed = was == "claimed" or nil })
                ns.Log("basic", string.format("%s %s: %s by its journal.", task.addon or "?", task.step or task.id,
                    ok and "|cff55ff55confirmed|r" or "|cffff5555failed|r"))
                if ns.PanelRefresh then ns.PanelRefresh() end
                ns.CheckAddonDone(task.addon)
            end
        end
    end
end

-- ---- popups ----
-- Offer the best-fitting batch. filter narrows the tasks (an opened mailbox offers mail tasks only).
-- opts.max caps the batch; opts.quickFirst puts tests of a minute or less ahead of the rest (the login popup).
function ns.Pop(trigger, filter, opts)
    if ns.popup then return false end
    opts = opts or {}
    local ctx = ns.Snapshot(trigger)
    local bucket = ns.Bucket(ctx)
    -- a moment where you've mostly said Bad time waits (popups you ask for, checks and light ones don't)
    local busy, why = false, nil
    if not opts.noLearn and ns.BadNow then busy, why = ns.BadNow(trigger, bucket, ctx) end
    local inner = filter
    if busy then -- only a rare chance is worth it then
        ns.Log("verbose", "not now: you're usually busy then (" .. tostring(why) .. "), rare chances only")
        filter = function(task) return ns.IsRare(task) and (not inner or inner(task)) end
    elseif trigger ~= "manual" and ns.ShortOnTime and ns.ShortOnTime(ctx) then -- short on time: quick tests only
        filter = function(task) return (ns.Minutes(task) <= 1 or ns.IsRare(task)) and (not inner or inner(task)) end
    end
    local list = ns.Candidates(ctx, filter)
    if #list == 0 then return false end
    if opts.quickFirst then
        local quick, rest = {}, {}
        for _, c in ipairs(list) do table.insert(ns.Minutes(c.task) <= 1 and quick or rest, c) end
        for _, c in ipairs(rest) do quick[#quick + 1] = c end
        list = quick
    end
    local picked, rare = {}, false
    for i = 1, math.min(ns.BatchSize(bucket), opts.max or 5, #list) do
        local task = list[i].task
        rare = rare or list[i].rare
        local s = ns.State(task)
        s.shown, s.lastShown = s.shown + 1, time()
        picked[#picked + 1] = task
    end
    ns.popup = { tasks = picked, trigger = trigger, bucket = bucket, shownAt = GetTime(), answered = 0, answers = {}, reasons = {}, ctx = ctx, rare = rare, noLearn = opts.noLearn }
    -- remembered, so a test that asks for a /reload can still be answered after it
    local ids = {}
    for _, task in ipairs(picked) do ids[#ids + 1] = task.id end
    ModTodoDB.openPopup = { ids = ids, at = time() }
    ns.Log("basic", string.format("%d test%s for you (%s).", #picked, #picked == 1 and "" or "s", trigger))
    if ns.ShowPanel then ns.ShowPanel(ns.popup) end
    return true
end

-- Offer one test you picked (the tests window): the same popup, even if it doesn't fit now. Not learned
-- from: you chose the moment.
function ns.OfferTask(task)
    if ns.popup then return false, "a popup is already open" end
    local ok, why = ns.CanInterrupt()
    if not ok and why ~= "just out of combat" then return false, why end
    local ctx = ns.Snapshot("pick")
    local s = ns.State(task)
    s.shown, s.lastShown = s.shown + 1, time()
    ns.popup = { tasks = { task }, trigger = "pick", bucket = ns.Bucket(ctx), shownAt = GetTime(), answered = 0, answers = {}, reasons = {}, ctx = ctx, rare = ns.IsRare(task), noLearn = true }
    ModTodoDB.openPopup = { ids = { task.id }, at = time() }
    ns.Log("basic", "you picked a test: " .. tostring(task.id))
    if ns.ShowPanel then ns.ShowPanel(ns.popup) end
    return true
end

-- The popup closed: all answered, faded or dismissed. Learn from how it went.
function ns.PopupDone()
    local p = ns.popup
    if not p then return end
    ns.popup = nil
    ModTodoDB.openPopup = nil
    if p.noLearn then return end
    if ns.LearnMoment then ns.LearnMoment(p) end
    local quick = (GetTime() - p.shownAt) < 120
    ns.Learn(p.bucket, #p.tasks, p.answered, quick)
end

-- After a /reload (or a quick relog), bring back the popup that was open, minus what's been answered.
function ns.RestorePopup()
    local o = ModTodoDB.openPopup
    ModTodoDB.openPopup = nil
    if type(o) ~= "table" or type(o.ids) ~= "table" or time() - (o.at or 0) > RESTORE_MAX then return false end
    local want = {}
    for _, id in ipairs(o.ids) do want[id] = true end
    return ns.Pop("reload", function(task) return want[task.id] end, { max = #o.ids, noLearn = true })
end

function ns.Counts()
    local c = { open = 0, done = 0, claimed = 0, failed = 0 }
    for _, task in ipairs(ns.Tasks()) do
        local st = ns.State(task).status or "open"
        c[st] = (c[st] or 0) + 1
    end
    return c
end
