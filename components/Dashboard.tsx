"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Activity, ActivityDetails, DailyWellness, DataSet, HrSample, Lap, Muscle, Settings, Sport } from "@/lib/types";
import { MUSCLE_LABEL, MUSCLES, SPORT_COLOR, SPORT_LABEL, SPORTS } from "@/lib/types";
import { applyHr, localToMs, makeWorkout, msToLocal, pendingHrDates, workoutTitle } from "@/lib/workout";
import { makeDemo } from "@/lib/demo";
import { parseGarminCsv } from "@/lib/csv";
import {
  activityLoad, addDays, ago, avg, bySport, dayOf, fmtDate, fmtDist, fmtDur, fmtHours, fmtInt, fmtPace, fmtSpeed,
  formLabel, hrProfile, pacePerKm, parseDay, pmc, punchcard, readiness, records, startOfWeek, streaks, suggestSession, today,
  verdictText, weekly, yearRace, ymd, zoneTime, ZONES, dist, hasZones, zoneIndex,
} from "@/lib/metrics";
import type { ReadinessPart, Tone } from "@/lib/metrics";
import { C, HBars, Heatmap, Legend, PaceTrend, PmcChart, Punchcard, Ring, WeeklyBars, WellnessBars, WellnessLine, YearRace } from "./charts";
import {
  IconAlert, IconCheck, IconDownload, IconFlame, IconHeart, IconHome, IconList, IconSync,
  IconTrend, IconTrophy, IconUp, IconDown, IconUpload, IconX, SportIcon,
} from "./icons";
import Modal from "./Modal";

type Tab = "today" | "training" | "activities" | "health" | "records";
const TABS: Tab[] = ["today", "training", "activities", "health", "records"];
type Range = "30d" | "90d" | "6m" | "1y" | "all";
const RANGES: Range[] = ["30d", "90d", "6m", "1y", "all"];
const RANGE_DAYS: Record<Range, number> = { "30d": 30, "90d": 90, "6m": 182, "1y": 365, all: 99999 };
const RANGE_LABEL: Record<Range, string> = { "30d": "30D", "90d": "90D", "6m": "6M", "1y": "1Y", all: "All time" };
const DEFAULT_RANGE: Range = "90d";
/** Which global filters each tab uses. Tabs not listed show no filter bar. */
const TAB_FILTERS: Partial<Record<Tab, { range: boolean; sport: boolean }>> = {
  training: { range: true, sport: true },
  activities: { range: true, sport: true },
  health: { range: true, sport: false },
};
const ZONE_COLORS = ["#5e5d58", "#3987e5", "#199e70", "#c98500", "#d95926"]; // ordinal, labelled
const TONE_COLOR: Record<Tone, string> = { push: "#0ca30c", steady: "#3987e5", easy: "#c98500", rest: "#9085e9" };

const LS_DATA = "pulse.data.v1";
const LS_SETTINGS = "pulse.settings.v1";
const LS_SECRET = "pulse.syncSecret";
const DEFAULT_SETTINGS: Settings = { units: "km", yearlyGoalKm: 2000, goalSport: "all" };

type SyncResult = { activities: Activity[]; daily: DailyWellness[]; hr?: Record<string, HrSample[]>; details?: Record<string, ActivityDetails>; detailErrors?: Record<string, string>; detailsLeft?: number; warnings?: string[] };
type SyncState = { state: "idle" | "running" | "ok" | "error"; error?: string };
type Pane = "sources" | "prefs" | "backup";

function mergeSync(data: DataSet, j: { activities: Activity[]; daily: DailyWellness[] }): DataSet {
  const key = (a: Activity) => `${a.start.slice(0, 16)}|${a.sport}`;
  const fresh = new Set(j.activities.map(key));
  // Manually logged workouts are never replaced by synced activities.
  const base = data.source === "demo" ? [] : data.activities.filter((a) => a.manual || !fresh.has(key(a)));
  // Keep laps/zones already fetched for an activity when Garmin sends it again.
  const old = new Map((data.source === "demo" ? [] : data.activities).filter((a) => a.detailsAt).map((a) => [a.id, a]));
  const synced = j.activities.map((a) => { const o = old.get(a.id); return o ? { ...a, laps: o.laps, hrZones: o.hrZones, detailsAt: o.detailsAt } : a; });
  const activities = [...base, ...synced].sort((x, y) => x.start.localeCompare(y.start));
  const dmap = new Map((data.source === "demo" ? [] : data.daily).map((d) => [d.date, d]));
  j.daily.forEach((d) => dmap.set(d.date, { ...dmap.get(d.date), ...d }));
  // zero readings are "no data" (days before the watch was worn), not real values
  const clean = (d: DailyWellness) => {
    const o: DailyWellness = { date: d.date };
    (Object.keys(d) as (keyof DailyWellness)[]).forEach((k) => { const v = d[k]; if (k !== "date" && typeof v === "number" && v > 0) (o as any)[k] = v; });
    return o;
  };
  const daily = [...dmap.values()].map(clean).filter((d) => Object.keys(d).length > 1).sort((x, y) => x.date.localeCompare(y.date));
  return { source: "garmin", updatedAt: new Date().toISOString(), activities, daily };
}

function applyDetails(acts: Activity[], details: Record<string, ActivityDetails>, errors: Record<string, string> = {}): Activity[] {
  const at = new Date().toISOString();
  return acts.map((a) => (details[a.id] ? { ...a, ...details[a.id], detailsAt: at, detailError: undefined } : errors[a.id] ? { ...a, detailError: errors[a.id] } : a));
}

async function runSync(secret: string, days: number, hrDates: string[] = [], haveDetails: string[] = []): Promise<SyncResult> {
  const r = await fetch("/api/garmin", { method: "POST", headers: { "content-type": "application/json", "x-sync-secret": secret }, body: JSON.stringify({ days, hrDates, haveDetails }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Sync failed (${r.status})`);
  return j as SyncResult;
}

function load<T>(k: string): T | undefined {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : undefined; } catch { return undefined; }
}
function save(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota or private mode */ }
}
const getSecret = () => { try { return localStorage.getItem(LS_SECRET); } catch { return null; } };

/** URL hash holds tab and filters: #training?range=6m&sport=run */
function readHash(): { tab: Tab; range: Range; sport: Sport | "all" } {
  const [t, q = ""] = window.location.hash.slice(1).split("?");
  const p = new URLSearchParams(q);
  const tab = (t === "overview" ? "today" : t) as Tab;
  const range = p.get("range") as Range;
  const sport = p.get("sport") as Sport;
  return {
    tab: TABS.includes(tab) ? tab : "today",
    range: RANGES.includes(range) ? range : DEFAULT_RANGE,
    sport: SPORTS.includes(sport) ? sport : "all",
  };
}
function writeHash(tab: Tab, range: Range, sport: Sport | "all") {
  const p = new URLSearchParams();
  if (range !== DEFAULT_RANGE) p.set("range", range);
  if (sport !== "all") p.set("sport", sport);
  const q = p.toString();
  const next = `#${tab}${q ? `?${q}` : ""}`;
  if (window.location.hash !== next) history.replaceState(null, "", next);
}

export default function Dashboard() {
  const [data, setData] = useState<DataSet | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [tab, setTab] = useState<Tab>("today");
  const [range, setRange] = useState<Range>(DEFAULT_RANGE);
  const [sport, setSport] = useState<Sport | "all">("all");
  const [pane, setPane] = useState<Pane | null>(null);
  const [selected, setSelected] = useState<Activity | null>(null);
  const [sync, setSync] = useState<SyncState>({ state: "idle" });
  const [apiReady, setApiReady] = useState(false);
  const [bannerPw, setBannerPw] = useState("");
  const [workout, setWorkout] = useState<Activity | "new" | null>(null);
  const [, setTick] = useState(0);
  const autoTried = useRef(false);
  const dataRef = useRef<DataSet | null>(null);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  dataRef.current = data;
  settingsRef.current = settings;

  useEffect(() => { fetch("/api/garmin").then((r) => r.json()).then((j) => setApiReady(!!j.configured)).catch(() => {}); }, []);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 60_000); return () => clearInterval(t); }, []);

  useEffect(() => {
    const d = load<DataSet>(LS_DATA);
    setData(d && d.activities?.length ? d : makeDemo());
    setSettings({ ...DEFAULT_SETTINGS, ...(load<Settings>(LS_SETTINGS) ?? {}) });
    const h = readHash();
    setTab(h.tab); setRange(h.range); setSport(h.sport);
  }, []);
  useEffect(() => { if (data && data.source !== "demo") save(LS_DATA, data); }, [data]);
  useEffect(() => { save(LS_SETTINGS, settings); }, [settings]);
  useEffect(() => { if (data) writeHash(tab, range, sport); }, [data, tab, range, sport]);

  /** Single entry point for every sync, so the status chip always reflects the latest attempt. */
  const doSync = useCallback(async (secret: string, days: number) => {
    setSync({ state: "running" });
    try {
      const have = new Set((dataRef.current?.activities ?? []).filter((a) => a.detailsAt).map((a) => a.id));
      const j = await runSync(secret, days, pendingHrDates(dataRef.current?.activities ?? []), [...have]);
      try { localStorage.setItem(LS_SECRET, secret); } catch { /* private mode */ }
      const apply = (r: SyncResult) => setData((d) => {
        if (!d) return d;
        const m = mergeSync(d, r);
        return { ...m, activities: applyDetails(applyHr(m.activities, r.hr ?? {}, settingsRef.current), r.details ?? {}, r.detailErrors ?? {}) };
      });
      apply(j);
      [...Object.keys(j.details ?? {}), ...Object.keys(j.detailErrors ?? {})].forEach((id) => have.add(id));
      // Laps & zones come in batches: keep syncing (short window) until older activities are filled in.
      let last = j;
      for (let round = 0; round < 20 && (last.detailsLeft ?? 0) > 0 && Object.keys(last.details ?? {}).length > 0; round++) {
        last = await runSync(secret, 7, [], [...have]);
        apply(last);
        [...Object.keys(last.details ?? {}), ...Object.keys(last.detailErrors ?? {})].forEach((id) => have.add(id));
      }
      setSync({ state: "ok" });
      return j;
    } catch (err) {
      setSync({ state: "error", error: (err as Error).message });
      throw err;
    }
  }, []);

  // Background refresh: once a sync password is saved, pull new Garmin data whenever the app opens (max every 30 min).
  useEffect(() => {
    if (!data || autoTried.current) return;
    autoTried.current = true;
    const secret = getSecret();
    if (!secret || (data.source === "garmin" && Date.now() - new Date(data.updatedAt).getTime() < 30 * 60_000)) return;
    doSync(secret, data.source === "garmin" ? 14 : 180).catch(() => { /* shown in the status chip */ });
  }, [data, doSync]);

  const go = (t: Tab) => { setTab(t); window.scrollTo({ top: 0 }); };
  const retry = () => {
    const secret = getSecret();
    if (secret) doSync(secret, data?.source === "garmin" ? 14 : 180).catch(() => {});
    else setPane("sources");
  };

  if (!data) return <div className="shell"><div className="empty" style={{ paddingTop: 120 }}>Loading…</div></div>;
  const filters = TAB_FILTERS[tab];
  const presentSports = SPORTS.filter((s) => data.activities.some((a) => a.sport === s));

  return (
    <div className={`shell ${data.source === "demo" ? "is-demo" : ""}`}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 13h4l2-5 3 9 2-6 1 2h6" /></svg></div>
          <div>Pulse<small>Garmin training dashboard</small></div>
        </div>
        <nav className="tabs" role="tablist" aria-label="Sections">
          {NAV.map((n) => (
            <button key={n.id} id={`tab-${n.id}`} className="tab" role="tab" aria-selected={tab === n.id} aria-controls="panel" onClick={() => go(n.id)}>{n.icon}{n.label}</button>
          ))}
        </nav>
        <div className="top-actions">
          <button className="btn" onClick={() => setWorkout("new")} disabled={data.source === "demo"} title={data.source === "demo" ? "Load your own data first" : "Log a gym workout"} aria-label="Log gym workout"><SportIcon sport="strength" size={16} /><span className="hide-md">Log workout</span></button>
          <SyncChip data={data} sync={sync} onRetry={retry} onOpen={() => setPane("sources")} />
          <button className="btn primary" onClick={() => setPane("sources")} aria-label="Data and settings"><IconUpload size={16} /><span className="hide-md">Data & settings</span></button>
        </div>
      </header>

      {data.source === "demo" && (apiReady ? (
        <form className="banner" onSubmit={(e) => { e.preventDefault(); doSync(bannerPw, 365).catch(() => {}); }}>
          <span><b>Your Garmin account is connected.</b> Enter your sync password once on this device to load your data. Until then you&apos;re seeing demo data.</span>
          <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input className="search" style={{ minWidth: 180 }} type="password" placeholder="Sync password" aria-label="Sync password" value={bannerPw} onChange={(e) => setBannerPw(e.target.value)} autoComplete="current-password" />
            <button className="btn primary" disabled={!bannerPw || sync.state === "running"}><IconSync size={16} />{sync.state === "running" ? "Syncing…" : "Load my data"}</button>
          </span>
          {sync.state === "error" && <span role="alert" style={{ width: "100%", color: "#ff8c8c", fontSize: 13 }}>{sync.error}</span>}
        </form>
      ) : (
        <div className="banner">
          <span>You&apos;re viewing <b>demo data</b>. Import your Garmin Connect CSV or connect a live sync to see your own training.</span>
          <button className="btn primary" onClick={() => setPane("sources")}><IconUpload size={16} />Import my data</button>
        </div>
      ))}

      {filters && (
        <div className="filters">
          <div className="seg" role="group" aria-label="Date range">
            {RANGES.map((r) => <button key={r} aria-pressed={range === r} onClick={() => setRange(r)}>{r === "all" ? "All" : RANGE_LABEL[r]}</button>)}
          </div>
          {filters.sport && (
            <>
              <div className="seg hide-sm" role="group" aria-label="Sport">
                <button aria-pressed={sport === "all"} onClick={() => setSport("all")}>All sports</button>
                {presentSports.map((s) => (
                  <button key={s} aria-pressed={sport === s} onClick={() => setSport(s)}><i className="dot" style={{ background: SPORT_COLOR[s] }} />{SPORT_LABEL[s]}</button>
                ))}
              </div>
              <label className="sport-select show-sm">
                <span className="sr-only">Sport</span>
                <i className="dot" style={{ background: sport === "all" ? "var(--text-muted)" : SPORT_COLOR[sport] }} />
                <select value={sport} onChange={(e) => setSport(e.target.value as Sport | "all")}>
                  <option value="all">All sports</option>
                  {presentSports.map((s) => <option key={s} value={s}>{SPORT_LABEL[s]}</option>)}
                </select>
              </label>
            </>
          )}
        </div>
      )}

      <main id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className={filters ? "" : "no-filters"}>
        <Views tab={tab} data={data} settings={settings} range={range} sport={sport} onSelect={setSelected} go={go} openData={() => setPane("sources")} />
      </main>

      <nav className="bottomnav" role="tablist" aria-label="Sections">
        {NAV.map((n) => <button key={n.id} role="tab" aria-selected={tab === n.id} aria-controls="panel" onClick={() => go(n.id)}>{n.icon}{n.short}</button>)}
      </nav>

      {pane && <DataModal pane={pane} setPane={setPane} data={data} setData={setData} settings={settings} setSettings={setSettings} sync={sync} doSync={doSync} onClose={() => setPane(null)} />}
      {selected && (
        <ActivityModal a={selected} settings={settings} hr={hrProfile(data.activities, data.daily, settings)} onClose={() => setSelected(null)}
          onEdit={() => { setWorkout(selected); setSelected(null); }}
          onDelete={() => { setData({ ...data, activities: data.activities.filter((x) => x.id !== selected.id) }); setSelected(null); }} />
      )}
      {workout && (
        <WorkoutModal initial={workout === "new" ? undefined : workout} settings={settings} canSync={!!getSecret()}
          onClose={() => setWorkout(null)}
          onSave={(w) => {
            const others = data.activities.filter((x) => x.id !== w.id);
            setData({ ...data, activities: [...others, w].sort((x, y) => x.start.localeCompare(y.start)) });
            setWorkout(null);
          }}
          onSettings={() => { setWorkout(null); setPane("prefs"); }} />
      )}
    </div>
  );
}

const NAV: { id: Tab; label: string; short: string; icon: React.ReactNode }[] = [
  { id: "today", label: "Today", short: "Today", icon: <IconHome size={18} /> },
  { id: "training", label: "Training", short: "Training", icon: <IconTrend size={18} /> },
  { id: "activities", label: "Activities", short: "Activities", icon: <IconList size={18} /> },
  { id: "health", label: "Health", short: "Health", icon: <IconHeart size={18} /> },
  { id: "records", label: "Records", short: "Records", icon: <IconTrophy size={18} /> },
];

/* ----------------------------- Sync status ----------------------------- */
function SyncChip({ data, sync, onRetry, onOpen }: { data: DataSet; sync: SyncState; onRetry: () => void; onOpen: () => void }) {
  if (sync.state === "running") {
    return <span className="source-pill" role="status"><IconSync size={13} className="spin" /><span className="pill-text">Syncing…</span></span>;
  }
  if (sync.state === "error") {
    return (
      <button className="source-pill is-error" onClick={onRetry} title={sync.error} aria-label={`Sync failed: ${sync.error}. Retry`}>
        <IconAlert size={13} />Sync failed<span className="pill-action">Retry</span>
      </button>
    );
  }
  if (data.source === "demo") {
    return <button className="source-pill" onClick={onOpen} aria-label="Showing demo data. Open data sources"><i className="dot" style={{ background: "#c98500" }} /><span className="pill-text">Demo data</span></button>;
  }
  const when = ago(data.updatedAt);
  const stale = Date.now() - new Date(data.updatedAt).getTime() > 24 * 3600_000;
  if (data.source === "csv") {
    return <button className="source-pill" onClick={onOpen} title={`Imported ${new Date(data.updatedAt).toLocaleString("en-GB")}`}><i className="dot" style={{ background: "var(--text-muted)" }} /><span className="pill-text">CSV · {when}</span></button>;
  }
  return (
    <button className={`source-pill ${stale ? "is-stale" : ""}`} onClick={onRetry} title={`Last Garmin sync ${new Date(data.updatedAt).toLocaleString("en-GB")}. Click to sync now.`} aria-label={`Synced ${when}. Sync now`}>
      <i className="dot" style={{ background: stale ? "#fab219" : "#0ca30c" }} /><span className="pill-text">Synced {when}</span>
    </button>
  );
}

/* =================================================================== */

interface ViewProps {
  tab: Tab; data: DataSet; settings: Settings; range: Range; sport: Sport | "all";
  onSelect: (a: Activity) => void; go: (t: Tab) => void; openData: () => void;
}

function Views(p: ViewProps) {
  const { data, settings, range, sport } = p;
  const hr = useMemo(() => hrProfile(data.activities, data.daily, settings), [data, settings]);
  const from = useMemo(() => addDays(today(), -RANGE_DAYS[range] + 1), [range]);
  const fromKey = ymd(from);
  const sportActs = useMemo(() => (sport === "all" ? data.activities : data.activities.filter((a) => a.sport === sport)), [data, sport]);
  const inRange = useMemo(() => sportActs.filter((a) => dayOf(a) >= fromKey), [sportActs, fromKey]);
  const rangeAll = useMemo(() => data.activities.filter((a) => dayOf(a) >= fromKey), [data.activities, fromKey]);
  const pmcAll = useMemo(() => pmc(sportActs, hr), [sportActs, hr]);
  const pmcRange = useMemo(() => pmcAll.filter((d) => d.date >= fromKey), [pmcAll, fromKey]);
  const dailyRange = useMemo(() => data.daily.filter((d) => d.date >= fromKey), [data.daily, fromKey]);
  const ctx = { ...p, hr, inRange, rangeAll, sportActs, pmcAll, pmcRange, dailyRange };
  switch (p.tab) {
    case "today": return <Today {...ctx} />;
    case "training": return <Training {...ctx} />;
    case "activities": return <Activities {...ctx} />;
    case "health": return <Health {...ctx} />;
    case "records": return <Records {...ctx} />;
  }
}
type Ctx = ViewProps & {
  hr: ReturnType<typeof hrProfile>; inRange: Activity[]; rangeAll: Activity[]; sportActs: Activity[];
  pmcAll: ReturnType<typeof pmc>; pmcRange: ReturnType<typeof pmc>; dailyRange: DailyWellness[];
};

/** Small chip in a card header naming exactly which filters that card follows. */
function Scope({ sport, range, label }: { sport?: Sport | "all"; range?: Range; label?: string }) {
  const parts = [sport === undefined ? null : sport === "all" ? "All sports" : SPORT_LABEL[sport], range ? RANGE_LABEL[range] : null, label ?? null].filter(Boolean);
  return <span className="scope">{parts.join(" · ")}</span>;
}

function Delta({ cur, prev, fmt }: { cur: number; prev: number; fmt: (v: number) => string }) {
  if (!prev && !cur) return <div className="delta muted">No activity</div>;
  const d = cur - prev;
  const up = d >= 0;
  return (
    <div className="delta">
      {up ? <IconUp size={13} /> : <IconDown size={13} />}
      <span>{up ? "+" : "−"}{fmt(Math.abs(d))}</span><span className="muted">vs last week</span>
    </div>
  );
}

/* ----------------------------- Today ----------------------------- */
function FactorBars({ parts }: { parts: ReadinessPart[] }) {
  const MAX = 25;
  return (
    <ul className="fbars" aria-label="What moved your score">
      {parts.map((f) => {
        const w = (Math.min(MAX, Math.abs(f.effect)) / MAX) * 50;
        const pos = f.effect >= 0;
        const pts = Math.round(f.effect);
        return (
          <li className="fbar" key={f.label}>
            <span className="fbar-label">{f.label} <b>{f.value}</b></span>
            <span className="track" aria-hidden="true">
              <span className="fill" style={{ width: `${w}%`, [pos ? "left" : "right"]: "50%", background: pos ? "#199e70" : "#ec835a" }} />
            </span>
            <span className={`pts ${pos ? "pos" : "neg"}`}>{pts > 0 ? "+" : pts < 0 ? "−" : "±"}{Math.abs(pts)} pts</span>
          </li>
        );
      })}
    </ul>
  );
}

function Today({ data, settings, hr, onSelect, go }: Ctx) {
  const u = settings.units;
  const acts = data.activities;
  const [metric, setMetric] = useState<"distance" | "time" | "load">("distance");
  const [weeks, setWeeks] = useState(16);
  const pmcAll = useMemo(() => pmc(acts, hr), [acts, hr]);
  const wk = startOfWeek(today()), lastWk = addDays(wk, -7);
  const sum = (from: Date, to: Date) => {
    const a = acts.filter((x) => { const d = parseDay(x.start); return d >= from && d < to; });
    return { n: a.length, km: a.reduce((s, x) => s + x.distanceKm, 0), s: a.reduce((s, x) => s + x.durationS, 0) };
  };
  const now = sum(wk, addDays(wk, 7));
  // compare against the same number of days into last week
  const dayIdx = Math.round((today().getTime() - wk.getTime()) / 864e5) + 1;
  const prev = sum(lastWk, addDays(lastWk, dayIdx));
  const last = pmcAll[pmcAll.length - 1];
  const ready = data.daily.length ? readiness(last, data.daily) : null;
  const plan = suggestSession(ready?.score, last?.tsb);
  const st = streaks(acts);

  // yearly goal
  const year = today().getFullYear();
  const goalActs = acts.filter((a) => a.start.startsWith(String(year)) && (settings.goalSport === "all" || a.sport === settings.goalSport));
  const ytd = goalActs.reduce((s, a) => s + a.distanceKm, 0);
  const doy = (today().getTime() - new Date(year, 0, 1).getTime()) / 864e5 + 1;
  const expected = (settings.yearlyGoalKm * doy) / 365;
  const projected = (ytd / doy) * 365;
  const recent = [...acts].slice(-6).reverse();
  const readyColor = !ready ? C.fitness : ready.score >= 75 ? "#0ca30c" : ready.score >= 55 ? C.fitness : ready.score >= 35 ? "#fab219" : "#d03b3b";
  const verdict = ready ? verdictText(ready.level, ready.parts) : last ? `${formLabel(last.tsb)}.` : "Not enough training data yet.";

  return (
    <div className="grid">
      <section className="card span-12 today-card" aria-labelledby="today-h">
        <div className="card-head">
          <h2 id="today-h">{fmtDate(ymd(today()), { weekday: "long", day: "numeric", month: "long" })}</h2>
          <span className="hint">{ready ? "Readiness is an estimate from form, HRV, sleep and resting HR — not Garmin's score" : "Based on form only"}</span>
        </div>
        <div className="today">
          {ready ? (
            <Ring value={ready.score} color={readyColor} size={148}>
              <div><div className="big num">{ready.score}</div><div className="lvl">{ready.level}</div></div>
            </Ring>
          ) : (
            <div className="form-only">
              <div className="big num">{last ? last.tsb.toFixed(0) : "–"}</div>
              <div className="lvl">Form</div>
            </div>
          )}
          <div className="today-body">
            <p className="verdict">{verdict}</p>
            <div className="suggest" style={{ borderLeftColor: TONE_COLOR[plan.tone] }}>
              <span className="k">Suggested today</span>
              <span><b>{plan.title}</b><span className="secondary"> · {plan.detail}</span></span>
            </div>
            {ready ? <FactorBars parts={ready.parts} /> : (
              <p className="note" style={{ marginTop: 12 }}>
                Add Garmin sync to include HRV, sleep and resting HR. <button className="link" onClick={() => go("training")}>See fitness and fatigue in Training</button>
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="card span-7" aria-labelledby="week-h">
        <div className="card-head"><h2 id="week-h">This week</h2><span className="hint">{wk.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – today · all sports</span></div>
        <div className="kpis">
          <div className="kpi"><div className="label">Distance</div><div className="value">{dist(now.km, u).toFixed(1)}<small>{u}</small></div><Delta cur={dist(now.km, u)} prev={dist(prev.km, u)} fmt={(v) => `${v.toFixed(1)} ${u}`} /></div>
          <div className="kpi"><div className="label">Time</div><div className="value">{fmtDur(now.s, true)}</div><Delta cur={now.s} prev={prev.s} fmt={(v) => fmtDur(v, true)} /></div>
          <div className="kpi"><div className="label">Activities</div><div className="value">{now.n}</div><Delta cur={now.n} prev={prev.n} fmt={(v) => String(v)} /></div>
          <div className="kpi"><div className="label"><IconFlame size={13} />Streak</div><div className="value">{st.current}<small>days</small></div><div className="delta muted">Longest {st.longest} days</div></div>
        </div>
      </section>

      <section className="card span-5" aria-labelledby="goal-h">
        <div className="card-head"><h2 id="goal-h">{year} goal</h2><span className="hint">{settings.goalSport === "all" ? "All sports" : SPORT_LABEL[settings.goalSport]}</span></div>
        <div className="goal-figs num">
          <span className="value">{fmtDist(ytd, u, 0)}</span>
          <span className="muted">of {fmtDist(settings.yearlyGoalKm, u, 0)}</span>
        </div>
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={Math.round(settings.yearlyGoalKm)} aria-valuenow={Math.round(ytd)} aria-label={`${year} goal progress`} title={`Expected by today: ${fmtDist(expected, u, 0)}`}>
          <span style={{ width: `${Math.min(100, (ytd / settings.yearlyGoalKm) * 100)}%`, background: ytd >= expected ? "#0ca30c" : C.fitness }} />
          <i className="pace-mark" style={{ left: `${Math.min(100, (expected / settings.yearlyGoalKm) * 100)}%` }} />
        </div>
        <div className="note" style={{ marginTop: 8 }}>
          <b className="secondary">{ytd >= expected ? "Ahead of schedule" : `${fmtDist(expected - ytd, u, 0)} behind schedule`}</b> · on pace for {fmtDist(projected, u, 0)}. The white marker shows where you should be today.
        </div>
      </section>

      <section className="card span-8" aria-labelledby="vol-h">
        <div className="card-head">
          <h2 id="vol-h">Weekly volume</h2>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <div className="seg" role="group" aria-label="Metric">{(["distance", "time", "load"] as const).map((m) => <button key={m} aria-pressed={metric === m} onClick={() => setMetric(m)}>{m === "distance" ? "Distance" : m === "time" ? "Time" : "Load"}</button>)}</div>
            <div className="seg" role="group" aria-label="Weeks shown">{[8, 16, 52].map((w) => <button key={w} aria-pressed={weeks === w} onClick={() => setWeeks(w)}>{w}w</button>)}</div>
          </div>
        </div>
        <WeeklyBars data={weekly(acts, weeks, metric, hr, u)} metric={metric} units={u} />
      </section>

      <section className="card span-4" aria-labelledby="recent-h">
        <div className="card-head"><h2 id="recent-h">Recent activities</h2><button className="btn ghost" style={{ padding: "4px 8px", fontSize: 12 }} onClick={() => go("activities")}>See all</button></div>
        <div className="act-list">{recent.map((a) => <ActRow key={a.id} a={a} u={u} onClick={() => onSelect(a)} compact />)}</div>
        {!recent.length && <div className="empty"><p>No activities yet.</p></div>}
      </section>

      <section className="card span-12" aria-labelledby="heat-h">
        <div className="card-head"><h2 id="heat-h">Last 12 months</h2><span className="hint">{fmtInt(streaks(acts.filter((a) => dayOf(a) >= ymd(addDays(today(), -365)))).activeDays)} active days · all sports</span></div>
        <Heatmap acts={acts} units={u} />
      </section>
    </div>
  );
}

/* ----------------------------- Training ----------------------------- */
function CardHead({ id, title, children }: { id: string; title: React.ReactNode; children?: React.ReactNode }) {
  return <div className="card-head"><h2 id={id}>{title}</h2><div className="head-meta">{children}</div></div>;
}

function Training({ settings, hr, inRange, rangeAll, pmcRange, data, range, sport }: Ctx) {
  const u = settings.units;
  const zones = zoneTime(inRange, hr);
  const sports = bySport(rangeAll);
  const race = useMemo(() => yearRace(data.activities, sport, u), [data.activities, sport, u]);
  const last = pmcRange[pmcRange.length - 1];
  const runs = inRange.filter((a) => a.sport === "run");
  return (
    <div className="grid">
      <section className="card span-12" aria-labelledby="pmc-h">
        <CardHead id="pmc-h" title="Fitness, fatigue & form"><Scope sport={sport} range={range} /></CardHead>
        <div className="form-strip">
          <div className="kpi"><div className="label"><i className="ln-key" style={{ background: C.fitness }} />Fitness (CTL)</div><div className="value">{last?.ctl.toFixed(0) ?? "–"}</div></div>
          <div className="kpi"><div className="label"><i className="ln-key" style={{ background: C.fatigue }} />Fatigue (ATL)</div><div className="value">{last?.atl.toFixed(0) ?? "–"}</div></div>
          <div className="kpi"><div className="label">Form (TSB)</div><div className="value">{last?.tsb.toFixed(0) ?? "–"}</div><div className="delta muted">{last ? formLabel(last.tsb) : ""}</div></div>
        </div>
        <PmcChart data={pmcRange} />
        <Legend items={[{ label: "Fitness (CTL)", color: C.fitness, kind: "line" }, { label: "Fatigue (ATL)", color: C.fatigue, kind: "line" }, { label: "Form (TSB)", color: "rgba(141,140,134,.5)" }]} />
        <div className="note" style={{ marginTop: 8 }}>42-day fitness vs 7-day fatigue from {inRange.some((a) => a.tss) ? "TSS" : "heart-rate TRIMP"} · max HR {hr.max}{hr.estimated ? " (est.)" : ""}, rest {hr.rest}</div>
      </section>

      <section className="card span-7" aria-labelledby="pace-h">
        <CardHead id="pace-h" title="Running pace trend"><span className="hint">{runs.length} runs</span><Scope label={`Runs · ${RANGE_LABEL[range]}`} /></CardHead>
        {sport !== "all" && sport !== "run" ? <div className="empty"><p>Pace trend is for runs. Switch the sport filter to Run or All sports.</p></div> : <PaceTrend runs={runs} units={u} />}
      </section>

      <section className="card span-5" aria-labelledby="zone-h">
        <CardHead id="zone-h" title="Intensity distribution"><Scope sport={sport} range={range} /></CardHead>
        <HBars rows={zones.map((z, i) => ({ label: z.zone, value: z.seconds, color: ZONE_COLORS[i], sub: `${z.pct}%` }))} fmt={(v) => fmtHours(v)} />
        <div className="note" style={{ marginTop: 12 }}>
          {zoneNote(inRange)}
          {zones[0].pct + zones[1].pct >= 70 ? " Mostly easy — polarised-style base." : " Consider more easy volume (aim ~80% in Z1–Z2)."}
        </div>
      </section>

      <section className="card span-7" aria-labelledby="yoy-h">
        <CardHead id="yoy-h" title="Year vs year"><Scope sport={sport} label="All years" /></CardHead>
        <YearRace data={race} units={u} goal={sport === settings.goalSport ? settings.yearlyGoalKm : undefined} />
      </section>

      <section className="card span-5" aria-labelledby="mix-h">
        <CardHead id="mix-h" title="Sport mix"><Scope sport="all" range={range} /></CardHead>
        <HBars rows={sports.sort((a, b) => b.durationS - a.durationS).map((s) => ({
          label: SPORT_LABEL[s.sport], value: s.durationS, color: SPORT_COLOR[s.sport],
          sub: `${s.count}× ${s.distanceKm ? "· " + fmtDist(s.distanceKm, u, 0) : ""}`, icon: <SportIcon sport={s.sport} size={15} />,
        }))} fmt={(v) => fmtHours(v)} />
        <div className="note" style={{ marginTop: 10 }}>Always shows every sport, so you can see the balance.</div>
      </section>

      <section className="card span-12" aria-labelledby="clock-h">
        <CardHead id="clock-h" title="Training clock"><span className="hint">Weekday × start hour</span><Scope sport={sport} range={range} /></CardHead>
        <Punchcard grid={punchcard(inRange)} />
      </section>
    </div>
  );
}

/* ----------------------------- Activities ----------------------------- */
function ActRow({ a, u, onClick, compact }: { a: Activity; u: Settings["units"]; onClick: () => void; compact?: boolean }) {
  const pace = a.sport === "run" || a.sport === "walk" || a.sport === "hike" ? fmtPace(pacePerKm(a), u) : a.sport === "ride" ? fmtSpeed(a.distanceKm, a.movingS || a.durationS, u) : a.sport === "swim" && a.distanceKm ? `${fmtPace(pacePerKm(a) / 10, "km", false)} /100m` : "";
  return (
    <button className="act" onClick={onClick}>
      <div className="act-icon" style={{ background: `${SPORT_COLOR[a.sport]}26`, color: SPORT_COLOR[a.sport] }}><SportIcon sport={a.sport} size={20} /></div>
      <div style={{ minWidth: 0 }}>
        <div className="act-title">{a.title}</div>
        <div className="act-sub">{fmtDate(a.start, { weekday: "short", day: "numeric", month: "short" })} · {a.start.slice(11, 16)}{a.hrStatus === "pending" ? " · waiting for HR" : ""}</div>
      </div>
      <div className="act-stats">
        {a.distanceKm > 0 && <div>{fmtDist(a.distanceKm, u)}<small>distance</small></div>}
        <div className={compact && a.distanceKm > 0 ? "hide-xs" : ""}>{fmtDur(a.durationS, true)}<small>time</small></div>
        {!compact && pace && <div className="hide-xs">{pace}<small>{a.sport === "ride" ? "speed" : "pace"}</small></div>}
        {!compact && a.avgHr && <div className="hide-sm">{a.avgHr}<small>avg HR</small></div>}
      </div>
    </button>
  );
}

type SortKey = "start" | "distanceKm" | "durationS" | "avgHr" | "calories" | "ascentM" | "load";
function Activities({ inRange, settings, onSelect, hr, range, sport }: Ctx) {
  const u = settings.units;
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "start", dir: -1 });
  const [limit, setLimit] = useState(60);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const f = s ? inRange.filter((a) => `${a.title} ${a.rawType} ${a.start}`.toLowerCase().includes(s)) : inRange;
    const val = (a: Activity) => (sort.k === "load" ? activityLoad(a, hr) : sort.k === "start" ? a.start : (a[sort.k] ?? -1));
    return [...f].sort((a, b) => (val(a) > val(b) ? sort.dir : val(a) < val(b) ? -sort.dir : 0));
  }, [inRange, q, sort, hr]);
  const th = (k: SortKey, label: string, right = false) => (
    <th className={right ? "r" : ""} aria-sort={sort.k === k ? (sort.dir === -1 ? "descending" : "ascending") : "none"}>
      <button className="th-btn" onClick={() => setSort((s) => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : -1 }))}>
        {label}<span aria-hidden="true">{sort.k === k ? (sort.dir === -1 ? " ↓" : " ↑") : ""}</span>
      </button>
    </th>
  );
  const rowKey = (a: Activity) => (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(a); } };
  return (
    <div className="grid">
      <section className="card span-12" aria-labelledby="tot-h">
        <CardHead id="tot-h" title={q ? `Totals for “${q}”` : "Totals"}><span className="hint">{rows.length} activities</span><Scope sport={sport} range={range} /></CardHead>
        <div className="kpis">
          <div className="kpi"><div className="label">Distance</div><div className="value">{fmtInt(dist(rows.reduce((s, a) => s + a.distanceKm, 0), u))}<small>{u}</small></div></div>
          <div className="kpi"><div className="label">Time</div><div className="value">{fmtHours(rows.reduce((s, a) => s + a.durationS, 0))}</div></div>
          <div className="kpi"><div className="label">Elevation</div><div className="value">{fmtInt(rows.reduce((s, a) => s + (a.ascentM ?? 0), 0) * (u === "mi" ? 3.281 : 1))}<small>{u === "mi" ? "ft" : "m"}</small></div></div>
          <div className="kpi"><div className="label">Calories</div><div className="value">{fmtInt(rows.reduce((s, a) => s + (a.calories ?? 0), 0))}<small>kcal</small></div></div>
        </div>
      </section>
      <section className="card span-12" aria-labelledby="acts-h">
        <CardHead id="acts-h" title={<>Activities <span className="muted" style={{ fontWeight: 400 }}>· {rows.length}</span></>}>
          <input className="search" type="search" aria-label="Search activities" placeholder="Search title, type or date…" value={q} onChange={(e) => setQ(e.target.value)} />
        </CardHead>
        <div className="hide-sm scroll-x" style={{ maxHeight: "70vh", overflowY: "auto" }}>
          <table className="tbl">
            <thead><tr>{th("start", "Date")}<th scope="col">Activity</th>{th("distanceKm", "Distance", true)}{th("durationS", "Time", true)}<th scope="col" className="r">Pace / speed</th>{th("avgHr", "Avg HR", true)}{th("ascentM", "Ascent", true)}{th("calories", "Calories", true)}{th("load", "Load", true)}</tr></thead>
            <tbody>
              {rows.slice(0, limit).map((a) => (
                <tr key={a.id} tabIndex={0} onClick={() => onSelect(a)} onKeyDown={rowKey(a)} aria-label={`${a.title}, ${fmtDate(a.start)}. Open details`}>
                  <td className="muted">{fmtDate(a.start, { day: "2-digit", month: "short", year: "2-digit" })}</td>
                  <td><span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}><span style={{ color: SPORT_COLOR[a.sport] }}><SportIcon sport={a.sport} size={15} /></span>{a.title}</span></td>
                  <td className="r">{a.distanceKm ? fmtDist(a.distanceKm, u) : "–"}</td>
                  <td className="r">{fmtDur(a.durationS)}</td>
                  <td className="r">{a.distanceKm ? (a.sport === "ride" ? fmtSpeed(a.distanceKm, a.movingS || a.durationS, u) : fmtPace(pacePerKm(a), u)) : "–"}</td>
                  <td className="r">{a.avgHr ?? "–"}</td>
                  <td className="r">{a.ascentM ? `${fmtInt(u === "mi" ? a.ascentM * 3.281 : a.ascentM)}` : "–"}</td>
                  <td className="r">{a.calories ? fmtInt(a.calories) : "–"}</td>
                  <td className="r">{Math.round(activityLoad(a, hr))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="act-list show-sm-grid">
          {rows.slice(0, limit).map((a) => <ActRow key={a.id} a={a} u={u} onClick={() => onSelect(a)} />)}
        </div>
        {rows.length > limit && <div style={{ textAlign: "center", marginTop: 14 }}><button className="btn" onClick={() => setLimit((l) => l + 100)}>Show more</button></div>}
        {!rows.length && <div className="empty"><p>No activities match.</p></div>}
      </section>
    </div>
  );
}

/* ----------------------------- Health ----------------------------- */
function Health({ dailyRange, openData, data }: Ctx) {
  if (!data.daily.length) {
    return (
      <div className="card empty">
        <IconHeart size={32} />
        <h3>No daily health data yet</h3>
        <p>Garmin&apos;s activity CSV doesn&apos;t include sleep, HRV, resting HR or steps. Sync with the Garmin Personal API to fill this page.</p>
        <button className="btn primary" onClick={openData}><IconSync size={16} />Set up Garmin sync</button>
      </div>
    );
  }
  const a = (k: keyof DailyWellness) => avg(dailyRange.map((d) => d[k] as number | undefined));
  const sleepH = a("sleepS");
  return (
    <div className="grid">
      <section className="card span-12">
        <div className="card-head"><h2>Averages in range</h2><span className="hint">{dailyRange.length} days</span></div>
        <div className="kpis">
          <div className="kpi"><div className="label">Resting HR</div><div className="value">{a("restingHr")?.toFixed(0) ?? "–"}<small>bpm</small></div></div>
          <div className="kpi"><div className="label">Overnight HRV</div><div className="value">{a("hrv")?.toFixed(0) ?? "–"}<small>ms</small></div></div>
          <div className="kpi"><div className="label">Sleep</div><div className="value">{sleepH ? fmtDur(sleepH, true) : "–"}</div><div className="delta muted">Score {a("sleepScore")?.toFixed(0) ?? "–"}</div></div>
          <div className="kpi"><div className="label">Steps / day</div><div className="value">{a("steps") ? fmtInt(a("steps")!) : "–"}</div></div>
        </div>
      </section>
      <section className="card span-6"><div className="card-head"><h2>Resting heart rate</h2><span className="hint">bpm · 7-day avg bold</span></div><WellnessLine data={dailyRange} field="restingHr" color="#d55181" unit="bpm" /></section>
      <section className="card span-6"><div className="card-head"><h2>Overnight HRV</h2><span className="hint">ms · 7-day avg bold</span></div><WellnessLine data={dailyRange} field="hrv" color="#199e70" unit="ms" /></section>
      <section className="card span-6"><div className="card-head"><h2>Sleep duration</h2><span className="hint">hours · dashed = 8h</span></div><WellnessBars data={dailyRange} field="sleepS" color="#9085e9" unit="h" transform={(v) => v / 3600} goal={8} digits={1} /></section>
      <section className="card span-6"><div className="card-head"><h2>Sleep score</h2><span className="hint">0–100</span></div><WellnessLine data={dailyRange} field="sleepScore" cap={100} color="#9085e9" unit="" /></section>
      <section className="card span-6"><div className="card-head"><h2>Steps</h2><span className="hint">dashed = 10,000 goal</span></div><WellnessBars data={dailyRange} field="steps" color="#3987e5" unit="steps" goal={10000} /></section>
      <section className="card span-6"><div className="card-head"><h2>Body Battery (peak)</h2><span className="hint">0–100</span></div><WellnessLine data={dailyRange} field="bodyBattery" cap={100} color="#c98500" unit="" /></section>
      <section className="card span-12"><div className="card-head"><h2>Stress</h2><span className="hint">avg daily stress · lower is calmer</span></div><WellnessLine data={dailyRange} field="stress" cap={100} color="#d95926" unit="" height={180} /></section>
    </div>
  );
}

/* ----------------------------- Records ----------------------------- */
function Records({ data, settings, onSelect }: Ctx) {
  const u = settings.units;
  const [sport, setSport] = useState<Sport | "all">("all");
  const acts = sport === "all" ? data.activities : data.activities.filter((a) => a.sport === sport);
  const recs = records(acts, u);
  const st = streaks(data.activities);
  const totals = bySport(data.activities);
  const first = data.activities[0];
  return (
    <div className="grid">
      <section className="card span-12">
        <div className="card-head">
          <h2>Personal records</h2>
          <div className="seg" role="group" aria-label="Sport">
            <button aria-pressed={sport === "all"} onClick={() => setSport("all")}>All</button>
            {SPORTS.filter((s) => data.activities.some((a) => a.sport === s)).map((s) => <button key={s} aria-pressed={sport === s} onClick={() => setSport(s)}>{SPORT_LABEL[s]}</button>)}
          </div>
        </div>
        <div className="rec-grid">
          {recs.map((r) => (
            r.activity ? (
              <button key={r.label} className="rec click" onClick={() => onSelect(r.activity!)}>
                <div className="label">{r.label}</div><div className="value">{r.value}</div><div className="sub">{r.sub}</div>
              </button>
            ) : (
              <div key={r.label} className="rec">
                <div className="label">{r.label}</div><div className="value">{r.value}</div><div className="sub">{r.sub}</div>
              </div>
            )
          ))}
        </div>
        <div className="note" style={{ marginTop: 10 }}>Fastest-pace records use whole-activity average pace within each distance band.</div>
      </section>
      <section className="card span-4">
        <div className="card-head"><h2>Consistency</h2></div>
        <div className="stat-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <div className="kpi"><div className="label">Current streak</div><div className="value">{st.current}<small>d</small></div></div>
          <div className="kpi"><div className="label">Longest streak</div><div className="value">{st.longest}<small>d</small></div></div>
          <div className="kpi"><div className="label">Active days</div><div className="value">{fmtInt(st.activeDays)}</div></div>
          <div className="kpi"><div className="label">Since</div><div className="value" style={{ fontSize: 18 }}>{first ? fmtDate(first.start, { month: "short", year: "numeric" }) : "–"}</div></div>
        </div>
      </section>
      <section className="card span-8">
        <div className="card-head"><h2>All-time totals</h2><span className="hint">{fmtInt(data.activities.length)} activities</span></div>
        <div className="scroll-x">
          <table className="tbl">
            <thead><tr><th>Sport</th><th className="r">Count</th><th className="r">Distance</th><th className="r">Time</th><th className="r">Calories</th></tr></thead>
            <tbody>
              {totals.map((t) => (
                <tr key={t.sport} style={{ cursor: "default" }}>
                  <td><span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}><i className="dot" style={{ background: SPORT_COLOR[t.sport] }} />{SPORT_LABEL[t.sport]}</span></td>
                  <td className="r">{fmtInt(t.count)}</td><td className="r">{t.distanceKm ? fmtDist(t.distanceKm, u, 0) : "–"}</td>
                  <td className="r">{fmtHours(t.durationS)}</td><td className="r">{fmtInt(t.calories)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ----------------------------- Activity detail ----------------------------- */
/** Explains where the intensity numbers come from: Garmin zone time, the avg-HR approximation, or a mix. */
function zoneNote(acts: Activity[]) {
  const withHr = acts.filter((a) => hasZones(a) || a.avgHr);
  const exact = withHr.filter(hasZones).length;
  const approx = `placed by average HR as % of max (${ZONES.slice(1).map((z) => `${Math.round(z.lo * 100)}`).join(" / ")}%)`;
  if (withHr.length && exact === withHr.length) return "Time in your Garmin heart-rate zones, from your watch.";
  if (exact) return `Garmin zone time for ${exact} of ${withHr.length} activities; the rest are ${approx}.`;
  return `Time by average-HR zone (approx.), ${approx}.`;
}

/** Splits laps at half the total distance (by lap midpoint) → pace and HR for each half. */
function halves(laps: Lap[]) {
  const total = laps.reduce((s, l) => s + l.distanceKm, 0);
  const h = [{ km: 0, s: 0, hrS: 0, hrW: 0 }, { km: 0, s: 0, hrS: 0, hrW: 0 }];
  let run = 0;
  laps.forEach((l) => {
    const t = l.movingS || l.durationS;
    const side = h[run + l.distanceKm / 2 <= total / 2 ? 0 : 1];
    run += l.distanceKm;
    side.km += l.distanceKm; side.s += t;
    if (l.avgHr) { side.hrS += l.avgHr * t; side.hrW += t; }
  });
  if (!h[0].km || !h[1].km) return null;
  return h.map((x) => ({ km: x.km, pace: x.s / x.km, hr: x.hrW ? Math.round(x.hrS / x.hrW) : undefined }));
}

function LapTable({ a, u }: { a: Activity; u: Settings["units"] }) {
  const laps = a.laps ?? [];
  const ride = a.sport === "ride";
  const paces = laps.map((l) => (l.distanceKm > 0.05 ? (l.movingS || l.durationS) / l.distanceKm : NaN));
  const valid = paces.filter((p) => isFinite(p));
  const fast = Math.min(...valid), slow = Math.max(...valid);
  const showCad = laps.some((l) => l.cadence) && !ride;
  const hv = a.distanceKm >= 8 && laps.length >= 4 && !ride ? halves(laps) : null;
  const diff = hv ? Math.round(hv[1].pace - hv[0].pace) : 0;
  return (
    <div className="section">
      <h4>Laps</h4>
      {hv && (
        <div className="stat-grid" style={{ marginBottom: 12 }}>
          <div className="kpi"><div className="label">First half</div><div className="value">{fmtPace(hv[0].pace, u)}</div><div className="delta muted">{hv[0].hr ? `${hv[0].hr} bpm` : ""}</div></div>
          <div className="kpi"><div className="label">Second half</div><div className="value">{fmtPace(hv[1].pace, u)}</div><div className="delta muted">{hv[1].hr ? `${hv[1].hr} bpm` : ""}</div></div>
          <div className="kpi"><div className="label">Split</div><div className="value">{Math.abs(diff) <= 2 ? "Even" : diff > 0 ? "Positive" : "Negative"}</div>
            <div className="delta muted">{Math.abs(diff) <= 2 ? "within 2 s/km" : `${diff > 0 ? "+" : "−"}${Math.abs(u === "mi" ? Math.round(diff * KM_PER_MI_UI) : diff)} s/${u} in the 2nd half`}</div></div>
        </div>
      )}
      <div className="scroll-x" style={{ maxHeight: 340, overflowY: "auto" }}>
        <table className="tbl lap-tbl">
          <thead><tr><th>Lap</th><th className="r">Dist</th><th className="r">Time</th><th className="r">{ride ? "Speed" : "Pace"}</th><th aria-hidden="true" className="lap-bar" style={{ width: "28%" }}></th><th className="r">Avg HR</th><th className="r">Max HR</th>{showCad && <th className="r">Cadence</th>}</tr></thead>
          <tbody>
            {laps.map((l, i) => {
              const p = paces[i];
              // Faster laps get longer bars; the slowest lap still shows a sliver.
              const w = isFinite(p) ? (slow === fast ? 100 : 15 + 85 * ((slow - p) / (slow - fast))) : 0;
              return (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td className="r">{fmtDist(l.distanceKm, u, 2)}</td>
                  <td className="r">{fmtDur(l.durationS)}</td>
                  <td className="r">{l.distanceKm > 0.05 ? (ride ? fmtSpeed(l.distanceKm, l.movingS || l.durationS, u) : fmtPace(p, u, false)) : "–"}</td>
                  <td aria-hidden="true" className="lap-bar"><div style={{ height: 8, borderRadius: 4, background: SPORT_COLOR[a.sport], opacity: 0.75, width: `${w}%` }} /></td>
                  <td className="r">{l.avgHr ?? "–"}</td>
                  <td className="r">{l.maxHr ?? "–"}</td>
                  {showCad && <td className="r">{l.cadence ?? "–"}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
const KM_PER_MI_UI = 1.609344;

function ActivityModal({ a, settings, hr, onClose, onEdit, onDelete }: { a: Activity; settings: Settings; hr: ReturnType<typeof hrProfile>; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  const u = settings.units;
  const stats: [string, string][] = [
    ["Distance", a.distanceKm ? fmtDist(a.distanceKm, u, 2) : "–"],
    ["Time", fmtDur(a.durationS)],
    [a.sport === "ride" ? "Avg speed" : "Avg pace", a.distanceKm ? (a.sport === "ride" ? fmtSpeed(a.distanceKm, a.movingS || a.durationS, u) : fmtPace(pacePerKm(a), u)) : "–"],
    ["Avg HR", a.avgHr ? `${a.avgHr} bpm` : "–"],
    ["Max HR", a.maxHr ? `${a.maxHr} bpm` : "–"],
    ["Training load", String(Math.round(activityLoad(a, hr)))],
    ["Ascent", a.ascentM ? `${fmtInt(u === "mi" ? a.ascentM * 3.281 : a.ascentM)} ${u === "mi" ? "ft" : "m"}` : "–"],
    ["Calories", a.calories ? `${fmtInt(a.calories)} kcal` : "–"],
    ["Aerobic TE", a.aerobicTE ? a.aerobicTE.toFixed(1) : "–"],
  ];
  // Gym workouts: drop the distance/pace/ascent/TE tiles that never apply.
  if (a.manual) for (const k of ["Distance", "Avg pace", "Ascent", "Aerobic TE"]) { const i = stats.findIndex(([l]) => l === k); if (i >= 0) stats.splice(i, 1); }
  if (a.cadence) stats.push(["Cadence", `${a.cadence} spm`]);
  if (a.avgPower) stats.push(["Avg power", `${a.avgPower} W`]);
  if (a.steps) stats.push(["Steps", fmtInt(a.steps)]);
  const hrPct = a.avgHr ? a.avgHr / hr.max : 0;
  const zi = ZONES.findIndex((z) => hrPct >= z.lo && hrPct < z.hi);
  return (
    <Modal labelledBy="act-title" onClose={onClose}>
      <div className="modal-head">
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <div className="act-icon" style={{ background: `${SPORT_COLOR[a.sport]}26`, color: SPORT_COLOR[a.sport] }}><SportIcon sport={a.sport} size={22} /></div>
          <div><h3 id="act-title">{a.title}</h3><div className="muted" style={{ fontSize: 13 }}>{a.rawType} · {fmtDate(a.start, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · {a.start.slice(11, 16)}</div></div>
        </div>
        <button className="btn icon-btn ghost" onClick={onClose} aria-label="Close"><IconX /></button>
      </div>
      {a.manual && (
        <div className="section first" style={{ marginBottom: 14 }}>
          <div className="chips" aria-label="Muscle groups">{(a.muscles ?? []).map((m) => <span key={m} className="chip static">{MUSCLE_LABEL[m]}</span>)}</div>
          {a.hrStatus === "pending" && <div className="msg" role="status"><IconSync size={16} /><span>Waiting for heart-rate data. HR, calories and load fill in automatically at the next Garmin sync after your watch has uploaded this session. Until then, load is a rough estimate from duration.</span></div>}
          {a.hrStatus === "missing" && <div className="msg err" role="status"><IconAlert size={16} /><span>Garmin had no heart-rate data for this time window, so HR and calories couldn&apos;t be calculated. Load is estimated from duration only.</span></div>}
          {a.hrStatus === "done" && <div className="note" style={{ marginTop: 8 }}>Calculated from {a.hrSamples} all-day heart-rate samples (about every 2 min, so max HR may read a little low). Calories are a heart-rate estimate (Keytel){a.calories ? "" : " — add age, weight and sex in Preferences, then edit and save this workout to recalculate"}.</div>}
        </div>
      )}
      <div className="stat-grid">{stats.map(([k, v]) => <div className="kpi" key={k}><div className="label">{k}</div><div className="value">{v}</div></div>)}</div>
      {hasZones(a) ? (
        <div className="section">
          <h4>Heart-rate zones</h4>
          {(() => {
            const rows = ZONES.map((z, i) => ({ label: z.name, secs: 0, low: undefined as number | undefined, i }));
            a.hrZones!.forEach((z) => { const r = rows[zoneIndex(z.zone)]; r.secs += z.secs; if (z.lowBpm) r.low = z.lowBpm; });
            const tot = rows.reduce((s, r) => s + r.secs, 0) || 1;
            return <HBars rows={rows.map((r) => ({ label: r.low ? `${r.label} · ${r.low}+ bpm` : r.label, value: r.secs, color: ZONE_COLORS[r.i], sub: `${Math.round((r.secs / tot) * 100)}%` }))} fmt={(v) => fmtDur(v)} />;
          })()}
          <div className="note" style={{ marginTop: 8 }}>Time in each of your Garmin heart-rate zones, from your watch.</div>
        </div>
      ) : a.avgHr ? (
        <div className="section">
          <h4>Intensity</h4>
          <div style={{ display: "flex", gap: 4 }} aria-hidden="true">
            {ZONES.map((z, i) => <div key={z.name} style={{ flex: 1, height: 8, borderRadius: 4, background: i === zi ? ZONE_COLORS[i] : "var(--surface-3)" }} title={z.name} />)}
          </div>
          <div className="note" style={{ marginTop: 6 }}>Average HR at {Math.round(hrPct * 100)}% of max → <b>{ZONES[zi]?.name}</b>{a.id.startsWith("gc-") && !a.detailsAt ? (a.detailError ? `. Couldn't load laps and zones from Garmin (${a.detailError}); retrying at the next sync.` : ". Exact zone times and laps arrive with the next Garmin sync.") : ""}</div>
        </div>
      ) : null}
      {(a.laps?.length ?? 0) > 1 && <LapTable a={a} u={u} />}
      {a.manual && (
        <div className="section" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn" onClick={onEdit}>Edit workout</button>
          <button className="btn danger" onClick={() => { if (confirm("Delete this workout?")) onDelete(); }}>Delete</button>
        </div>
      )}
    </Modal>
  );
}

/* ----------------------------- Data & settings ----------------------------- */
const PANES: { id: Pane; label: string }[] = [
  { id: "sources", label: "Data sources" },
  { id: "prefs", label: "Preferences" },
  { id: "backup", label: "Backup & reset" },
];

function DataModal({ pane, setPane, data, setData, settings, setSettings, sync, doSync, onClose }: {
  pane: Pane; setPane: (p: Pane) => void;
  data: DataSet; setData: (d: DataSet) => void; settings: Settings; setSettings: (s: Settings) => void;
  sync: SyncState; doSync: (secret: string, days: number) => Promise<SyncResult>; onClose: () => void;
}) {
  const [csvUnit, setCsvUnit] = useState<"km" | "mi">(settings.units);
  const [mode, setMode] = useState<"replace" | "merge">("replace");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [over, setOver] = useState(false);
  const [api, setApi] = useState<{ configured: boolean } | null>(null);
  const [secret, setSecret] = useState("");
  const [days, setDays] = useState(180);
  const fileRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLInputElement>(null);
  const syncing = sync.state === "running";

  useEffect(() => {
    setSecret(getSecret() ?? "");
    fetch("/api/garmin").then((r) => r.json()).then(setApi).catch(() => setApi({ configured: false }));
  }, []);
  useEffect(() => { setMsg(null); }, [pane]);

  const handleFile = useCallback(async (file: File) => {
    setMsg(null);
    try {
      const text = await file.text();
      if (file.name.endsWith(".json")) {
        const d = JSON.parse(text) as DataSet;
        if (!Array.isArray(d.activities)) throw new Error("Not a Pulse backup file.");
        setData({ ...d, updatedAt: d.updatedAt || new Date().toISOString() });
        setMsg({ ok: true, text: `Restored backup: ${d.activities.length} activities, ${d.daily?.length ?? 0} health days.` });
        return;
      }
      const res = parseGarminCsv(text, csvUnit);
      if (!res.activities.length) throw new Error("No activities found in that file.");
      // Manually logged gym workouts survive a CSV replace.
      let activities = [...res.activities, ...data.activities.filter((a) => a.manual)].sort((x, y) => x.start.localeCompare(y.start));
      let daily: DailyWellness[] = [];
      if (mode === "merge" && data.source !== "demo") {
        const key = (a: Activity) => `${a.start.slice(0, 16)}|${a.sport}`;
        const seen = new Set(data.activities.map(key));
        activities = [...data.activities, ...res.activities.filter((a) => !seen.has(key(a)))].sort((x, y) => x.start.localeCompare(y.start));
        daily = data.daily;
      }
      setData({ source: data.source === "garmin" && mode === "merge" ? "garmin" : "csv", updatedAt: new Date().toISOString(), activities, daily });
      setMsg({ ok: true, text: `Imported ${res.activities.length} activities (${fmtDate(res.activities[0].start)} – ${fmtDate(res.activities[res.activities.length - 1].start)})${res.skipped ? `, skipped ${res.skipped} rows` : ""}.` });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }, [csvUnit, mode, data, setData]);

  const runNow = async () => {
    setMsg(null);
    try {
      const j = await doSync(secret, days);
      setMsg({ ok: j.activities.length > 0 || j.daily.length > 0, text: `Synced ${j.activities.length} activities and ${j.daily.length} days of health data.${j.warnings?.length ? ` Some data was unavailable: ${j.warnings.join("; ")}` : ""}` });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const backup = () => {
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const el = document.createElement("a");
    el.href = url; el.download = `pulse-backup-${ymd(new Date())}.json`; el.click();
    URL.revokeObjectURL(url);
  };

  const onTabKey = (e: React.KeyboardEvent) => {
    const i = PANES.findIndex((p) => p.id === pane);
    const next = e.key === "ArrowRight" ? (i + 1) % PANES.length : e.key === "ArrowLeft" ? (i + PANES.length - 1) % PANES.length : -1;
    if (next < 0) return;
    e.preventDefault();
    setPane(PANES[next].id);
    document.getElementById(`pane-tab-${PANES[next].id}`)?.focus();
  };

  const status = data.source === "demo" ? "Showing demo data" : `${data.source === "csv" ? "CSV import" : "Garmin sync"} · ${fmtInt(data.activities.length)} activities · updated ${ago(data.updatedAt)}`;

  return (
    <Modal labelledBy="data-title" onClose={onClose}>
      <div className="modal-head">
        <div><h3 id="data-title">Data & settings</h3><div className="muted" style={{ fontSize: 13 }}>{status}</div></div>
        <button className="btn icon-btn ghost" onClick={onClose} aria-label="Close"><IconX /></button>
      </div>

      <div className="seg pane-tabs" role="tablist" aria-label="Settings sections" onKeyDown={onTabKey}>
        {PANES.map((p) => (
          <button key={p.id} id={`pane-tab-${p.id}`} role="tab" aria-selected={pane === p.id} aria-pressed={pane === p.id} aria-controls="pane-panel" tabIndex={pane === p.id ? 0 : -1} onClick={() => setPane(p.id)}>{p.label}</button>
        ))}
      </div>

      <div id="pane-panel" role="tabpanel" aria-labelledby={`pane-tab-${pane}`}>
        {pane === "sources" && (
          <>
            <div className="section first">
              <h4>Live Garmin sync</h4>
              {sync.state === "error" && <div className="msg err" role="alert" style={{ marginTop: 0, marginBottom: 12 }}><IconAlert size={16} /><span>Last sync failed: {sync.error}</span></div>}
              {api === null ? <div className="note">Checking…</div> : api.configured ? (
                <>
                  <div className="fields">
                    <label className="field">Sync password<input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="SYNC_SECRET" autoComplete="current-password" /></label>
                    <label className="field">Health days to fetch<select value={days} onChange={(e) => setDays(+e.target.value)}>{[30, 90, 180, 365].map((d) => <option key={d} value={d}>{d === 365 ? "1 year" : `${d} days`}</option>)}</select></label>
                  </div>
                  <button className="btn primary" style={{ marginTop: 12, width: "100%", justifyContent: "center" }} disabled={syncing || !secret} onClick={runNow}>
                    <IconSync size={16} className={syncing ? "spin" : ""} />{syncing ? "Syncing with Garmin… (up to a minute)" : "Sync now"}
                  </button>
                  <div className="note" style={{ marginTop: 8 }}>Uses Garmin&apos;s official Personal API: all your activities plus sleep, HRV, resting HR, Body Battery, stress and steps. After the first sync, new data is pulled automatically whenever you open the dashboard on this device.</div>
                </>
              ) : (
                <div className="note">
                  Not configured yet. Create a Personal API key at connect.garmin.com → Settings → Personal API, then in Vercel → Project →
                  Settings → Environment Variables add <code>GARMIN_API_KEY</code> and <code>SYNC_SECRET</code> (any password) and redeploy.
                </div>
              )}
            </div>

            <div className="section">
              <h4>Import Garmin CSV</h4>
              <div className={`drop ${over ? "over" : ""}`} role="button" tabIndex={0} aria-label="Choose a Garmin Activities CSV file"
                onClick={() => fileRef.current?.click()}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileRef.current?.click(); } }}
                onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}>
                <IconUpload size={26} />
                <div style={{ fontWeight: 600, marginTop: 8 }}>Drop Activities.csv here or tap to choose</div>
                <div className="note">English & German exports supported</div>
              </div>
              <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }} />
              <div className="fields" style={{ marginTop: 12 }}>
                <label className="field">Distance unit in the CSV
                  <select value={csvUnit} onChange={(e) => setCsvUnit(e.target.value as "km" | "mi")}><option value="km">Kilometres</option><option value="mi">Miles</option></select>
                </label>
                <label className="field">On import
                  <select value={mode} onChange={(e) => setMode(e.target.value as "replace" | "merge")}><option value="replace">Replace activities</option><option value="merge">Merge (skip duplicates)</option></select>
                </label>
              </div>
              <details className="note" style={{ marginTop: 10 }}>
                <summary style={{ cursor: "pointer" }}>How to export from Garmin Connect</summary>
                <ol style={{ paddingLeft: 18, margin: "8px 0" }}>
                  <li>Open <b>connect.garmin.com</b> → <b>Activities → All Activities</b>.</li>
                  <li>Scroll to the bottom so every activity loads (the export only includes what&apos;s loaded).</li>
                  <li>Click <b>Export CSV</b> (top right) and import the file here.</li>
                </ol>
                On your phone, save the CSV to Files / Drive and choose it from the picker above.
              </details>
            </div>
          </>
        )}

        {pane === "prefs" && (
          <div className="section first">
            <div className="fields">
              <label className="field">Units<select value={settings.units} onChange={(e) => setSettings({ ...settings, units: e.target.value as "km" | "mi" })}><option value="km">Metric (km)</option><option value="mi">Imperial (mi)</option></select></label>
              <label className="field">Yearly goal ({settings.units})<input type="number" min={0} value={Math.round(dist(settings.yearlyGoalKm, settings.units))} onChange={(e) => setSettings({ ...settings, yearlyGoalKm: (+e.target.value || 0) * (settings.units === "mi" ? 1.609344 : 1) })} /></label>
              <label className="field">Goal sport<select value={settings.goalSport} onChange={(e) => setSettings({ ...settings, goalSport: e.target.value as Sport | "all" })}><option value="all">All sports</option>{SPORTS.map((s) => <option key={s} value={s}>{SPORT_LABEL[s]}</option>)}</select></label>
              <span />
              <label className="field">Max HR (blank = auto)<input type="number" min={120} max={230} value={settings.maxHr ?? ""} onChange={(e) => setSettings({ ...settings, maxHr: e.target.value ? +e.target.value : undefined })} /></label>
              <label className="field">Resting HR (blank = auto)<input type="number" min={30} max={100} value={settings.restHr ?? ""} onChange={(e) => setSettings({ ...settings, restHr: e.target.value ? +e.target.value : undefined })} /></label>
            </div>
            <h4 style={{ marginTop: 18 }}>Body profile <span className="muted" style={{ fontWeight: 400 }}>· for gym-workout calories</span></h4>
            <div className="fields">
              <label className="field">Age<input type="number" min={10} max={100} value={settings.age ?? ""} onChange={(e) => setSettings({ ...settings, age: e.target.value ? +e.target.value : undefined })} /></label>
              <label className="field">Weight (kg)<input type="number" min={30} max={250} step="0.1" value={settings.weightKg ?? ""} onChange={(e) => setSettings({ ...settings, weightKg: e.target.value ? +e.target.value : undefined })} /></label>
              <label className="field">Sex<select value={settings.sex ?? ""} onChange={(e) => setSettings({ ...settings, sex: (e.target.value || undefined) as Settings["sex"] })}><option value="">Not set</option><option value="male">Male</option><option value="female">Female</option></select></label>
            </div>
            <div className="note" style={{ marginTop: 10 }}>Changes save automatically.</div>
          </div>
        )}

        {pane === "backup" && (
          <>
            <div className="section first">
              <h4>Backup</h4>
              <p className="note" style={{ marginTop: 0 }}>Your data lives only in this browser. Download a backup before switching devices or clearing browser data.</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button className="btn" onClick={backup} disabled={data.source === "demo"}><IconDownload size={16} />Download backup</button>
                <button className="btn" onClick={() => restoreRef.current?.click()}><IconUpload size={16} />Restore from backup</button>
                <input ref={restoreRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }} />
              </div>
            </div>
            <div className="danger-zone">
              <h4>Danger zone</h4>
              <div className="danger-row">
                <div><b>Clear my data</b><div className="note">Removes imported activities and health data from this browser and shows demo data. This can&apos;t be undone without a backup.</div></div>
                <button className="btn danger" disabled={data.source === "demo"} onClick={() => { if (confirm("Remove your imported data from this browser? Download a backup first if you might need it.")) { localStorage.removeItem(LS_DATA); setData(makeDemo()); setMsg({ ok: true, text: "Your data was removed. Showing demo data." }); } }}>Clear my data</button>
              </div>
              <div className="danger-row">
                <div><b>Forget sync password</b><div className="note">Stops automatic sync on this device until you enter it again.</div></div>
                <button className="btn danger" disabled={!secret} onClick={() => { try { localStorage.removeItem(LS_SECRET); } catch { /* ignore */ } setSecret(""); setMsg({ ok: true, text: "Sync password removed from this device." }); }}>Forget</button>
              </div>
            </div>
          </>
        )}

        {msg && <div className={`msg ${msg.ok ? "ok" : "err"}`} role={msg.ok ? "status" : "alert"}>{msg.ok ? <IconCheck size={16} /> : <IconAlert size={16} />}<span>{msg.text}</span></div>}
      </div>
    </Modal>
  );
}

/* ----------------------------- Log gym workout ----------------------------- */
function WorkoutModal({ initial, settings, canSync, onClose, onSave, onSettings }: {
  initial?: Activity; settings: Settings; canSync: boolean;
  onClose: () => void; onSave: (w: Activity) => void; onSettings: () => void;
}) {
  // Default window: the last 60 minutes, rounded to 5 minutes.
  const [defStart, defEnd] = useMemo(() => {
    if (initial) return [initial.start, msToLocal(localToMs(initial.start) + initial.durationS * 1000)];
    const end = Math.floor(Date.now() / 300_000) * 300_000;
    return [msToLocal(end - 3600_000), msToLocal(end)];
  }, [initial]);
  const [muscles, setMuscles] = useState<Muscle[]>(initial?.muscles ?? []);
  const [date, setDate] = useState(defStart.slice(0, 10));
  const [from, setFrom] = useState(defStart.slice(11, 16));
  const [to, setTo] = useState(defEnd.slice(11, 16));

  const startLocal = `${date}T${from}:00`;
  // An end time earlier than the start means the session ran past midnight.
  const endMs = (() => { const e = localToMs(`${date}T${to}:00`); return e <= localToMs(startLocal) ? e + 864e5 : e; })();
  const mins = Math.round((endMs - localToMs(startLocal)) / 60_000);
  const valid = muscles.length > 0 && !!date && !!from && !!to && mins >= 5 && mins <= 6 * 60;
  const toggle = (m: Muscle) => setMuscles((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));
  const profileMissing = !settings.age || !settings.weightKg || !settings.sex;

  return (
    <Modal labelledBy="wo-title" onClose={onClose}>
      <div className="modal-head">
        <div><h3 id="wo-title">{initial ? "Edit gym workout" : "Log gym workout"}</h3><div className="muted" style={{ fontSize: 13 }}>{muscles.length ? workoutTitle(muscles) : "Pick what you trained"}</div></div>
        <button className="btn icon-btn ghost" onClick={onClose} aria-label="Close"><IconX /></button>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (valid) onSave(makeWorkout(muscles, startLocal, msToLocal(endMs), initial?.id)); }}>
        <div className="section first">
          <h4>Muscle groups</h4>
          <div className="chips" role="group" aria-label="Muscle groups">
            {MUSCLES.map((m) => (
              <button type="button" key={m} className="chip" aria-pressed={muscles.includes(m)} onClick={() => toggle(m)}>
                {muscles.includes(m) && <IconCheck size={14} />}{MUSCLE_LABEL[m]}
              </button>
            ))}
          </div>
        </div>
        <div className="section">
          <h4>When</h4>
          <div className="fields three">
            <label className="field">Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
            <label className="field">Start<input type="time" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
            <label className="field">End<input type="time" value={to} onChange={(e) => setTo(e.target.value)} required /></label>
          </div>
          <div className="note" style={{ marginTop: 8 }}>
            {mins > 0 ? <>Duration <b className="secondary">{fmtDur(mins * 60, true)}</b>. </> : null}
            {mins > 6 * 60 ? "That's longer than 6 hours — check the times. " : mins < 5 ? "Workout must be at least 5 minutes. " : ""}
            Heart rate, calories and training load are filled in from your Garmin all-day heart rate at the next sync{canSync ? "" : " (set up Garmin sync under Data & settings)"}.
          </div>
          {profileMissing && <div className="note" style={{ marginTop: 6 }}>Calories need your age, weight and sex. <button type="button" className="link" onClick={onSettings}>Add them in Preferences</button></div>}
        </div>
        <div className="section" style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!valid}><IconCheck size={16} />{initial ? "Save changes" : "Save workout"}</button>
        </div>
      </form>
    </Modal>
  );
}
