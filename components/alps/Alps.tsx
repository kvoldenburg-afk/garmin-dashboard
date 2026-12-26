"use client";
import { useEffect } from "react";
import { FoodArt } from "@/components/fx/FoodArt";
import { RECIPES, WILDCARDS } from "@/lib/fuel";
import { MARKUP } from "./markup";
import { isPhone, showStill } from "./still";

const html = { __html: MARKUP };
/** Stays constant, so React never touches the page after home.js has taken over. */
export default function Alps() {
  useEffect(() => {
    if (isPhone()) showStill(Date.now());
    import("./home");
  }, []);
  return (
    <>
      <div hidden>{[...RECIPES, ...WILDCARDS].map((r) => <div key={r.id} data-dish={r.id}><FoodArt art={r.art} animate={false} /></div>)}</div>
      <div dangerouslySetInnerHTML={html} />
    </>
  );
}
