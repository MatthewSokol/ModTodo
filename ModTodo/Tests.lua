-- Self-tests: /mtd test. Read-only and quick: they never pop up, answer tasks or change saved data.
local _, ns = ...

local tests = {}
local function T(name, fn) tests[#tests + 1] = { name = name, fn = fn } end
local function eq(a, b, what) if a ~= b then error((what or "value") .. ": got " .. tostring(a) .. ", want " .. tostring(b), 0) end end

T("whatsnew.table", function()
    local prev
    for i, e in ipairs(ns.WhatsNew) do
        eq(tostring(e.v):match("^%d+%.%d+%.%d+$") ~= nil, true, "entry " .. i .. " version " .. tostring(e.v))
        if prev then eq(ns.VersionNewer(prev, e.v), true, prev .. " before " .. e.v) end
        eq(#e >= 1 and #e <= 3, true, e.v .. " has 1 to 3 lines")
        for _, l in ipairs(e) do eq(#l <= 90, true, e.v .. " line under 90: " .. l) end
        prev = e.v
    end
    -- a release build's newest entry isn't newer than itself (a dev build's coming version may be)
    if not ns.IsDevBuild() and ns.WhatsNew[1] then eq(ns.VersionNewer(ns.WhatsNew[1].v, ns.VERSION), false, "newest entry vs " .. ns.VERSION) end
end)

T("demo.guard", function()
    eq(ns.demo, nil, "the self-tests run outside the demo")
    eq(type(ns.commands.demo), "table", "/mtd demo exists")
end)

T("log.devbuild", function()
    for v, dev in pairs({ ["1.2.0"] = false, ["v1.2.0"] = false, ["v1.2.0-3-gabc1234"] = true, ["abc1234"] = true,
        ["candidate/v1.2.0"] = true, ["dev"] = true, [""] = true, ["@project-version@"] = true, ["v1.2.0-dirty"] = true }) do
        eq(ns.IsDevBuild(v), dev, "IsDevBuild(" .. v .. ")")
    end
end)

local function ctx(over)
    local c = { class = "MAGE", level = 40, faction = "Alliance", zone = "Stormwind City", subzone = "Trade District",
        mapID = 1453, rest = true, instance = "none", group = "solo", mounted = false, frames = "" }
    for k, v in pairs(over or {}) do c[k] = v end
    return c
end

T("fits.class", function()
    eq((ns.Fits({ needs = { class = "MAGE" } }, ctx())), true, "mage fits")
    eq((ns.Fits({ needs = { class = "PRIEST,MAGE" } }, ctx())), true, "list fits")
    local fits, _, why = ns.Fits({ needs = { class = "WARRIOR" } }, ctx())
    eq(fits, false, "warrior doesn't fit"); eq(why, "class", "reason")
end)

T("fits.level", function()
    eq((ns.Fits({ needs = { level = "30" } }, ctx())), true, "min")
    eq((ns.Fits({ needs = { level = "10-30" } }, ctx())), false, "range")
    eq((ns.Fits({ needs = { level = "40-60" } }, ctx())), true, "range edge")
end)

T("fits.places", function()
    eq((ns.Fits({ needs = { reload = true } }, ctx())), true, "reload while resting")
    eq((ns.Fits({ needs = { reload = true } }, ctx({ rest = false }))), false, "no reload in the wild")
    eq((ns.Fits({ needs = { wild = true } }, ctx({ rest = false }))), true, "wild")
    eq((ns.Fits({ needs = { wild = true } }, ctx({ rest = false, instance = "raid" }))), false, "a raid isn't the wild")
    eq((ns.Fits({ needs = { instance = "raid" } }, ctx({ instance = "raid" }))), true, "raid")
    eq((ns.Fits({ needs = { instance = "any" } }, ctx())), false, "any instance, outside")
    eq((ns.Fits({ needs = { zone = "stormwind" } }, ctx())), true, "zone substring")
    eq((ns.Fits({ needs = { zone = "1453" } }, ctx({ zone = "x" }))), true, "zone map id")
end)

T("fits.rank", function()
    local _, plain = ns.Fits({ needs = {} }, ctx())
    local _, mage = ns.Fits({ needs = { class = "MAGE" } }, ctx())
    local _, zone = ns.Fits({ needs = { zone = "Stormwind" } }, ctx())
    eq(mage > plain, true, "class ranks above nothing"); eq(zone > mage, true, "zone ranks above class")
    eq((ns.Fits({ needs = { bogus = 1 } }, ctx())), false, "unknown needs never fit")
end)

T("context.snapshot", function()
    local s = ns.Snapshot("test")
    eq(type(s.class), "string", "class"); eq(type(s.rest), "boolean", "rest"); eq(s.trigger, "test", "trigger")
    eq(s.name, nil, "no names")
    eq(ns.Bucket(ctx({ instance = "party" })), "instance", "bucket")
end)

T("client.events", function()
    -- guild bank windows don't exist on every client; anything else skipped is a real problem
    for _, e in ipairs(ns.skippedEvents) do
        if not e:find("^GUILDBANK") then error("event not on this client: " .. e, 0) end
    end
end)

ns.tests = tests
function ns.RunTests(quiet)
    local passed = 0
    for _, t in ipairs(tests) do
        local ok, err = pcall(t.fn)
        if ok then passed = passed + 1 elseif not quiet then ns.Print("|cffff5555FAIL|r " .. t.name .. ": " .. tostring(err)) end
    end
    return passed, #tests
end

ns.commands.test = { help = "run the self-tests", fn = function()
    local passed, total = ns.RunTests()
    ns.Print(string.format("self-tests: %d/%d passed", passed, total))
end }
