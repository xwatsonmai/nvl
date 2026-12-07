# NVL (`.nvl`) — The Open Plain-Text File Format for Fiction Writing & Reading

[简体中文](./README.md) | **English** · [Format Specification (NVL_SPEC.md)](./NVL_SPEC.md) · [Official Desktop App: Peruse ↗](https://peruse.cc)

> **Screenwriters have `.fountain`. Programmers have syntax highlighting and symbol references. Technical writers have `.md`. Now, novelists have `.nvl`.**

**`.nvl` (Novel Format)** is an open, 100% plain-text compatible file format designed specifically for novelists, serial web-fiction authors, and AI-assisted storytelling:

- **Zero-markup structure & book-grade typography**: Natural recognition of `Part I`, `Chapter 1`, `Prologue`, `Epilogue` (and Chinese `第一卷` / `第一章`), automatic `2em` first-line paragraph indentation, and Apple Books-grade serif typography (`Iowan Old Style` / `Charter` / `Songti SC`).
- **Offline sub-millisecond automatic character detection**: Zero-configuration heuristic NER for both English and Chinese fiction—automatically highlights characters in a calm 7-color mineral ink palette and merges `Clara` + `Miss Vance` into `Clara Vance` (or `Dr. Finch` + `Elias` into `Elias Finch`) with strict word-boundary safety.
- **`⌘ + Click` cross-chapter character timeline**: Peek every chapter and surrounding dialogue context ("before · match · response") where a character or any of their aliases appeared, without giant popovers blocking your manuscript.
- **Clean-manuscript copy (`⌘A` → `⌘C`)**: Write inline plot notes and foreshadowing memos with `// ...`—excluded from word count and automatically stripped when copying to publishing platforms.
- **AI proofreading & continuity annotation protocol (`nvl-annotations/v1`)**: Quote-anchored (`quote` + optional `lineHint`) typo, line-polish, and plot-continuity marginalia with one-click accept & replace.

![English Fiction Typography & Automatic Character Alias Roster](./docs/images/04-english-roster.png)

---

> [!TIP]
> **Official Flagship Desktop Editor — [Peruse (轻阅)](https://peruse.cc)**
>
> Looking for the best lightweight native novel editor on **macOS & Windows**?
> **[Peruse](https://peruse.cc)** is the official native implementation of `.nvl`:
> - Distraction-free warm paper & quiet graphite themes ("nothing on screen except your manuscript").
> - Full-book folder tree with instant cross-chapter `⌘ + Click` character reference lookup across 100+ `.nvl` chapters and `⌃ -` jump-back.
> - Built-in file timeline (`⌘Y`) with gentle single-column diffs and one-click version restore.
> - Native CLI & MCP server (`peruse mcp`) so Claude Code, Cursor, and Antigravity can push editorial annotations directly onto your page.
>
> 👉 **Download Peruse at [https://peruse.cc](https://peruse.cc)**

---

## Visual Highlights

### Cross-Chapter Character Timeline (`⌘ + Click`)
![Cross-chapter character reference peek](./docs/images/02-character-peek.png)

### AI Proofreading, Line Polish & Plot Marginalia
![AI annotation floating review card and inline author notes](./docs/images/03-ai-annotations.png)

---

## Local Web Playground & Core Engine

```bash
pnpm install
pnpm test
pnpm dev
```

Licensed under the [MIT License](./LICENSE).
