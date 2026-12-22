# Mod Todo's tools

Mod Todo is two halves. The addon, in game, offers tests at quiet moments and saves your answers. The Node tools, on your computer, turn your mods' checklists into tests and read your answers back. You can run every tool yourself from a terminal: an AI assistant isn't needed.

## 1. Setup

1.1 Install Node 18 or later, then run `npm ci` in this repo. It installs the test runner's Lua; the tools themselves need nothing else.

1.2 Copy `modtodo.config.example.json` to `modtodo.config.json` and edit it. Every setting is optional:

| Setting | What it is | Default |
|---|---|---|
| `codeDir` | The folder that holds your addon repos. Each git repo directly inside it with `Addon/Addon.toc` counts as one of your mods. | `~/code` |
| `wowRoot` | Your World of Warcraft folder, the one that holds `_retail_`, `_classic_era_` and so on. | the usual install places |
| `dataDir` | Where the shared queue (`queue.json`) and the feature cache live. | `%LOCALAPPDATA%\wow-mod-dev\modtodo`, or `~/.local/share/wow-mod-dev/modtodo` |
| `checklistFiles` | Each mod's checklist: the first of these files found in its repo. | `TESTING.md`, `docs/release-checklist.md`, `docs/RELEASE.md` |
| `priorityScript` | Optional script that predicts which mod to work on next. Leave it empty to skip that step. | none |

An environment variable overrides the matching setting: `MODTODO_CODE`, `WOW_ROOT`, `MODTODO_DATA`, `MODTODO_PRIORITY_SCRIPT`. `MODTODO_CONFIG` names another config file.

1.3 Install the addon: copy the `ModTodo` folder into each client's `Interface\AddOns`, or unzip a release there.

1.4 To try it all, use `examples/SampleMod`: its README walks through it.

## 2. The checklist format

Each mod keeps its tests in its own checklist file, one row per test:

```
- 1.1 [beta] Type `/sample`: chat says hello.
- [x] 1.2 [release] [P2] After a /reload the count carries on.
- 2.2.41.1 [backlog] A row from pull request #41, kept while that PR is open.
```

- **Id:** an outline id such as `1.1` or `2.2.41.1` comes first. A row ticked `[x]` is done.
- **Tier:** `[beta]` rows must pass before a Beta ships, `[release]` rows before a full release, and `[backlog]` rows are nice to have. Mod Todo offers re-tests of fixed bugs (ids ending in `.retest`) first, then beta and release rows, then backlog ones.
- **Level:** `[P0]` to `[P5]`, where P0 is the most urgent. With no level, a re-test counts as P1, a beta or release row as P2, and any other row as P3.
- **What isn't offered:** rows about setup (test profiles, zips, publishing) and untagged rows numbered `3.x` or higher.

## 3. Day to day

| Step | Command |
|---|---|
| See which rows aren't queued yet | `node tools/checklists.js` (all mods) or `--addon X` |
| Queue a row as a test | `node tools/queue.js add --addon X --step 1.1 --text "What to try, one sentence" [--need frame=mail] [--quick] [--mins 2]` |
| Skip a row that isn't a play test | `node tools/queue.js skip --addon X --step 1.4 --why "needs a second player"` |
| See what `--need` accepts | `node tools/queue.js needs` |
| List what's queued | `node tools/queue.js list [--addon X]` |
| After you tick or delete rows | `node tools/checklists.js sync` |
| After you play (logout or /reload saves) | `node tools/harvest.js --addon X`: answers, and what to write back to each row |
| Is a Beta ready to promote? | `node tools/ready.js [--addon X]` |
| Refresh the feature list | `node tools/features.js` (reads CHANGELOG.md, BACKLOG.md and GitHub releases), `--print` to show it |
| Rebuild Tasks.lua by hand | `node tools/build-tasks.js [--tasks-only]` |
| Answers while you play | `node tools/chatlog.js --follow` (needs `/chatlog` on in game; it reads only Mod Todo's `[MTD]` lines) |

Every change to the queue rewrites `ModTodo/Tasks.lua`, in the repo and in each installed copy. The game reads it at the next login or `/reload`. Mod Todo never asks you to reload: new tests simply wait for your next natural one.

Each tool's first lines (`tools/*.js`) list all its options.

## 4. Wiring your coding agent

Add lines like these to each addon repo's agent instructions (`CLAUDE.md`, `AGENTS.md` or your editor's rules), with `~/code/ModTodo` changed to where you cloned Mod Todo, so the agent queues tests and reads your answers itself:

```markdown
## In-game tests (Mod Todo)

- When a change adds rows to this addon's test checklist, queue the ones I can try while playing:
  node ~/code/ModTodo/tools/queue.js add --addon ADDON_FOLDER --step ROW_ID --text "what to try, in one sentence" [--need frame=mail]
- After I play, run node ~/code/ModTodo/tools/harvest.js --addon ADDON_FOLDER and write each answer back to its row: tick it, or file what failed.
- Then run node ~/code/ModTodo/tools/checklists.js sync.
```

## 5. Building a release

`node tools/package.js [version]` writes `dist/ModTodo-<version>.zip`. It holds the addon with an empty `Tasks.lua`, so nobody's own tests or mod list ship in it.
