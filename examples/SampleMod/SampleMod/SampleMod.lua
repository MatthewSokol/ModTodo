-- Sample Mod: /sample says hello and counts how often you asked. Just enough to test.
SampleModDB = SampleModDB or {}
SLASH_SAMPLEMOD1 = "/sample"
SlashCmdList.SAMPLEMOD = function()
  SampleModDB.count = (SampleModDB.count or 0) + 1
  print("Sample Mod: hello (" .. SampleModDB.count .. ")")
end
