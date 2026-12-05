---
trigger: always_on
description: CodeSlay low-token navigation, modular <200 line discipline, and CODESLAY_MAP.md synchronization rules
---

# CodeSlay Low-Token Engineering Rules

1. **ALWAYS read `CODESLAY_MAP.md` first** before running any broad codebase search (`find`, wide `grep`, or opening multiple files).
2. **NEVER read entire files > 200 lines.** Use targeted symbol lookup (`rg -n`), `.codeslay-index.xml`, or line ranges from `CODESLAY_MAP.md`, and read only the needed line window (`<= 150` lines).
3. **Keep every new CodeSlay file modular and strictly under 200 lines** under `app/lib/codeslay/` and `app/components/codeslay/`. Split helpers/services rather than growing large files.
4. **Auto-update `CODESLAY_MAP.md`** (paths, exported symbols, and line numbers) whenever any file or route is added, renamed, or modified, and refresh `.codeslay-index.xml` via `npm run index:code` after structural changes.
