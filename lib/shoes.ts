/**
 * Shoe mileage. Runs go to the default shoe automatically (from the day it became default);
 * any activity can be moved to another shoe, or to none, from its detail view.
 */
import type { Activity, Gear, Shoe } from "./types";

export const EMPTY_GEAR: Gear = { shoes: [], assign: {} };
export const NO_SHOE = "none";
export const DEFAULT_LIMIT_KM = 700;

/** Sports a shoe can be worn for. */
export const SHOE_SPORTS = new Set(["run", "walk", "hike"]);

export function shoeFor(a: Activity, gear: Gear | undefined): Shoe | undefined {
  if (!gear || !SHOE_SPORTS.has(a.sport)) return undefined;
  const pick = gear.assign[a.id];
  if (pick === NO_SHOE) return undefined;
  if (pick) return gear.shoes.find((s) => s.id === pick);
  if (a.sport !== "run") return undefined;
  const def = gear.shoes.find((s) => s.id === gear.defaultShoe);
  return def && !def.retired && a.start.slice(0, 10) >= def.since ? def : undefined;
}

export interface ShoeStats { shoe: Shoe; km: number; runs: number; last?: string; pct: number }

export function shoeStats(gear: Gear | undefined, acts: Activity[]): ShoeStats[] {
  if (!gear) return [];
  const m = new Map(gear.shoes.map((s) => [s.id, { shoe: s, km: s.startKm, runs: 0, last: undefined as string | undefined, pct: 0 }]));
  for (const a of acts) {
    const s = shoeFor(a, gear);
    const r = s && m.get(s.id);
    if (!r) continue;
    r.km += a.distanceKm; r.runs++;
    if (!r.last || a.start > r.last) r.last = a.start;
  }
  return [...m.values()].map((r) => ({ ...r, pct: r.shoe.limitKm ? r.km / r.shoe.limitKm : 0 }));
}

export const newShoeId = () => `shoe-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
