export type ScheduleFrequency = 'daily' | 'weekly' | 'custom';
export type CleaningStatus = 'due' | 'done' | 'overdue';

export type ScheduleForStatus = {
  room_id: string;
  room_name: string;
  floor: number;
  schedule_id: string;
  frequency: ScheduleFrequency;
  days_of_week: number[] | null;
  window_start: string;
  window_end: string;
  is_active: boolean;
  assigned_to: string;
  scan_id: string | null;
  scanned_at: Date | string | null;
};

type ZonedDateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
};

const weekdayNumbers: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function zonedDateParts(date: Date, timeZone = 'UTC'): ZonedDateParts {
  const values = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(date);
  const parts = Object.fromEntries(values.map((part) => [part.type, part.value]));
  return {
    year: Number(parts['year']),
    month: Number(parts['month']),
    day: Number(parts['day']),
    hour: Number(parts['hour']),
    minute: Number(parts['minute']),
    second: Number(parts['second']),
    weekday: weekdayNumbers[parts['weekday'] ?? 'Sun'] ?? 0,
  };
}

export function getBusinessDate(date: Date, timeZone = 'UTC'): string {
  const parts = zonedDateParts(date, timeZone);
  return `${parts.year.toString().padStart(4, '0')}-${parts.month.toString().padStart(2, '0')}-${parts.day.toString().padStart(2, '0')}`;
}

function localTimeOnDate(date: Date, time: string, timeZone: string): Date {
  const parts = zonedDateParts(date, timeZone);
  const [hours, minutes, seconds = '0'] = time.split(':');
  const target = Date.UTC(parts.year, parts.month - 1, parts.day, Number(hours), Number(minutes), Number(seconds.split('.')[0]));
  let candidate = target;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const actual = zonedDateParts(new Date(candidate), timeZone);
    const represented = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    const difference = target - represented;
    candidate += difference;
    if (difference === 0) break;
  }
  return new Date(candidate);
}

export function scheduleRunsOn(schedule: Pick<ScheduleForStatus, 'frequency' | 'days_of_week'>, day: number): boolean {
  if (schedule.frequency === 'daily') return true;
  return schedule.days_of_week?.includes(day) ?? false;
}

export function calculateCleaningStatus(schedule: ScheduleForStatus, now: Date, timeZone = 'UTC'): CleaningStatus {
  if (schedule.scan_id) return 'done';
  if (now.getTime() > localTimeOnDate(now, schedule.window_end, timeZone).getTime()) return 'overdue';
  return 'due';
}

export function isScheduleDueOn(
  schedule: Pick<ScheduleForStatus, 'frequency' | 'days_of_week'>,
  date: Date,
  timeZone = 'UTC',
): boolean {
  return scheduleRunsOn(schedule, zonedDateParts(date, timeZone).weekday);
}

export function getScheduleWindow(
  schedule: Pick<ScheduleForStatus, 'window_start' | 'window_end'>,
  date: Date,
  timeZone = 'UTC',
) {
  return {
    start: localTimeOnDate(date, schedule.window_start, timeZone),
    end: localTimeOnDate(date, schedule.window_end, timeZone),
  };
}

export function getDateAtLocalNoon(date: string, timeZone = 'UTC'): Date {
  const [year, month, day] = date.split('-').map(Number);
  const target = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, 12, 0, 0);
  let candidate = target;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const actual = zonedDateParts(new Date(candidate), timeZone);
    const represented = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    const difference = target - represented;
    candidate += difference;
    if (difference === 0) break;
  }
  return new Date(candidate);
}
