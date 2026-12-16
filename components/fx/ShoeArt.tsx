"use client";
import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { reduced } from "./widgets";

export const SHOE_COLORS = ["#edb86a", "#7cc6ee", "#e8958f", "#6fd3b5", "#b7a4f5", "#f2f0ea", "#2b2d36", "#ff6b3d"];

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

  const mid = 1 - Math.min(0.24, w * 0.22); // midsole height factor
  const dull = Math.min(55, w * 45); // % of grey mixed into the upper
  const lugs = Array.from({ length: 13 }, (_, i) => {
    const x = 46 + i * 13.5;
    const zone = i < 4 ? 1.2 : i > 9 ? 1.4 : 0.5; // heel and forefoot wear first
    const left = Math.max(0, 1 - w * zone);
    return { x, h: 5 * left, o: 0.25 + 0.75 * left };
  });
  const creases = w > 0.3 ? Math.min(5, Math.floor((w - 0.3) / 0.12) + 1) : 0;
  const retire = w >= 1;
  const upper = `color-mix(in oklab, ${color} ${100 - dull}%, #6b6b74)`;
  const midY = 82, midH = 18 * mid;
  return (
    <div className="shoe-art" style={{ width }}>
      <svg viewBox="0 0 260 130" role="img" aria-label={`Shoe at ${Math.round(km)} km of ${limit} km, ${retire ? "past its distance limit" : `${Math.round(target * 100)}% worn`}`}>
        <defs>
          <linearGradient id="sa-up" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".25" /><stop offset="1" stopColor="#000" stopOpacity=".2" /></linearGradient>
        </defs>
        <ellipse cx="130" cy="120" rx="110" ry="6" fill="#000" opacity=".4" />
        {/* outsole and tread */}
        <path d={`M28 ${midY + midH} Q24 ${midY + midH + 10} 40 ${midY + midH + 10} H222 Q244 ${midY + midH + 8} 240 ${midY + midH - 2}z`} fill="#1a1b21" />
        {lugs.map((l, i) => <rect key={i} x={l.x} y={midY + midH + 9} width="8" height={l.h} rx="1.5" fill="#3a3c46" opacity={l.o} />)}
        {/* midsole */}
        <path d={`M24 ${midY} Q20 ${midY + midH} 36 ${midY + midH} H226 Q246 ${midY + midH} 244 ${midY + midH * 0.3} L238 ${midY}z`} fill="#ecebe6" />
        <path d={`M30 ${midY + midH * 0.55} H232`} stroke="#d4d2ca" strokeWidth="1.5" />
        {Array.from({ length: creases }, (_, i) => <path key={i} d={`M${70 + i * 26} ${midY + 3} q4 ${midH * 0.4} -2 ${midH * 0.8}`} stroke="#b9b6ac" strokeWidth="1.3" fill="none" />)}
        {/* upper */}
        <path d={`M30 ${midY} Q22 60 40 44 Q56 30 86 34 L118 22 Q140 16 158 30 Q182 48 214 58 Q244 66 238 ${midY}z`} fill={upper} style={{ transition: "fill .3s" }} />
        <path d={`M30 ${midY} Q22 60 40 44 Q56 30 86 34 L118 22 Q140 16 158 30 Q182 48 214 58 Q244 66 238 ${midY}z`} fill="url(#sa-up)" />
        <path d="M96 36 Q120 52 150 46" stroke="#000" strokeOpacity=".25" strokeWidth="2" fill="none" />
        {[0, 1, 2, 3].map((i) => <path key={i} d={`M${120 + i * 10} ${30 + i * 5} l10 4`} stroke="#f2f0ea" strokeOpacity=".8" strokeWidth="2.2" strokeLinecap="round" />)}
        <path d="M44 70 Q90 58 150 66 Q190 70 226 72" stroke="#fff" strokeOpacity=".35" strokeWidth="3" fill="none" strokeLinecap="round" />
        {/* toe scuff */}
        {w > 0.55 && <path d={`M226 ${midY - 10} q10 4 12 10`} stroke="#2a2b33" strokeOpacity={Math.min(0.8, (w - 0.55) * 2)} strokeWidth="4" strokeLinecap="round" fill="none" />}
        {retire && <path d={`M30 ${midY} Q22 60 40 44 Q56 30 86 34 L118 22 Q140 16 158 30 Q182 48 214 58 Q244 66 238 ${midY}`} fill="none" stroke="#ff6b5a" strokeWidth="2" style={{ filter: "drop-shadow(0 0 8px #ff6b5a)" }} />}
      </svg>
      <div className="shoe-art-foot">
        <span className="mono num">{Math.round(w * limit)} km</span>
        <button className="shoe-replay" onClick={play} aria-label="Replay the wear">Replay</button>
      </div>
    </div>
  );
}
