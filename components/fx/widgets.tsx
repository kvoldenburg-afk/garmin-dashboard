"use client";
/* The interactive layer: GSAP for timelines, drawing, counting and Flip;
   Motion (motion/react) for springs, presses and things entering and leaving. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import { Flip } from "gsap/Flip";
import { motion, AnimatePresence } from "motion/react";

if (typeof window !== "undefined") gsap.registerPlugin(Flip);
const useIso = typeof window !== "undefined" ? useLayoutEffect : useEffect;
export const reduced = () => typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** True only the first time a key is seen in this browser session: entrances play once, not on every visit back. */
export const firstTime = (key: string) => { try { if (sessionStorage.getItem(key)) return false; sessionStorage.setItem(key, "1"); } catch { /* private mode */ } return true; };
/** Numbers count up only while the app first loads; after that they just pop when they change. */
let countsSettled = false;
if (typeof window !== "undefined") setTimeout(() => { countsSettled = true; }, 2500);
const pop = (el: HTMLElement) => { el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); };

/** The view behind a page. A new one fades in over the last, drifts a little with the pointer and dims as you scroll. */
export function Backdrop({ view }: { view: string }) {
  const [shown, setShown] = useState([view]);
  const layer = useRef<HTMLDivElement>(null), dim = useRef<HTMLDivElement>(null);
  useEffect(() => { setShown((s) => (s[s.length - 1] === view ? s : [...s.slice(-1), view])); }, [view]);
  useEffect(() => {
    const scroll = () => { document.documentElement.classList.toggle("scrolled", scrollY > 30); if (dim.current) dim.current.style.opacity = String(Math.min(1, scrollY / 420)); };
    scroll();
    addEventListener("scroll", scroll, { passive: true });
    // the light inside a card follows the pointer
    const card = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest?.(".card") as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    const still = reduced() || !matchMedia("(hover: hover)").matches;
    const x = still ? null : gsap.quickTo(layer.current, "x", { duration: 1.6, ease: "power3" }), y = still ? null : gsap.quickTo(layer.current, "y", { duration: 1.6, ease: "power3" });
    const move = (e: PointerEvent) => { x?.((0.5 - e.clientX / innerWidth) * 26); y?.((0.5 - e.clientY / innerHeight) * 16); card(e); };
    if (!still) addEventListener("pointermove", move);
    return () => { removeEventListener("scroll", scroll); removeEventListener("pointermove", move); };
  }, []);
  const ready = (name: string, img: HTMLImageElement | null) => {
    if (!img || img.classList.contains("in")) return;
    img.classList.add("in");
    setTimeout(() => setShown((s) => (s.includes(name) ? s.slice(s.indexOf(name)) : s)), 1000);
  };
  return (
    <div className="view" aria-hidden="true">
      <div className="view-layer" ref={layer}>
        {shown.map((n) => (
          <picture key={n}>
            <source media="(max-aspect-ratio: 4/5)" srcSet={`/views/${n}-tall.webp`} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/views/${n}-wide.webp`} alt="" ref={(el) => { if (el?.complete && el.naturalWidth) ready(n, el); }} onLoad={(e) => ready(n, e.currentTarget)} />
          </picture>
        ))}
      </div>
      <div className="view-shade" />
      <div className="view-dim" ref={dim} />
    </div>
  );
}

/** Cards in a screen sweep in, one after another, when the screen opens. */
export function useEntrance(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  useIso(() => {
    const el = ref.current;
    if (!el || reduced() || !firstTime(`pulse.enter.${String(dep)}`)) return;
    const ctx = gsap.context(() => {
      gsap.from(":scope .card, :scope .fx-in, :scope .vitals .kpi, :scope .pr-hero", { y: 14, opacity: 0, duration: 0.38, stagger: { each: 0.06, amount: Math.min(0.48, 0.06 * 8) }, ease: "power3.out", clearProps: "transform,opacity" });
      gsap.from(":scope .greet h1, :scope .subhead h1", { y: 14, opacity: 0, duration: 0.38, ease: "power3.out", clearProps: "transform,opacity" });
    }, el);
    return () => ctx.revert();
  }, [dep]);
  return ref;
}

/** Hover tilt for cards, on devices with a real pointer. */
export function useTilt<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || !matchMedia("(hover: hover)").matches) return;
    gsap.set(el, { transformPerspective: 900 });
    const rx = gsap.quickTo(el, "rotationX", { duration: 0.6, ease: "power3" }), ry = gsap.quickTo(el, "rotationY", { duration: 0.6, ease: "power3" });
    const move = (e: PointerEvent) => { const r = el.getBoundingClientRect(); ry(((e.clientX - r.left) / r.width - 0.5) * 5); rx(-((e.clientY - r.top) / r.height - 0.5) * 5); };
    const leave = () => { rx(0); ry(0); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  }, []);
  return ref;
}

/* ---------------- numbers that count up ---------------- */
export function CountUp({ value, format = (v) => String(Math.round(v)), duration = 1.4 }: { value: number; format?: (v: number) => string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const first = last.current === null;
    const prev = last.current;
    last.current = value;
    if (reduced() || !Number.isFinite(value)) { el.textContent = format(value); return; }
    if (!first || countsSettled) { el.textContent = format(value); if (!first && prev !== value) pop(el); return; }
    const o = { v: 0 };
    const t = gsap.to(o, { v: value, duration: Math.min(duration, 0.9), ease: "power3.out", onUpdate: () => { el.textContent = format(o.v); }, onComplete: () => pop(el) });
    return () => { t.kill(); el.textContent = format(value); };
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref} className="num">{format(0)}</span>;
}

/* ---------------- readiness reactor ---------------- */
export function Reactor({ score, level, color, parts, size = 240, children }: { score?: number; level: string; color: string; parts: { label: string; value: string; effect: number; color: string }[]; size?: number; children?: React.ReactNode }) {
  const ref = useRef<SVGSVGElement>(null);
  const [on, setOn] = useState<number | null>(null);
  const R = 112, C = 2 * Math.PI * R;
  const total = parts.reduce((s, p) => s + Math.abs(p.effect), 0) || 1;
  const rings = parts.map((p, i) => { const r = 92 - i * 12, c = 2 * Math.PI * r; return { r, c, len: Math.max(0.04, Math.abs(p.effect) / total) * c * 0.92, rot: -90 + i * 24 }; });
  const v = Math.max(0, Math.min(100, score ?? 0));
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const g = el.querySelector(".rx-gauge"), arcs = el.querySelectorAll(".rx-arc");
    if (reduced()) { gsap.set(g, { attr: { "stroke-dashoffset": C * (1 - v / 100) } }); arcs.forEach((a, i) => gsap.set(a, { attr: { "stroke-dasharray": `${rings[i].len} ${rings[i].c}` } })); return; }
    const tl = gsap.timeline();
    tl.fromTo(g, { attr: { "stroke-dashoffset": C } }, { attr: { "stroke-dashoffset": C * (1 - v / 100) }, duration: 1.8, ease: "power4.out" }, 0.2);
    arcs.forEach((a, i) => tl.fromTo(a, { attr: { "stroke-dasharray": `0 ${rings[i].c}` } }, { attr: { "stroke-dasharray": `${rings[i].len} ${rings[i].c}` }, duration: 1.3, ease: "power3.out" }, 0.5 + i * 0.12));
    tl.from(el.querySelector(".rx-ticks"), { rotation: -40, svgOrigin: "140 140", duration: 1.6, ease: "power3.out" }, 0);
    return () => { tl.kill(); };
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  const ticks = useMemo(() => Array.from({ length: 60 }, (_, i) => { const a = (i / 60) * Math.PI * 2, r1 = 132, r2 = i % 5 ? 127 : 121; return { x1: 140 + Math.cos(a) * r1, y1: 140 + Math.sin(a) * r1, x2: 140 + Math.cos(a) * r2, y2: 140 + Math.sin(a) * r2, major: !(i % 5) }; }), []);
  return (
    <div className="rx">
      <div className="rx-g" style={{ width: size, height: size }}>
      <svg ref={ref} viewBox="0 0 280 280" role="img" aria-label={score === undefined ? "Readiness" : `Readiness ${score} of 100, ${level}`}>
        <g className="rx-ticks">{ticks.map((t, i) => <line key={i} {...t} stroke={t.major ? "rgba(255,255,255,.34)" : "rgba(255,255,255,.16)"} strokeWidth="1.5" />)}</g>
        <circle cx="140" cy="140" r={R} fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="14" />
        <circle className="rx-gauge" cx="140" cy="140" r={R} fill="none" stroke={color} strokeWidth="14" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C} transform="rotate(-90 140 140)" style={{ filter: `drop-shadow(0 0 10px ${color})` }} />
        {rings.map((g, i) => (
          <g key={i}>
            <circle cx="140" cy="140" r={g.r} fill="none" stroke="rgba(255,255,255,.10)" strokeWidth="6" />
            <circle className="rx-arc" cx="140" cy="140" r={g.r} fill="none" stroke={parts[i].color} strokeLinecap="round" strokeDasharray={`0 ${g.c}`} transform={`rotate(${g.rot} 140 140)`}
              strokeWidth={on === i ? 9 : 6} opacity={on === null ? 0.85 : on === i ? 1 : 0.15} style={{ transition: "opacity .3s, stroke-width .3s" }} />
          </g>
        ))}
      </svg>
      <div className="rx-center"><div><div className="rx-score"><CountUp value={v} /></div><div className="rx-level" style={{ color }}>{level}</div></div></div>
      </div>
      <div className="rx-side">
      {children}
      {parts.length > 0 && (
        <ul className="rx-legend" aria-label="What moved the score">
          {parts.map((p, i) => (
            <li key={p.label} tabIndex={0} className={on === i ? "on" : ""} onPointerEnter={() => setOn(i)} onPointerLeave={() => setOn(null)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}>
              <i style={{ background: p.color, boxShadow: `0 0 10px ${p.color}` }} /><b>{p.label}</b>
              <span className={p.effect >= 0 ? "up" : "down"}>{p.effect >= 0 ? "Helps" : "Holds back"}, {p.value}</span>
            </li>
          ))}
        </ul>
      )}
      </div>
    </div>
  );
}

/* ---------------- sparkline ---------------- */
export function Spark({ values, color, w = 140, h = 30 }: { values: number[]; color: string; w?: number; h?: number }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values), hi = Math.max(...values);
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * w).toFixed(1)} ${(h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 6)).toFixed(1)}`).join(" ");
  return <svg className="fx-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><path d={d} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" pathLength={1} /></svg>;
}

/* ---------------- form scrubber ---------------- */
export interface FormPoint { date: string; label: string; ctl: number; atl: number; tsb: number }
export function FormScrub({ points, marks }: { points: FormPoint[]; marks: { i: number; label: string }[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [i, setI] = useState(points.length - 1);
  const pos = useRef({ x: 1 });
  const W = 800, H = 220;
  const lo = Math.min(-10, ...points.map((p) => p.tsb)) - 4, hi = Math.max(10, ...points.map((p) => Math.max(p.ctl, p.atl))) + 4;
  const X = (k: number) => (k / Math.max(1, points.length - 1)) * W, Y = (v: number) => H - 8 - ((v - lo) / (hi - lo)) * (H - 16);
  const line = (f: (p: FormPoint) => number) => points.map((p, k) => `${k ? "L" : "M"}${X(k).toFixed(1)} ${Y(f(p)).toFixed(1)}`).join(" ");
  const read = useRef({ ctl: 0, atl: 0, tsb: 0 });
  const nums = useRef<HTMLDivElement>(null);
  const place = () => {
    const el = wrap.current, s = svg.current;
    if (!el || !s) return;
    const f = pos.current.x * (points.length - 1), k0 = Math.floor(f), k1 = Math.min(points.length - 1, k0 + 1), t = f - k0;
    const lerp = (g: (p: FormPoint) => number) => g(points[k0]) + (g(points[k1]) - g(points[k0])) * t;
    const w = s.clientWidth, sy = s.clientHeight / H, px = pos.current.x * w;
    el.style.setProperty("--hx", `${px}px`);
    el.style.setProperty("--cy", `${Y(lerp((p) => p.ctl)) * sy}px`);
    el.style.setProperty("--ay", `${Y(lerp((p) => p.atl)) * sy}px`);
    const k = Math.round(f);
    setI((old) => (old === k ? old : k));
  };
  useEffect(() => {
    const p = points[i];
    if (!p || !nums.current) return;
    const [a, b, c] = nums.current.querySelectorAll("b");
    const o = read.current;
    const t = gsap.to(o, { ctl: p.ctl, atl: p.atl, tsb: p.tsb, duration: reduced() ? 0 : 0.35, ease: "power2.out", onUpdate: () => { a.textContent = (o.tsb > 0.5 ? "+" : "") + Math.round(o.tsb); b.textContent = String(Math.round(o.ctl)); c.textContent = String(Math.round(o.atl)); } });
    return () => { t.kill(); };
  }, [i, points]);
  const toX = useRef<(v: number) => void>(() => {});
  useEffect(() => {
    toX.current = reduced() ? (v) => { pos.current.x = v; place(); } : gsap.quickTo(pos.current, "x", { duration: 0.45, ease: "power3", onUpdate: place }) as unknown as (v: number) => void;
    pos.current.x = 1; place();
    const s = svg.current;
    if (s && !reduced()) { const ps = s.querySelectorAll<SVGPathElement>(".fs-draw"); ps.forEach((p) => gsap.fromTo(p, { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.6, ease: "power2.inOut", delay: 0.3, clearProps: "strokeDasharray,strokeDashoffset" })); }
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [points]); // eslint-disable-line react-hooks/exhaustive-deps
  const drag = useRef(false);
  const at = (e: React.PointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  const p = points[i];
  if (!points.length) return <div className="empty"><p>No training yet.</p></div>;
  return (
    <div>
      <div className="fs-read" ref={nums}>
        <div><span>Form</span><b className="num" style={{ color: "var(--accent)" }}>0</b></div>
        <div><span>Fitness</span><b className="num" style={{ color: "#79c4e8" }}>0</b></div>
        <div><span>Fatigue</span><b className="num" style={{ color: "#d98983" }}>0</b></div>
        <div className="fs-date mono">{p?.label}</div>
      </div>
      <div className="fs" ref={wrap} tabIndex={0} role="slider" aria-label="Day on the fitness curve" aria-valuemin={0} aria-valuemax={points.length - 1} aria-valuenow={i} aria-valuetext={p?.label}
        onPointerDown={(e) => { drag.current = true; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic */ } toX.current(at(e)); }}
        onPointerMove={(e) => { if (drag.current || e.pointerType === "mouse") toX.current(at(e)); }}
        onPointerUp={() => (drag.current = false)}
        onKeyDown={(e) => { const st = 1 / (points.length - 1); if (e.key === "ArrowLeft") toX.current(Math.max(0, pos.current.x - st)); if (e.key === "ArrowRight") toX.current(Math.min(1, pos.current.x + st)); }}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="fs-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#79c4e8" stopOpacity=".28" /><stop offset="1" stopColor="#79c4e8" stopOpacity="0" /></linearGradient></defs>
          <line x1="0" x2={W} y1={Y(0)} y2={Y(0)} stroke="rgba(255,255,255,.28)" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
          {points.map((q, k) => q.tsb ? <rect key={k} x={X(k) - 3} width="6" y={q.tsb > 0 ? Y(q.tsb) : Y(0)} height={Math.abs(Y(q.tsb) - Y(0))} rx="2" fill={q.tsb > 0 ? "#f1b95f" : "#d98983"} opacity=".22" /> : null)}
          {marks.map((m) => <line key={m.i} x1={X(m.i)} x2={X(m.i)} y1="0" y2={H} stroke="#f1b95f" strokeOpacity=".45" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />)}
          <path d={line((q) => q.ctl) + ` L${W} ${H} L0 ${H} Z`} fill="url(#fs-fill)" />
          <path className="fs-draw" pathLength={1} d={line((q) => q.atl)} fill="none" stroke="#d98983" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          <path className="fs-draw" pathLength={1} d={line((q) => q.ctl)} fill="none" stroke="#79c4e8" strokeWidth="3" vectorEffect="non-scaling-stroke" style={{ filter: "drop-shadow(0 0 6px rgba(121,196,232,.6))" }} />
        </svg>
        <div className="fs-handle"><span className="fs-tag mono">{p?.label}{marks.some((m) => m.i === i) ? `, ${marks.find((m) => m.i === i)!.label}` : ""}</span></div>
        <i className="fs-knob" style={{ top: "var(--cy)", background: "#79c4e8", boxShadow: "0 0 12px #79c4e8" }} />
        <i className="fs-knob" style={{ top: "var(--ay)", background: "#d98983", boxShadow: "0 0 12px #d98983" }} />
      </div>
      <div className="fs-axis"><span>{points[0]?.label}</span>{marks[0] && <span style={{ color: "var(--accent)" }}>{marks[marks.length - 1].label}</span>}<span>{points[points.length - 1]?.label}</span></div>
    </div>
  );
}

/* ---------------- week bars with a card that grows out of the bar (GSAP Flip) ---------------- */
export interface WeekDay { key: string; dow: string; date: string; title: string; load: number; color: string | null; stats: [string, string][]; open?: () => void; today?: boolean }
export function WeekBars({ days }: { days: WeekDay[] }) {
  const box = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const from = useRef<HTMLElement | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(60, ...days.map((d) => d.load));
  useEffect(() => {
    if (reduced() || !box.current) return;
    const t = gsap.from(box.current.querySelectorAll(".wb-bar"), { scaleY: 0, duration: 1, stagger: 0.07, ease: "elastic.out(1, 0.55)", delay: 0.3 });
    return () => { t.kill(); };
  }, []);
  useIso(() => {
    const c = card.current;
    if (sel === null || !c || !from.current || reduced()) return;
    Flip.fit(c, from.current, { scale: true });
    gsap.to(c, { x: 0, y: 0, scaleX: 1, scaleY: 1, duration: 0.6, ease: "expo.out" });
    gsap.from(c.querySelectorAll(".wb-anim"), { y: 14, opacity: 0, stagger: 0.05, delay: 0.22, duration: 0.4, ease: "power3.out" });
  }, [sel]);
  const close = () => {
    const c = card.current;
    if (!c || !from.current || reduced()) { setSel(null); return; }
    gsap.to(c, { ...Flip.fit(c, from.current, { scale: true, getVars: true }), opacity: 0.3, duration: 0.4, ease: "expo.inOut", onComplete: () => setSel(null) });
  };
  const d = sel === null ? null : days[sel];
  return (
    <div className="wb" ref={box}>
      <div className="wb-row">
        {days.map((x, k) => (
          <button key={x.key} className={`wb-day ${x.today ? "now" : ""}`} aria-label={`${x.date}, ${x.title}${x.load ? `, load ${Math.round(x.load)}` : ""}`}
            onClick={(e) => { from.current = (e.currentTarget as HTMLElement).querySelector(".wb-bar"); setSel(k); }}>
            <span className={`wb-bar ${x.color ? "" : "rest"}`} style={{ height: `${x.load ? Math.max(10, (x.load / max) * 100) : 12}%`, ...(x.color ? { background: `linear-gradient(${x.color}, color-mix(in oklab, ${x.color} 70%, transparent))`, boxShadow: `0 0 18px color-mix(in oklab, ${x.color} 40%, transparent)` } : {}) }} />
            <span className="wb-dow">{x.dow}</span>
          </button>
        ))}
      </div>
      {d && (
        <div className="wb-card" ref={card} role="dialog" aria-label={d.title}>
          <i className="wb-sw" style={{ background: d.color ?? "rgba(255,255,255,.28)" }} />
          <button className="wb-close" onClick={close} aria-label="Close" autoFocus>✕</button>
          <div className="mono wb-anim wb-date">{d.date}</div>
          <div className="wb-title wb-anim">{d.title}</div>
          <div className="wb-stats">{d.stats.length ? d.stats.map(([v, k]) => <div key={k} className="wb-anim"><b>{v}</b><span>{k}</span></div>) : <div className="wb-anim"><span>No session. Recovery is part of the plan.</span></div>}</div>
          {d.open && <button className="btn sm wb-anim" onClick={d.open} style={{ alignSelf: "flex-start" }}>Open the activity</button>}
        </div>
      )}
    </div>
  );
}

/* ---------------- year ring ---------------- */
export function YearRing({ done, goal, label }: { done: number; goal: number; label: string }) {
  const ref = useRef<SVGCircleElement>(null);
  const C = 2 * Math.PI * 80, pct = Math.min(1, goal ? done / goal : 0);
  useEffect(() => {
    if (!ref.current) return;
    if (reduced()) { gsap.set(ref.current, { attr: { "stroke-dashoffset": C * (1 - pct) } }); return; }
    const t = gsap.fromTo(ref.current, { attr: { "stroke-dashoffset": C } }, { attr: { "stroke-dashoffset": C * (1 - pct) }, duration: 1.6, ease: "power3.out", delay: 0.4 });
    return () => { t.kill(); };
  }, [pct]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="yr">
      <svg viewBox="0 0 190 190" aria-hidden="true"><circle cx="95" cy="95" r="80" fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="10" /><circle ref={ref} cx="95" cy="95" r="80" fill="none" stroke="var(--accent)" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C} transform="rotate(-90 95 95)" style={{ filter: "drop-shadow(0 0 8px rgba(241,185,95,.45))" }} /></svg>
      <div className="yr-c"><div><div className="yr-km"><CountUp value={done} format={(v) => Math.round(v).toLocaleString("en-GB")} /></div><div className="muted small">{label}</div></div></div>
    </div>
  );
}

/* ---------------- zones in today's call ---------------- */
export function Zones({ hot }: { hot: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!ref.current || reduced()) return; const t = gsap.from(ref.current.children, { scaleY: 0, transformOrigin: "bottom", stagger: 0.06, duration: 0.8, ease: "back.out(2)", delay: 0.5 }); return () => { t.kill(); }; }, []);
  return <div><div className="zones" ref={ref} aria-hidden="true">{[30, 46, 70, 100, 38].map((h, k) => <span key={k} className={k === hot ? "hot" : ""} style={{ height: `${h}%` }} />)}</div><div className="zl" aria-hidden="true"><span>Z1</span><span>Z2</span><span>Z3</span><span>Z4</span><span>Z5</span></div></div>;
}

/* ---------------- rolling digits ---------------- */
export function Roll({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>(".rl-col").forEach((c, k) => {
      const n = Number(c.dataset.d);
      if (reduced()) gsap.set(c, { yPercent: -n * 10 });
      else gsap.fromTo(c, { yPercent: -Math.random() * 90 }, { yPercent: -n * 10, duration: 0.9 + k * 0.08, ease: "expo.out" });
    });
  }, [text]);
  return (
    <div className="rl num" ref={ref}>
      <span className="sr-only">{text}</span>
      {[...text].map((ch, k) => /\d/.test(ch)
        ? <span key={k} className="rl-col" data-d={ch} aria-hidden="true">{Array.from({ length: 10 }, (_, n) => <span key={n}>{n}</span>)}</span>
        : <span key={k} className="rl-sep" aria-hidden="true">{ch}</span>)}
    </div>
  );
}

/* ---------------- one lap at a pace ---------------- */
export function LapRunner({ lapS }: { lapS: number }) {
  const [run, setRun] = useState(0);
  const dot = useRef<SVGCircleElement>(null), trail = useRef<SVGRectElement>(null), clock = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const st = { t: 0 };
    const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
    const pt = (t: number) => { const a = t * Math.PI * 2 - Math.PI / 2, sx = Math.cos(a); return [200 + Math.sign(sx) * 180 * Math.pow(Math.abs(sx), 0.35), 115 + 95 * Math.sin(a)]; };
    const draw = () => { const [x, y] = pt(st.t); dot.current?.setAttribute("cx", String(x)); dot.current?.setAttribute("cy", String(y)); trail.current?.setAttribute("stroke-dasharray", `${st.t * 1000} 1000`); if (clock.current) clock.current.textContent = `${fmt(st.t * lapS)} of ${fmt(lapS)}`; };
    if (reduced()) { st.t = 1; draw(); return; }
    const tw = gsap.to(st, { t: 1, duration: Math.max(3, lapS / 20), ease: "none", onUpdate: draw });
    return () => { tw.kill(); };
  }, [lapS, run]);
  return (
    <div className="lap">
      <div className="lap-clock mono"><span ref={clock} /> <span className="muted">(shown 20× faster)</span> <button type="button" className="link-btn" onClick={() => setRun((r) => r + 1)}>Replay</button></div>
      <svg viewBox="0 0 400 230" aria-hidden="true">
        <rect x="20" y="20" width="360" height="190" rx="95" fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="26" />
        <rect x="20" y="20" width="360" height="190" rx="95" fill="none" stroke="rgba(255,255,255,.28)" strokeWidth="1" strokeDasharray="4 6" />
        <rect ref={trail} x="20" y="20" width="360" height="190" rx="95" fill="none" stroke="#f1b95f" strokeWidth="4" strokeLinecap="round" pathLength={1000} strokeDasharray="0 1000" />
        <circle ref={dot} r="9" fill="#f1b95f" style={{ filter: "drop-shadow(0 0 8px #f1b95f)" }} />
      </svg>
    </div>
  );
}

/* ---------------- a segmented picker with a spring indicator (Motion) ---------------- */
export function SpringPicker<T extends string>({ id, options, value, onChange, label }: { id: string; options: { id: T; name: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="sp" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.id === value && <motion.span layoutId={`sp-${id}`} className="sp-ind" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
          <span className="sp-t">{o.name}</span>
        </button>
      ))}
    </div>
  );
}

export { motion, AnimatePresence };
