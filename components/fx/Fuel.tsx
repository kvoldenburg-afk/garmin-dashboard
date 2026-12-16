"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { gsap } from "gsap";
import { AnimatePresence, motion } from "motion/react";
import { CITIES, dayIndex, FUEL_FOR_LABEL, mapsUrl, pickRecipe, RECIPES, SPOTS, WILDCARDS } from "@/lib/fuel";
import type { City, FuelFor, Recipe } from "@/lib/fuel";
import { FoodArt } from "./FoodArt";
import { reduced, SpringPicker } from "./widgets";

/* ---------------- a 20-minute cooking timer ---------------- */
function Timer({ minutes }: { minutes: number }) {
  const total = minutes * 60;
  const [left, setLeft] = useState(total);
  const [run, setRun] = useState(false);
  useEffect(() => {
    if (!run) return;
    const id = setInterval(() => setLeft((l) => { if (l <= 1) { setRun(false); return 0; } return l - 1; }), 1000);
    return () => clearInterval(id);
  }, [run]);
  const C = 2 * Math.PI * 44, pct = 1 - left / total;
  return (
    <div className="ft">
      <svg viewBox="0 0 100 100" width="104" height="104" aria-hidden="true">
        <circle cx="50" cy="50" r="44" fill="none" stroke="#1c1f29" strokeWidth="7" />
        <circle cx="50" cy="50" r="44" fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 50 50)" style={{ transition: "stroke-dashoffset 1s linear", filter: "drop-shadow(0 0 6px rgba(237,184,106,.5))" }} />
      </svg>
      <div className="ft-c num" role="timer" aria-live="off">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</div>
      <div className="ft-b">
        <button className="btn primary sm" onClick={() => setRun(!run)} disabled={left === 0}>{run ? "Pause" : left < total ? "Resume" : "Start"}</button>
        {left < total && <button className="btn ghost sm" onClick={() => { setRun(false); setLeft(total); }}>Reset</button>}
      </div>
      {left === 0 && <div className="ft-done" role="status">Time. Plate it up.</div>}
    </div>
  );
}

/* ---------------- recipe sheet ---------------- */
function RecipeSheet({ r, onClose }: { r: Recipe; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  return (
    <motion.div className="fu-scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="fu-sheet" role="dialog" aria-modal="true" aria-labelledby="fu-sheet-h" onClick={(e) => e.stopPropagation()}
        initial={{ y: 60, opacity: 0, scale: 0.97 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: "spring", stiffness: 320, damping: 30 }}>
        <button className="fu-x" onClick={onClose} aria-label="Close" autoFocus>✕</button>
        <div className="fu-sheet-top">
          <FoodArt art={r.art} size={220} />
          <div>
            <div className="muted small">{r.minutes} minutes, {r.for.map((f) => FUEL_FOR_LABEL[f].toLowerCase()).join(", ")}</div>
            <h2 id="fu-sheet-h" className="fu-h">{r.name}</h2>
            <p className="fu-why">{r.why}</p>
            <div className="fu-macros"><span><b className="num">{r.kcal}</b>kcal</span><span><b className="num">{r.carbs} g</b>carbs</span><span><b className="num">{r.protein} g</b>protein</span></div>
            <div className="note">Rough estimates per serving.</div>
          </div>
        </div>
        <div className="fu-cols">
          <div><h3 className="fu-sub">You need</h3><ul className="fu-list">{r.ingredients.map((x) => <li key={x}>{x}</li>)}</ul></div>
          <div><h3 className="fu-sub">Steps</h3><ol className="fu-list">{r.steps.map((x) => <li key={x}>{x}</li>)}</ol></div>
          <div><h3 className="fu-sub">Timer</h3><Timer minutes={r.minutes} /></div>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ---------------- wildcard: a card that flips, then opens its recipe ---------------- */
function Wildcard({ onRecipe }: { onRecipe: (r: Recipe) => void }) {
  const card = WILDCARDS[dayIndex() % WILDCARDS.length];
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const flip = (v: boolean) => {
    setOpen(v);
    if (ref.current) gsap.to(ref.current.querySelector(".wc-inner"), { rotationY: v ? 180 : 0, duration: reduced() ? 0 : 0.9, ease: "expo.inOut" });
  };
  return (
    <div ref={ref} className="wc">
      <div className="wc-inner">
        <button className="wc-face wc-front" onClick={() => flip(true)} aria-hidden={open} tabIndex={open ? -1 : 0} aria-label="Reveal today's wildcard">
          <div className="wc-q" aria-hidden="true">?</div>
          <div className="wc-t">Today&apos;s wildcard</div>
          <div className="muted small">Something you wouldn&apos;t expect. Tap to reveal.</div>
        </button>
        <div className="wc-face wc-back" aria-hidden={!open}>
          {open && <FoodArt art={card.art} size={160} />}
          <div className="wc-name">{card.name}</div>
          <div className="wc-why">{card.why}</div>
          <div className="wc-acts">
            <button className="btn primary sm" onClick={() => onRecipe(card)} tabIndex={open ? 0 : -1}>See the recipe, {card.minutes} min</button>
            <button className="btn ghost sm" onClick={() => flip(false)} tabIndex={open ? 0 : -1}>Flip back</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- a restaurant: opens in place, the map is a choice ---------------- */
function SpotRow({ s, open, onToggle }: { s: (typeof SPOTS)[City][number]; open: boolean; onToggle: () => void }) {
  return (
    <motion.div layout className={`fu-spot ${open ? "open" : ""}`} transition={{ type: "spring", stiffness: 380, damping: 34 }}>
      <button className="fu-spot-head" onClick={onToggle} aria-expanded={open}>
        <FoodArt art={s.art} size={open ? 130 : 96} animate={open} />
        <div className="fu-spot-t">
          <div className="fu-spot-n">{s.name}</div>
          <div className="muted small">{s.kind}, {s.area}</div>
          <div className="fu-spot-try"><span className="muted">Try:</span> {s.try}</div>
        </div>
        <span className="fu-chev" aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="fu-spot-more" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25 }}>
            <p className="small secondary">{s.why}</p>
            <a className="btn primary sm" href={mapsUrl(s.query)} target="_blank" rel="noreferrer">Open in Google Maps ↗</a>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/* ---------------- the Fuel screen ---------------- */
export function Fuel({ fuel }: { fuel: FuelFor }) {
  const [open, setOpen] = useState<Recipe | null>(null);
  const [city, setCity] = useState<City>("madrid");
  const [spot, setSpot] = useState<string | null>(null);
  const tonight = useMemo(() => pickRecipe(fuel, dayIndex()), [fuel]);
  const rail = useRef<HTMLDivElement>(null);
  const others = RECIPES.filter((r) => r.id !== tonight.id);
  return (
    <div className="stack fu">
      <div className="greet"><h1>Fuel</h1><div className="muted">Quick meals for your training, and places to eat well</div></div>

      <section className="card fu-hero" aria-labelledby="fu-tonight">
        <div className="fu-hero-art"><FoodArt art={tonight.art} size={300} /></div>
        <div className="fu-hero-txt">
          <div className="fu-kicker">Tonight, {FUEL_FOR_LABEL[fuel].toLowerCase()}</div>
          <h2 id="fu-tonight" className="fu-big">{tonight.name}</h2>
          <p className="fu-why">{tonight.why}</p>
          <div className="fu-macros"><span><b className="num">{tonight.minutes}</b>min</span><span><b className="num">{tonight.carbs} g</b>carbs</span><span><b className="num">{tonight.protein} g</b>protein</span></div>
          <button className="btn primary" onClick={() => setOpen(tonight)} style={{ marginTop: 16 }}>Cook it, with a timer</button>
        </div>
      </section>

      <section aria-labelledby="fu-quick">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <h2 id="fu-quick" className="fu-sec">20-minute meals</h2>
          <div className="fu-arrows">
            <button className="btn icon-btn" aria-label="Scroll back" onClick={() => rail.current?.scrollBy({ left: -320, behavior: "smooth" })}>‹</button>
            <button className="btn icon-btn" aria-label="Scroll on" onClick={() => rail.current?.scrollBy({ left: 320, behavior: "smooth" })}>›</button>
          </div>
        </div>
        <div className="fu-rail" ref={rail}>
          {others.map((r) => (
            <motion.button key={r.id} className="card fu-rc" onClick={() => setOpen(r)} whileHover={{ y: -4 }} whileTap={{ scale: 0.97 }} transition={{ type: "spring", stiffness: 400, damping: 28 }}>
              <FoodArt art={r.art} size={220} />
              <div className="fu-rc-n">{r.name}</div>
              <div className="muted small">{r.minutes} min, {r.protein} g protein, {FUEL_FOR_LABEL[r.for[0]].toLowerCase()}</div>
            </motion.button>
          ))}
        </div>
      </section>

      <div className="grid">
        <div className="span-4 fu-wc-wrap"><Wildcard onRecipe={setOpen} /></div>
        <section className="card span-8" aria-labelledby="fu-spots">
          <div className="card-head">
            <h2 id="fu-spots">Where to eat well</h2>
            <SpringPicker id="city" label="City" options={CITIES} value={city} onChange={(c) => { setCity(c); setSpot(null); }} />
          </div>
          <AnimatePresence mode="wait">
            <motion.ul key={city} className="fu-spots" initial="h" animate="s" exit="x" variants={{ h: {}, s: { transition: { staggerChildren: 0.06 } }, x: { opacity: 0, transition: { duration: 0.15 } } }}>
              {SPOTS[city].map((s) => (
                <motion.li key={s.name} variants={{ h: { opacity: 0, y: 16 }, s: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 320, damping: 28 } } }}>
                  <SpotRow s={s} open={spot === s.name} onToggle={() => setSpot(spot === s.name ? null : s.name)} />
                </motion.li>
              ))}
            </motion.ul>
          </AnimatePresence>
          <div className="note" style={{ marginTop: 10 }}>Suggestions, not guarantees: places checked to exist in December 2026. Menus change, so check before you go.</div>
        </section>
      </div>

      {typeof document !== "undefined" && createPortal(<AnimatePresence>{open && <RecipeSheet r={open} onClose={() => setOpen(null)} />}</AnimatePresence>, document.body)}
    </div>
  );
}
