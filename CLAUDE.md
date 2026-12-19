# Mod Todo

Private WoW addon (Forever 16001 and Classic Era 11509): an in-game to-do list of tests for the user's other addons, offered at natural moments. The addon lives in `ModTodo/`; `README.md` documents it. **Private:** never publish it to CurseForge, Wago or WoWInterface; zips go only to the user's helpers.

## Workflow

Follow the `wow-mod-dev` skill after every edit. Pipeline: `.devroutine/pipeline.json`, run with the dev-routine skill. Self-tests: `/mtd test`. Chat logging: `/mtd log basic` (the user's default).

## Non-intrusive by design (keep it that way)

- Never pop up in combat, within 20 s of combat, while dead, on a taxi, in a cutscene or mid-cast. Typing in chat is not activity (the chat box is still open while a slash command runs). Hide on combat start.
- Never ask the user to `/reload` for new tasks: `Tasks.lua` is picked up at the next natural login or reload. Tasks that need a reload (`needs.reload`) are offered only while resting; prefer a two-part task (`--check`), which never asks for one.
- The panel never takes keyboard focus unless the user clicks Passed but, Failed or Wrong scenario to write a note.

## Data flow

- `tools/queue.js` (any addon's session) adds, lists and removes tasks in the shared queue (`%LOCALAPPDATA%\wow-mod-dev\modtodo\queue.json`, or `MODTODO_DATA`).
- `tools/build-tasks.js` writes `ModTodo/Tasks.lua` (git-ignored), with the open tasks and the list of the user's mods (every git repo in `~/code`, or `MODTODO_CODE`, holding `Addon/Addon.toc`, linked worktrees skipped; when several repos hold one addon, the one whose addon folder has the newest commit), and copies it into every installed ModTodo folder. Safe while the game runs. It first runs wow-mod-dev's `priority.js` (through `tools/predict.js`; a failure keeps the last `~/.claude/wow-mod-priority/priority.json`, or `MODTODO_PRIORITY`) and refreshes the feature list (`--tasks-only` skips both). Each mod carries its predicted score, downloads and last touched date: the daily priority window starts from that order unless the user set one that day, and priority.js learns from the order saved in `ModTodoDB.prio`.
- `tools/features.js` builds the feature list shown at every login: each public mod's (TOC has `X-Curse-Project-ID`) `### Added` changelog bullets (CHANGELOG.md and BACKLOG.md are read from origin's default branch after a quiet fetch, so a checkout left on a feature branch can't hide a release; the working tree without a remote), with status from its GitHub releases (a full release at or after the bullet's version: released; else a prerelease not named "(Alpha)": beta; else an "(Alpha)" prerelease: alpha; else dev), plus each open pull request from a `feature/` branch (`indev`, dated by when it opened), and apart from them the backlog: `BACKLOG.md` items not done yet (`- [ ]` or numbered `- 3.1` lines under any section but Done, dated by git blame) and the date it got there (that release's publish date, or for dev the day the line was committed). Cached in `features.json` next to the queue, written into Tasks.lua. Run it after a candidate, Beta or Release so the list is current at the next login. `--print [--json]` shows it. Each refresh prints what changed since the last one (new features, status or version moves, removed ones, and names cut short because the changelog line has no bold lead): the Mod Todo session reviews that after every release.
- `tools/harvest.js` reads `ModTodoDB` from SavedVariables (written at logout or reload) and prints results per addon. Read-only, safe any time.
- `tools/ready.js [--addon <Folder>]` is the release bar per mod's newest shipped Beta (only a GitHub prerelease is a Beta, and one named "(Alpha)" is "alpha only, no Beta yet"; when the newest plain `vX.Y.Z` has no GitHub release it says "status unknown", with no READY or DEADLINE; no `[release]` rows to read, as for a checklist kept only on a page, is never READY either), whatever is installed: days played on it or on dev builds that contain it (from `ModTodoDB.played`), `[release]` rows ticked, open problems, and READY when all hold (Lua errors are left to each mod's gate). `harvest.js --addon` ends with that line. On a mod's rotation day, its session proposes the promotion from it. It also shows the Beta's ship date and the 7-day deadline: `DEADLINE: promote now` (the session still checks Lua errors and bug reports first) or `DEADLINE: blocked by ...` (JSON: beta, alpha, source, unknown, installed, days, daysOnBeta, daysOnDev, shipped, deadline, deadlineDue, daysLeft, blockers).
- Privacy: results hold zone, class and level, never character, realm or player names. Don't add any.

## Queueing tests from another addon's session

Each mod's release checklist (`TESTING.md`, `docs/release-checklist.md` or `docs/RELEASE.md` in its repo) is the source of truth. `node ~/code/ModTodo/tools/checklists.js` shows, per mod, the playable rows not yet queued and queued tasks gone stale; `--addon <Folder>` lists that mod's rows; `checklists.js sync` closes tasks whose row was ticked or removed. A row that isn't a play test (setup, a gate, a second player) gets `queue.js skip --addon <Folder> --step <id> --why "<reason>"` so it stops being offered. When a unit of work adds `[backlog]` rows, queue the ones that can be tried while playing:

```bash
node ~/code/ModTodo/tools/queue.js add --addon <Folder> --step <row id> --text "<what to try, one sentence>" \
  [--need frame=mail] [--need class=MAGE] [--need wild] [--need reload] [--proof <AddonDB>:<journal step id>] [--mins N] [--quick] [--tier backlog]
```

- `--proof` when the addon's test journal proves the row (an auto validated row): the panel offers "Did it" and a journal entry closes the task by itself. Otherwise the panel offers "Passed".
- **A row that needs a reload, relog or another character to check:** split it with `--check "<what to check>" [--after reload|login|other]` (`other` = a different character; `--check-need` for the check's own needs). Part 1 is offered as usual with **Done**; part 2 comes first (P0) at the next reload or login that fits, so the user never has to reload on purpose.
- `--mins N`: about how many minutes the test takes, shown on its row (`--check-mins` for a two-part task's check). Without it the game guesses 3, or 1 for `--quick` and checks. `queue.js time --addon <Folder> --step <id> --mins N` changes only the estimate (the task keeps its answers).
- **Only the testing backlog is queued:** `[beta]` and `[release]` rows block a release, so they stay on its checklist and are never queued (`add` refuses them, whether from the row's tag or `--tier`). Once a Beta, a promotion or the 7-day deadline leaves one unticked, the mod's session retags it `[backlog]` and queues it. `checklists.js` lists only backlog rows as not yet queued; `sync` holds a queued `[beta]`/`[release]` task (status `held`, answers kept, never offered in game) and opens it again once its row is `[backlog]`. `--tier backlog` is for page checklists, which these tools can't read.
- `--quick` for a test that takes under a minute: the login popup (up to two tests) offers those first.
- `node ~/code/ModTodo/tools/queue.js needs` lists the needs. Rows that only work at a test-pass setup (clean install, profiles) don't belong here.
- The user orders their mods for the next rollout in game (once a day, one can be Urgent). `harvest.js` prints that order last: when choosing what to work on or release next, follow it.
- After the user plays: `node ~/code/ModTodo/tools/harvest.js --addon <Folder>`. Its "Write back to the checklist" list says what to do to each row, in that mod's own session (each mod's checklist is written only by its session): tick, tick + note (Passed, but: tick the row, and the note is a new problem of its own), add problem (Failed, with the note), fix needs (Wrong scenario: fix the needs and `add` it again), check journal. Then `checklists.js sync`.
- While the user plays: `node ~/code/ModTodo/tools/chatlog.js --wait --addon <Folder>` as a background task exits on the next `[MTD]` answer line from the chat log, so a Failed can be worked on before logout. It reads only `[MTD]` lines, never other chat.
