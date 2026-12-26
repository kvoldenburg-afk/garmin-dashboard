/* Where the sun and moon stand over the Lauterbrunnen valley, from the clock on this device.
   Standard low-precision astronomy formulas, good to a fraction of a degree. */
export const SkyClock = (() => {
  const R = Math.PI / 180,
    LAT = 46.59 * R,
    J2000 = 2451545,
    OB = R * 23.4397;
  const days = (ms) => ms / 864e5 + 2440587.5 - J2000;
  const jan = (y) => new Date(y, 0, 1).getTimezoneOffset(),
    jul = (y) => new Date(y, 6, 1).getTimezoneOffset();
  /* The valley borrows your time zone: 9 in the morning for you is 9 in the morning there. */
  const lon = (t) => {
    const off = -Math.max(jan(new Date(t).getFullYear()), jul(new Date(t).getFullYear())) / 60;
    return off === 1 ? 7.9 : off * 15;
  };
  const place = (ra, dec, d, lw) => {
    const H = R * (280.16 + 360.9856235 * d) - lw - ra;
    return {
      alt: Math.asin(Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H)) / R,
      az: Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(LAT) - Math.tan(dec) * Math.cos(LAT)) / R,
    };
  };
  const eq = (l, b) => ({
    ra: Math.atan2(Math.sin(l) * Math.cos(OB) - Math.tan(b) * Math.sin(OB), Math.cos(l)),
    dec: Math.asin(Math.sin(b) * Math.cos(OB) + Math.cos(b) * Math.sin(OB) * Math.sin(l)),
  });
  const sunLon = (d) => {
    const m = R * (357.5291 + 0.98560028 * d);
    return { m, l: m + R * (1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 0.0003 * Math.sin(3 * m)) + R * 102.9372 + Math.PI };
  };
  const sun = (t) => {
    const d = days(t),
      s = eq(sunLon(d).l, 0);
    return place(s.ra, s.dec, d, -lon(t) * R);
  };
  const moonLon = (d) => {
    const L = R * (218.316 + 13.176396 * d),
      M = R * (134.963 + 13.064993 * d),
      F = R * (93.272 + 13.22935 * d);
    return { l: L + R * 6.289 * Math.sin(M), b: R * 5.128 * Math.sin(F) };
  };
  const moon = (t) => {
    const d = days(t),
      m = moonLon(d),
      e = eq(m.l, m.b),
      p = place(e.ra, e.dec, d, -lon(t) * R);
    let ph = (m.l - sunLon(d).l) / (2 * Math.PI);
    ph -= Math.floor(ph);
    return { ...p, phase: ph, lit: (1 - Math.cos(ph * 2 * Math.PI)) / 2 };
  };
  /** sunrise, sunset and noon of the local day that holds t */
  let known = null;
  const day = (t) => {
    const a = new Date(t);
    a.setHours(0, 0, 0, 0);
    const o = a.getTime();
    if (known?.start === o) return known;
    let rise = null,
      set = null,
      noon = o,
      top = -99,
      prev = sun(o).alt;
    for (let m = 4; m <= 1440; m += 4) {
      const x = o + m * 6e4,
        v = sun(x).alt;
      if (v > top) {
        top = v;
        noon = x;
      }
      if (prev < -0.83 && v >= -0.83) rise = x;
      if (prev >= -0.83 && v < -0.83) set = x;
      prev = v;
    }
    known = { start: o, rise: rise ?? o + 6 * 36e5, set: set ?? o + 20 * 36e5, noon, top };
    return known;
  };
  return { sun, moon, day };
})();
