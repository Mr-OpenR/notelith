# Notelith vs Obsidian

Obsidian is a mature, popular note-taking app, and it inspired many of Notelith's ideas.
Notelith is a young, independent, **open-source** project that works with the same kind of
notes: a folder of Markdown files. This page compares them honestly. Notelith is newer, and
Obsidian has more features today.

> Notelith is not affiliated with or endorsed by Obsidian or Dynalist Inc. "Obsidian" is
> their trademark. Facts about Obsidian below come from its public website and app listings
> as of December 2026. Please open an issue if anything is out of date.

## At a glance

| | **Notelith 0.1** | **Obsidian** |
| --- | --- | --- |
| Licence | **MIT, open source**. Read, change and share the code. | Proprietary, closed source. Its plugin API type definitions are MIT. |
| Price | Free | Free for personal and commercial use. Paid add-on services (Sync, Publish) and optional paid licences. |
| Where notes live | A folder of `.md` files on your computer | A folder of `.md` files on your computer |
| Opens the other's notes | Opens Obsidian vaults unchanged (wiki links, embeds, tags, properties, callouts, block links) | Opens Notelith vaults (plain Markdown) |
| App settings stored in | `.notelith/` (never touches `.obsidian/`) | `.obsidian/` |
| Desktop platforms | Windows, macOS, Linux | Windows, macOS, Linux |
| Mobile apps | Planned | iOS and Android |
| Built with | Tauri (Rust) + system web view, small installer (a few MB) | Electron (bundles its own Chromium) |
| Arabic / right-to-left | Arabic interface and fully mirrored layout from day one; direction set per line | Right-to-left text supported |
| Interface languages | English, Arabic, Simplified Chinese | Many (community translations) |
| Links from other apps | `notelith://` open / new / append / daily / search | `obsidian://` URI |
| Send to other apps | Copy as formatted text, HTML export, print / PDF | PDF export; more through plugins |
| Maturity | New (first release December 2026) | Mature (since 2020), very large community |

## Features

| Feature | Notelith 0.1 | Obsidian |
| --- | --- | --- |
| Markdown editor with live formatting | ✅ (headings, bold, links, tags, checkboxes; symbols shown on the edited line) | ✅ (more complete Live Preview) |
| Reading view | ✅ | ✅ |
| Wiki links, heading and block links, aliases | ✅ | ✅ |
| Embeds (notes, sections, images) | ✅ | ✅ (also PDF, audio, video) |
| Backlinks and unlinked mentions | ✅ | ✅ |
| Update links on rename and move | ✅ | ✅ |
| Tags, nested tags, tag panel | ✅ | ✅ |
| Outline, outgoing links | ✅ | ✅ |
| Full-text search with operators | ✅ (phrases, `tag:`, `path:`, `file:`) | ✅ (more operators) |
| Quick switcher, command palette | ✅ | ✅ |
| Graph view | ✅ global | ✅ global and local |
| Callouts, math, footnotes, code highlighting | ✅ | ✅ |
| Diagrams (Mermaid-style) | Planned | ✅ |
| Daily notes, templates | ✅ | ✅ |
| Tabs, split panes, history | ✅ | ✅ (also pop-out windows, stacked tabs) |
| Note properties editor (frontmatter UI) | Planned (YAML is shown and edited as text) | ✅ |
| Canvas (whiteboard) | Planned, open JSON Canvas format | ✅ |
| Database views over properties | Planned | ✅ (Bases) |
| PDF viewer | Planned (opens in your default app) | ✅ |
| Themes | Light and dark | Light, dark, many community themes |
| Plugins | Planned, **with permissions and a sandbox** | ✅ Thousands of community plugins, with full access to your computer |
| Sync between devices | Works with any folder sync tool (OneDrive, Dropbox, Git). Built-in open sync planned. | Paid Obsidian Sync, or any folder sync tool |
| Publish notes as a website | Planned: static-site export you host anywhere | Paid Obsidian Publish |
| Command-line / scripting | Planned | ✅ |

## What Notelith does differently

- **Open source.** Anyone can audit the code, fix bugs, translate it or build on it. Nobody can
  take it away from you: if the project stopped, the code would still be here.
- **Safer plugins (planned).** Obsidian plugins can do anything your user account can do.
  Notelith plugins will declare what they need, you approve it, and they run isolated.
- **Small and light.** It uses the web engine already on your system instead of shipping a
  browser, so installers are a few megabytes.
- **Arabic and right-to-left first.** The whole interface is translated and mirrored, shortcuts
  work on Arabic keyboards, and search ignores Arabic diacritics.
- **No lock-in for extras (planned).** Sync and website publishing are planned as open,
  self-hostable features rather than paid services.

## When to choose which

- Choose **Obsidian** if you need its full feature set today: mobile apps, canvas, Bases, PDF
  annotations, a huge plugin and theme ecosystem, and a mature, well-supported app.
- Choose **Notelith** if you want open-source software you can inspect and change, a small app,
  a first-class Arabic experience, or want to help build an open alternative.

Because both apps store notes as plain Markdown files, you do not have to choose forever. You
can open the same folder in either app.
