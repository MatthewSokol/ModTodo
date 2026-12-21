-- The popup: a small panel at the right edge with one row per test and its answers.
-- It never takes keyboard focus unless you click Passed but, Failed or Wrong scenario to write a note, hides in combat,
-- and fades out on its own if you leave it alone.
local _, ns = ...

local W, PAD, BTN_H = 424, 12, 20
local panel, title
local rows = {}
local lastTouch, hiddenByCombat = 0, false

local BUTTONS = {
    { key = "did", label = "Did it", w = 62, tip = "You did it. Mod Todo watches the addon's test journal to confirm it worked." },
    { key = "started", label = "Done", w = 62, tip = "You did part 1. Part 2, checking it, comes first after your next /reload or login (the line above says which). No need to reload for it now." },
    { key = "passed", label = "Passed", w = 62, tip = "You did it, and it worked as described." },
    { key = "but", label = "Passed, but...", w = 90, note = "What else went wrong?",
        tip = "The test itself passed, but something around it misbehaved. Write what (Enter saves, Esc cancels)." },
    { key = "failed", label = "Failed", w = 58, note = "What went wrong?", tip = "It didn't work. Write what happened (Enter saves, Esc cancels)." },
    { key = "wrong", label = "Wrong scenario", w = 108, note = "What's wrong about the timing? (optional)", optional = true,
        tip = "This test doesn't fit who you're playing or where you are. Mod Todo saves what it saw, so the task's tags get fixed, and won't offer it here again." },
    { key = "bad", label = "Bad time", w = 66, menu = true, tip = "Not now: pick why. This test moves down a little and waits an hour, nothing else pops up for 10 minutes, and Mod Todo learns from the reason when you're usually busy (/mtd moments)." },
}
local DONE_TEXT = {
    did = "|cff55ff55Did it|r", passed = "|cff55ff55Passed|r", but = "|cff55ff55Passed|r|cffffcc00, but|r", failed = "|cffff5555Failed|r",
    wrong = "|cffffcc00Wrong scenario|r", bad = "|cffaaaaaaBad time|r", auto = "|cff55ff55Confirmed by its journal|r",
}

local BLOCK_TAG = { bug = "  |cffff5555BUG RE-TEST|r", beta = "  |cffffcc00BLOCKS BETA|r", release = "  |cffffcc00BLOCKS RELEASE|r" }

local function Touch() lastTouch = GetTime() end

-- The title says why it popped up now.
function ns.PanelTitle(trigger, n, rare)
    local s = n == 1 and "" or "s"
    if rare then return string.format("|cffff8800Rare chance:|r %d test%s that need%s right now", n, s, n == 1 and "s" or "") end
    if trigger == "login" then return string.format("Welcome back: %d quick test%s", n, s) end
    if trigger == "timer" then return string.format("Some downtime? %d test%s to try", n, s) end
    if trigger == "check" then return string.format("Ready to check: %d test%s from before", n, s) end
    if trigger == "reload" then return string.format("Picking up where you left off: %d test%s", n, s) end
    if trigger == "manual" then return string.format("%d test%s for right now", n, s) end
    return string.format("While you're here: %d test%s", n, s) -- a window or place a test waited for
end

local function Tip(owner, text)
    owner:SetScript("OnEnter", function(self)
        Touch()
        GameTooltip:SetOwner(self, "ANCHOR_TOP")
        GameTooltip:SetText(text, 1, 1, 1, 1, true)
        GameTooltip:Show()
    end)
    owner:SetScript("OnLeave", function() GameTooltip:Hide() end)
end

local Layout -- forward

local function Close(reason)
    if not panel then return end
    if reason == "dismiss" and ns.popup then -- the X: every test not answered yet counts as "Bad time"
        for _, task in ipairs(ns.popup.tasks) do
            if not ns.popup.answers[task.id] then ns.Answer(task, "bad") end
        end
    end
    if CloseDropDownMenus then CloseDropDownMenus() end
    panel:Hide()
    GameTooltip:Hide()
    hiddenByCombat = false
    ns.PopupDone()
end

local function AllAnswered()
    local p = ns.popup
    if not p then return false end
    for _, task in ipairs(p.tasks) do if not p.answers[task.id] then return false end end
    return true
end

local function AfterAnswer()
    Layout()
    if AllAnswered() then C_Timer.After(1.2, function() if ns.popup and AllAnswered() then Close("done") end end) end
end

local function Submit(row, key, note, reason)
    Touch()
    row.edit:ClearFocus()
    row.edit:Hide()
    row.pending = nil
    ns.Answer(row.task, key, note, reason)
    AfterAnswer()
end

-- Bad time's reasons: a dropdown menu under the button. One click answers; Other... asks for a note.
local menu
local function OpenNote(r, pending)
    r.pending = pending
    r.edit:SetText("")
    r.edit.hint:SetText(pending.note)
    r.edit:Show()
    r.edit:SetFocus()
    Layout()
end
local function ShowReasons(r, anchor)
    if not menu then
        menu = CreateFrame("Frame", "ModTodoBadTimeMenu", UIParent, "UIDropDownMenuTemplate")
        UIDropDownMenu_Initialize(menu, function()
            for _, reason in ipairs(ns.BAD_REASONS) do
                local info = UIDropDownMenu_CreateInfo()
                info.text, info.notCheckable = reason.label, true
                info.tooltipTitle, info.tooltipText, info.tooltipOnButton = reason.label, reason.tip, true
                info.func = function()
                    Touch()
                    local row = menu.row
                    if not row or not row.task then return end
                    if reason.note then OpenNote(row, { key = "bad", reason = reason.key, note = reason.note })
                    else Submit(row, "bad", nil, reason.key) end
                end
                UIDropDownMenu_AddButton(info)
            end
        end, "MENU")
    end
    menu.row = r
    ToggleDropDownMenu(1, nil, menu, anchor, 0, 0)
end
ns.PanelBadReasons = ShowReasons -- for the tests

local function MakeRow(i)
    local r = CreateFrame("Frame", nil, panel)
    r:SetWidth(W - 2 * PAD)
    r.head = r:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
    r.head:SetPoint("TOPLEFT", 0, 0)
    r.text = r:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
    r.text:SetPoint("TOPLEFT", r.head, "BOTTOMLEFT", 0, -2)
    r.text:SetWidth(W - 2 * PAD)
    r.text:SetJustifyH("LEFT")
    r.needs = r:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    r.needs:SetPoint("TOPLEFT", r.text, "BOTTOMLEFT", 0, -2)
    r.needs:SetWidth(W - 2 * PAD)
    r.needs:SetJustifyH("LEFT")
    r.done = r:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    r.done:SetPoint("TOPRIGHT", 0, 0)
    -- its priority level: click for a dropdown to change it (kept, and reported to the mod's session)
    r.level = CreateFrame("Button", nil, r)
    r.level:SetSize(34, 14)
    r.level:SetPoint("TOPRIGHT", 0, 1)
    r.level.text = r.level:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
    r.level.text:SetPoint("RIGHT", 0, 0)
    r.level:SetScript("OnClick", function(self)
        Touch()
        if r.task then ns.LevelMenu(self, r.task, "task", function() Layout() end) end
    end)
    Tip(r.level, "Priority level (P0 fire, P1 blocker, P2 required, P3 nice to have, P4 if it fits, P5+ simmering). Click to change it: the mod's session writes it into its checklist.")
    r.buttons = {}
    local x = 0
    for _, b in ipairs(BUTTONS) do
        local btn = CreateFrame("Button", nil, r, "UIPanelButtonTemplate")
        btn:SetSize(b.w, BTN_H)
        btn:SetText(b.label)
        btn.def, btn.x = b, x
        Tip(btn, b.tip)
        btn:SetScript("OnClick", function()
            Touch()
            if b.menu then
                ShowReasons(r, btn)
            elseif b.note then
                OpenNote(r, b)
            else
                Submit(r, b.key)
            end
        end)
        r.buttons[b.key] = btn
        if b.key ~= "did" and b.key ~= "started" then x = x + b.w + 4 end -- "Did it", "Done" and "Passed" share a spot
    end
    local e = CreateFrame("EditBox", nil, r, "InputBoxTemplate")
    e:SetAutoFocus(false)
    e:SetHeight(20)
    e:SetWidth(W - 2 * PAD - 8)
    e:SetMaxLetters(240)
    e.hint = e:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    e.hint:SetPoint("BOTTOMLEFT", e, "TOPLEFT", -4, 1)
    e:SetScript("OnEnterPressed", function(self)
        local note = strtrim(self:GetText() or "")
        if note == "" and not r.pending.optional then return end
        Submit(r, r.pending.key, note, r.pending.reason)
    end)
    e:SetScript("OnEscapePressed", function(self) self:ClearFocus(); self:Hide(); r.pending = nil; Layout() end)
    e:SetScript("OnTextChanged", Touch)
    e:Hide()
    r.edit = e
    rows[i] = r
    return r
end

function Layout()
    local p = ns.popup
    if not panel or not p then return end
    local open = 0
    local y = -34
    for i, task in ipairs(p.tasks) do
        local r = rows[i] or MakeRow(i)
        r.task = task
        r:ClearAllPoints()
        r:SetPoint("TOPLEFT", PAD, y)
        r:Show()
        local answer = p.answers[task.id]
        local part = ns.Part(task)
        r.head:SetText((task.addon or "?") .. " " .. (task.step or task.id)
            .. (part == "a" and "  |cffffcc00SETUP|r (1 of 2)" or part == "b" and "  |cff66ccffVALIDATION|r (2 of 2)" or "")
            .. "  |cffaaaaaa" .. ns.MinutesText(ns.Minutes(task)) .. "|r"
            .. (ns.IsRare(task) and "  |cffff8800RARE CHANCE|r" or "")
            .. (BLOCK_TAG[ns.Blocking(task) or ""] or ""))
        r.text:SetText(ns.TaskText(task) or "")
        local h = 12 + 2 + r.text:GetStringHeight()
        if answer then
            local shown = (answer == "failed" and ns.State(task).status == "done") and "passed" or answer -- an expected Failed
            if shown == "started" then
                shown = "|cff55ff55Done|r|cffaaaaaa, check: " .. ns.WaitText(task) .. "|r"
            end
            r.done:SetText(DONE_TEXT[shown] or shown)
            r.level:Hide()
            r.needs:Hide(); r.edit:Hide()
            for _, b in pairs(r.buttons) do b:Hide() end
            r.text:SetAlpha(0.5)
        else
            open = open + 1
            r.done:SetText("")
            r.level.text:SetText(ns.LevelText(ns.Level(task, "task")) .. " v")
            r.level:Show()
            r.text:SetAlpha(1)
            local needs = ns.DescribeNeeds(task)
            local auto = task.proof ~= nil and part ~= "a" -- the journal proves the check, part 2
            r.needs:SetText((ns.IsRare(task) and "|cffff8800This scenario rarely comes up: please try it now.|r " or "")
                .. (needs ~= "" and ("needs " .. needs) or "any time") .. (auto and "  -  confirms itself" or "")
                .. (part == "a" and ("  -  then check: " .. ns.WaitText(task)) or ""))
            r.needs:Show()
            h = h + 2 + math.max(12, r.needs:GetStringHeight()) + 6
            r.buttons.but:SetText(auto and "Did it, but..." or "Passed, but...")
            for key, b in pairs(r.buttons) do
                local show = true
                if key == "did" then show = auto
                elseif key == "passed" then show = not auto and part ~= "a"
                elseif key == "but" then show = part ~= "a"
                elseif key == "started" then show = part == "a" end
                b:SetShown(show)
                b:ClearAllPoints()
                b:SetPoint("TOPLEFT", r, "TOPLEFT", b.x, -h)
            end
            h = h + BTN_H
            if r.edit:IsShown() then
                r.edit:ClearAllPoints()
                r.edit:SetPoint("TOPLEFT", r, "TOPLEFT", 6, -(h + 16))
                h = h + 16 + 22
            end
        end
        r:SetHeight(h)
        y = y - h - 12
    end
    for i = #p.tasks + 1, #rows do rows[i]:Hide() end
    local mins = 0
    for _, task in ipairs(p.tasks) do if not p.answers[task.id] then mins = mins + ns.Minutes(task) end end
    title:SetText(open == 0 and "Mod Todo: all done, thanks!" or (ns.PanelTitle(p.trigger, open, p.rare) .. "  |cffaaaaaa" .. ns.MinutesText(mins) .. "|r"))
    panel:SetHeight(-y + PAD - 6)
end

local function Build()
    panel = CreateFrame("Frame", "ModTodoPanel", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
    panel:SetWidth(W)
    panel:SetFrameStrata("MEDIUM")
    panel:SetClampedToScreen(true)
    panel:SetMovable(true)
    panel:EnableMouse(true)
    panel:RegisterForDrag("LeftButton")
    panel:SetScript("OnDragStart", panel.StartMoving)
    panel:SetScript("OnDragStop", function(self)
        self:StopMovingOrSizing()
        local point, _, rel, x, y = self:GetPoint()
        ModTodoDB.pos = { point, rel, x, y }
    end)
    panel:SetBackdrop({
        bgFile = "Interface\\Buttons\\WHITE8x8", edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border",
        edgeSize = 14, insets = { left = 4, right = 4, top = 4, bottom = 4 },
    })
    panel:SetBackdropColor(0.05, 0.06, 0.08, 0.92)
    panel:SetBackdropBorderColor(0.55, 0.6, 0.7, 1)
    local pos = ModTodoDB.pos
    if pos then panel:SetPoint(pos[1], UIParent, pos[2], pos[3], pos[4]) else panel:SetPoint("RIGHT", UIParent, "RIGHT", -40, 80) end

    local icon = panel:CreateTexture(nil, "ARTWORK")
    icon:SetTexture("Interface\\AddOns\\ModTodo\\Icon")
    icon:SetSize(18, 18)
    icon:SetPoint("TOPLEFT", PAD, -9)
    title = panel:CreateFontString(nil, "OVERLAY", "GameFontNormal")
    title:SetPoint("LEFT", icon, "RIGHT", 6, 0)
    local close = CreateFrame("Button", nil, panel, "UIPanelCloseButton")
    close:SetPoint("TOPRIGHT", 2, 2)
    close:SetScript("OnClick", function() Close("dismiss") end)
    panel.close = close
    Tip(close, "Not now: every test left here counts as Bad time.")
    panel:SetScript("OnEnter", Touch)

    -- An untouched panel fades out; nothing is recorded, and the batch size learns you were busy.
    local acc = 0
    panel:SetScript("OnUpdate", function(_, elapsed)
        acc = acc + elapsed
        if acc < 1 then return end
        acc = 0
        for _, r in ipairs(rows) do if r.edit:HasFocus() then Touch() end end
        if GetTime() - lastTouch > ns.Opt("fadeMin") * 60 then Close("fade") end
    end)
end

function ns.ShowPanel(popup)
    if not panel then Build() end
    for _, r in ipairs(rows) do r.edit:Hide(); r.pending = nil end
    Touch()
    hiddenByCombat = false
    Layout()
    panel:Show()
    if ns.Opt("sound") then PlaySound(SOUNDKIT.IG_QUEST_LIST_OPEN or 875) end
end

-- A task closed by its journal while the panel is up shows as confirmed.
function ns.PanelRefresh()
    local p = ns.popup
    if not p then return end
    for _, task in ipairs(p.tasks) do
        if not p.answers[task.id] and ns.State(task).status then p.answers[task.id] = "auto"; p.answered = p.answered + 1 end
    end
    if panel and panel:IsShown() then AfterAnswer() end
end

-- Combat hides the panel; it comes back once things are quiet again.
ns.On("PLAYER_REGEN_DISABLED", function()
    if panel and panel:IsShown() then
        for _, r in ipairs(rows) do r.edit:ClearFocus() end
        panel:Hide()
        hiddenByCombat = true
    end
end)
-- Called by the scheduler's tick while a popup is open.
function ns.PanelResume()
    if hiddenByCombat and ns.popup and ns.CanInterrupt() then hiddenByCombat = false; Touch(); panel:Show() end
end

function ns.PanelShown() return panel ~= nil and panel:IsShown() end
function ns.PanelFrame() return panel end
function ns.ClosePanel() if panel and panel:IsShown() then Close("demo") end end -- the demo tour moving on
ns.panelRows = rows -- for the tests
function ns.PanelTitleText() return title and title:GetText() end
