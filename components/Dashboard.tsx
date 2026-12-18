"use client";
import { predictRaces, PREDICT_WINDOW_DAYS } from "@/lib/predict";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Activity, DailyWellness, DataSet, Gear, HrSample, Muscle, Settings, Shoe, Sport } from "@/lib/types";
import { currentRecords, prHistory, prLabels, RUN_BANDS, runVolumeRecords } from "@/lib/records";
import type { PrEvent } from "@/lib/records";
import { DEFAULT_LIMIT_KM, EMPTY_GEAR, newShoeId, NO_SHOE, SHOE_SPORTS, shoeFor, shoeStats } from "@/lib/shoes";
import { MUSCLE_LABEL, MUSCLES, SPORT_COLOR, SPORT_LABEL, SPORTS } from "@/lib/types";
import { applyHr, localToMs, makeWorkout, msToLocal, pendingHrDates, workoutTitle } from "@/lib/workout";
import { makeDemo } from "@/lib/demo";
import { parseGarminCsv } from "@/lib/csv";
import {
  activityLoad, addDays, ago, avg, bySport, dayOf, fmtDate, fmtDist, fmtDur, fmtHours, fmtInt, fmtPace, fmtSpeed,
  formLabel, hrProfile, pacePerKm, parseDay, pmc, punchcard, readiness, records, startOfWeek, streaks, suggestSession, today,
  verdictText, weekly, yearRace, ymd, zoneTime, ZONES, dist,
} from "@/lib/metrics";
import type { ReadinessPart, Tone } from "@/lib/metrics";
import { C, HBars, Heatmap, Legend, PaceTrend, PmcChart, Punchcard, Ring, WeeklyBars, WellnessBars, WellnessLine, YearRace } from "./charts";
import {
  IconAlert, IconBack, IconCheck, IconChevron, IconDownload, IconFlame, IconGear, IconHeart, IconHome, IconList, IconPlus, IconSync,
  IconTrend, IconTrophy, IconUp, IconDown, IconUpload, IconX, SportIcon,
} from "./icons";
import Modal from "./Modal";
import { PulseSymbol } from "./PulseSymbol";
import { Toasts, toast } from "./fx/Toasts";
import { Backdrop, CountUp, FormScrub, LapRunner, Reactor, Roll, Spark, SpringPicker, WeekBars, YearRing, Zones, useEntrance, useTilt } from "./fx/widgets";
import type { FormPoint, WeekDay } from "./fx/widgets";
import { ShoeArt, SHOE_COLORS } from "./fx/ShoeArt";
import { Fuel } from "./fx/Fuel";
import { fuelFor } from "@/lib/fuel";

/** Main sections (bottom bar) plus the detail screens one tap below them. */
type MainTab = "today" | "journal" | "body" | "fuel";
type Tab = MainTab | "records" | "readiness" | "load" | "recovery" | "year" | "allrecords" | "gear";
const TABS: Tab[] = ["today", "journal", "body", "fuel", "records", "readiness", "load", "recovery", "year", "allrecords", "gear"];
/** Which main section a screen belongs to (for the highlighted tab and the back link). */
const PARENT: Record<Tab, MainTab> = {
  today: "today", journal: "journal", body: "body", fuel: "fuel", records: "journal",
  readiness: "today", load: "body", recovery: "body", year: "body", allrecords: "journal", gear: "journal",
};
const TAB_TITLE: Record<Tab, string> = {
  today: "Today", journal: "Journal", body: "Body", fuel: "Fuel", records: "Records", readiness: "Readiness", load: "Training load",
  recovery: "Recovery", year: "Year", allrecords: "All records", gear: "Shoes",
};
/** One level up from a detail screen (Records sits under Journal; its own pages under Records). */
const BACK: Partial<Record<Tab, Tab>> = { allrecords: "records", gear: "records" };
const up = (t: Tab): Tab => BACK[t] ?? PARENT[t];
/** Old links (#training, #activities, #health) still open the right place. */
const LEGACY_TAB: Record<string, Tab> = { overview: "today", training: "load", activities: "journal", health: "recovery" };
type Range = "30d" | "90d" | "6m" | "1y" | "all";
const RANGES: Range[] = ["30d", "90d", "6m", "1y", "all"];
const RANGE_DAYS: Record<Range, number> = { "30d": 30, "90d": 90, "6m": 182, "1y": 365, all: 99999 };
const RANGE_LABEL: Record<Range, string> = { "30d": "30D", "90d": "90D", "6m": "6M", "1y": "1Y", all: "All time" };
const DEFAULT_RANGE: Range = "90d";
/** Which global filters each tab uses. Tabs not listed show no filter bar. */
const TAB_FILTERS: Partial<Record<Tab, { range: boolean; sport: boolean }>> = {
  journal: { range: true, sport: true },
  load: { range: true, sport: true },
  recovery: { range: true, sport: false },
  year: { range: true, sport: true },
};
const ZONE_COLORS = ["#5e5d66", "#79c4e8", "#70d4b5", "#f1b95f", "#d98983"]; // ordinal, labelled
const TONE_COLOR: Record<Tone, string> = { push: "#70d4b5", steady: "#79c4e8", easy: "#f1b95f", rest: "#d98983" };

const LS_DATA = "pulse.data.v1";
const LS_SETTINGS = "pulse.settings.v1";
const LS_SECRET = "pulse.syncSecret";
const DEFAULT_SETTINGS: Settings = { units: "km", yearlyGoalKm: 2000, goalSport: "all" };

type SyncResult = { activities: Activity[]; daily: DailyWellness[]; hr?: Record<string, HrSample[]>; warnings?: string[] };
type SyncState = { state: "idle" | "running" | "ok" | "error"; error?: string; justDone?: boolean; attempt?: number };
type Pane = "sources" | "prefs" | "backup";

function mergeSync(data: DataSet, j: { activities: Activity[]; daily: DailyWellness[] }): DataSet {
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
    (Object.keys(d) as (keyof DailyWellness)[]).forEach((k) => { const v = d[k]; if (k !== "date" && typeof v === "number" && v > 0) (o as any)[k] = v; });
    return o;
  };
  const daily = [...dmap.values()].map(clean).filter((d) => Object.keys(d).length > 1).sort((x, y) => x.date.localeCompare(y.date));
  // Shoes belong to this device's data, not to Garmin: keep them across syncs.
  const extra = data.source === "demo" ? {} : { gear: data.gear };
  return { ...extra, source: "garmin", updatedAt: new Date().toISOString(), activities, daily };
}

async function runSync(secret: string, days: number, hrDates: string[] = []): Promise<SyncResult> {
  const r = await fetch("/api/garmin", { method: "POST", headers: { "content-type": "application/json", "x-sync-secret": secret }, body: JSON.stringify({ days, hrDates }) });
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
  const tab = (LEGACY_TAB[t] ?? t) as Tab;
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
      const j = await runSync(secret, days, pendingHrDates(dataRef.current?.activities ?? []));
      try { localStorage.setItem(LS_SECRET, secret); } catch { /* private mode */ }
      setData((d) => {
        if (!d) return d;
        const m = mergeSync(d, j);
        return { ...m, activities: applyHr(m.activities, j.hr ?? {}, settingsRef.current) };
      });
      setSync({ state: "ok", justDone: true });
      setTimeout(() => setSync((s) => (s.state === "ok" ? { state: "ok" } : s)), 2200);
      return j;
    } catch (err) {
      setSync((s) => ({ state: "error", error: (err as Error).message, attempt: (s.attempt ?? 0) + 1 }));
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
    <div className={`shell fx ${data.source === "demo" ? "is-demo" : ""}`}>
      <Backdrop />
      <Toasts />
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><PulseSymbol size={34} /></div>
          <div className="brand-word">PULSE<small>Performance, in motion</small></div>
        </div>
        <nav className="tabs" role="tablist" aria-label="Sections">
          {NAV.map((n) => (
            <button key={n.id} id={`tab-${n.id}`} className="tab" role="tab" aria-selected={PARENT[tab] === n.id} aria-controls="panel" onClick={() => go(n.id)}>{n.icon}{n.label}</button>
          ))}
        </nav>
        <div className="top-actions">
          <button className="btn primary hide-sm" onClick={() => setWorkout("new")} disabled={data.source === "demo"} title={data.source === "demo" ? "Load your own data first" : "Log a gym workout"} aria-label="Log gym workout"><IconPlus size={16} /><span className="hide-md">Log session</span></button>
          <SyncChip data={data} sync={sync} onRetry={retry} onOpen={() => setPane("sources")} />
          <button className="btn icon-btn" onClick={() => setPane("sources")} aria-label="Data and settings" title="Data & settings"><IconGear size={18} /></button>
        </div>
      </header>

      {data.source === "demo" && (apiReady ? (
        <form className="banner" onSubmit={(e) => { e.preventDefault(); doSync(bannerPw, 365).catch(() => {}); }}>
          <span><b>Your Garmin account is connected.</b> Enter your sync password once on this device to load your data. Until then you&apos;re seeing demo data.</span>
          <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input key={sync.attempt} className={`search ${sync.state === "error" ? "shake" : ""}`} aria-invalid={sync.state === "error" || undefined} style={{ minWidth: 180 }} type="password" placeholder="Sync password" aria-label="Sync password" value={bannerPw} onChange={(e) => setBannerPw(e.target.value)} autoComplete="current-password" />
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

      <main id="panel" role="tabpanel" aria-labelledby={`tab-${PARENT[tab]}`} className={filters ? "" : "no-filters"}>
        {tab !== PARENT[tab] && (
          <div className="subhead">
            <button className="back" onClick={() => go(up(tab))}><IconBack size={18} />{TAB_TITLE[up(tab)]}</button>
            <h1>{TAB_TITLE[tab]}</h1>
          </div>
        )}
        <Views tab={tab} data={data} settings={settings} range={range} sport={sport} onSelect={setSelected} go={go} openData={() => setPane("sources")} setData={setData} />
      </main>

      <nav className="bottomnav" aria-label="Sections">
        {NAV.slice(0, 2).map((n) => <button key={n.id} aria-current={PARENT[tab] === n.id ? "page" : undefined} onClick={() => go(n.id)}>{n.icon}{n.short}</button>)}
        <button className="log-fab" onClick={() => (data.source === "demo" ? setPane("sources") : setWorkout("new"))} aria-label="Log a gym session"><IconPlus size={24} /></button>
        {NAV.slice(2).map((n) => <button key={n.id} aria-current={PARENT[tab] === n.id ? "page" : undefined} onClick={() => go(n.id)}>{n.icon}{n.short}</button>)}
      </nav>

      {pane && <DataModal pane={pane} setPane={setPane} data={data} setData={setData} settings={settings} setSettings={setSettings} sync={sync} doSync={doSync} onClose={() => setPane(null)} />}
      {selected && (
        <ActivityModal a={selected} settings={settings} hr={hrProfile(data.activities, data.daily, settings)} onClose={() => setSelected(null)}
          data={data} setData={setData}
          onEdit={() => { setWorkout(selected); setSelected(null); }}
          onDelete={() => { setData({ ...data, activities: data.activities.filter((x) => x.id !== selected.id) }); setSelected(null); toast("Activity deleted"); }} />
      )}
      {workout && (
        <WorkoutModal initial={workout === "new" ? undefined : workout} settings={settings} canSync={!!getSecret()}
          onClose={() => setWorkout(null)}
          onSave={(w) => {
            const others = data.activities.filter((x) => x.id !== w.id);
            setData({ ...data, activities: [...others, w].sort((x, y) => x.start.localeCompare(y.start)) });
            setWorkout(null);
            toast(workout === "new" ? "Workout logged" : "Workout updated");
          }}
          onSettings={() => { setWorkout(null); setPane("prefs"); }} />
      )}
    </div>
  );
}

const NAV: { id: MainTab; label: string; short: string; icon: React.ReactNode }[] = [
  { id: "today", label: "Today", short: "Today", icon: <IconHome size={20} /> },
  { id: "journal", label: "Journal", short: "Journal", icon: <IconList size={20} /> },
  { id: "body", label: "Body", short: "Body", icon: <IconTrend size={20} /> },
  { id: "fuel", label: "Fuel", short: "Fuel", icon: <IconFlame size={20} /> },
];

/* ----------------------------- Sync status ----------------------------- */
function SyncChip({ data, sync, onRetry, onOpen }: { data: DataSet; sync: SyncState; onRetry: () => void; onOpen: () => void }) {
  if (sync.state === "running") {
    return <span className="source-pill" role="status"><IconSync size={13} className="spin" /><span className="pill-text shimmer-text">Syncing…</span></span>;
  }
  if (sync.state === "error") {
    return (
      <button key={sync.attempt} className="source-pill is-error shake" onClick={onRetry} title={sync.error} aria-label={`Sync failed: ${sync.error}. Retry`}>
        <IconAlert size={13} />Sync failed<span className="pill-action">Retry</span>
      </button>
    );
  }
  if (data.source === "demo") {
    return <button className="source-pill" onClick={onOpen} aria-label="Showing demo data. Open data sources"><i className="dot" style={{ background: "#c98500" }} /><span className="pill-text">Demo data</span></button>;
  }
  if (sync.justDone) {
    return <span className="source-pill is-done" role="status"><IconCheck size={13} className="pop-in" /><span className="pill-text">Up to date</span></span>;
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
  setData: React.Dispatch<React.SetStateAction<DataSet | null>>;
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
  return <Entrance tab={p.tab}>{view(ctx)}</Entrance>;
}
function Entrance({ tab, children }: { tab: Tab; children: React.ReactNode }) {
  const ref = useEntrance(tab);
  return <div ref={ref} key={tab}>{children}</div>;
}
function view(ctx: Ctx) {
  switch (ctx.tab) {
    case "fuel": return <FuelView {...ctx} />;
    case "today": return <Today {...ctx} />;
    case "readiness": return <ReadinessView {...ctx} />;
    case "journal": return <Journal {...ctx} />;
    case "body": return <BodyView {...ctx} />;
    case "load": return <Training {...ctx} />;
    case "recovery": return <Health {...ctx} />;
    case "year": return <YearView {...ctx} />;
    case "records": return <RecordsHome {...ctx} />;
    case "allrecords": return <Records {...ctx} />;
    case "gear": return <GearView {...ctx} />;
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

/** Everything Today and Readiness need: readiness, suggestion, latest wellness and form. */
function useToday(data: DataSet, hr: ReturnType<typeof hrProfile>) {
  const acts = data.activities;
  return useMemo(() => {
    const pmcAll = pmc(acts, hr);
    const last = pmcAll[pmcAll.length - 1];
    const ready = data.daily.length ? readiness(last, data.daily) : null;
    const plan = suggestSession(ready?.score, last?.tsb);
    const verdict = ready ? verdictText(ready.level, ready.parts) : last ? `${formLabel(last.tsb)}.` : "Not enough training data yet.";
    const wellness = [...data.daily].reverse();
    const pick = <K extends keyof DailyWellness>(k: K) => wellness.find((d) => d[k] !== undefined)?.[k];
    return { last, ready, plan, verdict, hrv: pick("hrv") as number | undefined, rhr: pick("restingHr") as number | undefined, sleepS: pick("sleepS") as number | undefined, sleepScore: pick("sleepScore") as number | undefined };
  }, [acts, data.daily, hr]);
}
/** Day bars: one blue per band of training load, light for easy days, deep for hard ones. */
const LOAD_SHADES = [
  { max: 40, bg: "#d6eefb", label: "very easy" },
  { max: 80, bg: "#a6d8f4", label: "easy" },
  { max: 130, bg: "#6bb6e8", label: "moderate" },
  { max: 200, bg: "#3487cf", label: "hard" },
  { max: Infinity, bg: "#1c5aa6", label: "very hard" },
];
const loadShade = (load: number) => LOAD_SHADES.find((x) => load < x.max)!;
const readyColor = (score?: number) => (score === undefined ? C.fitness : score >= 75 ? "#70d4b5" : score >= 55 ? "#79c4e8" : score >= 35 ? "#f1b95f" : "#d98983");
const FACTOR_COLOR = (label: string) => (/^Form/.test(label) ? "#f1b95f" : /^HRV/.test(label) ? "#79c4e8" : /^Sleep/.test(label) ? "#d98983" : /^Resting/.test(label) ? "#d98983" : "#70d4b5");
const TONE_HOT: Record<Tone, number> = { push: 3, steady: 2, easy: 1, rest: 0 };

function TiltCard({ className, children, ...rest }: React.HTMLAttributes<HTMLElement> & { as?: "section" | "button"; onClick?: () => void }) {
  const ref = useTilt<HTMLElement>();
  const Tag = (rest.as ?? "section") as "section";
  const { as: _as, ...props } = rest; void _as;
  return <Tag ref={ref as React.Ref<HTMLElement>} className={`${className ?? ""} is-tilt`} {...props}>{children}</Tag>;
}

function formPoints(all: ReturnType<typeof pmc>, days: number): FormPoint[] {
  return all.slice(-days).map((p) => ({ date: p.date, label: fmtDate(p.date, { day: "numeric", month: "short" }), ctl: Math.round(p.ctl), atl: Math.round(p.atl), tsb: Math.round(p.tsb) }));
}

function Today({ data, settings, hr, onSelect, go }: Ctx) {
  const u = settings.units;
  const acts = data.activities;
  const t = useToday(data, hr);
  const { last, ready, plan } = t;
  const pmcAll = useMemo(() => pmc(acts, hr), [acts, hr]);
  const points = useMemo(() => formPoints(pmcAll, 60), [pmcAll]);
  const marks = useMemo(() => points.map((p, i) => ({ i, a: acts.find((a) => dayOf(a) === p.date && a.distanceKm >= 21) })).filter((m) => m.a).map((m) => ({ i: m.i, label: m.a!.title.trim() })), [points, acts]);
  const st = streaks(acts);
  const year = today().getFullYear();
  const goalActs = acts.filter((a) => a.start.startsWith(String(year)) && (settings.goalSport === "all" || a.sport === settings.goalSport));
  const ytd = goalActs.reduce((s, a) => s + a.distanceKm, 0);
  const lastAct = acts[acts.length - 1];
  const hrvPart = ready?.parts.find((p) => p.label.startsWith("HRV"));
  const rhrPart = ready?.parts.find((p) => p.label.startsWith("Resting"));
  const hour = new Date().getHours();
  const daily = data.daily.slice(-21);
  const week: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today(), i - 6), k = ymd(d);
    const a = acts.filter((x) => dayOf(x) === k);
    const top = [...a].sort((x, y) => y.durationS - x.durationS)[0];
    const load = a.reduce((s, x) => s + activityLoad(x, hr), 0);
    return {
      key: k, dow: d.toLocaleDateString("en-GB", { weekday: "short" }), date: fmtDate(k, { weekday: "long", day: "numeric", month: "short" }),
      title: top ? top.title.trim() : k === ymd(today()) ? "Nothing yet today" : "Rest", load, color: top ? loadShade(load).bg : null, today: k === ymd(today()),
      stats: top ? [
        ...(top.distanceKm ? [[fmtDist(top.distanceKm, u), "distance"] as [string, string]] : []),
        [fmtDur(top.durationS), "time"], ...(top.avgHr ? [[String(top.avgHr), "avg bpm"] as [string, string]] : []), [String(Math.round(load)), "load"],
      ] : [],
      open: top ? () => onSelect(top) : undefined,
    };
  });
  return (
    <div className="stack">
      <div className="greet">
        <div className="eyebrow">{fmtDate(ymd(today()), { weekday: "long", day: "numeric", month: "long" })}</div>
        <h1>{hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}</h1>
      </div>
      <div className="grid">
        <TiltCard className="card span-8 fx-ready" aria-labelledby="ready-h">
          <div className="card-head"><h2 id="ready-h">Readiness</h2><button className="more link-btn" onClick={() => go("readiness")}>Details <IconChevron size={14} /></button></div>
          <div className="fx-ready-body">
            {ready ? (
              <Reactor score={ready.score} level={ready.level} color={readyColor(ready.score)} parts={ready.parts.map((p) => ({ label: p.label, value: p.value, effect: p.effect, color: FACTOR_COLOR(p.label) }))}>
                <p className="fx-verdict">{t.verdict.replace(/^[A-Za-z]+: /, "").replace(/^./, (c) => c.toUpperCase())}</p>
              </Reactor>
            ) : (
              <><div className="form-only"><div className="big num">{last ? last.tsb.toFixed(0) : "–"}</div><div className="lvl">Form</div></div><p className="fx-verdict">{t.verdict}</p></>
            )}
          </div>
        </TiltCard>
        <TiltCard className="card span-4 call-card fx-call" aria-labelledby="call-h" style={{ background: TONE_COLOR[plan.tone] }}>
          <div className="fx-scan" aria-hidden="true" />
          <div><div className="eyebrow" id="call-h">Today’s call</div><div className="call-title">{plan.title}</div><div className="call-detail">{plan.detail}</div></div>
          <Zones hot={TONE_HOT[plan.tone]} />
        </TiltCard>

        <button className="span-12 tap vitals" onClick={() => go("recovery")} aria-label="Recovery details">
          <div className="kpi"><div className="label">HRV</div><div className="value">{t.hrv ? <CountUp value={t.hrv} /> : "–"}<small>ms</small></div><div className="delta">{hrvPart ? `${hrvPart.value} vs baseline` : "overnight"}</div><Spark values={daily.map((d) => d.hrv ?? NaN).filter(Number.isFinite)} color="#79c4e8" /></div>
          <div className="kpi"><div className="label">Resting HR</div><div className="value">{t.rhr ? <CountUp value={t.rhr} /> : "–"}<small>bpm</small></div><div className="delta">{rhrPart ? `${rhrPart.value} vs baseline` : "latest"}</div><Spark values={daily.map((d) => d.restingHr ?? NaN).filter(Number.isFinite)} color="#d98983" /></div>
          <div className="kpi"><div className="label">Sleep</div><div className="value">{t.sleepS ? fmtDur(t.sleepS, true) : "–"}</div><div className="delta">{t.sleepScore ? `Score ${t.sleepScore}` : "last night"}</div><Spark values={daily.map((d) => (d.sleepS ?? NaN) / 3600).filter(Number.isFinite)} color="#d98983" /></div>
          <div className="kpi"><div className="label">Fitness</div><div className="value">{last ? <CountUp value={last.ctl} /> : "–"}<small>CTL</small></div><div className="delta accent">{last ? `Form ${last.tsb >= 0 ? "+" : ""}${last.tsb.toFixed(0)}, ${formLabel(last.tsb).split(" – ")[0].toLowerCase()}` : ""}</div><Spark values={points.slice(-21).map((p) => p.ctl)} color="#f1b95f" /></div>
        </button>

        <section className="card span-8" aria-labelledby="form-h">
          <div className="card-head"><h2 id="form-h">Fitness and fatigue, drag to travel through time</h2><button className="more link-btn" onClick={() => go("load")}>Training load <IconChevron size={14} /></button></div>
          <FormScrub points={points} marks={marks} />
        </section>
        <TiltCard as="button" className="card span-4 tap fx-year" onClick={() => go("year")} aria-label="Year details">
          <div className="card-head" style={{ width: "100%" }}><h2>{year} goal</h2><span className="hint">{fmtDist(settings.yearlyGoalKm, u, 0)}</span></div>
          <YearRing done={dist(ytd, u)} goal={dist(settings.yearlyGoalKm, u)} label={`${u}, ${Math.round((ytd / settings.yearlyGoalKm) * 100)}%`} />
        </TiltCard>

        <section className="card span-7" aria-labelledby="week7-h">
          <div className="card-head"><h2 id="week7-h">Last 7 days, tap a day</h2><span className="hint">streak {st.current} d, height and colour are load</span></div>
          <WeekBars days={week} />
        </section>
        {lastAct && (
          <TiltCard as="button" className="card span-5 tap" onClick={() => onSelect(lastAct)} aria-label={`Last activity: ${lastAct.title}`}>
            <div className="card-head"><h2>Last effort, {fmtDate(lastAct.start, { weekday: "short", day: "numeric", month: "short" })}</h2><IconChevron size={16} /></div>
            <div className="effort-title">{lastAct.title}</div>
            <div className="form-strip">
              <div><div className="value num">{lastAct.distanceKm ? fmtDist(lastAct.distanceKm, u) : fmtDur(lastAct.durationS, true)}</div><div className="muted small">{lastAct.distanceKm ? "distance" : "time"}</div></div>
              <div><div className="value num">{lastAct.distanceKm ? fmtDur(lastAct.durationS) : (lastAct.calories ? fmtInt(lastAct.calories) : "–")}</div><div className="muted small">{lastAct.distanceKm ? "time" : "kcal"}</div></div>
              <div><div className="value num">{lastAct.avgHr ?? "–"}</div><div className="muted small">avg bpm</div></div>
            </div>
          </TiltCard>
        )}
      </div>
    </div>
  );
}

function ReadinessView({ data, hr }: Ctx) {
  const { last, ready, plan, verdict } = useToday(data, hr);
  return (
    <div className="grid">
      <section className="card span-12 fx-ready" aria-label="Readiness">
        <div className="fx-ready-body">
          {ready ? <Reactor score={ready.score} level={ready.level} color={readyColor(ready.score)} parts={ready.parts.map((p) => ({ label: p.label, value: p.value, effect: p.effect, color: FACTOR_COLOR(p.label) }))}><p className="fx-verdict">{verdict}</p></Reactor>
            : <div className="form-only"><div className="big num">{last ? last.tsb.toFixed(0) : "–"}</div><div className="lvl">Form</div></div>}
          <div><div className="note">An estimate from form, HRV, sleep and resting heart rate, not Garmin&apos;s score. Starts at 60; each factor adds or takes away points. Prime 75+, Ready 55+, Moderate 35+, otherwise Low.</div></div>
        </div>
      </section>
      <section className="card span-7" aria-labelledby="factors-h">
        <CardHead id="factors-h" title="What moves the score" />
        {ready ? <FactorBars parts={ready.parts} /> : <p className="note">Connect Garmin sync to add HRV, sleep and resting heart rate.</p>}
      </section>
      <section className="card span-5 call-card fx-call" style={{ background: TONE_COLOR[plan.tone] }}>
        <div className="fx-scan" aria-hidden="true" />
        <div><div className="eyebrow">So today</div><div className="call-title">{plan.title}</div><div className="call-detail">{plan.detail}</div></div>
        <Zones hot={TONE_HOT[plan.tone]} />
      </section>
    </div>
  );
}

function FuelView({ data, hr }: Ctx) {
  const { plan } = useToday(data, hr);
  const k = ymd(today());
  const todays = data.activities.filter((a) => dayOf(a) === k);
  return <Fuel fuel={fuelFor(plan.tone, { gym: todays.some((a) => a.sport === "strength"), longRun: todays.some((a) => a.sport === "run" && a.distanceKm >= 15) })} />;
}

function LinkRow({ title, sub, onClick }: { title: string; sub: string; onClick: () => void }) {
  return <button className="link-row" onClick={onClick}><span><b>{title}</b><span className="muted small">{sub}</span></span><IconChevron size={18} /></button>;
}

function BodyView(p: Ctx) {
  const { data, settings, hr, go } = p;
  const u = settings.units;
  const [metric, setMetric] = useState<"distance" | "time" | "load">("distance");
  const [weeks, setWeeks] = useState(16);
  const last = useMemo(() => { const x = pmc(data.activities, hr); return x[x.length - 1]; }, [data.activities, hr]);
  const recent = data.daily.slice(-120);
  return (
    <div className="stack">
      <div className="greet"><h1>Body</h1><div className="muted">How you’re trending</div></div>
      <div className="grid">
        <button className="card span-6 tap" onClick={() => go("load")} aria-label="Training load details">
          <div className="card-head"><h2>Training load</h2><IconChevron size={16} /></div>
          <div className="form-strip">
            <div><div className="value num accent">{last?.tsb.toFixed(0) ?? "–"}</div><div className="muted small">Form · {last ? formLabel(last.tsb) : ""}</div></div>
            <div><div className="value num">{last?.ctl.toFixed(0) ?? "–"}</div><div className="muted small">Fitness</div></div>
            <div><div className="value num">{last?.atl.toFixed(0) ?? "–"}</div><div className="muted small">Fatigue</div></div>
          </div>
          <div className="note" style={{ marginTop: 8 }}>Fitness, fatigue and form over time, pace trend and intensity zones</div>
        </button>
        <section className="card span-6" aria-labelledby="bhrv-h">
          <div className="card-head"><h2 id="bhrv-h">Overnight HRV</h2><button className="btn ghost sm" onClick={() => go("recovery")}>Recovery<IconChevron size={14} /></button></div>
          {recent.some((d) => d.hrv) ? <WellnessLine data={recent} field="hrv" color="#79c4e8" unit="ms" height={170} /> : <div className="empty"><p>No HRV data yet. Garmin sync adds it.</p></div>}
        </section>
        <section className="card span-6" aria-labelledby="bsleep-h">
          <div className="card-head"><h2 id="bsleep-h">Sleep · last 14 nights</h2><span className="hint">dashed = 8h</span></div>
          {recent.some((d) => d.sleepS) ? <WellnessBars data={data.daily.slice(-14)} field="sleepS" color="#79c4e8" unit="h" transform={(v) => v / 3600} goal={8} digits={1} height={170} /> : <div className="empty"><p>No sleep data yet.</p></div>}
        </section>
        <section className="card span-6" aria-labelledby="bvol-h">
          <div className="card-head">
            <h2 id="bvol-h">Weekly volume</h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <div className="seg" role="group" aria-label="Metric">{(["distance", "time", "load"] as const).map((m) => <button key={m} aria-pressed={metric === m} onClick={() => setMetric(m)}>{m === "distance" ? "Distance" : m === "time" ? "Time" : "Load"}</button>)}</div>
              <div className="seg" role="group" aria-label="Weeks shown">{[8, 16, 52].map((w) => <button key={w} aria-pressed={weeks === w} onClick={() => setWeeks(w)}>{w}w</button>)}</div>
            </div>
          </div>
          <WeeklyBars data={weekly(data.activities, weeks, metric, hr, u)} metric={metric} units={u} />
        </section>
        <div className="card span-12 links">
          <LinkRow title="Training load" sub="Fitness, fatigue, form, pace trend and intensity" onClick={() => go("load")} />
          <LinkRow title="Recovery" sub="Resting HR, HRV, sleep, steps, Body Battery and stress" onClick={() => go("recovery")} />
          <LinkRow title="Year" sub="Goal, year vs year, sport mix and training clock" onClick={() => go("year")} />
        </div>
      </div>
    </div>
  );
}

function RecordsButton({ data, u, onOpen }: { data: DataSet; u: Settings["units"]; onOpen: () => void }) {
  const events = useMemo(() => prHistory(data.activities), [data.activities]);
  const last = events[events.length - 1];
  return (
    <button className="records-btn" onClick={onOpen} aria-label={`Records${last ? `, latest: ${last.label} ${fmtRecord(last, u)}` : ""}`}>
      <span className="records-ic"><IconTrophy size={18} /></span>
      <span><b>Records</b>{last && <small>Latest: {last.label} {fmtRecord(last, u)}</small>}</span>
      <IconChevron size={16} />
    </button>
  );
}

function Journal(p: Ctx) {
  const [cal, setCal] = useState(false);
  return (
    <div className="stack">
      <div className="greet row-between">
        <div><h1>Journal</h1><div className="muted">{fmtInt(p.data.activities.length)} activities</div></div>
        <div className="journal-actions">
        <RecordsButton data={p.data} u={p.settings.units} onOpen={() => p.go("records")} />
        <div className="seg" role="group" aria-label="View">
          <button aria-pressed={!cal} onClick={() => setCal(false)}>List</button>
          <button aria-pressed={cal} onClick={() => setCal(true)}>Calendar</button>
        </div>
        </div>
      </div>
      {cal ? (
        <section className="card" aria-labelledby="heat-h">
          <div className="card-head"><h2 id="heat-h">Last 12 months</h2><span className="hint">{fmtInt(streaks(p.data.activities.filter((a) => dayOf(a) >= ymd(addDays(today(), -365)))).activeDays)} active days · all sports</span></div>
          <Heatmap acts={p.data.activities} units={p.settings.units} />
        </section>
      ) : <Activities {...p} />}
    </div>
  );
}

function YearView({ settings, data, sport, range, rangeAll, inRange }: Ctx) {
  const u = settings.units;
  const race = useMemo(() => yearRace(data.activities, sport, u), [data.activities, sport, u]);
  const sports = bySport(rangeAll);
  const year = today().getFullYear();
  const acts = data.activities;
  const goalActs = acts.filter((a) => a.start.startsWith(String(year)) && (settings.goalSport === "all" || a.sport === settings.goalSport));
  const ytd = goalActs.reduce((s, a) => s + a.distanceKm, 0);
  const doy = (today().getTime() - new Date(year, 0, 1).getTime()) / 864e5 + 1;
  const expected = (settings.yearlyGoalKm * doy) / 365;
  const projected = (ytd / doy) * 365;
  const yearActs = acts.filter((a) => a.start.startsWith(String(year)));
  return (
    <div className="grid">
      <section className="card span-12" aria-labelledby="ytot-h">
        <CardHead id="ytot-h" title={`${year} so far`}><span className="hint">all sports</span></CardHead>
        <div className="kpis">
          <div className="kpi"><div className="label">Distance</div><div className="value">{fmtInt(dist(yearActs.reduce((s, a) => s + a.distanceKm, 0), u))}<small>{u}</small></div></div>
          <div className="kpi"><div className="label">Time</div><div className="value">{fmtHours(yearActs.reduce((s, a) => s + a.durationS, 0))}</div></div>
          <div className="kpi"><div className="label">Activities</div><div className="value">{fmtInt(yearActs.length)}</div></div>
          <div className="kpi"><div className="label">Calories</div><div className="value">{fmtInt(yearActs.reduce((s, a) => s + (a.calories ?? 0), 0))}<small>kcal</small></div></div>
        </div>
      </section>
      <section className="card span-5" aria-labelledby="goal-h">
        <div className="card-head"><h2 id="goal-h">{year} goal</h2><span className="hint">{settings.goalSport === "all" ? "All sports" : SPORT_LABEL[settings.goalSport]}</span></div>
        <div className="goal-figs num"><span className="value">{fmtDist(ytd, u, 0)}</span><span className="muted">of {fmtDist(settings.yearlyGoalKm, u, 0)}</span></div>
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={Math.round(settings.yearlyGoalKm)} aria-valuenow={Math.round(ytd)} aria-label={`${year} goal progress`}>
          <span style={{ width: `${Math.min(100, (ytd / settings.yearlyGoalKm) * 100)}%`, background: ytd >= expected ? "#70d4b5" : "var(--accent)" }} />
          <i className="pace-mark" style={{ left: `${Math.min(100, (expected / settings.yearlyGoalKm) * 100)}%` }} />
        </div>
        <div className="note" style={{ marginTop: 8 }}><b className="secondary">{ytd >= expected ? "Ahead of schedule" : `${fmtDist(expected - ytd, u, 0)} behind schedule`}</b> · on pace for {fmtDist(projected, u, 0)}. The white marker is where you should be today. Change the goal in Data &amp; settings.</div>
      </section>
      <section className="card span-7" aria-labelledby="mix-h">
        <CardHead id="mix-h" title="Sport mix"><Scope sport="all" range={range} /></CardHead>
        <HBars rows={sports.sort((a, b) => b.durationS - a.durationS).map((x) => ({
          label: SPORT_LABEL[x.sport], value: x.durationS, color: SPORT_COLOR[x.sport],
          sub: `${x.count}× ${x.distanceKm ? "· " + fmtDist(x.distanceKm, u, 0) : ""}`, icon: <SportIcon sport={x.sport} size={15} />,
        }))} fmt={(v) => fmtHours(v)} />
      </section>
      <section className="card span-12" aria-labelledby="yoy-h">
        <CardHead id="yoy-h" title="Year vs year"><Scope sport={sport} label="All years" /></CardHead>
        <YearRace data={race} units={u} goal={sport === settings.goalSport ? settings.yearlyGoalKm : undefined} />
      </section>
      <section className="card span-12" aria-labelledby="clock-h">
        <CardHead id="clock-h" title="Training clock"><span className="hint">Weekday × start hour</span><Scope sport={sport} range={range} /></CardHead>
        <Punchcard grid={punchcard(inRange)} />
      </section>
    </div>
  );
}

function RecordsHome({ data, settings, onSelect, go }: Ctx) {
  return (
    <div className="stack">
      <div className="muted" style={{ marginTop: -8 }}>{prHistory(data.activities).length} records set</div>
      <div className="grid">
        <RecordsWall data={data} u={settings.units} onSelect={onSelect} part="wall" />
        <RacePredictor data={data} settings={settings} onSelect={onSelect} />
        <div className="card span-12 links">
          <LinkRow title="All records & timeline" sub="Every PR, more records, streaks and all-time totals" onClick={() => go("allrecords")} />
          <LinkRow title="Shoes" sub="Kilometres on each pair" onClick={() => go("gear")} />
        </div>
      </div>
    </div>
  );
}

function GearView({ data, setData, settings }: Ctx) {
  return <div className="grid"><section className="card span-12" aria-labelledby="shoes-h"><ShoesCard data={data} setData={setData} u={settings.units} /></section></div>;
}

/* ----------------------------- Training ----------------------------- */
function CardHead({ id, title, children }: { id: string; title: React.ReactNode; children?: React.ReactNode }) {
  return <div className="card-head"><h2 id={id}>{title}</h2><div className="head-meta">{children}</div></div>;
}

function Training({ settings, hr, inRange, rangeAll, pmcRange, data, range, sport, setData, onSelect }: Ctx) {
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

      <RacePredictor data={data} settings={settings} onSelect={onSelect} />

      <section className="card span-7" aria-labelledby="pace-h">
        <CardHead id="pace-h" title="Running pace trend"><span className="hint">{runs.length} runs</span><Scope label={`Runs · ${RANGE_LABEL[range]}`} /></CardHead>
        {sport !== "all" && sport !== "run" ? <div className="empty"><p>Pace trend is for runs. Switch the sport filter to Run or All sports.</p></div> : <PaceTrend runs={runs} units={u} />}
      </section>

      <section className="card span-5" aria-labelledby="zone-h">
        <CardHead id="zone-h" title="Intensity distribution"><Scope sport={sport} range={range} /></CardHead>
        <HBars rows={zones.map((z, i) => ({ label: z.zone, value: z.seconds, color: ZONE_COLORS[i], sub: `${z.pct}%` }))} fmt={(v) => fmtHours(v)} />
        <div className="note" style={{ marginTop: 12 }}>
          Time by average-HR zone (approx.), as % of max HR ({ZONES.slice(1).map((z) => `${Math.round(z.lo * 100)}`).join(" / ")}%).
          {zones[0].pct + zones[1].pct >= 70 ? " Mostly easy — polarised-style base." : " Consider more easy volume (aim ~80% in Z1–Z2)."}
        </div>
      </section>

    </div>
  );
}

function RacePredictor({ data, settings, onSelect }: Pick<Ctx, "data" | "settings" | "onSelect">) {
  const u = settings.units;
  const preds = useMemo(() => predictRaces(data.activities), [data.activities]);
  const recs = useMemo(() => currentRecords(prHistory(data.activities)), [data.activities]);
  const [i, setI] = useState(0);
  const CONF = { high: "Solid", medium: "Rough", low: "Ballpark" } as const;
  const REC_KEY: Record<string, string> = { "5k": "5k", "10k": "10k", half: "half", marathon: "marathon" };
  const clock = (sec: number) => {
    const t = Math.round(sec), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = String(t % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`;
  };
  const p = preds[Math.min(i, preds.length - 1)];
  const rec = p ? recs.get(REC_KEY[p.key]) : undefined;
  return (
    <section className="card span-12" aria-labelledby="predict-h">
      <CardHead id="predict-h" title="Race predictor"><span className="hint">from your best runs, last {PREDICT_WINDOW_DAYS} days</span></CardHead>
      {!p ? (
        <div className="empty"><p>Run at least 3 km in the last {PREDICT_WINDOW_DAYS} days to get race predictions.</p></div>
      ) : (
        <div className="fx-pred">
          <div>
            <SpringPicker id="race" label="Distance" options={preds.map((x, k) => ({ id: String(k), name: x.label }))} value={String(Math.min(i, preds.length - 1))} onChange={(v) => setI(+v)} />
            <Roll text={clock(p.seconds)} />
            <div className="fx-pred-meta">
              <span>Pace <b className="mono">{fmtPace(p.seconds / p.km, u)}</b></span>
              <span>Per lap <b className="mono">{clock((p.seconds / p.km) * 0.4)}</b></span>
              {rec && <span>Your record <b className="mono">{fmtRecord(rec, u)}</b></span>}
            </div>
            <button className="link-btn small" onClick={() => onSelect(p.source)}>
              <span className={`conf conf-${p.confidence}`}>{CONF[p.confidence]}</span> from {fmtDist(p.source.distanceKm, u)} on {fmtDate(p.source.start, { day: "numeric", month: "short" })}: open that run
            </button>
          </div>
          <LapRunner lapS={(p.seconds / p.km) * 0.4} />
        </div>
      )}
      <div className="note" style={{ marginTop: 12 }}>
        Each recent run is extrapolated with Riegel&apos;s formula and the fastest result counts, so hard efforts move these more than easy days.
        Predictions from much shorter runs are optimistic, especially for the marathon, which also needs the long-run volume behind it.
      </div>
    </section>
  );
}

/* ----------------------------- Activities ----------------------------- */
function ActRow({ a, u, onClick, compact, pr }: { a: Activity; u: Settings["units"]; onClick: () => void; compact?: boolean; pr?: boolean }) {
  const pace = a.sport === "run" || a.sport === "walk" || a.sport === "hike" ? fmtPace(pacePerKm(a), u) : a.sport === "ride" ? fmtSpeed(a.distanceKm, a.movingS || a.durationS, u) : a.sport === "swim" && a.distanceKm ? `${fmtPace(pacePerKm(a) / 10, "km", false)} /100m` : "";
  return (
    <button className="act" onClick={onClick}>
      <div className="act-icon" style={{ background: `${SPORT_COLOR[a.sport]}26`, color: SPORT_COLOR[a.sport] }}><SportIcon sport={a.sport} size={20} /></div>
      <div style={{ minWidth: 0 }}>
        <div className="act-title">{a.title}{pr && <span className="pr-badge" title="Set a personal record">PR</span>}</div>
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
function Activities({ inRange, settings, onSelect, hr, range, sport, data }: Ctx) {
  const u = settings.units;
  const prs = useMemo(() => prLabels(prHistory(data.activities)), [data.activities]);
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
                  <td><span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}><span style={{ color: SPORT_COLOR[a.sport] }}><SportIcon sport={a.sport} size={15} /></span>{a.title}{prs.has(a.id) && <span className="pr-badge" title="Set a personal record">PR</span>}</span></td>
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
          {rows.slice(0, limit).map((a) => <ActRow key={a.id} a={a} u={u} onClick={() => onSelect(a)} pr={prs.has(a.id)} />)}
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
      <RecordsWall data={data} u={u} onSelect={onSelect} part="timeline" />
      <section className="card span-12">
        <div className="card-head">
          <h2>More records</h2>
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
/* ----------------------------- Records wall ----------------------------- */
function fmtRecord(e: PrEvent | { kind: "time" | "distance"; value: number }, u: Settings["units"]) {
  return e.kind === "time" ? fmtDur(Math.round(e.value)) : fmtDist(e.value, u);
}
function fmtGain(e: PrEvent, u: Settings["units"]) {
  if (e.prev === undefined) return "First record";
  if (e.kind === "time") return `${fmtDur(Math.round(e.prev - e.value))} faster`;
  return `+${fmtDist(e.value - e.prev, u)}`;
}

function RecordsWall({ data, u, onSelect, part }: { data: DataSet; u: Settings["units"]; onSelect: (a: Activity) => void; part: "wall" | "timeline" }) {
  const events = useMemo(() => prHistory(data.activities), [data.activities]);
  const cur = currentRecords(events);
  const vol = runVolumeRecords(data.activities);
  const keys = [...RUN_BANDS.map((b) => b.key), "longest-run", "longest-ride"];
  const recent = [...events].reverse();
  const [all, setAll] = useState(false);
  // Hero: the longest standard distance you hold a time for (marathon > half > 10 km > 5 km).
  const heroKey = [...RUN_BANDS].reverse().find((b) => cur.get(b.key))?.key;
  const hero = heroKey ? cur.get(heroKey) : undefined;
  return (
    <>
      {part === "wall" && (
      <>
      {hero && (
        <button className="span-12 pr-hero" onClick={() => onSelect(hero.activity)}>
          <span className="eyebrow">{hero.label} · {fmtDate(hero.activity.start, { day: "numeric", month: "short", year: "numeric" })}</span>
          <span className="pr-hero-sub" style={{ fontWeight: 600, opacity: 1 }}>{hero.activity.title.trim()}</span>
          <span className="pr-hero-time num">{fmtRecord(hero, u)}</span>
          <span className="pr-hero-sub">{hero.prev === undefined ? `Your first ${hero.label.toLowerCase()}.` : `${fmtGain(hero, u)} than before.`}</span>
        </button>
      )}
      <section className="card span-12" aria-labelledby="wall-h">
        <CardHead id="wall-h" title="Records wall"><span className="hint">All time</span></CardHead>
        <div className="rec-grid">
          {keys.filter((k) => k !== heroKey).map((k) => {
            const e = cur.get(k);
            const band = RUN_BANDS.find((b) => b.key === k);
            const label = band?.label ?? (k === "longest-run" ? "Longest run" : "Longest ride");
            if (!e) {
              if (k === "longest-ride") return null;
              return (
                <div key={k} className="rec wall empty-rec">
                  <div className="label">{label}</div><div className="value muted">–</div>
                  <div className="sub">{band ? `No run of about ${band.label} yet` : "No runs yet"}</div>
                </div>
              );
            }
            return (
              <button key={k} className="rec click wall" onClick={() => onSelect(e.activity)}>
                <div className="label">{label}</div>
                <div className="value">{fmtRecord(e, u)}</div>
                <div className="sub">{band ? `${fmtPace(e.value / band.km, u)} · ` : ""}{fmtDate(e.activity.start, { day: "numeric", month: "short", year: "numeric" })}</div>
                <div className="sub muted">{e.activity.title}</div>
                {e.prev !== undefined && <div className="gain">{fmtGain(e, u)}</div>}
              </button>
            );
          })}
          {vol.week && (
            <div className="rec wall"><div className="label">Biggest running week</div><div className="value">{fmtDist(vol.week[1], u)}</div><div className="sub">Week of {fmtDate(vol.week[0], { day: "numeric", month: "short", year: "numeric" })}</div></div>
          )}
          {vol.month && (
            <div className="rec wall"><div className="label">Biggest running month</div><div className="value">{fmtDist(vol.month[1], u)}</div><div className="sub">{fmtDate(vol.month[0] + "-01", { month: "long", year: "numeric" })}</div></div>
          )}
        </div>
        <div className="note" style={{ marginTop: 10 }}>
          Distance records use whole runs of about that distance (e.g. 4.95–6.5 km for 5 km), timed by the clock including stops, like a race result, and scaled to the exact distance. A faster 5 km inside a longer run doesn&apos;t count. Treadmill runs count for distance only.
        </div>
      </section>
      </>
      )}
      {part === "timeline" && (

      <section className="card span-12" aria-labelledby="prtl-h">
        <CardHead id="prtl-h" title="Record timeline"><span className="hint">{events.length} records set</span></CardHead>
        {recent.length ? (
          <>
            <ol className="pr-timeline">
              {recent.slice(0, all ? recent.length : 8).map((e, i) => (
                <li key={`${e.key}-${e.activity.id}-${i}`}>
                  <button className="pr-row" onClick={() => onSelect(e.activity)}>
                    <span className="pr-date muted">{fmtDate(e.activity.start, { day: "numeric", month: "short", year: "2-digit" })}</span>
                    <span className="pr-what"><b>{e.label}</b> <span className="muted">· {e.activity.title}</span></span>
                    <span className="pr-val">{fmtRecord(e, u)}</span>
                    <span className={e.prev === undefined ? "pr-gain muted" : "pr-gain"}>{fmtGain(e, u)}</span>
                  </button>
                </li>
              ))}
            </ol>
            {recent.length > 8 && <div style={{ textAlign: "center", marginTop: 10 }}><button className="btn" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${recent.length}`}</button></div>}
          </>
        ) : <div className="empty"><p>No records yet: your first run will set some.</p></div>}
      </section>
      )}
    </>
  );
}

/* ----------------------------- Shoes ----------------------------- */
function ShoesCard({ data, setData, u }: { data: DataSet; setData: React.Dispatch<React.SetStateAction<DataSet | null>>; u: Settings["units"] }) {
  const gear = data.gear ?? EMPTY_GEAR;
  const stats = shoeStats(gear, data.activities);
  const [edit, setEdit] = useState<Shoe | "new" | null>(null);
  const [showRetired, setShowRetired] = useState(false);
  const demo = data.source === "demo";
  const put = (g: Gear) => setData((d) => (d ? { ...d, gear: g } : d));
  const active = stats.filter((s) => !s.shoe.retired), retired = stats.filter((s) => s.shoe.retired);
  const row = (s: (typeof stats)[number]) => {
    const tone = s.pct >= 1 ? "var(--bad, #e5484d)" : s.pct >= 0.8 ? "var(--warning)" : "var(--accent)";
    return (
      <div key={s.shoe.id} className="shoe fx-shoe">
        <ShoeArt km={s.km} limit={s.shoe.limitKm} color={s.shoe.color} />
        <div className="fx-shoe-info">
        <div className="shoe-top">
          <div style={{ minWidth: 0 }}>
            <div className="shoe-name">{s.shoe.name}{gear.defaultShoe === s.shoe.id && !s.shoe.retired && <span className="chip static mini">Default</span>}{s.shoe.retired && <span className="chip static mini">Retired</span>}</div>
            <div className="muted" style={{ fontSize: 12 }}>{s.runs} {s.runs === 1 ? "activity" : "activities"}{s.last ? ` · last ${fmtDate(s.last, { day: "numeric", month: "short" })}` : ""}{s.shoe.startKm ? ` · incl. ${fmtDist(s.shoe.startKm, u, 0)} before Pulse` : ""}</div>
          </div>
          <div className="shoe-km">{fmtDist(s.km, u, 0)}<small> / {fmtDist(s.shoe.limitKm, u, 0)}</small></div>
        </div>
        <div className="bar-track" aria-hidden="true"><div style={{ width: `${Math.min(100, s.pct * 100)}%`, background: tone }} /></div>
        {s.pct >= 0.8 && !s.shoe.retired && <div className="note" style={{ marginTop: 4 }}>{s.pct >= 1 ? "Past its distance limit. Time to think about a new pair." : "Getting close to its distance limit."}</div>}
        <div className="shoe-actions">
          {!s.shoe.retired && gear.defaultShoe !== s.shoe.id && <button className="btn ghost sm" onClick={() => put({ ...gear, defaultShoe: s.shoe.id, shoes: gear.shoes.map((x) => (x.id === s.shoe.id ? { ...x, since: x.since || ymd(new Date()) } : x)) })}>Make default</button>}
          <button className="btn ghost sm" onClick={() => setEdit(s.shoe)}>Edit</button>
          <button className="btn ghost sm" onClick={() => put({ ...gear, shoes: gear.shoes.map((x) => (x.id === s.shoe.id ? { ...x, retired: !x.retired } : x)), defaultShoe: !s.shoe.retired && gear.defaultShoe === s.shoe.id ? undefined : gear.defaultShoe })}>{s.shoe.retired ? "Bring back" : "Retire"}</button>
        </div>
        </div>
      </div>
    );
  };
  return (
    <>
      <CardHead id="shoes-h" title="Shoes">{!demo && !edit && <button className="btn sm" onClick={() => setEdit("new")}>Add shoes</button>}</CardHead>
      {edit ? (
        <ShoeForm shoe={edit === "new" ? undefined : edit} u={u} isDefault={edit !== "new" && gear.defaultShoe === edit.id} first={!gear.shoes.length}
          onCancel={() => setEdit(null)}
          onDelete={edit === "new" ? undefined : () => {
            const id = edit.id;
            const assign = Object.fromEntries(Object.entries(gear.assign).filter(([, v]) => v !== id));
            put({ shoes: gear.shoes.filter((x) => x.id !== id), assign, defaultShoe: gear.defaultShoe === id ? undefined : gear.defaultShoe });
            setEdit(null);
            toast("Shoes removed");
          }}
          onSave={(sh, makeDefault) => {
            const shoes = gear.shoes.some((x) => x.id === sh.id) ? gear.shoes.map((x) => (x.id === sh.id ? sh : x)) : [...gear.shoes, sh];
            put({ ...gear, shoes, defaultShoe: makeDefault ? sh.id : gear.defaultShoe === sh.id ? undefined : gear.defaultShoe });
            setEdit(null);
            toast(`${sh.name} saved`);
          }} />
      ) : demo ? (
        <div className="empty"><p>Connect Garmin or import your data to track your shoes.</p></div>
      ) : !gear.shoes.length ? (
        <div className="empty"><p>Add your running shoes and Pulse counts the kilometres on each pair. Runs go to your default pair automatically; you can switch any run to another pair in its details.</p><button className="btn primary" onClick={() => setEdit("new")}>Add shoes</button></div>
      ) : (
        <>
          <div className="shoes">{active.map(row)}</div>
          {!active.length && <div className="note">All your shoes are retired. Add a new pair to keep counting.</div>}
          {retired.length > 0 && <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setShowRetired(!showRetired)}>{showRetired ? "Hide" : "Show"} retired ({retired.length})</button>}
          {showRetired && <div className="shoes" style={{ marginTop: 8 }}>{retired.map(row)}</div>}
          {!gear.defaultShoe && active.length > 0 && <div className="note" style={{ marginTop: 8 }}>No default pair, so new runs aren&apos;t counted for any shoe. Make one pair the default, or pick a shoe in each run&apos;s details.</div>}
        </>
      )}
    </>
  );
}

function ShoeForm({ shoe, u, isDefault, first, onSave, onCancel, onDelete }: {
  shoe?: Shoe; u: Settings["units"]; isDefault: boolean; first: boolean;
  onSave: (s: Shoe, makeDefault: boolean) => void; onCancel: () => void; onDelete?: () => void;
}) {
  const k = u === "mi" ? 1.609344 : 1;
  const [name, setName] = useState(shoe?.name ?? "");
  const [startKm, setStartKm] = useState(shoe ? String(Math.round(shoe.startKm / k)) : "0");
  const [limit, setLimit] = useState(String(Math.round((shoe?.limitKm ?? DEFAULT_LIMIT_KM) / k)));
  const [since, setSince] = useState(shoe?.since ?? ymd(new Date()));
  const [def, setDef] = useState(shoe ? isDefault : true);
  const [color, setColor] = useState(shoe?.color ?? SHOE_COLORS[0]);
  const [sure, setSure] = useState(false);
  const ok = name.trim().length > 0 && +limit > 0 && +startKm >= 0;
  return (
    <form className="shoe-form" onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ id: shoe?.id ?? newShoeId(), name: name.trim(), startKm: (+startKm || 0) * k, limitKm: +limit * k, since, retired: shoe?.retired, color }, def); }}>
      <div className="fields">
        <label className="field">Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pegasus 41" autoFocus /></label>
        <label className="field">Already run ({u})<input type="number" min={0} inputMode="numeric" value={startKm} onChange={(e) => setStartKm(e.target.value)} /></label>
        <label className="field">Retire around ({u})<input type="number" min={1} inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value)} /></label>
        <label className="field">Count runs from<input type="date" value={since} onChange={(e) => setSince(e.target.value)} /></label>
      </div>
      <div className="field" style={{ marginTop: 12 }}>Colour
        <div className="swatches" role="radiogroup" aria-label="Shoe colour">{SHOE_COLORS.map((c) => <button type="button" key={c} role="radio" aria-checked={color === c} aria-label={c} className="swatch" style={{ background: c }} onClick={() => setColor(c)} />)}</div>
      </div>
      <label className="check"><input type="checkbox" checked={def} onChange={(e) => setDef(e.target.checked)} /> Default pair: new runs count for these shoes automatically</label>
      <div className="note">{first ? "Tip: set “Count runs from” to the day you started wearing them, and Pulse counts your synced runs since then." : "Runs from the “Count runs from” day onward go to the default pair."}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <button className="btn primary" type="submit" disabled={!ok}>Save</button>
        <button className="btn" type="button" onClick={onCancel}>Cancel</button>
        {onDelete && (sure
          ? <button className="btn danger" type="button" onClick={onDelete}>Yes, delete these shoes</button>
          : <button className="btn danger ghost" type="button" onClick={() => setSure(true)}>Delete</button>)}
      </div>
    </form>
  );
}

function ActivityModal({ a, settings, hr, onClose, onEdit, onDelete, data, setData }: {
  a: Activity; settings: Settings; hr: ReturnType<typeof hrProfile>; onClose: () => void; onEdit: () => void; onDelete: () => void;
  data: DataSet; setData: React.Dispatch<React.SetStateAction<DataSet | null>>;
}) {
  const u = settings.units;
  const prs = useMemo(() => prLabels(prHistory(data.activities)), [data.activities]);
  const myPrs = prs.get(a.id);
  const gear = data.gear ?? EMPTY_GEAR;
  const shoe = shoeFor(a, gear);
  const pick = gear.assign[a.id];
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
      {myPrs && <div className="pr-banner" role="status"><span className="pr-badge">PR</span><span>Personal record when you did it: <b>{myPrs.join(", ")}</b></span></div>}
      <div className="stat-grid">{stats.map(([k, v]) => <div className="kpi" key={k}><div className="label">{k}</div><div className="value">{v}</div></div>)}</div>
      {SHOE_SPORTS.has(a.sport) && data.source !== "demo" && gear.shoes.length > 0 && (
        <div className="section">
          <h4>Shoes</h4>
          <label className="field" style={{ maxWidth: 340 }}>
            <span className="sr-only">Shoes for this activity</span>
            <select value={pick ?? ""} onChange={(e) => {
              const v = e.target.value;
              setData((d) => {
                if (!d) return d;
                const g = d.gear ?? EMPTY_GEAR;
                const assign = { ...g.assign };
                if (v) assign[a.id] = v; else delete assign[a.id];
                return { ...d, gear: { ...g, assign } };
              });
            }}>
              <option value="">Automatic{a.sport === "run" ? ` (${shoe && !pick ? shoe.name : "default pair"})` : " (none)"}</option>
              {gear.shoes.filter((x) => !x.retired || x.id === pick).map((x) => <option key={x.id} value={x.id}>{x.name}{x.retired ? " (retired)" : ""}</option>)}
              <option value={NO_SHOE}>No shoes / don&apos;t count</option>
            </select>
          </label>
          <div className="note" style={{ marginTop: 6 }}>{shoe ? `Counts toward ${shoe.name}.` : "Not counted for any shoes."}</div>
        </div>
      )}
      {a.avgHr ? (
        <div className="section">
          <h4>Intensity</h4>
          <div style={{ display: "flex", gap: 4 }} aria-hidden="true">
            {ZONES.map((z, i) => <div key={z.name} style={{ flex: 1, height: 8, borderRadius: 4, background: i === zi ? ZONE_COLORS[i] : "var(--surface-3)" }} title={z.name} />)}
          </div>
          <div className="note" style={{ marginTop: 6 }}>Average HR at {Math.round(hrPct * 100)}% of max → <b>{ZONES[zi]?.name}</b></div>
        </div>
      ) : null}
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
