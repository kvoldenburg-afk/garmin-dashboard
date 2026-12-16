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
  run: "var(--sport-run)",
  ride: "var(--sport-ride)",
  swim: "var(--sport-swim)",
  walk: "var(--sport-walk)",
  hike: "var(--sport-hike)",
  strength: "var(--sport-strength)",
  other: "var(--sport-other)",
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
}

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

export interface Shoe {
  id: string;
  name: string;
  /** Distance already on the shoe before Pulse started counting. */
  startKm: number;
  /** As the default shoe, it collects runs from this day on (YYYY-MM-DD). */
  since: string;
  /** Retirement nudge. */
  limitKm: number;
  retired?: boolean;
}

export interface Gear {
  shoes: Shoe[];
  /** Shoe that runs go to automatically (runs on or after its `since` day). */
  defaultShoe?: string;
  /** Per-activity choice: a shoe id, or "none" to count it for no shoe. */
  assign: Record<string, string>;
}

export interface DataSet {
  source: "demo" | "csv" | "garmin";
  updatedAt: string;
  activities: Activity[];
  daily: DailyWellness[];
  gear?: Gear;
}
