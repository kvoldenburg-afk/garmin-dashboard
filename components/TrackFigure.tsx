"use client";
import { useEffect, useRef, useState } from "react";

/* The running track: a Hairline figure (public/hairline/track.js on the engine in
   public/hairline/kernel.js). The engine and the figure are plain scripts; this
   loads them once, then mounts the figure the way the Hairline bench does. */

type Figure = {
  name: string; means: string; range: [number, number, number];
  mount: (host: { stage: HTMLElement; svg: SVGSVGElement; read: { textContent: string | null } }, value: number) => { set: (v: number) => void; destroy: () => void };
};
type HLApi = { inject: (root: Document) => void; mk: (tag: string, attrs: Record<string, string>, parent: Element) => SVGSVGElement };
declare global { interface Window { HL?: HLApi; hairline?: (f: Figure) => void } }

let loading: Promise<Figure> | null = null;
function script(src: string) {
  return new Promise<void>((res, rej) => {
    const s = document.createElement("script");
    s.src = src; s.async = false;
    s.onload = () => res(); s.onerror = () => rej(new Error(`Could not load ${src}`));
    document.head.appendChild(s);
  });
}
function loadTrack() {
  if (!loading) {
    loading = new Promise<Figure>((res, rej) => {
      window.hairline = (f) => res(f);
      script("/hairline/kernel.js").then(() => script("/hairline/track.js")).catch(rej);
    });
  }
  return loading;
}

/** pace: seconds per km, for the split in the read-out. */
export function TrackFigure({ pace }: { pace?: number }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState("rest");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let handle: ReturnType<Figure["mount"]> | null = null;
    let alive = true;
    loadTrack().then((fig) => {
      const stage = stageRef.current;
      if (!alive || !stage || !window.HL) return;
      window.HL.inject(document);
      stage.setAttribute("data-hairline", fig.name);
      const svg = window.HL.mk("svg", { viewBox: "0 0 400 320", "aria-hidden": "true" }, stage);
      let text = "rest";
      const readOut = {
        get textContent() { return text; },
        set textContent(v: string | null) { text = v == null ? "" : String(v); setRead(text); },
      };
      handle = fig.mount({ stage, svg, read: readOut }, fig.range[1]);
    }).catch(() => alive && setFailed(true));
    return () => { alive = false; handle?.destroy(); stageRef.current?.replaceChildren(); };
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (pace && pace > 0) stage.dataset.pace = String(Math.round(pace));
    else delete stage.dataset.pace;
  }, [pace]);

  if (failed) return null;
  return (
    <figure className="trackfig" style={{ margin: 0 }}>
      <div className="trackfig-crop">
        <div ref={stageRef} role="img" aria-label="A 400 m track. Move along it to read the distance and your split at your predicted 5K pace." />
      </div>
      <figcaption className={`read ${read === "rest" ? "at-rest" : ""}`} aria-live="off">{read === "rest" ? "Move along the track" : read}</figcaption>
    </figure>
  );
}
