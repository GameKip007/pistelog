// Draaien: node --test
const test = require('node:test'), assert = require('node:assert');
const E = require('../docs/engine.js'), D = require('../docs/demo.js');

const near = (got, want, pct, what) => assert.ok(Math.abs(got - want) <= want * pct / 100, `${what}: ${got.toFixed(1)} i.p.v. ${want.toFixed(1)}`);
const go = (plan, o) => { const d = D.day(Object.assign({ plan, start: 1.75e12 }, o)); return { d, r: E.analyse(d.lines) }; };

for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) test('hele dag, variant ' + seed, () => {
  const { d, r } = go(D.DAG, { seed });
  assert.equal(r.stats.runs, d.truth.runs, 'aantal runs');
  near(r.stats.vertical, d.truth.vertical, 3, 'hoogtemeters');
  near(r.stats.skiDist, d.truth.skiDist, 5, 'ski-afstand');
  near(r.stats.maxSpeed, d.truth.maxSpeed, 5, 'topsnelheid');
  near(r.stats.maxAlt, 2806, 0.5, 'hoogste punt');
});

test('zonder snelheid van de GPS-chip', () => {
  const { d, r } = go(D.DAG, { gpsSpeed: false });
  assert.equal(r.stats.runs, d.truth.runs);
  near(r.stats.maxSpeed, d.truth.maxSpeed, 12, 'topsnelheid');
});

test('rommelige GPS', () => {
  const { d, r } = go(D.DAG.filter(x => !x.startsWith('kar')), { noise: 2.5 });
  assert.equal(r.stats.runs, d.truth.runs);
  near(r.stats.skiDist, d.truth.skiDist, 8, 'ski-afstand');
});

test('met de gondel naar beneden is geen run', () => {
  const { r } = go(['gondel', 'terug']);
  assert.equal(r.stats.runs, 0);
  assert.equal(r.lifts.length, 2);
});

test('een uur stilstaan levert niets op', () => {
  const lines = ['R,1000000'];
  for (let i = 0; i < 3600; i++) lines.push([1000000 + i * 1000, 46.98 + Math.sin(i / 40) * 2e-5, 10.31 + Math.cos(i / 55) * 2e-5, 2300 + Math.sin(i / 90) * 6, 6, 5, 0.2].join(','));
  const s = E.analyse(lines).stats;
  assert.equal(s.runs, 0); assert.ok(s.total < 120, 'afstand ' + s.total);
});

test('een GPS-sprong maakt geen topsnelheid', () => {
  const d = D.day({ plan: ['jochlift', 'blauw'], start: 1.75e12 }), lines = d.lines.slice();
  const i = lines.length - 200, f = lines[i].split(','); f[1] = (+f[1] + 0.02).toFixed(6); f[6] = '60'; lines[i] = f.join(',');
  near(E.analyse(lines).stats.maxSpeed, d.truth.maxSpeed, 6, 'topsnelheid');
});

test('pauze telt niet mee in de duur', () => {
  const { d, r } = go(['jochlift', 'blauw', 'PAUZE', 'jochlift', 'blauw']);
  const t = l => +l.split(',')[l[0] === 'R' || l[0] === 'P' ? 1 : 0];
  const all = t(d.lines[d.lines.length - 1]) - t(d.lines[0]);
  assert.equal(all - r.stats.duration, 40 * 60e3);
  assert.equal(r.stats.runs, 2);
});

test('bekende helling van 20 graden wordt ook 20 graden', () => {
  const lines = ['R,1000000']; let t = 1e6, z = 2800, y = 0;
  for (let i = 0; i < 120; i++) { // 12 m/s schuin over de helling, bochten van 10 m breed
    const dy = 9; y += dy; z -= dy * Math.tan(20 * Math.PI / 180);
    lines.push([t += 1000, 47 - y / 111195, 10.3 + Math.sin(y / 12) * 5 / 75800, z, 5, 4, 12].join(','));
  }
  const s = E.analyse(lines).stats;
  assert.equal(s.runs, 1); assert.ok(Math.abs(s.slope - 20) < 1.5, 'helling ' + s.slope);
});

test('lege en korte opnames geven geen fouten', () => {
  for (const l of [[], ['R,5'], ['R,5', 'P,9'], ['R,1000', '2000,47,10,,5,-1,']]) { const r = E.analyse(l); assert.equal(r.stats.runs, 0); E.profile(r); E.gpx(r, 'x'); }
});

test('lunch zonder pauzeknop telt niet als tijd op de piste', () => {
  const d = D.day({ plan: ['jochlift', 'blauw'], start: 1.75e12 });
  const kaal = E.analyse(d.lines).stats, half = Math.floor(d.lines.length * 0.8), laat = [];
  const z = d.lines[half].split(','), t0 = +z[0];
  for (let i = 1; i <= 3600; i++) laat.push([t0 + i * 1000, z[1], z[2], z[3], 5, 4, 0].join(','));
  const na = d.lines.slice(half + 1).map(l => { const f = l.split(','), k = l[0] === 'P' ? 1 : 0; f[k] = +f[k] + 3600e3; return f.join(','); });
  const s = E.analyse(d.lines.slice(0, half + 1).concat(laat, na)).stats;
  assert.equal(s.runs, 1); assert.ok(Math.abs(s.skiTime - kaal.skiTime) < 60000, 'op de piste ' + s.skiTime + ' / ' + kaal.skiTime);
});

test('gat in de GPS plakt niet aan een run', () => {
  const d = D.day({ plan: ['jochlift', 'blauw', 'PAUZE', 'jochlift', 'blauw'], start: 1.75e12 });
  const r = E.analyse(d.lines.filter((l, i) => i === 0 || !/^[RP]/.test(l)));
  assert.equal(r.stats.runs, 2); assert.ok(r.runs[0].t1 - r.runs[0].t0 < 20 * 60e3);
});

test('live: weet of je in de lift zit of aan het skien bent', () => {
  const d = D.day({ plan: ['jochlift', 'blauw'], start: 1.75e12 }), r = E.analyse(d.lines);
  const deel = t => E.analyse(d.lines.filter(l => +l.split(',')[l[0] === 'R' || l[0] === 'P' ? 1 : 0] <= t)).now.kind;
  const l = r.lifts[0], x = r.runs[0];
  assert.equal(deel((r.p.t[l.i] + r.p.t[l.j]) / 2), 2);
  assert.equal(deel(x.t0 + (x.t1 - x.t0) * 0.4), 1);
});

// Nagemaakt naar een echte testrit: trein, hoogte begint 30 m te hoog en zakt dan langzaam.
// wissel: hoeveel de snelheid op en neer gaat (een skier is nooit zo gelijkmatig als een gondel)
function rit({ km, van, naar, kmu, hobbel = 0, wissel = 0 }) {
  const lines = ['R,1000000'], v0 = kmu / 3.6; let t = 1e6, s = 0;
  for (let i = 0; s < km * 1000; i++) {
    const v = v0 * (1 + wissel * Math.sin(i / 11)); s += v;
    const f = Math.min(1, s / (km * 1000)), z = van + (naar - van) * f + Math.sin(i / 9) * hobbel * Math.max(0, 1 - f * 4);
    lines.push([t += 1000, (51.44 + f * km / 111.195).toFixed(6), 5.48, z.toFixed(1), 3, 4, (v * Math.min(1, i / 60)).toFixed(2)].join(','));
  }
  return E.analyse(lines).stats;
}
test('een treinrit is geen run', () => {
  const s = rit({ km: 17.3, van: 48, naar: 8, kmu: 136, hobbel: 8 });
  assert.equal(s.runs, 0); assert.equal(s.maxSpeed, 0); assert.ok(Math.abs(s.total - 17300) < 400, 'totaal ' + s.total);
});
test('de skibus door het dal is geen run', () => assert.equal(rit({ km: 10, van: 1584, naar: 1377, kmu: 55 }).runs, 0));
test('hard skien mag: 130 km/u op een steile piste telt volledig', () => { const s = rit({ km: 6, van: 2800, naar: 1400, kmu: 115, wissel: 0.15 }); assert.equal(s.runs, 1); assert.ok(s.maxSpeed > 128 && s.maxSpeed < 135, 'top ' + s.maxSpeed); });
test('een oefenweide van 6% telt wel', () => assert.equal(rit({ km: 0.7, van: 1442, naar: 1400, kmu: 15, wissel: 0.15 }).runs, 1));
test('een vlak bospad van 4% telt wel', () => assert.equal(rit({ km: 2, van: 1480, naar: 1400, kmu: 22, wissel: 0.15 }).runs, 1));

test('snelste punt ligt in de run en hoort bij de topsnelheid', () => {
  const { r } = go(D.DAG, { seed: 4 });
  for (const x of r.runs) { assert.ok(x.top >= x.i && x.top <= x.j); assert.equal(r.v[x.top] * 3.6, x.max); assert.equal(r.p.t[x.top], x.tTop); }
});
