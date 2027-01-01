-- Priorities (/mtd priority): one ranked list of your mods, each with its next step and why it's there. It
-- asks once a day too (from noon, at a quiet moment). Tests are weighted by your order (ns.AddonWeight),
-- and a mod's next step decides which of its tests are offered (ns.QuietCheck).
-- Each day starts from the scores in Tasks.lua (tools/predict.js), corrected by what you moved: a drag or an
-- arrow nudges that mod's score, and the nudge halves every week. Clicking a column sorts the view only, and
-- "Replace my order" copies a sorted view into your order. It opens in your own order.
-- The other tabs of the window are TestsWindow.lua (Testing) and Features.lua (Backlog, Features, Totals).
local _, ns = ...

-- ---- next steps and lists: yours to change ----
-- THE PLACE TO EDIT. These rules are a starting point: you, or your coding agent, can rename them, change
-- when they apply, or add and remove rows to match how you work. A mod gets the first step whose `has` says
-- yes.
--   key      keep it unique; title: what the list shows; color: its text colour; tip: its tooltip
--   has(m)   m.addon, m.title, m.score, m.downloads, m.touched ("YYYY-MM-DD"), m.why, and
--            m.idle      days since it was last worked on (nil: unknown)
--            m.pending   changes wait for a release
--            m.unsure    no board says what waits (tools/predict.js): pending is then a feature that isn't
--                        released, and its old tests are never kept quiet, as they may be that feature's
--            m.page      screenshots or page updates left, in words (nil: none)
--            m.retests, m.failed, m.blockers   open re-tests of a fix, failed tests, open tests that block a release
--            m.tests, m.ideas                  all open tests, and backlog items
--   count(m) optional: a few words after the title
--   old      true: its old tests (ones that block nothing) are offered too. Without it they stay quiet.
-- For example, mods people actually use, before anything else waiting to ship:
--   { key = "popular", title = "Ship first", color = "55ff55", tip = "50 downloads or more, and changes waiting.",
--     has = function(m) return m.pending and (m.downloads or 0) >= 50 end },
ns.COLD_DAYS = 14 -- untouched this long, with nothing waiting: time to freshen it up
local function N(n, what) return string.format("%d %s%s", n, what, n == 1 and "" or "s") end
ns.NEXT_STEPS = {
    { key = "fix", title = "Fix", color = "ff6666", has = function(m) return m.retests + m.failed > 0 end,
        count = function(m) return m.retests > 0 and N(m.retests, "re-test") or N(m.failed, "failed test") end,
        tip = "A test failed, or a fix waits for its re-test. Its re-tests are offered first; its old tests stay quiet." },
    { key = "test", title = "Test to ship", color = "ffd200", has = function(m) return m.blockers > 0 end,
        count = function(m) return N(m.blockers, "test") end,
        tip = "These tests block its next release. Only they are offered; its old tests stay quiet until it ships." },
    { key = "ship", title = "Ship", color = "55ff55", has = function(m) return m.pending end,
        tip = "Changes are waiting, and no test in the queue blocks them." },
    { key = "fresh", title = "Freshen up", color = "77bbff", old = true,
        has = function(m) return (m.idle or ns.COLD_DAYS) >= ns.COLD_DAYS and m.tests + m.ideas > 0 end,
        count = function(m) return (m.ideas > 0 and N(m.ideas, "idea") or "") .. (m.ideas > 0 and m.tests > 0 and ", " or "") .. (m.tests > 0 and N(m.tests, "old test") or "") end,
        tip = "Nothing is waiting and it's been quiet for a while: pick an idea from its backlog, or work off some old tests." },
    { key = "page", title = "Page work", color = "cc99ff", has = function(m) return m.page end, count = function(m) return m.page end,
        tip = "Its code has shipped. Only screenshots or its download page are left, outside normal play." },
    { key = "rest", title = "Nothing now", color = "888888", has = function() return true end,
        tip = "Nothing is waiting, and you worked on it recently." },
}
-- What a right-click on a mod can switch, one or several at once.
ns.MOD_LISTS = {
    { key = "testing", title = "Show in Testing", on = true },
    { key = "backlog", title = "Show in Backlog", on = true },
    { key = "old", title = "Offer its old tests now" }, -- on by itself when its next step says so (old = true)
}

local ASK_HOUR = 12 -- not before noon, local time
local ROW, PAD, TOP = 24, 12, 58
local NUDGE_HALF = 7 * 86400 -- a correction of yours halves in this long
-- { header, width, sort key }; the first click on a column sorts best first, the next reverses it
local COLS = { { "#", 30, "order" }, { "Mod", 234, "title" }, { "Next step", 190, "step" }, { "Score", 56, "score" }, { "Why it's here", 190, "why" } }
local win, rows = nil, {}
local view = { key = "order", desc = false }

local function Today() return date("%Y-%m-%d") end

-- Due today? Only with two or more mods to order, from noon, once.
function ns.PrioDue()
    local p = ModTodoDB.prio
    if p and p.day == Today() then return false end
    if tonumber(date("%H")) < ASK_HOUR then return false end
    return #ns.PrioAddons() >= 2
end

function ns.PriorityShown() return win ~= nil and win:IsShown() end
function ns.PriorityFrame() return win end

-- The task list's entry for a mod (score, downloads, touched, pending, why), or nil without a score.
function ns.Predicted(addon)
    for _, m in ipairs((ModTodoTasks and ModTodoTasks.mods) or {}) do
        if m.addon == addon then return m.score and m or nil end
    end
end

-- ---- what a mod needs next ----
local IN_FLIGHT = { indev = true, dev = true, alpha = true, beta = true }
local function DaysSince(day)
    local y, m, d = tostring(day or ""):match("^(%d+)-(%d+)-(%d+)$")
    if not y then return nil end
    return math.max(0, math.floor((time() - time({ year = tonumber(y), month = tonumber(m), day = tonumber(d), hour = 0 })) / 86400))
end

-- What the rules read, per mod you develop: { addon = m }. Without a mods list (a hand-made Tasks.lua), every
-- mod with tests is yours.
function ns.ModInfo()
    local info = {}
    local function New(a) local m = { addon = a, title = ns.ModTitle(a), tests = 0, blockers = 0, retests = 0, failed = 0, ideas = 0, unsure = true }; info[a] = m; return m end
    local mods = (ModTodoTasks and ModTodoTasks.mods) or {}
    for _, x in ipairs(mods) do
        local m = New(x.addon)
        m.score, m.downloads, m.touched, m.pending, m.why, m.page, m.idle = x.score, x.downloads, x.touched, x.pending, x.why, x.page, DaysSince(x.touched)
        m.unsure = x.pending == nil
    end
    for _, t in ipairs(ns.Tasks()) do
        local a = t.addon or "?"
        local m = info[a] or (#mods == 0 and New(a)) or nil
        if m then
            local s = ns.State(t).status
            if s == "failed" then m.failed = m.failed + 1
            elseif not s then
                m.tests = m.tests + 1
                local b = ns.Blocking(t)
                if b == "bug" then m.retests = m.retests + 1 elseif b then m.blockers = m.blockers + 1 end
            end
        end
    end
    for _, f in ipairs(ns.Features()) do
        local m = info[f.addon] -- without a board: a feature that isn't released is what waits
        if m and m.pending == nil and IN_FLIGHT[f.status] then m.pending = true end
    end
    for _, b in ipairs(ns.Backlog()) do local m = info[b.addon]; if m then m.ideas = m.ideas + 1 end end
    return info
end
function ns.NextStep(m)
    for i, s in ipairs(ns.NEXT_STEPS) do if s.has(m) then return s, i end end
    return { key = "none", title = "-", color = "888888" }, #ns.NEXT_STEPS + 1
end

-- ---- a mod's lists ----
-- Which lists a mod is in: the ones you ticked in game (ModTodoDB.prioGroups), else the ones in groups.json
-- (ModTodoTasks.groups, written by tools/groups.js), else the automatic ones. Your pick in game is dropped
-- once the file says the same; tools/harvest.js lists the ones it doesn't have yet.
--   ModTodoDB.prioGroups = { AddonA = { keys = { "testing" } or nil (automatic), auto = "testing,backlog", t = time() } }
local function Known(keys)
    local out, seen = {}, {}
    for _, k in ipairs(keys or {}) do seen[k] = true end
    for _, g in ipairs(ns.MOD_LISTS) do if seen[g.key] then out[#out + 1] = g.key end end -- in the lists' order
    return #out > 0 and out or nil
end
local function Same(a, b) return table.concat(a or {}, ",") == table.concat(b or {}, ",") end
local function Has(keys, key)
    for _, k in ipairs(keys or {}) do if k == key then return true end end
    return false
end
local function FileLists(addon) return Known(((ModTodoTasks and ModTodoTasks.groups) or {})[addon]) end

-- A mod's lists now, its automatic ones, and whether they were chosen. m: its ns.ModInfo entry (nil: not yours).
function ns.ListsOf(addon, m)
    if m == nil then m = ns.ModInfo()[addon] end
    local auto = {}
    for _, g in ipairs(ns.MOD_LISTS) do
        if g.on or (g.key == "old" and (not m or m.unsure or ns.NextStep(m).old)) then auto[#auto + 1] = g.key end
    end
    local yours, file = ModTodoDB.prioGroups or {}, FileLists(addon)
    local pick = yours[addon]
    local keys = pick and Known(pick.keys)
    if pick and (Same(keys, file) or (pick.keys and not keys)) then yours[addon], pick = nil, nil end -- the file caught up, or the list is gone
    keys = keys or (not pick and file) or nil
    return keys or auto, auto, keys ~= nil
end
-- Your pick for a mod: a list of keys, or nil for automatic.
function ns.SetLists(addon, keys)
    local _, auto = ns.ListsOf(addon)
    keys = Known(keys)
    local file = FileLists(addon)
    ModTodoDB.prioGroups = ModTodoDB.prioGroups or {}
    if Same(keys, file) or (not file and (not keys or Same(keys, auto))) then ModTodoDB.prioGroups[addon] = nil
    else ModTodoDB.prioGroups[addon] = { keys = keys, auto = table.concat(auto, ","), t = time() } end
    local what = keys and table.concat(keys, ", ") or "automatic"
    ns.Log("basic", ns.ModTitle(addon) .. ": lists " .. what)
    ns.Beacon("lists " .. addon .. ": " .. what)
end
-- In or out of one list. A mod always keeps at least one: false if this was its last.
function ns.ToggleList(addon, key)
    local keys, out = ns.ListsOf(addon), {}
    for _, k in ipairs(keys) do if k ~= key then out[#out + 1] = k end end
    if #out == #keys then out[#out + 1] = key elseif #out == 0 then return false end
    ns.SetLists(addon, out)
    return true
end
-- Is a mod in this list? A function to ask about many at once.
function ns.InList(key)
    local info, memo = ns.ModInfo(), {}
    return function(addon)
        if memo[addon] == nil then memo[addon] = Has(ns.ListsOf(addon, info[addon] or false), key) end
        return memo[addon]
    end
end
-- Does a test stay quiet for now? It does when it blocks nothing and its mod has something better to do, or
-- you took the mod out of Testing. Never quiet: a level you or the checklist raised to P2 or higher, a check
-- whose first part is done, and a test queued as a rare chance. You can always click one in the Testing tab.
function ns.QuietCheck()
    local old, testing = ns.InList("old"), ns.InList("testing")
    return function(task)
        if ns.Blocking(task) or task.rare or ns.Level(task, "task") <= 2 or ns.Part(task) == "b" then return false end
        local a = task.addon or "?"
        return not (testing(a) and old(a))
    end
end

-- ---- your order ----
-- Your corrections: ModTodoDB.prioNudge = { AddonA = { by = points, t = time() } }, halving every week.
function ns.Nudge(addon)
    local n = (ModTodoDB.prioNudge or {})[addon]
    if not n then return 0 end
    local by = n.by * 0.5 ^ (math.max(0, time() - n.t) / NUDGE_HALF)
    if math.abs(by) < 1 then ModTodoDB.prioNudge[addon] = nil; return 0 end
    return by
end
local function Corrected(addon)
    local m = ns.Predicted(addon)
    return m and m.score + ns.Nudge(addon) or nil
end

-- Your order rebuilt from a list (the listed mods first, the rest after in their old place).
local function SetOrder(list)
    local p, seen, out = ModTodoDB.prio, {}, {}
    for _, a in ipairs(list) do if not seen[a] then out[#out + 1] = a; seen[a] = true end end
    for _, a in ipairs(p.order or {}) do if not seen[a] then out[#out + 1] = a; seen[a] = true end end
    p.order = out
end

-- The mods the window lists: yours, in your order. Other people's addons are only in the Testing tab.
function ns.PrioMine()
    local info, out = ns.ModInfo(), {}
    for _, a in ipairs(ns.PrioAddons()) do if info[a] then out[#out + 1] = a end end
    return out, info
end

-- The mods as the view shows them: your order, or sorted by a column (ties keep your order).
function ns.PrioView(key, desc)
    local list, info = ns.PrioMine()
    local pos = {}
    for i, a in ipairs(list) do pos[a] = i end
    key = key or view.key
    if desc == nil then desc = view.desc end
    if key == "order" and not desc then return list, info end
    local value = {}
    for _, a in ipairs(list) do
        local m = info[a]
        if key == "order" then value[a] = pos[a]
        elseif key == "title" then value[a] = ns.ModTitle(a):lower()
        elseif key == "step" then value[a] = select(2, ns.NextStep(m))
        elseif key == "why" then value[a] = m.why and m.why:lower() or "~" -- no reason: last
        elseif key == "corrected" then value[a] = Corrected(a) or -1000
        else value[a] = m[key] or -1000 end
    end
    table.sort(list, function(x, y)
        if value[x] ~= value[y] then if desc then return value[x] > value[y] end return value[x] < value[y] end
        return pos[x] < pos[y]
    end)
    return list, info
end

-- Each day's starting point: the scores with your corrections, highest first; mods without a score keep
-- their place after them. Nothing changes without scores.
function ns.ApplyPredicted()
    local list = ns.PrioView("corrected", true)
    if not ns.Predicted(list[1] or "") then return false end
    SetOrder(list)
    return true
end

-- You put a mod at this place: in the order, and as a correction that lands it between its neighbours'
-- scores on the days after. False when it's already there or past an end.
function ns.PlaceMod(addon, to)
    local list, from = ns.PrioMine(), nil
    for i, a in ipairs(list) do if a == addon then from = i end end
    if not from or to == from or to < 1 or to > #list then return false end
    table.insert(list, to, table.remove(list, from))
    SetOrder(list)
    local m = ns.Predicted(addon)
    local above, below = list[to - 1] and Corrected(list[to - 1]), list[to + 1] and Corrected(list[to + 1])
    if m and (above or below) then
        local at = above and below and (above + below) / 2 or (above and above - 1) or below + 1
        ModTodoDB.prioNudge = ModTodoDB.prioNudge or {}
        ModTodoDB.prioNudge[addon] = { by = at - m.score, t = time() }
    end
    return true
end
local function PlaceOf(addon)
    for i, a in ipairs((ns.PrioMine())) do if a == addon then return i end end
end

-- ---- dragging a mod ----
-- Where a drop lands, from how far down the list it is: the number of lines above it.
function ns.PrioDropAt(count, offset) return math.max(0, math.min(count, math.floor(offset / ROW + 0.5))) end
-- Drop a mod below this many of the lines shown (shown: their addons). Dropping takes the place in your order
-- next to the mod it lands by.
function ns.DropMod(addon, shown, line)
    local above, below = shown[line], shown[line + 1]
    if above == addon or below == addon then return false end
    local from = PlaceOf(addon)
    local to = above and PlaceOf(above) + 1 or PlaceOf(below)
    return ns.PlaceMod(addon, to > from and to - 1 or to)
end

local Layout
local function Arrow(parent, up)
    local b = CreateFrame("Button", nil, parent)
    b:SetSize(20, 20)
    local tex = up and "Interface\\Buttons\\UI-ScrollBar-ScrollUpButton-" or "Interface\\Buttons\\UI-ScrollBar-ScrollDownButton-"
    b:SetNormalTexture(tex .. "Up"); b:SetPushedTexture(tex .. "Down"); b:SetDisabledTexture(tex .. "Disabled")
    b:SetHighlightTexture(tex .. "Highlight", "ADD")
    return b
end

-- An arrow moves a mod in your order, so the view goes back to your order to show it.
local function Move(row, delta)
    view.key, view.desc = "order", false
    ns.PlaceMod(row.addon, PlaceOf(row.addon) + delta)
    Layout()
end

-- The drag: a label follows the mouse, a gold line shows where the mod lands, and the list scrolls near its
-- top and bottom edges. Let go outside the window to cancel.
local drag, ghost
local function StopDrag(drop)
    local d = drag
    drag = nil
    if ghost then ghost:Hide() end
    if win and win.marker then win.marker:Hide() end
    if d and drop and d.line and win:IsMouseOver() then
        if ns.DropMod(d.addon, win.lines, d.line) then view.key, view.desc = "order", false end
        Layout()
    end
end
local function DragUpdate(_, elapsed)
    if not drag then return end
    local x, y = GetCursorPosition()
    local ui = UIParent:GetEffectiveScale()
    ghost:ClearAllPoints(); ghost:SetPoint("LEFT", UIParent, "BOTTOMLEFT", x / ui + 14, y / ui)
    y = y / win.content:GetEffectiveScale()
    local top, bottom = win.scroll:GetTop(), win.scroll:GetBottom()
    local by = (y > top - 12 and -1) or (y < bottom + 12 and 1) or 0
    if by ~= 0 then
        win.scroll:SetVerticalScroll(math.max(0, math.min(win.scroll:GetVerticalScrollRange(), win.scroll:GetVerticalScroll() + by * 300 * elapsed)))
    end
    drag.line = ns.PrioDropAt(#win.lines, win.content:GetTop() - math.max(bottom, math.min(top, y)))
    win.marker:SetShown(win:IsMouseOver())
    win.marker:ClearAllPoints(); win.marker:SetPoint("TOPLEFT", 0, 1 - drag.line * ROW)
end
local function StartDrag(row)
    GameTooltip:Hide()
    if not ghost then
        ghost = CreateFrame("Frame", nil, UIParent)
        ghost:SetSize(260, ROW); ghost:SetFrameStrata("TOOLTIP")
        ghost.label = ghost:CreateFontString(nil, "OVERLAY", "GameFontNormal"); ghost.label:SetPoint("LEFT")
        ghost:SetScript("OnUpdate", DragUpdate)
    end
    drag = { addon = row.addon }
    ghost.label:SetText(ns.ModTitle(row.addon))
    ghost:Show()
end

-- Right-click: which lists a mod is in, one or several, or back to the automatic ones.
local listMenu
function ns.ListMenu(addon)
    if not listMenu then listMenu = CreateFrame("Frame", "ModTodoListMenu", UIParent, "UIDropDownMenuTemplate") end
    UIDropDownMenu_Initialize(listMenu, function()
        local keys, _, chosen = ns.ListsOf(addon)
        local function Add(t)
            local info = UIDropDownMenu_CreateInfo()
            for k, v in pairs(t) do info[k] = v end
            UIDropDownMenu_AddButton(info)
        end
        Add({ text = ns.ModTitle(addon), isTitle = true, notCheckable = true })
        for _, g in ipairs(ns.MOD_LISTS) do
            local on = Has(keys, g.key)
            Add({ text = g.title, isNotRadio = true, checked = on, disabled = on and #keys == 1, -- it keeps at least one
                func = function() ns.ToggleList(addon, g.key); Layout() end })
        end
        Add({ text = "Automatic", notCheckable = true, disabled = not chosen, func = function() ns.SetLists(addon, nil); Layout() end })
    end, "MENU")
    ToggleDropDownMenu(1, nil, listMenu, "cursor", 0, 0)
end

local function Row(i)
    local r = rows[i]
    if r then return r end
    r = CreateFrame("Frame", nil, win.content)
    r:SetSize(ns.WIN_W - 2 * PAD - 24, ROW); r:SetPoint("TOPLEFT", 0, -(i - 1) * ROW)
    r.cells, r.x = {}, 0
    for k, c in ipairs(COLS) do
        local fs = r:CreateFontString(nil, "OVERLAY", k == 1 and "GameFontNormal" or "GameFontHighlight")
        fs:SetPoint("LEFT", r.x, 0); fs:SetWidth(c[2] - 6); fs:SetJustifyH("LEFT"); fs:SetWordWrap(false)
        r.cells[k], r.x = fs, r.x + c[2]
    end
    r.urgent = CreateFrame("Button", nil, r, "UIPanelButtonTemplate"); r.urgent:SetSize(62, 20); r.urgent:SetPoint("RIGHT", 0, 0)
    r.down = Arrow(r, false); r.down:SetPoint("RIGHT", r.urgent, "LEFT", -4, 0)
    r.up = Arrow(r, true); r.up:SetPoint("RIGHT", r.down, "LEFT", -2, 0)
    r.up:SetScript("OnClick", function() Move(r, -1) end)
    r.down:SetScript("OnClick", function() Move(r, 1) end)
    r.urgent:SetScript("OnClick", function() ns.SetUrgent(r.addon); Layout() end)
    r:EnableMouse(true)
    r.bg = r:CreateTexture(nil, "BACKGROUND"); r.bg:SetAllPoints(); r.bg:SetColorTexture(1, 1, 1, i % 2 == 0 and 0.06 or 0.02)
    r.glow = r:CreateTexture(nil, "BORDER"); r.glow:SetAllPoints(); r.glow:SetColorTexture(1, 1, 1, 0.07); r.glow:Hide()
    r:RegisterForDrag("LeftButton")
    r:SetScript("OnDragStart", StartDrag)
    r:SetScript("OnDragStop", function() StopDrag(true) end)
    r:SetScript("OnMouseUp", function(self, button) if button == "RightButton" then ns.ListMenu(self.addon) end end)
    r:SetScript("OnEnter", function(self)
        self.glow:Show()
        if not self.tip or drag then return end
        GameTooltip:SetOwner(self, "ANCHOR_RIGHT"); GameTooltip:SetText(self.tip, 1, 1, 1, 1, true); GameTooltip:Show()
    end)
    r:SetScript("OnLeave", function(self) self.glow:Hide(); GameTooltip:Hide() end)
    rows[i] = r
    return r
end

local UP, DOWN = " |TInterface\\ChatFrame\\UI-ChatIcon-ScrollUp-Up:14|t", " |TInterface\\ChatFrame\\UI-ChatIcon-ScrollDown-Up:14|t"
local function Headers()
    for k, b in ipairs(win.heads) do
        local c = COLS[k]
        b.label:SetText(c[1] .. (c[3] == view.key and (view.desc and DOWN or UP) or "")) -- the way values grow down the list
    end
end

local function SameOrder(a, b)
    for i = 1, #a do if a[i] ~= b[i] then return false end end
    return true
end

local function Tip(addon, m, step, chosen)
    local t = { ns.ModTitle(addon), step.title .. ": " .. (step.tip or "") }
    if m.why then t[#t + 1] = "Why it's here: " .. m.why .. "." end
    local facts = {}
    if m.downloads then facts[#facts + 1] = N(m.downloads, "download") end
    if m.touched then facts[#facts + 1] = "last worked on " .. m.touched end
    facts[#facts + 1] = N(m.tests, "open test")
    if m.ideas > 0 then facts[#facts + 1] = N(m.ideas, "backlog item") end
    t[#t + 1] = table.concat(facts, ", ") .. "."
    local by = ns.Nudge(addon)
    if by ~= 0 then t[#t + 1] = string.format("You moved it %s: %+d points now, half that in a week.", by > 0 and "up" or "down", math.floor(by + 0.5)) end
    if chosen then t[#t + 1] = "* You chose its lists (right-click)." end
    return table.concat(t, "\n")
end

Layout = function()
    local p = ModTodoDB.prio
    p.at = time() -- any look at the list counts as having set an order
    local mine = ns.PrioMine()
    local list, info = ns.PrioView()
    local place = {}
    for i, a in ipairs(mine) do place[a] = i end
    Headers()
    for i, addon in ipairs(list) do
        local r, m = Row(i), info[addon]
        local step = ns.NextStep(m)
        local _, _, chosen = ns.ListsOf(addon, m)
        local n = step.count and step.count(m)
        r.addon = addon
        local v = { place[addon] .. ".", ns.ModTitle(addon) .. (chosen and "|cffffd200*|r" or ""),
            "|cff" .. step.color .. step.title .. "|r" .. (n and ("  |cffaaaaaa" .. n .. "|r") or ""),
            m.score and string.format("%.0f", m.score) or "-", "|cffaaaaaa" .. (m.why or "-") .. "|r" }
        for k, fs in ipairs(r.cells) do fs:SetText(v[k]) end
        r.tip = Tip(addon, m, step, chosen)
        r.urgent:SetText(p.urgent == addon and "|cffff5555Urgent|r" or "Urgent")
        if r.up.SetEnabled then r.up:SetEnabled(place[addon] > 1); r.down:SetEnabled(place[addon] < #mine) end
        r:Show()
    end
    for i = #list + 1, #rows do rows[i]:Hide() end
    win.lines = list
    win.empty:SetShown(#list == 0)
    win.apply:SetShown(not SameOrder(list, mine))
    win.content:SetHeight(math.max(1, #list) * ROW)
end

local function Build()
    win = CreateFrame("Frame", "ModTodoPriority", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
    win:SetSize(ns.WIN_W, ns.WIN_H)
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
    tinsert(UISpecialFrames, "ModTodoPriority") -- Esc closes it
    ns.TitleWithLogo(win, "Priorities", PAD, -8)
    local close = CreateFrame("Button", nil, win, "UIPanelCloseButton")
    close:SetPoint("TOPRIGHT", 2, 2)
    win.heads = {}
    local x = PAD
    for k, c in ipairs(COLS) do
        local b = CreateFrame("Button", nil, win)
        b:SetSize(c[2] - 2, 20); b:SetPoint("TOPLEFT", x, -TOP + 24)
        b:SetHighlightTexture("Interface\\QuestFrame\\UI-QuestTitleHighlight", "ADD")
        b.label = b:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
        b.label:SetPoint("LEFT", 0, 0); b.label:SetWidth(c[2] - 4); b.label:SetJustifyH("LEFT"); b.label:SetWordWrap(false)
        b:SetScript("OnClick", function()
            if view.key == c[3] then view.desc = not view.desc else view.key, view.desc = c[3], c[3] == "score" end
            Layout()
        end)
        b:SetScript("OnEnter", function(self)
            GameTooltip:SetOwner(self, "ANCHOR_TOP")
            GameTooltip:SetText(c[3] == "order" and "Your own order: drag a mod or use its arrows. It saves itself." or ("Sort the view by " .. c[1] ..
                "; click again to reverse. Your order changes only when you move a mod or click Replace my order."), 1, 1, 1, 1, true)
            GameTooltip:Show()
        end)
        b:SetScript("OnLeave", function() GameTooltip:Hide() end)
        win.heads[k], x = b, x + c[2]
    end
    win.scroll = CreateFrame("ScrollFrame", "ModTodoPriorityScroll", win, "UIPanelScrollFrameTemplate")
    win.scroll:SetPoint("TOPLEFT", PAD, -TOP); win.scroll:SetPoint("BOTTOMRIGHT", -PAD - 24, 40)
    win.content = CreateFrame("Frame", nil, win.scroll); win.content:SetSize(ns.WIN_W - 2 * PAD - 24, ROW)
    win.scroll:SetScrollChild(win.content)
    win.marker = CreateFrame("Frame", nil, win.content) -- where a dragged mod lands
    win.marker:SetSize(ns.WIN_W - 2 * PAD - 24, 2); win.marker:SetFrameLevel(win.content:GetFrameLevel() + 10); win.marker:Hide()
    win.marker.line = win.marker:CreateTexture(nil, "OVERLAY"); win.marker.line:SetAllPoints(); win.marker.line:SetColorTexture(1, 0.82, 0, 1)
    win:SetScript("OnHide", function() StopDrag(false) end)
    win.empty = win:CreateFontString(nil, "OVERLAY", "GameFontDisable")
    win.empty:SetPoint("TOPLEFT", PAD, -TOP - 4)
    win.empty:SetText("No mods found: run tools/build-tasks.js.")
    local done = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    done:SetSize(80, 22); done:SetPoint("BOTTOMRIGHT", -PAD, 10); done:SetText("Done")
    done:SetScript("OnClick", function() win:Hide() end)
    win.done = done
    local apply = CreateFrame("Button", nil, win, "UIPanelButtonTemplate")
    apply:SetSize(136, 22); apply:SetPoint("RIGHT", done, "LEFT", -6, 0); apply:SetText("Replace my order")
    apply:SetScript("OnClick", function()
        SetOrder((ns.PrioView())); ModTodoDB.prioNudge = nil
        view.key, view.desc = "order", false; Layout()
    end)
    apply:SetScript("OnEnter", function(self)
        GameTooltip:SetOwner(self, "ANCHOR_TOP"); GameTooltip:SetText(ns.PrioApplyTip(), 1, 1, 1, 1, true); GameTooltip:Show()
    end)
    apply:SetScript("OnLeave", function() GameTooltip:Hide() end)
    win.apply = apply
    local hint = win:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    hint:SetPoint("BOTTOMLEFT", PAD, 16)
    hint:SetText("A guess. Drag a mod to correct it. Right-click it to choose its lists.")
    ns.AddTabs(win, function() return "priority" end)
end

-- The button only shows while a column sorts the list: it overwrites your own order, so it says with what.
function ns.PrioApplyTip()
    local by = view.key
    for _, c in ipairs(COLS) do if c[3] == view.key then by = c[1] end end
    return "Your own order becomes the one shown here, sorted by " .. by .. ". Moves you made are lost."
end

function ns.ShowPriority(trigger)
    if not win then Build() end
    local p = ModTodoDB.prio or {}
    ModTodoDB.prio = p
    p.order = p.order or {}
    -- a new day, or a new kind of score, starts from the scores; an order you set today stays
    local scored = ModTodoTasks and ModTodoTasks.scored
    if p.day ~= Today() or p.scored ~= scored then ns.ApplyPredicted() end
    p.day, p.scored = Today(), scored
    view.key, view.desc = "order", false
    Layout()
    win.scroll:SetVerticalScroll(0)
    win:Show()
    ns.Log("basic", "mod priorities (" .. (trigger or "manual") .. ")")
end

ns.On("PLAYER_REGEN_DISABLED", function() if win then win:Hide() end end) -- asked again tomorrow, or /mtd priority

ns.commands.priority = { help = "your mods in priority order, each with its next step", fn = function() ns.ShowPriority("manual") end }

-- for the tests
function ns.PrioViewKey() return view.key .. " " .. (view.desc and "desc" or "asc") end
function ns.PrioHeads() return win and win.heads end
function ns.PrioRows() return rows end
function ns.PrioApply() return win and win.apply end

-- ---- play days: the release bar is 3 days played with a Beta installed ----
-- Per mod and installed version (its TOC Version), the local dates you played with it loaded: counted after
-- 5 minutes in the world, then every 10, so a quick /reload-and-out doesn't count. Dates only, never names.
-- tools/ready.js joins them across clients and accounts.
local Meta = (C_AddOns and C_AddOns.GetAddOnMetadata) or GetAddOnMetadata
local IsLoaded = (C_AddOns and C_AddOns.IsAddOnLoaded) or IsAddOnLoaded
local PLAYED_AFTER, PLAYED_EVERY, KEEP_DAYS, KEEP_VERSIONS = 300, 600, 30, 5

local function Prune(per)
    local vs = {}
    for v, e in pairs(per) do vs[#vs + 1] = { v = v, last = e.days[#e.days] or "" } end
    if #vs <= KEEP_VERSIONS then return end
    table.sort(vs, function(a, b) return a.last > b.last end)
    for i = KEEP_VERSIONS + 1, #vs do per[vs[i].v] = nil end
end

function ns.MarkPlayed()
    if not ModTodoDB then return end
    ModTodoDB.played = ModTodoDB.played or {}
    local today = Today()
    for _, m in ipairs((ModTodoTasks and ModTodoTasks.mods) or {}) do
        local v = IsLoaded(m.addon) and Meta and Meta(m.addon, "Version")
        if v and v ~= "" then
            local per = ModTodoDB.played[m.addon] or {}
            ModTodoDB.played[m.addon] = per
            local e = per[v] or { days = {} }
            per[v] = e
            if e.days[#e.days] ~= today then
                table.insert(e.days, today)
                if #e.days > KEEP_DAYS then table.remove(e.days, 1) end
            end
            Prune(per)
        end
    end
end

local function PlayedTick() ns.MarkPlayed(); C_Timer.After(PLAYED_EVERY, PlayedTick) end
ns.On("PLAYER_LOGIN", function() C_Timer.After(PLAYED_AFTER, PlayedTick) end)
