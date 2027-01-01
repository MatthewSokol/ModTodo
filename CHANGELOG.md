# Changelog

All notable changes to Mod Todo are listed here. Versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Added

- **Priorities:** `/mtd priority` is one ranked list of your mods, each with its score, why it's there and its next step: Fix, Test to ship, Ship, Freshen up (nothing waiting and untouched for 14 days), Page work, or Nothing now. It replaces "Which mods ship next?".
- **One window with tabs:** Priorities, Testing, Backlog, Features and Totals sit along the bottom edge. `/mtd tasks` and `/mtd features` open their own tab.
- **Tests follow the next step:** a mod with a release to finish offers only the tests that block it. Its old tests stay quiet until it ships, and the Testing tab marks them "later". A quiet mod gets its old tests. A test at P2 or higher, a check that's due and a rare chance always come, and clicking any test still gets it.
- **Drag a mod to correct the order,** or use its arrows. The correction counts on the following days too, and halves every week.
- **Right-click a mod to choose its lists:** show it in Testing, in Backlog, or offer its old tests now. A gold * marks your choices. `tools/groups.js` sets the same from a file, shows what you picked in game and writes it in (`accept`).
- **Scores from your own board:** `boardFile` in the config names a JSON file with a score and what's waiting per mod (`tools/predict.js` has the format). Without one, nothing is kept quiet.
- **Rules you can change:** the next steps are one small table at the top of `ModTodo/Priority.lua`, made for you or your coding agent to edit.

### Changed

- **The priority window opens in your own order,** and keeps one size. It used to open sorted by score, which hid the moves you'd made. "Use this order" is now "Replace my order", shows only after you sort by a column, and says what it replaces your order with.
- **Backlog tab:** within a priority level, the mods you haven't touched longest come first.
- **Logo:** every Mod Todo window has its icon in the upper left corner.
- **Described as what it is, a template:** the README says Mod Todo is made to be reshaped, and where to start.

### Fixed

- **Task lists without features:** a hand-made list that names no features no longer causes a Lua error when a test blocks a release.
- **Tests window:** the Offered column no longer runs past the window's edge and under the scroll bar.
- **Mod names:** the Tests window and popups show a mod's title ("Sample Bags") from the start, not its folder name until you had opened the priority window.

## [1.0.3] - 2026-12-31

### Fixed

- **Features in development:** an open pull request from a `feat/` branch counts too, not only `feature/` ones (`tools/features.js`).

## [1.0.2] - 2026-12-30

### Fixed

- **`queue.js list`:** a row skipped without ever being queued shows why it was skipped instead of "undefined".

## [1.0.1] - 2026-12-22

### Fixed

- **Feature list change report:** a backlog item named like a shipped feature no longer shows as that feature moving to backlog (`tools/features.js`).

## [1.0.0] - 2026-12-22

### Added
- **Demo tour:** `/mtd demo` shows Mod Todo with made-up mods and tests in its real popup and windows, step by step (Back, Next, End tour), with a DEMO mark above each. Nothing is saved, no `[MTD]` lines are written, and your own tests wait until the tour ends; a real mailbox, auction house, vendor or bank, combat, a `/reload` or logging out ends it.
- **Welcome and What's new:** a small popup once after a fresh install or an update, with the highlights since the version you last saw and a Take the tour button. `/mtd whatsnew` shows it again.
- **Works for anyone:** the tools read their folders and checklist file names from `modtodo.config.json`; `docs/tools.md` documents every tool; `examples/SampleMod` is a tiny addon to try it on; a release zip ships with an empty task list.
- **LagLens reports (optional):** with LagLens installed, Mod Todo counts its ticks, rarity scans, rankings and proof checks, and gives its state (tests loaded, whether a popup or any Mod Todo window is open, slowest tick in the last minute) to each lag snapshot and `/laglens api`. No names or test text. Nothing changes without LagLens.
- **Tests window (`/mtd tasks`):** every open test with its level, mod, text, tier, how well it fits right now, when it was queued and how often it was offered. Sort it like the Features tab (Default order: priority, then fit), tick "Show answered and snoozed" to see the rest, and click a test to get its popup now, even out of order. Popups still come by priority, then fit.
- **Sort by several columns, like most sites:** on the Features, Backlog and Totals tabs, click a column to sort by it; the order you had before breaks its ties, and a second click reverses it. The first click puts P0, A, the newest or the highest first. Each tab keeps its sort between sessions, and Default order goes back to priority first, then oldest.
- **Priority levels:** every test, feature and backlog item shows its level (P0 fire, P1 blocker, P2 required, P3 nice to have, P4 if it fits, P5+ simmering), and every list sorts by it first: tests, then how well they fit the moment and oldest; the Features and Backlog tabs, then oldest (a P column you can also sort by). Click a level for a dropdown to change it: Mod Todo keeps yours until the mod's file says the same, sends an `[MTD]` line, and `harvest.js` lists it for the mod's session to write in. Levels come from a `[P2]` tag on a checklist row (`queue.js add --prio N` for a page checklist, `checklists.js sync` follows changes without resetting answers) and `P2` on a BACKLOG.md line; a feature's level comes from where it stands (waiting for its first Beta P1, in a Beta P2, an open feature PR P3), never from a tag in the changelog, which ships with the zip. A level you pick for a feature stays in game. An untagged test is P1 for a bug re-test, P2 for a `[beta]` or `[release]` row, P3 otherwise; other untagged items are P3.
- **Bad time says why:** Bad time drops down its reasons, and Mod Todo learns from each. Busy with work teaches it that time of day (weekday or weekend). Questing, farming or a dungeon teaches it to wait while it sees you doing that: quests taken, progressed or turned in, looting again and again, a dungeon or the group finder; a dungeon also teaches it about that kind of group. Not enough time means quick tests only for an hour, and teaches it that time of day. Busy with external testing or dev pauses popups for an hour and teaches nothing. Other... asks why. Every answer now also saves the part of the day, weekday or weekend, whether you're grouped with strangers or with friends and guildies (counts only, never names), and what you've been doing. `/mtd moments` lists everything it learned, and `harvest.js` shows each Bad time's reason and sums them up.
- **/mtd now teaches good moments:** answering tests you asked for counts as a good time of day, group and activity, and a good time for the timer there.
- **Rare chances:** a test whose scenario rarely comes up (it fit under 3% of the minutes checked over 2 hours of play, or it was queued `--rare`) comes first when it fits, even where you're usually busy, and says so: "Rare chance" in the title and on its row. Bad time on it waits 10 minutes instead of an hour. `queue.js add --rare` warns when its text isn't one short, simple step, and `harvest.js` lists the tests that rarely fit in play, so their sessions simplify them.
- **Mods in use come first:** tests of a mod you're using right now (a window its tests wait for, opened in the last 10 minutes, or a fresh entry in its test journal) rank a little higher.
- **Predicted priority:** the daily "Which mods ship next?" window starts from a predicted order (a score from your requests and each mod's downloads, from wow-mod-dev's priority.js), unless you already set one that day. New Score, Downloads and Last touched columns; click a header to sort the view, and "Use this order" makes it yours. A mod you placed 3 or more places from its prediction says so. The order you save teaches the predictions.
- **Backlog and In development:** the feature list's tabs are now real tabs along the bottom: Features, Backlog and Totals. Features gains an In development stage (blue): each public mod's open pull request from a `feature/` branch, dated by when it opened. The Backlog tab lists each mod's `BACKLOG.md` items not done yet (Inbox, Next, Later...), waited longest first, sortable like the rest. Totals counts Backlog and In development per mod too. `/mtd features backlog` opens it there. Staleness still counts only built, unreleased features.
- **Stale features lift a mod's tests:** the longer a mod's unreleased features (not released, alpha or Beta) have waited, the higher its tests rank, a point a week up to 3. Your order still counts (top mod 4, Urgent 10), so a fresh top mod beats an unordered stale one, but your second mod with 3 weeks waiting passes it. The priority window shows each mod's wait.
- **Learns when you're busy:** after each popup Mod Todo learns how that moment went (what popped it: the timer, a window, a place or login; and where: resting, in the world or in an instance). Bad time or the X counts fully, a popup that faded half, answering counts as a good moment. Once a moment has mostly gone badly (3 popups or more), tests stop popping up there on their own; it fades by half every 3 days, so it's tried again later. `/mtd moments` shows what it learned (`/mtd moments reset` forgets it); `/mtd now` and checks after a reload always come.
- **Feature list:** click any column header to sort by it, again to reverse (both tabs; each login starts back at Since, oldest first). At every character login (once you've settled in, never in combat), a window lists your public mods' features (the "Added" lines of each one's changelog) with their release status and since when, oldest first: not released in red, alpha in orange, Beta in yellow, released in green and hidden unless you tick Show released (a soft tint and a coloured bar per row, the status written in its colour). Hover a row for the whole line. A Totals tab counts features per mod and overall (not released, alpha, Beta, released) with each mod's last status change, then the newest, median and oldest of those on rows of their own. `/mtd features`, a settings button, and a setting to turn it off at login. `tools/features.js` builds the list (also run by `build-tasks.js`).
- **Release bar:** Mod Todo counts the days you play with each of your mods' installed version (dates only). `tools/ready.js` gives each mod's line for promoting its newest shipped Beta, whatever build is installed: play days on it or on later dev builds that contain it, `[release]` rows done, open problems, and READY once it has 3 days, every row ticked and no problem. `harvest.js --addon` ends with it. Only a GitHub prerelease counts as a Beta (one named "(Alpha)" is an alpha: no Beta yet): a tag with no GitHub release says "status unknown" and never READY or DEADLINE, and a mod with no `[release]` rows to read is never READY. When several repos hold one addon, the tools follow the one with its newest commit, and side worktrees are skipped (so a dropped Azeroth Idle Cup Classic is gone). It also shows when the Beta shipped and the days left of its 7, then "DEADLINE: promote now" or "DEADLINE: blocked by" its open problems.
- **Test tiers:** `queue.js add --tier beta|release|backlog`, or a `[beta]`/`[release]` tag on the checklist row, which `checklists.js` reads and `sync` keeps in step. Untagged tests are backlog.
- **Time estimates:** every test shows about how long it takes, and the popup's title adds them up. `queue.js add --mins N` (`--check-mins` for a check), `queue.js time` to change only the estimate. The login popup prefers tests of a minute or less.
- **SETUP and VALIDATION:** a two-part test's row says which half you're on.
- **Two-part tests:** a test that needs a reload, a relog or a different character is split into doing it (**Done**) and checking it, which comes first (P0) at your next `/reload` or login that fits. Each part-1 row says what the check waits for. `queue.js add --check "..." [--after reload|login|other]`.
- **Passed, but...:** a sixth answer for a test that passed while something around it misbehaved, with a note (Did it, but... on tasks that confirm themselves). The panel is a little wider to fit it, and `harvest.js` lists it as tick + note.

### Changed
- **Blocking first, backlog last:** tests that block a release are offered again, and first: bug re-tests (`.retest` rows) before everything, then `[beta]` and `[release]` rows (a little more when the mod has a Beta out), then the testing backlog. Each row says BUG RE-TEST, BLOCKS BETA or BLOCKS RELEASE. `queue.js add` takes the row's tier, `checklists.js` lists blocking rows to queue, and `sync` opens again the tasks held by the backlog-only rule, answers kept. A mod's testing backlog is queued only once nothing blocks its release: `checklists.js` lists just the blocking rows until then, and `queue.js add` refuses a backlog row (`--force` overrides). (This replaces offering only the testing backlog.)
- **`checklists.js sync` keeps a unit's tests while its PR is open:** a task numbered `2.2.<PR>.n` isn't retired as gone while that PR is open in the mod's repo (or `gh` can't tell), since its rows are only on the PR's branch.
- **Bad time nudges instead of hiding:** the test moves a little down the list (more each time, up to three) and waits an hour instead of three, and nothing else pops up on its own for 10 minutes.
- **Your mod order counts all the way down:** the top three mods' tests get a stronger lift, every other mod you ordered a small one (so a vendor offers your #5's vendor tests before your #12's), and an Urgent mod now beats even your top mod's test for the window you opened.

### Fixed
- **Skipped rows no longer show as stale:** `queue.js skip` takes the row's priority level, so `checklists.js` doesn't list a freshly skipped setup row as "stale (row prio)" until the next sync.
- **Alphas tagged `vX.Y.Z-alpha1`:** a GitHub prerelease tagged that way now counts as that version's alpha (not "not released" in the feature list, and no Beta deadline in `ready.js`), like one named "(Alpha)".
- **Rows only on open PRs, numbered another way:** `queue.js add --pr 53,54` names the PRs a row comes from, and `checklists.js sync` keeps the task while one of them is open, so a checklist numbered `2.<PR>.n` (not `2.2.<PR>.n`) no longer loses its queued tests before the PR merges.
- **Queue writes from many sessions at once:** `queue.js`, `checklists.js sync` and `harvest.js` hold a lock while they change the shared queue and write it through a temp file, and sync and harvest apply their changes to the newest queue (only while a task is still the same revision), so one session's sync can no longer wipe another's levels or adds. `sync` also carries a row's level onto skipped tasks.
- **Feature list reads the released changelog:** `features.js` reads each mod's CHANGELOG.md and BACKLOG.md from origin's default branch, so a checkout left on a feature branch no longer hides a release.
- **Candidate builds count toward the Beta:** a build installed right after a release is stamped `candidate/vX.Y.Z` (the release commit carries that tag and `vX.Y.Z`, and git describe names the candidate one), and `tools/ready.js` never counted its play days. It now goes by the commit the tag names: the Beta's own commit counts as the Beta; with local changes (`-dirty`), or a newer candidate that contains it, as a later dev build; an older candidate not at all. When git can't find a build's commit or tag, a version that starts with the Beta's tag or its candidate tag counts, as always meant (that fallback never matched).

### Added
- **Mod Todo:** an in-game list of your addon tests, offered at natural moments (tasks matched to class, place, open windows, items and spells). One or two quick tests when you log on to a character, then a few about every hour. Never while casting or channeling; fishing without a lure counts as downtime (a single quick test), with a lure it waits. When every test of an addon has passed, a big on-screen message says to take a break and ship it. A popup open at a /reload comes back after it, so tests that ask for one can be answered. A window counts as open only while it is (a lost close event no longer leaves "mailbox open" behind). New `fishing` need, and `--expect failed` for tests whose point is clicking Failed. Type /mtd (or /modtodo, which always works); if another addon also claims /mtd, one chat line at login says so. Once a day, from noon, it asks which mods ship next: every mod you develop, arrows to order them, one can be Urgent, and their tests come first (also `/mtd priority`). Answers reach Claude within minutes: the first answer each session turns on the chat log, each answer leaves an `[MTD]` line, and `tools/chatlog.js` reads only those (`/mtd ping` to try it). Each mod is listed only on its own client, by its plain name. `tools/checklists.js` reads every mod's release checklist and shows the playable rows not yet queued; `harvest.js --addon` lists what to write back to each row (tick, problem, fix needs).

