/* The valley: PULSE's home page. Plain DOM code on top of the markup in markup.ts.
   Numbers come from lib/, so this page and /details always agree. */
import { gsap } from "gsap";
import * as L from "./lib";
import { SkyClock } from "./sky";
import { isPhone, showStill } from "./still";

/* Dish drawings are rendered by Alps.tsx from the same component the Fuel screen uses. */
const FOOD_ART = Object.fromEntries(
  [...document.querySelectorAll("[data-dish]")].map((e) => [
    e.dataset.dish,
    e.innerHTML.replace(/ (width|height)="[\d.]+"/, "").replace(/ (width|height)="[\d.]+"/, ""),
  ]),
);

const D = document;
/* Links to the older one-page dashboard keep working: its screens now live under /details. */
const OLD = ["overview", "training", "activities", "health", "body", "records", "readiness", "load", "recovery", "allrecords", "gear", "settings"];
{
  const [h, q] = location.hash.slice(1).split("?");
  if (OLD.includes(h) || q) location.replace("/details" + location.hash);
}
const $ = (s, r = D) => r.querySelector(s),
  $$ = (s, r = D) => [...r.querySelectorAll(s)];
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  mix = (a, b, t) => a + (b - a) * t;
const make = (tag, cls, text) => {
  const e = D.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const store = {
  get(k) {
    try {
      return JSON.parse(localStorage.getItem("pulse.alps." + k));
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      v === null ? localStorage.removeItem("pulse.alps." + k) : localStorage.setItem("pulse.alps." + k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
};
const signed = (v, d = 0) => {
  const n = Math.abs(v).toFixed(d);
  return (+n === 0 ? "" : v > 0 ? "+" : "−") + n;
};
const small = () => innerWidth <= 680;
/* Phones skip the 3D scene and the frame loop: still pictures, CSS glass, native scrolling. */
const PHONE = isPhone();
if (PHONE) D.body.classList.add("phone");

/* ---------------- colour ---------------- */
const TONE = { push: "#70D4B5", steady: "#79C4E8", easy: "#F1B95F", rest: "#D98983" };
/* Hike and strength share one coral in the app; on a colour-coded calendar they need to differ. */
const SPORT = { run: "#F1B95F", ride: "#70D4B5", swim: "#79C4E8", walk: "#D9C9A3", hike: "#D98983", strength: "#F0EEE9", other: "#8F9BB3" };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(" ")})`;
/* ---------------- data ---------------- */
const AHEAD = 28,
  PLAN = 7;
const settings = L.loadSettings();
let ds,
  M,
  plan = [];
const lensDef = {
  load: { label: "Form", ch: "load", step: 10, unit: "", fmt: (v) => String(Math.round(v)), sky: null },
  hrv: { label: "HRV", part: "HRV", step: 5, unit: "ms", fmt: (v) => String(Math.round(v)), sky: "#79C4E8", up: true },
  rhr: { label: "Resting HR", part: "Resting", step: 2, unit: "bpm", fmt: (v) => String(Math.round(v)), sky: "#D98983", up: false },
  sleep: { label: "Sleep", part: "Last sleep", step: 0.5, unit: "", fmt: (v) => L.fmtDur(v * 3600, true), sky: "night", up: true },
};
const LENSES = ["load", "hrv", "rhr", "sleep"];
const pct = (xs, q) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? s[clamp(Math.floor(s.length * q), 0, s.length - 1)] : 0;
};

function rollAvg(xs, n, end) {
  // average of the last n known values, held flat over gaps
  const out = new Array(xs.length).fill(NaN);
  let last = NaN;
  for (let i = 0; i < xs.length; i++) {
    let s = 0,
      c = 0;
    if (i <= end)
      for (let k = Math.max(0, i - n + 1); k <= i; k++)
        if (Number.isFinite(xs[k])) {
          s += xs[k];
          c++;
        }
    last = c ? s / c : last;
    out[i] = last;
  }
  let first = out.find(Number.isFinite) ?? 0;
  return out.map((v) => (Number.isFinite(v) ? v : first));
}

function build() {
  const acts = [...ds.activities].sort((a, b) => a.start.localeCompare(b.start));
  const hr = L.hrProfile(acts, ds.daily, settings);
  let p = L.pmc(acts, hr);
  if (p.length > 3900) p = p.slice(-3900);
  const today = p.length - 1,
    n = p.length + AHEAD,
    dates = p.map((d) => d.date);
  for (let i = 1; i <= AHEAD; i++) dates.push(L.ymd(L.addDays(L.today(), i)));
  const at = new Map(dates.map((d, i) => [d, i])),
    byDay = Array.from({ length: n }, () => []);
  acts.forEach((a) => {
    const i = at.get(L.dayOf(a));
    if (i !== undefined) byDay[i].push(a);
  });
  byDay.forEach((d) => d.sort((a, b) => L.activityLoad(b, hr) - L.activityLoad(a, hr)));
  const daily = [...ds.daily].sort((a, b) => a.date.localeCompare(b.date)),
    dayAt = new Array(n).fill(-1);
  {
    let k = -1;
    for (let i = 0; i <= today; i++) {
      while (k + 1 < daily.length && daily[k + 1].date <= dates[i]) k++;
      dayAt[i] = k;
    }
  }
  const raw = (f) =>
    dates.map((d, i) => {
      const k = dayAt[i];
      if (k < 0 || daily[k].date !== d) return NaN;
      const v = f(daily[k]);
      return v > 0 ? v : NaN;
    });
  M = {
    acts,
    hr,
    today,
    n,
    dates,
    at,
    byDay,
    daily,
    dayAt,
    load: p.map((d) => d.load),
    ctl: p.map((d) => d.ctl),
    atl: p.map((d) => d.atl),
    tsb: p.map((d) => d.tsb),
    ready: new Map(),
    prs: L.prHistory(acts),
  };
  M.prLabels = L.prLabels(M.prs);
  M.raw = { hrv: raw((d) => d.hrv), rhr: raw((d) => d.restingHr), sleep: raw((d) => d.sleepS / 3600) };
  M.lens = { load: { short: M.atl, long: M.ctl, raw: M.load } };
  for (const k of ["hrv", "rhr", "sleep"]) M.lens[k] = { short: rollAvg(M.raw[k], 7, today), long: rollAvg(M.raw[k], 28, today), raw: M.raw[k] };
  if (!plan.length) plan = Array.from({ length: PLAN }, (_, i) => M.load[today - PLAN + 1 + i] || 0);
  project();
  for (const k of LENSES) {
    const l = M.lens[k],
      s = lensDef[k].step,
      vis = l.short.slice(-560);
    l.lo = Math.floor(pct(vis, 0.02) / s) * s;
    l.hi = Math.max(l.lo + s * 2, pct(vis, 0.985));
    const r = l.raw.slice(-560);
    l.rlo = k === "load" ? 0 : pct(r, 0.01) - s * 1.2;
    l.rhi = Math.max(l.rlo + 1e-3, pct(r, 0.99));
  }
  M.dow = (L.parseDay(dates[0]).getDay() + 6) % 7;
}
/** Fitness, fatigue and form for the days ahead, from the plan: the app's own 42-day and 7-day averages. */
function project() {
  let c = M.ctl[M.today],
    a = M.atl[M.today];
  const kc = 1 - Math.exp(-1 / 42),
    ka = 1 - Math.exp(-1 / 7);
  for (let k = 1; k <= AHEAD; k++) {
    const i = M.today + k,
      l = plan[k - 1] || 0;
    M.load[i] = l;
    M.tsb[i] = c - a;
    c += (l - c) * kc;
    a += (l - a) * ka;
    M.ctl[i] = c;
    M.atl[i] = a;
    M.ready.delete(i);
  }
}
/** Readiness and the suggested session on any day, past or planned. */
function dayInfo(i) {
  if (M.ready.has(i)) return M.ready.get(i);
  const fut = i > M.today,
    k = M.dayAt[i],
    p = { tsb: M.tsb[i], ctl: M.ctl[i], atl: M.atl[i] };
  const r = L.readiness(p, fut || k < 0 ? [] : M.daily.slice(Math.max(0, k - 34), k + 1)),
    call = L.suggestSession(r.score, p.tsb);
  const v = L.verdictText(r.level, r.parts)
    .replace(/^[A-Za-z]+: /, "")
    .replace(/^./, (c) => c.toUpperCase());
  const o = { ...r, call, verdict: v, fut, wellness: !fut && k >= 0 };
  M.ready.set(i, o);
  return o;
}
const dLong = (i, y) => L.fmtDate(M.dates[i], { weekday: "long", day: "numeric", month: "long", ...(y ? { year: "numeric" } : {}) });
const dShort = (i) => L.fmtDate(M.dates[i], { weekday: "short", day: "numeric", month: "short" });
const actLine = (a) => [a.distanceKm ? L.fmtDist(a.distanceKm, settings.units) : null, L.fmtDur(a.durationS, true)].filter(Boolean).join(", ");

/* Slow machines still get the right end state on time. */
gsap.ticker.lagSmoothing(0);
/* ---------------- state ---------------- */
const st = { idx: -1, view: "home", range: small() ? 30 : 90, sport: "all", dish: 0, trend: "hrv" };
const at0 = () => clamp(st.idx, 0, M.today);
const tau = (t) => D.documentElement.style.setProperty("--tone", TONE[t]);
const dishStage = $("#plate"),
  sunGeo = () => ({ r: small() ? 116 : 136, x: dishStage.clientWidth / 2, y: small() ? 94 : 110 });

/* ---------------- the day on show ---------------- */
let titleNow = "";
function goTo(i, o = {}) {
  if (o.center) closeSheet(true);
  setDay(clamp(Math.round(i), 0, M.today + PLAN));
}
function setDay(i) {
  if (i === st.idx) return;
  const from = st.idx;
  st.idx = i;
  paintDay(from);
  if (st.view !== "home") renderSheet(st.view);
}
function paintDay(from = -1) {
  const i = st.idx,
    info = dayInfo(i),
    t = info.call.title;
  tau(info.call.tone);
  $("#day").textContent = i === M.today ? "Today" : i === M.today + 1 ? "Tomorrow" : i === M.today - 1 ? "Yesterday" : dShort(i);
  $("#when").textContent = info.fut ? `If you follow the plan, ${dLong(i)}` : dLong(i, M.dates[i].slice(0, 4) !== M.dates[M.today].slice(0, 4));
  $("#prev").disabled = i <= 0;
  $("#next").disabled = i >= M.today + PLAN;
  $("#back").hidden = i === M.today;
  const h = $("#title");
  if (t !== titleNow) {
    titleNow = t;
    h.textContent = t;
    if (!RM && from >= 0)
      gsap.fromTo(h, { x: i > from ? 26 : -26, opacity: 0 }, { x: 0, opacity: 1, duration: 0.55, ease: "power3.out", overwrite: true });
  }
  $("#sub").textContent = `${info.call.detail.replace(" · ", ", ")}. ${info.fut ? "Assumes normal sleep, HRV and heart rate." : info.verdict}`;
  paintBubbles();
}
const rolls = new Map();
/** Count a number to its new value instead of swapping it. */
function roll(el, v, f = (x) => String(Math.round(x))) {
  const o = rolls.get(el) || { v: Number.isFinite(v) ? v * 0.6 : 0 };
  rolls.set(el, o);
  gsap.killTweensOf(o);
  if (!Number.isFinite(v)) {
    el.textContent = "–";
    return;
  }
  if (RM) {
    o.v = v;
    el.textContent = f(v);
    return;
  }
  gsap.to(o, {
    v,
    duration: 0.9,
    ease: "power3.out",
    onUpdate: () => {
      el.textContent = f(o.v);
    },
    onComplete: () => {
      el.textContent = f(v);
    },
  });
}
function spark(el, xs, colour) {
  const ok = xs.filter(Number.isFinite);
  if (ok.length < 2) {
    el.innerHTML = "";
    return;
  }
  const a = Math.min(...ok),
    b = Math.max(...ok),
    w = 64,
    h = 26,
    pts = xs
      .map((v, i) => [2 + (i / (xs.length - 1)) * (w - 7), Number.isFinite(v) ? h - 4 - ((v - a) / (b - a || 1)) * (h - 8) : null])
      .filter((p) => p[1] !== null),
    e = pts[pts.length - 1];
  el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts.map((p) => p.map((v) => v.toFixed(1)).join()).join(" ")}" fill="none" stroke="${colour}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${e[0]}" cy="${e[1]}" r="3.6" fill="#fff"/></svg>`;
}
function against(k, i) {
  const l = M.lens[k],
    d = l.raw[i] - l.long[i];
  if (!Number.isFinite(d)) return "";
  const N = innerWidth < 1200 ? "" : " normal";
  if (k === "hrv") {
    const p = Math.round((d / l.long[i]) * 100);
    return p === 0 ? "normal" : `${Math.abs(p)}% ${p > 0 ? "above" : "below"}${N}`;
  }
  if (k === "rhr") {
    const p = Math.round(d);
    return p === 0 ? "normal" : `${Math.abs(p)} ${p > 0 ? "above" : "below"}${N}`;
  }
  const m = Math.round(d * 60);
  return Math.abs(m) < 5 ? "normal" : `${Math.abs(m)} min ${m > 0 ? "above" : "below"}`;
}
const formWord = (t) => (t > 15 ? "very fresh" : t > 5 ? "race ready" : t > -10 ? "neutral" : t > -30 ? "building" : "overreaching");
function paintBubbles() {
  const i = st.idx,
    info = dayInfo(i),
    u = settings.units,
    fut = i > M.today,
    C = 2 * Math.PI * 46;
  roll($("#b-ready .v"), info.score);
  $("#b-ready .s").textContent = info.level;
  $("#ring").style.strokeDasharray = `${(info.score / 100) * C} ${C}`;
  $("#b-ready").setAttribute("aria-label", `Readiness ${info.score}, ${info.level}. See why.`);
  for (const k of ["hrv", "rhr", "sleep"]) {
    const b = $("#b-" + k),
      raw = M.lens[k].raw,
      v = fut ? NaN : raw[i];
    roll($(".v", b), v, k === "sleep" ? (x) => L.fmtDur(x * 3600, true) : undefined);
    $(".s", b).textContent = fut ? "assumed normal" : Number.isFinite(v) ? against(k, i) : "no data";
    spark(
      $(".m", b),
      raw.slice(Math.max(0, Math.min(i, M.today) - 13), Math.min(i, M.today) + 1),
      { hrv: "#8FD8FF", rhr: "#FFB3AC", sleep: "#C5C8FF" }[k],
    );
  }
  roll($("#b-form .v"), M.tsb[i], (x) => signed(x) || "0");
  $("#b-form .s").textContent = formWord(M.tsb[i]);
  spark($("#b-form .m"), M.tsb.slice(Math.max(0, i - 27), i + 1), "#8FE8C9");
  const mon = i - ((i + M.dow) % 7),
    days = Array.from({ length: 7 }, (_, d) => mon + d),
    km = days.map((d) => (d >= 0 && d <= Math.min(i, M.today) ? M.byDay[d].reduce((s, a) => s + a.distanceKm, 0) : 0)),
    tot = km.reduce((a, b) => a + b, 0),
    ld = days.map((d) => (d >= 0 && d <= i ? M.load[d] || 0 : 0)),
    mx = Math.max(...ld, 1);
  roll($("#b-week .v"), L.dist(tot, u), (x) => x.toFixed(x < 100 ? 1 : 0));
  $("#b-week small").textContent = u;
  $("#b-week .s").textContent = `load ${Math.round(ld.reduce((a, b) => a + b, 0))}`;
  $("#b-week .m").innerHTML =
    `<svg viewBox="0 0 64 26" aria-hidden="true">${ld.map((v, d) => `<rect x="${1 + d * 9}" width="6" rx="3" y="${24 - Math.max(3, (v / mx) * 22)}" height="${Math.max(3, (v / mx) * 22)}" fill="${days[d] === i ? "#fff" : "#FFD08A"}" opacity="${v ? 1 : 0.35}"/>`).join("")}</svg>`;
  $("#b-week .l").textContent = i > M.today - 7 && mon <= M.today && mon + 6 >= M.today ? "This week" : "That week";
  const a = [...(M.byDay[at0()] || [])][0] || M.acts[M.acts.length - 1];
  let last = a;
  if (!M.byDay[at0()]?.length)
    for (let d = at0(); d >= 0; d--)
      if (M.byDay[d].length) {
        last = M.byDay[d][0];
        break;
      }
  if (last) {
    $("#b-last .v").textContent = last.title.trim();
    $("#b-last .s").textContent = `${L.fmtDate(last.start, { weekday: "short", day: "numeric", month: "short" })}, ${actLine(last)}`;
    $("#b-last .m").style.setProperty("--c", SPORT[last.sport]);
  }
}
function paintFixed() {
  const u = settings.units,
    all = L.predictRaces(M.acts),
    r = all.find((x) => x.key === "10k") || all[0];
  $("#b-race .l").textContent = r ? `${r.label} today` : "Race time";
  $("#b-race .v").textContent = r ? L.fmtDur(r.seconds) : "–";
  $("#b-race .s").textContent = r ? L.fmtPace(r.seconds / r.km, u) : "needs a 3 km run";
  const y = String(L.today().getFullYear()),
    km = M.acts.filter((a) => a.start.startsWith(y)).reduce((s, a) => s + a.distanceKm, 0),
    g = settings.yearlyGoalKm;
  roll($("#b-year .v"), L.dist(km, u), (x) => L.fmtInt(x));
  $("#b-year .l").textContent = `${u} in ${y}`;
  $("#b-year .s").textContent = km >= g ? "goal reached" : `${Math.round((km / g) * 100)}% of goal`;
  const c = 2 * Math.PI * 10;
  $("#b-year .m").innerHTML =
    `<svg viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="10" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="4"/><circle cx="13" cy="13" r="10" fill="none" stroke="#8FE8C9" stroke-width="4" stroke-linecap="round" stroke-dasharray="${Math.min(1, km / g) * c} ${c}" transform="rotate(-90 13 13)"/></svg>`;
  orderDishes();
  $("#b-fuel .v").textContent = dishes[0].name;
  $("#b-fuel .m").innerHTML = FOOD_ART[dishes[0].id];
  $("#b-fuel .s").textContent = "";
}
function updateCopy() {
  const r = dishes[st.dish];
  if (!r) return;
  $("#f-when").textContent = st.dishFor;
  $("#fuel-h").textContent = r.name;
  $("#f-sub").textContent = `${r.why} ${r.minutes} minutes, about ${r.kcal} kcal, ${r.carbs} g carbs and ${r.protein} g protein.`;
}

/* ---------------- trend chart ---------------- */
const LINE = { hrv: "#8FD8FF", rhr: "#FFB3AC", sleep: "#C5C8FF", load: "#FFD08A" };
function drawTrend(box, k, range) {
  if (!box || !box.clientWidth) return;
  const l = M.lens[k],
    ahead = k === "load" ? PLAN + 1 : 0,
    b = M.today + ahead,
    a = Math.max(0, M.today - Math.min(range, M.today) + 1),
    n = b - a + 1,
    w = box.clientWidth,
    h = small() ? 210 : 250,
    pr = 40,
    pb = 26,
    raw = l.raw,
    has = k === "load" || raw.some(Number.isFinite);
  if (!has) {
    box.innerHTML = "";
    box.append(make("p", "", "No data yet. Garmin sync adds it; a CSV export holds activities only."));
    return;
  }
  const vis = [...l.short.slice(a, b + 1), ...l.long.slice(a, b + 1), ...(k === "load" ? [] : raw.slice(a, M.today + 1))].filter(Number.isFinite),
    stp = lensDef[k].step,
    lo = k === "load" ? 0 : Math.floor(Math.min(...vis) / stp) * stp,
    hi = Math.max(lo + stp * 2, Math.ceil((Math.max(...vis) + 0.001) / stp) * stp),
    X = (i) => ((i - a + 0.5) / n) * (w - pr),
    Y = (v) => 10 + (1 - (v - lo) / (hi - lo)) * (h - pb - 10),
    top = k === "load" ? Math.max(1, ...raw.slice(a, b + 1).filter(Number.isFinite)) : 0;
  const path = (s, to) => {
      let p = "";
      for (let i = a; i <= to; i++) p += `${i === a ? "M" : "L"}${X(i).toFixed(1)} ${Y(s[i]).toFixed(1)}`;
      return p;
    },
    every = Math.max(1, Math.ceil((hi - lo) / stp / 4)) * stp,
    bw = Math.max(1, ((w - pr) / n) * 0.62);
  let g = "";
  for (let v = lo; v <= hi + 1e-6; v += every)
    g += `<line x1="0" x2="${w - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="#fff" stroke-opacity=".14"/><text x="${w}" y="${Y(v) + 5}" text-anchor="end">${k === "sleep" ? v + " h" : v}</text>`;
  let bars = "";
  for (let i = a; i <= b; i++) {
    const v = raw[i];
    if (!Number.isFinite(v) || !v) continue;
    const y = k === "load" ? h - pb - (v / top) * (h - pb) * 0.5 : Y(v);
    bars +=
      k === "load"
        ? `<rect x="${(X(i) - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${(h - pb - y).toFixed(1)}" rx="${Math.min(3, bw / 2)}" fill="#fff" opacity="${i > M.today ? 0.16 : 0.3}"/>`
        : `<circle cx="${X(i).toFixed(1)}" cy="${y.toFixed(1)}" r="${clamp(bw / 2, 1.2, 3.4)}" fill="#fff" opacity=".42"/>`;
  }
  let ms = "",
    lastX = -99;
  for (let i = a; i <= b; i++) {
    const d = M.dates[i];
    if (d.endsWith("-01") && X(i) - lastX > 46 && X(i) < w - pr - 24) {
      lastX = X(i);
      ms += `<text x="${X(i)}" y="${h - 4}">${L.fmtDate(d, { month: "short" })}</text>`;
    }
  }
  box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" style="height:${h}px" role="img" aria-label="${k === "load" ? "Fitness, fatigue and daily load" : lensDef[k].label + ", each night with 7 and 28 day averages"}">${g}${ms}${bars}${k === "load" ? `<rect x="${X(M.today + 0.5)}" y="0" width="${w - pr - X(M.today + 0.5)}" height="${h - pb}" fill="#fff" opacity=".07"/>` : ""}<path class="tl" pathLength="1" d="${path(l.long, b)}" fill="none" stroke="${k === "load" ? "#8FE8C9" : "#fff"}" stroke-width="2.5" stroke-opacity="${k === "load" ? 1 : 0.75}"/><path class="tl" pathLength="1" d="${path(l.short, b)}" fill="none" stroke="${LINE[k]}" stroke-width="3.5" stroke-linejoin="round"/><line class="cx" y1="0" y2="${h - pb}" stroke="#fff" stroke-width="1.5"/><circle class="cd" r="6" fill="#fff"/></svg><p class="read" aria-live="off"></p>`;
  const rd = $(".read", box),
    show = (i) => {
      i = clamp(i, a, b);
      $(".cx", box).setAttribute("x1", X(i));
      $(".cx", box).setAttribute("x2", X(i));
      $(".cd", box).setAttribute("cx", X(i));
      $(".cd", box).setAttribute("cy", Y(l.short[i]));
      const f = lensDef[k].fmt,
        un = lensDef[k].unit ? " " + lensDef[k].unit : "";
      rd.textContent = "";
      rd.append(make("b", "", dShort(i)));
      if (k === "load")
        rd.append(
          make("span", "f", `Fitness ${Math.round(l.long[i])}`),
          make("span", "t", `Fatigue ${Math.round(l.short[i])}`),
          make("span", "", `Form ${signed(M.tsb[i]) || 0}`),
          make("span", "", `${i > M.today ? "Planned load" : "Load"} ${Math.round(raw[i] || 0)}`),
        );
      else {
        if (Number.isFinite(raw[i])) rd.append(make("span", "", `That night ${f(raw[i])}${un}`));
        rd.append(make("span", "k", `7-day ${f(l.short[i])}${un}`), make("span", "", `28-day ${f(l.long[i])}${un}`));
      }
      rd.style.setProperty("--k", LINE[k]);
    };
  show(st.idx);
  const s = $("svg", box),
    hit = (e) => show(a + Math.floor(((e.clientX - s.getBoundingClientRect().left) / (w - pr)) * n));
  s.addEventListener("pointermove", hit);
  s.addEventListener("pointerdown", hit);
  s.addEventListener("pointerleave", () => show(st.idx));
  if (!RM && box.dataset.k !== k + range) {
    box.dataset.k = k + range;
    gsap.fromTo(
      $$(".tl", box),
      { strokeDasharray: 1, strokeDashoffset: 1 },
      { strokeDashoffset: 0, duration: 1.1, ease: "power2.inOut", clearProps: "strokeDasharray,strokeDashoffset" },
    );
  }
}
function renderTrend() {
  const k = st.trend,
    l = M.lens[k],
    i = at0();
  $$("#trend-pick button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.k === k));
  $$("#ranges button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.r === st.range));
  const d = l.short[i] - l.long[i],
    n = lensDef[k].label,
    flat = Math.abs(d / l.long[i]) < 0.01,
    amt =
      k === "hrv"
        ? `${Math.abs((d / l.long[i]) * 100).toFixed(0)}%`
        : k === "rhr"
          ? `${Math.abs(d).toFixed(1)} bpm`
          : `${Math.round(Math.abs(d) * 60)} min`;
  $("#trend-h").textContent = !M.raw[k].some(Number.isFinite)
    ? `No ${k === "hrv" ? "HRV" : k === "rhr" ? "resting HR" : "sleep"} data yet`
    : flat
      ? `${n} is at your normal`
      : `${n} is ${amt} ${d > 0 ? "above" : "below"} normal`;
  $("#trend-p").textContent = "Your 7-day average against your 28-day average. Each dot is one night.";
  drawTrend($("#trend-chart"), k, st.range === 9999 ? M.today + 1 : st.range);
}
function renderReady() {
  const i = st.idx,
    info = dayInfo(i),
    box = $("#parts");
  let v = 60;
  const rows = [["Every day starts at", 60, 0, 60]];
  info.parts.forEach((p) => {
    const e = Math.round(p.effect),
      n = /^Form/.test(p.label) ? "Form" : /^HRV/.test(p.label) ? "HRV" : /^Resting/.test(p.label) ? "Resting HR" : "Sleep";
    rows.push([n, e, v, v + p.effect]);
    v += p.effect;
  });
  $("#ready-h").textContent = `${info.score}, ${info.level.toLowerCase()}`;
  $("#ready-p").textContent =
    `${info.call.title}: ${info.call.detail.replace(" · ", ", ")}. ${info.fut ? "This assumes normal sleep, HRV and heart rate." : info.verdict}`;
  box.innerHTML =
    rows
      .map(
        ([n, e, a, b], k) =>
          `<li><span>${n}</span><i><u style="left:${Math.min(a, b)}%;width:${Math.max(0.8, Math.abs(b - a))}%;background:${k === 0 ? "#fff" : e < 0 ? "#FFB3AC" : "#8FE8C9"};--d:${k * 0.12}s"></u></i><b>${k ? (e === 0 ? "0" : signed(e)) : 60}</b></li>`,
      )
      .join("") +
    `<li class="sum"><span>Readiness</span><i><u style="left:0;width:${info.score}%;background:var(--tone);--d:${rows.length * 0.12}s"></u></i><b>${info.score}</b></li>`;
}
function renderCal() {
  const box = $("#cal"),
    wk = small() ? 19 : 34,
    end = Math.floor((M.today + M.dow) / 7),
    max =
      pct(
        M.load.filter((v) => v > 0),
        0.95,
      ) || 1;
  let h = "";
  for (let w = end - wk + 1; w <= end; w++)
    for (let d = 0; d < 7; d++) {
      const i = w * 7 + d - M.dow;
      if (i < 0 || i > M.today) {
        h += "<span></span>";
        continue;
      }
      const all = M.byDay[i],
        a = st.sport === "all" ? all[0] : all.find((x) => x.sport === st.sport);
      h += a
        ? `<button data-i="${i}" tabindex="-1" style="--c:${SPORT[a.sport]};--o:${clamp(0.35 + (L.activityLoad(a, M.hr) / max) * 0.65, 0.35, 1).toFixed(2)}"></button>`
        : `<span class="no"></span>`;
    }
  box.style.setProperty("--w", wk);
  box.innerHTML = h;
}
$("#cal").addEventListener("click", (e) => {
  const i = +e.target.dataset?.i;
  if (!i && i !== 0) return;
  const d = M.byDay[i],
    a = d.find((x) => x.sport === st.sport) || d[0];
  if (a) openAct(a);
});
$("#cal").addEventListener("pointerover", (e) => {
  const i = +e.target.dataset?.i;
  if (!(i >= 0)) return;
  const d = M.byDay[i],
    a = d.find((x) => x.sport === st.sport) || d[0];
  $("#cal-say").textContent = `${dShort(i)}: ${a.title.trim()}, ${actLine(a)}`;
});
function sportChips() {
  const box = $("#sports"),
    have = L.SPORTS.filter((s) => M.acts.some((a) => a.sport === s));
  box.textContent = "";
  if (st.sport !== "all" && !have.includes(st.sport)) st.sport = "all";
  ["all", ...have].forEach((s) => {
    const b = make("button", "chip");
    b.dataset.s = s;
    if (s !== "all") {
      b.style.setProperty("--c", SPORT[s]);
      b.append(make("i"));
    }
    b.append(s === "all" ? "All" : L.SPORT_LABEL[s]);
    b.setAttribute("aria-pressed", s === st.sport);
    b.addEventListener("click", () => {
      st.sport = s;
      $$("button", box).forEach((x) => x.setAttribute("aria-pressed", x === b));
      shown = 30;
      renderCal();
      renderList();
    });
    box.append(b);
  });
  $("#cal-say").textContent = "Each square is a day. Brighter means more load.";
}
/* ---------------- plan ---------------- */
const planBox = $("#plan");
let planSel = PLAN - 1;
function renderPlan() {
  const max = 200;
  planBox.textContent = "";
  for (let k = -PLAN + 1; k <= PLAN; k++) {
    const i = M.today + k;
    if (i < 0) continue;
    const fut = k > 0,
      a = M.byDay[i][0],
      c = make(fut ? "div" : "button", "pd" + (fut ? " fut" : "") + (k === 0 ? " now" : ""));
    c.dataset.k = k;
    c.innerHTML = `<span class="tone"></span><span class="well"><span class="fill"><span class="n"></span></span></span><span><b></b><span class="dw"></span></span>`;
    $("b", c).textContent = L.parseDay(M.dates[i]).getDate();
    $(".dw", c).textContent =
      k === 0 && !small() ? "Today" : L.parseDay(M.dates[i]).toLocaleDateString("en-GB", { weekday: small() ? "narrow" : "short" });
    if (fut) {
      c.tabIndex = 0;
      c.setAttribute("role", "slider");
      c.setAttribute("aria-orientation", "vertical");
      c.setAttribute("aria-valuemin", 0);
      c.setAttribute("aria-valuemax", max);
      c.setAttribute("aria-label", `Planned load, ${dLong(i)}`);
      const setY = (e) => {
        const r = $(".well", c).getBoundingClientRect();
        setLoad(k, Math.round(clamp(1 - (e.clientY - r.top) / r.height, 0, 1) * max));
      };
      c.addEventListener("pointerdown", (e) => {
        c.setPointerCapture(e.pointerId);
        c.classList.add("drag");
        planSel = k - 1;
        setY(e);
      });
      c.addEventListener("pointermove", (e) => c.hasPointerCapture(e.pointerId) && setY(e));
      const end = () => c.classList.remove("drag");
      c.addEventListener("pointerup", end);
      c.addEventListener("pointercancel", end);
      c.addEventListener("focus", () => {
        planSel = k - 1;
        paintPlan();
      });
      c.addEventListener("keydown", (e) => {
        const d = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5, PageUp: 25, PageDown: -25 }[e.key];
        if (d) {
          e.preventDefault();
          setLoad(k, clamp(Math.round(plan[k - 1]) + d, 0, max));
        }
      });
    } else {
      c.setAttribute("aria-label", `${dLong(i)}, load ${Math.round(M.load[i])}${a ? `, ${a.title}` : ", rest"}`);
      c.disabled = !a;
      if (a) c.addEventListener("click", () => openAct(a));
    }
    planBox.append(c);
  }
  paintPlan();
}
function setLoad(k, v) {
  planSel = k - 1;
  plan[k - 1] = v;
  replan();
}
function replan() {
  project();
  paintPlan();
  paintBubbles();
  drawTrend($("#form-chart"), "load", 60);
}
function paintPlan() {
  $$(".pd", planBox).forEach((c) => {
    const k = +c.dataset.k,
      i = M.today + k,
      v = M.load[i],
      info = dayInfo(i),
      h = clamp(v / 200, 0, 1) * 100,
      n = $(".n", c);
    $(".tone", c).style.background = TONE[info.call.tone];
    $(".tone", c).title = info.call.title;
    $(".fill", c).style.height = Math.max(v || k > 0 ? 7 : 0, h) + "%";
    n.textContent = v ? Math.round(v) : "";
    n.classList.toggle("in", h > 84);
    if (k > 0) {
      c.setAttribute("aria-valuenow", Math.round(v));
      c.setAttribute("aria-valuetext", `Load ${Math.round(v)}. That morning: ${info.call.title}`);
    }
  });
  const i = Math.min(M.today + planSel + 2, M.today + PLAN + 1),
    info = dayInfo(i),
    t0 = M.ctl[M.today],
    near = plan[planSel];
  $("#outcome").style.setProperty("--tone", TONE[info.call.tone]);
  $("#out-when").textContent = `Then on ${dLong(i)}`;
  $("#out-call").textContent = info.call.title;
  $("#out-form").textContent = signed(M.tsb[i]);
  const df = M.ctl[i - 1] - t0;
  $("#out-fit").textContent = `${Math.round(M.ctl[i - 1])} (${Math.abs(df) < 0.5 ? "same" : signed(df)})`;
  $("#out-load").textContent = L.fmtInt(plan.reduce((s, v) => s + v, 0));
  let best = null;
  if (near > 8)
    for (let d = M.today; d > Math.max(0, M.today - 240); d--)
      for (const a of M.byDay[d]) {
        const l = L.activityLoad(a, M.hr);
        if (!best || Math.abs(l - near) < Math.abs(best.l - near) - 1) best = { a, l, d };
      }
  $("#out-like").textContent =
    near <= 8
      ? `${dShort(M.today + planSel + 1)} is a rest day.`
      : `Load ${Math.round(near)} on ${dShort(M.today + planSel + 1)} is about what your ${best.a.title.trim()} on ${dShort(best.d)} took (${actLine(best.a)}).`;
}
$$("[data-plan]").forEach((b) =>
  b.addEventListener("click", () => {
    const wk = Array.from({ length: PLAN }, (_, i) => M.load[M.today - PLAN + 1 + i] || 0),
      to = {
        repeat: wk,
        up: plan.map((v) => Math.min(200, v * 1.1)),
        taper: wk.map((v, i) => v * [0.7, 0.6, 0.5, 0.45, 0.35, 0.25, 0.1][i]),
        rest: wk.map(() => 0),
      }[b.dataset.plan];
    planSel = PLAN - 1;
    if (RM) {
      plan = to;
      replan();
      return;
    }
    const o = {},
      from = [...plan];
    plan.forEach((_, i) => {
      o[i] = 0;
    });
    gsap.to(o, {
      ...Object.fromEntries(from.map((_, i) => [i, 1])),
      duration: 0.7,
      stagger: 0,
      ease: "power3.out",
      onUpdate: () => {
        plan = from.map((v, i) => mix(v, to[i], clamp(o[i], 0, 1)));
        replan();
      },
    });
  }),
);

/* ---------------- race ---------------- */
let raceKey = "10k",
  lap = null,
  digitW = null;
const widths = () => {
  if (digitW) return digitW;
  const x = make("canvas").getContext("2d");
  x.font = "600 100px Sora, Arial";
  const w = Array.from({ length: 10 }, (_, i) => x.measureText(String(i)).width / 100);
  if (D.fonts?.check("600 100px Sora")) digitW = w;
  return w;
};
function rollTo(box, text) {
  const same = box.children.length === text.length && [...text].every((c, i) => /\d/.test(c) === box.children[i].classList.contains("rd"));
  box.setAttribute("aria-label", text);
  box.setAttribute("role", "text");
  if (!same) {
    box.textContent = "";
    [...text].forEach((c) => {
      if (/\d/.test(c)) {
        const d = make("span", "rd"),
          s = make("span");
        s.style.setProperty("--n", 0);
        for (let k = 0; k < 10; k++) s.append(make("i", "", String(k)));
        d.append(s);
        box.append(d);
      } else box.append(make("span", "sep", c));
    });
    void box.offsetWidth;
  }
  [...text].forEach((c, i) => {
    if (/\d/.test(c)) {
      const s = box.children[i].firstChild;
      s.style.transitionDelay = i * 45 + "ms";
      s.style.setProperty("--n", c);
      box.children[i].style.width = widths()[c].toFixed(3) + "em";
    }
  });
}
function renderRace(play) {
  const all = L.predictRaces(M.acts),
    pick = $("#race-pick"),
    p = all.find((x) => x.key === raceKey) || all[0];
  pick.textContent = "";
  if (!p) {
    $("#race-time").textContent = "–";
    $("#race-from").textContent = "Add a run of 3 km or more from the last 120 days to see a prediction.";
    $("#track").textContent = "";
    return;
  }
  all.forEach((x) => {
    const b = make("button", "chip", x.label);
    b.setAttribute("aria-pressed", x === p);
    b.addEventListener("click", () => {
      raceKey = x.key;
      renderRace(true);
      $$("button", pick)
        .find((n) => n.getAttribute("aria-pressed") === "true")
        .focus();
    });
    pick.append(b);
  });
  rollTo($("#race-time"), L.fmtDur(p.seconds));
  const u = settings.units,
    pace = p.seconds / p.km;
  $("#race-from").textContent =
    `That is ${L.fmtPace(pace, u)}. Predicted from your ${p.source.title.trim()} on ${L.fmtDate(p.source.start, { day: "numeric", month: "long" })}: ${L.fmtDist(p.source.distanceKm, u)} in ${L.fmtDur(p.sourceSeconds)}. Confidence is ${p.confidence}.`;
  const recent = M.acts.filter((a) => a.sport === "run" && a.distanceKm >= 3 && L.dayOf(a) >= M.dates[Math.max(0, M.today - 60)]),
    easy = L.avg(recent.map(L.pacePerKm)) || pace * 1.15;
  const rr = (o) => {
    const x = 14 + o,
      y = 14 + o,
      w = 612 - o * 2,
      h = 272 - o * 2,
      r = h / 2;
    return `M320 ${y + h}H${x + w - r}A${r} ${r} 0 0 0 ${x + w - r} ${y}H${x + r}A${r} ${r} 0 0 0 ${x + r} ${y + h}Z`;
  };
  $("#track").innerHTML =
    `<svg viewBox="0 0 640 300" role="img" aria-label="One lap of a 400 metre track at race pace against your usual pace"><path d="${rr(26)}" fill="none" stroke="#0D0E12" stroke-opacity=".62" stroke-width="74"/>${[8, 26, 44].map((o) => `<path d="${rr(o)}" fill="none" stroke="#F1B95F" stroke-opacity=".4" stroke-width="1.5"/>`).join("")}<path d="M320 224v74" stroke="#F0EEE9" stroke-width="5"/>
    <path id="lane-a" d="${rr(17)}" fill="none" stroke="none"/><path id="lane-b" d="${rr(35)}" fill="none" stroke="none"/><path id="tr-a" d="${rr(17)}" fill="none" stroke="#F0EEE9" stroke-width="6" stroke-linecap="round"/><path id="tr-b" d="${rr(35)}" fill="none" stroke="#7A7C88" stroke-width="6" stroke-linecap="round"/><circle id="do-a" r="13" fill="#F0EEE9"/><circle id="do-b" r="13" fill="#A3A5B0"/>
    <text x="320" y="150" text-anchor="middle" font-size="44" font-weight="600" letter-spacing="-1.5" fill="#F7F6F3" id="lap-t" font-family="Sora,Arial">0:00</text><text x="320" y="178" text-anchor="middle" font-size="24" fill="#F7F6F3" font-family="Sora,Arial">one 400 m lap</text></svg><div class="row"><p id="lap-say"></p><button class="btn" id="lap-go">Run it again</button></div>`;
  const A = $("#lane-a"),
    B = $("#lane-b"),
    la = A.getTotalLength(),
    lb = B.getTotalLength(),
    lapS = pace * 0.4,
    o = { t: 0 };
  const put = () => {
    const fa = clamp(o.t, 0, 1),
      fb = clamp((o.t * pace) / easy, 0, 1);
    [
      [A, la, fa, "a"],
      [B, lb, fb, "b"],
    ].forEach(([l, len, f, id]) => {
      const q = l.getPointAtLength(len * f),
        d = $("#do-" + id),
        t = $("#tr-" + id);
      d.setAttribute("cx", q.x);
      d.setAttribute("cy", q.y);
      t.setAttribute("stroke-dasharray", `${len * f} ${len}`);
    });
    $("#lap-t").textContent = L.fmtDur(Math.round(fa * lapS));
  };
  const gap = Math.round(400 * (1 - pace / easy));
  $("#lap-say").textContent =
    gap > 0
      ? `White runs your race pace, grey your usual ${L.fmtPace(easy, u)}. After one lap the gap is ${gap} m.`
      : `White runs your race pace, grey your usual ${L.fmtPace(easy, u)}.`;
  const go = () => {
    lap?.kill();
    if (RM) {
      o.t = 1;
      put();
      return;
    }
    o.t = 0;
    lap = gsap.to(o, { t: 1, duration: clamp(lapS / 18, 3.4, 7), ease: "none", onUpdate: put });
  };
  $("#lap-go").addEventListener("click", go);
  if (play) go();
  else {
    o.t = 1;
    put();
    seen($("#track"), go);
  }
}

/* ---------------- year ---------------- */
function renderYear() {
  const u = settings.units,
    r = L.yearRace(M.acts, "all", u);
  {
    const tot = (y) => Math.max(...r.rows.map((x) => x[y] || 0)),
      big = Math.max(...r.years.map(tot));
    r.years = r.years.filter((y) => y === String(L.today().getFullYear()) || tot(y) > big * 0.02);
  }
  const cur = String(L.today().getFullYear()),
    goal = L.dist(settings.yearlyGoalKm, u),
    have = r.rows.filter((x) => x[cur] !== null && x[cur] !== undefined),
    last = have[have.length - 1];
  const done = last?.[cur] || 0;
  let sum = 0,
    pass = null;
  for (const a of M.acts)
    if (a.start.startsWith(cur)) {
      sum += a.distanceKm;
      if (!pass && sum >= settings.yearlyGoalKm) pass = a;
    }
  const doy = r.todayDoy + 1,
    exp = (goal * doy) / 365,
    g = `${L.fmtInt(goal)} ${u}`;
  $("#year-h").textContent = pass
    ? `You passed ${g} on ${L.fmtDate(pass.start, { day: "numeric", month: "long" })}`
    : done >= exp
      ? `${L.fmtInt(done - exp)} ${u} ahead of your ${g} goal`
      : `${L.fmtInt(exp - done)} ${u} behind your ${g} goal`;
  const prev = String(+cur - 1),
    then = r.rows.find((x) => x.doy >= r.todayDoy)?.[r.years.includes(prev) ? prev : "none"];
  $("#year-sub").textContent =
    `${L.fmtInt(done)} ${u} so far in ${cur}, all sports.${then ? ` On this day in ${prev} you were at ${L.fmtInt(then)}.` : ""}`;
  const box = $("#ychart"),
    draw = () => {
      const w = box.clientWidth,
        h = small() ? 280 : clamp(w * 0.34, 260, 440),
        pb = 30,
        pt = 16,
        max = Math.max(goal, ...r.rows.flatMap((x) => r.years.map((y) => x[y] || 0))) * 1.04,
        X = (d) => (d / 365) * w,
        Y = (v) => h - pb - (v / max) * (h - pb - pt);
      if (!w) return;
      const line = (y) =>
          r.rows
            .filter((x) => x[y] !== null)
            .map((x, i) => `${i ? "L" : "M"}${X(x.doy).toFixed(1)} ${Y(x[y]).toFixed(1)}`)
            .join(""),
        months = ["Jan", "Apr", "Jul", "Oct"];
      box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" style="height:${h}px" role="img" aria-label="Distance through the year, by year"><line x1="0" x2="${w}" y1="${h - pb}" y2="${h - pb}" stroke="#3A3D49"/>${months.map((m, i) => `<text x="${X(i * 91)}" y="${h - 8}">${m}</text>`).join("")}
      <path d="${line(cur)}L${X(last?.doy || 0)} ${h - pb}L0 ${h - pb}Z" fill="#70D4B5" opacity=".22"/><line x1="0" x2="${w}" y1="${Y(goal)}" y2="${Y(goal)}" stroke="#F1B95F" stroke-width="1.5" stroke-dasharray="6 6"/><text x="0" y="${Y(goal) - 8}" style="fill:#F1B95F">Goal ${g}</text>
      ${r.years
        .filter((y) => y !== cur)
        .map((y) => {
          const e = r.rows[r.rows.length - 1];
          return `<path class="yl" pathLength="1" d="${line(y)}" fill="none" stroke="#C9CDD8" stroke-width="2"/><text x="${w * 0.6}" y="${Y(r.rows.reduce((a, b) => (Math.abs(b.doy - 219) < Math.abs(a.doy - 219) ? b : a))[y] ?? e[y]) + 24}">${y}</text>`;
        })
        .join("")}
      <path class="yl" pathLength="1" d="${line(cur)}" fill="none" stroke="#70D4B5" stroke-width="4" stroke-linejoin="round"/><line id="yx" y1="${pt}" y2="${h - pb}" stroke="#F0EEE9" stroke-width="1.5"/><circle id="yd" r="7" fill="#F0EEE9"/></svg><div class="yread" id="yr"></div>`;
      const at = (px) => {
        const d = clamp((px / w) * 365, 0, 365),
          x = r.rows.reduce((a, b) => (Math.abs(b.doy - d) < Math.abs(a.doy - d) ? b : a)),
          v = x[cur] ?? x[prev] ?? 0,
          xx = X(x.doy);
        $("#yx").setAttribute("x1", xx);
        $("#yx").setAttribute("x2", xx);
        $("#yd").setAttribute("cx", xx);
        $("#yd").setAttribute("cy", Y(v));
        const t = $("#yr");
        t.innerHTML = `<b></b>${r.years
          .filter((y) => x[y] !== null)
          .reverse()
          .map((y) => `<div>${y}: ${L.fmtInt(x[y])} ${u}</div>`)
          .join("")}`;
        $("b", t).textContent = new Date(+cur, 0, x.doy + 1).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
        const tw = t.offsetWidth,
          th = t.offsetHeight;
        t.style.transform = `translate(${clamp(xx - tw - 16 < 0 ? xx + 16 : xx - tw - 16, 0, w - tw)}px,${h - pb - th - 12}px)`;
      };
      at(X(last?.doy || 0));
      $("svg", box).addEventListener("pointermove", (e) => at(e.clientX - box.getBoundingClientRect().left));
      $("svg", box).addEventListener("pointerleave", () => at(X(last?.doy || 0)));
    };
  box._draw = draw;
  draw();
  if (!RM)
    seen(box, () =>
      gsap.fromTo(
        $$(".yl", box),
        { strokeDasharray: 1, strokeDashoffset: 1 },
        { strokeDashoffset: 0, duration: 1.8, ease: "power2.inOut", clearProps: "strokeDasharray,strokeDashoffset" },
      ),
    );
}
/** Run a drawing once, the first time its box comes into view. The finished drawing is already there. */
const watch = new IntersectionObserver(
  (es) =>
    es.forEach((e) => {
      if (e.isIntersecting) {
        watch.unobserve(e.target);
        const f = e.target._seen;
        e.target._seen = null;
        f?.();
      }
    }),
  { threshold: 0.3 },
);
const seen = (el, f) => {
  if (el.dataset.seen) {
    return;
  }
  el.dataset.seen = 1;
  el._seen = f;
  watch.observe(el);
};

/* ---------------- journal ---------------- */
let shown = 30;
function listed() {
  const q = $("#q").value.trim().toLowerCase(),
    o = $("#sort").value;
  const xs = M.acts.filter(
    (a) =>
      (st.sport === "all" || a.sport === st.sport) &&
      (!q ||
        `${a.title} ${L.SPORT_LABEL[a.sport]} ${L.fmtDate(a.start, { day: "numeric", month: "long", year: "numeric" })}`.toLowerCase().includes(q)),
  );
  return o === "far"
    ? xs.sort((a, b) => b.distanceKm - a.distanceKm)
    : o === "hard"
      ? xs.sort((a, b) => L.activityLoad(b, M.hr) - L.activityLoad(a, M.hr))
      : xs.reverse();
}
function renderList() {
  const xs = listed(),
    ul = $("#list"),
    u = settings.units;
  ul.textContent = "";
  xs.slice(0, shown).forEach((a) => {
    const li = make("li"),
      b = make("button", "li");
    b.style.setProperty("--c", SPORT[a.sport]);
    const t = make("span");
    t.style.textAlign = "left";
    t.append(
      make("b", "", a.title.trim()),
      make(
        "small",
        "",
        `${L.fmtDate(a.start, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}, ${L.SPORT_LABEL[a.sport].toLowerCase()}`,
      ),
    );
    const c = (v, k) => {
      const s = make("span");
      s.append(make("b", "", v), make("small", "", k));
      return s;
    };
    b.append(
      make("i"),
      t,
      c(a.distanceKm ? L.fmtDist(a.distanceKm, u) : L.fmtDur(a.durationS, true), a.distanceKm ? "distance" : "time"),
      a.distanceKm ? c(L.fmtDur(a.durationS), "time") : make("span"),
      c(a.avgHr ? String(a.avgHr) : "–", "avg bpm"),
      c(String(Math.round(L.activityLoad(a, M.hr))), "load"),
    );
    b.addEventListener("click", () => openAct(a));
    li.append(b);
    ul.append(li);
  });
  $("#list-h").textContent =
    xs.length === M.acts.length ? "Every session" : `${L.fmtInt(xs.length)} ${xs.length === 1 ? "session" : "sessions"} found`;
  $("#more").hidden = xs.length <= shown;
  if (!xs.length) {
    const li = make("li");
    li.append(
      make("p", "", "Nothing matches. "),
      Object.assign(make("button", "btn", "Clear search and filter"), {
        onclick: () => {
          $("#q").value = "";
          $('#sports [data-s="all"]').click();
        },
      }),
    );
    li.style.cssText = "display:grid;gap:14px;justify-items:start;padding:20px 0";
    ul.append(li);
  }
}
$("#q").addEventListener("input", () => {
  shown = 30;
  renderList();
});
$("#sort").addEventListener("change", () => {
  shown = 30;
  renderList();
});
$("#more").addEventListener("click", () => {
  shown += 30;
  renderList();
});
function renderRecords() {
  const box = $("#records"),
    u = settings.units,
    cur = L.currentRecords(M.prs);
  box.textContent = "";
  [...L.RUN_BANDS.map((b) => b.key), "longest-run", "longest-ride"].forEach((k) => {
    const e = cur.get(k);
    if (!e) return;
    const b = make("button", "rec"),
      times = M.prs.filter((x) => x.key === k).length;
    b.append(
      make("b", "", e.label),
      make("strong", "", e.kind === "time" ? L.fmtDur(e.value) : L.fmtDist(e.value, u)),
      make(
        "span",
        "",
        `${L.fmtDate(e.activity.start)}. ${times === 1 ? "First set then." : `Broken ${times - 1} ${times === 2 ? "time" : "times"}.`}`,
      ),
    );
    b.addEventListener("click", () => {
      goTo(M.at.get(L.dayOf(e.activity)), { center: true });
    });
    box.append(b);
  });
  if (!box.children.length) box.append(make("p", "", "Records appear after your first runs and rides."));
}

/* ---------------- body ---------------- */
let metric = "distance";
function renderBody() {
  const u = settings.units,
    n = small() ? 16 : 26,
    rows = L.weekly(M.acts, n, metric, M.hr, u),
    max = Math.max(1, ...rows.map((r) => r.total)),
    box = $("#weeks"),
    unit = metric === "distance" ? ` ${u}` : metric === "time" ? " h" : "";
  const mb = $("#week-metric");
  mb.textContent = "";
  [
    ["distance", "Distance"],
    ["time", "Time"],
    ["load", "Load"],
  ].forEach(([k, t]) => {
    const b = make("button", "chip", t);
    b.setAttribute("aria-pressed", k === metric);
    b.addEventListener("click", () => {
      metric = k;
      $$("button", mb).forEach((x) => x.setAttribute("aria-pressed", x === b));
      paint();
    });
    mb.append(b);
  });
  const have = L.SPORTS.filter((s) => M.acts.some((a) => a.sport === s)),
    leg = $("#week-legend");
  const say = (r) => {
    leg.textContent = "";
    leg.append(make("b", "", `Week of ${L.fmtDate(r.week, { day: "numeric", month: "long" })}: ${r.total}${r.u}`));
    have
      .filter((s) => r[s])
      .forEach((s) => {
        const e = make("span");
        e.style.setProperty("--c", SPORT[s]);
        e.append(make("i"), `${L.SPORT_LABEL[s]} ${r[s]}${r.u}`);
        leg.append(e);
      });
  };
  const paint = () => {
    const rs = L.weekly(M.acts, n, metric, M.hr, u),
      m = Math.max(1, ...rs.map((r) => r.total)),
      un = metric === "distance" ? ` ${u}` : metric === "time" ? " h" : "";
    rs.forEach((r) => {
      r.u = un;
    });
    if (box.children.length !== n) {
      box.textContent = "";
      rs.forEach(() => {
        const w = make("button", "wk");
        have
          .slice()
          .reverse()
          .forEach((s) => {
            const i = make("i");
            i.dataset.s = s;
            i.style.setProperty("--c", SPORT[s]);
            i.style.height = "0%";
            w.append(i);
          });
        box.append(w);
      });
      void box.offsetWidth;
    }
    [...box.children].forEach((w, k) => {
      const r = rs[k];
      w.setAttribute("aria-label", `Week of ${r.label}, ${r.total}${un}`);
      $$("i", w).forEach((i) => {
        i.style.height = ((r[i.dataset.s] || 0) / m) * 97 + "%";
        i.style.transitionDelay = k * 12 + "ms";
      });
      w.onpointerenter = w.onfocus = w.onclick = () => say(r);
    });
    say(rs[n - 1]);
  };
  if (box.dataset.for !== M.acts.length + u + n) {
    box.textContent = "";
    box.dataset.for = M.acts.length + u + n;
  }
  paint();
  const from = M.dates[Math.max(0, M.today - st.range + 1)],
    acts = M.acts.filter((a) => L.dayOf(a) >= from),
    z = L.zoneTime(acts, M.hr),
    span = { 30: "30 days", 60: "60 days", 90: "90 days", 180: "6 months", 365: "year" }[st.range],
    easy = z[0].pct + z[1].pct,
    zb = $("#zones");
  $("#zone-h").textContent = `${easy}% of your time was easy ${span ? "in the last " + span : "overall"}`;
  if (!zb.children.length)
    z.forEach(() => {
      const r = make("div", "zn");
      r.append(make("span"), make("i"), make("b"));
      r.children[1].style.width = "0%";
      zb.append(r);
    });
  void zb.offsetWidth;
  const zm = Math.max(...z.map((x) => x.pct), 1);
  z.forEach((x, k) => {
    const r = zb.children[k];
    r.children[0].textContent = x.zone;
    r.children[1].style.width = (x.pct / zm) * 100 + "%";
    r.children[2].textContent = x.pct + "%";
  });
  const g = L.punchcard(acts),
    gm = Math.max(1, ...g.flat()),
    days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  let top = [0, 0];
  g.forEach((r, d) =>
    r.forEach((v, h) => {
      if (v > g[top[0]][top[1]]) top = [d, h];
    }),
  );
  $("#clock-h").textContent = acts.length ? `You train most on ${names[top[0]]}s around ${top[1]}:00` : "No sessions in this range";
  $("#clock").innerHTML =
    days
      .map(
        (d, y) =>
          `<span>${d}</span>${g[y]
            .slice(5)
            .map((v) => `<i style="--s:${v ? (0.24 + 0.76 * Math.sqrt(v / gm)).toFixed(2) : 0.08}"></i>`)
            .join("")}`,
      )
      .join("") + `<span></span><em>5:00</em><em>11:00</em><em>17:00</em>`;
}

/* ---------------- fuel ---------------- */
let dishes = [...L.RECIPES, ...L.WILDCARDS];
const dishEl = $("#dish");
function orderDishes() {
  const i = clamp(st.idx < 0 ? M.today : Math.min(st.idx, M.today), 0, M.today),
    t = M.byDay[i],
    f = L.fuelFor(dayInfo(i).call.tone, {
      gym: t.some((a) => a.sport === "strength"),
      longRun: t.some((a) => a.sport === "run" && a.distanceKm >= 15),
    }),
    all = [...L.RECIPES, ...L.WILDCARDS];
  dishes = [...all.filter((r) => r.for.includes(f)), ...all.filter((r) => !r.for.includes(f))];
  st.fuelKey = f;
  const box = $("#dishes");
  box.textContent = "";
  box.scrollLeft = 0;
  dishes.forEach((r, k) => {
    const b = make("button");
    b.innerHTML = FOOD_ART[r.id];
    b.append(make("span", "", r.name));
    b.addEventListener("click", () => setDish(k));
    box.append(b);
  });
}
const hideDish = () => {
  gsap.killTweensOf(dishEl);
  gsap.to(dishEl, { opacity: 0, scale: 0.6, rotation: -30, duration: RM ? 0 : 0.35 });
};
function setDish(k, first) {
  const old = st.dish,
    r = dishes[k];
  st.dish = k;
  const g = sunGeo(),
    W = g.r * 1.72;
  st.dishFor = r.for.includes(st.fuelKey)
    ? `${L.FUEL_FOR_LABEL[st.fuelKey]}, ${k === 0 ? "first pick" : "another good pick"}`
    : `Good ${r.for.map((f) => L.FUEL_FOR_LABEL[f].toLowerCase()).join(" or ")}`;
  $$("#dishes button").forEach((b, i) => {
    b.setAttribute("aria-pressed", i === k);
    if (i === k && !first) {
      const box = b.parentElement;
      box.scrollTo({ left: b.offsetLeft - box.clientWidth / 2 + b.offsetWidth / 2, behavior: RM ? "auto" : "smooth" });
    }
  });
  const dir = k >= old ? 1 : -1,
    place = () => {
      gsap.set(dishEl, { width: W, x: g.x - W / 2, y: g.y - W * 0.43 });
    };
  const enter = () => {
    dishEl.innerHTML = FOOD_ART[r.id];
    place();
    if (RM) {
      gsap.set(dishEl, { opacity: 1, scale: 1, rotation: 0 });
      return;
    }
    gsap.fromTo(
      dishEl,
      { opacity: 0, scale: 0.7, rotation: 40 * dir },
      { opacity: 1, scale: 1, rotation: 0, duration: 0.8, ease: "back.out(1.5)", delay: first ? 0.45 : 0 },
    );
    gsap.from($$(".fa-part", dishEl), {
      y: -46,
      opacity: 0,
      duration: 0.65,
      stagger: { amount: 0.45 },
      ease: "back.out(1.9)",
      delay: first ? 0.75 : 0.22,
    });
    const s = $(".fa-sauce", dishEl);
    if (s) {
      const n = s.getTotalLength();
      gsap.fromTo(s, { strokeDasharray: n, strokeDashoffset: n }, { strokeDashoffset: 0, duration: 0.8, delay: first ? 1.3 : 0.75 });
    }
  };
  gsap.killTweensOf(dishEl);
  if (first || RM) enter();
  else gsap.to(dishEl, { opacity: 0, scale: 0.7, rotation: -40 * dir, duration: 0.22, ease: "power2.in", onComplete: enter });
  if (st.view === "fuel") updateCopy();
  const need = $("#need");
  need.textContent = "";
  r.ingredients.forEach((t, i) => {
    const li = make("li"),
      l = make("label"),
      c = make("input");
    c.type = "checkbox";
    c.id = `need-${r.id}-${i}`;
    l.htmlFor = c.id;
    l.append(c, make("span", "", t));
    li.append(l);
    need.append(li);
  });
  const steps = $("#steps");
  steps.textContent = "";
  r.steps.forEach((t) => {
    const li = make("li");
    li.append(make("span", "", t));
    steps.append(li);
  });
  timer.set(r.minutes);
}
const timer = {
  total: 1200,
  left: 1200,
  id: 0,
  set(m) {
    this.total = this.left = m * 60;
    this.stop();
    this.paint();
  },
  stop() {
    clearInterval(this.id);
    this.id = 0;
  },
  paint() {
    $("#t-left").textContent = this.left ? L.fmtDur(this.left) : "Done";
    $("#t-bar").style.width = (1 - this.left / this.total) * 100 + "%";
    $("#t-go").textContent = this.id ? "Pause timer" : this.left < this.total && this.left ? "Resume timer" : "Start timer";
    $("#t-reset").hidden = this.left === this.total;
  },
};
$("#t-go").addEventListener("click", () => {
  if (timer.id) timer.stop();
  else {
    if (!timer.left) timer.left = timer.total;
    const end = Date.now() + timer.left * 1000;
    timer.id = setInterval(() => {
      timer.left = Math.max(0, Math.round((end - Date.now()) / 1000));
      if (!timer.left) {
        timer.stop();
        say("Time is up. Plate it.");
      }
      timer.paint();
    }, 250);
  }
  timer.paint();
});
$("#t-reset").addEventListener("click", () => timer.set(timer.total / 60));
function renderCity(id) {
  const box = $("#cities");
  box.textContent = "";
  L.CITIES.forEach((c) => {
    const b = make("button", "chip", c.name);
    b.setAttribute("aria-pressed", c.id === id);
    b.addEventListener("click", () => {
      store.set("city", c.id);
      renderCity(c.id);
      $$("button", box)
        .find((x) => x.getAttribute("aria-pressed") === "true")
        .focus();
    });
    box.append(b);
  });
  const ul = $("#spots");
  ul.textContent = "";
  L.SPOTS[id].forEach((s) => {
    const li = make("li"),
      a = make("div"),
      b = make("div"),
      l = make("a", "", "Open in Google Maps");
    a.append(make("b", "", s.name), make("span", "", `${s.kind}, ${s.area}`));
    b.append(make("div", "", s.try), make("span", "", s.why));
    l.href = L.mapsUrl(s.query);
    l.target = "_blank";
    l.rel = "noreferrer";
    l.setAttribute("aria-label", `Open ${s.name} in Google Maps`);
    li.append(a, b, l);
    ul.append(li);
  });
  if (!RM) gsap.from(ul.children, { y: 14, opacity: 0, duration: 0.4, stagger: 0.05, ease: "power3.out", clearProps: "all" });
}

/* ---------------- dialogs ---------------- */
$$("dialog").forEach((d) =>
  d.addEventListener("click", (e) => {
    if (e.target === d) {
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    }
  }),
);
let actNow = null;
function openAct(a) {
  actNow = a;
  const u = settings.units,
    s = $("#da-s");
  $("#da-d").textContent = `${L.fmtDate(a.start, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, ${a.start.slice(11, 16)}`;
  $("#da-h").textContent = a.title.trim();
  const w = M.prLabels.get(a.id);
  $("#da-r").textContent = w ? `Record that day: ${w.join(", ")}` : "";
  s.textContent = "";
  [
    [a.distanceKm ? L.fmtDist(a.distanceKm, u) : null, "distance"],
    [L.fmtDur(a.durationS), "time"],
    [
      a.distanceKm && ["run", "walk", "hike"].includes(a.sport)
        ? L.fmtPace(L.pacePerKm(a), u)
        : a.sport === "ride" && a.distanceKm
          ? L.fmtSpeed(a.distanceKm, a.movingS || a.durationS, u)
          : null,
      a.sport === "ride" ? "speed" : "pace",
    ],
    [a.avgHr ? `${a.avgHr} bpm` : null, "average heart rate"],
    [a.maxHr ? `${a.maxHr} bpm` : null, "highest"],
    [Math.round(L.activityLoad(a, M.hr)), "load"],
    [a.ascentM ? `${L.fmtInt(u === "mi" ? a.ascentM * 3.281 : a.ascentM)} ${u === "mi" ? "ft" : "m"}` : null, "climbed"],
    [a.calories ? L.fmtInt(a.calories) : null, "kcal"],
    [a.cadence || null, "steps a minute"],
    [a.avgPower ? `${a.avgPower} W` : null, "power"],
  ].forEach(([v, k]) => {
    if (v === null) return;
    const d = make("div");
    d.append(make("b", "", String(v)), make("span", "", k));
    s.append(d);
  });
  const z = $("#da-z");
  z.hidden = !a.avgHr;
  z.textContent = "";
  if (a.avgHr) {
    const r = a.avgHr / M.hr.max;
    L.ZONES.forEach((o, i) => {
      const on = r >= o.lo && r < o.hi;
      z.append(make("i", on ? "on" : "", on ? o.name : `Z${i + 1}`));
      if (on) z.lastChild.style.flex = "3";
    });
  }
  $("#da-del").hidden = !a.manual || ds.source === "demo";
  $("#da-hr").textContent = !a.manual
    ? ""
    : a.hrStatus === "pending"
      ? "Waiting for heart rate from the next Garmin sync."
      : a.hrStatus === "missing"
        ? "Garmin had no heart rate for this session."
        : "";
  openSheet("act");
  if (!RM) gsap.from(s.children, { y: 16, opacity: 0, duration: 0.4, stagger: 0.035, ease: "power3.out", clearProps: "all" });
}
$("#da-go").addEventListener("click", () => {
  closeSheet();
  goTo(M.at.get(L.dayOf(actNow)), { center: true });
});
$("#da-del").addEventListener("click", () => {
  keep({ ...ds, activities: ds.activities.filter((x) => x.id !== actNow.id) });
  closeSheet(true);
  refresh();
  say("Session deleted");
});
const picked = new Set(["chest", "triceps"]);
L.MUSCLES.forEach((m) => {
  const b = make("button", "chip", L.MUSCLE_LABEL[m]);
  b.setAttribute("aria-pressed", picked.has(m));
  b.addEventListener("click", () => {
    picked.has(m) ? picked.delete(m) : picked.add(m);
    b.setAttribute("aria-pressed", picked.has(m));
  });
  $("#muscles").append(b);
});
const openLog = () => {
  if (ds.source === "demo") {
    openData();
    $("#dd-err").textContent = "Load your own data first, then you can log sessions.";
    return;
  }
  $("#l-day").max = M.dates[M.today];
  $("#l-day").min = M.dates[0];
  $("#l-day").value = M.dates[Math.min(st.idx, M.today)];
  $("#l-err").textContent = "";
  openSheet("log");
};

$("#l-save").addEventListener("click", () => {
  const day = $("#l-day").value,
    t = $("#l-start").value,
    min = +$("#l-min").value,
    err = $("#l-err");
  if (!picked.size) {
    err.textContent = "Pick at least one muscle group.";
    return;
  }
  if (!day || !t || !M.at.has(day) || day > M.dates[M.today]) {
    err.textContent = "Choose a day inside your training history and a start time.";
    return;
  }
  if (!(min >= 5 && min <= 300)) {
    err.textContent = "Enter between 5 and 300 minutes.";
    return;
  }
  const s = `${day}T${t}:00`,
    a = L.makeWorkout([...picked], s, L.msToLocal(L.localToMs(s) + min * 60000));
  keep({ ...ds, activities: [...ds.activities, a].sort((x, y) => x.start.localeCompare(y.start)) });
  closeSheet();
  refresh();
  goTo(M.at.get(day));
  say("Session saved. Heart rate follows at the next sync.");
});
/* ---------------- your data ---------------- */
/** Take new data on board and store it. Sample data is never stored. */
function keep(next) {
  ds = next;
  if (ds.source !== "demo") L.saveData(ds);
}
const link = { state: "idle", error: "", ready: null };
fetch("/api/garmin")
  .then((r) => r.json())
  .then((j) => {
    link.ready = !!j.configured;
  })
  .catch(() => {
    link.ready = false;
  })
  .finally(() => paintLink());
function paintLink() {
  const demo = ds.source === "demo",
    busy = link.state === "running",
    when = L.ago(ds.updatedAt),
    n = L.fmtInt(M.acts.length);
  $("#src").textContent = busy
    ? "Syncing…"
    : link.state === "error"
      ? "Sync failed"
      : demo
        ? "Sample data"
        : ds.source === "csv"
          ? innerWidth <= 1240
            ? "Imported"
            : `Imported ${when}`
          : innerWidth <= 1240
            ? "Synced"
            : `Synced ${when}`;
  $("#dd-src").textContent = demo
    ? `You’re looking at sample data: ${n} made-up sessions over two years.`
    : `${n} sessions, ${L.fmtDate(M.acts[0].start)} to ${L.fmtDate(M.acts[M.acts.length - 1].start)}. ${ds.source === "csv" ? "Imported" : "Synced with Garmin"} ${when}.`;
  $("#sync").hidden = !link.ready;
  $("#sync-off").hidden = link.ready !== false;
  $("#sync-go").disabled = busy;
  $("#sync-go").textContent = busy ? "Syncing, up to a minute" : demo ? "Load my data" : "Sync now";
  $("#sync-err").textContent = link.state === "error" ? link.error : "";
}
/** Ask Garmin for new data. The first sync goes further back. */
async function sync(secret, days) {
  if (link.state === "running") return;
  link.state = "running";
  paintLink();
  try {
    const j = await L.runSync(secret, days, L.pendingHrDates(ds.activities));
    L.saveSecret(secret);
    if (!j.activities.length && !j.daily.length)
      throw new Error(j.warnings?.length ? `Garmin sent no data: ${j.warnings.join("; ")}` : "Garmin sent no data. Try again in a few minutes.");
    const m = L.mergeSync(ds, j),
      was = ds.source;
    keep({ ...m, activities: L.applyHr(m.activities, j.hr ?? {}, settings) });
    link.state = "idle";
    if (was === "demo") {
      plan = [];
      st.idx = -1;
    }
    refresh();
    if (st.view === "data") closeSheet();
    say(was === "demo" ? `${L.fmtInt(ds.activities.length)} sessions loaded` : "Up to date with Garmin");
  } catch (e) {
    link.state = "error";
    link.error = e instanceof TypeError ? "Garmin couldn’t be reached. Check your connection and try again." : e.message;
    paintLink();
  }
}
$("#sync").addEventListener("submit", (e) => {
  e.preventDefault();
  const s = $("#sync-pw").value;
  if (s) sync(s, ds.source === "demo" ? 365 : 14);
  else $("#sync-err").textContent = "Enter your sync password.";
});
/** Another tab, or the detail pages, changed the data: show that. */
function reread() {
  const d = L.loadData();
  Object.assign(settings, L.loadSettings());
  ds = d ?? L.makeDemo();
  refresh();
}
addEventListener("storage", (e) => {
  if (e.key === L.LS_DATA || e.key === L.LS_SETTINGS) reread();
});
addEventListener("pageshow", (e) => {
  if (e.persisted) reread();
});
const openData = () => {
  $("#dd-err").textContent = "";
  $("#sync-pw").value = L.getSecret() ?? "";
  $("#u").value = settings.units;
  $("#goal").value = settings.yearlyGoalKm;
  paintLink();
  openSheet("data");
};

$("#u").addEventListener("change", (e) => {
  settings.units = e.target.value;
  L.saveSettings(settings);
  refresh();
});
$("#goal").addEventListener("change", (e) => {
  const v = +e.target.value;
  if (v >= 100) {
    settings.yearlyGoalKm = v;
    L.saveSettings(settings);
    refresh();
  }
});
async function readFile(f) {
  const err = $("#dd-err");
  err.textContent = "";
  try {
    const text = await f.text();
    let next;
    if (/\.json$/i.test(f.name)) {
      let j;
      try {
        j = JSON.parse(text);
      } catch {
        throw new Error("That file isn’t valid JSON. Use the backup downloaded from Pulse.");
      }
      if (!Array.isArray(j.activities) || !j.activities.length)
        throw new Error("That file has no activities in it. Use the backup downloaded from Pulse.");
      if (ds.source !== "demo" && !confirm("Restore this backup? It replaces the data in this browser.")) return;
      next = {
        ...j,
        source: j.source === "demo" ? "csv" : j.source || "csv",
        updatedAt: j.updatedAt || new Date().toISOString(),
        daily: Array.isArray(j.daily) ? j.daily : [],
      };
    } else {
      const r = L.parseGarminCsv(text, settings.units);
      if (!r.activities.length) throw new Error("No activities with a date were found in that file.");
      const had = ds.source === "demo" ? { activities: [], daily: [] } : ds,
        key = (x) => `${x.start.slice(0, 16)}|${x.sport}`,
        seen = new Set(had.activities.map(key));
      /* An import only adds: health data, shoes and logged sessions stay. */
      next = {
        ...had,
        source: had.source === "garmin" ? "garmin" : "csv",
        updatedAt: new Date().toISOString(),
        activities: [...had.activities, ...r.activities.filter((x) => !seen.has(key(x)))].sort((x, y) => x.start.localeCompare(y.start)),
      };
    }
    const td = L.ymd(L.today());
    next.activities = next.activities
      .filter((a) => typeof a.start === "string" && /^\d{4}-\d\d-\d\d/.test(a.start) && a.start.slice(0, 10) <= td && L.SPORTS.includes(a.sport))
      .map((a) => ({ ...a, title: String(a.title || L.SPORT_LABEL[a.sport]) }));
    if (!next.activities.length) throw new Error("None of the activities in that file could be read.");
    keep(next);
    plan = [];
    closeSheet();
    refresh();
    goTo(M.today);
    say(`${L.fmtInt(ds.activities.length)} sessions loaded`);
  } catch (e) {
    err.textContent = e instanceof TypeError ? "That file couldn’t be read. Choose a Pulse backup or a Garmin Connect export." : e.message;
  }
}
$("#file").addEventListener("change", (e) => {
  if (e.target.files[0]) readFile(e.target.files[0]);
  e.target.value = "";
});
const drop = $("#drop");
["dragover", "dragleave", "drop"].forEach((t) =>
  drop.addEventListener(t, (e) => {
    e.preventDefault();
    drop.classList.toggle("over", t === "dragover");
    if (t === "drop" && e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]);
  }),
);
let toastT;
const say = (t) => {
  const e = $("#toast");
  e.textContent = t;
  e.classList.add("on");
  clearTimeout(toastT);
  toastT = setTimeout(() => e.classList.remove("on"), 3200);
};

/* ---------------- the sky ---------------- */
const canvas = $("#world"),
  sky = { off: 0, info: null, drag: null };
let W = null;
const shownAt = () => Date.now() + sky.off * 6e4,
  hm = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const MOONS = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
let skyKey = "";
function paintSky(force) {
  const t = shownAt(),
    key = Math.floor(t / 6e4) + "|" + Math.round(sky.off);
  if (key === skyKey && !force) return;
  skyKey = key;
  const s = SkyClock.sun(t),
    d = SkyClock.day(t),
    m = SkyClock.moon(t),
    live = Math.abs(sky.off) < 0.5,
    next = t < d.rise ? ["Sunrise", d.rise] : t < d.set ? ["Sunset", d.set] : ["Sunrise", d.rise + 864e5];
  $("#clock-t").textContent = hm(t);
  $("#clock-s").textContent = live ? `${next[0]} ${hm(next[1])}` : "Tap to set the time";
  $("#now").hidden = live;
  $("#clock-ic").innerHTML =
    s.alt > -0.8
      ? '<circle cx="12" cy="12" r="5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
      : '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.500 10.500Z" fill="currentColor"/>';
  if (PHONE) showStill(t);
  else {
    sky.info = W?.setTime(t);
    if (!W) flatSky(s.alt);
  }
  if (st.view !== "sky" && !force) return;
  const mins = Math.round((t - d.start) / 6e4),
    r = $("#hour");
  if (D.activeElement !== r || live) r.value = clamp(mins, 0, 1439);
  r.setAttribute("aria-valuetext", hm(t));
  $("#sky-h").textContent =
    `${hm(t)}, ${s.alt > 8 ? "sun up" : s.alt > -0.8 ? "low sun" : s.alt > -8 ? "twilight" : m.alt > 0 && m.lit > 0.1 ? "moonlit" : "starlit"}`;
  $("#sky-d").innerHTML = [
    ["Sunrise", hm(d.rise)],
    ["Sunset", hm(d.set)],
    ["Sun height", `${Math.round(s.alt)}°`],
    [MOONS[Math.round(m.phase * 8) % 8], `${Math.round(m.lit * 100)}% lit`],
  ]
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
    .join("");
  $("#arc").innerHTML = (() => {
    const w = 560,
      h = 120,
      mid = 74,
      X = (x) => (x / 1440) * w,
      Y = (a) => mid - a * (a > 0 ? 1.0 : 0.62);
    let p = "";
    for (let q = 0; q <= 1440; q += 20) p += `${q ? "L" : "M"}${X(q).toFixed(1)} ${Y(SkyClock.sun(d.start + q * 6e4).alt).toFixed(1)}`;
    return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><line x1="0" x2="${w}" y1="${mid}" y2="${mid}" stroke="#fff" stroke-opacity=".35"/><path d="${p}" fill="none" stroke="#FFD08A" stroke-width="3"/><circle cx="${X(clamp(mins, 0, 1440))}" cy="${Y(s.alt)}" r="10" fill="${s.alt > -0.8 ? "#FFE9C4" : "#AEB9DD"}"/></svg>`;
  })();
}
function flatSky(a) {
  const n = a > 7 ? "day" : a > -2 ? "gold" : a > -9 ? "dusk" : "night";
  if (D.body.dataset.still !== n) {
    D.body.dataset.still = n;
    D.body.style.background = `#1d2a3a url(/alps/still-${n}.jpg)`;
  }
}
function glide(to, dur = 1.6) {
  gsap.killTweensOf(sky);
  if (RM) {
    sky.off = to;
    paintSky();
    return;
  }
  gsap.to(sky, { off: to, duration: dur, ease: "power2.inOut", onUpdate: paintSky });
}
const toHour = (min) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return (d.getTime() + min * 6e4 - Date.now()) / 6e4;
};
$("#hour").addEventListener("input", (e) => {
  gsap.killTweensOf(sky);
  sky.off = toHour(+e.target.value);
  paintSky();
});
$("#hour").step = 1;
$("#now").addEventListener("click", (e) => {
  e.stopPropagation();
  $("#b-clock").focus();
  glide(0);
});
$$("[data-sky]").forEach((b) =>
  b.addEventListener("click", () => {
    const d = SkyClock.day(Date.now()),
      t = { now: null, rise: d.rise + 25 * 6e4, noon: d.noon, set: d.set - 25 * 6e4, dusk: d.set + 22 * 6e4, night: d.start + 22.5 * 36e5 }[
        b.dataset.sky
      ];
    glide(t === null ? 0 : (t - Date.now()) / 6e4);
  }),
);
/* Drag the sky: the hours follow your finger. */
canvas.addEventListener("pointerdown", (e) => {
  if (st.view !== "home" && st.view !== "sky") {
    closeSheet(true);
    return;
  }
  gsap.killTweensOf(sky);
  sky.drag = { x: e.clientX, o: sky.off, v: 0, lx: e.clientX };
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add("drag");
});
canvas.addEventListener("pointermove", (e) => {
  if (!sky.drag) return;
  const k = (13 * 60) / innerWidth;
  sky.drag.v = mix(sky.drag.v, (e.clientX - sky.drag.lx) * k, 0.4);
  sky.drag.lx = e.clientX;
  sky.off = clamp(sky.drag.o + (e.clientX - sky.drag.x) * k, -1440, 1440);
  paintSky();
});
const drop2 = () => {
  if (!sky.drag) return;
  const v = sky.drag.v;
  sky.drag = null;
  canvas.classList.remove("drag");
  if (Math.abs(sky.off) < 12) glide(0, 0.5);
  else if (!RM && Math.abs(v) > 2) gsap.to(sky, { off: clamp(sky.off + v * 14, -1440, 1440), duration: 1.1, ease: "power3.out", onUpdate: paintSky });
};
canvas.addEventListener("pointerup", drop2);
canvas.addEventListener("pointercancel", drop2);

/* ---------------- bubbles: soft bodies the glass follows ---------------- */
const ptr = { x: -999, y: -999, on: 0 };
addEventListener(
  "pointermove",
  (e) => {
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    ptr.on = e.pointerType === "mouse" ? 1 : 0;
  },
  { passive: true },
);
D.documentElement.addEventListener("pointerleave", () => {
  ptr.on = 0;
});
if (innerWidth <= 1240) $(".days").append($("#now"));
/* On small screens the menu sits at the bottom, where an open panel needs the room. Same query as in alps.css. */
const dock = matchMedia("(max-width: 680px), (max-width: 940px) and (min-height: 561px)");
const bub = $$("[data-glass]").map((el, i) => {
  const b = { el, i, a: 0, goal: 1, press: 0, s: 0, sv: 0, hold: false, home: el.closest("#home") !== null, tabs: el.id === "tabs" };
  el.addEventListener("pointerdown", () => {
    b.hold = true;
    b.sv -= 1.2;
  });
  const up = () => {
    if (b.hold) {
      b.hold = false;
      b.sv += 3.2;
    }
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointerleave", up);
  el.addEventListener("pointercancel", up);
  return b;
});
const shell = $("#shell"),
  box = { x: 0, y: 0, w: 0, h: 0, r: 38, a: 0 };
function stir(dt, t) {
  const out = [];
  for (const b of bub) {
    const show = b.home || (b.tabs && dock.matches) ? (st.view === "home" ? b.goal : 0) : b.goal;
    b.a += (show - b.a) * (RM ? 1 : 1 - Math.exp(-dt * (show ? 7 : 16)));
    if (b.a < 0.005) {
      if (!b.off) {
        b.off = true;
        b.el.style.visibility = "hidden";
      }
      continue;
    }
    if (b.off !== false) {
      b.off = false;
      b.el.style.visibility = "";
    }
    const goal = b.hold ? -0.55 : 0;
    for (let k = 0; k < 2; k++) {
      b.sv += ((goal - b.s) * 260 - b.sv * 13) * dt * 0.5;
      b.s += b.sv * dt * 0.5;
    }
    b.s = clamp(b.s, -1, 1);
    b.press += ((b.hold ? 1 : 0) - b.press) * (1 - Math.exp(-dt * 16));
    let hx = 0,
      hy = 0;
    if (b.box && ptr.on && !RM) {
      const dx = ptr.x - b.box.cx,
        dy = ptr.y - b.box.cy,
        inn = Math.abs(dx) < b.box.w / 2 + 14 && Math.abs(dy) < b.box.h / 2 + 14;
      if (inn) {
        hx = dx * 0.05;
        hy = dy * 0.08;
      }
    }
    b.hx = mix(b.hx || 0, hx, 1 - Math.exp(-dt * 9));
    b.hy = mix(b.hy || 0, hy, 1 - Math.exp(-dt * 9));
    const bob = RM ? 0 : Math.sin(t * 0.9 + b.i * 1.7) * 1.3,
      k = 0.72 + 0.28 * b.a,
      sx = k * (1 - b.s * 0.075),
      sy = k * (1 + b.s * 0.1);
    b.el.style.transform = RM ? "" : `translate3d(${b.hx.toFixed(2)}px,${(b.hy + bob).toFixed(2)}px,0) scale(${sx.toFixed(4)},${sy.toFixed(4)})`;
    b.el.style.opacity = b.a.toFixed(3);
    const r = b.el.getBoundingClientRect();
    b.box = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
    out.push({
      x: r.left,
      y: r.top,
      w: r.width,
      h: r.height,
      r: b.el.dataset.glass === "round" ? 999 : Math.min(34, r.height / 2),
      a: b.a,
      press: b.press,
      tint: 0,
    });
  }
  if (box.a > 0.004) out.unshift({ x: box.x, y: box.y, w: box.w, h: box.h, r: box.r, a: box.a, tint: 0.78, press: 0 });
  return out;
}
let last = 0,
  slow = 0,
  count = 0,
  go = { v: 0 },
  still = 0,
  sig = "",
  lite = false,
  gate = 0;
const hold = self.__keep;
function frame(ts) {
  requestAnimationFrame(frame);
  if (D.hidden || ts - last < 11) return;
  const raw = (ts - last) / 1000,
    dt = clamp(raw, 0.001, 0.05);
  last = ts;
  const list = stir(dt, ts / 1000);
  if (!W) return;
  W.look.px += ((ptr.on ? (ptr.x / innerWidth) * 2 - 1 : 0) - W.look.px) * (1 - Math.exp(-dt * 2.2));
  W.look.py += ((ptr.on ? (ptr.y / innerHeight) * 2 - 1 : 0) - W.look.py) * (1 - Math.exp(-dt * 2.2));
  if (RM) W.look.px = W.look.py = 0;
  W.ptr.x = ptr.x;
  W.ptr.y = ptr.y;
  W.ptr.z += (ptr.on - W.ptr.z) * (1 - Math.exp(-dt * 6));
  paintSky();
  /* Nothing moved and motion is off: keep the picture that is already there. */
  if (RM || lite) {
    const k =
      skyKey + go.v.toFixed(2) + (lite ? "" : list.map((b) => [b.x, b.y, b.w, b.h].map(Math.round) + b.a.toFixed(1))) + innerWidth + innerHeight;
    if (k === sig && still >= (lite ? 3 : self.__still || 12)) return;
    if (k !== sig) {
      sig = k;
      still = 0;
    }
    if (lite && ts - gate < 400) return;
    gate = ts;
    still++;
  }
  W.frame(RM || lite ? 40 : ts / 1000, lite ? [] : list, go.v);
  /* If this machine can't keep up, draw fewer pixels rather than fewer frames. */
  if (raw < 3 && !RM && !lite) {
    slow += raw;
    const n = slow > 3 && count > 5 ? count + 1 : 40;
    if (++count >= n) {
      const f = slow / count;
      if (f > 0.14 && !hold) {
        lite = true;
        D.body.classList.remove("lens");
        W.size(innerWidth, innerHeight, 0.6);
        gsap.killTweensOf(W.look);
        gsap.killTweensOf(sky);
        W.look.zoom = 0;
        sky.off = 0;
        go.v = 1;
        paintSky(true);
      } else if (f > 0.026 && W.quality > 0.45) W.size(innerWidth, innerHeight, Math.max(0.45, W.quality * (f > 0.05 ? 0.66 : 0.82)));
      slow = count = 0;
    }
  }
}

/* ---------------- a bubble opens into a panel ---------------- */
const SHEETS = ["ready", "trend", "form", "week", "race", "year", "journal", "fuel", "sky", "act", "log", "data", "pages"];
let opener = null,
  back = null,
  ro = null;
const sheetEl = (v) => $(`.sheet[data-s="${v}"]`),
  scroller = $("#scroll");
function target(v) {
  const w = innerWidth,
    h = innerHeight,
    s = small(),
    narrow = { sky: 460, log: 520, data: 520, act: 520, ready: 520, pages: 560 }[v],
    W0 = s ? w - 16 : Math.min(narrow || 680, w - 48),
    top = s ? 66 : 84,
    bot = s ? 8 : 24,
    e = sheetEl(v);
  e.style.width = W0 + "px";
  const H0 = Math.min(e.offsetHeight, h - top - bot);
  return { x: s ? 8 : w - W0 - 24, y: s ? h - H0 - bot : Math.max(top, (h + top - bot - H0) / 2), w: W0, h: H0 };
}
const lay = () => {
  shell.style.transform = `translate3d(${box.x}px,${box.y}px,0)`;
  shell.style.width = box.w + "px";
  shell.style.height = box.h + "px";
  shell.style.borderRadius = Math.min(box.r, box.h / 2) + "px";
};
function renderSheet(v) {
  (
    ({
      ready: renderReady,
      trend: renderTrend,
      form: () => {
        renderPlan();
        drawTrend($("#form-chart"), "load", 60);
        $("#form-h").textContent = `Form ${signed(M.tsb[st.idx]) || 0}, ${formWord(M.tsb[st.idx])}`;
      },
      week: renderBody,
      race: () => renderRace(false),
      year: renderYear,
      journal: () => {
        sportChips();
        renderCal();
        renderList();
        renderRecords();
      },
      fuel: () => {
        orderDishes();
        setDish(0, true);
        renderCity(store.get("city") || "madrid");
      },
      sky: () => paintSky(true),
    })[v] || (() => {})
  )();
}
/* On phones a panel is a sheet that slides up at its final size, so nothing is laid out again while it moves. */
let slide = null;
function slideShell(open, done) {
  slide?.cancel();
  const at = `translate3d(${box.x}px,${box.y}px,0)`,
    off = `translate3d(${box.x}px,${innerHeight + 20}px,0)`;
  if (RM) return done?.();
  slide = shell.animate(open ? [{ transform: off }, { transform: at }] : [{ transform: at }, { transform: off }], {
    duration: open ? 380 : 220,
    easing: open ? "cubic-bezier(.2,.8,.2,1)" : "cubic-bezier(.5,0,.8,.4)",
    fill: open ? "none" : "forwards",
  });
  slide.onfinish = () => {
    done?.();
    slide?.cancel();
    slide = null;
  };
}
function openSheet(v, from) {
  if (st.view === v) return;
  const first = st.view === "home",
    el = sheetEl(v);
  if (first) opener = from || D.activeElement;
  else if (["act"].includes(v)) back = st.view;
  st.view = v;
  D.body.dataset.view = v;
  $$(".sheet").forEach((s) => {
    s.hidden = s !== el;
  });
  shell.hidden = false;
  el.style.width = target(v).w + "px";
  renderSheet(v);
  scroller.scrollTop = 0;
  const t = target(v);
  gsap.killTweensOf(box);
  gsap.killTweensOf(el);
  if (first) {
    const r = (from || $("#b-ready")).getBoundingClientRect();
    Object.assign(box, { x: r.left, y: r.top, w: r.width, h: r.height, r: r.height / 2 });
  }
  const dur = RM ? 0 : 0.75;
  if (PHONE) {
    Object.assign(box, t, { r: 30, a: 1 });
    lay();
    if (first) slideShell(true);
  } else gsap.to(box, { ...t, r: small() ? 30 : 38, duration: dur, ease: "back.out(1.15)", onUpdate: lay });
  if (!PHONE) gsap.to(box, { a: 1, duration: RM ? 0 : 0.18 });
  if (RM) {
    Object.assign(box, t, { r: 38, a: 1 });
    lay();
  }
  if (!PHONE || !first) gsap.fromTo(
    el,
    { opacity: 0, y: RM ? 0 : 18 },
    { opacity: 1, y: 0, duration: RM ? 0 : 0.45, delay: RM ? 0 : first ? 0.18 : 0.05, ease: "power3.out", clearProps: "transform" },
  );
  if (W) gsap.to(W.look, { pan: small() ? 0 : 0.1, lift: small() ? -0.05 : 0, duration: RM ? 0 : 1.4, ease: "power3.inOut" });
  ro?.disconnect();
  ro = new ResizeObserver(() => {
    if (st.view !== v || gsap.isTweening(box)) return;
    const n = target(v);
    if (Math.abs(n.h - box.h) > 1 || Math.abs(n.w - box.w) > 1) gsap.to(box, { ...n, duration: RM ? 0 : 0.35, ease: "power3.out", onUpdate: lay });
  });
  setTimeout(() => ro.observe(el), 800);
  $("#close").hidden = false;
  if (!["act"].includes(v) && location.hash.slice(1) !== v) history.replaceState(null, "", "#" + v);
  setTimeout(() => {
    if (st.view === v) $("h2", el).focus({ preventScroll: true });
  }, 60);
}
function closeSheet(all) {
  if (st.view === "home") return;
  if (st.view === "act" && back && all !== true) {
    const b = back;
    back = null;
    st.view = "act";
    openSheet(b);
    return;
  }
  back = null;
  timerKeep();
  const from = opener?.isConnected ? opener : $("#b-ready");
  st.view = "home";
  D.body.dataset.view = "home";
  ro?.disconnect();
  history.replaceState(null, "", "#home");
  const o = from.closest("[data-glass]") || from,
    w = o.offsetWidth,
    h = o.offsetHeight,
    b = bub.find((x) => x.el === o),
    c = b?.box || { cx: innerWidth / 2, cy: innerHeight };
  gsap.killTweensOf(box);
  const done = () => {
    shell.hidden = true;
    box.a = 0;
  };
  if (PHONE) slideShell(false, done);
  else if (RM) done();
  else {
    gsap.to($$(".sheet"), { opacity: 0, duration: 0.14 });
    gsap.to(box, { x: c.cx - w / 2, y: c.cy - h / 2, w, h, r: h / 2, duration: 0.42, ease: "power3.inOut", onUpdate: lay });
    gsap.to(box, { a: 0, duration: 0.16, delay: 0.3, onComplete: done });
  }
  if (W) gsap.to(W.look, { pan: 0, lift: 0, duration: RM ? 0 : 1.2, ease: "power3.inOut" });
  setTimeout(() => from.focus({ preventScroll: true }), RM ? 0 : 60);
}
const timerKeep = () => {};
$("#close").addEventListener("click", () => closeSheet());
addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSheet();
  else if (st.view === "home" && !/INPUT|SELECT/.test(e.target.tagName)) {
    if (e.key === "ArrowLeft") goTo(st.idx - 1);
    if (e.key === "ArrowRight") goTo(st.idx + 1);
  }
});
$$("[data-open]").forEach((b) =>
  b.addEventListener("click", () => {
    const v = b.dataset.open;
    if (b.dataset.k) st.trend = b.dataset.k;
    if (v === st.view) {
      closeSheet();
      return;
    }
    if (v === "log") {
      opener = b;
      openLog();
    } else if (v === "data") {
      opener = b;
      openData();
    } else openSheet(v, b);
  }),
);
$("#b-last").addEventListener("click", () => openSheet("journal", $("#b-last")));
$("#trend-pick").innerHTML = ["hrv", "rhr", "sleep"].map((k) => `<button class="chip" data-k="${k}">${lensDef[k].label}</button>`).join("");
$$("#trend-pick button").forEach((b) =>
  b.addEventListener("click", () => {
    st.trend = b.dataset.k;
    renderTrend();
  }),
);
$("#ranges").innerHTML = [
  [30, "30D"],
  [90, "90D"],
  [180, "6M"],
  [365, "1Y"],
  [9999, "All"],
]
  .map(([r, t]) => `<button class="chip" data-r="${r}">${t}</button>`)
  .join("");
$$("#ranges button").forEach((b) =>
  b.addEventListener("click", () => {
    st.range = +b.dataset.r;
    renderTrend();
  }),
);
$("#prev").addEventListener("click", () => goTo(st.idx - 1));
$("#next").addEventListener("click", () => goTo(st.idx + 1));
$("#back").addEventListener("click", () => {
  goTo(M.today);
  $("#next").focus();
});
const route = () => {
  const h = location.hash.slice(1);
  if (SHEETS.includes(h) && h !== "act") {
    if (h === "log") openLog();
    else if (h === "data") openData();
    else {
      const b = $(`[data-open="${h}"]`) || (h === "journal" ? $("#b-last") : $("#b-ready"));
      openSheet(h, b);
    }
  } else closeSheet(true);
};
addEventListener("hashchange", route);

/* ---------------- put it together ---------------- */
function refresh() {
  const key = st.idx;
  build();
  st.idx = key < 0 ? M.today : clamp(key, 0, M.today + PLAN);
  paintDay();
  paintFixed();
  paintLink();
  if (st.view !== "home" && st.view !== "act" && st.view !== "data") renderSheet(st.view);
}
ds = L.loadData() ?? L.makeDemo();
refresh();
/* Once a sync password is saved, new Garmin data comes in whenever the page opens (at most every 30 minutes). */
{
  const s = L.getSecret();
  if (s && !(ds.source === "garmin" && Date.now() - new Date(ds.updatedAt).getTime() < 30 * 6e4)) sync(s, ds.source === "garmin" ? 14 : 180);
}
setInterval(paintLink, 6e4);
/* bubbles float up one after another */
bub.forEach((b, i) => {
  if (PHONE) return;
  if (RM) {
    b.a = 1;
    return;
  }
  b.goal = 0;
  setTimeout(
    () => {
      b.goal = 1;
      b.sv = 5;
    },
    120 + i * 55,
  );
});
if (!PHONE) requestAnimationFrame(frame);
paintSky(true);
setInterval(paintSky, 5000);
const coarse = matchMedia("(pointer: coarse)").matches;
if (PHONE) {
  addEventListener("resize", () => {
    if (st.view === "home") return;
    Object.assign(box, target(st.view));
    lay();
  });
} else import("./world")
  .then((w) => w.createWorld(canvas, { phone: coarse, debug: !!self.__debug }))
  .then((w) => {
    W = w;
    const fit = () => {
      w.size(innerWidth, innerHeight);
      if (st.view !== "home") {
        Object.assign(box, target(st.view));
        lay();
      }
      paintSky(true);
    };
    fit();
    let rz;
    addEventListener("resize", () => {
      clearTimeout(rz);
      rz = setTimeout(fit, 80);
    });
    D.body.classList.add("live", "lens");
    if (RM) {
      go.v = 1;
      return;
    }
    gsap.to(go, { v: 1, duration: 1.1, ease: "power2.out" });
    w.look.zoom = 0.9;
    gsap.to(w.look, { zoom: 0, duration: 4.2, ease: "power3.out" });
    sky.off = -150;
    paintSky();
    glide(0, 3.6);
  })
  .catch((e) => {
    console.warn("3D is not available, showing a flat sky", e);
    canvas.style.pointerEvents = "none";
    paintSky(true);
  });
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  W = null;
  D.body.classList.remove("live", "lens");
  paintSky(true);
});
if (SHEETS.includes(location.hash.slice(1))) setTimeout(route, RM ? 0 : 900);
self.__pulse = {
  st,
  sky,
  get M() {
    return M;
  },
  get W() {
    return W;
  },
  bub,
  goTo,
  openSheet,
  closeSheet,
  box,
};
