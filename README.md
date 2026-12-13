<p align="center">
  <img src="public/notelith.svg" width="96" height="96" alt="Notelith logo">
</p>

<h1 align="center">Notelith</h1>

<p align="center">
  <b>Your notes, as plain Markdown files you own. Linked, searchable, private.</b><br>
  Free and open source under the MIT License · Windows, macOS and Linux · English, العربية and 简体中文
</p>

<p align="center">
  <a href="https://github.com/Mr-OpenR/notelith/releases/latest"><b>⬇ Download</b></a> ·
  <a href="docs/COMPARISON.md">Notelith vs Obsidian</a> ·
  <a href="docs/INTEGRATIONS.md">Use with other apps</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

![Notelith editor with file list and backlinks](docs/screenshots/editor.png)

Notelith is a desktop app for writing notes and linking them together. Your notes stay
as ordinary `.md` files in a folder on your computer: no account, no cloud, no lock-in.
Any text editor can open them, today or in twenty years.

## About

Notelith is free and open-source software released under the MIT License, so you can use
it, study it, change it and share it. It is built with Tauri, Svelte and CodeMirror, and it
runs on Windows, macOS and Linux. The interface is available in English and Arabic
(right-to-left), and the app includes a built-in Settings → About page with the version,
licence and links to the source code and third-party licences.

Notelith is an independent project. It is not affiliated with, endorsed by or sponsored by
Obsidian or Dynalist Inc. See [docs/COMPARISON.md](docs/COMPARISON.md) for an honest
comparison with Obsidian.

<div dir="rtl" align="right">

### حول

نوتليث برنامج مجاني ومفتوح المصدر مرخّص برخصة MIT، لذلك يمكنك استخدامه ودراسته وتعديله
ومشاركته. بُني باستخدام Tauri وSvelte وCodeMirror، ويعمل على Windows وmacOS وLinux.
واجهة البرنامج متوفرة بالإنجليزية والعربية (من اليمين إلى اليسار)، ويتضمن البرنامج صفحة
«حول» داخل الإعدادات تعرض الإصدار والرخصة وروابط الشيفرة المصدرية وتراخيص الأطراف الأخرى.

نوتليث مشروع مستقل، وليس تابعًا لـ Obsidian ولا لشركة Dynalist Inc. ولا معتمدًا منهما.
للمقارنة الصريحة مع Obsidian راجع [docs/COMPARISON.md](docs/COMPARISON.md).

</div>

## Download and install (Windows)

1. Open the **[latest release](https://github.com/Mr-OpenR/notelith/releases/latest)**.
2. Download **`Notelith_<version>_x64-setup.exe`** (or the `.msi` if you prefer).
3. Run it. It installs for your user only, so no administrator rights are needed.
4. If Windows shows **"Windows protected your PC"**, click **More info → Run anyway**.
   This appears because the app is new and not yet code-signed. The installer is built
   from this repository by GitHub Actions, and you can check every line of the source.

Notelith uses Microsoft Edge WebView2, which is already part of Windows 10 and 11. On the
rare PC that lacks it, the installer downloads it from Microsoft.

**macOS:** download the `.dmg`. **Linux:** use the `.AppImage`, `.deb` or `.rpm`.

## What's new in v0.2

- **Faster with big vaults.** The link index now updates only what changed: creating, deleting
  or renaming a note in a 5,000-note vault went from about half a second to a few milliseconds,
  and search is about 8 times faster. Vaults open with one native call for the whole folder
  instead of one call per file, and the app starts with 38% less code to load.
- **Works with other apps.** `notelith://` links to open, create and add to notes from a browser,
  email, Teams, task managers or scripts; *Open with* and the command line; copy a note as
  formatted text for Word and Outlook; export to HTML; print or save as PDF; show in Explorer.
  See [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).
- **Chinese interface (简体中文)** next to English and Arabic, picked automatically from your system
  language. Tags work right after Chinese text and punctuation, and word counts count each Chinese
  character as one word.

## Features

**Your files, your folder**
- Open any folder of Markdown files as a *vault*. Existing Obsidian vaults open unchanged.
- Notelith keeps its own settings in a `.notelith` folder and never touches `.obsidian`.
- Deleted notes go to a `.trash` folder inside the vault, so you can get them back.
- Changes made by other apps (another editor, Dropbox, Git) are picked up automatically.

**Writing**
- The editor shows formatting as you type: headings, **bold**, *italic*, `code`, ==highlights==,
  [[links]], #tags and checkboxes. The Markdown symbols reappear on the line you are editing.
- Typing `[[` suggests note names, `[[Note#` suggests headings, and `#` suggests tags.
- Paste or drop an image to save it into the attachments folder and link it.
- **Ctrl+B** bold, **Ctrl+I** italic, **Ctrl+K** link, **Ctrl+Enter** checkbox.
- The reading view (**Ctrl+E**) shows callouts, tables, footnotes, math (KaTeX), syntax-highlighted
  code, embedded notes and sections (`![[Note#Heading]]`), and images.

**Connecting ideas**
- Wiki links `[[Note]]`, `[[Note#Heading]]`, `[[Note#^block]]`, `[[Note|alias]]` and normal Markdown links.
- **Backlinks**: see which notes link to the current one, plus *unlinked mentions* you can turn
  into links with one click.
- Outgoing links, the outline of headings, and a tag tree with nested tags (`#project/website`).
- **Graph view** of all notes and links. You can drag, zoom, filter and click to open.
- When you **rename or move** a note, every link to it is updated.

**Finding things**
- Quick switcher (**Ctrl+O**) with fuzzy matching that ignores accents and Arabic diacritics.
- Command palette (**Ctrl+P**) with every action.
- Full-text search (**Ctrl+Shift+F**) with `"phrases"`, `tag:#name`, `path:folder` and `file:name`.

**Everyday helpers**
- Daily notes (**Ctrl+Shift+D**) with your own date format and template.
- Templates (**Ctrl+Shift+T**) with `{{title}}`, `{{date}}`, `{{time}}` and `{{date:dddd D MMMM}}`.
- Tabs, split panes, back and forward history, and open tabs restored on restart.
- Light and dark themes, adjustable text size, readable line width.
- **English, Arabic and Chinese interface**. Arabic gets a fully mirrored right-to-left layout. Each
  line of a note picks its own direction, so Arabic, Chinese and English mix naturally.

**Working with other apps** ([details](docs/INTEGRATIONS.md))
- `notelith://` links open, create and add to notes from any app; **Copy Notelith link** makes one.
- *Open with → Notelith* for `.md` files, and `notelith <folder or file>` from a terminal.
- Copy a note as formatted text (**Ctrl+Shift+C**), export it as HTML, or print / save as PDF (**Ctrl+Shift+P**).
- Open attachments in their default app and show files in Explorer, Finder or your file manager.

| Reading view | Graph view | Arabic, dark theme |
| --- | --- | --- |
| ![Reading view](docs/screenshots/reading.png) | ![Graph view](docs/screenshots/graph.png) | ![Arabic interface in dark theme](docs/screenshots/arabic-dark.png) |

**More samples:** [24 step-by-step screenshots](docs/screenshots/samples/README.md) from the automated
click-through test (`scripts/ui-screenshots.py`): editor, reading view, embeds, search, autocomplete,
renaming with link updates, templates, daily notes, settings, and the Arabic interface.

## Keyboard shortcuts

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Quick switcher | Ctrl+O | ⌘O |
| Command palette | Ctrl+P | ⌘P |
| New note | Ctrl+N | ⌘N |
| Search all notes | Ctrl+Shift+F | ⌘⇧F |
| Toggle reading / editing | Ctrl+E | ⌘E |
| Graph view | Ctrl+G | ⌘G |
| Today's daily note | Ctrl+Shift+D | ⌘⇧D |
| Insert template | Ctrl+Shift+T | ⌘⇧T |
| Split right | Ctrl+\\ | ⌘\\ |
| Close tab | Ctrl+W | ⌘W |
| Rename note | F2 | F2 |
| Back / forward | Alt+← / Alt+→ | ⌥← / ⌥→ |
| Copy as formatted text | Ctrl+Shift+C | ⌘⇧C |
| Print / save as PDF | Ctrl+Shift+P | ⌘⇧P |
| Settings | Ctrl+, | ⌘, |

Shortcuts use the physical key position, so they also work with an Arabic keyboard layout.

## Roadmap

- **v0.2:** canvas boards (open [JSON Canvas](https://jsoncanvas.org) format), note properties editor,
  local graph, PDF viewer, more languages. *(Done in v0.2: speed, integrations with other apps, Chinese.)*
- **v0.3:** database views over note properties; **plugins with permissions**: each plugin
  declares what it needs (files, network, …), you approve it, and it runs in a sandbox.
- **v0.4:** sync without lock-in (Git, and end-to-end encrypted sync you can host yourself),
  export a vault as a static website, mobile apps.

See [docs/COMPARISON.md](docs/COMPARISON.md) for how Notelith compares with Obsidian today.

## Build from source

You need [Node.js 22+](https://nodejs.org) and [Rust (stable)](https://rustup.rs).
On Windows you also need the *Desktop development with C++* workload from the
Visual Studio Build Tools. On Linux, install the packages listed in
[Tauri's prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
git clone https://github.com/Mr-OpenR/notelith.git
cd notelith
npm ci
npm run tauri dev      # run the desktop app with live reload
npm run tauri build    # make installers in src-tauri/target/release/bundle
```

Run just the web interface (with the demo vault) using `npm run dev`. Other commands:
`npm test` (unit tests), `npm run check` (type check), `npm run licenses` (licence allowlist).

**Releases:** push a tag such as `v0.1.1`. GitHub Actions builds the installers for Windows,
macOS and Linux and attaches them to a GitHub Release.

### How the code is organised

| Folder | What is in it |
| --- | --- |
| `src/core/` | The vault, Markdown parser, link resolver, search. No user interface; fully unit-tested. |
| `src/editor/` | CodeMirror 6 editor: live formatting, autocomplete, shortcuts. |
| `src/render/` | Markdown → safe HTML for the reading view (sanitised with DOMPurify). |
| `src/ui/` | The interface (Svelte 5): workspace, panels, views, dialogs. |
| `src/platform/` | Storage back ends: the disk (via Tauri) and an in-memory demo vault. |
| `src/i18n/` | Interface text in English and Arabic. |
| `src-tauri/` | The small Rust desktop shell (window, file access, dialogs). |

## Contributing

Bug reports, translations and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.
In short: sign off your commits (`git commit -s`), write original code, and only add dependencies
with permissive licences.

## License and legal

Notelith is released under the [MIT License](LICENSE). The third-party open-source packages it
includes are listed with their licences in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
See [docs/LEGAL.md](docs/LEGAL.md) for how the project stays clean of copied code.

Notelith is an independent project. It is **not affiliated with or endorsed by Obsidian or
Dynalist Inc.** "Obsidian" is a trademark of Dynalist Inc. and is mentioned only to describe
compatibility. Notelith was built with AI assistance (Claude by Anthropic) and every change is
reviewed by the maintainer.
