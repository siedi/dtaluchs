// Time ranges: Unix seconds, calendar periods in the zone of the installation.
import { localDayStart, parts } from "./zone"

export const DAY = 86_400
export const MAX_TS = 2 ** 32 // `ts` is UINTEGER, the server refuses anything beyond

/** The `ts` the server accepts for `from` and `to` (it takes `to` up to `MAX_TS`, 422 beyond and below 0). */
export const inBounds = (ts: number) => 0 <= ts && ts <= MAX_TS

/** First moment of the month of `ts` in the zone of the installation, for the month the calendar shows. */
export function monthOf(ts: number): Date {
  const p = parts(ts)
  return new Date(localDayStart(p.year, p.month, 1) * 1000)
}

export interface TimeRange {
  from: number
  to: number
}

/** The range of the data: first and last record, Unix seconds. */
export interface Stock {
  first_ts: number
  last_ts: number
}

/** A duration in seconds (`span`), whole calendar days (`days`), or neither: the whole stock. */
export interface Preset {
  key: string
  /** Seconds back from the end. */
  span?: number
  /** Calendar days in the zone of the installation, the first from 00:00, the last cut at the end. */
  days?: number
}

/** Quick choices of the range bar, the same on every page. */
export const PRESETS = [
  { key: "h48", span: 2 * DAY },
  { key: "d7", days: 7 },
  { key: "d30", days: 30 },
  { key: "y1", days: 365 },
  { key: "all" },
] as const satisfies readonly Preset[]

export type PresetKey = (typeof PRESETS)[number]["key"]

/** The quick choice with `key`. */
export function presetOf(key: PresetKey): Preset {
  return PRESETS.find((p) => p.key === key)!
}

/** Start of a calendar day in the zone, `month` from 0; month and day may run over the edge, `Date.UTC` normalises them. */
function calendarDay(year: number, month: number, date: number): number {
  const n = new Date(Date.UTC(year, month, date))
  return localDayStart(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate())
}

/**
 * Preset range ending one second after the last record. `days` start at 00:00 of the day `days − 1`
 * before the day of the last record, so the range holds that many calendar days, the last one cut at the
 * last record. `from` is never before the stock.
 */
export function presetRange(stock: Stock, preset: Preset): TimeRange {
  const to = stock.last_ts + 1
  let from = stock.first_ts
  if (preset.span !== undefined) from = to - preset.span
  else if (preset.days !== undefined) {
    const ref = parts(stock.last_ts)
    from = calendarDay(ref.year, ref.month - 1, ref.day - (preset.days - 1))
  }
  return { from: Math.max(stock.first_ts, from), to }
}

/** `from` and `to` of the URL when they make a range the server accepts, else the preset. */
export function rangeFromParams(
  params: URLSearchParams,
  stock: Stock,
  fallback: Preset,
): TimeRange {
  // Digits only: `Number("")` is 0, and " ", "0x10" and "1e3" are numbers too, none of them a time the link meant.
  const text = (name: string) => {
    const value = params.get(name)
    return value !== null && /^\d+$/.test(value) ? Number(value) : null
  }
  const from = text("from")
  const to = text("to")
  return from !== null && to !== null && inBounds(from) && from < to && inBounds(to) ? { from, to } : presetRange(stock, fallback)
}

export type CalendarKey =
  | "today" | "yesterday" | "week" | "last_week" | "month" | "last_month"
  | "quarter" | "last_quarter" | "year" | "last_year" | "all"

export const CALENDAR: readonly CalendarKey[] = [
  "today", "yesterday", "week", "last_week", "month", "last_month",
  "quarter", "last_quarter", "year", "last_year", "all",
]

/**
 * Calendar period relative to the day of the last record. Days begin at 00:00 in the zone of the
 * installation and have 23, 24 or 25 hours; weeks start on Monday. A running period ends one second
 * after the last record like `presetRange`, a closed one where the next period begins. `from` is
 * never before the stock.
 */
export function calendarRange(key: CalendarKey, stock: Stock): TimeRange {
  const end = stock.last_ts + 1
  const ref = parts(stock.last_ts)
  const [y, m, d] = [ref.year, ref.month - 1, ref.day]
  const quarter = m - (m % 3)
  const mondayOffset = (ref.weekday + 6) % 7
  // One period is calculated, not all of them: `matchRange` and the popover ask for one key at a time.
  const periods: Record<CalendarKey, () => [number, number]> = {
    today: () => [calendarDay(y, m, d), end],
    yesterday: () => [calendarDay(y, m, d - 1), calendarDay(y, m, d)],
    week: () => [calendarDay(y, m, d - mondayOffset), end],
    last_week: () => [calendarDay(y, m, d - mondayOffset - 7), calendarDay(y, m, d - mondayOffset)],
    month: () => [calendarDay(y, m, 1), end],
    last_month: () => [calendarDay(y, m - 1, 1), calendarDay(y, m, 1)],
    quarter: () => [calendarDay(y, quarter, 1), end],
    last_quarter: () => [calendarDay(y, quarter - 3, 1), calendarDay(y, quarter, 1)],
    year: () => [calendarDay(y, 0, 1), end],
    last_year: () => [calendarDay(y - 1, 0, 1), calendarDay(y, 0, 1)],
    all: () => [stock.first_ts, end],
  }
  const [from, to] = periods[key]()
  return { from: Math.max(stock.first_ts, from), to }
}

/** Key of the preset or calendar period a range equals, else `null`. A preset wins over a calendar period. */
export function matchRange(
  range: TimeRange,
  stock: Stock,
  presets: readonly Preset[],
): string | null {
  const same = (r: TimeRange) => r.from === range.from && r.to === range.to
  return (
    presets.find((p) => same(presetRange(stock, p)))?.key ??
    CALENDAR.find((k) => same(calendarRange(k, stock))) ??
    null
  )
}
