// SPDX-License-Identifier: MIT
// A large synthetic vault for timing.
export function makeVault(n: number): Record<string, string> {
  const files: Record<string, string> = {};
  const words = 'alpha beta gamma delta café project meeting tower shift report concrete steel ملاحظة مشروع'.split(' ');
  for (let i = 0; i < n; i++) {
    const folder = `Area ${i % 40}/Sub ${i % 7}`;
    const lines = [`---`, `tags: [t${i % 30}]`, `aliases: [Alias ${i}]`, `---`, `# Note ${i}`];
    for (let j = 0; j < 30; j++) {
      lines.push(`${words[(i + j) % words.length]} text line ${j} links [[Note ${(i * 7 + j) % n}]] and #tag${j % 9} ${words[(i * j) % words.length]}`);
    }
    lines.push(`[[Missing ${i}]] [md](../Other.md)`);
    files[`${folder}/Note ${i}.md`] = lines.join('\n');
  }
  return files;
}
