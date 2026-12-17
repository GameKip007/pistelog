/* Opnemen en opslaan. Twee uitvoeringen met dezelfde functies:
 *   native : de iPhone-app. ios/main.m neemt op, ook met het scherm op slot.
 *   web    : gewoon in Safari. Neemt alleen op zolang het scherm aan is.
 */
(function () {
  'use strict';
  const bridge = window.webkit && webkit.messageHandlers && webkit.messageHandlers.pistelog;
  const split = s => s ? s.split('\n').filter(Boolean) : [];

  const native = {
    kind: 'native',
    send: (cmd, args) => bridge.postMessage(Object.assign({ cmd }, args)),
    async init() { const s = await this.send('status'); return { state: s.state, id: s.id, lines: split(await this.send('points', { from: 0 })) }; },
    async start(id, lines) { return this.send('start', { id, seed: lines.length ? lines.join('\n') + '\n' : '' }); },
    pause() { return this.send('pause'); },
    resume() { return this.send('resume'); },
    stop() { return this.send('stop'); },
    clear() { return this.send('clear'); },
    async pull(from) { return split(await this.send('points', { from })); },
    status() { return this.send('status'); },
    async get(key) { const s = await this.send('load', { name: key }); return s ? s : null; },
    put(key, text) { return this.send('save', { name: key, text }); },
    del(key) { return this.send('remove', { name: key }); },
    share(name, text) { return this.send('share', { name, text }); },
    shareText(text) { return this.send('shareText', { text }); },
  };

  const web = {
    kind: 'web', lines: [], state: 'idle', id: null, watch: null, lock: null, chunk: 0, flushed: 0, error: null,
    db: null,
    open() {
      return this.db || (this.db = new Promise((ok, no) => {
        const r = indexedDB.open('pistelog', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
      }));
    },
    async tx(mode, fn) {
      const db = await this.open();
      return new Promise((ok, no) => { const t = db.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); });
    },
    async get(k) { const v = await this.tx('readonly', s => s.get(k)); return v === undefined ? null : v; },
    put(k, v) { return this.tx('readwrite', s => s.put(v, k)); },
    del(k) { return this.tx('readwrite', s => s.delete(k)); },
    range: IDBKeyRange.bound('opname:', 'opname:￿'),

    async init() {
      const st = await this.get('opname-status');
      if (st) {
        this.id = st.id; this.state = st.state;
        const parts = await this.tx('readonly', s => s.getAll(this.range));
        this.lines = parts.flat(); this.flushed = this.lines.length; this.chunk = parts.length;
        if (this.state === 'rec') this.begin();
      }
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (this.state === 'rec') this.begin(); } else this.flush(); });
      addEventListener('pagehide', () => this.flush());
      setInterval(() => this.flush(), 5000);
      return { state: this.state, id: this.id, lines: this.lines.slice() };
    },
    async flush() {
      if (this.flushed >= this.lines.length) return;
      const part = this.lines.slice(this.flushed); this.flushed = this.lines.length;
      await this.put('opname:' + String(this.chunk++).padStart(7, '0'), part);
    },
    save() { return this.put('opname-status', { id: this.id, state: this.state }); },
    begin() {
      this.end();
      this.error = null;
      if (!navigator.geolocation) { this.error = 'nogps'; return; }
      this.watch = navigator.geolocation.watchPosition(p => {
        const c = p.coords, n = x => x === null || x === undefined || isNaN(x) ? '' : x;
        this.error = null;
        this.lines.push([Math.round(p.timestamp), c.latitude.toFixed(6), c.longitude.toFixed(6), c.altitude === null ? '' : c.altitude.toFixed(1), Math.round(c.accuracy), c.altitude === null ? -1 : Math.round(n(c.altitudeAccuracy) || 0), c.speed === null || isNaN(c.speed) ? -1 : c.speed.toFixed(2)].join(','));
      }, e => { this.error = e.code === 1 ? 'denied' : 'search'; }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { this.lock = l; }).catch(() => {});
    },
    end() { if (this.watch !== null) navigator.geolocation.clearWatch(this.watch); this.watch = null; if (this.lock) { this.lock.release().catch(() => {}); this.lock = null; } },
    async start(id, lines) { await this.clear(); this.id = id; this.lines = lines.concat('R,' + Date.now()); this.state = 'rec'; this.begin(); await this.save(); await this.flush(); return { ok: true }; },
    async pause() { this.end(); this.lines.push('P,' + Date.now()); this.state = 'pause'; await this.save(); await this.flush(); },
    async resume() { this.lines.push('R,' + Date.now()); this.state = 'rec'; this.begin(); await this.save(); await this.flush(); },
    async stop() { this.end(); if (this.state === 'rec') this.lines.push('P,' + Date.now()); this.state = 'pause'; await this.save(); await this.flush(); },
    async clear() { this.end(); this.lines = []; this.flushed = 0; this.chunk = 0; this.state = 'idle'; this.id = null; await this.del('opname-status'); await this.tx('readwrite', s => s.delete(this.range)); },
    async pull(from) { return this.lines.slice(from); },
    async status() { return { state: this.state, id: this.id, error: this.error }; },
    async shareText(text) {
      if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      try { await navigator.clipboard.writeText(text); return 'gekopieerd'; } catch (e) { /* geen klembord */ }
    },
    async share(name, text) {
      const f = new File([text], name, { type: 'application/octet-stream' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    },
  };

  window.Gps = bridge ? native : web;
})();
