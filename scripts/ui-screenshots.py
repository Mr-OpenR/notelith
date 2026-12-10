# SPDX-License-Identifier: MIT
"""
Click through Notelith in a real browser (Chromium via Playwright), using the
demo vault, and save a screenshot after each step. Fails if the page logs an
error. Used to check the interface and to produce docs/screenshots/samples/.

Usage:
  npm run build && npx vite preview --port 4173 &
  pip install playwright && python -m playwright install chromium
  python scripts/ui-screenshots.py [http://localhost:4173] [output-folder]
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173'
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else 'docs/screenshots/samples')
OUT.mkdir(parents=True, exist_ok=True)

errors: list[str] = []
steps: list[tuple[str, str]] = []


def main() -> int:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width': 1360, 'height': 820})
        page.on('console', lambda m: errors.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(f'page error: {e}'))
        n = 0

        def shot(name: str, caption: str):
            nonlocal n
            n += 1
            file = f'{n:02d}-{name}.png'
            page.screenshot(path=str(OUT / file))
            steps.append((file, caption))

        key = page.keyboard.press
        typ = page.keyboard.type
        wait = page.wait_for_timeout

        page.goto(BASE)
        wait(500)
        shot('welcome', 'Welcome screen (web build: demo vault only; the desktop app also opens and creates folders).')
        page.get_by_text('Try the demo vault').click()
        wait(900)
        shot('workspace-editor', 'Demo vault: file list, live editor with [[links]], checkboxes and tags, backlinks on the right.')
        key('Control+e'); wait(600)
        shot('reading-view', 'Reading view (Ctrl+E): embedded image, task list, callout, links (orange = note not created yet), tags.')
        page.locator('.markdown a.internal-link', has_text='Linking notes').first.click(); wait(700)
        shot('follow-link-embed', 'Following a link. The note embeds a section of another note (![[Formatting guide#Tables]]).')
        key('Control+o'); wait(300); typ('formatting'); wait(300)
        shot('quick-switcher', 'Quick switcher (Ctrl+O) with fuzzy matching.')
        key('Enter'); wait(700)
        shot('formatting-reading', 'Formatting guide in reading view: highlight, lists, callouts, code.')
        page.mouse.wheel(0, 700); wait(400)
        shot('formatting-reading-2', 'Math (KaTeX), tables and footnotes.')
        key('Control+e'); wait(600)
        shot('formatting-editor', 'The same note in the editor: formatting shown live, symbols hidden away from the cursor.')
        key('Control+g'); wait(3000)
        shot('graph', 'Graph view (Ctrl+G): drag, zoom, filter, click a dot to open the note.')
        key('Control+p'); wait(300); typ('daily'); wait(300)
        shot('command-palette', 'Command palette (Ctrl+P).')
        key('Escape'); wait(200)
        key('Control+Shift+F'); wait(300); typ('website'); wait(600)
        shot('search', 'Full-text search (Ctrl+Shift+F) with highlighted matches.')
        key('Control+n'); wait(500); typ('Meeting notes'); key('Enter'); wait(600)
        typ('Discussed [[Webs'); wait(600)
        shot('link-autocomplete', 'Typing [[ suggests notes; a new name can be created too.')
        key('Enter'); wait(200); typ(' and #proj'); wait(600)
        shot('tag-autocomplete', 'Typing # suggests existing tags.')
        key('Escape'); key('Enter'); typ('- [ ] follow up with **team**'); key('Enter'); typ('next line'); wait(900)
        shot('new-note', 'A new note: link, tag, checkbox and bold text, saved automatically.')
        key('Control+o'); typ('website relaunch'); key('Enter'); wait(700)
        shot('backlinks', 'Website relaunch: the new note now appears in its backlinks.')
        key('F2'); wait(300); key('Control+a'); typ('Site relaunch 2027'); key('Enter'); wait(1000)
        shot('rename-updates-links', 'Renaming a note updates every link to it ("Renamed. 4 links updated.").')
        key('Control+e'); wait(500)
        page.locator('.pane .tab-content:not(.hidden) .markdown .task-checkbox').nth(1).click(); wait(800)
        page.locator('.sidebar.right .icon-btn').nth(2).click(); wait(300)
        shot('task-toggle-outline', 'Ticking a checkbox in reading view writes it to the file. Outline panel on the right.')
        key('Control+n'); wait(500); typ('Weekly sync'); key('Enter'); wait(700)
        key('Control+Shift+T'); wait(400)
        shot('template-picker', 'Insert template (Ctrl+Shift+T).')
        key('Enter'); wait(700)
        shot('template-inserted', 'Template filled in: {{title}}, {{date:dddd D MMMM YYYY}} and {{time}}.')
        key('Control+Shift+D'); wait(600)
        key('Control+\\'); wait(300); key('Control+g'); wait(3000)
        shot('daily-note-split-graph', "Today's daily note (Ctrl+Shift+D) next to the graph in a split pane.")
        key('Control+,'); wait(400)
        shot('settings', 'Settings: theme, language, text size, editor, files, daily notes, shortcuts.')
        page.locator('.settings select').nth(1).select_option('ar')
        page.locator('.settings select').nth(0).select_option('dark')
        wait(400)
        shot('settings-arabic-dark', 'Settings in Arabic with the dark theme.')
        key('Escape'); wait(200)
        key('Control+o'); typ('مرحبا'); key('Enter'); wait(700)
        shot('arabic-editor', 'Arabic interface, mirrored right-to-left layout, Arabic note in the editor.')
        key('Control+e'); wait(600)
        shot('arabic-reading', 'The Arabic note in reading view, with a callout and tags.')
        browser.close()

    gallery = ['# Notelith screenshots', '', 'Produced by `scripts/ui-screenshots.py`, which clicks through the demo vault in Chromium.', '']
    for file, caption in steps:
        gallery += [f'### {caption}', '', f'![{caption}]({file})', '']
    (OUT / 'README.md').write_text('\n'.join(gallery), encoding='utf-8')

    if errors:
        print('Errors in the page:\n  ' + '\n  '.join(errors))
        return 1
    print(f'{len(steps)} screenshots saved to {OUT}, no errors.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
