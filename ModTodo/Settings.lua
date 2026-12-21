-- Settings window (/mtd settings or /mtd options) and the export window (/mtd export).
local _, ns = ...

BINDING_HEADER_MODTODO = "Mod Todo"
BINDING_NAME_MODTODO_NOW = "Show tests that fit right now"

local frame
local refreshers = {}

local function ChoiceDropDown(name, parent, width, choices, cur, set)
    local dd = CreateFrame("Frame", name, parent, "UIDropDownMenuTemplate")
    UIDropDownMenu_SetWidth(dd, width)
    UIDropDownMenu_Initialize(dd, function(_, level)
        for _, c in ipairs(choices()) do
            local info = UIDropDownMenu_CreateInfo()
            info.text, info.arg1, info.checked = c.text, c.value, cur() == c.value
            info.tooltipTitle, info.tooltipText, info.tooltipOnButton = c.text, c.tip, true
            info.func = function(_, v) set(v); CloseDropDownMenus(); for _, r in ipairs(refreshers) do r() end end
            UIDropDownMenu_AddButton(info, level)
        end
    end)
    refreshers[#refreshers + 1] = function()
        for _, c in ipairs(choices()) do if c.value == cur() then UIDropDownMenu_SetText(dd, c.text) end end
    end
    return dd
end

local GAPS = {
    { value = "30-60", text = "30 to 60 minutes", tip = "Often: good for long test sessions." },
    { value = "50-70", text = "About an hour", tip = "The default: a short test break every hour or so." },
    { value = "60-120", text = "1 to 2 hours", tip = "A test break now and then." },
    { value = "90-180", text = "1.5 to 3 hours", tip = "Rarely." },
    { value = "120-240", text = "2 to 4 hours", tip = "Very rarely. Opened windows and places still offer their tests." },
}

local function Build()
    frame = CreateFrame("Frame", "ModTodoSettings", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
    frame:SetSize(400, 400)
    frame:SetPoint("CENTER")
    frame:SetFrameStrata("DIALOG")
    frame:SetMovable(true)
    frame:EnableMouse(true)
    frame:RegisterForDrag("LeftButton")
    frame:SetScript("OnDragStart", frame.StartMoving)
    frame:SetScript("OnDragStop", frame.StopMovingOrSizing)
    frame:SetClampedToScreen(true)
    frame:SetBackdrop({
        bgFile = "Interface\\Buttons\\WHITE8x8", edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border",
        edgeSize = 14, insets = { left = 4, right = 4, top = 4, bottom = 4 },
    })
    frame:SetBackdropColor(0.05, 0.05, 0.05, 0.97)
    frame:SetBackdropBorderColor(0.7, 0.7, 0.7, 1)
    tinsert(UISpecialFrames, "ModTodoSettings") -- Esc closes it
    local close = CreateFrame("Button", nil, frame, "UIPanelCloseButton")
    close:SetPoint("TOPRIGHT", 0, 0)
    local title = frame:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
    title:SetPoint("TOPLEFT", 16, -14)
    title:SetText("Mod Todo settings")

    local y = -48
    local function Label(text)
        local fs = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
        fs:SetPoint("TOPLEFT", 18, y)
        fs:SetText(text)
        return fs
    end
    local function Check(key, text, tip)
        local cb = CreateFrame("CheckButton", nil, frame, "UICheckButtonTemplate")
        cb:SetSize(24, 24)
        cb:SetPoint("TOPLEFT", 14, y + 5)
        if cb.Text then cb.Text:SetText("") end
        local fs = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
        fs:SetPoint("LEFT", cb, "RIGHT", 4, 0)
        fs:SetText(text)
        cb:SetScript("OnClick", function(self) ns.SetOpt(key, self:GetChecked() and true or false); for _, r in ipairs(refreshers) do r() end end)
        cb:SetScript("OnEnter", function(self)
            GameTooltip:SetOwner(self, "ANCHOR_RIGHT"); GameTooltip:SetText(tip, 1, 1, 1, 1, true); GameTooltip:Show()
        end)
        cb:SetScript("OnLeave", function() GameTooltip:Hide() end)
        refreshers[#refreshers + 1] = function() cb:SetChecked(ns.Opt(key)) end
        y = y - 30
    end
    local function Drop(text, name, choices, cur, set)
        Label(text)
        local dd = ChoiceDropDown(name, frame, 150, choices, cur, set)
        dd:SetPoint("TOPLEFT", 200, y + 8)
        y = y - 34
    end

    Drop("Tests per popup", "ModTodoPerPopup", function()
        local t = {}
        for n = 1, 5 do t[n] = { value = n, text = tostring(n), tip = "Start from " .. n .. " per popup. Changing this resets what Mod Todo learned." } end
        return t
    end, function() return ns.Opt("perPopup") end, function(v) ns.SetOpt("perPopup", v); wipe(ModTodoDB.learn) end)

    Check("learn", "Learn how many I get through", "Adjust the number per popup, separately for cities, the open world and instances, from how many tests you answer. Bad time and ignored popups lower it; answering them all quickly raises it, up to 5.")
    local learned = Label("")
    learned:SetFontObject("GameFontDisableSmall")
    learned:SetPoint("TOPLEFT", 44, y + 10)
    local reset = CreateFrame("Button", nil, frame, "UIPanelButtonTemplate")
    reset:SetSize(110, 20)
    reset:SetPoint("TOPRIGHT", -18, y + 14)
    reset:SetText("Reset learning")
    reset:SetScript("OnClick", function() wipe(ModTodoDB.learn); for _, r in ipairs(refreshers) do r() end end)
    refreshers[#refreshers + 1] = function()
        learned:SetText(string.format("Now: city %d, open world %d, instance %d",
            ns.BatchSize("rest"), ns.BatchSize("field"), ns.BatchSize("instance")))
    end
    y = y - 16

    Drop("Time between popups", "ModTodoGap", function() return GAPS end,
        function() return ns.Opt("gapMin") .. "-" .. ns.Opt("gapMax") end,
        function(v) local lo, hi = v:match("(%d+)-(%d+)"); ns.SetOpt("gapMin", tonumber(lo)); ns.SetOpt("gapMax", tonumber(hi)) end)
    Drop("Untouched popup fades after", "ModTodoFade", function()
        local t = {}
        for _, m in ipairs({ 1, 3, 5, 10 }) do t[#t + 1] = { value = m, text = m .. " min", tip = "Hide an untouched popup after " .. m .. " min. Nothing is recorded." } end
        return t
    end, function() return ns.Opt("fadeMin") end, function(v) ns.SetOpt("fadeMin", v) end)

    Check("loginTests", "One or two quick tests when I log in", "When you log on to a character (not on /reload), offer up to two quick tests once you've settled in, then fall into the timed rhythm.")
    Check("loginFeatures", "Show my mods' features when I log in", "When you log on to a character (not on /reload), once you've settled in: your public mods' features that aren't released yet, and a Totals tab. Also /mtd features.")
    Check("opportunities", "Offer tests when the moment comes", "When you open a mailbox, the auction house, a vendor, the bank or a trainer, or reach a zone or instance a test waits for, offer those tests right away instead of waiting for the timer.")
    Check("sound", "Play a sound when tests pop up", "A quiet page-turn sound.")
    Check("dailyPrio", "Ask me daily which mods ship next", "Once a day, from noon and at a quiet moment, a small list of your mods to order with arrows, one marked Urgent. Their tests come first. Also /mtd priority.")
    Check("chatLog", "Turn on the chat log when I answer", "Your first answer each session turns on the game's chat log (like /chatlog), and each answer leaves one [MTD] line in chat, so Claude sees it within minutes. Claude reads only those lines. /chatlog turns it off.")
    local prio = CreateFrame("Button", nil, frame, "UIPanelButtonTemplate")
    prio:SetSize(140, 22)
    prio:SetPoint("TOPLEFT", 18, y)
    prio:SetText("Order my mods...")
    prio:SetScript("OnClick", function() ns.ShowPriority("settings") end)
    local feats = CreateFrame("Button", nil, frame, "UIPanelButtonTemplate")
    feats:SetSize(140, 22)
    feats:SetPoint("LEFT", prio, "RIGHT", 8, 0)
    feats:SetText("My mods' features...")
    feats:SetScript("OnClick", function() ns.ShowFeatures("settings") end)
    y = y - 32

    Drop("Chat logging", "ModTodoLog", function()
        local t = {
            { value = "off", text = "Off", tip = "Only results, warnings and replies to your commands." },
            { value = "basic", text = "Basic", tip = "Also a line when tests pop up or a journal confirms one." },
        }
        if ns.IsDevBuild() then t[3] = { value = "verbose", text = "Verbose", tip = "Also every answer, for debugging." } end
        return t
    end, ns.ChatLevel, function(v) ModTodoDB.chatLog = v end)

    frame:SetHeight(-y + 20)
    frame:Hide() -- new frames start shown; the command below toggles it open
    frame:SetScript("OnShow", function() for _, r in ipairs(refreshers) do r() end end)
end

function ns.SettingsFrame() return frame end
ns.commands.settings = { help = "settings (also /mtd options)", fn = function()
    if not frame then Build() end
    if frame:IsShown() then frame:Hide() else frame:Show() end
end }

-- ---- export: results as text, for helpers without the tools ----
local exportFrame
function ns.ExportText()
    local lines = { "Mod Todo export " .. ns.VERSION .. " " .. date("%Y-%m-%d %H:%M") }
    for _, r in ipairs(ModTodoDB.results) do
        local c = r.ctx or {}
        lines[#lines + 1] = table.concat({
            date("%Y-%m-%d %H:%M", r.t), r.addon or "?", r.step or r.id or "?", r.answer .. (r.auto and " (auto)" or ""),
            (r.proven == false and "unproven") or "", (c.class or "") .. " " .. tostring(c.level or ""), c.instance and ns.Bucket(c) or "",
            c.zone or "", c.frames or "", ((r.note or ""):gsub("[\r\n\t\124]", " ")),
        }, " ; ")
    end
    return table.concat(lines, "\n")
end

ns.commands.export = { help = "your results as text to copy", fn = function()
    if not exportFrame then
        exportFrame = CreateFrame("Frame", "ModTodoExport", UIParent, BackdropTemplateMixin and "BackdropTemplate" or nil)
        exportFrame:SetSize(560, 340)
        exportFrame:SetPoint("CENTER")
        exportFrame:SetFrameStrata("DIALOG")
        exportFrame:SetBackdrop({ bgFile = "Interface\\Buttons\\WHITE8x8", edgeFile = "Interface\\Tooltips\\UI-Tooltip-Border", edgeSize = 14, insets = { left = 4, right = 4, top = 4, bottom = 4 } })
        exportFrame:SetBackdropColor(0.05, 0.05, 0.05, 0.97)
        tinsert(UISpecialFrames, "ModTodoExport")
        local close = CreateFrame("Button", nil, exportFrame, "UIPanelCloseButton")
        close:SetPoint("TOPRIGHT", 0, 0)
        local hint = exportFrame:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
        hint:SetPoint("TOPLEFT", 14, -12)
        hint:SetText("Ctrl+A, Ctrl+C, then paste it to whoever asked you to test.")
        local scroll = CreateFrame("ScrollFrame", "ModTodoExportScroll", exportFrame, "UIPanelScrollFrameTemplate")
        scroll:SetPoint("TOPLEFT", 12, -34)
        scroll:SetPoint("BOTTOMRIGHT", -30, 12)
        local box = CreateFrame("EditBox", nil, scroll)
        box:SetMultiLine(true)
        box:SetFontObject("ChatFontNormal")
        box:SetWidth(500)
        box:SetAutoFocus(false)
        box:SetScript("OnEscapePressed", function() exportFrame:Hide() end)
        scroll:SetScrollChild(box)
        exportFrame.box = box
    end
    exportFrame.box:SetText(ns.ExportText())
    exportFrame:Show()
    exportFrame.box:SetFocus()
    exportFrame.box:HighlightText()
end }
