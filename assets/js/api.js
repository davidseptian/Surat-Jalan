/**
 * API client — menghubungkan website (GitHub Pages) ke Google Apps Script.
 * - call()    : panggilan langsung (tunggu jawaban server)
 * - enqueue() : antrian berurutan untuk scan & pencocokan; kalau internet putus,
 *               data disimpan di perangkat dan dikirim ulang otomatis.
 */
window.API = (() => {
  const cfg = window.HPS_CONFIG || {};
  const ls = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  let cred = ls.get('hps-cred', null);
  const err = (code, msg) => Object.assign(new Error(msg), { code });

  async function call(action, data = {}, timeout = 45000) {
    if (!cfg.API_URL || /PASTE_/.test(cfg.API_URL)) throw err('CONFIG', 'URL API belum diisi di assets/js/config.js');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    let res;
    try {
      // body string → Content-Type text/plain: tidak memicu preflight CORS di Apps Script
      res = await fetch(cfg.API_URL, {
        method: 'POST', redirect: 'follow', signal: ctrl.signal,
        body: JSON.stringify(Object.assign({}, data, { action, user: cred && cred.user, pin: cred && cred.pin }))
      });
    } catch (e) { throw err('NETWORK', 'Tidak terhubung ke server'); }
    finally { clearTimeout(t); }
    let j;
    try { j = await res.json(); } catch (e) { throw err('NETWORK', 'Respon server tidak valid'); }
    if (!j.ok) throw err(j.code || 'ERROR', j.msg || 'Gagal');
    return j;
  }

  /* ---------- antrian offline ---------- */
  const Q = { items: ls.get('hps-outbox', []), busy: false, fns: {} };
  const emit = (ev, ...a) => (Q.fns[ev] || []).forEach(f => { try { f(...a); } catch (e) { console.error(e); } });
  const save = () => ls.set('hps-outbox', Q.items);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function enqueue(action, data) {
    const it = { id: uid(), action, data, ts: Date.now() };
    Q.items.push(it); save(); emit('change'); pump();
    return it.id;
  }
  async function pump() {
    if (Q.busy || !cred) return;
    Q.busy = true; emit('change');
    while (Q.items.length) {
      const it = Q.items[0];
      try {
        const r = await call(it.action, it.data);
        Q.items.shift(); save(); emit('done', it, r);
      } catch (e) {
        if (e.code === 'NETWORK' || e.code === 'BUSY') { emit('offline', it, e); break; }
        Q.items.shift(); save(); emit('fail', it, e);
      }
    }
    Q.busy = false; emit('change');
    if (!Q.items.length) emit('idle');
  }
  function flush(maxMs = 30000) {
    return new Promise(res => {
      const t0 = Date.now();
      (function wait() {
        if (!Q.items.length && !Q.busy) return res(true);
        if (Date.now() - t0 > maxMs) return res(false);
        if (!Q.busy) pump();
        setTimeout(wait, 250);
      })();
    });
  }
  setInterval(pump, 8000);
  addEventListener('online', pump);

  return {
    call, enqueue, flush, pump,
    on(ev, f) { (Q.fns[ev] = Q.fns[ev] || []).push(f); },
    pending: () => Q.items.length,
    busy: () => Q.busy,
    pendingItems: () => Q.items.slice(),
    setCred(c) { cred = c; ls.set('hps-cred', c); },
    cred: () => cred,
    ready: () => !!cfg.API_URL && !/PASTE_/.test(cfg.API_URL),
    pollMs: cfg.POLL_MS || 10000
  };
})();
