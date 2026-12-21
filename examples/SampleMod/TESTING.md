# In-game test checklist

Mod Todo reads the rows below: an outline id, an optional tier tag (`[beta]`, `[release]`, `[backlog]`)
and an optional priority level (`[P0]`...`[P5]`). Tick a row (`- [x]`) once it passes.

## 1. Unit 0.1.0: hello

- 1.1 [beta] Type `/sample`: chat says "Sample Mod: hello (1)".
- 1.2 [release] Type `/sample` twice, then `/reload` and `/sample` again: the count carries on (4).
- 1.3 [backlog] [P4] In a capital city, type `/sample` while mounted: it still says hello.
