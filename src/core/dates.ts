// SPDX-License-Identifier: MIT
// Date formatting for daily notes and templates, without extra libraries.
// Tokens: YYYY YY MMMM MMM MM M DDDD DDD DD D dddd ddd HH H mm ss  [literal]

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

export function formatDate(date: Date, format: string, locale = 'en'): string {
  const parts: Record<string, () => string> = {
    YYYY: () => String(date.getFullYear()),
    YY: () => String(date.getFullYear()).slice(-2),
    MMMM: () => date.toLocaleString(locale, { month: 'long' }),
    MMM: () => date.toLocaleString(locale, { month: 'short' }),
    MM: () => pad(date.getMonth() + 1),
    M: () => String(date.getMonth() + 1),
    DDDD: () => pad(dayOfYear(date), 3),
    DDD: () => String(dayOfYear(date)),
    DD: () => pad(date.getDate()),
    D: () => String(date.getDate()),
    dddd: () => date.toLocaleString(locale, { weekday: 'long' }),
    ddd: () => date.toLocaleString(locale, { weekday: 'short' }),
    HH: () => pad(date.getHours()),
    H: () => String(date.getHours()),
    mm: () => pad(date.getMinutes()),
    ss: () => pad(date.getSeconds()),
  };
  return format.replace(/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DDDD|DDD|DD|D|dddd|ddd|HH|H|mm|ss/g, (token, literal) =>
    literal !== undefined ? literal : parts[token](),
  );
}

function dayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  return Math.floor((date.getTime() - start.getTime()) / 86_400_000);
}

/**
 * Fill a template: {{title}}, {{date}}, {{time}}, {{date:FORMAT}}, {{time:FORMAT}}.
 */
export function fillTemplate(template: string, vars: { title: string; date?: Date; dateFormat?: string; timeFormat?: string }): string {
  const now = vars.date ?? new Date();
  return template.replace(/\{\{\s*(title|date|time)(?::([^}]*))?\s*\}\}/gi, (_m, key: string, fmt?: string) => {
    const k = key.toLowerCase();
    if (k === 'title') return vars.title;
    if (k === 'date') return formatDate(now, fmt?.trim() || vars.dateFormat || 'YYYY-MM-DD');
    return formatDate(now, fmt?.trim() || vars.timeFormat || 'HH:mm');
  });
}
