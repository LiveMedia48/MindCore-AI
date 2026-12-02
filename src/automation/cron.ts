type CronField = { values: Set<number>; wildcard: boolean };

function parseField(source: string, min: number, max: number, sunday = false): CronField {
  const wildcard = source.split(",").some((part) => part === "*" || part === "*/1");
  const values = new Set<number>();
  for (const part of source.split(",")) {
    if (!part) throw new Error("Invalid empty cron list item");
    const [base, stepText] = part.split("/");
    if (stepText !== undefined && (!/^\d+$/.test(stepText) || Number(stepText) < 1)) throw new Error("Cron step must be a positive integer");
    const step = stepText === undefined ? 1 : Number(stepText);
    let start: number, end: number;
    if (base === "*") { start = min; end = max; }
    else if (/^\d+-\d+$/.test(base ?? "")) {
      const [left, right] = (base as string).split("-").map(Number);
      start = left!; end = right!;
      if (start > end) throw new Error("Cron ranges must not wrap");
    } else if (/^\d+$/.test(base ?? "")) {
      start = Number(base);
      end = stepText === undefined ? start : max;
    } else throw new Error("Invalid cron field");
    if (start < min || end > max) throw new Error("Cron field value is out of range");
    for (let value = start; value <= end; value += step) values.add(sunday && value === 7 ? 0 : value);
  }
  if (!values.size) throw new Error("Cron field has no values");
  return { values, wildcard };
}

type ParsedCron = { minute: CronField; hour: CronField; day: CronField; month: CronField; weekday: CronField };

export function parseCronExpression(expression: string): ParsedCron {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) throw new Error("Cron expression must contain five fields: minute hour day month weekday");
  return {
    minute: parseField(fields[0]!, 0, 59),
    hour: parseField(fields[1]!, 0, 23),
    day: parseField(fields[2]!, 1, 31),
    month: parseField(fields[3]!, 1, 12),
    weekday: parseField(fields[4]!, 0, 7, true)
  };
}

const weekdayIndex: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function localDateKey(parts: Record<string, string>): number {
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
}

function nextLocalDay(candidate: number, parts: Record<string, string>, formatter: Intl.DateTimeFormat): number {
  const year = Number(parts.year), month = Number(parts.month), day = Number(parts.day);
  const currentDate = localDateKey(parts);
  const localAsUtc = Date.UTC(year, month - 1, day, Number(parts.hour), Number(parts.minute));
  const offsetMs = localAsUtc - candidate;
  let next = Date.UTC(year, month - 1, day + 1, 0, 0) - offsetMs;
  if (next <= candidate) next = candidate + 60_000;
  for (let attempt = 0; attempt < 180; attempt += 1) {
    const nextParts = Object.fromEntries(formatter.formatToParts(new Date(next)).map((part) => [part.type, part.value]));
    const difference = (localDateKey(nextParts) - currentDate) / 86_400_000;
    const hour = Number(nextParts.hour), minute = Number(nextParts.minute);
    if (difference === 1 && hour === 0 && minute === 0) return next;
    if (difference === 1 && hour > 0) return next;
    if (difference === 1 && hour === 0 && minute > 0) next -= 60_000;
    else if (difference < 1) next += 60_000;
    else next -= 60_000;
  }
  return candidate + 24 * 60 * 60 * 1000;
}

export function nextCronOccurrence(expression: string, timezone = "UTC", afterMs = Date.now()): number {
  const cron = parseCronExpression(expression);
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
    hourCycle: "h23"
  });
  let candidate = Math.floor(afterMs / 60_000) * 60_000 + 60_000;
  let searchedMinutes = 0;
  const maxSearchMinutes = 8 * 366 * 24 * 60;
  while (searchedMinutes < maxSearchMinutes) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map((part) => [part.type, part.value]));
    const minute = Number(parts.minute), hour = Number(parts.hour), day = Number(parts.day), month = Number(parts.month);
    const weekday = weekdayIndex[parts.weekday ?? ""];
    const dayMatches = cron.day.values.has(day);
    const weekdayMatches = weekday !== undefined && cron.weekday.values.has(weekday);
    const calendarMatches = cron.day.wildcard && cron.weekday.wildcard ? true
      : cron.day.wildcard ? weekdayMatches
      : cron.weekday.wildcard ? dayMatches
      : dayMatches || weekdayMatches;
    if (!cron.month.values.has(month) || !calendarMatches) {
      const next = nextLocalDay(candidate, parts, formatter);
      const skipped = Math.max(1, Math.floor((next - candidate) / 60_000));
      candidate = next;
      searchedMinutes += skipped;
      continue;
    }
    if (!cron.minute.values.has(minute) || !cron.hour.values.has(hour)) {
      candidate += 60_000;
      searchedMinutes += 1;
      continue;
    }
    return candidate;
  }
  throw new Error("Cron expression has no occurrence within eight years");
}
