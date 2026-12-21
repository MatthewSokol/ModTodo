# Sample Mod

A tiny addon for trying Mod Todo. Copy this folder into your code folder (Mod Todo's `codeDir`), make it a git repo (`git init`, `git add -A`, `git commit -m sample`), then from the Mod Todo repo:

```
node tools/checklists.js --addon SampleMod
node tools/queue.js add --addon SampleMod --step 1.1 --text "Type /sample: chat says hello (1)." --quick
node tools/build-tasks.js
```

Log in (or `/reload`): Mod Todo offers the test at the next quiet moment.
