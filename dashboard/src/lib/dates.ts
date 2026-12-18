export const businessTimeZone = import.meta.env['VITE_BUSINESS_TIME_ZONE'] || 'Africa/Cairo';

export function businessDate(value = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: businessTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields['year']}-${fields['month']}-${fields['day']}`;
}

export function localMidnightUtc(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  const target = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  let candidate = target;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: businessTimeZone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(candidate));
    const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const represented = Date.UTC(Number(fields['year']), Number(fields['month']) - 1, Number(fields['day']), Number(fields['hour']), Number(fields['minute']), Number(fields['second']));
    const difference = target - represented;
    candidate += difference;
    if (difference === 0) break;
  }
  return new Date(candidate);
}

export function dateRange(from: string, to: string): { from: string; to: string } {
  const start = localMidnightUtc(from);
  const end = new Date(localMidnightUtc(addDays(to, 1)).getTime() - 1);
  return { from: start.toISOString(), to: end.toISOString() };
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const value = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

export function businessWeekday(date: string): number {
  const noon = localMidnightUtc(date);
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: businessTimeZone, weekday: 'short' }).format(noon);
  return ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as Record<string, number>)[weekday] ?? 0;
}

export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: businessTimeZone }).format(new Date(value));
}
