/**
 * Manually logged gym workouts.
 *
 * You log muscle groups + a time window; the workout is saved as "pending".
 * On the next Garmin sync, the dashboard pulls that day's all-day heart rate,
 * cuts out the workout window and fills in avg/max HR and calories.
 * Training load then comes from the normal TRIMP path in metrics.ts (avg HR × duration).
 */
import type { Activity, HrSample, Muscle, Settings } from "./types";
import { MUSCLE_LABEL, MUSCLES } from "./types";

/** All-day HR is sampled roughly every 2 minutes outside recorded activities. */
const SAMPLE_GAP_MS = 2 * 60_000;
/** Treat gaps longer than this as missing data rather than one long sample. */
const MAX_GAP_MS = 5 * 60_000;
/** Stop retrying after this long if Garmin never delivers HR for the window. */
const GIVE_UP_MS = 3 * 24 * 3600_000;

const p2 = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DDTHH:mm:ss" (device-local) → epoch ms, using this browser's time zone. */
export function localToMs(s: string): number {
  const [d, t = "00:00:00"] = s.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [h, mi, sec = 0] = t.split(":").map(Number);
  return new Date(y, m - 1, day, h, mi, sec).getTime();
}

export function msToLocal(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:00`;
}

export function workoutTitle(muscles: Muscle[]): string {
  return MUSCLES.filter((m) => muscles.includes(m)).map((m) => MUSCLE_LABEL[m]).join(" · ") || "Gym workout";
}

/** Build a new pending gym workout. */
export function makeWorkout(muscles: Muscle[], startLocal: string, endLocal: string, id?: string): Activity {
  const durationS = Math.round((localToMs(endLocal) - localToMs(startLocal)) / 1000);
  return {
    id: id ?? `gym-${Date.now().toString(36)}`,
    manual: true,
    muscles: MUSCLES.filter((m) => muscles.includes(m)),
    hrStatus: "pending",
    sport: "strength",
    rawType: "Gym workout",
    title: workoutTitle(muscles),
    start: startLocal,
    distanceKm: 0,
    durationS,
  };
}

const ymdLocal = (ms: number) => msToLocal(ms).slice(0, 10);

/** Calendar days (local) whose all-day HR is needed for the pending workouts. */
export function pendingHrDates(acts: Activity[]): string[] {
  const out = new Set<string>();
  for (const a of acts) {
    if (!a.manual || a.hrStatus !== "pending") continue;
    const s = localToMs(a.start);
    out.add(ymdLocal(s));
    out.add(ymdLocal(s + a.durationS * 1000)); // sessions that cross midnight
  }
  return [...out].sort();
}

/**
 * Keytel et al. (2005) energy expenditure from heart rate, kcal per minute.
 * Validated for aerobic exercise; it tends to read high for weight training, so it's shown as an estimate.
 */
export function keytelKcalPerMin(hr: number, s: Pick<Settings, "age" | "weightKg" | "sex">): number | undefined {
  if (!s.age || !s.weightKg || !s.sex) return undefined;
  const kj = s.sex === "male"
    ? -55.0969 + 0.6309 * hr + 0.1988 * s.weightKg + 0.2017 * s.age
    : -20.4022 + 0.4472 * hr - 0.1263 * s.weightKg + 0.074 * s.age;
  return Math.max(0, kj / 4.184);
}

export type HrResult =
  | { status: "done"; avgHr: number; maxHr: number; calories?: number; samples: number }
  | { status: "pending" }
  | { status: "missing" };

/** Cut the workout window out of the day's HR samples and compute its stats. */
export function computeWorkoutHr(a: Activity, samples: HrSample[], s: Settings, now = Date.now()): HrResult {
  const start = localToMs(a.start), end = start + a.durationS * 1000;
  const inWin = samples.filter(([t, bpm]) => t >= start && t <= end && bpm > 0).sort((x, y) => x[0] - y[0]);

  // Garmin uploads in batches: wait until the data reaches (almost) the end of the session.
  const latest = samples.reduce((m, [t]) => Math.max(m, t), 0);
  const covered = latest >= end - MAX_GAP_MS;
  const enough = inWin.length >= Math.max(3, Math.floor((end - start) / SAMPLE_GAP_MS / 3));
  if (!covered || !enough) return now - end > GIVE_UP_MS ? { status: "missing" } : { status: "pending" };

  // Time-weight each sample by the gap to the next one (capped), so uneven sampling doesn't skew the average.
  let wSum = 0, hrSum = 0, kcal = 0, kcalOk = true;
  inWin.forEach(([t, bpm], i) => {
    const next = i + 1 < inWin.length ? inWin[i + 1][0] : end;
    const w = Math.min(MAX_GAP_MS, Math.max(0, next - t)) || SAMPLE_GAP_MS;
    wSum += w; hrSum += bpm * w;
    const perMin = keytelKcalPerMin(bpm, s);
    if (perMin === undefined) kcalOk = false; else kcal += perMin * (w / 60_000);
  });
  const avgHr = Math.round(hrSum / wSum);
  // Scale calories from the covered time up to the full session length.
  const calories = kcalOk ? Math.round(kcal * ((end - start) / wSum)) : undefined;
  return { status: "done", avgHr, maxHr: Math.max(...inWin.map(([, b]) => b)), calories, samples: inWin.length };
}

/** Fill in every pending workout that the fetched HR now covers. */
export function applyHr(acts: Activity[], hrByDate: Record<string, HrSample[]>, s: Settings): Activity[] {
  if (!Object.keys(hrByDate).length) return acts;
  return acts.map((a) => {
    if (!a.manual || a.hrStatus !== "pending") return a;
    const start = localToMs(a.start);
    const days = [ymdLocal(start), ymdLocal(start + a.durationS * 1000)];
    if (!days.some((d) => d in hrByDate)) return a;
    const samples = [...new Set(days)].flatMap((d) => hrByDate[d] ?? []);
    const r = computeWorkoutHr(a, samples, s);
    if (r.status === "pending") return a;
    if (r.status === "missing") return { ...a, hrStatus: "missing" };
    return { ...a, hrStatus: "done", avgHr: r.avgHr, maxHr: r.maxHr, calories: r.calories, hrSamples: r.samples };
  });
}
