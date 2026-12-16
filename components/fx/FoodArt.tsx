"use client";
import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import type { Art, Part } from "@/lib/fuel";

/* The illustration kit: one base and a list of parts makes any dish.
   Everything is drawn in a 200 × 160 box; parts sit in the base's "well". */

type Well = { cx: number; cy: number; rx: number; ry: number };
const FILLS: Partial<Record<Part, string>> = {
  rice: "#efeae0", noodles: "#e9c98a", quinoa: "#d9c39a", acai: "#5a2a5e", hummus: "#d8bf8f", potato: "#e0b25a", lentils: "#7a4f2e", oats: "#d9c39a", yoghurt: "#f3efe6",
};
const BASE_PARTS: Part[] = ["rice", "noodles", "quinoa", "acai", "hummus", "lentils"];
const rnd = (seed: number) => { let s = seed; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); };

function part(p: Part, x: number, y: number, k: number, key: string) {
  const r = rnd(x * 13 + y * 7 + k);
  const dots = (n: number, col: string, rr: number, spread = 12) => Array.from({ length: n }, (_, i) => <circle key={i} cx={x + (r() - 0.5) * spread * 2} cy={y + (r() - 0.5) * spread} r={rr} fill={col} />);
  switch (p) {
    case "chicken": return <g key={key}>{[0, 1, 2].map((i) => <g key={i} transform={`translate(${x - 14 + i * 10} ${y - 4 + i * 2}) rotate(-12)`}><rect width="11" height="18" rx="4" fill="#d8a25e" /><path d="M2 5h7M2 10h7M2 15h7" stroke="#9b6534" strokeWidth="1.2" /></g>)}</g>;
    case "salmon": return <g key={key}>{[0, 1].map((i) => <g key={i} transform={`translate(${x - 12 + i * 12} ${y - 6}) rotate(${-8 + i * 8})`}><rect width="12" height="16" rx="3" fill="#f08a62" /><path d="M2 4l8 3M2 9l8 3" stroke="#fde2d6" strokeWidth="1.3" /></g>)}</g>;
    case "tofu": return <g key={key}>{[[-8, -3], [3, -5], [-2, 4], [9, 3]].map(([dx, dy], i) => <rect key={i} x={x + dx} y={y + dy} width="8" height="7" rx="1.5" fill="#efd9a8" stroke="#c9a96a" strokeWidth=".8" />)}</g>;
    case "beef": return <g key={key}>{[0, 1, 2].map((i) => <path key={i} d={`M${x - 14 + i * 9} ${y + 4} q4 -10 9 -2`} stroke="#7a3a22" strokeWidth="5" strokeLinecap="round" fill="none" />)}</g>;
    case "fish": return <g key={key}>{[0, 1].map((i) => <g key={i} transform={`translate(${x - 18} ${y - 6 + i * 9})`}><path d="M0 4 Q14 -2 30 4 Q14 10 0 4z" fill="#a9b6c2" /><path d="M30 4 l6 -4 v8z" fill="#8c9aa8" /><path d="M6 4h18" stroke="#e6edf2" strokeWidth="1" /></g>)}</g>;
    case "egg": return <g key={key}><ellipse cx={x} cy={y} rx="11" ry="8" fill="#fbf8f1" /><circle cx={x} cy={y} r="4.5" fill="#f2b33a" /></g>;
    case "greens": return <g key={key}>{[0, 1, 2, 3].map((i) => <path key={i} d={`M${x - 12 + i * 7} ${y + 5} q3 -14 9 -4 q-3 8 -9 4z`} fill={i % 2 ? "#5e9a46" : "#77b55a"} />)}</g>;
    case "avocado": return <g key={key}>{[0, 1, 2].map((i) => <g key={i} transform={`translate(${x - 12 + i * 9} ${y - 5}) rotate(${-15 + i * 10})`}><path d="M0 10 Q5 -4 10 10 Q5 15 0 10z" fill="#bcd77a" stroke="#4f7a2e" strokeWidth="1.4" /></g>)}</g>;
    case "chickpeas": return <g key={key}>{dots(7, "#e2c287", 2.8)}</g>;
    case "tomato": return <g key={key}>{[[-7, 0], [5, -3], [2, 5]].map(([dx, dy], i) => <g key={i}><circle cx={x + dx} cy={y + dy} r="5" fill="#e4553f" /><circle cx={x + dx - 1.5} cy={y + dy - 1.5} r="1.3" fill="#f7a08f" /></g>)}</g>;
    case "cucumber": return <g key={key}>{[-8, 1, 10].map((dx, i) => <g key={i}><ellipse cx={x + dx} cy={y + (i % 2) * 3} rx="5.5" ry="4" fill="#cfe6a8" stroke="#4f7a2e" strokeWidth="1.2" /></g>)}</g>;
    case "carrot": return <g key={key}>{[0, 1, 2].map((i) => <path key={i} d={`M${x - 12} ${y - 4 + i * 4} q12 -6 24 0`} stroke="#ef8a2e" strokeWidth="2.6" fill="none" strokeLinecap="round" />)}</g>;
    case "corn": return <g key={key}>{dots(9, "#f3c63c", 2)}</g>;
    case "edamame": return <g key={key}>{dots(7, "#7cbf5a", 2.6)}</g>;
    case "berries": return <g key={key}>{dots(4, "#c2335a", 3.4, 10)}{dots(4, "#46377a", 3, 10)}</g>;
    case "banana": return <g key={key}>{[-9, 0, 9].map((dx, i) => <g key={i}><circle cx={x + dx} cy={y + (i % 2) * 2} r="5" fill="#f6e7a8" /><circle cx={x + dx} cy={y + (i % 2) * 2} r="1.4" fill="#d9c67a" /></g>)}</g>;
    case "pepper": return <g key={key}>{[0, 1, 2].map((i) => <path key={i} d={`M${x - 10 + i * 7} ${y + 6} q2 -10 6 -12`} stroke={i === 1 ? "#f2b33a" : "#d9442f"} strokeWidth="3.4" fill="none" strokeLinecap="round" />)}</g>;
    case "kimchi": return <g key={key}>{[0, 1, 2, 3].map((i) => <path key={i} d={`M${x - 12 + i * 7} ${y} l5 -5 l4 6z`} fill={i % 2 ? "#d9532f" : "#e8743c"} />)}</g>;
    case "chocolate": return <g key={key}>{[[-8, -3], [4, -4], [-2, 5]].map(([dx, dy], i) => <rect key={i} x={x + dx} y={y + dy} width="9" height="7" fill="#4a2a1c" stroke="#6b3d26" strokeWidth=".8" transform={`rotate(${i * 12} ${x + dx} ${y + dy})`} />)}</g>;
    case "falafel": return <g key={key}>{[[-8, 0], [4, -3], [2, 6]].map(([dx, dy], i) => <g key={i}><circle cx={x + dx} cy={y + dy} r="5.5" fill="#8a5a2b" /><circle cx={x + dx - 2} cy={y + dy - 2} r="1.2" fill="#b58149" /></g>)}</g>;
    case "pancakes": return <g key={key}>{[0, 1, 2].map((i) => <ellipse key={i} cx={x} cy={y + 6 - i * 5} rx="26" ry="8" fill={i === 2 ? "#e3b56a" : "#d39c4f"} stroke="#b07a35" strokeWidth=".8" />)}</g>;
    case "potato": return <g key={key}>{[[-9, 0], [3, -3], [8, 5], [-3, 6]].map(([dx, dy], i) => <rect key={i} x={x + dx} y={y + dy} width="9" height="8" rx="3" fill="#e0b25a" stroke="#b8862e" strokeWidth=".8" />)}</g>;
    case "yoghurt": return <path key={key} d={`M${x - 14} ${y} q7 -8 14 0 q7 8 14 0`} stroke="#fbf8f1" strokeWidth="5" fill="none" strokeLinecap="round" />;
    case "oats": return <g key={key}>{dots(10, "#cdb07c", 1.6)}</g>;
    case "lentils": return <g key={key}>{dots(10, "#7a4f2e", 1.8)}</g>;
    case "hummus": return <path key={key} d={`M${x - 14} ${y} a14 7 0 1 0 28 0 a10 5 0 1 0 -20 0`} stroke="#bf9f6a" strokeWidth="1.5" fill="#e6cc98" />;
    case "rice": case "quinoa": case "noodles": case "acai": return null;
    default: return null;
  }
}

/** Texture for parts that fill the well. */
function fill(p: Part, w: Well) {
  const col = FILLS[p] ?? "#ddd";
  const r = rnd(w.cx + w.cy);
  return (
    <g>
      <ellipse cx={w.cx} cy={w.cy} rx={w.rx} ry={w.ry} fill={col} />
      {p === "rice" && Array.from({ length: 40 }, (_, i) => <ellipse key={i} cx={w.cx + (r() - 0.5) * w.rx * 1.8} cy={w.cy + (r() - 0.5) * w.ry * 1.6} rx="2.2" ry="1.1" fill="#ffffff" opacity=".9" />)}
      {p === "noodles" && [0, 1, 2, 3].map((i) => <path key={i} d={`M${w.cx - w.rx + 8} ${w.cy - 6 + i * 4} q15 -6 30 0 t30 0 t30 0 t30 0`} stroke="#d4ad66" strokeWidth="2" fill="none" />)}
      {p === "quinoa" && Array.from({ length: 50 }, (_, i) => <circle key={i} cx={w.cx + (r() - 0.5) * w.rx * 1.8} cy={w.cy + (r() - 0.5) * w.ry * 1.6} r="1.2" fill="#b99a64" />)}
      {p === "lentils" && Array.from({ length: 50 }, (_, i) => <circle key={i} cx={w.cx + (r() - 0.5) * w.rx * 1.8} cy={w.cy + (r() - 0.5) * w.ry * 1.6} r="1.5" fill="#5e3a1f" />)}
      {p === "acai" && <ellipse cx={w.cx - 10} cy={w.cy - 3} rx={w.rx * 0.5} ry={w.ry * 0.4} fill="#7a3d7e" opacity=".6" />}
    </g>
  );
}

export function FoodArt({ art, size = 200, animate = true, className }: { art: Art; size?: number; animate?: boolean; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const key = art.base + art.parts.join(",");
  useEffect(() => {
    const el = ref.current;
    if (!el || !animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.from(".fa-part", { y: -26, opacity: 0, duration: 0.7, stagger: 0.07, ease: "back.out(1.8)" });
      gsap.from(".fa-fill", { scaleY: 0.2, opacity: 0, transformOrigin: "50% 100%", duration: 0.6, ease: "power3.out" });
      const s = el.querySelector<SVGPathElement>(".fa-sauce");
      if (s) { const L = s.getTotalLength(); gsap.fromTo(s, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: 0.9, delay: 0.5, ease: "power2.inOut" }); }
    }, el);
    return () => ctx.revert();
  }, [key, animate]);

  const { base, parts } = art;
  const well: Well = base === "plate" ? { cx: 100, cy: 92, rx: 70, ry: 22 } : base === "toast" ? { cx: 100, cy: 86, rx: 50, ry: 18 }
    : base === "glass" ? { cx: 100, cy: 52, rx: 30, ry: 8 } : base === "pan" ? { cx: 96, cy: 86, rx: 62, ry: 18 } : base === "pot" ? { cx: 100, cy: 64, rx: 56, ry: 14 } : { cx: 100, cy: 70, rx: 64, ry: 17 };
  const fillPart = parts.find((p) => BASE_PARTS.includes(p));
  const tops = parts.filter((p) => p !== fillPart && p !== "sesame" && p !== "herbs");
  const n = Math.max(1, tops.length);
  const spots = tops.map((_, i) => {
    if (base === "glass") return [100, 52] as const;
    if (n === 1) return [well.cx, well.cy] as const;
    const a = Math.PI + (i / n) * Math.PI * 2 + 0.4;
    return [well.cx + Math.cos(a) * well.rx * 0.55, well.cy + Math.sin(a) * well.ry * 0.5] as const;
  });
  // draw back (smaller y) first so nearer parts overlap farther ones
  const order = tops.map((p, i) => ({ p, i, y: spots[i][1] })).sort((a, b) => a.y - b.y);
  const sr = rnd(7);
  return (
    <svg ref={ref} viewBox="0 0 200 160" width={size} height={size * 0.8} className={className} aria-hidden="true">
      <ellipse cx="100" cy="146" rx="78" ry="8" fill="#000" opacity=".35" />
      {base === "bowl" && <><path d="M36 70 Q40 132 100 134 Q160 132 164 70z" fill="#1f2230" /><path d="M36 70 Q40 132 100 134 Q160 132 164 70" fill="none" stroke="#3a3e50" strokeWidth="1.5" /><path d="M52 104 Q100 122 148 104" stroke="#edb86a" strokeOpacity=".35" strokeWidth="2" fill="none" /><ellipse cx="100" cy="70" rx="64" ry="17" fill="#2a2e3e" stroke="#4a4f66" strokeWidth="2" /></>}
      {base === "plate" && <><ellipse cx="100" cy="98" rx="90" ry="32" fill="#262a38" stroke="#4a4f66" strokeWidth="1.5" /><ellipse cx="100" cy="94" rx="72" ry="23" fill="#2f3446" /></>}
      {base === "pot" && <><path d="M44 64 V118 Q100 136 156 118 V64z" fill="#2a2e3e" stroke="#4a4f66" strokeWidth="1.5" /><rect x="30" y="72" width="16" height="6" rx="3" fill="#4a4f66" /><rect x="154" y="72" width="16" height="6" rx="3" fill="#4a4f66" /><ellipse cx="100" cy="64" rx="56" ry="14" fill="#3a2a1f" stroke="#5a5f76" strokeWidth="2" /></>}
      {base === "pan" && <><path d="M156 84 L194 70" stroke="#3a3e50" strokeWidth="8" strokeLinecap="round" /><ellipse cx="96" cy="92" rx="72" ry="26" fill="#1f2230" stroke="#4a4f66" strokeWidth="2" /><ellipse cx="96" cy="86" rx="62" ry="18" fill="#2a2e3e" /></>}
      {base === "toast" && <><ellipse cx="100" cy="112" rx="86" ry="24" fill="#262a38" /><path d="M48 96 Q44 60 76 62 Q100 50 124 62 Q156 60 152 96 Q100 112 48 96z" fill="#c98f45" stroke="#9b6534" strokeWidth="1.5" /><path d="M56 92 Q54 68 78 70 Q100 60 122 70 Q146 68 144 92 Q100 104 56 92z" fill="#e8c084" /></>}
      {base === "glass" && <><path d="M70 40 V128 Q100 138 130 128 V40" fill="#ffffff" fillOpacity=".06" stroke="#8a90a8" strokeWidth="1.5" /><rect x="72" y="104" width="56" height="22" fill="#d9c39a" opacity=".85" /><rect x="72" y="80" width="56" height="24" fill="#f3efe6" opacity=".9" /><rect x="72" y="58" width="56" height="22" fill="#d9c39a" opacity=".85" /><ellipse cx="100" cy="40" rx="30" ry="8" fill="none" stroke="#8a90a8" strokeWidth="1.5" /></>}
      {fillPart && base !== "glass" && <g className="fa-fill">{fill(fillPart, well)}</g>}
      {order.map(({ p, i }) => <g key={p + i} className="fa-part">{part(p, spots[i][0], spots[i][1] + (base === "glass" ? 0 : -2), i, p + i)}</g>)}
      {art.sauce && <path className="fa-sauce" d={`M${well.cx - well.rx * 0.7} ${well.cy - 2} q${well.rx * 0.35} -10 ${well.rx * 0.7} 0 t${well.rx * 0.7} 0`} stroke={art.sauce} strokeWidth="3.2" fill="none" strokeLinecap="round" />}
      {parts.includes("sesame") && Array.from({ length: 14 }, (_, i) => <ellipse key={"s" + i} className="fa-part" cx={well.cx + (sr() - 0.5) * well.rx * 1.6} cy={well.cy + (sr() - 0.5) * well.ry * 1.3} rx="1.3" ry=".8" fill="#f6eed8" />)}
      {parts.includes("herbs") && Array.from({ length: 12 }, (_, i) => <circle key={"h" + i} className="fa-part" cx={well.cx + (sr() - 0.5) * well.rx * 1.6} cy={well.cy + (sr() - 0.5) * well.ry * 1.3} r="1.4" fill="#5e9a46" />)}
      {art.steam && <g className="fa-steam" stroke="#c4c3cc" strokeOpacity=".5" strokeWidth="2" fill="none" strokeLinecap="round">{[-18, 0, 18].map((dx, i) => <path key={i} style={{ animationDelay: `${i * 0.6}s` }} d={`M${well.cx + dx} ${well.cy - 18} q-6 -8 0 -16 q6 -8 0 -16`} />)}</g>}
    </svg>
  );
}
