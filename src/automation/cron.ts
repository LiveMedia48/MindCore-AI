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

export function nextCronOccurrence(expression: string, timezone = "UTC", afterMs = Date.now()): number {
  const cron = parseCronExpression(expression);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
    hourCycle: "h23"
  });
  const start = Math.floor(afterMs / 60_000) * 60_000 + 60_000;
  const maxMinutes = 366 * 24 * 60;
  for (let offset = 0; offset < maxMinutes; offset += 1) {
    const candidate = start + offset * 60_000;
    const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map((part) => [part.type, part.value]));
    const minute = Number(parts.minute), hour = Number(parts.hour), day = Number(parts.day), month = Number(parts.month);
    const weekday = weekdayIndex[parts.weekday ?? ""];
    if (!cron.minute.values.has(minute) || !cron.hour.values.has(hour) || !cron.month.values.has(month)) continue;
    const dayMatches = cron.day.values.has(day);
    const weekdayMatches = weekday !== undefined && cron.weekday.values.has(weekday);
    const calendarMatches = cron.day.wildcard && cron.weekday.wildcard ? true
      : cron.day.wildcard ? weekdayMatches
      : cron.weekday.wildcard ? dayMatches
      : dayMatches || weekdayMatches;
    if (calendarMatches) return candidate;
  }
  throw new Error("Cron expression has no occurrence within 366 days");
}
