# Contributing to Notelith

Thank you for helping! Bug reports, translations, documentation and code are all welcome.

## Ground rules

1. **Write original code.** Never copy code, text, CSS or icons from Obsidian or any other
   closed-source app, and never copy from GPL/AGPL projects (for example Joplin or Logseq).
   Reading public documentation to understand a feature is fine; copying it is not.
2. **Permissive dependencies only.** New packages must pass `npm run licenses`
   (see [docs/LEGAL.md](docs/LEGAL.md)).
3. **Sign off your commits** with `git commit -s`. This adds a `Signed-off-by:` line, which
   certifies the [Developer Certificate of Origin](https://developercertificate.org/): you wrote
   the change or have the right to submit it under the MIT License.
4. **Keep notes safe.** Notelith edits people's files. Changes that write, move or delete files
   need tests in `tests/`.

## Getting started

```bash
npm ci
npm run dev          # web interface with the demo vault at http://localhost:5173
npm run tauri dev    # the desktop app (needs Rust; see README)
```

Before opening a pull request:

```bash
npm test             # unit tests (vitest)
npm run check        # type check (svelte-check)
npm run licenses     # licence allowlist
```

To check the interface by clicking through it (Python + Playwright):

```bash
npm run build && npx vite preview --port 4173 &
python scripts/ui-screenshots.py http://localhost:4173 /tmp/notelith-shots
```

## Where things are

- `src/core/`: vault, parser, links, search. No UI; add unit tests here.
- `src/editor/`: CodeMirror editor extensions.
- `src/render/`: Markdown to HTML for the reading view.
- `src/ui/`: Svelte components.
- `src/i18n/`: interface text. **Translations:** copy `en.ts` to a new file (e.g. `fr.ts`),
  translate the values, and register it in `src/i18n/index.svelte.ts`.
- `src-tauri/`: the Rust desktop shell. Keep it small and put logic in TypeScript.

## Style

- TypeScript strict mode, Svelte 5 runes.
- Use logical CSS properties (`margin-inline-start`, not `margin-left`) so right-to-left layouts work.
- All user-facing text goes through `t('key')`, with the key added to every language file.
- Start new files with `// SPDX-License-Identifier: MIT` (or `<!-- SPDX-License-Identifier: MIT -->`).
