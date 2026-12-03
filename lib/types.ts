export type Sport = "run" | "ride" | "swim" | "walk" | "hike" | "strength" | "other";

export const SPORTS: Sport[] = ["run", "ride", "swim", "walk", "hike", "strength", "other"];

export const SPORT_LABEL: Record<Sport, string> = {
  run: "Run",
  ride: "Ride",
  swim: "Swim",
  walk: "Walk",
  hike: "Hike",
  strength: "Strength",
  other: "Other",
};

/** Fixed categorical order (validated dark-surface steps). Color follows the sport, never its rank. */
export const SPORT_COLOR: Record<Sport, string> = {
  run: "#3987e5",
  ride: "#d95926",
  swim: "#199e70",
  walk: "#c98500",
  hike: "#d55181",
  strength: "#008300",
  other: "#9085e9",
};

export type Muscle = "chest" | "back" | "triceps" | "biceps" | "shoulders" | "legs";
export const MUSCLES: Muscle[] = ["chest", "back", "triceps", "biceps", "shoulders", "legs"];
export const MUSCLE_LABEL: Record<Muscle, string> = {
  chest: "Chest",
  back: "Back",
  triceps: "Triceps",
  biceps: "Biceps",
  shoulders: "Shoulders",
  legs: "Legs",
};

/** One heart-rate sample from Garmin's all-day HR: [epoch ms (UTC), bpm]. */
export type HrSample = [number, number];

export interface Activity {
  id: string;
  /** Logged by hand in the dashboard (gym workouts), not synced from Garmin. */
  manual?: boolean;
  muscles?: Muscle[];
  /** Manual workouts only: "pending" until Garmin's all-day HR covers the session. */
  hrStatus?: "pending" | "done" | "missing";
  /** Number of HR samples used for the calculation. */
  hrSamples?: number;
  sport: Sport;
  rawType: string;
  title: string;
  /** Local start time, ISO-like "YYYY-MM-DDTHH:mm:ss" */
  start: string;
  distanceKm: number;
  durationS: number;
  movingS?: number;
  calories?: number;
  avgHr?: number;
  maxHr?: number;
  ascentM?: number;
  aerobicTE?: number;
  cadence?: number;
  avgPower?: number;
  tss?: number;
  steps?: number;
  /** Garmin laps (auto-laps or manual lap presses), fetched once per activity. */
  laps?: Lap[];
  /** Time in each of the athlete's Garmin heart-rate zones, from the watch's per-second HR. */
  hrZones?: ZoneTime[];
  /** When laps/zones were fetched (set even if Garmin had none, so they aren't fetched again). */
  detailsAt?: string;
  /** Why the last attempt to fetch laps/zones failed; retried on the next sync. */
  detailError?: string;
}

export interface Lap {
  distanceKm: number;
  durationS: number;
  movingS?: number;
  avgHr?: number;
  maxHr?: number;
  cadence?: number;
  ascentM?: number;
  avgPower?: number;
}

export interface ZoneTime {
  /** Garmin zone number, 1–5. */
  zone: number;
  secs: number;
  /** Lower bound of the zone in bpm, from the athlete's Garmin zone settings. */
  lowBpm?: number;
}

/** Laps and HR zones for one activity, as returned by the sync. */
export interface ActivityDetails { laps: Lap[]; hrZones: ZoneTime[] }

export interface DailyWellness {
  date: string; // YYYY-MM-DD
  steps?: number;
  restingHr?: number;
  sleepS?: number;
  sleepScore?: number;
  hrv?: number;
  bodyBattery?: number;
  stress?: number;
}

export interface Settings {
  units: "km" | "mi";
  maxHr?: number;
  restHr?: number;
  /** Body profile for heart-rate calorie estimates (Keytel). */
  age?: number;
  weightKg?: number;
  sex?: "male" | "female";
  yearlyGoalKm: number;
  goalSport: Sport | "all";
}

export interface DataSet {
  source: "demo" | "csv" | "garmin";
  updatedAt: string;
  activities: Activity[];
  daily: DailyWellness[];
}
