import type { Activity } from "./types";
import { recordTime } from "./records";

export interface Prediction {
  key: string;
  label: string;
  km: number;
  seconds: number;
  /** The run the prediction is extrapolated from. */
  source: Activity;
  sourceSeconds: number;
  confidence: "high" | "medium" | "low";
}

export const RACE_TARGETS = [
  { key: "5k", label: "5K", km: 5 },
  { key: "10k", label: "10K", km: 10 },
  { key: "half", label: "Half marathon", km: 21.0975 },
  { key: "marathon", label: "Marathon", km: 42.195 },
];

/** Riegel's endurance exponent: time grows slightly faster than distance. */
const RIEGEL = 1.06;
export const PREDICT_WINDOW_DAYS = 120;

/**
 * Race-time predictions from recent runs (Riegel formula).
 * For each target, every recent run at least a quarter of the race distance (min 3 km)
 * is extrapolated and the fastest result wins, so the predictor tracks your hardest efforts
 * rather than your easy days.
 */
export function predictRaces(acts: Activity[], now = new Date()): Prediction[] {
  const since = new Date(now.getTime() - PREDICT_WINDOW_DAYS * 864e5).toISOString().slice(0, 10);
  const runs = acts.filter((a) => a.sport === "run" && !a.manual && a.distanceKm >= 3 && a.start.slice(0, 10) >= since && a.durationS > 0);
  const out: Prediction[] = [];
  for (const t of RACE_TARGETS) {
    let best: Prediction | undefined;
    for (const a of runs) {
      if (a.distanceKm < Math.max(3, t.km / 4)) continue;
      const secs = recordTime(a, a.distanceKm);
      const pace = secs / a.distanceKm;
      if (pace < 150 || pace > 600) continue; // skip GPS glitches and walks
      const pred = secs * Math.pow(t.km / a.distanceKm, RIEGEL);
      if (!best || pred < best.seconds) {
        const ratio = a.distanceKm / t.km;
        const confidence = ratio >= 0.7 && ratio <= 1.5 ? "high" : ratio >= 0.4 ? "medium" : "low";
        best = { key: t.key, label: t.label, km: t.km, seconds: pred, source: a, sourceSeconds: secs, confidence };
      }
    }
    if (best) out.push(best);
  }
  return out;
}
