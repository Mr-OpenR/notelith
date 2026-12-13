# Licensing and clean-room rules

_This is how the project stays legally clean. It is not legal advice._

## Notelith's licence

All Notelith code is under the [MIT License](../LICENSE). Every source file starts with
`SPDX-License-Identifier: MIT`.

## Written from scratch

- Notelith contains **no code, text, styles, icons or artwork from Obsidian**. The Obsidian app is
  closed source and was never opened, decompiled or copied.
- The public, MIT-licensed `obsidian-api` type definitions were read only as a list of features
  to aim for. None of their code or wording is in this repository, and Notelith uses its own API.
- Features and ideas (linking notes, backlinks, a graph) are not protected by copyright. The
  code, text and artwork that express them are, and all of that is written fresh here.
- File formats Notelith reads and writes are open: Markdown, YAML frontmatter, and
  [JSON Canvas](https://jsoncanvas.org) (MIT, free to implement).

## Trademarks

"Obsidian", its logo and its app icon are trademarks of Dynalist Inc. Notelith has its own
name, logo and design. We may say that Notelith "opens Obsidian vaults", but we never use
Obsidian's logo or suggest any connection.

## Third-party packages

Only packages under permissive licences may be shipped. The allowlist (in
`scripts/licenses.mjs`) is: MIT, MIT-0, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, 0BSD, Zlib,
CC0-1.0, Unlicense, Unicode-3.0, Unicode-DFS-2016, BSL-1.0, OFL-1.1 (fonts), BlueOak-1.0.0, PSF-2.0.

- `npm run licenses` checks every npm and Rust package and fails on anything else. It runs in CI.
- `npm run notices` regenerates [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) with each
  package's licence text. The file ships inside the installers.
- **MPL-2.0 exception:** a few Rust crates that the Tauri framework itself depends on
  (`cssparser`, `cssparser-macros`, `dtoa-short`, `option-ext`, `selectors`) are under MPL-2.0. MPL
  is "file-level" copyleft: it only covers those files. We use them unmodified, their source stays
  available on crates.io, and they do not affect Notelith's own MIT code.
- **Never allowed:** GPL, LGPL, AGPL, SSPL or "source-available" code. Similar apps such as Joplin
  and Logseq are AGPL, so do not copy code from them.

- **Desktop plugins added in v0.2:** `tauri-plugin-deep-link` and `tauri-plugin-single-instance`
  (MIT or Apache-2.0, taken as MIT) for notelith:// links and *Open with*. Their new dependencies
  are MIT, MIT-or-Apache-2.0, or CC0-1.0 (`tiny-keccak`, a public-domain dedication).
- **Fonts:** none are bundled. Chinese and Arabic text use the fonts already on the system
  (for example Microsoft YaHei and Segoe UI on Windows), so there is no font licence to follow.
- **Translations:** the English, Arabic and Simplified Chinese interface text was written for
  Notelith and is MIT like the rest of the code.

## Microsoft WebView2 (Windows)

On Windows the app draws its window with Microsoft Edge WebView2, a component of Windows itself.
It is not part of Notelith's code. When it is missing, the installer fetches it from Microsoft.

## AI assistance

Parts of Notelith were written with the help of an AI assistant (Claude, by Anthropic). Under
Anthropic's terms, rights in that output belong to the user. All code is reviewed by the
maintainer and released under the same MIT License.

## Contributions

Contributors certify the [Developer Certificate of Origin](https://developercertificate.org/) by
signing off their commits (`git commit -s`). See [CONTRIBUTING.md](../CONTRIBUTING.md).
