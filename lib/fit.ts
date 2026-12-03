/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Laps and heart-rate zone time from an activity's original FIT file.
 *
 * Garmin's personal API doesn't offer the splits / hrTimeInZones endpoints, but it does
 * serve the original recording (a zip holding one .fit file). Server-only: uses node zlib via fflate.
 *
 * Zones, best source first:
 *  1. the watch's own time_in_zone message for the session (your Garmin zones, per-second HR)
 *  2. per-second HR records against the zone boundaries stored in that message
 *  3. per-second HR records against % of max HR from the file's zones_target / user profile (50/60/70/80/90 %)
 */
import { unzipSync } from "fflate";
import FitParser from "fit-file-parser";
import type { ActivityDetails, Lap, ZoneTime } from "./types";

const num = (v: any): number | undefined => (typeof v === "number" && isFinite(v) ? v : undefined);

/** Extract the .fit bytes from Garmin's download (a zip), or accept raw FIT bytes. */
export function fitBytes(buf: Uint8Array): Uint8Array {
  // ".FIT" signature at offset 8 → already a FIT file
  if (buf.length > 12 && buf[8] === 0x2e && buf[9] === 0x46 && buf[10] === 0x49 && buf[11] === 0x54) return buf;
  const files = unzipSync(buf, { filter: (f) => /\.fit$/i.test(f.name) });
  const first = Object.values(files)[0];
  if (!first) throw new Error("no .fit file in Garmin's download");
  return first;
}

const isRun = (sport: any) => /running|walking|hiking|trail/i.test(String(sport ?? ""));

function mapLap(l: any, run: boolean): Lap {
  const dist = num(l.total_distance) ?? 0;
  const elapsed = num(l.total_elapsed_time) ?? num(l.total_timer_time) ?? 0;
  const timer = num(l.total_timer_time);
  // FIT stores running cadence per leg (strides/min); watches show steps/min = 2× (+ fractional part).
  const rc = num(l.avg_running_cadence) ?? num(l.avg_cadence);
  const cadence = rc !== undefined ? (run ? Math.round((rc + (num(l.avg_fractional_cadence) ?? 0)) * 2) : Math.round(rc)) : undefined;
  return {
    distanceKm: dist / 1000,
    durationS: Math.round(elapsed),
    movingS: timer !== undefined ? Math.round(timer) : undefined,
    avgHr: num(l.avg_heart_rate),
    maxHr: num(l.max_heart_rate),
    cadence: cadence || undefined,
    ascentM: num(l.total_ascent),
    avgPower: num(l.avg_power),
  };
}

/** Seconds at each HR value, from records (each sample counts until the next one, capped at 10 s for gaps/pauses). */
function hrSeconds(records: any[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < records.length; i++) {
    const hr = num(records[i].heart_rate);
    const t = records[i].timestamp instanceof Date ? records[i].timestamp.getTime() : undefined;
    const tn = records[i + 1]?.timestamp instanceof Date ? records[i + 1].timestamp.getTime() : undefined;
    if (!hr || t === undefined) continue;
    const dt = tn !== undefined ? Math.min(10, Math.max(0, (tn - t) / 1000)) : 1;
    if (dt > 0) out.push([hr, dt]);
  }
  return out;
}

/** Bucket HR seconds into zones 1–5 given the lower bound (bpm) of zones 1..5; time below zone 1 counts as zone 1. */
function bucket(samples: [number, number][], lows: number[]): ZoneTime[] {
  const z = lows.map((lowBpm, i) => ({ zone: i + 1, secs: 0, lowBpm: Math.round(lowBpm) }));
  for (const [hr, dt] of samples) {
    let i = 0;
    while (i + 1 < lows.length && hr >= lows[i + 1]) i++;
    z[i].secs += dt;
  }
  return z.map((x) => ({ ...x, secs: Math.round(x.secs) }));
}

export async function detailsFromFit(download: Uint8Array): Promise<ActivityDetails> {
  const parser = new FitParser({ force: true, mode: "list", elapsedRecordField: false } as any);
  const d: any = await parser.parseAsync(Buffer.from(fitBytes(download)) as any);
  const session = d.sessions?.[0] ?? {};
  const run = isRun(session.sport ?? d.sport?.sport);
  const laps = (d.laps ?? []).map((l: any) => mapLap(l, run)).filter((l: Lap) => l.durationS > 0);

  const tiz: any[] = d.messages?.time_in_zone ?? (d.time_in_zone ? [d.time_in_zone] : []);
  const sessTiz = tiz.find((m) => m.reference_mesg === "session" || m.reference_mesg === 18) ?? null;
  const bounds: number[] | undefined = Array.isArray(sessTiz?.hr_zone_high_boundary)
    ? sessTiz.hr_zone_high_boundary.filter((x: any) => typeof x === "number") : undefined;

  let hrZones: ZoneTime[] = [];
  if (sessTiz && Array.isArray(sessTiz.time_in_hr_zone) && sessTiz.time_in_hr_zone.some((x: any) => x > 0)) {
    // [below Z1, Z1, Z2, Z3, Z4, Z5] in seconds; boundaries are each zone's upper bound starting with "below Z1".
    const t: number[] = sessTiz.time_in_hr_zone.map((x: any) => (typeof x === "number" ? x : 0));
    const secs = [t[0] + (t[1] ?? 0), t[2] ?? 0, t[3] ?? 0, t[4] ?? 0, t.slice(5).reduce((a, b) => a + b, 0)];
    hrZones = secs.map((s, i) => ({ zone: i + 1, secs: Math.round(s), lowBpm: bounds?.[i] }));
  } else {
    const samples = hrSeconds(d.records ?? []);
    if (samples.length) {
      if (bounds && bounds.length >= 5) {
        hrZones = bucket(samples, bounds.slice(0, 5));
      } else {
        const maxHr = num(d.zones_target?.max_heart_rate) ?? num(d.user_profile?.max_heart_rate)
          ?? num(sessTiz?.max_heart_rate);
        if (maxHr) hrZones = bucket(samples, [0.5, 0.6, 0.7, 0.8, 0.9].map((p) => p * maxHr));
      }
    }
  }
  return { laps, hrZones };
}
