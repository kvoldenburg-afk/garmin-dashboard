/* Phones get pictures of the valley instead of the live 3D scene: one per stage of the day, for summer and winter.
   They were rendered from the same scene (world.js), so the light still follows the clock. */
import { SkyClock } from "./sky";

export const isPhone = () => innerWidth <= 680 || (matchMedia("(pointer: coarse)").matches && Math.min(innerWidth, innerHeight) < 500);

const STEPS = [-0.95, -0.8, -0.6, -0.35, 0, 0.35, 0.6, 0.8, 0.95];
/** The picture that fits the moment t (ms). */
export function stillAt(t) {
  const alt = SkyClock.sun(t).alt,
    d = SkyClock.day(t),
    side = t < d.noon ? "am" : "pm",
    month = new Date(t).getMonth();
  let n;
  if (alt < -12) {
    const m = SkyClock.moon(t);
    n = m.lit > 0.35 && m.alt > 4 ? "moon" : "night";
  } else if (alt < -0.8) n = side + (alt < -5.5 ? "-9" : "-3");
  else {
    const way = (t - d.noon) / (side === "am" ? d.noon - d.rise : d.set - d.noon),
      s = STEPS.reduce((a, b) => (Math.abs(b - way) < Math.abs(a - way) ? b : a));
    n = s === 0 ? "noon" : `${side}-t${Math.round(Math.abs(s) * 100)}`;
  }
  return (month > 9 || month < 3 ? "winter-" : "summer-") + n;
}

let want = "";
export function showStill(t) {
  const n = stillAt(t),
    box = document.querySelector("#still");
  if (!box || n === want) return;
  want = n;
  document.body.classList.toggle("dark-sky", /night|moon|-9$/.test(n));
  const img = new Image();
  img.alt = "";
  img.onload = () => {
    if (want !== n) return;
    box.append(img);
    img.getBoundingClientRect();
    img.className = "in";
    setTimeout(() => {
      while (box.firstChild !== img && img.parentNode === box) box.firstChild.remove();
    }, 900);
  };
  img.src = `/alps/phone/${n}.webp`;
}
