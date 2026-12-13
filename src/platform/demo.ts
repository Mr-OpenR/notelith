// SPDX-License-Identifier: MIT
// Sample notes for the demo vault (kept in memory, never saved).

const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14b8a6"/><stop offset="1" stop-color="#0f4c47"/></linearGradient></defs><rect x="24" y="24" width="464" height="464" rx="116" fill="url(#g)"/><path d="M160 356 L160 156 L352 356 L352 156" fill="none" stroke="#fff" stroke-opacity=".92" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/><circle cx="160" cy="356" r="36" fill="#fff"/><circle cx="160" cy="156" r="36" fill="#fff"/><circle cx="352" cy="356" r="36" fill="#fff"/><circle cx="352" cy="156" r="36" fill="#fbbf24"/></svg>`;

export function demoFiles(): Record<string, string | Uint8Array> {
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return {
    'Welcome.md': `---
tags: [start]
aliases: [Start here]
---
# Welcome to Notelith

Notelith keeps your notes as **plain Markdown files** in a folder you own. This demo vault lives in memory, so feel free to experiment.

![[notelith-logo.svg|96]]

## Try these
- [ ] Open [[Linking notes]] and follow a link
- [ ] Press **Ctrl+O** to jump to any note, or **Ctrl+P** for every command
- [ ] Open the [[Graph view]] from the left ribbon
- [ ] Switch to Arabic in Settings and read [[مرحبا بك]]
- [x] Read this note

> [!tip] Reading and editing
> Press **Ctrl+E** to switch between the editor and the reading view.

Other notes: [[Formatting guide]], [[Projects/Website relaunch]], [[Ideas/Reading list]]. A link to a note that does not exist yet looks like this: [[Someday maybe]]. Click it to create it.

#start #guide
`,
    'Linking notes.md': `# Linking notes

Type \`[[\` to link to another note. Notelith suggests names as you type.

- Link to a heading: [[Formatting guide#Callouts]]
- Give a link different text: [[Welcome|the welcome page]]
- Embed another note: see below.

![[Formatting guide#Tables]]

Every note shows its **backlinks** in the right sidebar: the notes that link to it. When you rename a note, every link to it is updated for you.

Tags like #guide and nested tags like #project/website group notes too.
`,
    'Formatting guide.md': `---
tags: [guide]
---
# Formatting guide

**Bold**, *italic*, ~~strikethrough~~, ==highlight== and \`inline code\`.

## Lists
1. First
2. Second
   - Nested item

## Callouts
> [!note] A note callout
> Use \`> [!note]\`, \`[!tip]\`, \`[!warning]\` or \`[!danger]\`.

> [!warning] Careful
> Warnings stand out.

## Code
\`\`\`ts
function greet(name: string) {
  return \`Hello, \${name}!\`;
}
\`\`\`

## Math
Inline math $e^{i\\pi} + 1 = 0$ and a block:

$$
\\int_0^1 x^2\\,dx = \\frac{1}{3}
$$

## Tables
| Feature | Status |
| --- | --- |
| Links and backlinks | Ready |
| Graph view | Ready |
| Plugins | Planned |

## Footnotes
Plain text files last for decades.[^1]

[^1]: You can open them with any text editor.

%% This is a comment. It only shows in the editor. %%
`,
    'Graph view.md': `# Graph view

The graph shows every note as a dot and every link as a line. Open it with the graph button in the left ribbon or **Ctrl+G**.

- Drag to move around, scroll to zoom.
- Click a dot to open that note.
- Type in the filter box to highlight matching notes.

Related: [[Linking notes]], [[Welcome]].
`,
    'Projects/Website relaunch.md': `---
status: active
due: 2027-01-15
tags: [project/website]
---
# Website relaunch

Goal: a faster, simpler site. See [[Ideas/Reading list]] for inspiration.

## Tasks
- [x] Collect requirements ^requirements
- [ ] Draft the new structure
- [ ] Review with the team

Meeting notes are in [[${iso}]].
`,
    'Ideas/Reading list.md': `# Reading list #ideas

- *How to Take Smart Notes*
- *The Pragmatic Programmer*
- *Designing Data-Intensive Applications*

Linked from [[Projects/Website relaunch]].
`,
    [`Daily/${iso}.md`]: `# ${iso}

- Started trying Notelith.
- Website meeting: agreed on [[Projects/Website relaunch#Tasks|the task list]].
`,
    'مرحبا بك.md': `---
tags: [عربي]
---
# مرحبًا بك في نوتليث

نوتليث يحفظ ملاحظاتك **ملفات Markdown عادية** في مجلد تملكه أنت.

## جرّب
- [ ] افتح [[ربط الملاحظات]]
- [ ] اضغط **Ctrl+O** للانتقال إلى أي ملاحظة
- [x] اقرأ هذه الملاحظة

> [!tip] نصيحة
> يدعم المحرر الكتابة من اليمين إلى اليسار، ويمكنك خلط العربية مع English في السطر نفسه.

الوسوم: #عربي #دليل
`,
    'ربط الملاحظات.md': `# ربط الملاحظات

اكتب \`[[\` لربط ملاحظة بأخرى. انظر [[مرحبا بك]] و [[Welcome]].

عند إعادة تسمية ملاحظة، تُحدَّث كل الروابط إليها تلقائيًا. #دليل
`,
    '欢迎使用.md': `---
tags: [中文]
---
# 欢迎使用 Notelith

Notelith 把你的笔记保存为**普通的 Markdown 文件**，存放在你自己的文件夹里。

## 试一试
- [ ] 打开 [[链接笔记]]
- [ ] 按 **Ctrl+O** 跳转到任意笔记
- [x] 阅读这条笔记

> [!tip] 提示
> 你可以在同一行中混用中文、English 和 العربية。

标签：#中文 #指南
`,
    '链接笔记.md': `# 链接笔记

输入 \`[[\` 即可链接到另一条笔记。参见 [[欢迎使用]]、[[Welcome]] 和 [[مرحبا بك]]。

重命名笔记时，所有指向它的链接都会自动更新。#指南
`,
    'Templates/Meeting.md': `# {{title}}

Date: {{date:dddd D MMMM YYYY}} at {{time}}

## Attendees
-

## Notes
-

## Action items
- [ ]
`,
    'notelith-logo.svg': new TextEncoder().encode(LOGO),
  };
}
