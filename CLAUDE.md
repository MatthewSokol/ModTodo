# SideQuest

Private WoW addon (Forever 16001 and Classic Era 11509): an in-game to-do list of tests for the user's other addons, offered at natural moments. The addon lives in `SideQuest/`; `README.md` documents it. **Private:** never publish it to CurseForge, Wago or WoWInterface; zips go only to the user's helpers.

## Workflow

Follow the `wow-mod-dev` skill after every edit. Pipeline: `.devroutine/pipeline.json`, run with the dev-routine skill. Self-tests: `/sq test`. Chat logging: `/sq log basic` (the user's default).

## Non-intrusive by design (keep it that way)

- Never pop up in combat, within 20 s of combat, while dead, on a taxi, in a cutscene or while the chat edit box is open. Hide on combat start.
- Never ask the user to `/reload` for new tasks: `Tasks.lua` is picked up at the next natural login or reload. Tasks that need a reload (`needs.reload`) are offered only while resting.
- The panel never takes keyboard focus unless the user clicks Failed or Wrong scenario to write a note.

## Data flow

- `tools/queue.js` (any addon's session) adds, lists and removes tasks in the shared queue (`%LOCALAPPDATA%\wow-mod-dev\sidequest\queue.json`, or `SIDEQUEST_DATA`).
- `tools/build-tasks.js` writes `SideQuest/Tasks.lua` (git-ignored) and copies it into every installed SideQuest folder. Safe while the game runs.
- `tools/harvest.js` reads `SideQuestDB` from SavedVariables (written at logout or reload) and prints results per addon. Read-only, safe any time.
- Privacy: results hold zone, class and level, never character, realm or player names. Don't add any.
