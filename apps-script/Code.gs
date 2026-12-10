/**
 * ============================================================
 *  SURAT JALAN HYPOSPOT — API (Google Apps Script)
 *  Frontend : GitHub Pages (index.html)
 *  Backend  : file ini, di-deploy sebagai Web App
 *  Database : spreadsheet tempat script ini dipasang
 * ============================================================
 *  Pasang:
 *   1. Spreadsheet → Extensions → Apps Script → tempel file ini.
 *   2. Pilih fungsi `setup` → Run → izinkan akses (sekali saja).
 *   3. Deploy → New deployment → Web app
 *        Execute as: Me | Who has access: Anyone → Deploy
 *   4. Salin URL /exec ke assets/js/config.js di repo GitHub.
 *   5. Login pertama: nama "Admin", PIN "1234" → segera ganti di tab USERS.
 * ============================================================
 */

const TZ = 'Asia/Jakarta';

const TABLES = {
  RESI:        ['resi', 'ekspedisi', 'marketplace', 'status', 'sj_no', 'scan_at', 'scan_by', 'updated_at', 'catatan'],
  SURAT_JALAN: ['sj_no', 'tanggal', 'ekspedisi', 'kurir_internal', 'kurir_eksternal', 'hp_eksternal', 'plat', 'tujuan',
                'total', 'cocok', 'selisih', 'status', 'catatan', 'dibuat_oleh', 'dibuat_at', 'selesai_at', 'updated_at'],
  SJ_DETAIL:   ['sj_no', 'resi', 'status', 'cek_at', 'cek_by', 'manual', 'updated_at'],
  TTD:         ['sj_no', 'ttd_internal', 'ttd_eksternal', 'updated_at'],
  LOG:         ['waktu', 'aksi', 'resi', 'sj_no', 'user', 'detail'],
  KURIR:       ['nama', 'tipe', 'ekspedisi', 'hp', 'plat', 'aktif'],
  USERS:       ['nama', 'pin', 'role', 'aktif'],
  SETTINGS:    ['key', 'value']
};

// Nilai status (ditulis apa adanya ke spreadsheet supaya mudah dibaca)
const R = { SIAP: 'Siap kirim', SJ: 'Di surat jalan', DONE: 'Diserahkan', SELISIH: 'Selisih', HAPUS: 'Dihapus' };
const S = { OPEN: 'Menunggu serah terima', DONE: 'Selesai', DONE_SEL: 'Selesai (ada selisih)', BATAL: 'Batal' };
const D = { BELUM: 'Belum dicek', COCOK: 'Cocok', SELISIH: 'Selisih', KELUAR: 'Dikeluarkan' };

const DEFAULT_SETTINGS = {
  brand: 'Hypospot Shoes Care', pt: 'PT Hypospot Amerta Sejahtera',
  alamat: 'Jl. Dr. Susilo VI No. 4A, Grogol, Jakarta Barat', telp: '',
  auto_print: 'ya', kertas: 'A4', rangkap: '2', wajib_catatan: 'ya'
};

const BLACK = '#0b0b0a', GOLD = '#c9a23a';

/* ============================================================
 *  SETUP
 * ============================================================ */
function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(TZ);
  Object.keys(TABLES).forEach(name => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    const head = TABLES[name];
    sh.getRange(1, 1, 1, head.length).setValues([head])
      .setBackground(BLACK).setFontColor(GOLD).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  // kolom teks (resi & nomor SJ jangan berubah jadi angka)
  ss.getSheetByName('RESI').getRange('A:A').setNumberFormat('@');
  ss.getSheetByName('SJ_DETAIL').getRange('A:B').setNumberFormat('@');
  ss.getSheetByName('SURAT_JALAN').getRange('A:A').setNumberFormat('@');
  ss.getSheetByName('TTD').getRange('A:A').setNumberFormat('@');
  ss.getSheetByName('LOG').getRange('C:D').setNumberFormat('@');
  ss.getSheetByName('USERS').getRange('B:B').setNumberFormat('@');
  [['RESI', 'F:F'], ['RESI', 'H:H'], ['SURAT_JALAN', 'O:Q'], ['SJ_DETAIL', 'D:D'], ['SJ_DETAIL', 'G:G'], ['LOG', 'A:A'], ['TTD', 'D:D']]
    .forEach(([n, r]) => ss.getSheetByName(n).getRange(r).setNumberFormat('dd/mm/yyyy hh:mm:ss'));

  const users = ss.getSheetByName('USERS');
  if (users.getLastRow() < 2) users.getRange(2, 1, 1, 4).setValues([['Admin', '1234', 'admin', 'ya']]);
  const set = ss.getSheetByName('SETTINGS');
  if (set.getLastRow() < 2) {
    const rows = Object.keys(DEFAULT_SETTINGS).map(k => [k, DEFAULT_SETTINGS[k]]);
    set.getRange(2, 1, rows.length, 2).setValues(rows);
  }

  // warna status
  const color = (sh, range) => {
    const rules = [[R.SELISIH, '#fbe9e7', '#b42318'], [R.DONE, '#e5f3ea', '#1f7a4a'], [S.DONE, '#e5f3ea', '#1f7a4a'],
                   [R.SIAP, '#f7eed4', '#8a6d16'], [D.COCOK, '#e5f3ea', '#1f7a4a'], [S.BATAL, '#eeeeee', '#666666']];
    sh.setConditionalFormatRules(rules.map(([t, bg, fg]) => SpreadsheetApp.newConditionalFormatRule()
      .whenTextContains(t).setBackground(bg).setFontColor(fg).setRanges([sh.getRange(range)]).build()));
  };
  color(ss.getSheetByName('RESI'), 'D2:D');
  color(ss.getSheetByName('SURAT_JALAN'), 'L2:L');
  color(ss.getSheetByName('SJ_DETAIL'), 'C2:C');
  ss.getSheetByName('TTD').hideSheet();

  // DASHBOARD
  const db = ss.getSheetByName('DASHBOARD') || ss.insertSheet('DASHBOARD', 0);
  db.clear();
  const rows = [
    ['DASHBOARD SURAT JALAN HYPOSPOT', ''],
    ['Diperbarui', '=NOW()'],
    ['', ''],
    ['Resi discan hari ini', '=COUNTIFS(RESI!F:F,">="&TODAY())'],
    ['Siap kirim (antrian)', '=COUNTIF(RESI!D:D,"' + R.SIAP + '")'],
    ['Di surat jalan', '=COUNTIF(RESI!D:D,"' + R.SJ + '")'],
    ['Selisih belum beres', '=COUNTIF(RESI!D:D,"' + R.SELISIH + '")'],
    ['Diserahkan hari ini', '=COUNTIFS(SJ_DETAIL!C:C,"' + D.COCOK + '",SURAT_JALAN!P:P,">="&TODAY())'],
    ['', ''],
    ['Surat jalan menunggu serah terima', '=COUNTIF(SURAT_JALAN!L:L,"' + S.OPEN + '")'],
    ['Surat jalan selesai hari ini', '=COUNTIFS(SURAT_JALAN!L:L,"Selesai*",SURAT_JALAN!P:P,">="&TODAY())'],
    ['Total diserahkan (semua waktu)', '=COUNTIF(RESI!D:D,"' + R.DONE + '")']
  ];
  db.getRange(1, 1, rows.length, 2).setValues(rows);
  db.getRange('A1:B1').merge().setBackground(BLACK).setFontColor(GOLD).setFontWeight('bold').setFontSize(13);
  db.getRange('B2').setNumberFormat('dd/mm/yyyy hh:mm');
  db.getRange('B4:B12').setFontWeight('bold').setHorizontalAlignment('right');
  db.setColumnWidth(1, 300);

  ['Sheet1', 'Lembar1', 'Sheet 1'].forEach(n => {
    const s = ss.getSheetByName(n);
    if (s && s.getLastRow() === 0) ss.deleteSheet(s);
  });
}

/* ============================================================
 *  ROUTER
 * ============================================================ */
function doGet(e) {
  return handle_(Object.assign({}, (e && e.parameter) || {}));
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out_({ ok: false, code: 'BAD_JSON', msg: 'Format data salah' }); }
  return handle_(body);
}

const PUBLIC = { ping: true };
const ADMIN = { simpan_settings: true, simpan_kurir: true };
const WRITE = { scan: 1, scan_bulk: 1, hapus_resi: 1, buat_sj: 1, cek: 1, batal_cek: 1, tambah_ke_sj: 1, keluarkan: 1,
                update_sj: 1, selesai_sj: 1, batal_sj: 1, simpan_settings: 1, simpan_kurir: 1 };

function handle_(p) {
  const action = String(p.action || '');
  try {
    if (action === 'ping') return out_({ ok: true, app: 'Surat Jalan Hypospot', now: Date.now() });
    const user = auth_(p.user, p.pin);
    if (!user) return out_({ ok: false, code: 'AUTH', msg: 'Nama atau PIN salah' });
    if (ADMIN[action] && user.role !== 'admin') return out_({ ok: false, code: 'FORBIDDEN', msg: 'Hanya admin' });
    const fn = API[action];
    if (!fn) return out_({ ok: false, code: 'UNKNOWN', msg: 'Aksi tidak dikenal: ' + action });
    let res;
    if (WRITE[action]) {
      const lock = LockService.getScriptLock();
      if (!lock.tryLock(20000)) return out_({ ok: false, code: 'BUSY', msg: 'Server sibuk, coba lagi' });
      try { res = fn(p, user); SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
    } else res = fn(p, user);
    return out_(Object.assign({ ok: true, now: Date.now() }, res));
  } catch (err) {
    return out_({ ok: false, code: 'ERROR', msg: String(err && err.message || err) });
  }
}

/* ============================================================
 *  API
 * ============================================================ */
const API = {
  login(p, u) {
    return { user: { nama: u.nama, role: u.role } };
  },

  // Data awal: antrian aktif, SJ 60 hari terakhir, pengaturan, kurir
  bootstrap(p) {
    const since = Date.now() - 60 * 864e5, recent = Date.now() - 3 * 864e5;
    const sj = T_('SURAT_JALAN').all().filter(s => s.status === S.OPEN || ms_(s.dibuat_at) >= since);
    const nos = {}; sj.forEach(s => nos[s.sj_no] = 1);
    const resi = T_('RESI').all().filter(r => r.status === R.SIAP || r.status === R.SJ || r.status === R.SELISIH ||
                                              ms_(r.updated_at) >= recent || (r.sj_no && nos[r.sj_no]));
    const detail = T_('SJ_DETAIL').all().filter(d => nos[d.sj_no]);
    return { settings: settings_(), kurir: T_('KURIR').all().map(clean_), resi: resi.map(clean_), sj: sj.map(clean_), detail: detail.map(clean_) };
  },

  // Perubahan sejak waktu tertentu (polling)
  changes(p) {
    const t = Number(p.since || 0);
    const f = r => ms_(r.updated_at) > t;
    return {
      resi: T_('RESI').all().filter(f).map(clean_),
      sj: T_('SURAT_JALAN').all().filter(f).map(clean_),
      detail: T_('SJ_DETAIL').all().filter(f).map(clean_),
      settings: settings_(), kurir: T_('KURIR').all().map(clean_)
    };
  },

  scan(p, u) {
    return scanOne_(p, u);
  },

  scan_bulk(p, u) {
    return { hasil: (p.items || []).slice(0, 500).map(it => scanOne_(Object.assign({}, it), u)) };
  },

  hapus_resi(p, u) {
    const t = T_('RESI'), r = t.find('resi', key_(p.resi));
    if (!r) throw new Error('Resi tidak ditemukan');
    if (r.status !== R.SIAP && r.status !== R.SELISIH) throw new Error('Resi sudah masuk surat jalan, tidak bisa dihapus');
    r.status = R.HAPUS; r.updated_at = now_(); r.catatan = p.alasan || r.catatan;
    t.save(r);
    log_('Hapus dari antrian', r.resi, '', u, p.alasan || '');
    return { resi: clean_(r) };
  },

  buat_sj(p, u) {
    const eksp = str_(p.ekspedisi);
    if (!eksp) throw new Error('Ekspedisi wajib diisi');
    if (!str_(p.kurir_internal)) throw new Error('Kurir Hypospot wajib diisi');
    const list = (p.resi || []).map(key_).filter(Boolean);
    if (!list.length) throw new Error('Belum ada resi dipilih');

    const tr = T_('RESI'), all = tr.index('resi');
    const ok = [], skip = [];
    list.forEach(k => {
      const r = all[k];
      if (!r) skip.push({ resi: k, alasan: 'belum discan' });
      else if (r.status !== R.SIAP && r.status !== R.SELISIH) skip.push({ resi: k, alasan: r.status + (r.sj_no ? ' (' + r.sj_no + ')' : '') });
      else if (r.ekspedisi !== eksp) skip.push({ resi: k, alasan: 'milik ' + r.ekspedisi });
      else ok.push(r);
    });
    if (!ok.length) throw new Error('Tidak ada resi yang bisa dimasukkan: ' + skip.map(s => s.resi + ' ' + s.alasan).join(', '));

    const ts = T_('SURAT_JALAN');
    const ymd = Utilities.formatDate(new Date(), TZ, 'yyMMdd');
    const today = ts.all().filter(s => String(s.sj_no).indexOf('SJ/HPS/' + ymd + '/') === 0).length;
    const no = 'SJ/HPS/' + ymd + '/' + ('0' + (today + 1)).slice(-2);
    const n = now_();
    const sj = {
      sj_no: no, tanggal: Utilities.formatDate(n, TZ, 'yyyy-MM-dd'), ekspedisi: eksp,
      kurir_internal: str_(p.kurir_internal), kurir_eksternal: str_(p.kurir_eksternal), hp_eksternal: str_(p.hp_eksternal),
      plat: str_(p.plat), tujuan: str_(p.tujuan), total: ok.length, cocok: 0, selisih: 0, status: S.OPEN,
      catatan: '', dibuat_oleh: u.nama, dibuat_at: n, selesai_at: '', updated_at: n
    };
    ts.insert(sj);
    T_('SJ_DETAIL').insertMany(ok.map(r => ({ sj_no: no, resi: r.resi, status: D.BELUM, cek_at: '', cek_by: '', manual: '', updated_at: n })));
    ok.forEach(r => { r.status = R.SJ; r.sj_no = no; r.updated_at = n; tr.save(r); });
    rememberKurir_(sj);
    log_('Buat surat jalan', '', no, u, ok.length + ' paket · ' + eksp + ' · ' + sj.kurir_internal + ' → ' + (sj.kurir_eksternal || '-'));
    return getSj_(no, { skip: skip });
  },

  // Scan ulang saat serah terima
  cek(p, u) {
    const no = str_(p.sj_no), k = key_(p.resi);
    const sj = T_('SURAT_JALAN').find('sj_no', no);
    if (!sj) throw new Error('Surat jalan tidak ditemukan');
    if (sj.status !== S.OPEN) throw new Error('Surat jalan sudah ' + sj.status);
    const td = T_('SJ_DETAIL');
    const d = td.all().find(x => x.sj_no === no && x.resi === k && x.status !== D.KELUAR);
    if (d) {
      if (d.status === D.COCOK) return { hasil: 'SUDAH', resi: k, detail: clean_(d) };
      d.status = D.COCOK; d.cek_at = now_(); d.cek_by = u.nama; d.manual = p.manual ? 'ya' : ''; d.updated_at = d.cek_at;
      td.save(d);
      touchSj_(sj);
      log_(p.manual ? 'Cocok (cek manual)' : 'Cocok saat serah terima', k, no, u, '');
      return { hasil: 'COCOK', resi: k, detail: clean_(d) };
    }
    const r = T_('RESI').find('resi', k);
    let hasil, info = '';
    if (!r || r.status === R.HAPUS) hasil = 'BELUM_SCAN';
    else if (r.ekspedisi !== sj.ekspedisi) { hasil = 'BEDA_EKSPEDISI'; info = r.ekspedisi; }
    else if (r.status === R.SJ) { hasil = 'SJ_LAIN'; info = r.sj_no; }
    else if (r.status === R.DONE) { hasil = 'SUDAH_DISERAHKAN'; info = r.sj_no; }
    else hasil = 'ANTRIAN';
    log_('Discan tapi tidak ada di SJ', k, no, u, hasil + (info ? ' · ' + info : ''));
    return { hasil: hasil, resi: k, info: info, data: r ? clean_(r) : null };
  },

  batal_cek(p, u) {
    const no = str_(p.sj_no), k = key_(p.resi), td = T_('SJ_DETAIL');
    const d = td.all().find(x => x.sj_no === no && x.resi === k && x.status === D.COCOK);
    if (!d) throw new Error('Data cek tidak ditemukan');
    assertOpen_(no);
    d.status = D.BELUM; d.cek_at = ''; d.cek_by = ''; d.manual = ''; d.updated_at = now_();
    td.save(d);
    log_('Batal cocok', k, no, u, '');
    return { detail: clean_(d) };
  },

  // Tambah resi ke SJ yang sedang serah terima (dari antrian, atau daftarkan baru)
  tambah_ke_sj(p, u) {
    const no = str_(p.sj_no), k = key_(p.resi);
    const sj = assertOpen_(no);
    const tr = T_('RESI');
    let r = tr.find('resi', k);
    const n = now_();
    if (!r || r.status === R.HAPUS) {
      if (!p.daftarkan) throw new Error('Resi belum discan di gudang');
      if (r) { r.status = R.SIAP; r.ekspedisi = sj.ekspedisi; r.scan_at = n; r.scan_by = u.nama; }
      else { r = { resi: k, ekspedisi: sj.ekspedisi, marketplace: str_(p.marketplace), status: R.SIAP, sj_no: '', scan_at: n, scan_by: u.nama, updated_at: n, catatan: 'didaftarkan saat serah terima' }; tr.insert(r); r = tr.find('resi', k); }
      log_('Scan gudang', k, '', u, 'didaftarkan saat serah terima');
    }
    if (r.ekspedisi !== sj.ekspedisi) throw new Error('Resi milik ' + r.ekspedisi);
    if (r.status !== R.SIAP && r.status !== R.SELISIH) throw new Error('Resi berstatus ' + r.status);
    T_('SJ_DETAIL').insert({ sj_no: no, resi: k, status: D.COCOK, cek_at: n, cek_by: u.nama, manual: '', updated_at: n });
    r.status = R.SJ; r.sj_no = no; r.updated_at = n; tr.save(r);
    sj.total = Number(sj.total || 0) + 1; touchSj_(sj);
    log_('Ditambahkan ke SJ & cocok', k, no, u, '');
    return getSj_(no);
  },

  keluarkan(p, u) {
    const no = str_(p.sj_no), k = key_(p.resi);
    const sj = assertOpen_(no);
    const td = T_('SJ_DETAIL');
    const d = td.all().find(x => x.sj_no === no && x.resi === k && x.status !== D.KELUAR);
    if (!d) throw new Error('Resi tidak ada di surat jalan ini');
    const n = now_();
    d.status = D.KELUAR; d.updated_at = n; td.save(d);
    const tr = T_('RESI'), r = tr.find('resi', k);
    if (r) { r.status = R.SIAP; r.sj_no = ''; r.updated_at = n; tr.save(r); }
    sj.total = Math.max(0, Number(sj.total || 0) - 1); touchSj_(sj);
    log_('Dikeluarkan dari SJ', k, no, u, p.alasan || '');
    return getSj_(no);
  },

  update_sj(p) {
    const sj = assertOpen_(str_(p.sj_no));
    ['kurir_internal', 'kurir_eksternal', 'hp_eksternal', 'plat', 'tujuan', 'catatan'].forEach(f => { if (p[f] !== undefined) sj[f] = str_(p[f]); });
    touchSj_(sj);
    return { sj: clean_(sj) };
  },

  selesai_sj(p, u) {
    const no = str_(p.sj_no);
    const sj = assertOpen_(no);
    ['kurir_internal', 'kurir_eksternal', 'hp_eksternal', 'plat', 'catatan'].forEach(f => { if (p[f] !== undefined) sj[f] = str_(p[f]); });
    if (!sj.kurir_internal || !sj.kurir_eksternal) throw new Error('Nama kedua kurir wajib diisi');
    if (!png_(p.ttd_internal) || !png_(p.ttd_eksternal)) throw new Error('Tanda tangan kedua kurir wajib ada');
    const td = T_('SJ_DETAIL'), tr = T_('RESI'), idx = tr.index('resi');
    const n = now_();
    const det = td.all().filter(d => d.sj_no === no && d.status !== D.KELUAR);
    const miss = det.filter(d => d.status !== D.COCOK);
    if (miss.length && settings_().wajib_catatan === 'ya' && !sj.catatan) throw new Error(miss.length + ' paket belum cocok, isi catatan selisih');
    det.forEach(d => {
      const r = idx[d.resi];
      if (d.status === D.COCOK) { if (r) { r.status = R.DONE; r.updated_at = n; tr.save(r); } }
      else { d.status = D.SELISIH; d.updated_at = n; td.save(d); if (r) { r.status = R.SELISIH; r.updated_at = n; r.catatan = 'Selisih ' + no; tr.save(r); } }
    });
    sj.cocok = det.length - miss.length; sj.selisih = miss.length; sj.total = det.length;
    sj.status = miss.length ? S.DONE_SEL : S.DONE; sj.selesai_at = n; touchSj_(sj, n);
    T_('TTD').insert({ sj_no: no, ttd_internal: p.ttd_internal, ttd_eksternal: p.ttd_eksternal, updated_at: n });
    rememberKurir_(sj);
    log_('Serah terima selesai', '', no, u, sj.cocok + ' diserahkan · ' + sj.selisih + ' selisih · ' + sj.kurir_internal + ' → ' + sj.kurir_eksternal);
    miss.forEach(d => log_('SELISIH (tidak diserahkan)', d.resi, no, u, sj.catatan));
    return getSj_(no);
  },

  batal_sj(p, u) {
    const no = str_(p.sj_no);
    const sj = assertOpen_(no);
    const td = T_('SJ_DETAIL'), tr = T_('RESI'), idx = tr.index('resi'), n = now_();
    td.all().filter(d => d.sj_no === no && d.status !== D.KELUAR).forEach(d => {
      d.status = D.KELUAR; d.updated_at = n; td.save(d);
      const r = idx[d.resi];
      if (r && r.sj_no === no) { r.status = R.SIAP; r.sj_no = ''; r.updated_at = n; tr.save(r); }
    });
    sj.status = S.BATAL; sj.selesai_at = n; sj.catatan = str_(p.alasan) || sj.catatan; touchSj_(sj, n);
    log_('Surat jalan dibatalkan', '', no, u, p.alasan || '');
    return getSj_(no);
  },

  get_sj(p) {
    return getSj_(str_(p.sj_no), { ttd: true });
  },

  lacak(p) {
    const q = key_(p.q);
    if (q.length < 4) return { hasil: [] };
    const resi = T_('RESI').all().filter(r => String(r.resi).indexOf(q) >= 0).slice(0, 20);
    const keys = {}; resi.forEach(r => keys[r.resi] = 1);
    const logs = T_('LOG').all().filter(l => keys[l.resi]).map(clean_);
    const det = T_('SJ_DETAIL').all().filter(d => keys[d.resi]).map(clean_);
    return { hasil: resi.map(r => ({ resi: clean_(r), log: logs.filter(l => l.resi === r.resi), detail: det.filter(d => d.resi === r.resi) })) };
  },

  riwayat(p) {
    const from = p.dari ? new Date(p.dari + 'T00:00:00+07:00').getTime() : 0;
    const to = p.sampai ? new Date(p.sampai + 'T23:59:59+07:00').getTime() : Infinity;
    const list = T_('SURAT_JALAN').all().filter(s => {
      const t = ms_(s.dibuat_at);
      return t >= from && t <= to && (!p.ekspedisi || s.ekspedisi === p.ekspedisi) && (!p.status || String(s.status).indexOf(p.status) === 0);
    }).map(clean_).reverse().slice(0, 1000);
    return { sj: list };
  },

  simpan_settings(p, u) {
    const t = T_('SETTINGS'), idx = t.index('key'), data = p.settings || {};
    Object.keys(DEFAULT_SETTINGS).forEach(k => {
      if (data[k] === undefined) return;
      const v = str_(data[k]);
      if (idx[k]) { idx[k].value = v; t.save(idx[k]); } else t.insert({ key: k, value: v });
    });
    log_('Ubah pengaturan', '', '', u, '');
    return { settings: settings_() };
  },

  simpan_kurir(p, u) {
    const t = T_('KURIR');
    const names = (p.internal || []).map(str_).filter(Boolean);
    const all = t.all();
    all.filter(k => k.tipe === 'internal').forEach(k => { k.aktif = names.indexOf(k.nama) >= 0 ? 'ya' : 'tidak'; t.save(k); });
    names.forEach(nm => { if (!all.some(k => k.tipe === 'internal' && k.nama === nm)) t.insert({ nama: nm, tipe: 'internal', ekspedisi: '', hp: '', plat: '', aktif: 'ya' }); });
    log_('Ubah daftar kurir', '', '', u, names.join(', '));
    return { kurir: T_('KURIR').all().map(clean_) };
  }
};

/* ============================================================
 *  LOGIKA BANTU
 * ============================================================ */
function scanOne_(p, u) {
  const k = key_(p.resi);
  if (!/^[A-Z0-9][A-Z0-9\-_.]{5,39}$/.test(k)) return { hasil: 'FORMAT', resi: k };
  const eksp = str_(p.ekspedisi);
  if (!eksp) return { hasil: 'FORMAT', resi: k, msg: 'Ekspedisi kosong' };
  const t = T_('RESI');
  const r = t.find('resi', k);
  const n = now_();
  if (r && r.status !== R.HAPUS) return { hasil: 'DUPLIKAT', resi: k, data: clean_(r) };
  if (r) {
    Object.assign(r, { ekspedisi: eksp, marketplace: str_(p.marketplace), status: R.SIAP, sj_no: '', scan_at: n, scan_by: u.nama, updated_at: n, catatan: '' });
    t.save(r);
  } else {
    t.insert({ resi: k, ekspedisi: eksp, marketplace: str_(p.marketplace), status: R.SIAP, sj_no: '', scan_at: n, scan_by: u.nama, updated_at: n, catatan: '' });
  }
  log_('Scan gudang', k, '', u, eksp + (p.marketplace ? ' · ' + p.marketplace : ''));
  return { hasil: 'OK', resi: k, data: clean_(t.find('resi', k)) };
}

function getSj_(no, opt) {
  opt = opt || {};
  const sj = T_('SURAT_JALAN').find('sj_no', no);
  if (!sj) throw new Error('Surat jalan tidak ditemukan');
  const det = T_('SJ_DETAIL').all().filter(d => d.sj_no === no);
  const keys = {}; det.forEach(d => keys[d.resi] = 1);
  const resi = T_('RESI').all().filter(r => keys[r.resi]).map(clean_);
  const res = { sj: clean_(sj), detail: det.map(clean_), resi: resi };
  if (opt.ttd || sj.status !== S.OPEN) {
    const t = T_('TTD').all().filter(x => x.sj_no === no).pop();
    if (t) res.ttd = { internal: t.ttd_internal, eksternal: t.ttd_eksternal };
  }
  if (opt.skip) res.skip = opt.skip;
  return res;
}

function assertOpen_(no) {
  const sj = T_('SURAT_JALAN').find('sj_no', no);
  if (!sj) throw new Error('Surat jalan tidak ditemukan');
  if (sj.status !== S.OPEN) throw new Error('Surat jalan sudah ' + sj.status);
  return sj;
}

function touchSj_(sj, n) {
  const t = T_('SURAT_JALAN');
  const det = T_('SJ_DETAIL').all().filter(d => d.sj_no === sj.sj_no && d.status !== D.KELUAR);
  if (sj.status === S.OPEN) { sj.cocok = det.filter(d => d.status === D.COCOK).length; sj.total = det.length; }
  sj.updated_at = n || now_();
  t.save(sj);
}

function rememberKurir_(sj) {
  if (!sj.kurir_eksternal) return;
  const t = T_('KURIR');
  const k = t.all().find(x => x.tipe === 'eksternal' && x.nama === sj.kurir_eksternal && x.ekspedisi === sj.ekspedisi);
  if (k) { k.hp = sj.hp_eksternal || k.hp; k.plat = sj.plat || k.plat; k.aktif = 'ya'; t.save(k); }
  else t.insert({ nama: sj.kurir_eksternal, tipe: 'eksternal', ekspedisi: sj.ekspedisi, hp: sj.hp_eksternal, plat: sj.plat, aktif: 'ya' });
}

function settings_() {
  const o = Object.assign({}, DEFAULT_SETTINGS);
  T_('SETTINGS').all().forEach(r => { if (r.key) o[r.key] = String(r.value); });
  return o;
}

function auth_(nama, pin) {
  if (!nama || !pin) return null;
  const users = T_('USERS').all();
  const u = users.find(x => String(x.nama).trim().toLowerCase() === String(nama).trim().toLowerCase() &&
                            String(x.pin).trim() === String(pin).trim() && String(x.aktif || 'ya').toLowerCase() !== 'tidak');
  return u ? { nama: String(u.nama).trim(), role: String(u.role || 'user').toLowerCase() } : null;
}

function log_(aksi, resi, sj, u, detail) {
  T_('LOG').insert({ waktu: now_(), aksi: aksi, resi: resi || '', sj_no: sj || '', user: u ? u.nama : '', detail: detail || '' });
}

/* ---------- akses tabel ---------- */
const CACHE_T = {};
function T_(name) {
  if (CACHE_T[name]) return CACHE_T[name];
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(name);
  if (!sh) { setup(); sh = ss.getSheetByName(name); }
  const head = TABLES[name];
  let rows = null;
  const api = {
    all() {
      if (rows) return rows;
      const n = sh.getLastRow() - 1;
      rows = n < 1 ? [] : sh.getRange(2, 1, n, head.length).getValues().map((v, i) => {
        const o = { _row: i + 2 }; head.forEach((h, j) => o[h] = v[j]); return o;
      }).filter(o => o[head[0]] !== '' && o[head[0]] !== null);
      return rows;
    },
    find(field, val) { return api.all().find(o => String(o[field]) === String(val)) || null; },
    index(field) { const m = {}; api.all().forEach(o => m[String(o[field])] = o); return m; },
    insert(o) { api.insertMany([o]); },
    insertMany(list) {
      if (!list.length) return;
      const start = sh.getLastRow() + 1;
      sh.getRange(start, 1, list.length, head.length).setValues(list.map(o => head.map(h => cell_(o[h]))));
      if (rows) list.forEach((o, i) => { const c = Object.assign({ _row: start + i }, o); rows.push(c); });
    },
    save(o) { sh.getRange(o._row, 1, 1, head.length).setValues([head.map(h => cell_(o[h]))]); }
  };
  CACHE_T[name] = api;
  return api;
}

/* ---------- utilitas ---------- */
function key_(v) { return String(v || '').trim().toUpperCase().replace(/\s+/g, ''); }
function str_(v) { return v == null ? '' : String(v).trim().slice(0, 300); }
function now_() { return new Date(); }
function ms_(v) { return v instanceof Date ? v.getTime() : (Number(v) || (v ? new Date(v).getTime() || 0 : 0)); }
function png_(v) { return typeof v === 'string' && v.length < 45000 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v); }
function cell_(v) {
  if (v instanceof Date || typeof v === 'number') return v;
  const s = v == null ? '' : String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
function clean_(o) {
  const r = {};
  Object.keys(o).forEach(k => { if (k === '_row') return; const v = o[k]; r[k] = v instanceof Date ? v.getTime() : v; });
  return r;
}
function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
