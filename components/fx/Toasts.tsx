"use client";
/* Brief confirmations ("Workout saved") and non-blocking errors.
   Call toast() from anywhere; <Toasts/> renders them once in the shell. */
import { useEffect, useRef, useState } from "react";

type Toast = { id: number; text: string; error?: boolean; leaving?: boolean };
type Listener = (t: Toast) => void;
const listeners = new Set<Listener>();
let nextId = 1;

export function toast(text: string, opts: { error?: boolean } = {}) {
  const t = { id: nextId++, text, error: opts.error };
  listeners.forEach((l) => l(t));
}

export function Toasts() {
  const [items, setItems] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const leave = (id: number) => {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, leaving: true } : x)));
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 400);
  };
  const arm = (t: Toast) => { if (!t.error) timers.current.set(t.id, setTimeout(() => leave(t.id), 5000)); };
  const pause = (id: number) => { clearTimeout(timers.current.get(id)); timers.current.delete(id); };

  useEffect(() => {
    const on: Listener = (t) => {
      setItems((xs) => {
        const next = [...xs, t];
        // at most three on screen: the oldest leaves first
        next.filter((x) => !x.leaving).slice(0, -3).forEach((x) => setTimeout(() => leave(x.id), 0));
        return next;
      });
      arm(t);
    };
    listeners.add(on);
    return () => { listeners.delete(on); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast-wrap ${t.leaving ? "leaving" : ""}`}>
          <div className={`toast ${t.error ? "is-error" : ""}`} role={t.error ? "alert" : undefined}
            onMouseEnter={() => pause(t.id)} onMouseLeave={() => arm(t)} onFocus={() => pause(t.id)} onBlur={() => arm(t)}>
            <span>{t.text}</span>
            <button type="button" className="toast-x" aria-label="Dismiss" onClick={() => leave(t.id)}>×</button>
          </div>
        </div>
      ))}
    </div>
  );
}
