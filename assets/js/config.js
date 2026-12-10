/**
 * KONFIGURASI — satu-satunya file yang perlu diubah setelah deploy Apps Script.
 * Tempel URL Web App (berakhiran /exec) dari Apps Script ke API_URL.
 * URL ini boleh publik: akses tetap dikunci dengan nama + PIN di tab USERS spreadsheet.
 */
window.HPS_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbxkPz_QTTGchrxjtb2J14OkeTd_Tz6AH2G7yygTPyeGOfLq85bKsV1dMMgA4Dc5wSGX/exec',
  POLL_MS: 10000            // cek perubahan dari perangkat lain tiap 10 detik
};
