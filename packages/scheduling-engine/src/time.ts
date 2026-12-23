/**
 * Pure IANA timezone conversion helpers using Intl.DateTimeFormat.
 * Zero external dependencies; deterministic across host timezones.
 */

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

/** Returns timezone offset in minutes (UTC -> local), e.g. +330 for Asia/Kolkata. */
export function getTimeZoneOffsetMinutes(utcMs: number, timeZone: string): number {
  const parts = getFormatter(timeZone).formatToParts(new Date(utcMs));
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const hour = (map.hour ?? 0) === 24 ? 0 : (map.hour ?? 0);
  const asUtc = Date.UTC(
    map.year ?? 1970,
    (map.month ?? 1) - 1,
    map.day ?? 1,
    hour,
    map.minute ?? 0,
    map.second ?? 0,
  );
  return Math.round((asUtc - utcMs) / 60_000);
}

/** Converts a local wall-clock date ("YYYY-MM-DD") and time ("HH:MM") to UTC ms. */
export function localToUtcMs(dateStr: string, timeStr: string, timeZone: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const naiveUtc = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0);
  // Two-pass adjustment handles DST transitions cleanly.
  const firstOffset = getTimeZoneOffsetMinutes(naiveUtc, timeZone);
  const candidate = naiveUtc - firstOffset * 60_000;
  const secondOffset = getTimeZoneOffsetMinutes(candidate, timeZone);
  return naiveUtc - secondOffset * 60_000;
}

/** Returns weekday (0=Sunday..6=Saturday) for a local calendar date string YYYY-MM-DD. */
export function weekdayOfDate(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
}

/** Iterates YYYY-MM-DD dates inclusively from fromDate to toDate. */
export function enumerateDates(fromDate: string, toDate: string): string[] {
  const out: string[] = [];
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  const start = Date.UTC(fy ?? 1970, (fm ?? 1) - 1, fd ?? 1);
  const end = Date.UTC(ty ?? 1970, (tm ?? 1) - 1, td ?? 1);
  for (let ms = start; ms <= end; ms += 86_400_000) {
    out.push(new Date(ms).toISOString().slice(0, 10));
  }
  return out;
}

/** Half-open interval overlap check: [aStart, aEnd) overlaps [bStart, bEnd). */
export function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

