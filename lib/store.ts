/** Everything Pulse keeps in this browser, and the Garmin sync. Shared by the valley page and /details. */
import type { Activity, DailyWellness, DataSet, HrSample, Settings } from "./types";

export const LS_DATA = "pulse.data.v1";
export const LS_SETTINGS = "pulse.settings.v1";
export const LS_SECRET = "pulse.syncSecret";
export const DEFAULT_SETTINGS: Settings = { units: "km", yearlyGoalKm: 2000, goalSport: "all" };

export type SyncResult = { activities: Activity[]; daily: DailyWellness[]; hr?: Record<string, HrSample[]>; warnings?: string[] };

export function load<T>(k: string): T | undefined {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : undefined; } catch { return undefined; }
}
export function save(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota or private mode */ }
}
/** The stored data, or undefined when there is none yet. */
export function loadData(): DataSet | undefined {
  const d = load<DataSet>(LS_DATA);
  return d?.activities?.length ? { ...d, daily: d.daily ?? [] } : undefined;
}
export const saveData = (d: DataSet) => save(LS_DATA, d);
export const loadSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...(load<Settings>(LS_SETTINGS) ?? {}) });
export const saveSettings = (s: Settings) => save(LS_SETTINGS, s);
export const getSecret = () => { try { return localStorage.getItem(LS_SECRET); } catch { return null; } };
export const saveSecret = (s: string) => { try { localStorage.setItem(LS_SECRET, s); } catch { /* private mode */ } };

export function mergeSync(data: DataSet, j: { activities: Activity[]; daily: DailyWellness[] }): DataSet {
  const key = (a: Activity) => `${a.start.slice(0, 16)}|${a.sport}`;
  const fresh = new Set(j.activities.map(key));
  // Manually logged workouts are never replaced by synced activities.
  const base = data.source === "demo" ? [] : data.activities.filter((a) => a.manual || !fresh.has(key(a)));
  const activities = [...base, ...j.activities].sort((x, y) => x.start.localeCompare(y.start));
  const dmap = new Map((data.source === "demo" ? [] : data.daily).map((d) => [d.date, d]));
  j.daily.forEach((d) => dmap.set(d.date, { ...dmap.get(d.date), ...d }));
  // zero readings are "no data" (days before the watch was worn), not real values
  const clean = (d: DailyWellness) => {
    const o: DailyWellness = { date: d.date };
    (Object.keys(d) as (keyof DailyWellness)[]).forEach((k) => { const v = d[k]; if (k !== "date" && typeof v === "number" && v > 0) (o as unknown as Record<string, unknown>)[k] = v; });
    return o;
  };
  const daily = [...dmap.values()].map(clean).filter((d) => Object.keys(d).length > 1).sort((x, y) => x.date.localeCompare(y.date));
  // Shoes belong to this device's data, not to Garmin: keep them across syncs.
  const extra = data.source === "demo" ? {} : { gear: data.gear };
  return { ...extra, source: "garmin", updatedAt: new Date().toISOString(), activities, daily };
}

export async function runSync(secret: string, days: number, hrDates: string[] = []): Promise<SyncResult> {
  const r = await fetch("/api/garmin", { method: "POST", headers: { "content-type": "application/json", "x-sync-secret": secret }, body: JSON.stringify({ days, hrDates }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Sync failed (${r.status})`);
  return j as SyncResult;
}
