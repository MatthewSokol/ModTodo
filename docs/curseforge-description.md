# Mod Todo

An in-game to-do list of tests for the addons you develop. It waits for moments when you're naturally free or in the right place, then offers one to five tests that fit that moment: "you just opened a mailbox, try mailing a stack", or "you're on your mage out in the wild, try conjuring".

Built for WoW Forever (interface 16001) and Classic Era (11509).

**For addon developers.** Mod Todo is a tool for people who write WoW addons and keep a test checklist for each one. The download alone starts with an empty list: your tests come from the Node tools in the [GitHub repo](https://github.com/MatthewSokol/ModTodo). Type `/mtd demo` to see it with made-up tests first.

Mod Todo has two halves. The addon offers your tests in game. Node tools on your computer turn your mods' checklists into tests and read your answers back. Start with [docs/tools.md](https://github.com/MatthewSokol/ModTodo/blob/main/docs/tools.md), and try it on the sample mod in [examples/SampleMod](https://github.com/MatthewSokol/ModTodo/tree/main/examples/SampleMod).

## Built for agentic development

Mod Todo is made for working with an AI coding agent such as Claude Code, Codex, Cursor or Google's Antigravity. The agent writes the change and queues its in-game tests; you play, and Mod Todo offers each test when the moment fits; the agent reads your answers back and ticks the checklist or fixes what failed. You never copy a test out of a file or report a result by hand.

To wire it up, add a few lines like these to your agent's instructions file (`CLAUDE.md`, `AGENTS.md` or your editor's rules) in each addon's repo, with `~/code/ModTodo` changed to where you cloned Mod Todo:

```markdown
## In-game tests (Mod Todo)

- When a change adds rows to this addon's test checklist, queue the ones I can try while playing:
  node ~/code/ModTodo/tools/queue.js add --addon ADDON_FOLDER --step ROW_ID --text "what to try, in one sentence" [--need frame=mail]
- After I play, run node ~/code/ModTodo/tools/harvest.js --addon ADDON_FOLDER and write each answer back to its row: tick it, or file what failed.
- Then run node ~/code/ModTodo/tools/checklists.js sync.
```

Every command is listed in [docs/tools.md](https://github.com/MatthewSokol/ModTodo/blob/main/docs/tools.md).

## A template to make your own

Mod Todo is closer to a template than a finished product. It works as it is, but every developer tests differently, so it's meant to be reshaped: clone the [GitHub repo](https://github.com/MatthewSokol/ModTodo) (MIT license), set your own folders and checklist file names in `modtodo.config.json`, and have your coding agent change the parts that don't fit how you work.

## What makes Mod Todo different

Test checklists usually live in a file you read before a release, and the rows that need a mailbox, a dungeon or a level 20 warrior wait until you set that up on purpose. Mod Todo turns addon testing into something that happens while you play: it watches where you are and what you open, and offers the test that fits that moment, never in combat and never asking for a reload. It learns when you're busy, puts tests that block a release first, and writes your answers where your tools can read them.

## Screenshots

All from the demo tour (`/mtd demo`): the mods and tests are made up.

![A popup offering three tests, each with its answers](https://media.forgecdn.net/attachments/2455/755/popup-png.png)

![The Features window: each mod's features and where they stand](https://media.forgecdn.net/attachments/2455/756/features-png.png)

![The daily window that asks which mods ship next](https://media.forgecdn.net/attachments/2455/758/priority-png.png)

## How it works

- **Tasks come from your addon checklists.** You (or your AI coding assistant) queue each addon's next-release test rows with `tools/queue.js`, tagged with the situation they need: a class, a mailbox, the AH, a city, a raid. `tools/build-tasks.js` writes them into `ModTodo/Tasks.lua`. The game only reads that file at login or `/reload`, so new tasks arrive whenever you next do one of those anyway. Mod Todo never asks you to reload for them.
- **It pops up rarely and politely.** When you log on to a character (not on `/reload`), it offers one or two quick tests once you have settled in. After that, about once an hour, it offers a few more for your downtime. It waits until you've been out of combat for a while. It never pops up while you're dead, on a flight, in a cutscene, or casting or channeling. Typing in chat doesn't count: the panel never takes your keyboard focus. Fishing without a lure is the exception: that counts as downtime, so a single quick test may pop up. With a lure on the pole, it waits. Opening a mailbox, the AH, a vendor, the bank or a trainer, or entering a zone a task needs, offers the tasks that fit right away. Tasks that need a `/reload` only appear while you're resting in a city or inn.
- **Six answers per task:**
  - **Did it:** for tasks the addon can confirm itself. Mod Todo watches the other addon's test journal and closes the task when it proves the step.
  - **Passed:** for tasks only your eyes can confirm. A task shows either Did it or Passed, never both.
  - **Passed, but...:** the test passed, but something around it misbehaved. Write what in the note. (Did it, but... on a task that confirms itself.)
  - **Failed:** always available, with a note.
  - **Wrong scenario:** Mod Todo got the situation wrong. It saves what it saw, so the task's tags get fixed.
  - **Bad time:** not now, and why: busy with external testing or dev, questing, farming, a dungeon or nearby, busy with work, not enough time, or other (write why). That test moves a little down the list and waits an hour, and nothing else pops up on its own for 10 minutes (an hour for external testing), so you can get on with what you were doing. Each Bad time lowers it a bit more, up to three times.
- **Every test says about how long it takes** (`~3 min`), and the popup's title adds up its tests. The login popup, and a popup while you fish, prefer tests of a minute or less.
- **Tests that need a reload or another character come in two parts.** Part 1, marked **SETUP**, is the doing: click **Done** when you have. Part 2, marked **VALIDATION**, is the check. It waits for your next `/reload`, your next login, or a login on a different character, whichever the test needs (its row says which), and then comes first. You never have to reload on purpose.
- **You pick which mods ship next.** Once a day, from noon and at a quiet moment, a small window lists every mod you develop (each addon repo in `~/code`), with how many tests each has waiting. Order them with the arrows and mark one Urgent if you like. Your order decides which tests come first: the top three mods get a strong lift, and every other mod you ordered a small one, so even near the bottom your order breaks ties. An Urgent mod's tests come before every other mod's backlog, even a test waiting for the window you just opened. The tools see your order too, through `tools/harvest.js`.
- **Answers reach your tools within minutes.** Your first answer each session turns on the game's chat log (what `/chatlog` does), and each answer leaves one grey `[MTD]` line in chat. `tools/chatlog.js` reads only those lines from `Logs\WoWChatLog.txt`, so a fix can start before you log out. Turn it off in settings, or with `/chatlog`.
- **It learns your batch size.** It starts from your setting (1–5 tasks per popup) and adjusts to how many you actually get through. It tracks this separately for cities, the open world and instances.
- **It learns when you're busy.** Say Bad time (or close the popup) a few times at the same kind of moment, say whenever the mailbox opens in a city, and tests stop popping up there on their own for a while. The reason you pick says what to learn: the time of day (busy with work), what you're doing (questing, farming, dungeons, which it notices from the game's own events), the group you're in, or that you're short on time (then only quick tests). Answering tests you asked for with `/mtd now` teaches it good moments too. `/mtd moments` shows what it learned.
- **All your open tests in one window:** `/mtd tasks` lists them with level, tier and how well each fits now; sort by any column, and click one to take it now.
- **Works with LagLens (optional):** with LagLens installed, Mod Todo's own work (ticks, scans, rankings) and state show up in its lag snapshots and `/laglens api`, for debugging a hitch. Without it, nothing changes.
- **Sort like most sites:** click a column on the Features, Backlog or Totals tab to sort by it, with your earlier order breaking ties; click again to reverse. Default order puts it back.
- **Everything has a priority level,** P0 (fire) to P5+ (simmering), shown on each test and on the Features and Backlog tabs, and every list sorts by it first. Click a level to pick another from a dropdown: your choice sticks, and `tools/harvest.js` lists it so you can write it into the checklist or backlog.
- **What blocks a release comes first.** A test that checks a bug fix (**BUG RE-TEST**) comes before anything else, then tests that block a mod's Beta or release (**BLOCKS BETA**, **BLOCKS RELEASE**; a little sooner when that mod has a Beta out), and the testing backlog last.
- **Rare chances come first.** A test whose scenario rarely comes up is offered first when it does, even at a moment you're usually busy, marked **RARE CHANCE**.
- **Mods you're using come first.** A mod whose window you just used, or whose test journal just wrote something, gets its tests offered a little sooner.
- **Mods whose features have waited longest come first,** after the order you set: a point a week a feature has gone unreleased, up to 3.
- **It shows your mods' features at login,** from their backlog (the Backlog tab) through in development (open `feature/` or `feat/` pull requests), not released, alpha and Beta to released. Each character login, once you've settled in, a window lists the features of your public mods that aren't released yet (red) or are in a Beta (yellow), oldest first; released ones (green) are hidden unless you tick Show released. A Totals tab counts them per mod and overall. `/mtd features` opens it any time.
- **It counts your play days per mod version.** Each day you play at least 5 minutes with one of your mods loaded, its installed version gets that date (only the date). A Beta is promoted after 3 such days, and `tools/ready.js` says which mods are there.
- **Every answer saves the moment:** the time, zone, class and level, whether you're resting, in an instance or a group (and whether friends or guildies are in it, counted, never named), the part of the day and weekday or weekend, whether you've been questing, farming or in a dungeon, whether you're mounted, which windows are open, and how long since your last fight. It never saves character, realm or player names.

## Commands

New here? Type `/mtd demo` for a two-minute tour with made-up tests: it shows the popup and every window, and saves nothing.

`/mtd` (or `/modtodo`):

| Command | Does |
|---|---|
| `/mtd demo` | A tour of Mod Todo with made-up tests (`next`, `back`, `off`, or a step: `tests`, `features`, `priority`, `settings`) |
| `/mtd whatsnew` | What's new in this version, with Take the tour |
| `/mtd now` | Show tests that fit right now (also a keybinding) |
| `/mtd tasks` | Every open test in a window; click one to take it now |
| `/mtd list` | List open tasks and whether each fits right now |
| `/mtd status` | When the next popup is due, the learned batch size, and counts |
| `/mtd features` | Your mods' features and where each stands, with Backlog and Totals tabs |
| `/mtd moments` | What it learned about when you're busy (`reset` forgets it) |
| `/mtd priority` | Order your mods for the next rollout (also asked once a day, starting from the predicted order, and a button in settings) |
| `/mtd settings` or `/mtd options` | Settings |
| `/mtd log off\|basic\|verbose` | Chat logging |
| `/mtd ping` | Leave a test `[MTD]` line in the chat log |
| `/mtd export` | Your results as text to copy, for helpers without the tools |
| `/mtd test` | Self-tests |

## For helpers

Install the zip you were sent; it includes the tasks. (A zip from CurseForge or the GitHub releases page has an empty task list: fill it with `tools/build-tasks.js`.) After playing, either send the `WTF\Account\YOUR_ACCOUNT\SavedVariables\ModTodo.lua` file, or type `/mtd export` and paste the text.

## Support

Found a bug or have an idea? Open an issue on [GitHub](https://github.com/MatthewSokol/ModTodo/issues) or leave a comment on the [CurseForge page](https://www.curseforge.com/wow/addons/mod-todo).

## License

MIT
