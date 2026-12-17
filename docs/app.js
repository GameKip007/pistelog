(function () {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const nf = (x, d = 0) => x === null || x === undefined || !isFinite(x) ? '–' : x.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
  const km = (m, d = 1) => nf(m / 1000, d);
  const two = n => String(n).padStart(2, '0');
  const hms = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 3600) + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60); };
  const hm = ms => { const m = Math.round(ms / 60000); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' u ' + two(m % 60); };
  const klok = t => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  const datum = (t, o) => new Date(t).toLocaleDateString('nl-NL', o || { weekday: 'long', day: 'numeric', month: 'long' });
  const hoofd = s => s[0].toUpperCase() + s.slice(1);
  const dagVan = t => { const d = new Date(t); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); };
  const seizoen = t => { const d = new Date(t), y = d.getFullYear() - (d.getMonth() < 7 ? 1 : 0); return y + '/' + (y + 1); };
  const mv = n => n === 1 ? ' run' : ' runs';
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* mag */ } } };
  const PIJL = '<svg class="pijl" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';

  const S = { tab: 'vandaag', state: 'idle', id: null, lines: [], res: null, dagen: [], detail: null, error: null, kaartbron: null, run: null, maat: store.get('maat') || 'vertical' };

  /* ---------- tegels ---------- */
  // De waarden waarvoor een record bestaat: naam, waarde uit de dagcijfers, weergave.
  const RECORDS = {
    maxSpeed: ['Max speed', x => nf(x, 1) + ' km/h'], skiDist: ['Ski distance', x => km(x) + ' km'], vertical: ['Ski vertical', x => nf(x) + ' m'],
    runs: ['Runs', x => nf(x)], slope: ['Slope', x => nf(x) + '°'], maxAlt: ['Max altitude', x => nf(x) + ' m'],
  };
  // Welke cijfers van deze dag zijn hoger dan op alle andere dagen? Geeft [sleutel, waarde, vorige dag].
  function records(d) {
    const rest = S.dagen.filter(x => x.id !== d.id && x.stats.runs);
    if (!rest.length || !d.stats.runs || d.voorbeeld) return [];
    return Object.keys(RECORDS).map(k => [k, d.stats[k], rest.reduce((a, b) => b.stats[k] > a.stats[k] ? b : a)])
      .filter(([k, w, v]) => w > v.stats[k] && RECORDS[k][1](w) !== RECORDS[k][1](v.stats[k]));
  }
  const snelste = runs => runs.reduce((a, r, i) => a < 0 || r.max > runs[a].max ? i : a, -1);

  function tegels(s, runs, rec, klikbaar) {
    const top = snelste(runs), om = top >= 0 && runs[top].tTop;
    const rest = Math.max(0, s.duration - s.skiTime - s.liftTime), w = x => Math.max(0.5, x / (s.duration || 1) * 100);
    const hoek = Math.min(50, s.slope), ry = 42 - Math.tan(hoek * Math.PI / 180) * 70;
    const label = naam => rec && rec.some(([k]) => RECORDS[k][0] === naam) ? ' <i class="record">record</i>' : '';
    const t = (naam, waarde, eenheid, bij, extra) => `<div class="tegel ${extra || ''}"${klikbaar && naam === 'Max speed' && om ? ` data-run="${top}" role="button" tabindex="0" aria-label="Snelste punt op de kaart tonen"` : ''}><span class="naam">${naam}${label(naam)}${klikbaar && naam === 'Max speed' && om ? PIJL : ''}</span><span class="waarde">${waarde}${eenheid ? `<small>${eenheid}</small>` : ''}</span>${bij}</div>`;
    const bij = (...p) => '<div class="bij">' + p.map(([n, v, k]) => `<span class="${k || ''}">${n} <b>${v}</b></span>`).join('') + '</div>';
    return '<div class="tegels">' +
      t('Max speed', nf(s.maxSpeed, 1), 'km/h', bij(['gemiddeld', nf(s.avgSpeed, 1)], ...(om ? [['om', klok(om)]] : [])), 'top') +
      t('Ski distance', km(s.skiDist), 'km', bij(['lift', km(s.liftDist)], ['totaal', km(s.total)]), 'top') +
      t('Ski vertical', nf(s.vertical), 'm', bij(['omhoog', nf(s.climb)])) +
      t('Max altitude', nf(s.maxAlt), 'm', bij(['laagste', nf(s.minAlt)], ['verschil', s.maxAlt === null ? '–' : nf(s.maxAlt - s.minAlt), 'alleen-dag'])) +
      t('Runs', s.runs, '', `<div class="bollen">${runs.map(r => `<i class="bol bg-${r.grade}"></i>`).join('')}</div>`) +
      t('Slope', nf(s.slope) + '°', '', bij(['gemiddeld', nf(s.avgSlope) + '°']) +
        (s.runs ? `<svg class="hoek" viewBox="0 0 72 44" preserveAspectRatio="xMinYMax meet" aria-hidden="true"><path d="M0 42H70V${Math.max(1, ry).toFixed(1)}Z" fill="currentColor"/></svg>` : '')) +
      `<div class="tegel breed"><span class="naam">Duration</span><span class="waarde">${hms(s.duration)}</span>
        <div class="balk"><i class="k1" style="width:${w(s.skiTime)}%"></i><i class="k2" style="width:${w(s.liftTime)}%"></i><i class="k3" style="width:${w(rest)}%"></i></div>
        <div class="uitleg"><span><i class="k1"></i>op de piste <b>${hm(s.skiTime)}</b></span><span><i class="k2"></i>in de lift <b>${hm(s.liftTime)}</b></span><span><i class="k3"></i>overig <b>${hm(rest)}</b></span></div></div>` +
      '</div>';
  }

  /* ---------- berg: hoogteprofiel ---------- */
  const KL = { blauw: '#1463e6', rood: '#de1f33', zwart: '#14191c' };
  function berg(svg, pts, runs, o) {
    o = o || {};
    const W = svg.clientWidth || 360, H = svg.clientHeight || 170;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    if (pts.length < 2) { svg.innerHTML = ''; return null; }
    const as = o.assen, onder = as ? 24 : 0, boven = o.boven || (as ? 14 : 10);
    const t0 = pts[0][0], t1 = Math.max(pts[pts.length - 1][0], t0 + 60000);
    let lo = Infinity, hi = -Infinity; for (const p of pts) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
    if (hi - lo < 120) { const m = (hi + lo) / 2; lo = m - 60; hi = m + 60; }
    const voet = lo - (hi - lo) * (as ? 0.12 : 0.22);
    const L0 = as ? 56 : 0, W1 = W - (o.punt ? 14 : as ? 6 : 0), x = t => L0 + (t - t0) / (t1 - t0) * (W1 - L0), y = z => boven + (hi - z) / (hi - voet) * (H - onder - boven);
    const pad = a => a.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('');
    let s = `<path d="${pad(pts)}${as ? '' : 'H' + W}V${H - onder}H${L0}Z" fill="#fff"/>` + (as ? `<rect y="${H - onder}" width="${W}" height="${onder}" fill="#fff"/>` : '');
    if (as) {
      const stap = [100, 200, 250, 500, 1000].find(q => (hi - voet) / q <= 4) || 1000;
      for (let z = Math.ceil(voet / stap) * stap; z < hi; z += stap) if (y(z) < H - onder - 12) s += `<line x1="${L0}" x2="${W1}" y1="${y(z)}" y2="${y(z)}" stroke="#14191c" stroke-opacity=".16"/><text x="${L0 - 6}" y="${y(z) + 4}" text-anchor="end">${nf(z)}</text>`;
    }
    for (const r of runs) {
      const a = pts.filter(p => p[0] >= r.t0 && p[0] <= r.t1); if (a.length < 2) continue;
      const d = pad(a);
      s += `<path d="${d}" fill="none" stroke="#fff" stroke-width="${o.mini ? 0 : 6}" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${KL[r.grade]}" stroke-width="${o.mini ? 1.6 : 3}" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    if (as) {
      const uren = (t1 - t0) / 3600e3, st = uren > 7 ? 2 : uren > 1.5 ? 1 : uren > 0.6 ? 0.5 : 0.25, d = new Date(t0);
      d.setMinutes(0, 0, 0);
      for (let t = +d; t < t1; t += st * 3600e3) { const q = x(t); if (q > L0 + 4 && q < W - 18) s += `<text x="${q}" y="${H - 8}" text-anchor="middle">${klok(t)}</text>`; }
    }
    if (o.punt) { const p = pts[pts.length - 1]; s += `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="6" fill="#14191c" stroke="#fff" stroke-width="2"/>`; }
    if (as) s += '<g class="haar"></g>';
    svg.innerHTML = s;
    return { x, y, t0, t1, L0, W1, H };
  }
  // Een rustige bergrug voor als er nog geen dagen zijn.
  const RUG = [[0, 30], [6, 44], [11, 38], [19, 66], [24, 58], [31, 88], [36, 74], [41, 80], [49, 46], [55, 58], [60, 52], [69, 97], [74, 82], [79, 88], [87, 54], [93, 62], [100, 40]].map(([a, b]) => [a * 36e4, b * 12, 0]);

  /* ---------- vandaag ---------- */
  let kopStand = '';
  function vandaag() {
    const rust = S.state === 'idle', lucht = $('#live-lucht'), kop = $('#live-kop');
    document.body.classList.toggle('met-knoppen', !rust && S.tab === 'vandaag');
    lucht.classList.toggle('rust', rust);
    if (rust) {
      const laatste = S.dagen[0];
      kopStand = 'rust';
      kop.innerHTML = `<div class="kop"><h1>${hoofd(datum(Date.now()))}</h1>
        ${laatste ? `<button class="vorige" data-dag="${esc(laatste.id)}">Vorige keer: <b>${esc(titel(laatste))}</b><br>${nf(laatste.stats.maxSpeed, 1)} km/h, ${km(laatste.stats.skiDist)} km, ${laatste.stats.runs}${mv(laatste.stats.runs)}</button>` : '<button class="vorige" data-doe="voorbeeld"><b>Bekijk een voorbeelddag</b></button>'}
        <button class="grootknop" data-doe="start">Start</button>
        <p class="onder-start">${Gps.kind === 'native' ? 'Na het starten mag je telefoon op slot.' : 'Webversie: meet alleen zolang je scherm aan is.'}</p></div>`;
      berg($('#live-berg'), laatste ? laatste.profiel : RUG, laatste ? laatste.runs : [], { boven: 30 });
      $('#live-tegels').innerHTML = ''; $('#knoppen').innerHTML = '';
      return;
    }
    const r = S.res, s = r.stats, nu = r.now, oud = !nu || Date.now() - nu.t > 12000, pauze = S.state === 'pause';
    if (kopStand !== S.state) {
      kopStand = S.state;
      kop.innerHTML = '<div class="kop"><div class="status"><span id="st"></span><span id="gps"></span></div><div class="nu"><div class="snel"><span id="snel"></span><small>km/h</small></div><div class="hoog"><span>hoogte</span><b id="hoog"></b></div></div><div id="letop"></div></div>';
      $('#knoppen').innerHTML = '<div>' + (pauze ? '<button class="knop oranje" data-doe="hervat">Hervat</button>' : '<button class="knop" data-doe="pauze">Pauze</button>') + '<button class="knop vol" data-doe="stop">Stop</button>' +
        (Gps.kind === 'web' && !pauze ? '<button class="knop" data-doe="zak">Zakstand</button>' : '') + '</div>';
    }
    const bezig = r.runs.length && nu && nu.kind === 1;
    $('#st').textContent = pauze ? 'Gepauzeerd' : oud ? 'Wacht op GPS' : nu.speed < 3 ? 'Je staat stil' : bezig ? 'Run ' + r.runs.length : nu.kind === 2 ? 'In de lift' : 'Onderweg';
    $('#gps').textContent = pauze ? '' : oud ? '' : 'GPS ± ' + nf(nu.acc) + ' m';
    $('#snel').textContent = pauze || oud ? '0' : nf(nu.speed);
    $('#hoog').textContent = nu && nu.alt !== null ? nf(nu.alt) + ' m' : '–';
    const let_op = S.error === 'denied' ? 'SKI MOTION mag je locatie niet gebruiken. Zet dit aan bij Instellingen > Privacy en beveiliging > Locatievoorzieningen.'
      : S.error === 'reduced' ? 'Exacte locatie staat uit. Zet die aan bij Instellingen > SKI MOTION > Locatie, anders klopt je snelheid niet.'
      : S.error === 'nogps' ? 'Deze browser geeft geen locatie door.' : S.gat ? S.gat : '';
    $('#letop').innerHTML = let_op ? `<p class="let-op">${esc(let_op)}</p>` : '';
    berg($('#live-berg'), Engine.profile(r, 300), r.runs, { punt: 1, boven: 14 });
    $('#live-tegels').innerHTML = tegels(s, r.runs);
  }

  let bezigMetPull = false, laatsteKaart = 0;
  async function tik(dwing) {
    if (S.state === 'idle' || bezigMetPull || (document.visibilityState !== 'visible' && !dwing)) return;
    bezigMetPull = true;
    try {
      const nieuw = S.state === 'rec' || dwing ? await Gps.pull(S.lines.length) : [];
      if (nieuw.length) {
        // webversie: laat zien als er een gat zit omdat het scherm uit was
        if (Gps.kind === 'web' && S.lines.length) {
          const a = +S.lines[S.lines.length - 1].split(',')[0], b = +nieuw[0].split(',')[0];
          if (a > 1e6 && b - a > 60000) S.gat = `${Math.round((b - a) / 60000)} min gemist: je scherm was uit of de app stond op de achtergrond.`;
        }
        S.lines.push(...nieuw);
      }
      const st = await Gps.status(); S.error = st.error || null;
      S.res = Engine.analyse(S.lines, { now: Date.now() });
      if (S.tab === 'vandaag') vandaag();
      if (S.tab === 'kaart' && !S.kaartbron && Date.now() - laatsteKaart > 4000) { laatsteKaart = Date.now(); tekenRoute(false); }
    } catch (e) { console.error(e); }
    bezigMetPull = false;
  }

  /* ---------- starten, pauzeren, stoppen ---------- */
  async function start(id, lines) {
    S.gat = null; S.error = null;
    const r = await Gps.start(id, lines);
    if (r && r.ok === false) { melding('Starten lukt niet: ' + (r.error || 'onbekende fout')); return; }
    S.state = 'rec'; S.id = id; S.lines = []; S.kaartbron = null; S.run = null;
    S.res = Engine.analyse([]);
    await tik(true); vandaag(); wissel('vandaag');
  }
  async function startKnop() {
    const vandaagAl = S.dagen.find(d => dagVan(d.stats.started) === dagVan(Date.now()));
    if (!vandaagAl) return start('d' + Date.now(), []);
    const k = await blad(`<h2>Je hebt vandaag al opgenomen</h2><p>${esc(titel(vandaagAl))}: ${vandaagAl.stats.runs}${mv(vandaagAl.stats.runs)}, ${km(vandaagAl.stats.skiDist)} km.</p>
      <button class="knop vol" value="verder">Verder met deze dag</button><button class="knop" value="nieuw">Nieuwe opname</button><button class="knop" value="">Annuleren</button>`);
    if (k.keus === 'verder') return start(vandaagAl.id, ((await Gps.get('dag-' + vandaagAl.id)) || '').split('\n').filter(Boolean));
    if (k.keus === 'nieuw') return start('d' + Date.now(), []);
  }
  async function pauze() { await Gps.pause(); await tik(true); S.state = 'pause'; vandaag(); }
  async function hervat() { await Gps.resume(); S.state = 'rec'; await tik(true); vandaag(); }

  async function stop() {
    await tik(true);
    const s = S.res.stats, al = S.dagen.find(d => d.id === S.id);
    if (S.res.points < 10) {
      const k = await blad('<h2>Er is nog bijna niets gemeten</h2><p>Opslaan heeft nog geen zin.</p><button class="knop vol" value="">Doorgaan met opnemen</button><button class="knop weg" value="weg">Opname weggooien</button>');
      if (k.keus === 'weg') await klaar();
      return;
    }
    const p = blad(`<h2>Klaar met skiën?</h2><p>${s.runs}${mv(s.runs)}, ${km(s.skiDist)} km, ${hms(s.duration)}. Tot je opslaat, loopt de opname door.</p>
      <label>Skigebied<input id="plaats" maxlength="60" autocomplete="off" placeholder="Bijvoorbeeld Ischgl" value="${esc(al ? al.plaats : '')}"></label>
      <button class="knop oranje" value="bewaar">Opslaan en stoppen</button><button class="knop" value="">Verder skiën</button><button class="knop weg" value="weg">Opname weggooien</button>`);
    if (!al) plaatsnaam(S.res).then(n => { const i = $('#plaats'); if (n && i && !i.value) i.value = n; });
    const k = await p;
    if (k.keus === 'weg') {
      const z = await blad(`<h2>Deze opname echt weggooien?</h2><p>${s.runs}${mv(s.runs)} en ${km(s.skiDist)} km zijn dan weg. Dit kan niet ongedaan worden gemaakt.</p><button class="knop vol" value="">Bewaren</button><button class="knop weg" value="ja">Weggooien</button>`);
      if (z.keus === 'ja') await klaar();
      return;
    }
    if (k.keus !== 'bewaar') return;
    await Gps.stop(); S.state = 'pause'; await tik(true);
    const dag = samenvatting(S.id, (k.velden.plaats || '').trim(), S.lines);
    try {
      await Gps.put('dag-' + dag.id, S.lines.join('\n'));
      S.dagen = S.dagen.filter(d => d.id !== dag.id).concat(dag); await bewaarIndex();
    } catch (e) { melding('Opslaan mislukt. Je opname staat op pauze en is nog niet weg.'); vandaag(); return; }
    await klaar();
    wissel('dagen'); await openDag(dag.id);
    const rec = records(dag);
    if (rec.length) blad(`<h2>${rec.length === 1 ? 'Nieuw record' : rec.length + ' nieuwe records'}</h2><dl class="recs">${rec.map(([k, w, v]) => `<div><dt>${RECORDS[k][0]}<small>was ${RECORDS[k][1](v.stats[k])} op ${esc(titel(v))}</small></dt><dd>${RECORDS[k][1](w)}</dd></div>`).join('')}</dl><button class="knop vol" value="">Dag bekijken</button>`);
  }
  async function klaar() { await Gps.clear(); S.state = 'idle'; S.id = null; S.lines = []; S.res = null; S.gat = null; vandaag(); }

  function samenvatting(id, plaats, lines) {
    const r = Engine.analyse(lines);
    return { id, plaats, versie: Engine.VERSIE, stats: r.stats, profiel: Engine.profile(r, 140), runs: r.runs.map(({ t0, t1, tTop, drop, dist, max, slope, avgSlope, grade, time }) => ({ t0, t1, tTop, drop, dist, max, slope, avgSlope, grade, time })) };
  }
  // Na een update met andere rekenregels: bewaarde dagen opnieuw uitrekenen uit de ruwe metingen.
  async function bijwerken() {
    let gedaan = false;
    for (let i = 0; i < S.dagen.length; i++) {
      const d = S.dagen[i]; if (d.versie === Engine.VERSIE) continue;
      try {
        const lines = ((await Gps.get('dag-' + d.id)) || '').split('\n').filter(Boolean);
        if (lines.length < 10) continue; // geen metingen gevonden: oude cijfers laten staan
        S.dagen[i] = samenvatting(d.id, d.plaats, lines); gedaan = true;
      } catch (e) { console.error(e); }
    }
    if (gedaan) await bewaarIndex();
  }
  async function bewaarIndex() { S.dagen.sort((a, b) => b.stats.started - a.stats.started); await Gps.put('dagen', JSON.stringify(S.dagen)); }
  async function plaatsnaam(r) {
    if (!r.points) return '';
    try {
      const c = new AbortController(); setTimeout(() => c.abort(), 6000);
      const q = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=13&accept-language=nl&lat=${r.p.lat[0].toFixed(3)}&lon=${r.p.lon[0].toFixed(3)}`, { signal: c.signal });
      const a = (await q.json()).address || {}; return a.village || a.town || a.city || a.municipality || '';
    } catch (e) { return ''; }
  }

  /* ---------- dagen ---------- */
  function nummer(d) { const z = seizoen(d.stats.started); return S.dagen.filter(x => seizoen(x.stats.started) === z && x.stats.started <= d.stats.started).length; }
  const titel = d => (d.voorbeeld ? 'Voorbeelddag' : 'Dag ' + nummer(d)) + (d.plaats ? ', ' + d.plaats : '');

  const MATEN = {
    maxSpeed: ['Snelheid', 'Topsnelheid per dag in km/h', d => d.stats.maxSpeed, 0], skiDist: ['Afstand', 'Geskiede kilometers per dag', d => d.stats.skiDist / 1000, 0],
    vertical: ['Hoogte', 'Hoogtemeters omlaag per dag', d => d.stats.vertical, 0], runs: ['Runs', 'Runs per dag', d => d.stats.runs, 0], slope: ['Helling', 'Steilste stuk per dag in graden', d => d.stats.slope, 0],
  };
  let seizoenKeus = null;
  function dagen() {
    const el = $('#dagen');
    if (!S.dagen.length) {
      el.innerHTML = `<div class="kopje"><h1>Dagen</h1></div><div class="leeg"><h2>Nog geen skidagen</h2><p>Elke dag die je opslaat, komt hier te staan met je route, runs en records.</p><div class="rijtje"><button class="knop vol" data-doe="voorbeeld">Voorbeelddag bekijken</button><button class="knop" data-doe="import">Back-up terugzetten</button></div></div>`;
      return;
    }
    const alle = [...new Set(S.dagen.map(d => seizoen(d.stats.started)))];
    if (!alle.includes(seizoenKeus)) seizoenKeus = alle[0];
    const D = S.dagen.filter(d => seizoen(d.stats.started) === seizoenKeus), som = f => D.reduce((a, d) => a + f(d.stats), 0), max = f => Math.max(...D.map(d => f(d.stats) || 0));
    const b = (w, e, n) => `<div><b>${w}${e ? `<small>${e}</small>` : ''}</b><span>${n}</span></div>`;
    el.innerHTML = `<div class="kopje"><h1>Seizoen ${seizoenKeus}</h1>${alle.length > 1 ? `<div class="keuze" style="margin-top:12px">${alle.slice(0, 4).map(z => `<button data-seizoen="${z}" aria-pressed="${z === seizoenKeus}">${z}</button>`).join('')}</div>` : ''}</div>
      <div class="blok"><div class="totaal">${b(D.length, '', D.length === 1 ? 'dag' : 'dagen')}${b(som(s => s.runs), '', 'runs')}${b(km(som(s => s.skiDist), 0), 'km', 'geskied')}${b(nf(som(s => s.vertical)), 'm', 'naar beneden')}${b(nf(max(s => s.maxSpeed), 1), 'km/h', 'record')}${b(nf(max(s => s.maxAlt)), 'm', 'hoogste punt')}</div>
      ${D.length > 1 ? `<div class="vooruit"><h2 id="maat-titel"></h2><div class="keuze">${Object.entries(MATEN).map(([k, m]) => `<button data-maat="${k}" aria-pressed="${k === S.maat}">${m[0]}</button>`).join('')}</div><svg id="staven" role="img"></svg></div>` : ''}</div>
      ${D.map(d => `<button class="dag" data-dag="${esc(d.id)}"><svg class="mini" data-mini="${esc(d.id)}" aria-hidden="true"></svg><span><strong>${esc(titel(d))}</strong><em>${hoofd(datum(d.stats.started, { weekday: 'short', day: 'numeric', month: 'short' }))}, ${d.stats.runs}${mv(d.stats.runs)}, ${hm(d.stats.duration)}</em><span class="cijfers"><span>${nf(d.stats.maxSpeed, 1)} km/h</span><span>${km(d.stats.skiDist)} km</span><span>${nf(d.stats.vertical)} m</span></span></span>${PIJL}</button>`).join('')}
      <div class="blok"><div class="rijtje"><button class="knop" data-doe="export">Back-up maken</button><button class="knop" data-doe="import">Back-up terugzetten</button></div><p class="noot">Je dagen staan alleen op deze telefoon. Maak na je vakantie een back-up.</p></div>`;
    $$('#dagen .mini').forEach(m => { const d = S.dagen.find(x => x.id === m.dataset.mini); berg(m, d.profiel, d.runs, { mini: 1, boven: 8 }); });
    staven(D.slice().reverse());
  }
  function staven(D) {
    const svg = $('#staven'); if (!svg) return;
    const [, naam, f] = MATEN[S.maat] || MATEN.vertical, W = svg.clientWidth, H = svg.clientHeight, n = D.length;
    $('#maat-titel').textContent = naam; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('aria-label', naam + ': ' + D.map(d => nf(f(d))).join(', '));
    const w = D.map(f), top = Math.max(...w, 1), plek = Math.min(W / n, 64), breed = Math.min(24, plek - 6), y = v => 24 + (1 - v / top) * (H - 48), beste = w.indexOf(Math.max(...w));
    let s = `<line x1="0" x2="${W}" y1="${H - 24}" y2="${H - 24}" stroke="var(--lijn)"/>`;
    D.forEach((d, i) => {
      const x = i * plek + (plek - breed) / 2, yy = y(w[i]), h = Math.max(1, H - 24 - yy), r = Math.min(4, h, breed / 2);
      s += `<g data-dag="${esc(d.id)}"><rect x="${i * plek}" y="0" width="${plek}" height="${H}" fill="transparent"/><path d="M${x} ${H - 24}V${yy + r}Q${x} ${yy} ${x + r} ${yy}H${x + breed - r}Q${x + breed} ${yy} ${x + breed} ${yy + r}V${H - 24}Z" fill="${i === beste ? 'var(--paal)' : 'var(--inkt)'}"/>`;
      if (i === beste || (i === n - 1 && Math.abs(i - beste) * plek > 46) || plek > 48) s += `<text class="sterk" x="${Math.min(W - 18, Math.max(18, x + breed / 2))}" y="${yy - 6}" text-anchor="middle">${nf(w[i])}</text>`;
      if (plek > 20 || i % 5 === 0) s += `<text x="${x + breed / 2}" y="${H - 6}" text-anchor="middle">${i + 1}</text>`;
      s += '</g>';
    });
    svg.innerHTML = s;
  }

  /* ---------- dagdetail ---------- */
  let mini = null;
  async function openDag(id) {
    let d, lines;
    if (id === 'voorbeeld') {
      const t = new Date(); t.setHours(9, 31, 0, 0); if (t > Date.now()) t.setDate(t.getDate() - 1);
      lines = Demo.day({ start: +t }).lines; d = samenvatting('voorbeeld', 'Ischgl', lines); d.voorbeeld = true;
    } else {
      d = S.dagen.find(x => x.id === id); if (!d) return;
      lines = ((await Gps.get('dag-' + id)) || '').split('\n').filter(Boolean);
    }
    const r = Engine.analyse(lines);
    if (!r.points) r.stats = d.stats;
    S.detail = { d, r, lines }; S.kaartbron = S.detail; S.run = null;
    if (S.tab !== 'dagen') wissel('dagen');
    toonDetail();
  }
  function toonDetail() {
    const { d, r } = S.detail, el = $('#detail'), runs = r.points ? r.runs : d.runs;
    $('#dagen').hidden = true; el.hidden = false; el.scrollTop = 0;
    el.innerHTML = `<div class="lucht"><div class="kop"><button class="terug" data-doe="terug"><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>Dagen</button>
        ${d.voorbeeld ? '<br><span class="voorbeeld">Voorbeeld met verzonnen metingen</span>' : ''}<h1>${esc(titel(d))}</h1><p id="aflees">${hoofd(datum(d.stats.started))}, ${klok(d.stats.started)} tot ${klok(d.stats.ended)}</p></div><svg class="berg" id="dagberg" role="img" aria-label="Hoogteprofiel van de dag"></svg></div>
      ${tegels(r.stats, runs, records(d), r.points > 0)}
      ${r.points ? '<button data-doe="naar-kaart" style="display:block;width:100%" aria-label="Route op de kaart openen"><div id="minikaart"></div></button>' : ''}
      <div class="blok"><h2>Runs</h2>${runs.length ? `<table class="runs"><thead><tr><th></th><th>Start</th><th>Hoogte</th><th>Afstand</th><th>Top</th><th>Helling</th></tr></thead><tbody>${runs.map((x, i) => `<tr data-run="${i}"><td><span class="schijf bg-${x.grade}" title="${x.grade}">${i + 1}</span></td><td>${klok(x.t0)}</td><td>${nf(x.drop)} m</td><td>${km(x.dist)} km</td><td>${nf(x.max)}</td><td>${nf(x.slope)}°</td></tr>`).join('')}</tbody></table>
        <p class="noot">Top in km/h. De kleur schat SKI MOTION uit de gemeten helling (blauw tot 14°, rood tot 22°, zwart steiler). Dat kan afwijken van het bord langs de piste. Tik op een run voor de kaart.</p>` : '<p class="noot">Geen runs gevonden. Een run telt vanaf 30 hoogtemeters omlaag.</p>'}</div>
      ${d.voorbeeld ? '' : `<div class="blok" style="padding-top:0"><div class="rijtje"><button class="knop" data-doe="hernoem">Skigebied wijzigen</button><button class="knop" data-doe="gpx">GPX-route delen</button><button class="knop weg" data-doe="wis">Dag verwijderen</button></div></div>`}`;
    const prof = r.points ? Engine.profile(r, 420) : d.profiel, svg = $('#dagberg'), as = berg(svg, prof, runs, { assen: 1 });
    if (as) aflezen(svg, as, prof, r, d);
    if (r.points) {
      if (mini) mini.remove();
      mini = L.map('minikaart', { zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false, preferCanvas: true, zoomSnap: 0.25 });
      mini.attributionControl.setPrefix(false); lagen.sat().addTo(mini); teken(mini, r, null, false);
    }
  }
  // Met je vinger over de berg: tijd, hoogte en snelheid op dat moment.
  function aflezen(svg, as, prof, r, d) {
    const kop = $('#aflees'), rust = kop.textContent, haar = svg.querySelector('.haar');
    const op = e => {
      const q = svg.getBoundingClientRect(), x = Math.min(as.W1, Math.max(as.L0, e.clientX - q.left)), t = as.t0 + (x - as.L0) / (as.W1 - as.L0) * (as.t1 - as.t0);
      let a = 0, b = prof.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (prof[m][0] < t) a = m; else b = m; }
      const p = Math.abs(prof[a][0] - t) < Math.abs(prof[b][0] - t) ? prof[a] : prof[b];
      let v = ''; if (r.points) { let i = 0, j = r.points - 1; while (j - i > 1) { const m = (i + j) >> 1; if (r.p.t[m] < p[0]) i = m; else j = m; } v = ', ' + nf(r.v[j] * 3.6) + ' km/h'; }
      haar.innerHTML = `<line x1="${as.x(p[0])}" x2="${as.x(p[0])}" y1="0" y2="${as.H - 24}" stroke="#14191c" stroke-width="1.5"/><circle cx="${as.x(p[0])}" cy="${as.y(p[1])}" r="6" fill="#14191c" stroke="#fff" stroke-width="2"/>`;
      kop.textContent = `${klok(p[0])}: ${nf(p[1])} m${v}`;
    };
    const af = () => { haar.innerHTML = ''; kop.textContent = rust; };
    svg.addEventListener('pointerdown', op); svg.addEventListener('pointermove', op);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(n => svg.addEventListener(n, af));
  }

  /* ---------- kaart ---------- */
  // In de iPhone-app haalt de app zelf de tegels op en bewaart ze, zodat ze ook zonder bereik werken.
  const bron = Gps.kind === 'native' ? '/tegel/' : 'https://';
  const tegel = (u, o) => L.tileLayer(bron + u, Object.assign({ maxZoom: 18 }, o));
  const lagen = {
    sat: () => tegel('server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 17, attribution: 'Satelliet: Esri, Maxar, Earthstar Geographics' }),
    topo: () => tegel('a.tile.opentopomap.org/{z}/{x}/{y}.png', { maxNativeZoom: 17, attribution: '© OpenStreetMap, SRTM, OpenTopoMap (CC-BY-SA)' }),
    leeg: () => L.layerGroup(),
    pistes: () => tegel('tiles.opensnowmap.org/pistes/{z}/{x}/{y}.png', { maxNativeZoom: 16, minZoom: 10, opacity: 0.8, attribution: '© OpenSnowMap.org (CC-BY-SA)' }),
  };
  let kaart = null, grond = null, pisteLaag = null, route = null, ik = null, toppunt = null, laag = store.get('laag') || 'sat', metPistes = store.get('pistes') === '1';

  function teken(map, r, run, houd) {
    const g = L.layerGroup(), P = (a, b) => { const o = []; for (let i = a; i <= b; i++) o.push([r.p.lat[i], r.p.lon[i]]); return o; };
    const licht = map !== kaart || laag === 'sat', flets = run !== null && run !== undefined;
    for (const [a, b] of r.p.segs) for (let i = a; i < b;) {
      const k = r.kind[i]; let j = i; while (j < b && r.kind[j + 1] === k) j++;
      if (k !== 1) L.polyline(P(i, Math.min(b, j + 1)), { color: licht ? '#fff' : '#3a464c', weight: k === 2 ? 2 : 1.5, dashArray: k === 2 ? '5 5' : null, opacity: flets ? 0.35 : 0.9, interactive: false }).addTo(g);
      i = j + 1;
    }
    r.runs.map((x, i) => [x, i]).sort((a, b) => (a[1] === run) - (b[1] === run)).forEach(([x, i]) => {
      const l = P(x.i, x.j);
      if (flets && i !== run) { L.polyline(l, { color: licht ? '#fff' : '#3a464c', weight: 3, opacity: 0.45, interactive: false }).addTo(g); return; }
      L.polyline(l, { color: '#fff', weight: 6.5, opacity: 0.95, interactive: false }).addTo(g);
      L.polyline(l, { color: KL[x.grade], weight: 3.5, interactive: false }).addTo(g);
    });
    // snelste punt van de dag, of van de gekozen run
    const s = flets && r.runs[run] ? run : snelste(r.runs);
    if (map === kaart && s >= 0) {
      const x = r.runs[s], op = toppunt = [r.p.lat[x.top], r.p.lon[x.top]];
      L.circleMarker(op, { radius: 6, color: '#14191c', weight: 2.5, fillColor: '#ff7a1a', fillOpacity: 1, interactive: false }).addTo(g);
      L.marker(op, { icon: L.divIcon({ className: 'toppunt', iconSize: [0, 0], html: `<div><b>${nf(x.max, 1)} km/h</b> om ${klok(x.tTop)}</div>` }), interactive: false, keyboard: false, zIndexOffset: 500 }).addTo(g);
    }
    g.addTo(map);
    if (!houd) {
      const pts = flets && r.runs[run] ? P(r.runs[run].i, r.runs[run].j) : P(0, r.points - 1);
      if (pts.length) map.fitBounds(L.latLngBounds(pts), map === kaart ? { paddingTopLeft: [24, 120], paddingBottomRight: [24, 110], maxZoom: 16 } : { padding: [18, 18], maxZoom: 16 });
    }
    return g;
  }
  // Label van het snelste punt binnen beeld houden als het punt dicht bij de rand ligt.
  function schuifLabel() {
    const el = document.querySelector('.toppunt > div'); if (!el || !toppunt) return;
    const x = kaart.latLngToContainerPoint(toppunt).x, w = el.offsetWidth, W = kaart.getSize().x;
    const links = x < 0 || x > W ? x - w / 2 : Math.max(8, Math.min(W - 8 - w, x - w / 2));
    el.style.transform = `translateX(${(links - x).toFixed(0)}px)`;
  }
  function kaartGegevens() { return S.kaartbron ? S.kaartbron.r : S.state !== 'idle' && S.res ? S.res : null; }
  function zetLaag() {
    if (grond) grond.remove(); grond = (lagen[laag] || lagen.sat)().addTo(kaart);
    if (pisteLaag) pisteLaag.remove(); pisteLaag = metPistes ? lagen.pistes().addTo(kaart) : null;
    $$('#kaartlaag button').forEach(b => b.setAttribute('aria-pressed', b.dataset.laag === laag)); $('#pistes').setAttribute('aria-pressed', metPistes);
  }
  function tekenRoute(passend) {
    if (!kaart) return;
    const r = kaartGegevens();
    $('#deelplek').hidden = S.state === 'idle' || !S.res || !S.res.now;
    if (route) { route.remove(); route = null; } if (ik) { ik.remove(); ik = null; }
    if (r && r.points) {
      route = teken(kaart, r, S.run, !passend); schuifLabel();
      if (!S.kaartbron && S.state === 'rec') ik = L.marker([r.now.lat, r.now.lon], { icon: L.divIcon({ className: 'ikhier', iconSize: [20, 20] }), interactive: false }).addTo(kaart);
    }
    const voet = $('#kaartvoet'), bew = voet.querySelector('.runkeus'), sc = bew ? bew.scrollLeft : 0;
    voet.innerHTML = !r || !r.points ? `<div class="kaartleeg">${S.state === 'rec' ? 'Wacht op de eerste GPS-meting.' : 'Je route verschijnt hier zodra je opneemt of een dag opent.'}</div>`
      : r.runs.length ? `<div class="runkeus">${r.runs.map((x, i) => `<button data-krun="${i}" aria-pressed="${S.run === i}"><span class="schijf bg-${x.grade}">${i + 1}</span><span><b>${nf(x.max)} km/h</b>${nf(x.drop)} m, ${km(x.dist)} km</span></button>`).join('')}</div>` : '';
    const n = voet.querySelector('.runkeus'); if (n) { n.scrollLeft = sc; const a = n.querySelector('[aria-pressed=true]'); if (a && passend) a.scrollIntoView({ inline: 'center', block: 'nearest' }); }
  }
  function openKaart() {
    if (!S.kaartbron && S.state === 'idle' && S.dagen[0]) { openVoorKaart(S.dagen[0]); }
    if (!kaart) {
      kaart = L.map('kaartvlak', { zoomControl: false, preferCanvas: true, zoomSnap: 0.5 }).setView([47.0, 10.6], 8);
      kaart.attributionControl.setPrefix(false); zetLaag(); kaart.on('moveend zoomend resize', schuifLabel);
    }
    kaart.invalidateSize(); tekenRoute(true);
  }
  async function openVoorKaart(d) {
    const lines = ((await Gps.get('dag-' + d.id)) || '').split('\n').filter(Boolean), r = Engine.analyse(lines);
    if (!r.points || S.kaartbron) return; S.kaartbron = { d, r, lines }; if (S.tab === 'kaart') tekenRoute(true);
  }

  /* ---------- algemeen ---------- */
  function wissel(tab) {
    S.tab = tab;
    ['vandaag', 'kaart', 'dagen'].forEach(t => { $('#' + t).hidden = t !== tab; });
    $('#detail').hidden = true;
    $$('nav button').forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    $('#knoppen').hidden = tab !== 'vandaag'; document.body.classList.toggle('met-knoppen', S.state !== 'idle' && tab === 'vandaag');
    if (tab === 'vandaag') vandaag(); if (tab === 'kaart') openKaart(); if (tab === 'dagen') dagen();
  }
  function blad(html) {
    const d = $('#blad'); d.innerHTML = '<form method="dialog">' + html + '</form>'; d.returnValue = '';
    d.showModal(); if (document.activeElement && document.activeElement.matches('input')) document.activeElement.blur();
    return new Promise(ok => d.addEventListener('close', () => ok({ keus: d.returnValue, velden: Object.fromEntries($$('#blad input').map(i => [i.id, i.value])) }), { once: true }));
  }
  let meldTimer; function melding(t) { const m = $('#melding'); m.textContent = t; m.classList.add('aan'); clearTimeout(meldTimer); meldTimer = setTimeout(() => m.classList.remove('aan'), 4500); }

  const DOE = {
    start: startKnop, pauze, hervat, stop, voorbeeld: () => openDag('voorbeeld'),
    terug: () => { S.kaartbron = null; S.detail = null; if (mini) { mini.remove(); mini = null; } wissel('dagen'); },
    'naar-kaart': () => { S.kaartbron = S.detail; S.run = null; wissel('kaart'); },
    zak: () => { $('#zak').hidden = false; },
    async hernoem() {
      const { d } = S.detail, k = await blad(`<h2>Skigebied wijzigen</h2><label>Skigebied<input id="plaats" maxlength="60" autocomplete="off" value="${esc(d.plaats || '')}"></label><button class="knop vol" value="ok">Opslaan</button><button class="knop" value="" type="submit">Annuleren</button>`);
      if (k.keus === 'ok') { d.plaats = k.velden.plaats.trim(); await bewaarIndex(); toonDetail(); }
    },
    async wis() {
      const { d } = S.detail, k = await blad(`<h2>${esc(titel(d))} verwijderen?</h2><p>De metingen en route van ${datum(d.stats.started)} zijn dan weg. Dit kan niet ongedaan worden gemaakt.</p><button class="knop vol" value="">Bewaren</button><button class="knop weg" value="ja">Verwijderen</button>`);
      if (k.keus !== 'ja') return;
      S.dagen = S.dagen.filter(x => x.id !== d.id); await bewaarIndex(); await Gps.del('dag-' + d.id); DOE.terug(); melding('Dag verwijderd.');
    },
    gpx: () => { const { d, r } = S.detail; Gps.share(('SKI MOTION ' + dagVan(d.stats.started) + ' ' + (d.plaats || '')).trim().replace(/[^\p{L}\d ._-]/gu, '') + '.gpx', Engine.gpx(r, titel(d))); },
    async export() {
      const uit = { app: 'pistelog', v: 1, dagen: [] };
      for (const d of S.dagen) uit.dagen.push({ id: d.id, plaats: d.plaats, lines: (await Gps.get('dag-' + d.id)) || '' });
      Gps.share('SKI MOTION back-up ' + dagVan(Date.now()) + '.json', JSON.stringify(uit));
    },
    import() {
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
      i.onchange = async () => {
        try {
          const j = JSON.parse(await i.files[0].text()); if (j.app !== 'pistelog') throw 0;
          let n = 0;
          for (const d of j.dagen) { if (S.dagen.some(x => x.id === d.id)) continue; const l = String(d.lines).split('\n').filter(Boolean), s = samenvatting(String(d.id).replace(/[^\w-]/g, ''), String(d.plaats || ''), l); if (!s.stats.started) continue; await Gps.put('dag-' + s.id, l.join('\n')); S.dagen.push(s); n++; }
          await bewaarIndex(); dagen(); melding(n + (n === 1 ? ' dag' : ' dagen') + ' teruggezet.');
        } catch (e) { melding('Dit is geen back-up van SKI MOTION.'); }
      };
      i.click();
    },
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-doe],[data-tab],[data-dag],[data-run],[data-krun],[data-laag],[data-maat],[data-seizoen]'); if (!b) return;
    const q = b.dataset;
    if (q.doe) DOE[q.doe]();
    else if (q.tab) { if (q.tab === 'dagen' && S.tab !== 'dagen' && S.detail) { wissel('dagen'); toonDetail(); } else { if (q.tab === 'dagen') { S.detail = null; S.kaartbron = null; } if (q.tab === 'kaart' && S.state !== 'idle' && S.tab === 'vandaag') S.kaartbron = null; wissel(q.tab); } }
    else if (q.dag) openDag(q.dag);
    else if (q.run) { S.run = +q.run; S.kaartbron = S.detail; wissel('kaart'); }
    else if (q.krun) { S.run = S.run === +q.krun ? null : +q.krun; tekenRoute(true); }
    else if (q.laag) { laag = q.laag; store.set('laag', laag); zetLaag(); tekenRoute(false); }
    else if (q.maat) { S.maat = q.maat; store.set('maat', q.maat); $$('[data-maat]').forEach(x => x.setAttribute('aria-pressed', x === b)); staven(S.dagen.filter(d => seizoen(d.stats.started) === seizoenKeus).reverse()); }
    else if (q.seizoen) { seizoenKeus = q.seizoen; dagen(); }
  });
  // "Gereed" op het toetsenbord sluit alleen het toetsenbord, niet je skidag
  $('#blad').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); e.target.blur(); } });
  $('#pistes').onclick = () => { metPistes = !metPistes; store.set('pistes', metPistes ? '1' : '0'); zetLaag(); };
  // Je plek delen: jij kiest daarna zelf naar wie, er gaat niets vanzelf weg.
  $('#deelplek').onclick = () => {
    const n = S.res && S.res.now; if (!n) return;
    const oud = Date.now() - n.t > 60000;
    Gps.shareText(`${oud ? 'Mijn laatste plek, gemeten om ' + klok(n.t) : 'Ik ben nu hier (' + klok(n.t) + ')'}${n.alt === null ? '' : ', op ' + nf(n.alt) + ' m hoogte'}: https://maps.google.com/?q=${n.lat.toFixed(5)},${n.lon.toFixed(5)}`).then(x => { if (x === 'gekopieerd') melding('Je locatie is gekopieerd. Plak hem in een bericht.'); });
  };
  $('#centreer').onclick = () => { S.run = null; tekenRoute(true); };
  // zakstand: twee seconden vasthouden om terug te gaan
  let vast; const zak = $('#zak');
  zak.addEventListener('pointerdown', () => { vast = setTimeout(() => { zak.hidden = true; }, 2000); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => zak.addEventListener(n, () => clearTimeout(vast)));
  zak.addEventListener('contextmenu', e => e.preventDefault());

  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tik(); });
  addEventListener('resize', () => { if (S.tab === 'vandaag') vandaag(); });
  window.onGps = () => tik();

  (async () => {
    try { const s = await Gps.get('dagen'); S.dagen = s ? JSON.parse(s) : []; } catch (e) { console.error(e); S.dagen = []; melding('Je dagen konden niet worden geladen.'); }
    await bijwerken();
    const r = await Gps.init();
    if (r.state !== 'idle') { S.state = r.state; S.id = r.id; S.lines = r.lines; S.res = Engine.analyse(S.lines, { now: Date.now() }); }
    wissel('vandaag');
    setInterval(tik, 1000);
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
    document.body.dataset.klaar = '1';
  })();
})();
