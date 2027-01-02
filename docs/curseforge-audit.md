# CurseForge audit

Every change made to this project's CurseForge pages through the browser: the plan, the backup, the approvals, what was done and the review. Append only; entries are kept at least 2 weeks (wow-mod-seo `references/curseforge-ui.md` §5).

## 2026-12-22: create the project (1893177) and upload the 1.0.0 Release

- **Asked in chat:** "ok release it to curseforge" (after "let's mark it as 1.0.0 full release").
- **Plan:** approval page "Mod Todo CurseForge setup", 14 rows: 1.1-1.8 (create the project: game and class, name, summary, logo, category, comments, description, license and distribution), 2.1-2.3 (gallery: popup featured, features, priority, each with its listing caption), 3.1 (the description shows the three gallery images), 4.1 (upload `ModTodo-1.0.0.zip`: Release, 1.60.1 and 1.15.9, publish automatically once approved, the 1.0.0 changelog), 5.1 (TOC project id and website, in the repo).
- **Checks first:** signed in at 00:10 UTC; the slugs `mod-todo` and `modtodo` answered 404 (free).
- **Approved:** all 14 rows ticked and Proceed clicked on the page, 00:23:49 UTC. Every row's content hash matched the page. In chat with the approval: "we probably want to highlight that this is designed for agentic development and a brief blurb about how to wire your agent to populate these TODOs." That changes row 1.7's text, so the approved text went up as planned and the blurb comes back as its own row (6.1) for approval.
- **Backup:** none needed (new project). Before row 6.1: `docs/curseforge-backup/description-2026-12-22.md` (the saved description as Markdown; CurseForge stores it as the HTML render of that) and `docs/curseforge-backup/gallery-2026-12-22.json`.
- **Changes from the plan:**
  - The logo's crop box opened at about 80% of the image; I dragged it to the whole square before Save As Logo.
  - CurseForge also lists WoW Forever 1.60.2; the installed game is 1.60.1, as planned, so the file carries 1.60.1 and 1.15.9 only.
  - Saving row 3.1 turned the description from Markdown (type 5) into CurseForge's HTML (type 1). Headings, links, the nested list, the command table and the three images all came through.
- **Done:**
  - 1.1-1.8: project 1893177 created ("Project created successfully"). The server reads back the name "Mod Todo: Addon Testing", slug `mod-todo`, the summary, Development Tools, Allow Comments on. MIT, distribution to 3rd parties allowed. Description saved as the approved 78 lines, identical to the text on the page.
  - 2.1-2.3: three images uploaded (attachments 2455755, 2455756, 2455758), in gallery order; titles and descriptions as approved; only the popup is featured. Read back from the server.
  - 3.1: the description saved with the three images at their CurseForge addresses.
  - 4.1: `Mod Todo 1.0.0` added at 00:30:55 UTC (file 10514272): `ModTodo-1.0.0.zip`, Release, 1.60.1 and 1.15.9, publish automatically once approved, the 41-line 1.0.0 changelog.
  - 5.1: `## X-Curse-Project-ID: 1893177` and `## X-Website` added to ModTodo.toc on the `docs/curseforge-listing` branch, for the next version.
- **Review:** validation page "Mod Todo CurseForge check" (made 00:34 UTC, also holding row 6.1 for approval): waiting for the user's check. The public page answers 403 until a moderator approves the project, so no row could be proven on it yet.

## 2026-12-22: description, agentic development (row 6.1 on "Mod Todo CurseForge check")

- **Asked in chat:** "we probably want to highlight that this is designed for agentic development and a brief blurb about how to wire your agent to populate these TODOs", then "you mention Codex and Cursor but not Antigravity. let's get some google representation in there."
- **Plan:** row 6.1: the description becomes the README as it is now (101 lines): a new "Built for agentic development" section (Claude Code, Codex, Cursor or Google's Antigravity, plus the lines to paste into an agent's instructions file) and a link to the CurseForge page in Support. Shown as a diff on the page.
- **Backup:** `docs/curseforge-backup/description-2026-12-22.md`. Before saving, the server copy was the same length as right after the setup (12669 characters), so nothing had changed since that backup.
- **Approved:** row 6.1 ticked and Proceed clicked, 00:40:57 UTC; the row hash matched the page. In chat: "Ticked, proceed".
- **Done:** saved at 00:41:43 UTC. The server copy has the nine headings in order, the new section, the code block identical to the README's, both GitHub doc links, the CurseForge link, 3 images, the 12-row command table and the nested list. The editor showed the old text in CurseForge's own Markdown style (`*   ` bullets), as expected.
- **Review:** row 1.6 on "Mod Todo CurseForge check".

## 2027-01-02: description and LagLens relation (project 1893177)

- **Plan:** https://claude.ai/artifact/Hp4FHbjW3ToXEqqi8jtrjb, rows 1.1, 1.2, 1.3:
  - 1.1 replace the description
  - 1.2 LagLens (1888231) as an Optional Dependency by default
  - 1.3 the same on file 1.0.0 (10514272)
- **Approved:** every row ticked and "Proceed with UI driven update" clicked 2027-01-02 02:15:52 UTC; what was ticked matched each row.
- **Backup:** `docs/curseforge-backup/2027-01-02/`: description, summary, relations and newest files, read 02:16:59 UTC, before any change.
- **Done (project id and sign-in checked first):**
  - 1.1 description saved and read back 02:18:06 UTC: 2158 words the same as `docs/curseforge-description.md` at 649bd80, 10 headings, 3 pictures, no missing links.
  - 1.2 saved and read back 02:19:01 UTC.
  - 1.3 submitted and read back 02:20:45 UTC; name, Release type and game versions unchanged. Submitting the form re-saved its notes as HTML instead of Markdown; the words are unchanged.
- **Not done:** nothing.
- **Public pages:** at 02:32 UTC, signed out, the description matched word for word and the relations page listed the new ones.
- **Validation:** https://claude.ai/artifact/PixM95DRUgK2aeUt25GbRp, section 1, pending the user's check.
