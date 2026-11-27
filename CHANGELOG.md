# Changelog

All notable changes to Mod Todo are listed here. Versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Added
- **Two-part tests:** a test that needs a reload, a relog or a different character is split into doing it (**Done**) and checking it, which comes first (P0) at your next `/reload` or login that fits. Each part-1 row says what the check waits for. `queue.js add --check "..." [--after reload|login|other]`.
- **Passed, but...:** a sixth answer for a test that passed while something around it misbehaved, with a note (Did it, but... on tasks that confirm themselves). The panel is a little wider to fit it, and `harvest.js` lists it as tick + note.

### Changed
- **Your mod order counts all the way down:** the top three mods' tests get a stronger lift, every other mod you ordered a small one (so a vendor offers your #5's vendor tests before your #12's), and an Urgent mod now beats even your top mod's test for the window you opened.

### Added
- **Mod Todo:** an in-game list of your addon tests, offered at natural moments (tasks matched to class, place, open windows, items and spells). One or two quick tests when you log on to a character, then a few about every hour. Never while casting or channeling; fishing without a lure counts as downtime (a single quick test), with a lure it waits. When every test of an addon has passed, a big on-screen message says to take a break and ship it. A popup open at a /reload comes back after it, so tests that ask for one can be answered. A window counts as open only while it is (a lost close event no longer leaves "mailbox open" behind). New `fishing` need, and `--expect failed` for tests whose point is clicking Failed. Type /mtd (or /modtodo, which always works); if another addon also claims /mtd, one chat line at login says so. Once a day, from noon, it asks which mods ship next: every mod you develop, arrows to order them, one can be Urgent, and their tests come first (also `/mtd priority`). Answers reach Claude within minutes: the first answer each session turns on the chat log, each answer leaves an `[MTD]` line, and `tools/chatlog.js` reads only those (`/mtd ping` to try it). Each mod is listed only on its own client, by its plain name. `tools/checklists.js` reads every mod's release checklist and shows the playable rows not yet queued; `harvest.js --addon` lists what to write back to each row (tick, problem, fix needs).
