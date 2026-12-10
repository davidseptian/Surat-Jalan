/* =========================================================
 *  SURAT JALAN HYPOSPOT — aplikasi (frontend)
 *  Data: Google Sheets lewat API Apps Script (lihat api.js)
 * ========================================================= */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const p2 = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };
const ms = v => typeof v === 'number' ? v : (v ? new Date(v).getTime() || 0 : 0);
const fT = t => t ? new Date(ms(t)).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-';
const fD = t => t ? new Date(ms(t)).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';
const fDT = t => t ? new Date(ms(t)).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
const isToday = t => t && dayKey(new Date(ms(t))) === dayKey();
const clean = r => String(r || '').trim().toUpperCase().replace(/\s+/g, '');
const okResi = r => /^[A-Z0-9][A-Z0-9\-_.]{5,39}$/.test(r);
const arr = v => Array.isArray(v) ? v : [];
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};

/* ---------- master ---------- */
const EKSP = ['Shopee Express (SPX)', 'J&T Express', 'J&T Cargo', 'JNE', 'SiCepat', 'AnterAja', 'Ninja Xpress', 'ID Express', 'Pos Indonesia', 'Lion Parcel', 'GoSend / Grab', 'Lainnya'];
const MP = ['Shopee', 'TikTok Shop', 'Tokopedia', 'Offline / Reseller', 'Lainnya'];
// Perkiraan pola resi umum — hanya peringatan, admin tetap bisa menimpa
const RULES = [[/^SPXID/, 'Shopee Express (SPX)'], [/^(JP|JD|JO)\d{9,}$/, 'J&T Express'], [/^(NLID|NVID|NJV)/, 'Ninja Xpress'],
  [/^(IDS|IDE|IDD)\d/, 'ID Express'], [/^00\d{10}$/, 'SiCepat'], [/^(10|11)\d{10,12}$/, 'AnterAja'],
  [/^(CGK|BDO|SUB|JKT|TGR|BKI|MES|DPS|SRG|JOG|SOC)[A-Z0-9]{8,}$/, 'JNE']];
const detect = r => { for (const [re, k] of RULES) if (re.test(r)) return k; return ''; };

const RS = { SIAP: 'Siap kirim', SJ: 'Di surat jalan', DONE: 'Diserahkan', SELISIH: 'Selisih', HAPUS: 'Dihapus' };
const SS = { OPEN: 'Menunggu serah terima', DONE: 'Selesai', DONE_SEL: 'Selesai (ada selisih)', BATAL: 'Batal' };
const DS = { BELUM: 'Belum dicek', COCOK: 'Cocok', SELISIH: 'Selisih', KELUAR: 'Dikeluarkan' };
const TAGC = { [RS.SIAP]: 'siap', [RS.SJ]: 'sj', [RS.DONE]: 'done', [RS.SELISIH]: 'selisih', [RS.HAPUS]: 'batal',
  [SS.OPEN]: 'sj', [SS.DONE]: 'done', [SS.DONE_SEL]: 'selisih', [SS.BATAL]: 'batal' };
const tag = st => `<span class="tag t-${TAGC[st] || 'siap'}">${esc(st)}</span>`;

/* ---------- state ---------- */
const S = { user: null, set: {}, kurir: [], resi: new Map(), sj: new Map(), det: new Map(), ttd: new Map(), extra: new Map(), since: 0, cur: null, hist: [] };
const detOf = no => S.det.get(no) || new Map();
const liveDet = no => [...detOf(no).values()].filter(d => d.status !== DS.KELUAR);
const queueOf = e => [...S.resi.values()].filter(r => (r.status === RS.SIAP || r.status === RS.SELISIH) && (!e || r.ekspedisi === e)).sort((a, b) => ms(a.scan_at) - ms(b.scan_at));

function merge(res) {
  if (!res) return;
  for (const r of arr(res.resi)) { const cur = S.resi.get(String(r.resi)); if (cur && cur._pending) continue; S.resi.set(String(r.resi), r); }
  if (res.data && res.data.resi) { const cur = S.resi.get(String(res.data.resi)); if (!(cur && cur._pending)) S.resi.set(String(res.data.resi), res.data); }
  for (const s of arr(res.sj)) S.sj.set(String(s.sj_no), s);
  if (res.sj && res.sj.sj_no) S.sj.set(String(res.sj.sj_no), res.sj);
  const dets = arr(res.detail).concat(res.detail && res.detail.sj_no ? [res.detail] : []);
  for (const d of dets) {
    if (!S.det.has(d.sj_no)) S.det.set(d.sj_no, new Map());
    const m = S.det.get(d.sj_no), cur = m.get(String(d.resi));
    if (cur && cur._pending) continue;
    m.set(String(d.resi), d);
  }
  if (res.ttd && res.sj && res.sj.sj_no) S.ttd.set(res.sj.sj_no, res.ttd);
  if (res.settings) { S.set = res.settings; fillCfg(); }
  if (res.kurir) { S.kurir = arr(res.kurir); fillKurir(); }
  if (res.now) S.since = Math.max(S.since, res.now);
}

/* ---------- UI umum ---------- */
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 4200); }
function modal(title, html, acts) {
  const b = $('#mbox');
  b.innerHTML = `<h2>${esc(title)}</h2><div style="margin:10px 0 18px">${html}</div><div class="row" id="mActs"></div>`;
  const w = b.querySelector('#mActs');
  for (const a of acts) { const x = document.createElement('button'); x.className = 'btn ' + (a.k || ''); x.textContent = a.l; x.onclick = () => { close(); a.f && a.f(); }; w.appendChild(x); }
  $('#modal').classList.add('show');
  function close() { $('#modal').classList.remove('show'); }
}
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').classList.remove('show'); });
function fb(el, kind, html, acts = []) {
  el.className = 'fb show ' + kind;
  el.innerHTML = html + (acts.length ? '<div class="acts"></div>' : '');
  const w = el.querySelector('.acts');
  for (const a of acts) { const x = document.createElement('button'); x.className = 'btn sm ' + (a.k || ''); x.textContent = a.l; x.type = 'button'; x.onclick = a.f; w.appendChild(x); }
}
const hideFb = el => { el.className = 'fb'; };
let actx;
function beep(ok) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = ok ? 1046 : 196; o.type = ok ? 'sine' : 'square'; g.gain.value = .08;
    o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + (ok ? .09 : .35));
  } catch (e) {}
}
async function run(btn, fn) {
  if (btn) btn.disabled = true;
  try { return await fn(); }
  catch (e) { if (e.code === 'AUTH') return logout('Sesi berakhir, silakan masuk lagi.'); toast(e.message || 'Gagal'); throw e; }
  finally { if (btn) btn.disabled = false; }
}

/* ---------- koneksi ---------- */
let connErr = '';
function setConn() {
  const c = $('#conn'), n = API.pending();
  if (connErr) { c.className = 'pill warn'; c.textContent = `Offline${n ? ` · ${n} tertunda` : ''}`; }
  else if (n || API.busy()) { c.className = 'pill'; c.textContent = `Menyimpan${n ? ` ${n}` : ''}…`; }
  else { c.className = 'pill ok'; c.textContent = 'Terhubung · Google Sheets'; }
  $('#apiInfo').textContent = `Server: ${API.ready() ? 'terkonfigurasi' : 'URL belum diisi di config.js'} · data tertunda: ${n}${S.since ? ' · sinkron terakhir ' + fDT(S.since) : ''}${connErr ? ' · ' + connErr : ''}`;
}
API.on('change', setConn);
API.on('offline', (it, e) => { connErr = e.message; setConn(); });
API.on('done', (it, r) => { connErr = ''; onQueued(it, r); setConn(); });
API.on('fail', (it, e) => { onQueueFail(it, e); setConn(); });

/* ---------- login ---------- */
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const user = $('#lgUser').value.trim(), pin = $('#lgPin').value.trim(), el = $('#fbLogin');
  if (!API.ready()) return fb(el, 'bad', 'URL API belum diisi di assets/js/config.js.');
  API.setCred({ user, pin });
  $('#lgBtn').disabled = true; fb(el, 'warn', 'Menghubungkan ke spreadsheet…');
  try { const r = await API.call('login'); S.user = r.user; API.setCred({ user: r.user.nama, pin }); hideFb(el); await start(); }
  catch (er) { API.setCred(null); fb(el, 'bad', esc(er.code === 'AUTH' ? 'Nama atau PIN salah.' : er.message)); }
  finally { $('#lgBtn').disabled = false; }
});
function logout(msg) {
  API.setCred(null); S.user = null;
  $('#app').hidden = true; $('#login').hidden = false;
  if (msg) fb($('#fbLogin'), 'warn', esc(msg));
}
$('#logout').addEventListener('click', () => {
  if (API.pending()) return modal('Masih ada data tertunda', `<p>${API.pending()} data belum terkirim ke spreadsheet. Tunggu sampai terkirim sebelum keluar.</p>`, [{ l: 'Oke' }]);
  logout();
});

let pollT;
async function start() {
  $('#login').hidden = true; $('#app').hidden = false;
  $('#uName').textContent = S.user.nama;
  $('#conn').textContent = 'Memuat data…';
  try { merge(await API.call('bootstrap')); connErr = ''; }
  catch (e) { if (e.code === 'AUTH') return logout('Nama atau PIN salah.'); connErr = e.message; toast('Gagal memuat data: ' + e.message); }
  renderAll(); setConn(); route(); API.pump();
  clearInterval(pollT); pollT = setInterval(poll, API.pollMs);
}
async function poll() {
  if (document.hidden || !S.user || API.busy()) return;
  try { const r = await API.call('changes', { since: S.since - 4000 }); const before = S.since; merge(r); connErr = ''; if (arr(r.resi).length || arr(r.sj).length || arr(r.detail).length || before === 0) renderAll(); }
  catch (e) { if (e.code === 'AUTH') return logout('Sesi berakhir.'); connErr = e.message; }
  setConn();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

/* ---------- routing ---------- */
const VIEWS = ['scan', 'surat-jalan', 'serah-terima', 'lacak', 'pengaturan'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'scan';
  for (const x of VIEWS) $('#v-' + x).classList.toggle('on', x === v);
  for (const a of document.querySelectorAll('#tabs a')) a.classList.toggle('on', a.getAttribute('href') === '#' + v);
  if (v === 'scan') setTimeout(() => $('#scanIn').focus(), 50);
  if (v === 'serah-terima') { renderST(); setTimeout(() => { pads.ki.fit(); pads.ke.fit(); if (S.cur) $('#stScan').focus(); }, 50); }
  if (v === 'lacak' && !S.hist.length) loadHist();
}
addEventListener('hashchange', route);

/* =========================================================
 *  1. SCAN GUDANG
 * ========================================================= */
const act = { e: ls.get('hps-eksp', EKSP[0]), mp: ls.get('hps-mp', 'Shopee') };
if (!EKSP.includes(act.e)) act.e = EKSP[0];
$('#mpSel').innerHTML = ['<option value="">—</option>', ...MP.map(m => `<option ${m === act.mp ? 'selected' : ''}>${esc(m)}</option>`)].join('');
$('#mpSel').addEventListener('change', e => { act.mp = e.target.value; ls.set('hps-mp', act.mp); });
$('#ekspChips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; act.e = b.dataset.k; ls.set('hps-eksp', act.e); renderChips(); $('#scanIn').focus(); });
function renderChips() {
  const q = queueOf();
  $('#ekspChips').innerHTML = EKSP.map(n => { const c = q.filter(x => x.ekspedisi === n).length; return `<button class="chip ${n === act.e ? 'on' : ''}" data-k="${esc(n)}" type="button">${esc(n)}${c ? `<small>${c}</small>` : ''}</button>`; }).join('');
}
function addLocal(r, e, mp) {
  S.resi.set(r, { resi: r, ekspedisi: e, marketplace: mp || '', status: RS.SIAP, sj_no: '', scan_at: Date.now(), scan_by: S.user.nama, updated_at: Date.now(), _pending: true });
  API.enqueue('scan', { resi: r, ekspedisi: e, marketplace: mp || '' });
}
function doScan(raw, force) {
  const el = $('#fbScan'), r = clean(raw);
  if (!r) return;
  if (!okResi(r)) { beep(0); return fb(el, 'bad', `Format resi tidak dikenali: <span class="big">${esc(r)}</span>`); }
  const ex = S.resi.get(r);
  if (ex && ex.status !== RS.HAPUS && !force) {
    beep(0);
    return fb(el, 'warn', `<span class="big">${esc(r)}</span>Sudah discan ${esc(fDT(ex.scan_at))} oleh ${esc(ex.scan_by || '-')} · ${esc(ex.ekspedisi)} · ${esc(ex.status)}${ex.sj_no ? ' · ' + esc(ex.sj_no) : ''}`);
  }
  const d = detect(r);
  if (d && d !== act.e && !force) {
    beep(0);
    return fb(el, 'warn', `<span class="big">${esc(r)}</span>Resi ini terlihat seperti <b>${esc(d)}</b>, tapi ekspedisi aktif <b>${esc(act.e)}</b>. Pisahkan paketnya dulu.`, [
      { l: `Simpan sebagai ${d}`, k: 'gold', f: () => { addLocal(r, d, act.mp); beep(1); fb(el, 'ok', `<span class="big">✓ ${esc(r)}</span>Masuk antrian ${esc(d)}`); renderAll(); $('#scanIn').focus(); } },
      { l: `Tetap ${act.e}`, f: () => doScan(r, true) },
      { l: 'Batal', f: () => { hideFb(el); $('#scanIn').focus(); } }]);
  }
  addLocal(r, act.e, act.mp); beep(1);
  fb(el, 'ok', `<span class="big">✓ ${esc(r)}</span>Masuk antrian ${esc(act.e)}${act.mp ? ' · ' + esc(act.mp) : ''}`);
  renderAll();
}
$('#scanIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const v = e.target.value; e.target.value = ''; doScan(v); } });
$('#bulkBtn').addEventListener('click', () => {
  const rs = [...new Set($('#bulkIn').value.split(/[\s,;]+/).map(clean).filter(Boolean))];
  let n = 0; const skip = [];
  for (const r of rs) { const ex = S.resi.get(r); if (!okResi(r) || (ex && ex.status !== RS.HAPUS)) { skip.push(r); continue; } addLocal(r, detect(r) || act.e, act.mp); n++; }
  $('#bulkIn').value = '';
  fb($('#fbScan'), n ? 'ok' : 'warn', `${n} resi masuk antrian.${skip.length ? ` ${skip.length} dilewati (duplikat/format salah): ${esc(skip.slice(0, 8).join(', '))}${skip.length > 8 ? '…' : ''}` : ''}`);
  renderAll();
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  const r = b.dataset.del;
  modal('Hapus resi dari antrian?', `<p><b class="resi">${esc(r)}</b> akan ditandai Dihapus (mis. salah scan atau pesanan batal). Riwayatnya tetap tercatat di LOG.</p><label for="delWhy">Alasan</label><input id="delWhy" placeholder="mis. pesanan dibatalkan">`, [
    { l: 'Batal' },
    { l: 'Hapus', k: 'bad', f: () => run(null, async () => { merge({ resi: [(await API.call('hapus_resi', { resi: r, alasan: ($('#delWhy') || {}).value || '' })).resi] }); renderAll(); toast('Resi dihapus dari antrian'); }) }]);
});

/* hasil antrian dari server */
function onQueued(it, r) {
  if (it.action === 'scan') {
    const local = S.resi.get(it.data.resi);
    if (r.hasil === 'OK') { S.resi.set(r.data.resi, r.data); }
    else if (r.hasil === 'DUPLIKAT') {
      S.resi.set(r.data.resi, r.data);
      if (local && local._pending) { beep(0); toast(`${r.resi} ternyata sudah discan ${r.data.scan_by ? 'oleh ' + r.data.scan_by : ''} (${r.data.status}).`); }
    } else { S.resi.delete(it.data.resi); toast(`${r.resi}: format resi ditolak server`); }
  }
  if (it.action === 'cek') {
    const m = detOf(it.data.sj_no);
    if (r.detail) m.set(String(r.detail.resi), r.detail);
    else if (r.hasil && r.hasil !== 'COCOK' && r.hasil !== 'SUDAH') { const d = m.get(it.data.resi); if (d) { delete d._pending; d.status = DS.BELUM; } toast(`${it.data.resi}: ${r.hasil}`); }
  }
  renderAll();
}
function onQueueFail(it, e) {
  if (e.code === 'AUTH') return logout('Sesi berakhir.');
  if (it.action === 'scan') { S.resi.delete(it.data.resi); toast(`Gagal simpan ${it.data.resi}: ${e.message}`); }
  if (it.action === 'cek') { const d = detOf(it.data.sj_no).get(it.data.resi); if (d) { delete d._pending; d.status = DS.BELUM; } toast(`Gagal cek ${it.data.resi}: ${e.message}`); }
  renderAll();
}

/* =========================================================
 *  2. BUAT SURAT JALAN
 * ========================================================= */
const unpicked = new Set();
$('#sjEksp').addEventListener('change', () => { unpicked.clear(); renderPick(); fillKe(); });
$('#sjAll').addEventListener('click', () => { const q = queueOf($('#sjEksp').value); if (unpicked.size) unpicked.clear(); else q.forEach(x => unpicked.add(x.resi)); renderPick(); });
$('#sjPick').addEventListener('change', e => { const c = e.target.closest('input[data-r]'); if (!c) return; c.checked ? unpicked.delete(c.dataset.r) : unpicked.add(c.dataset.r); renderPickInfo(); });
function renderPickInfo() {
  const e = $('#sjEksp').value, q = queueOf(e), n = q.filter(x => !unpicked.has(x.resi)).length;
  $('#sjPickInfo').textContent = `${n} dari ${q.length} resi dipilih untuk ${e}.`;
  $('#sjAll').textContent = unpicked.size ? 'Pilih semua' : 'Kosongkan';
}
function renderPick() {
  const q = queueOf($('#sjEksp').value);
  $('#sjPick').innerHTML = q.length
    ? `<div class="chkl">${q.map(x => `<label><input type="checkbox" data-r="${esc(x.resi)}" ${unpicked.has(x.resi) ? '' : 'checked'} ${x._pending ? 'disabled' : ''}><span class="resi" style="flex:1">${esc(x.resi)}${x._pending ? '<span class="pend" title="sedang disimpan"></span>' : ''}</span>${x.status === RS.SELISIH ? tag(RS.SELISIH) : ''}<span class="note">${esc(x.marketplace || '')} · ${esc(fD(x.scan_at))}</span></label>`).join('')}</div>`
    : '<div class="empty">Antrian ekspedisi ini kosong. Scan resi dulu di tab “Scan Gudang”.</div>';
  renderPickInfo();
}
function fillKurir() {
  const intl = S.kurir.filter(k => k.tipe === 'internal' && String(k.aktif).toLowerCase() !== 'tidak');
  $('#dlKi').innerHTML = intl.map(k => `<option value="${esc(k.nama)}"></option>`).join('');
  $('#cKurir').value = intl.map(k => k.nama).join('\n');
  fillKe();
}
function fillKe() {
  const e = $('#sjEksp').value;
  $('#dlKe').innerHTML = S.kurir.filter(k => k.tipe === 'eksternal' && (!e || k.ekspedisi === e)).map(k => `<option value="${esc(k.nama)}"></option>`).join('');
}
function autofillKe(nameEl, hpEl, platEl, e) {
  const k = S.kurir.find(x => x.tipe === 'eksternal' && x.nama === nameEl.value.trim() && (!e || x.ekspedisi === e));
  if (k) { if (!hpEl.value) hpEl.value = k.hp || ''; if (!platEl.value) platEl.value = k.plat || ''; }
}
$('#sjKe').addEventListener('change', () => autofillKe($('#sjKe'), $('#sjHp'), $('#sjPlat'), $('#sjEksp').value));
$('#sjCreate').addEventListener('click', e => {
  const el = $('#fbSj'), eksp = $('#sjEksp').value, ki = $('#sjKi').value.trim();
  const list = queueOf(eksp).filter(x => !unpicked.has(x.resi) && !x._pending).map(x => x.resi);
  if (!ki) return fb(el, 'bad', 'Isi nama kurir Hypospot.');
  if (!list.length) return fb(el, 'bad', 'Belum ada resi yang dipilih (resi yang masih disimpan belum bisa dipilih).');
  run(e.target, async () => {
    const r = await API.call('buat_sj', { ekspedisi: eksp, kurir_internal: ki, kurir_eksternal: $('#sjKe').value.trim(), hp_eksternal: $('#sjHp').value.trim(), plat: $('#sjPlat').value.trim(), tujuan: $('#sjTuj').value.trim(), resi: list });
    merge(r); unpicked.clear(); hideFb(el);
    for (const k of ['#sjKe', '#sjHp', '#sjPlat']) $(k).value = '';
    if (arr(r.skip).length) toast(`${r.skip.length} resi dilewati: ${r.skip.slice(0, 3).map(s => s.resi + ' ' + s.alasan).join(', ')}`);
    else toast(`${r.sj.sj_no} dibuat · ${r.sj.total} paket`);
    S.cur = r.sj.sj_no; pads.ki.clear(); pads.ke.clear(); location.hash = 'serah-terima'; renderAll();
  }).catch(() => {});
});
function renderOpen() {
  const o = [...S.sj.values()].filter(s => s.status === SS.OPEN).sort((a, b) => ms(b.dibuat_at) - ms(a.dibuat_at));
  $('#openList').innerHTML = o.length ? o.map(s => { const d = liveDet(s.sj_no), n = d.filter(x => x.status === DS.COCOK).length; return `<div class="q"><b class="c">${d.length || s.total}</b><div class="nm"><b>${esc(s.sj_no)}</b><small>${esc(s.ekspedisi)} · ${esc(s.kurir_internal)} → ${esc(s.kurir_eksternal || 'kurir belum diisi')} · cocok ${n}/${d.length || s.total}</small></div><button class="btn sm" data-open="${esc(s.sj_no)}" type="button">Serah terima</button></div>`; }).join('') : '<div class="empty">Tidak ada surat jalan yang menunggu.</div>';
}
document.addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) { S.cur = b.dataset.open; pads.ki.clear(); pads.ke.clear(); location.hash = 'serah-terima'; route(); } });
document.addEventListener('click', e => { const b = e.target.closest('[data-mk]'); if (b) { $('#sjEksp').value = b.dataset.mk; unpicked.clear(); renderPick(); fillKe(); location.hash = 'surat-jalan'; } });

/* =========================================================
 *  3. SERAH TERIMA & TTD
 * ========================================================= */
const SJ = () => S.cur ? S.sj.get(S.cur) : null;
function Pad(cv) {
  let strokes = [], drawing = null; const ctx = cv.getContext('2d');
  function fit() { const r = cv.getBoundingClientRect(); if (!r.width) return; const d = devicePixelRatio || 1; cv.width = r.width * d; cv.height = r.height * d; draw(); }
  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.lineWidth = Math.max(2, cv.width / 260); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#111';
    for (const s of strokes) { ctx.beginPath(); s.forEach((p, i) => { const x = p[0] * cv.width, y = p[1] * cv.height; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); }
  }
  const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); drawing = [pt(e)]; strokes.push(drawing); draw(); });
  cv.addEventListener('pointermove', e => { if (!drawing) return; drawing.push(pt(e)); draw(); });
  const up = () => { drawing = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  return {
    fit, clear() { strokes = []; draw(); }, empty: () => !strokes.some(s => s.length > 2),
    png() {
      const o = document.createElement('canvas'); o.width = 420; o.height = 160; const c = o.getContext('2d');
      c.lineWidth = 3; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#111';
      for (const s of strokes) { c.beginPath(); s.forEach((p, i) => { i ? c.lineTo(p[0] * 420, p[1] * 160) : c.moveTo(p[0] * 420, p[1] * 160); }); c.stroke(); }
      return o.toDataURL('image/png');
    }
  };
}
const pads = { ki: Pad($('#padKi')), ke: Pad($('#padKe')) };
new ResizeObserver(() => { pads.ki.fit(); pads.ke.fit(); }).observe($('#padKi'));
document.addEventListener('click', e => { const b = e.target.closest('[data-clear]'); if (b) pads[b.dataset.clear].clear(); });
$('#stSel').addEventListener('change', e => { S.cur = e.target.value || null; pads.ki.clear(); pads.ke.clear(); renderST(); setTimeout(() => { pads.ki.fit(); pads.ke.fit(); }, 30); });
$('#stFind').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return; e.preventDefault();
  const v = clean(e.target.value); e.target.value = '';
  const s = [...S.sj.values()].find(x => clean(x.sj_no) === v);
  if (!s) return toast('Surat jalan tidak ditemukan');
  S.cur = s.sj_no; renderST(); setTimeout(() => { pads.ki.fit(); pads.ke.fit(); $('#stScan').focus(); }, 30);
});
let updT;
for (const [sel, f] of [['#stKi', 'kurir_internal'], ['#stKe', 'kurir_eksternal'], ['#stHp', 'hp_eksternal'], ['#stPlat', 'plat'], ['#stNote', 'catatan']]) {
  $(sel).addEventListener('input', () => {
    const s = SJ(); if (!s || s.status !== SS.OPEN) return;
    s[f] = $(sel).value.trim();
    clearTimeout(updT);
    updT = setTimeout(() => API.call('update_sj', { sj_no: s.sj_no, kurir_internal: s.kurir_internal, kurir_eksternal: s.kurir_eksternal, hp_eksternal: s.hp_eksternal, plat: s.plat, catatan: s.catatan }).catch(() => {}), 900);
  });
}
$('#stKe').addEventListener('change', () => { const s = SJ(); if (!s) return; autofillKe($('#stKe'), $('#stHp'), $('#stPlat'), s.ekspedisi); s.hp_eksternal = $('#stHp').value.trim(); s.plat = $('#stPlat').value.trim(); });

async function stScan(raw) {
  const s = SJ(), el = $('#fbSt'); if (!s || s.status !== SS.OPEN) return;
  const r = clean(raw); if (!r) return;
  const sjHit = [...S.sj.values()].find(x => clean(x.sj_no) === r);
  if (sjHit) { S.cur = sjHit.sj_no; renderST(); return; }
  const m = detOf(s.sj_no), d = m.get(r);
  if (d && d.status !== DS.KELUAR) {
    if (d.status === DS.COCOK) { beep(0); return fb(el, 'warn', `<span class="big">${esc(r)}</span>Sudah dicocokkan sebelumnya.`); }
    Object.assign(d, { status: DS.COCOK, cek_at: Date.now(), cek_by: S.user.nama, _pending: true });
    API.enqueue('cek', { sj_no: s.sj_no, resi: r });
    beep(1); const n = liveDet(s.sj_no);
    fb(el, 'ok', `<span class="big">✓ ${esc(r)}</span>Cocok · ${n.filter(x => x.status === DS.COCOK).length}/${n.length}`);
    return renderST();
  }
  // tidak ada di SJ ini → tanya server penyebabnya
  beep(0);
  if (!S.extra.has(s.sj_no)) S.extra.set(s.sj_no, new Map());
  S.extra.get(s.sj_no).set(r, { resi: r, t: Date.now() });
  fb(el, 'bad', `<span class="big">✕ ${esc(r)}</span>Tidak ada di surat jalan ini. Memeriksa…`); renderST();
  try {
    const res = await API.call('cek', { sj_no: s.sj_no, resi: r });
    const acts = []; let msg = `<span class="big">✕ ${esc(r)}</span>`;
    if (res.hasil === 'COCOK' || res.hasil === 'SUDAH') { merge({ detail: res.detail }); S.extra.get(s.sj_no).delete(r); fb(el, 'ok', `<span class="big">✓ ${esc(r)}</span>Cocok`); return renderST(); }
    if (res.hasil === 'BEDA_EKSPEDISI') msg += `Resi ini milik <b>${esc(res.info)}</b>, bukan ${esc(s.ekspedisi)}. Jangan diserahkan ke kurir ini.`;
    else if (res.hasil === 'SJ_LAIN') msg += `Sudah tercatat di ${esc(res.info)}. Kemungkinan paket dobel — periksa fisiknya.`;
    else if (res.hasil === 'SUDAH_DISERAHKAN') msg += `Sudah diserahkan lewat ${esc(res.info)}. Periksa fisik paket.`;
    else if (res.hasil === 'ANTRIAN') { msg += 'Ada di antrian tapi belum masuk surat jalan ini.'; acts.push({ l: 'Tambahkan ke surat jalan ini', k: 'gold', f: () => addToSJ(r, false) }); }
    else { msg += 'Belum pernah discan di gudang.'; acts.push({ l: 'Daftarkan & tambahkan', k: 'gold', f: () => addToSJ(r, true) }); }
    fb(el, 'bad', msg, acts);
  } catch (e) { fb(el, 'bad', `<span class="big">✕ ${esc(r)}</span>Tidak ada di surat jalan ini. (${esc(e.message)})`); }
}
function addToSJ(r, daftarkan) {
  const s = SJ(); if (!s) return;
  run(null, async () => {
    const res = await API.call('tambah_ke_sj', { sj_no: s.sj_no, resi: r, daftarkan, marketplace: act.mp });
    merge(res); const ex = S.extra.get(s.sj_no); if (ex) ex.delete(r);
    beep(1); fb($('#fbSt'), 'ok', `<span class="big">✓ ${esc(r)}</span>Ditambahkan & cocok.`); renderAll(); $('#stScan').focus();
  }).catch(() => {});
}
$('#stScan').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const v = e.target.value; e.target.value = ''; stScan(v); } });
document.addEventListener('click', e => {
  const s = SJ(); if (!s || s.status !== SS.OPEN) return;
  let b;
  if ((b = e.target.closest('[data-man]'))) {
    const d = detOf(s.sj_no).get(b.dataset.man); if (!d) return;
    Object.assign(d, { status: DS.COCOK, manual: 'ya', cek_at: Date.now(), _pending: true });
    API.enqueue('cek', { sj_no: s.sj_no, resi: b.dataset.man, manual: true }); renderAll();
  } else if ((b = e.target.closest('[data-unok]'))) {
    const r = b.dataset.unok;
    run(null, async () => { await API.flush(); merge(await API.call('batal_cek', { sj_no: s.sj_no, resi: r })); renderAll(); }).catch(() => {});
  } else if ((b = e.target.closest('[data-rm]'))) {
    const r = b.dataset.rm;
    run(null, async () => { await API.flush(); merge(await API.call('keluarkan', { sj_no: s.sj_no, resi: r })); renderAll(); toast(`${r} dikeluarkan & kembali ke antrian`); }).catch(() => {});
  } else if ((b = e.target.closest('[data-unx]'))) {
    const ex = S.extra.get(s.sj_no); if (ex) ex.delete(b.dataset.unx); renderST();
  }
});
function renderST() {
  const open = [...S.sj.values()].filter(s => s.status === SS.OPEN).sort((a, b) => ms(b.dibuat_at) - ms(a.dibuat_at));
  const s = SJ();
  $('#stSel').innerHTML = '<option value="">— pilih surat jalan —</option>' + open.concat(s && s.status !== SS.OPEN ? [s] : [])
    .map(x => `<option value="${esc(x.sj_no)}" ${x.sj_no === S.cur ? 'selected' : ''}>${esc(x.sj_no)} · ${esc(x.ekspedisi)} · ${liveDet(x.sj_no).length || x.total} paket</option>`).join('');
  $('#stEmpty').hidden = !!s; $('#stPanel').hidden = !s; if (!s) return;
  const done = s.status !== SS.OPEN;
  $('#stTitle').textContent = s.sj_no; $('#stTag').innerHTML = tag(s.status);
  $('#stInfo').innerHTML = [['Ekspedisi', s.ekspedisi], ['Dibuat', fDT(s.dibuat_at)], ['Tujuan', s.tujuan || '-'], ['Dibuat oleh', s.dibuat_oleh || '-']].map(([a, b]) => `<div><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('');
  const det = liveDet(s.sj_no);
  const ok = det.filter(d => d.status === DS.COCOK).sort((a, b) => ms(b.cek_at) - ms(a.cek_at));
  const pend = det.filter(d => d.status !== DS.COCOK);
  const extra = [...(S.extra.get(s.sj_no) || new Map()).values()];
  $('#stCount').textContent = `${ok.length} / ${det.length} cocok`;
  $('#stBar').style.width = (det.length ? ok.length / det.length * 100 : 0) + '%';
  $('#cOk').textContent = ok.length; $('#cPend').textContent = pend.length; $('#cBad').textContent = extra.length;
  $('#lOk').innerHTML = ok.map(x => `<li><span class="resi">${esc(x.resi)}${x.manual ? ' <span class="note">(manual)</span>' : ''}${x._pending ? '<span class="pend" title="sedang disimpan"></span>' : ''}</span>${done ? `<span class="note">${esc(fT(x.cek_at))}</span>` : `<button class="x" data-unok="${esc(x.resi)}" type="button">batal</button>`}</li>`).join('') || '<li class="note">Belum ada</li>';
  $('#lPend').innerHTML = pend.map(x => `<li><span class="resi">${esc(x.resi)}${x.status === DS.SELISIH ? ' ' + tag(RS.SELISIH) : ''}</span>${done ? '' : `<span><button class="x" data-man="${esc(x.resi)}" type="button">cek manual</button> <button class="x" data-rm="${esc(x.resi)}" type="button">keluarkan</button></span>`}</li>`).join('') || '<li class="note">Semua sudah cocok ✓</li>';
  $('#lBad').innerHTML = extra.map(x => `<li><span class="resi">${esc(x.resi)}</span>${done ? '' : `<button class="x" data-unx="${esc(x.resi)}" type="button">hapus</button>`}</li>`).join('') || '<li class="note">Tidak ada</li>';
  const a = document.activeElement;
  for (const [sel, f] of [['#stKi', 'kurir_internal'], ['#stKe', 'kurir_eksternal'], ['#stHp', 'hp_eksternal'], ['#stPlat', 'plat'], ['#stNote', 'catatan']]) { const el = $(sel); if (el !== a) el.value = s[f] || ''; el.disabled = done; }
  $('#stScan').disabled = done; $('#stFinish').disabled = done; $('#stCancel').disabled = done;
  $('#stPrint').textContent = done ? 'Cetak ulang' : 'Cetak draf (TTD basah)';
  for (const c of ['#padKi', '#padKe']) $(c).style.pointerEvents = done ? 'none' : 'auto';
}
$('#stFinish').addEventListener('click', e => {
  const s = SJ(), el = $('#fbFin'); if (!s || s.status !== SS.OPEN) return;
  const ki = $('#stKi').value.trim(), ke = $('#stKe').value.trim(), note = $('#stNote').value.trim();
  const det = liveDet(s.sj_no), miss = det.filter(d => d.status !== DS.COCOK);
  if (!ki || !ke) return fb(el, 'bad', 'Isi nama kurir Hypospot dan kurir ekspedisi.');
  if (pads.ki.empty() || pads.ke.empty()) return fb(el, 'bad', 'Kedua kurir harus tanda tangan dulu.');
  if (miss.length && S.set.wajib_catatan === 'ya' && !note) return fb(el, 'bad', `${miss.length} paket belum cocok. Isi catatan selisih sebelum menyelesaikan.`);
  const go = () => run(e.target, async () => {
    fb(el, 'warn', 'Menyimpan ke spreadsheet…');
    if (!(await API.flush())) throw Object.assign(new Error('Masih ada pencocokan yang belum terkirim. Cek koneksi internet lalu coba lagi.'), { code: 'PENDING' });
    const res = await API.call('selesai_sj', { sj_no: s.sj_no, kurir_internal: ki, kurir_eksternal: ke, hp_eksternal: $('#stHp').value.trim(), plat: $('#stPlat').value.trim(), catatan: note, ttd_internal: pads.ki.png(), ttd_eksternal: pads.ke.png() });
    merge(res); pads.ki.clear(); pads.ke.clear(); hideFb(el); renderAll();
    toast(`${res.sj.sj_no} selesai${res.sj.selisih ? ` · ${res.sj.selisih} selisih kembali ke antrian` : ''}`);
    if (S.set.auto_print === 'ya') printSJ(res.sj.sj_no);
  }).catch(er => fb(el, 'bad', esc(er.message)));
  if (miss.length) modal('Selesaikan dengan selisih?', `<p><b>${miss.length}</b> paket belum discan saat serah terima dan akan ditandai <b>SELISIH</b> lalu kembali ke antrian:</p><p class="resi">${esc(miss.slice(0, 12).map(d => d.resi).join(', '))}${miss.length > 12 ? '…' : ''}</p>`, [{ l: 'Kembali' }, { l: 'Ya, selesaikan', k: 'gold', f: go }]);
  else go();
});
$('#stCancel').addEventListener('click', () => {
  const s = SJ(); if (!s) return;
  modal('Batalkan surat jalan?', `<p>${esc(s.sj_no)} dibatalkan dan ${liveDet(s.sj_no).length} resi kembali ke antrian.</p><label for="cancelWhy">Alasan</label><input id="cancelWhy">`, [
    { l: 'Tidak' },
    { l: 'Batalkan', k: 'bad', f: () => run(null, async () => { await API.flush(); merge(await API.call('batal_sj', { sj_no: s.sj_no, alasan: ($('#cancelWhy') || {}).value || '' })); renderAll(); toast('Surat jalan dibatalkan'); }).catch(() => {}) }]);
});
$('#stPrint').addEventListener('click', () => { const s = SJ(); if (s) printSJ(s.sj_no); });

/* =========================================================
 *  CETAK
 * ========================================================= */
const LOGO_URL = new URL('assets/img/logo.png', location.href).href;
function barcode(t) { try { if (!window.JsBarcode) return ''; const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); JsBarcode(s, t, { format: 'CODE128', displayValue: false, height: 42, margin: 0, width: 1.6 }); return s.outerHTML; } catch (e) { return ''; } }
const safeImg = u => typeof u === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(u) ? u : '';
function sheetHTML(s, det, ttd, label, thermal) {
  const c = S.set, fin = s.status === SS.DONE || s.status === SS.DONE_SEL;
  const ok = det.filter(d => d.status === DS.COCOK), miss = det.filter(d => d.status !== DS.COCOK);
  const bc = barcode(s.sj_no), bcH = bc ? `<div class="bc">${bc}</div>` : '';
  const rows = det.map((d, i) => {
    const r = S.resi.get(String(d.resi)) || {}, m = fin && d.status !== DS.COCOK;
    return thermal
      ? `<tr class="${m ? 'm' : ''}"><td>${i + 1}</td><td class="r">${esc(d.resi)}</td><td>${fin ? (m ? 'SELISIH' : '✓') : '☐'}</td></tr>`
      : `<tr class="${m ? 'm' : ''}"><td>${i + 1}</td><td class="r">${esc(d.resi)}</td><td>${esc(r.marketplace || '-')}</td><td>${esc(fDT(r.scan_at))}</td><td class="ck">${fin ? (m ? 'SELISIH' : '✓ Cocok') : '☐'}</td></tr>`;
  }).join('');
  const si = safeImg(ttd && ttd.internal), se = safeImg(ttd && ttd.eksternal);
  const sig = (t, img, name, extra) => `<div class="sg"><div class="st">${esc(t)}</div><div class="si">${img ? `<img src="${img}" alt="">` : ''}</div><div class="sn">${esc(name || '(..............................)')}</div>${extra ? `<div class="sx">${esc(extra)}</div>` : ''}</div>`;
  const when = fDT(fin ? s.selesai_at : s.dibuat_at);
  if (thermal) return `<section class="sheet th"><div class="tl"><img src="${LOGO_URL}" alt=""></div><div class="tb">${esc(c.brand)}</div><div class="tc">${esc(c.pt)}<br>${esc(c.alamat)}</div><div class="tt">SURAT JALAN</div>${bcH}<div class="tn">${esc(s.sj_no)}</div>
    <div class="tm">${esc(when)}<br>Ekspedisi: <b>${esc(s.ekspedisi)}</b><br>Kurir Hypospot: ${esc(s.kurir_internal)}<br>Kurir ekspedisi: ${esc(s.kurir_eksternal || '-')} ${esc(s.hp_eksternal || '')} ${esc(s.plat || '')}</div>
    <table><tr><th>#</th><th>Resi</th><th></th></tr>${rows}</table><div class="tm"><b>Total ${det.length} paket · cocok ${fin ? ok.length : '-'} · selisih ${fin ? miss.length : '-'}</b>${s.catatan ? '<br>Catatan: ' + esc(s.catatan) : ''}</div>
    ${sig('Kurir Hypospot', si, s.kurir_internal)}${sig('Kurir ' + s.ekspedisi, se, s.kurir_eksternal, s.hp_eksternal)}<div class="tc">${esc(label)}</div></section>`;
  return `<section class="sheet"><header class="hd"><div class="lg"><img src="${LOGO_URL}" alt=""><div><div class="b">${esc(c.brand)}</div><div class="p">${esc(c.pt)}</div><div class="a">${esc(c.alamat)}${c.telp ? ' · ' + esc(c.telp) : ''}</div></div></div>
    <div class="rt"><div class="t">SURAT JALAN</div>${bcH}<div class="n">${esc(s.sj_no)}</div></div></header>
    ${label ? `<div class="lb">${esc(label)}</div>` : ''}
    <div class="meta"><div><span>Tanggal</span><b>${esc(when)}</b></div><div><span>Ekspedisi</span><b>${esc(s.ekspedisi)}</b></div><div><span>Tujuan</span><b>${esc(s.tujuan || '-')}</b></div>
    <div><span>Kurir Hypospot</span><b>${esc(s.kurir_internal)}</b></div><div><span>Kurir ekspedisi</span><b>${esc(s.kurir_eksternal || '-')}</b></div><div><span>HP / Plat</span><b>${esc(s.hp_eksternal || '-')} / ${esc(s.plat || '-')}</b></div></div>
    <div class="sum"><div><b>${det.length}</b><span>Total paket</span></div><div><b>${fin ? ok.length : '—'}</b><span>Cocok saat serah terima</span></div><div class="${fin && miss.length ? 'x' : ''}"><b>${fin ? miss.length : '—'}</b><span>Selisih</span></div></div>
    <table><thead><tr><th>No</th><th>Nomor resi</th><th>Marketplace</th><th>Discan gudang</th><th>Serah terima</th></tr></thead><tbody>${rows}</tbody></table>
    ${s.catatan ? `<div class="nt"><b>Catatan:</b> ${esc(s.catatan)}</div>` : ''}
    <div class="sgs">${sig('Diserahkan oleh, Kurir Hypospot', si, s.kurir_internal)}${sig('Diterima oleh, Kurir ' + s.ekspedisi, se, s.kurir_eksternal, s.hp_eksternal)}${sig('Mengetahui, Admin Gudang', '', s.dibuat_oleh)}</div>
    <div class="ft">Dengan tanda tangan di atas, kurir ekspedisi menyatakan telah menerima ${fin ? ok.length : det.length} paket dalam kondisi baik. Dicetak ${esc(fDT(Date.now()))} oleh ${esc(S.user ? S.user.nama : '-')} · Sistem Surat Jalan Hypospot</div></section>`;
}
function printDoc(s, det, ttd) {
  const th = S.set.kertas === '80';
  const labels = String(S.set.rangkap) === '2' ? ['Lembar 1 · Arsip Hypospot', 'Lembar 2 · Untuk Ekspedisi'] : [''];
  const css = th
    ? `@page{size:80mm auto;margin:3mm}body{font:11px/1.35 'Plus Jakarta Sans',Arial,sans-serif;color:#000;margin:0;width:74mm}.sheet{page-break-after:always;padding-bottom:6mm}.tl{text-align:center}.tl img{width:18mm;height:18mm}.tb{font-weight:800;font-size:15px;text-align:center}.tc{text-align:center;font-size:10px}.tt{text-align:center;font-weight:800;font-size:14px;margin-top:6px;border-top:1px dashed #000;padding-top:6px}.bc{text-align:center}.bc svg{max-width:100%;height:36px}.tn{text-align:center;font-weight:700}.tm{margin:6px 0}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px dotted #000;padding:2px;text-align:left}.r{font-weight:700;word-break:break-all}.m td{font-weight:800}.sg{margin-top:8px;text-align:center}.si{height:20mm}.si img{height:100%}.sn{border-top:1px solid #000;font-weight:700}.st,.sx{font-size:10px}`
    : `@page{size:A4;margin:11mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font:11.5px/1.4 'Plus Jakarta Sans',Arial,sans-serif;color:#111;margin:0}.sheet{page-break-after:always}.sheet:last-child{page-break-after:auto}
    .hd{display:flex;justify-content:space-between;gap:16px;align-items:center;background:#0b0b0a;color:#fff;padding:14px 18px;border-bottom:4px solid #c9a23a}.lg{display:flex;align-items:center;gap:12px}.lg img{width:58px;height:58px}.b{font-size:20px;font-weight:800;color:#c9a23a}.p{font-weight:700}.a{font-size:10.5px;color:#cfc8b8}.rt{text-align:right}.t{font-size:22px;font-weight:800;letter-spacing:.04em}.bc{background:#fff;padding:4px 6px;border-radius:4px;display:inline-block;margin-top:4px}.bc svg{height:34px;display:block}.n{font-weight:700;color:#c9a23a}
    .lb{text-align:right;font-weight:700;font-size:11px;margin:6px 0 0;color:#8a6d16}.meta{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 14px;margin:12px 0}.meta span{display:block;font-size:9.5px;color:#666}.meta b{font-size:12px}
    .sum{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}.sum div{border:1px solid #c9a23a;border-radius:6px;padding:6px 10px}.sum b{font-size:20px;display:block}.sum span{font-size:10px;color:#555}.sum .x{border-color:#b42318;color:#b42318}
    table{width:100%;border-collapse:collapse}th{background:#0b0b0a;color:#c9a23a;text-align:left;padding:5px 6px;font-size:10.5px}td{padding:4px 6px;border-bottom:1px solid #ddd}tr:nth-child(even) td{background:#faf7ee}.r,.ck{font-weight:700}.m td{background:#fbe9e7!important;color:#b42318}thead{display:table-header-group}tr{page-break-inside:avoid}
    .nt{margin-top:8px;border-left:3px solid #c9a23a;padding:4px 8px;background:#faf7ee}.sgs{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:16px;page-break-inside:avoid}.sg{text-align:center}.st{font-size:10.5px;color:#444}.si{height:22mm;display:flex;align-items:center;justify-content:center}.si img{max-height:22mm;max-width:100%}.sn{border-top:1px solid #111;font-weight:700;padding-top:3px}.sx{font-size:10px;color:#555}.ft{margin-top:14px;font-size:9.5px;color:#666;border-top:1px solid #ddd;padding-top:6px}`;
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>${esc(s.sj_no)}</title><link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet"><style>${css}</style></head><body>${labels.map(l => sheetHTML(s, det, ttd, l, th)).join('')}</body></html>`;
}
async function printSJ(no) {
  let s = S.sj.get(no), ttd = S.ttd.get(no);
  if (s && s.status !== SS.OPEN && !ttd) {
    try { const r = await API.call('get_sj', { sj_no: no }); merge(r); s = S.sj.get(no); ttd = S.ttd.get(no); } catch (e) { toast('Gagal mengambil tanda tangan: ' + e.message); }
  }
  if (!s) return toast('Surat jalan tidak ditemukan');
  const det = [...detOf(no).values()].filter(d => d.status !== DS.KELUAR);
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  f.onload = () => setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Gagal memanggil printer'); } setTimeout(() => f.remove(), 60000); }, 900);
  f.srcdoc = printDoc(s, det, ttd);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-print]'); if (!b) return;
  const no = b.dataset.print;
  if (!S.det.has(no)) run(null, async () => { merge(await API.call('get_sj', { sj_no: no })); printSJ(no); }).catch(() => {});
  else printSJ(no);
});

/* =========================================================
 *  LACAK & RIWAYAT (langsung dari spreadsheet)
 * ========================================================= */
$('#hEksp').innerHTML = '<option value="">Semua</option>' + EKSP.map(n => `<option>${esc(n)}</option>`).join('');
$('#hFrom').value = daysAgo(30); $('#hTo').value = dayKey();
let trkT, trkN = 0;
$('#trkIn').addEventListener('input', () => { clearTimeout(trkT); trkT = setTimeout(track, 450); });
async function track() {
  const q = clean($('#trkIn').value), out = $('#trkRes'), my = ++trkN;
  if (q.length < 4) { out.innerHTML = ''; return; }
  out.innerHTML = '<p class="note" style="margin-top:12px">Mencari di spreadsheet…</p>';
  try {
    const r = await API.call('lacak', { q }); if (my !== trkN) return;
    if (!arr(r.hasil).length) { out.innerHTML = '<div class="empty" style="margin-top:12px">Resi tidak ditemukan.</div>'; return; }
    out.innerHTML = r.hasil.map(h => `<div class="res"><div class="row"><span class="resi big" style="flex:3">${esc(h.resi.resi)}</span><span style="flex:none">${tag(h.resi.status)}</span></div>
      <p class="note">${esc(h.resi.ekspedisi)} · ${esc(h.resi.marketplace || '-')}${h.resi.sj_no ? ' · ' + esc(h.resi.sj_no) : ''}</p>
      <ul class="tl">${arr(h.log).sort((a, b) => ms(a.waktu) - ms(b.waktu)).map(l => `<li><b>${esc(fDT(l.waktu))}</b> — ${esc(l.aksi)}${l.sj_no ? ' · ' + esc(l.sj_no) : ''} · ${esc(l.user)}${l.detail ? ' · ' + esc(l.detail) : ''}</li>`).join('')}</ul></div>`).join('');
  } catch (e) { if (my === trkN) out.innerHTML = `<div class="empty" style="margin-top:12px">${esc(e.message)}</div>`; }
}
async function loadHist() {
  $('#hInfo').textContent = 'Memuat…';
  try {
    const r = await API.call('riwayat', { dari: $('#hFrom').value, sampai: $('#hTo').value, ekspedisi: $('#hEksp').value, status: $('#hStat').value });
    S.hist = arr(r.sj); for (const s of S.hist) if (!S.sj.has(s.sj_no) || S.sj.get(s.sj_no).updated_at <= s.updated_at) S.sj.set(s.sj_no, s);
    renderHist();
  } catch (e) { $('#hInfo').textContent = e.message; }
}
$('#hLoad').addEventListener('click', loadHist);
for (const id of ['#hEksp', '#hStat']) $(id).addEventListener('change', loadHist);
function renderHist() {
  const rows = S.hist;
  $('#hBody').innerHTML = rows.map(s => `<tr><td>${esc(fD(s.dibuat_at))}</td><td><b>${esc(s.sj_no)}</b></td><td>${esc(s.ekspedisi)}</td><td>${esc(s.kurir_internal)}</td><td>${esc(s.kurir_eksternal || '-')}</td><td class="n">${esc(s.total)}</td><td class="n">${s.status === SS.OPEN || s.status === SS.BATAL ? '-' : esc(s.selisih)}</td><td>${tag(s.status)}</td><td>${s.status === SS.OPEN ? `<button class="btn sm" data-open="${esc(s.sj_no)}" type="button">Buka</button>` : s.status === SS.BATAL ? '' : `<button class="btn sm" data-print="${esc(s.sj_no)}" type="button">Cetak ulang</button>`}</td></tr>`).join('');
  $('#hEmpty').innerHTML = rows.length ? '' : '<div class="empty">Belum ada surat jalan pada filter ini.</div>';
  $('#hInfo').textContent = `${rows.length} surat jalan · ${rows.reduce((a, s) => a + (Number(s.total) || 0), 0)} paket`;
}
$('#hCsv').addEventListener('click', () => {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Tanggal', 'No Surat Jalan', 'Ekspedisi', 'Kurir Hypospot', 'Kurir Ekspedisi', 'HP', 'Plat', 'Tujuan', 'Total', 'Cocok', 'Selisih', 'Status', 'Catatan', 'Dibuat oleh', 'Selesai'];
  const L = [head.map(q).join(',')].concat(S.hist.map(s => [fDT(s.dibuat_at), s.sj_no, s.ekspedisi, s.kurir_internal, s.kurir_eksternal, s.hp_eksternal, s.plat, s.tujuan, s.total, s.cocok, s.selisih, s.status, s.catatan, s.dibuat_oleh, s.selesai_at ? fDT(s.selesai_at) : ''].map(q).join(',')));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + L.join('\n')], { type: 'text/csv' }));
  a.download = `surat-jalan-${dayKey()}.csv`; a.click();
});

/* =========================================================
 *  PENGATURAN
 * ========================================================= */
function fillCfg() {
  const c = S.set;
  $('#cBrand').value = c.brand || ''; $('#cPt').value = c.pt || ''; $('#cAlamat').value = c.alamat || ''; $('#cTelp').value = c.telp || '';
  $('#cAuto').checked = c.auto_print === 'ya'; $('#cStrict').checked = c.wajib_catatan === 'ya';
  $('#cKertas').value = c.kertas === '80' ? '80' : 'A4'; $('#cRangkap').value = String(c.rangkap || '1');
  const admin = S.user && S.user.role === 'admin';
  for (const id of ['#cBrand', '#cPt', '#cAlamat', '#cTelp', '#cKurir', '#cAuto', '#cStrict', '#cKertas', '#cRangkap', '#cSave']) $(id).disabled = !admin;
  $('#cNote').textContent = admin ? 'Tersimpan ke tab SETTINGS & KURIR di spreadsheet.' : 'Hanya admin yang bisa mengubah pengaturan (role di tab USERS).';
}
$('#cSave').addEventListener('click', e => run(e.target, async () => {
  const settings = { brand: $('#cBrand').value, pt: $('#cPt').value, alamat: $('#cAlamat').value, telp: $('#cTelp').value,
    auto_print: $('#cAuto').checked ? 'ya' : 'tidak', wajib_catatan: $('#cStrict').checked ? 'ya' : 'tidak', kertas: $('#cKertas').value, rangkap: $('#cRangkap').value };
  merge(await API.call('simpan_settings', { settings }));
  merge(await API.call('simpan_kurir', { internal: $('#cKurir').value.split('\n').map(x => x.trim()).filter(Boolean) }));
  toast('Pengaturan disimpan ke spreadsheet');
}).catch(() => {}));
$('#apiTest').addEventListener('click', async e => {
  const el = $('#fbApi'); fb(el, 'warn', 'Menghubungi server…'); const t0 = performance.now();
  try { await API.call('ping'); fb(el, 'ok', `Terhubung ke Apps Script ✓ (${Math.round(performance.now() - t0)} ms)`); }
  catch (er) { fb(el, 'bad', esc(er.message)); }
});
$('#apiRetry').addEventListener('click', () => { API.pump(); toast(`${API.pending()} data dikirim ulang`); });

/* =========================================================
 *  RENDER
 * ========================================================= */
function renderStats() {
  const all = [...S.resi.values()];
  const scT = all.filter(r => r.status !== RS.HAPUS && isToday(r.scan_at)).length;
  const q = queueOf().length, inSj = all.filter(r => r.status === RS.SJ).length;
  const openN = [...S.sj.values()].filter(s => s.status === SS.OPEN).length;
  const doneT = all.filter(r => r.status === RS.DONE && isToday(r.updated_at)).length;
  const sel = all.filter(r => r.status === RS.SELISIH).length;
  $('#stats').innerHTML = [[scT, 'Discan hari ini', ''], [q, 'Siap kirim', 'g'], [inSj, `Di ${openN} surat jalan`, ''], [doneT, 'Diserahkan hari ini', ''], [sel, 'Selisih belum beres', sel ? 'r' : '']]
    .map(([n, l, c]) => `<div class="stat ${c}"><b>${n}</b><span>${esc(l)}</span></div>`).join('');
}
function renderQueue() {
  const by = new Map(); for (const it of queueOf()) by.set(it.ekspedisi, (by.get(it.ekspedisi) || []).concat(it));
  $('#queue').innerHTML = by.size ? [...by].map(([e, l]) => {
    const sel = l.filter(x => x.status === RS.SELISIH).length;
    return `<div class="q"><b class="c">${l.length}</b><div class="nm"><b>${esc(e)}</b><small>terlama ${esc(fDT(l[0].scan_at))}${sel ? ` · <span style="color:var(--bad)">${sel} selisih</span>` : ''}</small></div><button class="btn sm pri" data-mk="${esc(e)}" type="button">Buat surat jalan</button></div>`;
  }).join('') : '<div class="empty">Antrian kosong. Scan resi untuk mulai.</div>';
}
function renderToday() {
  const l = [...S.resi.values()].filter(r => r.status !== RS.HAPUS && isToday(r.scan_at)).sort((a, b) => ms(b.scan_at) - ms(a.scan_at));
  $('#todayCount').textContent = l.length ? `${l.length} resi` : '';
  $('#todayList').innerHTML = l.slice(0, 100).map(r => `<tr><td>${esc(fT(r.scan_at))}</td><td class="resi">${esc(r.resi)}${r._pending ? '<span class="pend" title="sedang disimpan"></span>' : ''}</td><td>${esc(r.ekspedisi)}</td><td>${esc(r.marketplace || '-')}</td><td>${esc(r.scan_by || '-')}</td><td>${tag(r.status)}</td><td>${(r.status === RS.SIAP || r.status === RS.SELISIH) && !r._pending ? `<button class="x" data-del="${esc(r.resi)}" type="button">hapus</button>` : ''}</td></tr>`).join('');
  $('#todayEmpty').innerHTML = l.length ? '' : '<div class="empty">Belum ada scan hari ini.</div>';
}
function renderSJForm() {
  const sel = $('#sjEksp'), v = sel.value || act.e, q = queueOf();
  sel.innerHTML = EKSP.map(n => `<option ${n === v ? 'selected' : ''}>${esc(n)}</option>`).map((o, i) => o.replace('</option>', ` (${q.filter(x => x.ekspedisi === EKSP[i]).length})</option>`)).join('');
  [...sel.options].forEach((o, i) => o.value = EKSP[i]);
  sel.value = v;
  renderPick();
}
function renderAll() { renderStats(); renderChips(); renderQueue(); renderToday(); renderSJForm(); renderOpen(); renderST(); setConn(); }

/* ---------- mulai ---------- */
const saved = API.cred();
if (saved && saved.user && saved.pin && API.ready()) {
  $('#lgUser').value = saved.user;
  API.call('login').then(r => { S.user = r.user; return start(); }).catch(e => {
    if (e.code === 'AUTH') return logout('Silakan masuk lagi.');
    // offline: tetap buka dengan data antrian lokal
    S.user = { nama: saved.user, role: 'user' }; connErr = e.message; start();
  });
} else if (!API.ready()) {
  fb($('#fbLogin'), 'warn', 'URL API belum diisi. Buka assets/js/config.js dan tempel URL Web App Apps Script.');
}
})();
