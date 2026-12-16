"use client";
import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { reduced } from "./widgets";

export const SHOE_COLORS = ["#f1b95f", "#79c4e8", "#d98983", "#70d4b5", "#d98983", "#f0eee9", "#2b2d36", "#ff6b3d"];

/** A drawn running shoe that wears with its kilometres: tread fades where you strike,
 *  the midsole compresses and creases, the upper dulls and the toe scuffs. */
export function ShoeArt({ km, limit, color = SHOE_COLORS[0], width = 260 }: { km: number; limit: number; color?: string; width?: number }) {
  const target = Math.max(0, Math.min(1.25, limit ? km / limit : 0));
  const [w, setW] = useState(reduced() ? target : 0);
  const st = useRef({ w: 0 });
  const play = () => {
    if (reduced()) { setW(target); return; }
    st.current.w = 0;
    gsap.to(st.current, { w: target, duration: 2.2, ease: "power2.inOut", onUpdate: () => setW(st.current.w) });
  };
  useEffect(() => { play(); return () => { gsap.killTweensOf(st.current); }; }, [target]); // eslint-disable-line react-hooks/exhaustive-deps

  const m = 1 - Math.min(0.26, w * 0.24); // midsole stack left after compression
  const dull = Math.min(55, w * 45); // % of grey mixed into the upper
  const upper = `color-mix(in oklab, ${color} ${100 - dull}%, #6b6b74)`;
  const retire = w >= 1;
  // the midsole's bottom edge sits below its top edge (y≈80) by a stack that shrinks as it compresses
  const B = (y: number) => 80 + (y - 80) * m;
  const midsole = `M20 76 C13 86 ${16} ${B(100)} 30 ${B(108)} L60 ${B(112)} H182 C212 ${B(112)} 236 ${B(104)} 248 ${B(92)} C250 88 246 84 238 84 L120 84 C80 82 50 78 20 76 Z`;
  const upperPath = "M20 76 C12 66 12 50 26 42 C34 38 44 40 52 46 C58 40 62 30 72 28 C80 27 84 32 88 36 L150 56 C190 66 224 64 238 76 C242 80 240 84 236 84 L120 84 C80 82 50 78 20 76 Z";
  const lugs = Array.from({ length: 14 }, (_, i) => {
    const x = 34 + i * 14.5;
    const zone = i < 4 ? 1.3 : i > 9 ? 1.5 : 0.45; // heel and forefoot wear first
    const left = Math.max(0, 1 - w * zone);
    const lift = i > 10 ? (i - 10) * 3.2 : 0; // follow the toe rocker
    return { x, y: B(112) + 1 - lift * m, h: 4 * left, o: 0.25 + 0.75 * left };
  });
  const creases = w > 0.3 ? Math.min(6, Math.floor((w - 0.3) / 0.1) + 1) : 0;
  return (
    <div className="shoe-art" style={{ width }}>
      <svg viewBox="0 0 260 130" role="img" aria-label={`Shoe at ${Math.round(km)} km of ${limit} km, ${retire ? "past its distance limit" : `${Math.round(target * 100)}% worn`}`}>
        <defs>
          <linearGradient id="sa-up" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".28" /><stop offset=".6" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".25" /></linearGradient>
          <linearGradient id="sa-mid" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f4f3ee" /><stop offset="1" stopColor="#d9d7cf" /></linearGradient>
        </defs>
        <ellipse cx="132" cy="122" rx="112" ry="5" fill="#000" opacity=".45" />
        {/* outsole rubber, heel and forefoot pods, with lugs */}
        <path d={`M32 ${B(108) + 1} Q40 ${B(113) + 1} 62 ${B(113) + 1} H96`} stroke="#1a1b21" strokeWidth="4" fill="none" strokeLinecap="round" />
        <path d={`M120 ${B(113) + 1} H182 C210 ${B(113) + 1} 234 ${B(105) + 1} 246 ${B(93) + 1}`} stroke="#1a1b21" strokeWidth="4" fill="none" strokeLinecap="round" />
        {lugs.map((l, i) => (i === 5 || i === 6 ? null : <rect key={i} x={l.x} y={l.y} width="7" height={l.h} rx="1.5" fill="#34363f" opacity={l.o} />))}
        {/* midsole: thick, rockered, with a sculpted sidewall */}
        <path d={midsole} fill="url(#sa-mid)" />
        <path d={`M30 ${B(96)} C70 ${B(104)} 150 ${B(104)} 236 ${B(90)}`} stroke="#c9c6bc" strokeWidth="1.6" fill="none" />
        <path d={`M24 ${B(88)} C26 ${B(94)} 30 ${B(98)} 36 ${B(100)}`} stroke="#c9c6bc" strokeWidth="1.2" fill="none" />
        {Array.from({ length: creases }, (_, i) => <path key={i} d={`M${70 + i * 22} ${B(86)} q3 ${(B(100) - B(86)) * 0.5} -1 ${B(100) - B(86)}`} stroke="#a9a69c" strokeWidth="1.2" fill="none" />)}
        {/* upper: engineered mesh, toe box, collar, tongue and heel tab */}
        <path d={upperPath} fill={upper} style={{ transition: "fill .3s" }} />
        <path d={upperPath} fill="url(#sa-up)" />
        <path d="M14 46 L18 34 L26 36 L24 46z" fill="#1f2028" opacity=".85" />
        <path d="M26 44 C36 42 46 44 52 48" stroke="#000" strokeOpacity=".3" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M64 30 C66 26 74 24 80 28" stroke="#000" strokeOpacity=".25" strokeWidth="2" fill="none" />
        {/* a plain sweeping overlay band (no brand marks) */}
        <path d="M60 80 C78 70 92 56 104 44 L114 48 C104 60 92 74 78 82z" fill="#fff" fillOpacity=".22" />
        <path d="M150 82 C170 74 196 70 230 76" stroke="#fff" strokeOpacity=".2" strokeWidth="5" fill="none" strokeLinecap="round" />
        {/* laces and eyelets */}
        {Array.from({ length: 6 }, (_, i) => { const x = 92 + i * 10.5, y = 38 + i * 3.4; return (
          <g key={i}><circle cx={x} cy={y + 6} r="1.6" fill="#1f2028" opacity=".7" /><path d={`M${x - 3} ${y + 1} l9 6`} stroke="#f0eee9" strokeWidth="2.2" strokeLinecap="round" /></g>
        ); })}
        {/* toe scuff */}
        {w > 0.55 && <path d="M226 72 q10 4 13 11" stroke="#2a2b33" strokeOpacity={Math.min(0.8, (w - 0.55) * 2)} strokeWidth="4" strokeLinecap="round" fill="none" />}
        {retire && <path d={upperPath} fill="none" stroke="#ff6b5a" strokeWidth="2" style={{ filter: "drop-shadow(0 0 8px #ff6b5a)" }} />}
      </svg>
      <div className="shoe-art-foot">
        <span className="mono num">{Math.round(w * limit)} km</span>
        <button className="shoe-replay" onClick={play} aria-label="Replay the wear">Replay</button>
      </div>
    </div>
  );
}
