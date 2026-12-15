/* Verzonnen voorbeelddag bij Ischgl: voor het testen en om de app alvast te bekijken. */
(function (root) {
  'use strict';
  const RAD = Math.PI / 180;

  // Punten zijn [x, y] op kaarttegel-niveau 13, nagetekend van de pistekaart.
  const at = (tx, ty) => (x, y) => [tx + x / 256, ty + y / 256];
  const A = at(4330, 2881), B = at(4330, 2882), C = at(4331, 2882);
  const ll = ([x, y]) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 8192))) / RAD, x / 8192 * 360 - 180];

  const dorp = A(40, 16), idalp = A(190, 238), rug = B(221, 160), joch = C(148, 88), grat = A(235, 158), kar = B(166, 48), spits = C(40, 86);
  const dal = [A(183, 243), A(168, 223), A(158, 218), A(155, 193), A(158, 168), A(155, 138), A(155, 103), A(143, 83), A(133, 106), A(126, 93), A(118, 123), A(104, 126), A(98, 103), A(93, 68), A(78, 38), A(65, 13), A(46, 18)];
  const RIT = {
    gondel: { lift: 1, v: 6, w: [dorp, A(113, 125), idalp], z: [1377, 2311] },
    jochlift: { lift: 1, v: 5, w: [C(3, 16), joch], z: [2305, 2752] },
    karsleep: { lift: 1, v: 4, w: [B(170, 53), C(3, 16)], z: [2262, 2308] },
    karlift: { lift: 1, v: 5, w: [B(170, 53), rug], z: [2262, 2718] },
    spitslift: { lift: 1, v: 5, w: [C(3, 16), spits], z: [2305, 2806] },
    gratlift: { lift: 1, v: 6, w: [A(88, 3), grat], z: [1384, 2624] },
    terug: { lift: 1, v: 6, w: [idalp, A(113, 125), dorp], z: [2311, 1377] },
    blauw: { v: 12, w: [joch, C(126, 78), C(130, 53), C(88, 50), C(83, 18), C(58, 13), C(18, 8), C(2, 1), A(236, 226), idalp], z: [2752, 2311] },
    karren: { v: 13, w: [rug, B(198, 138), B(186, 113), B(186, 88), B(170, 63), kar], z: [2718, 2262] },
    zwart: { v: 18, w: [spits, C(38, 70), C(23, 58), C(8, 42), B(250, 40), B(218, 46), B(203, 38), B(178, 20), B(190, 2), idalp], z: [2806, 2311], steil: 1 },
    gratpiste: { v: 16, w: [grat, A(210, 148), A(204, 128), A(196, 88), A(184, 68), A(168, 63), A(163, 78), A(148, 88), A(133, 106), A(126, 93), A(118, 123), A(104, 126), A(98, 103), A(93, 68), A(78, 38), A(65, 13), A(46, 18)], z: [2624, 1380] },
    dalafdaling: { v: 14, w: [idalp].concat(dal), z: [2311, 1377] },
  };
  const DAG = ['gondel', 'jochlift', 'blauw', 'jochlift', 'blauw', 'spitslift', 'zwart', 'karlift', 'karren', 'karlift', 'karren', 'karsleep', 'spitslift', 'zwart', 'PAUZE',
    'jochlift', 'blauw', 'spitslift', 'zwart', 'dalafdaling', 'gratlift', 'gratpiste', 'gondel', 'karlift', 'karren', 'karsleep', 'spitslift', 'zwart', 'jochlift', 'blauw', 'dalafdaling'];

  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function curve(pts, smooth) {
    const g = pts.map(ll);
    if (!smooth) return dense(g);
    const out = [];
    for (let i = 0; i + 1 < g.length; i++) {
      const a = g[Math.max(0, i - 1)], b = g[i], c = g[i + 1], d = g[Math.min(g.length - 1, i + 2)];
      for (let s = 0; s < 1; s += 0.1) {
        const f = k => 0.5 * (2 * b[k] + (c[k] - a[k]) * s + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * s * s + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * s * s * s);
        out.push([f(0), f(1)]);
      }
    }
    out.push(g[g.length - 1]);
    return dense(out);
  }
  const dist = (a, b) => Math.hypot((b[1] - a[1]) * Math.cos(a[0] * RAD), b[0] - a[0]) * RAD * 6371008.8;
  function dense(g) { let s = 0; return g.map((q, i) => { if (i) s += dist(g[i - 1], q); return [q[0], q[1], s]; }); }
  function along(c, s) {
    let i = 1; while (i < c.length - 1 && c[i][2] < s) i++;
    const a = c[i - 1], b = c[i], f = Math.min(1, Math.max(0, (s - a[2]) / (b[2] - a[2] || 1)));
    return { lat: a[0] + (b[0] - a[0]) * f, lon: a[1] + (b[1] - a[1]) * f, dir: Math.atan2(b[0] - a[0], (b[1] - a[1]) * Math.cos(a[0] * RAD)) };
  }

  // Een piste is niet overal even steil: twee steile stukken met vlakker ertussen.
  function hill(k, c1, c2) {
    const g = [0], N = 400, w = f => 0.5 + k * Math.exp(-(((f - c1) / 0.07) ** 2)) + 0.6 * k * Math.exp(-(((f - c2) / 0.09) ** 2));
    for (let i = 0; i < N; i++) g.push(g[i] + w(i / N));
    return f => { const x = Math.min(0.9999, Math.max(0, f)) * N, i = Math.floor(x); return (g[i] + (g[i + 1] - g[i]) * (x - i)) / g[N]; };
  }

  // Geeft { lines, truth }: de GPS-regels zoals de telefoon ze zou geven, en de echte waarden.
  function day(opts) {
    const o = Object.assign({ start: Date.now() - 6 * 3600e3, seed: 7, noise: 1, plan: DAG, gpsSpeed: true }, opts);
    const r = rng(o.seed), g = () => (r() + r() + r() + r() - 2) * 1.0;
    const lines = [], truth = { runs: 0, vertical: 0, skiDist: 0, maxSpeed: 0, liftDist: 0 };
    let t = o.start, nx = 0, ny = 0, nz = 0;
    const put = (lat, lon, z, v) => {
      nx = nx * 0.93 + g() * 0.7 * o.noise; ny = ny * 0.93 + g() * 0.7 * o.noise; nz = nz * 0.97 + g() * 0.5 * o.noise;
      const la = lat + ny / 111320, lo = lon + nx / (111320 * Math.cos(lat * RAD));
      lines.push([t, la.toFixed(6), lo.toFixed(6), (z + nz).toFixed(1), 5, 4, o.gpsSpeed ? Math.max(0, v + g() * 0.25 * o.noise).toFixed(2) : -1].join(','));
      t += 1000;
    };
    lines.push('R,' + t);
    let last = null, down = false;
    const wait = s => { for (let i = 0; i < s && last; i++) put(last[0], last[1], last[2], 0); };
    for (const name of o.plan) {
      if (name === 'PAUZE') { lines.push('P,' + t); t += 40 * 60e3; lines.push('R,' + t); down = false; continue; }
      const q = RIT[name], c = curve(q.w, !q.lift), L = c[c.length - 1][2], dz = q.z[1] - q.z[0];
      const ph = r() * 6, wob = 0.8 + r() * 0.5, fall = q.lift ? null : hill(q.steil ? 2.2 : 0.9, 0.2 + r() * 0.15, 0.6 + r() * 0.2);
      // rustig doorglijden naar het begin van de volgende lift of piste
      const st = along(c, 0);
      if (last) {
        const from = last, L0 = dist(from, [st.lat, st.lon]), k = Math.ceil(L0 / 3);
        for (let i = 1; i <= k; i++) put(from[0] + (st.lat - from[0]) * i / k, from[1] + (st.lon - from[1]) * i / k, from[2] + (q.z[0] - from[2]) * i / k, L0 / k);
        if (L0 && (down || !q.lift)) truth.skiDist += L0;
        last = [st.lat, st.lon, q.z[0]];
      }
      wait(q.lift ? 120 + r() * 300 : 30 + r() * 120);
      let s = 0, v = 0, turn = 0, stop = q.lift ? -1 : L * (0.35 + r() * 0.3), held = 0, prev = null;
      if (!q.lift) { if (!down) truth.runs++; truth.vertical -= dz; }
      down = !q.lift; // twee pistes achter elkaar zonder lift ertussen = een run
      while (s < L - 1) {
        const f = s / L;
        let want = q.lift ? q.v : q.v * wob * (0.75 + 0.45 * Math.sin(f * Math.PI * 4 + ph + 1) ** 2);
        if (stop > 0 && s > stop && held < 35) { want = 0; held++; }
        v += (want - v) * (q.lift ? 0.5 : 0.18);
        if (want > 0 && v < 0.6) v = 0.6;
        const a = along(c, s), amp = q.lift ? 0 : 9 * Math.min(1, v / 8), w = amp * Math.sin(turn += Math.min(v / 11, 0.9));
        const lat = a.lat + Math.cos(a.dir) * w / 111320, lon = a.lon - Math.sin(a.dir) * w / (111320 * Math.cos(a.lat * RAD));
        const z = q.z[0] + dz * (fall ? fall(f) : Math.min(1, f));
        let real = v;
        if (prev) { const h = dist(prev, [lat, lon]), dd = Math.hypot(h, z - prev[2]); real = h; if (q.lift) truth.liftDist += dd; else truth.skiDist += dd; }
        if (!q.lift && real > truth.maxSpeed) truth.maxSpeed = real;
        prev = last = [lat, lon, z];
        put(lat, lon, z, real);
        s += v;
      }
    }
    wait(40);
    lines.push('P,' + t);
    truth.maxSpeed *= 3.6;
    return { lines, truth };
  }

  const api = { day, DAG };
  if (typeof module !== 'undefined') module.exports = api; else root.Demo = api;
})(typeof self !== 'undefined' ? self : this);
