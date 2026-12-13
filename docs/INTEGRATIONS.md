# Using Notelith with other apps

Notelith keeps notes as plain Markdown files, so any app can read them. On top of that, v0.2
adds ways for other apps to open, add to and receive notes.

## notelith:// links

Click or run one of these links (from a browser, email, chat, a task manager, a launcher, a
script or an automation tool) and Notelith opens and does the action. A second copy of the app
is never started: the request goes to the window that is already open.

| Link | What it does |
| --- | --- |
| `notelith://open?vault=My%20Notes&file=Projects/Plan` | Open a note. `vault` is the name or full path of a vault opened before; leave it out to use the open vault. |
| `notelith://open?file=Plan&heading=Next%20steps` | Open a note at a heading. Also `&block=abc` (for `^abc`) or `&line=12`. |
| `notelith://open?path=C:%5CNotes%5CPlan.md` | Open any file or folder on disk (its vault, then the note). |
| `notelith://new?file=Inbox/Idea&content=Buy%20milk` | Create a note with this text. Leave out `file` for an "Untitled" note. |
| `notelith://new?file=Log&content=Done&mode=append` | Add to the end of a note (`prepend` adds after the properties at the top, `overwrite` replaces it). Add `&silent=true` to save without opening it. |
| `notelith://daily?content=Called%20the%20client` | Open today's daily note and add a line to it. |
| `notelith://search?query=tag%3A%23project` | Open search with this query. |

Text in links must be URL-encoded (a space is `%20`, `#` is `%23`). For safety, links can only
name notes **inside** a vault, never in hidden folders such as `.notelith`, and only Markdown
notes can be created or changed.

**Copy a link to a note:** right-click it in the file list and choose **Copy Notelith link**, or
run **Copy Notelith link** from the command palette (**Ctrl+P**). Paste it into an email, a
Teams or Slack message, a calendar event, a task or a document; clicking it opens the note.

## Open files from Explorer, Finder and the command line

- The installers register Notelith for `.md` and `.markdown` files, so **Open with → Notelith**
  works. It opens the nearest folder above the file that is already a vault (it has a
  `.notelith` or `.obsidian` folder), otherwise the file's own folder, and then the file.
- From a terminal: `notelith path/to/folder` opens a folder as a vault, and
  `notelith path/to/note.md` opens a single note.

## Send a note to other apps

| Action | Where | Result |
| --- | --- | --- |
| **Copy as formatted text** (Ctrl+Shift+C) | File menu or command palette | Paste into Word, Outlook, Teams, Google Docs or an email with headings, lists, tables, code and images intact. Links to other notes become notelith:// links. |
| **Export as HTML** | File menu or command palette | One self-contained `.html` file (images embedded) that opens in any browser and can be emailed or uploaded. |
| **Print / save as PDF** (Ctrl+Shift+P) | File menu or command palette | Prints just the note. Choose "Save as PDF" (or "Microsoft Print to PDF") in the print dialog to make a PDF. |
| **Open with default app** | File menu or command palette | Opens a file (an image, a PDF, a spreadsheet…) in the app your system uses for it. Programs and scripts are never started this way. |
| **Show in file manager** | File menu or command palette | Shows the file in Explorer, Finder or your Linux file manager. |

## Sync tools and other editors

Notelith watches the vault folder. When another editor, Git, OneDrive, Dropbox, Syncthing or
any other tool changes a file, only that file is read again and its links are updated, so even
large vaults stay fast. Changes inside hidden folders (such as `.git`) are ignored.
