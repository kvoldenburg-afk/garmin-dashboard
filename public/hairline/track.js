/**
 * Track: a 400 m running track, six lanes round a flat infield, on a low
 * plinth. A puck rides lane one. The pointer is projected onto the ground and
 * its nearest point on lane one becomes a distance round the lap; the puck
 * glides there on a spring, and the stretch of lane behind it is lit. At rest
 * the puck waits on the far bend at 300 m with its trail behind it. The read-out
 * is the distance, and a split when the host gives a pace (stage data-pace, in
 * seconds per km). The slider is how much of the lap the trail covers, in metres.
 *
 * The pattern: a continuous field reduced to one line. A spring on the distance,
 * a hit test on the ground plane (which never moves), a rest that is a
 * composition.
 */
const {
  Cam, clamp, facing, fit, prism, proj, rings, rrect, unproj, spring, stepS, ringAt, poly,
  open, seg, flatDot, mk, place, pointer, put, register, disposer, solid,
} = HL;

const L = 54, R0 = 22, W = 2.6, LANES = 6, RO = R0 + LANES * W, PB = 4, LAP = 400;
const RL = R0 + W / 2; // lane one's line
const PER = 2 * L + 2 * Math.PI * RL; // lane one's length in world units
const REST = 300;

/** The point on lane one at d metres from the finish line, running the way the athletes do. */
function at(d) {
  let s = (((d % LAP) + LAP) % LAP) / LAP * PER;
  if (s < L) return [L - s, RL];
  s -= L;
  if (s < Math.PI * RL) { const t = Math.PI / 2 + s / RL; return [RL * Math.cos(t), RL * Math.sin(t)]; }
  s -= Math.PI * RL;
  if (s < L) return [s, -RL];
  s -= L;
  const t = -Math.PI / 2 + s / RL;
  return [L + RL * Math.cos(t), RL * Math.sin(t)];
}

/** The distance, in metres, of the point on lane one nearest a ground point. */
function near([x, y]) {
  let s;
  if (x < 0) { let t = Math.atan2(y, x); if (t < Math.PI / 2) t += 2 * Math.PI; s = L + (t - Math.PI / 2) * RL; }
  else if (x > L) { let t = Math.atan2(y, x - L); if (t < -Math.PI / 2) t += 2 * Math.PI; s = 2 * L + Math.PI * RL + (t + Math.PI / 2) * RL; }
  else s = y >= 0 ? L - x : L + Math.PI * RL + x;
  return (s / PER) * LAP;
}

const stadium = (r, n = 14) => rrect(-r, -r, L + r, r, r, n);

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  const C = Cam(45, 0.5, 2.45);
  fit(C, [[-RO, -RO, -PB], [L + RO, RO, -PB], [-RO, RO, -PB], [L + RO, -RO, -PB], [0, 0, 7]], 200, 166);
  const P = proj(C), front = facing(C);
  let trail = value;

  const g = mk("g", {}, svg);
  // The plinth: the outer edge of the track, standing from below the ground to it.
  const outer = stadium(RO), outerIn = stadium(RO - 1.4);
  put(solid(g), prism(P, front, outer, outerIn, -PB, 0));
  // The lane lines and the kerb, all on the ground: nothing stands in front of them.
  const lines = mk("path", { class: "lo nf" }, g);
  let d = "";
  for (let k = 1; k < LANES; k++) d += poly(ringAt(P, stadium(R0 + k * W), 0));
  lines.setAttribute("d", d);
  mk("path", { class: "nf", d: poly(ringAt(P, stadium(R0), 0)) }, g);
  // The infield's own quiet edge, a step inside the kerb.
  mk("path", { class: "lo nf dash", d: poly(ringAt(P, rrect(-R0 + 6, -R0 + 6, L + R0 - 6, R0 - 6, R0 - 6, 14), 0)) }, g);
  // The finish line across all six lanes, at the end of the home straight.
  mk("path", { class: "nf", d: seg(P(L, R0, 0), P(L, RO, 0)) }, g);
  // A dot every 100 m on lane one; the one behind the puck is medium.
  const marks = [0, 100, 200, 300].map((m) => { const el = flatDot(g, C, 0.7, "dot off"); place(el, P(...at(m), 0)); return el; });

  const lit = mk("path", { class: "hi nf" }, g);
  const puckG = mk("g", {}, g);
  const puck = solid(puckG);

  const sp = spring(REST, { eps: 0.05 });
  let over = null, drawn = NaN, drawnT = NaN;

  function draw() {
    const s = sp.x;
    if (s === drawn && trail === drawnT) return;
    drawn = s; drawnT = trail;
    const pts = [], n = Math.max(2, Math.round(trail / 4));
    for (let i = 0; i <= n; i++) pts.push(P(...at(s - trail + (i / n) * trail), 0));
    lit.setAttribute("d", open(pts));
    const [x, y] = at(s);
    const [ring, inner] = rings(x - 2.6, y - 2.6, x + 2.6, y + 2.6, 2.6, 0.8);
    put(puck, prism(P, front, ring, inner, 0, 6));
    puck.sil.classList.add("hi");
    const back = Math.floor((((s % LAP) + LAP) % LAP) / 100);
    marks.forEach((el, i) => el.setAttribute("class", i === back ? "dot m" : "dot off"));
  }

  const B = register(stage, (dt) => { const m = stepS(sp, dt); draw(); return m; });
  bag.add(B.unregister);

  function split(m) {
    const pace = Number(stage.dataset.pace);
    if (!(pace > 0)) return "";
    const t = Math.round((m / 1000) * pace);
    return ` · ${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  }

  function retarget() {
    // The distance to go to, taken round the shorter way from where the puck is headed.
    const want = over ? near(over) : REST;
    const base = sp.t - (((sp.t % LAP) + LAP) % LAP);
    let t = base + want;
    if (t - sp.t > LAP / 2) t -= LAP; else if (sp.t - t > LAP / 2) t += LAP;
    sp.t = t;
    if (over) { const m = clamp(Math.round(want / 10) * 10, 0, LAP); read.textContent = `${m === LAP ? 0 : m} m${split(m)}`; }
    else read.textContent = "rest";
    B.wake();
  }

  bag.add(pointer(stage, {
    move: (p) => { over = unproj(C, p[0], p[1], 0); retarget(); },
    leave: () => { over = null; retarget(); },
  }));
  bag.add(() => svg.replaceChildren());
  draw();

  return {
    set: (v) => { trail = v; drawn = NaN; draw(); B.wake(); },
    destroy: bag.dispose,
  };
}

hairline({
  name: "track",
  means: "A puck runs lane one of a 400 m track to the point nearest the pointer, lighting the stretch behind it.",
  rules: [1, 3, 5, 8],
  range: [80, 160, 320],
  tour: [[158, 178], [87, 101], [300, 170], null],
  mount,
});
