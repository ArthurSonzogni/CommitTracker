export type ActivityMode = "both" | "author" | "review";

export interface ActivityCommit {
  timeMs: number;
  kind: "author" | "review" | string;
}

export interface ActivityCounts {
  author: number;
  review: number;
}

export interface DayCell {
  week: number;
  weekday: number;
  dateStr: string;
  author: number;
  review: number;
  total: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface WeekCell {
  year: number;
  week: number;
  startLabel: string;
  endLabel: string;
  author: number;
  review: number;
  total: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface YearWeekRow {
  year: number;
  total: number;
  cells: WeekCell[];
}

export interface MonthLabel {
  month: number;
  label: string;
  week: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const MONTHS = [
  "Jan", "Feb", "Mar", "Apr",
  "May", "Jun", "Jul", "Aug",
  "Sep", "Oct", "Nov", "Dec",
] as const;

export function countForMode(counts: ActivityCounts, mode: ActivityMode): number {
  if (mode === "author") return counts.author;
  if (mode === "review") return counts.review;
  return counts.author + counts.review;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

export function weeksInYear(year: number): number {
  const jan1Offset = new Date(Date.UTC(year, 0, 1)).getUTCDay();
  return Math.floor((daysInYear(year) - 1 + jan1Offset) / 7) + 1;
}

export function formatUtcIsoDate(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${WEEKDAYS[d.getUTCDay()]}, ${y}-${m}-${day}`;
}

export function formatShortUtcDate(ms: number): string {
  const d = new Date(ms);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/**
 * Bucket commits by UTC year -> dayOfYear (0..365).
 */
export function bucketCommitsByDay(
  commits: readonly ActivityCommit[],
): Map<number, Map<number, ActivityCounts>> {
  const perYear = new Map<number, Map<number, ActivityCounts>>();
  for (const commit of commits) {
    if (commit.kind !== "author" && commit.kind !== "review") continue;
    const t = commit.timeMs;
    if (!Number.isFinite(t)) continue;
    const d = new Date(t);
    const year = d.getUTCFullYear();
    const jan1Ms = Date.UTC(year, 0, 1);
    const dayOfYear = Math.floor((t - jan1Ms) / DAY_MS);
    if (dayOfYear < 0 || dayOfYear > 365) continue;

    let yearMap = perYear.get(year);
    if (!yearMap) {
      yearMap = new Map();
      perYear.set(year, yearMap);
    }
    let entry = yearMap.get(dayOfYear);
    if (!entry) {
      entry = { author: 0, review: 0 };
      yearMap.set(dayOfYear, entry);
    }
    if (commit.kind === "author") entry.author++;
    else entry.review++;
  }
  return perYear;
}

/**
 * Compute 4 ascending thresholds for non-zero values so levels 1..4 distribute
 * cleanly without extreme outliers crushing typical days/weeks.
 */
export function computeLevelThresholds(nonZeroValues: readonly number[]): [number, number, number, number] {
  if (nonZeroValues.length === 0) return [1, 2, 3, 4];
  const sorted = [...nonZeroValues].sort((a, b) => a - b);
  const p98 = sorted[Math.floor((sorted.length - 1) * 0.98)] ?? 1;
  const maxVal = Math.max(1, p98);
  return [
    1,
    Math.max(2, Math.ceil(maxVal * 0.25)),
    Math.max(3, Math.ceil(maxVal * 0.5)),
    Math.max(4, Math.ceil(maxVal * 0.78)),
  ];
}

export function levelForValue(
  value: number,
  thresholds: readonly [number, number, number, number],
): 0 | 1 | 2 | 3 | 4 {
  if (value <= 0) return 0;
  if (value >= thresholds[3]) return 4;
  if (value >= thresholds[2]) return 3;
  if (value >= thresholds[1]) return 2;
  return 1;
}

export function monthLabelsForYear(year: number): MonthLabel[] {
  const jan1Ms = Date.UTC(year, 0, 1);
  const offset = new Date(jan1Ms).getUTCDay();
  const labels: MonthLabel[] = [];
  for (let m = 0; m < 12; m++) {
    const firstOfMonth = Date.UTC(year, m, 1);
    const dayIdx = Math.floor((firstOfMonth - jan1Ms) / DAY_MS);
    const week = Math.floor((dayIdx + offset) / 7);
    // Avoid overlapping labels if a month starts in the same or adjacent column.
    if (labels.length > 0 && week - labels[labels.length - 1]!.week < 2) {
      continue;
    }
    labels.push({ month: m, label: MONTHS[m]!, week });
  }
  return labels;
}

/**
 * Build the full GitHub-style daily grid (every calendar day of `year`) plus
 * the total for that year in the selected mode.
 */
export function buildDailyGrid(
  year: number,
  perYear: Map<number, Map<number, ActivityCounts>>,
  mode: ActivityMode,
  thresholds: readonly [number, number, number, number],
): { cells: DayCell[]; total: number } {
  const jan1Ms = Date.UTC(year, 0, 1);
  const jan1Offset = new Date(jan1Ms).getUTCDay();
  const totalDays = daysInYear(year);
  const yearMap = perYear.get(year);

  const cells: DayCell[] = [];
  let total = 0;

  for (let dayOfYear = 0; dayOfYear < totalDays; dayOfYear++) {
    const ms = jan1Ms + dayOfYear * DAY_MS;
    const weekday = (jan1Offset + dayOfYear) % 7;
    const week = Math.floor((dayOfYear + jan1Offset) / 7);
    const raw = yearMap?.get(dayOfYear) ?? { author: 0, review: 0 };
    const value = countForMode(raw, mode);
    total += value;
    cells.push({
      week,
      weekday,
      dateStr: formatUtcIsoDate(ms),
      author: raw.author,
      review: raw.review,
      total: value,
      level: levelForValue(value, thresholds),
    });
  }

  return { cells, total };
}

/**
 * Build multi-year per-week rows (newest year first). Each week column aligns
 * 1:1 with the daily grid's `week = Math.floor((dayOfYear + jan1Offset) / 7)`.
 */
export function buildWeeklyRows(
  years: readonly number[],
  perYear: Map<number, Map<number, ActivityCounts>>,
  mode: ActivityMode,
): { rows: YearWeekRow[]; thresholds: [number, number, number, number] } {
  const rawRows: {
    year: number;
    weekCounts: { week: number; author: number; review: number; startMs: number; endMs: number }[];
  }[] = [];
  const nonZeroWeekly: number[] = [];

  for (const year of years) {
    const jan1Ms = Date.UTC(year, 0, 1);
    const jan1Offset = new Date(jan1Ms).getUTCDay();
    const totalDays = daysInYear(year);
    const numWeeks = Math.floor((totalDays - 1 + jan1Offset) / 7) + 1;
    const yearMap = perYear.get(year);

    const weekCounts = Array.from({ length: numWeeks }, (_, week) => {
      const firstDay = Math.max(0, week * 7 - jan1Offset);
      const lastDay = Math.min(totalDays - 1, week * 7 + 6 - jan1Offset);
      return {
        week,
        author: 0,
        review: 0,
        startMs: jan1Ms + firstDay * DAY_MS,
        endMs: jan1Ms + lastDay * DAY_MS,
      };
    });

    if (yearMap) {
      for (const [dayOfYear, counts] of yearMap.entries()) {
        const week = Math.floor((dayOfYear + jan1Offset) / 7);
        const bucket = weekCounts[week];
        if (!bucket) continue;
        bucket.author += counts.author;
        bucket.review += counts.review;
      }
    }

    for (const bucket of weekCounts) {
      const v = countForMode(bucket, mode);
      if (v > 0) nonZeroWeekly.push(v);
    }

    rawRows.push({ year, weekCounts });
  }

  const thresholds = computeLevelThresholds(nonZeroWeekly);

  const rows: YearWeekRow[] = rawRows.map(({ year, weekCounts }) => {
    let yearTotal = 0;
    const cells: WeekCell[] = weekCounts.map((b) => {
      const total = countForMode(b, mode);
      yearTotal += total;
      return {
        year,
        week: b.week,
        startLabel: formatShortUtcDate(b.startMs),
        endLabel: formatShortUtcDate(b.endMs),
        author: b.author,
        review: b.review,
        total,
        level: levelForValue(total, thresholds),
      };
    });
    return { year, total: yearTotal, cells };
  });

  return { rows, thresholds };
}
