/* Meetlogica: van ruwe GPS-regels naar runs, snelheid, helling, hoogtemeters.
 *
 * Een opname is een lijst tekstregels:
 *   "R,<tijd>"                                   start of hervat
 *   "P,<tijd>"                                   pauze of stop
 *   "<tijd>,<lat>,<lon>,<hoogte>,<hNauwk>,<vNauwk>,<snelheid>"
 * tijd in ms, hoogte en nauwkeurigheid in m, snelheid in m/s (-1 = onbekend).
 */
(function (root) {
  'use strict';

  // Instellingen: hier kun je aan draaien als de app te veel of te weinig runs telt.
  const CFG = {
    maxAcc: 40,        // m, GPS-punten die onnauwkeuriger zijn vallen af
    swing: 20,         // m, zoveel moet de hoogte omkeren voordat een lift of run "klaar" is
    minDrop: 30,       // m, kleinere afdalingen tellen niet als run
    minRunSpeed: 3.5,  // m/s, wie nooit harder gaat dan dit, loopt
    minGrade: 0.03,    // 3% gemiddeld verval; vlakker is het een trein, bus of wandeling
    maxCruise: 25,     // m/s (90 km/h), wie dit het grootste deel van de rit haalt, rijdt
    smooth: 7000,      // ms, middeling van de hoogte (naar beide kanten)
    slopePath: 120,    // m, stuk piste waarover de helling wordt gemeten
    gap: 180000,       // ms, na zo'n lang gat in de GPS begint een nieuw stuk
    longStop: 180000,  // ms, langer stilstaan (hut, lunch) is geen tijd op de piste
    maxJump: 70,       // m/s, sneller dan dit is een GPS-sprong
  };

  const RAD = Math.PI / 180;
  function dist(a1, o1, a2, o2) {
    const x = (o2 - o1) * RAD * Math.cos((a1 + a2) / 2 * RAD);
    const y = (a2 - a1) * RAD;
    return Math.sqrt(x * x + y * y) * 6371008.8;
  }

  // Regels -> punten, opgesplitst in stukken tussen pauzes.
  function parse(lines) {
    const p = { t: [], lat: [], lon: [], alt: [], spd: [], segs: [], marks: [], acc: [] };
    let segStart = 0, rejects = 0;
    const close = () => { if (p.t.length > segStart) p.segs.push([segStart, p.t.length - 1]); segStart = p.t.length; };
    for (const line of lines) {
      if (!line) continue;
      if (line[0] === 'R' || line[0] === 'P') {
        close(); rejects = 0;
        p.marks.push([line[0], +line.slice(2)]);
        continue;
      }
      const f = line.split(',');
      const t = +f[0], lat = +f[1], lon = +f[2], acc = +f[4], vacc = +f[5];
      let alt = f[3] === '' ? NaN : +f[3], spd = f[6] === '' ? -1 : +f[6];
      if (!(t > 0) || !isFinite(lat) || !isFinite(lon) || !(acc >= 0) || acc > CFG.maxAcc) continue;
      if (vacc < 0 || vacc > 30) alt = NaN;
      if (!(spd >= 0) || spd > CFG.maxJump) spd = -1;
      const n = p.t.length;
      if (n > segStart) {
        const dt = t - p.t[n - 1];
        if (dt < 400) continue;
        if (dt > CFG.gap) close(); else
        if (dist(p.lat[n - 1], p.lon[n - 1], lat, lon) / (dt / 1000) > CFG.maxJump && rejects++ < 5) continue;
      }
      rejects = 0;
      p.t.push(t); p.lat.push(lat); p.lon.push(lon); p.alt.push(alt); p.spd.push(spd); p.acc.push(acc);
    }
    close();
    return p;
  }

  // Hoogte: gaten vullen, uitschieters weg (mediaan van 5), daarna middelen.
  function smoothAlt(p) {
    const n = p.t.length, raw = p.alt.slice(), z = new Float64Array(n);
    for (const [a, b] of p.segs) {
      let last = -1;
      for (let i = a; i <= b; i++) {
        if (!isNaN(raw[i])) {
          if (last < 0) for (let k = a; k < i; k++) raw[k] = raw[i];
          else for (let k = last + 1; k < i; k++) raw[k] = raw[last] + (raw[i] - raw[last]) * (p.t[k] - p.t[last]) / (p.t[i] - p.t[last]);
          last = i;
        }
      }
      for (let k = last < 0 ? a : last + 1; k <= b; k++) raw[k] = last < 0 ? 0 : raw[last];
      const med = new Float64Array(b - a + 1), w = [];
      for (let i = a; i <= b; i++) {
        w.length = 0;
        for (let k = Math.max(a, i - 2); k <= Math.min(b, i + 2); k++) w.push(raw[k]);
        w.sort((x, y) => x - y);
        med[i - a] = w.length % 2 ? w[w.length >> 1] : (w[w.length / 2 - 1] + w[w.length / 2]) / 2;
      }
      let lo = a, hi = a, sum = med[0];
      for (let i = a; i <= b; i++) {
        // even ver naar links als naar rechts, anders trekt het gemiddelde scheef aan de randen
        const half = Math.min(CFG.smooth, p.t[i] - p.t[a], p.t[b] - p.t[i]);
        while (hi < b && p.t[hi + 1] <= p.t[i] + half) sum += med[++hi - a];
        while (hi > i && p.t[hi] > p.t[i] + half) sum -= med[hi-- - a];
        while (p.t[lo] < p.t[i] - half) sum -= med[lo++ - a];
        while (lo > a && p.t[lo - 1] >= p.t[i] - half) sum += med[--lo - a];
        z[i] = sum / (hi - lo + 1);
      }
    }
    return z;
  }

  // Keerpunten in de hoogtelijn, kleine hobbels onder CFG.swing genegeerd.
  function swings(z, a, b) {
    const out = []; let dir = 0, lo = a, hi = a; const H = CFG.swing;
    for (let i = a + 1; i <= b; i++) {
      if (dir >= 0 && z[i] > z[hi]) hi = i;
      if (dir <= 0 && z[i] < z[lo]) lo = i;
      if (dir === 0) {
        if (z[i] - z[lo] >= H && hi > lo) { out.push(lo); dir = 1; hi = i; }
        else if (z[hi] - z[i] >= H && lo > hi) { out.push(hi); dir = -1; lo = i; }
      } else if (dir === 1 && z[hi] - z[i] >= H) { out.push(hi); dir = -1; lo = i; }
      else if (dir === -1 && z[i] - z[lo] >= H) { out.push(lo); dir = 1; hi = i; }
    }
    if (dir) out.push(dir === 1 ? hi : lo);
    return out;
  }

  const median = a => { const s = Array.from(a).sort((x, y) => x - y); return s[s.length >> 1] || 0; };

  function analyse(lines, opts) {
    opts = opts || {};
    const p = parse(lines), n = p.t.length, z = smoothAlt(p);

    // Snelheid: die van de GPS-chip zelf, anders uit de posities. Losse pieken gaan eruit.
    const raw = new Float64Array(n), v = new Float64Array(n);
    // Afstand: pas optellen als je echt verplaatst bent, zodat stilstaan geen meters oplevert.
    const d = new Float64Array(n);
    for (const [a, b] of p.segs) {
      let anchor = a, cum = a ? d[a - 1] : 0;
      for (let i = a; i <= b; i++) {
        if (p.spd[i] >= 0) raw[i] = p.spd[i];
        else {
          let j = i; while (j > a && p.t[i] - p.t[j] < 3000) j--;
          raw[i] = j < i ? dist(p.lat[j], p.lon[j], p.lat[i], p.lon[i]) / ((p.t[i] - p.t[j]) / 1000) : 0;
        }
        if (i > a) {
          const h = dist(p.lat[anchor], p.lon[anchor], p.lat[i], p.lon[i]);
          if (h >= 5) { const dz = z[i] - z[anchor]; cum += Math.abs(dz) < h * 1.5 ? Math.hypot(h, dz) : h; anchor = i; }
        }
        d[i] = cum;
      }
      for (let i = a; i <= b; i++) {
        const x = raw[Math.max(a, i - 1)], y = raw[i], w = raw[Math.min(b, i + 1)];
        // een echte piek zie je ook aan de seconde ervoor of erna; anders telt de mediaan
        v[i] = Math.max(x, w) >= 0.85 * y ? y : Math.max(Math.min(x, y), Math.min(Math.max(x, y), w));
      }
    }

    const kind = new Uint8Array(n); // 0 = overig, 1 = run, 2 = lift
    const runs = [], lifts = [];

    for (const [a, b] of p.segs) {
      const s = swings(z, a, b), legs = [];
      for (let k = 0; k + 1 < s.length; k++) {
        let i = s[k], j = s[k + 1]; const up = z[j] > z[i];
        const top = up ? z[j] : z[i], bot = up ? z[i] : z[j];
        // wachten boven en beneden hoort er niet bij
        let i2 = i, j2 = j;
        for (let q = i; q <= j; q++) if (up ? z[q] <= bot + 2 : z[q] >= top - 2) i2 = q; else if (up ? z[q] > bot + 6 : z[q] < top - 6) break;
        for (let q = j; q >= i2; q--) if (up ? z[q] >= top - 2 : z[q] <= bot + 2) j2 = q; else if (up ? z[q] < top - 6 : z[q] > bot + 6) break;
        legs.push({ up, i: i2, j: j2, drop: top - bot });
      }
      legs.forEach((L, k) => {
        if (L.up) { lifts.push(L); for (let q = L.i; q <= L.j; q++) kind[q] = 2; return; }
        // vlak aan- en uitglijden hoort wel bij de run, tot je stilstaat
        // gemiddeld verval over de daling zelf, dus voor het uitglijden erbij komt
        const verval = L.drop / Math.max(1, d[L.j] - d[L.i]);
        const from = k ? legs[k - 1].j : a, to = k + 1 < legs.length ? legs[k + 1].i : b;
        while (L.i > from && v[L.i - 1] > 1.5 && p.t[L.i] - p.t[L.i - 1] < 20000) L.i--;
        while (L.j < to && v[L.j + 1] > 1.5 && p.t[L.j + 1] - p.t[L.j] < 20000) L.j++;
        // lang stilstaan bovenaan of onderaan hoort niet bij de run
        for (let q = L.i, st = -1; q <= L.j; q++) {
          if (v[q] <= 1 && st < 0) st = q;
          if (st >= 0 && (v[q] > 1 || q === L.j)) {
            if (p.t[q] - p.t[st] > CFG.longStop) {
              if (z[L.i] - z[q] < 15) L.i = q;
              else if (z[st] - z[L.j] < 15) { L.j = st; break; }
            }
            st = -1;
          }
        }
        if (L.drop < CFG.minDrop || verval < CFG.minGrade) return;
        const len = d[L.j] - d[L.i], moving = [];
        let max = 0;
        for (let q = L.i; q <= L.j; q++) { if (v[q] > max) max = v[q]; if (v[q] > 1) moving.push(v[q]); }
        if (max < CFG.minRunSpeed || median(moving) > CFG.maxCruise) return;
        // kaarsrecht met vaste snelheid naar beneden = met de gondel terug
        const net = dist(p.lat[L.i], p.lon[L.i], p.lat[L.j], p.lon[L.j]), m = median(moving);
        const steady = moving.filter(x => Math.abs(x - m) < 0.1 * m).length / (moving.length || 1);
        if (len > 400 && m < 12 && steady > 0.7 && Math.hypot(net, L.drop) / len > 0.96) {
          lifts.push(Object.assign(L, { down: true })); for (let q = L.i; q <= L.j; q++) kind[q] = 2; return;
        }
        // helling: hoogteverschil over de rechte lijn van een stuk van ~120 m, dus bochten tellen niet mee
        // en vlakke stukken onder 3 graden ook niet (anders lijkt elke piste blauw)
        const ang = []; let e = L.i, done = -Infinity;
        for (let q = L.i; q <= L.j; q++) {
          if (d[q] - done < 10) continue;
          while (e < L.j && d[e] - d[q] < CFG.slopePath) e++;
          if (d[e] - d[q] < CFG.slopePath * 0.7) break;
          const h = dist(p.lat[q], p.lon[q], p.lat[e], p.lon[e]);
          done = d[q];
          const deg = h >= 45 ? Math.atan((z[q] - z[e]) / h) / RAD : 0;
          if (deg >= 3) ang.push(deg);
        }
        ang.sort((x, y) => x - y);
        const pick = f => ang.length ? Math.max(0, ang[Math.min(ang.length - 1, Math.floor(f * ang.length))]) : 0;
        const avgSlope = ang.length ? Math.max(0, ang.reduce((x, y) => x + y, 0) / ang.length) : 0;
        const steep = pick(0.8);
        for (let q = L.i; q <= L.j; q++) kind[q] = 1;
        runs.push({
          i: L.i, j: L.j, t0: p.t[L.i], t1: p.t[L.j], drop: L.drop, dist: len,
          max: max * 3.6, time: activeTime(p, v, L.i, L.j), move: movingTime(p, v, L.i, L.j),
          slope: pick(0.98), avgSlope,
          // grenzen uit de pistenorm: 25% = 14 graden, 40% = 22 graden
          grade: steep <= 14 ? 'blauw' : steep <= 21.8 ? 'rood' : 'zwart',
        });
      });
    }

    // Tijdsduur: van R tot P, pauzes niet meegeteld.
    let duration = 0, open = null, started = null, ended = null;
    for (const [m, t] of p.marks) {
      if (m === 'R') { if (open === null) open = t; if (started === null) started = t; }
      else if (open !== null) { duration += Math.max(0, t - open); open = null; ended = t; }
    }
    if (open !== null) { const end = opts.now || (n ? p.t[n - 1] : open); duration += Math.max(0, end - open); ended = end; }

    const sum = (arr, f) => arr.reduce((x, y) => x + f(y), 0);
    let hiZ = -Infinity, loZ = Infinity, hasAlt = false;
    for (let i = 0; i < n; i++) if (!isNaN(p.alt[i])) { hasAlt = true; if (z[i] > hiZ) hiZ = z[i]; if (z[i] < loZ) loZ = z[i]; }
    const total = sum(p.segs, ([a, b]) => d[b] - d[a]);
    const skiDist = sum(runs, r => r.dist), liftDist = sum(lifts, l => d[l.j] - d[l.i]);
    const skiMove = sum(runs, r => r.move), skiTime = sum(runs, r => r.time);
    const liftTime = sum(lifts, l => p.t[l.j] - p.t[l.i]);

    return {
      points: n, p, z, v, d, kind, runs, lifts,
      stats: {
        maxSpeed: runs.reduce((x, r) => Math.max(x, r.max), 0),
        avgSpeed: skiMove ? skiDist / (skiMove / 1000) * 3.6 : 0,
        slope: runs.reduce((x, r) => Math.max(x, r.slope), 0),
        avgSlope: skiDist ? sum(runs, r => r.avgSlope * r.dist) / skiDist : 0,
        runs: runs.length, skiDist, liftDist, total,
        vertical: sum(runs, r => r.drop), climb: sum(lifts, l => l.down ? 0 : l.drop),
        maxAlt: hasAlt ? hiZ : null, minAlt: hasAlt ? loZ : null,
        duration, skiTime: Math.min(skiTime, duration), liftTime: Math.min(liftTime, duration),
        started, ended,
      },
      now: n ? { speed: v[n - 1] * 3.6, alt: hasAlt ? z[n - 1] : null, lat: p.lat[n - 1], lon: p.lon[n - 1], acc: p.acc[n - 1], t: p.t[n - 1], kind: recent(p, kind) } : null,
    };
  }

  // Wat ben je nu aan het doen? De laatste meters van een lift zijn nog niet ingedeeld.
  function recent(p, kind) {
    const n = p.t.length;
    for (let i = n - 1; i >= 0 && p.t[n - 1] - p.t[i] < 15000; i--) if (kind[i]) return kind[i];
    return 0;
  }

  function movingTime(p, v, i, j) {
    let s = 0;
    for (let q = i + 1; q <= j; q++) if (v[q] > 1) s += Math.min(p.t[q] - p.t[q - 1], 10000);
    return s;
  }

  // Tijd op de piste: korte stops tellen mee, langer dan 3 minuten (hut, lunch) niet.
  function activeTime(p, v, i, j) {
    let s = 0, stil = 0;
    for (let q = i + 1; q <= j; q++) {
      const dt = p.t[q] - p.t[q - 1];
      if (v[q] > 1 && dt < 20000) { if (stil <= CFG.longStop) s += stil; stil = 0; s += dt; } else stil += dt;
    }
    return s + (stil <= CFG.longStop ? stil : 0);
  }

  // Hoogteprofiel: de hele dag in ongeveer `count` punten, keerpunten blijven staan.
  function profile(res, count) {
    const n = res.points; if (!n) return [];
    const keep = new Set([0, n - 1]);
    res.runs.forEach(r => { keep.add(r.i); keep.add(r.j); });
    res.lifts.forEach(l => { keep.add(l.i); keep.add(l.j); });
    res.p.segs.forEach(([a, b]) => { keep.add(a); keep.add(b); });
    const t0 = res.p.t[0], step = (res.p.t[n - 1] - t0) / (count || 300) || 1;
    for (let i = 0, next = t0; i < n; i++) if (res.p.t[i] >= next) { keep.add(i); next = res.p.t[i] + step; }
    return Array.from(keep).sort((a, b) => a - b).map(i => [res.p.t[i], Math.round(res.z[i]), res.kind[i]]);
  }

  // GPX-bestand, te openen in bijna elke kaart- of sportapp.
  function gpx(res, name) {
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const p = res.p;
    return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Pistelog" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>' + esc(name) + '</name>' +
      p.segs.map(([a, b]) => {
        let s = '<trkseg>';
        for (let i = a; i <= b; i++) s += '\n<trkpt lat="' + p.lat[i] + '" lon="' + p.lon[i] + '"><ele>' + res.z[i].toFixed(1) + '</ele><time>' + new Date(p.t[i]).toISOString() + '</time></trkpt>';
        return s + '</trkseg>';
      }).join('') + '</trk></gpx>\n';
  }

  // Ophogen als de rekenregels veranderen: de app rekent bewaarde dagen dan opnieuw uit.
  const VERSIE = 2;

  const api = { VERSIE, CFG, analyse, profile, gpx, dist };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
