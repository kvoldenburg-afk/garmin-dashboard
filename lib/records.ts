/**
 * Personal-records wall: standard-distance bests, distance records and the history of when each was set.
 *
 * Without lap data, a "5 km" record is a whole run of about 5 km (4.95–6.5 km), timed by the clock
 * (incl. stops) and scaled to exactly 5 km. Longer runs don't count for shorter distances.
 */
import type { Activity } from "./types";
import { parseDay, startOfWeek, ymd } from "./metrics";

export interface Band { key: string; label: string; km: number; lo: number; hi: number }

export const RUN_BANDS: Band[] = [
  { key: "5k", label: "5 km", km: 5, lo: 4.95, hi: 6.5 },
  { key: "10k", label: "10 km", km: 10, lo: 9.9, hi: 12.5 },
  { key: "half", label: "Half marathon", km: 21.0975, lo: 20.9, hi: 24 },
  { key: "marathon", label: "Marathon", km: 42.195, lo: 41.8, hi: 46 },
];

export type PrKind = "time" | "distance";

export interface PrEvent {
  key: string;
  label: string;
  kind: PrKind;
  /** Seconds (time records) or km (distance records). */
  value: number;
  /** The record it beat, if any. */
  prev?: number;
  prevActivity?: Activity;
  activity: Activity;
}

const isOutdoorRun = (a: Activity) => a.sport === "run" && a.distanceKm > 0 && !/treadmill|indoor/i.test(a.rawType);

/** Clock time (incl. stops, like a race result). A run within 1.5% of the distance keeps its actual time;
 *  otherwise the time is scaled to the exact distance at that run's average clock pace. */
export function recordTime(a: Activity, km: number) {
  return Math.abs(a.distanceKm - km) / km <= 0.015 ? a.durationS : (a.durationS / a.distanceKm) * km;
}

/** Every time a record was set or beaten, oldest first. */
export function prHistory(acts: Activity[]): PrEvent[] {
  const sorted = [...acts].sort((x, y) => x.start.localeCompare(y.start));
  const best = new Map<string, { value: number; a: Activity }>();
  const out: PrEvent[] = [];
  const consider = (key: string, label: string, kind: PrKind, value: number, a: Activity) => {
    if (!isFinite(value) || value <= 0) return;
    const b = best.get(key);
    const better = !b || (kind === "time" ? value < b.value : value > b.value);
    if (!better) return;
    out.push({ key, label, kind, value, prev: b?.value, prevActivity: b?.a, activity: a });
    best.set(key, { value, a });
  };
  for (const a of sorted) {
    // Treadmill distance is an estimate, so it counts for distance but not for time records.
    if (isOutdoorRun(a)) {
      for (const band of RUN_BANDS) {
        if (a.distanceKm >= band.lo && a.distanceKm < band.hi) consider(band.key, band.label, "time", recordTime(a, band.km), a);
      }
    }
    if (a.sport === "run" && a.distanceKm > 0) consider("longest-run", "Longest run", "distance", a.distanceKm, a);
    if (a.sport === "ride" && a.distanceKm > 0) consider("longest-ride", "Longest ride", "distance", a.distanceKm, a);
  }
  return out;
}

/** Current record per key (the last event for each). */
export function currentRecords(events: PrEvent[]): Map<string, PrEvent> {
  const m = new Map<string, PrEvent>();
  events.forEach((e) => m.set(e.key, e));
  return m;
}

/** Activity id → labels of records it set (at the time it was done). */
export function prLabels(events: PrEvent[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  events.forEach((e) => m.set(e.activity.id, [...(m.get(e.activity.id) ?? []), e.label]));
  return m;
}

/** Biggest running week and month by distance. */
export function runVolumeRecords(acts: Activity[]) {
  const runs = acts.filter((a) => a.sport === "run" && a.distanceKm > 0);
  const week = new Map<string, number>(), month = new Map<string, number>();
  runs.forEach((a) => {
    const w = ymd(startOfWeek(parseDay(a.start)));
    week.set(w, (week.get(w) ?? 0) + a.distanceKm);
    const m = a.start.slice(0, 7);
    month.set(m, (month.get(m) ?? 0) + a.distanceKm);
  });
  const top = (x: Map<string, number>) => [...x.entries()].sort((a, b) => b[1] - a[1])[0];
  return { week: top(week), month: top(month) };
}
