# Mod Todo

WoW addon (Forever 16001 and Classic Era 11509): an in-game to-do list of tests for the user's other addons, offered at natural moments. The addon lives in `ModTodo/`; `README.md` documents it.

**Going public (2026-12-21):** the user said "ok ship it" to making Mod Todo a public GitHub repo, the core of an agentic mod development toolbox, and confirmed it here ("Yes, go ahead"). Not on CurseForge, Wago or WoWInterface. First generalize it (config file, empty data, one sample mod, tools documented) and run a privacy scan (files, full history, issues, PRs, every image through OCR). The scan was clean (one item, the ViperXpyro author handle, already public in 17 repos), and the user made the repo public on 2026-12-21 ("Yes, make it public").

**Demo tour and What's new:** `/mtd demo` and the welcome and What's new popups (the user chose this on 2026-12-21). The demo shows made-up sample tasks only.

**A template, not a finished product** (the user, 2027-01-01: "a linux to most mods macos/windows"): keep the parts people will want to change, such as `ns.PRIO_GROUPS` in `Priority.lua`, in one small commented table that an agent can edit, and say in the README where they are.

## Workflow

Follow the `wow-mod-dev` skill after every edit. Pipeline: `.devroutine/pipeline.json`, run with the dev-routine skill. Self-tests: `/mtd test`. Chat logging: `/mtd log basic` (the user's default).

## Non-intrusive by design (keep it that way)

- Never pop up in combat, within 20 s of combat, while dead, on a taxi, in a cutscene or mid-cast. Typing in chat is not activity (the chat box is still open while a slash command runs). Hide on combat start.
- Never ask the user to `/reload` for new tasks: `Tasks.lua` is picked up at the next natural login or reload. Tasks that need a reload (`needs.reload`) are offered only while resting; prefer a two-part task (`--check`), which never asks for one.
- The panel never takes keyboard focus unless the user clicks Passed but, Failed, Wrong scenario or Bad time's Other... to write a note.

## Data flow

- `tools/queue.js` (any addon's session) adds, lists and removes tasks in the shared queue (`%LOCALAPPDATA%\wow-mod-dev\modtodo\queue.json`, or `MODTODO_DATA`).
- `tools/build-tasks.js` writes `ModTodo/Tasks.lua` (git-ignored), with the open tasks and the list of the user's mods (every git repo in `~/code`, or `MODTODO_CODE`, holding `Addon/Addon.toc`, linked worktrees skipped; when several repos hold one addon, the one whose addon folder has the newest commit), and copies it into every installed ModTodo folder. Safe while the game runs. It first runs wow-mod-dev's `priority.js` (through `tools/predict.js`; a failure keeps the last `~/.claude/wow-mod-priority/priority.json`, or `MODTODO_PRIORITY`) and refreshes the feature list (`--tasks-only` skips both). Each mod carries its predicted score, downloads and last touched date: the daily priority window starts from that order unless the user set one that day, and priority.js learns from the order saved in `ModTodoDB.prio`.
- `tools/features.js` builds the feature list shown at every login: each public mod's (TOC has `X-Curse-Project-ID`) `### Added` changelog bullets (CHANGELOG.md and BACKLOG.md are read from origin's default branch after a quiet fetch, so a checkout left on a feature branch can't hide a release; the working tree without a remote), with status from its GitHub releases (a full release at or after the bullet's version: released; else a prerelease not named "(Alpha)": beta; else an "(Alpha)" prerelease: alpha; else dev), plus each open pull request from a `feature/` or `feat/` branch (`indev`, dated by when it opened), and apart from them the backlog: `BACKLOG.md` items not done yet (`- [ ]` or numbered `- 3.1` lines under any section but Done, dated by git blame) and the date it got there (that release's publish date, or for dev the day the line was committed). Cached in `features.json` next to the queue, written into Tasks.lua. Run it after a candidate, Beta or Release so the list is current at the next login. `--print [--json]` shows it. Each refresh prints what changed since the last one (new features, status or version moves, removed ones, and names cut short because the changelog line has no bold lead): the Mod Todo session reviews that after every release.
- `tools/harvest.js` reads `ModTodoDB` from SavedVariables (written at logout or reload) and prints results per addon. Read-only, safe any time.
- `tools/groups.js`: which groups a mod sits in, in the priority window. In game the user drags a mod or right-clicks it (`ModTodoDB.prioGroups`, saved at logout or reload); `groups.json` next to the queue holds the same per mod; the rules are `ns.PRIO_GROUPS` in `Priority.lua`. The pick in game wins, then the file, then the rule. In each catch-up the Mod Todo session runs it, runs `accept` for the moves, and learns from them: when it says several mods moved the same way, suggest a rule change to the user and wait for a yes (the user, 2027-01-01, asked for both ways and for this read-back).
- `tools/ready.js [--addon <Folder>]` is the release bar per mod's newest shipped Beta (only a GitHub prerelease is a Beta, and one named "(Alpha)" is "alpha only, no Beta yet"; when the newest plain `vX.Y.Z` has no GitHub release it says "status unknown", with no READY or DEADLINE; no `[release]` rows to read, as for a checklist kept only on a page, is never READY either), whatever is installed: days played on it or on dev builds that contain it (from `ModTodoDB.played`), `[release]` rows ticked, open problems, and READY when all hold (Lua errors are left to each mod's gate). `harvest.js --addon` ends with that line. On a mod's rotation day, its session proposes the promotion from it. It also shows the Beta's ship date and the 7-day deadline: `DEADLINE: promote now` (the session still checks Lua errors and bug reports first) or `DEADLINE: blocked by ...` (JSON: beta, alpha, source, unknown, installed, days, daysOnBeta, daysOnDev, shipped, deadline, deadlineDue, daysLeft, blockers).
- Privacy: results hold zone, class and level, never character, realm or player names. Don't add any.

## Queueing tests from another addon's session

Each mod's release checklist (`TESTING.md`, `docs/release-checklist.md` or `docs/RELEASE.md` in its repo) is the source of truth. `node ~/code/ModTodo/tools/checklists.js` shows, per mod, the playable rows not yet queued and queued tasks gone stale; `--addon <Folder>` lists that mod's rows; `checklists.js sync` closes tasks whose row was ticked or removed. A row that isn't a play test (setup, a gate, a second player) gets `queue.js skip --addon <Folder> --step <id> --why "<reason>"` so it stops being offered. When a unit of work adds `[backlog]` rows, queue the ones that can be tried while playing:

```bash
node ~/code/ModTodo/tools/queue.js add --addon <Folder> --step <row id> --text "<what to try, one sentence>" \
  [--need frame=mail] [--need class=MAGE] [--need wild] [--need reload] [--proof <AddonDB>:<journal step id>] [--mins N] [--quick] [--tier backlog]
```

- **Rows only on an open PR:** a checklist numbered `2.2.<PR>.n` is kept automatically while that PR is open; any other numbering adds `--pr <n>[,<n>...]` so `sync` doesn't retire the task before the PR merges.
- `--proof` when the addon's test journal proves the row (an auto validated row): the panel offers "Did it" and a journal entry closes the task by itself. Otherwise the panel offers "Passed".
- **A row that needs a reload, relog or another character to check:** split it with `--check "<what to check>" [--after reload|login|other]` (`other` = a different character; `--check-need` for the check's own needs). Part 1 is offered as usual with **Done**; part 2 comes first (P0) at the next reload or login that fits, so the user never has to reload on purpose.
- `--mins N`: about how many minutes the test takes, shown on its row (`--check-mins` for a two-part task's check). Without it the game guesses 3, or 1 for `--quick` and checks. `queue.js time --addon <Folder> --step <id> --mins N` changes only the estimate (the task keeps its answers).
- **Blocking first, backlog last:** the user's order is fixing known blocking bugs, then shipping (full release) pending features, then the testing backlog. So queue a mod's release-blocking rows (`[beta]`, `[release]` and `.retest`) first, and its testing backlog only once none is left: `checklists.js` lists only the blocking rows while any is unticked, and `add` refuses a backlog row until then (`--force` overrides; an open task can still be updated). Blocking rows (`add` takes the tier from the row's tag, or `--tier` for page checklists): the game offers bug re-tests (`.retest` rows) first, then `[beta]`/`[release]` rows (a little more when the mod has a Beta out), then the backlog, each marked BUG RE-TEST, BLOCKS BETA or BLOCKS RELEASE. Once a Beta, a promotion or the 7-day deadline leaves a blocking row unticked, the mod's session retags it `[backlog]` and `sync` follows the tag. `sync` also opens tasks held by the old backlog-only rule again, answers kept.
- **Priority levels:** tag each row `[P0]`...`[P5]` next to its tier (`--prio N` for page checklists); `add` and `sync` read it (a level change keeps the answers). Untagged: a `.retest` row counts as P1, `[beta]` or `[release]` P2, else P3. The game sorts by level first, and the user can change one there: `harvest.js` lists those under "Priority levels changed in game", and the mod's session writes each into its row (or BACKLOG.md line) in the same catch-up. Never put levels in CHANGELOG.md (it ships with the zip): features.js gives a feature P1 while it waits for its first Beta, P2 in a Beta, P3 on an open feature PR.
- `--quick` for a test that takes under a minute: the login popup (up to two tests) offers those first.
- **Rare scenarios** (a zone, an instance, a trainer, a class or level the user seldom plays): cut the test to its simplest, least disruptive steps (one short action, no setup or travel; anything else goes in a `--check` or another row) and queue it `--rare`. When it fits, the game offers it first, even at a moment the user is usually busy, marked as a rare chance. `add` warns when a rare test's text looks long. `harvest.js` lists the tests the game found rarely fit in play: simplify those and re-add them `--rare`.
- `node ~/code/ModTodo/tools/queue.js needs` lists the needs. Rows that only work at a test-pass setup (clean install, profiles) don't belong here.
- The user orders their mods for the next rollout in game (once a day, one can be Urgent). `harvest.js` prints that order last: when choosing what to work on or release next, follow it.
- After the user plays: `node ~/code/ModTodo/tools/harvest.js --addon <Folder>`. Its "Write back to the checklist" list says what to do to each row, in that mod's own session (each mod's checklist is written only by its session): tick, tick + note (Passed, but: tick the row, and the note is a new problem of its own), add problem (Failed, with the note), fix needs (Wrong scenario: fix the needs and `add` it again), check journal. Then `checklists.js sync`.
- While the user plays: `node ~/code/ModTodo/tools/chatlog.js --wait --addon <Folder>` as a background task exits on the next `[MTD]` answer line from the chat log, so a Failed can be worked on before logout. It reads only `[MTD]` lines, never other chat.

## Demo

`Demo.lua`: `/mtd demo` swaps `ModTodoTasks` and `ModTodoDB` for made-up data and a throwaway copy, and puts them back at End tour, `/mtd demo off`, combat, a real mailbox/AH/vendor/bank, or `PLAYER_LOGOUT` (before the game saves). While it runs, no popups of the user's own, no `[MTD]` lines. `/mtd demo shots` (dev builds only: `DemoShots.lua` in the TOC's do-not-package block, left out by `tools/package.js`) hides the DEMO marks.

| Step | Shows | Screenshot | Needs |
|---|---|---|---|
| popup | the test popup with three made-up tests (a bug re-test, BLOCKS BETA, BLOCKS RELEASE) | `docs/screenshots/popup.png` | any character, out of combat, away from a mailbox, AH, vendor or bank (opening one ends the tour) |
| answers | the same popup; the tour explains the answers | none | as above |
| tests | `/mtd tasks` with eight made-up tests | `docs/screenshots/tests-window.png` | as above |
| features | `/mtd features`, Features tab | `docs/screenshots/features.png` | as above |
| priority | the daily priority window, in its groups | `docs/screenshots/priority.png` | as above |
| settings | `/mtd settings` | none | as above |
| start | how to begin for real (no frame) | none | none |
