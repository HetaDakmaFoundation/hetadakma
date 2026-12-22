/* =====================================================================
   හෙට දැක්ම පදනම – Officials App (PWA)
   Data/API: Google Apps Script (Sheets · Drive · Calendar · Gmail)
   ===================================================================== */
(() => {
'use strict';
const CFG = self.APP_CONFIG || {};
const ls = (() => { const mem = {}; return {
  get: (k) => { try { return localStorage.getItem(k); } catch (e) { return k in mem ? mem[k] : null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { mem[k] = String(v); } },
  del: (k) => { try { localStorage.removeItem(k); } catch (e) { delete mem[k]; } } }; })();
const KEY = { code: 'hd_code', lang: 'hd_lang', data: 'hd_data_v1', filters: 'hd_filters', dev: 'hd_dev' };
let lang = ls.get(KEY.lang) || 'si';
let D = null;                 // all data from the server
let busy = false, lastLoad = 0, swReg = null, waitingSW = null, installEvt = null;
let F = Object.assign({ tasks: 'open', topics: 'active', topicSeg: 'topics', members: '' }, JSON.parse(ls.get(KEY.filters) || '{}'));
const root = document.getElementById('root');

/* ------------------------------------------------------------------ i18n */
const fmtStr = (s, p) => String(s).replace(/\{(\d)\}/g, (_, i) => p[i] ?? '');
/* v1.6.2: proper short month names (not cut-off words) */
const MON_SHORT = { si: ['ජන', 'පෙබ', 'මාර්තු', 'අප්‍රේල්', 'මැයි', 'ජුනි', 'ජූලි', 'අගෝ', 'සැප්', 'ඔක්', 'නොවැ', 'දෙසැ'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
const monShort = (ym) => (MON_SHORT[lang] || MON_SHORT.si)[Number(String(ym).slice(5, 7)) - 1] || '';
const VOLUNTARY = (self.APP_CONFIG && self.APP_CONFIG.feesMode || 'voluntary') !== 'official';
const t = (k, ...p) => fmtStr((VOLUNTARY && I18N.vol[lang] && I18N.vol[lang][k]) ?? (I18N[lang] && I18N[lang][k]) ?? I18N.si[k] ?? k, p);
const L = (g, code) => { const e = LABELS[g] && LABELS[g][code]; return e ? e[lang === 'en' ? 1 : 0] : (code || '—'); };
const opts = (g) => Object.keys(LABELS[g]).map((k) => [k, L(g, k)]);
const money = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const monthName = (ym) => { const [y, m] = String(ym).split('-'); return (MONTHS[lang][Number(m) - 1] || '') + ' ' + y; };
const prettyDate = (d) => { if (!d) return ''; const [y, m, dd] = d.slice(0, 10).split('-'); return lang === 'en' ? `${Number(dd)} ${MONTHS.en[m - 1].slice(0, 3)} ${y}` : `${y} ${MONTHS.si[m - 1]} ${Number(dd)}`; };
function ago(ts) {
  if (!ts) return '';
  const d = new Date(ts.replace(' ', 'T')); const s = (Date.now() - d.getTime()) / 1000;
  if (isNaN(s)) return ts; if (s < 60) return t('just_now'); if (s < 3600) return t('min_ago', Math.floor(s / 60));
  if (s < 86400) return t('hr_ago', Math.floor(s / 3600)); if (s < 86400 * 7) return t('day_ago', Math.floor(s / 86400)); return prettyDate(ts);
}

/* ------------------------------------------------------------------ DOM */
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k]; if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
  }
  kids.flat(Infinity).forEach((c) => { if (c == null || c === false) return; e.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return e;
}
const P = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z', tasks: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  topics: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 9h8M8 13h5', more: 'M4 6h16M4 12h16M4 18h16', plus: 'M12 5v14M5 12h14',
  meet: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', money: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  report: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8M8 9h2', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  poll: 'M18 20V10M12 20V4M6 20v-6', back: 'M15 18l-6-6 6-6', refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',
  chev: 'M9 18l6-6-6-6', user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', cal: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  pin: 'M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', chat: 'M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l2-5.2a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5z',
  paste: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM9 13h6M9 17h4',
  clip: 'M21.4 11l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5', send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z', file: 'M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM13 2v7h7',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0', globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3', logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9', inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', flag: 'M5 21V4h11l-1.5 4L16 12H5', shield: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM9 12l2 2 4-4', phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2', bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z', eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', check: 'M20 6L9 17l-5-5', share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
  wallet: 'M20 12V8H6a2 2 0 0 1 0-4h12v4M4 6v12a2 2 0 0 0 2 2h14v-4M18 12a2 2 0 0 0 0 4h4v-4z',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5', search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3', alert: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01', info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01', grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 2v4M21 4h-4', timeline: 'M3 12h4l3-8 4 16 3-8h4', mic: 'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8', image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z', print: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
};
function I(name, cls) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); if (cls) s.setAttribute('class', cls); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', P[name] || ''); s.append(p); return s; }
function toast(msg, ms) { const el = h('div', { class: 'toast' }, msg); document.body.append(el); setTimeout(() => el.remove(), ms || 2600); }
/* Avatar initials in English letters (Sinhala names are transliterated; an English name on the member record wins). */
const SI2EN = { 'අ': 'A', 'ආ': 'A', 'ඇ': 'A', 'ඈ': 'A', 'ඉ': 'I', 'ඊ': 'I', 'උ': 'U', 'ඌ': 'U', 'එ': 'E', 'ඒ': 'E', 'ඓ': 'A', 'ඔ': 'O', 'ඕ': 'O', 'ඖ': 'A', 'ක': 'K', 'ඛ': 'K', 'ග': 'G', 'ඝ': 'G', 'ඟ': 'G', 'ඞ': 'N', 'ච': 'C', 'ඡ': 'C', 'ජ': 'J', 'ඣ': 'J', 'ඥ': 'G', 'ඤ': 'N', 'ට': 'T', 'ඨ': 'T', 'ඩ': 'D', 'ඪ': 'D', 'ඬ': 'D', 'ණ': 'N', 'ත': 'T', 'ථ': 'T', 'ද': 'D', 'ධ': 'D', 'ඳ': 'D', 'න': 'N', 'ප': 'P', 'ඵ': 'P', 'බ': 'B', 'භ': 'B', 'ඹ': 'B', 'ම': 'M', 'ය': 'Y', 'ර': 'R', 'ල': 'L', 'ළ': 'L', 'ව': 'W', 'ශ': 'S', 'ෂ': 'S', 'ස': 'S', 'හ': 'H', 'ෆ': 'F' };
const enLetter = (w) => { const c = String(w || '')[0] || ''; return /[A-Za-z]/.test(c) ? c.toUpperCase() : (SI2EN[c] || ''); };
const initials = (n) => {
  const m = (typeof D !== 'undefined' && D && D.Members || []).find((x) => x.name === n && x.nameEn);
  const all = String((m && m.nameEn) || n || '').trim().split(/\s+/).filter(Boolean), words = all.filter((w) => !/\.$/.test(w)), dotted = all.filter((w) => /\.$/.test(w));
  if (!words.length && !dotted.length) return '?';
  const pick = words.length > 1 ? [words[0], words[words.length - 1]] : words.length ? (dotted.length ? [dotted[0], words[0]] : [words[0]]) : [dotted[0]];
  return pick.map(enLetter).join('') || '?';
};

/* ------------------------------------------------------------------ API */
async function api(action, payload) {
  if (window.__mockApi) return window.__mockApi(action, payload || {});
  if (!/^https:\/\//.test(CFG.apiUrl || '')) throw new Error('not_configured');
  const res = await fetch(CFG.apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, code: ls.get(KEY.code), dev: devId() }, payload || {})) });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || 'error');
  return j.data;
}
function errMsg(e) {
  const m = (e && e.message) || String(e);
  if (m === 'Failed to fetch' || m.includes('NetworkError')) return t('offline_write');
  if (m === 'not_configured') return t('not_configured');
  if (m === 'ai_not_configured') return t('ai_off');
  if (m === 'audio_too_large') return t('ai_audio_big');
  if (m === 'ai_rate_limit') return lang === 'en' ? 'The free AI limit was reached. Try again in a few minutes.' : 'නොමිලේ AI සීමාව ඉක්මවා ඇත. මිනිත්තු කිහිපයකින් නැවත උත්සාහ කරන්න.';
  if (m === 'ai_no_input') return t('ai_need_input');
  if (m === 'auth_invalid' || m === 'auth_required') { logout(); return t('login_bad'); }
  if (/^device_(unverified|pending|revoked)$/.test(m)) { setTimeout(() => gateFrom(m), 0); return t('dv_needed'); }
  if (['otp_wrong', 'otp_expired', 'otp_too_many', 'no_email', 'email_locked', 'cant_remove_own', 'not_allowed', 'device_required'].includes(m)) return t('e_' + m);
  return t('error') + ': ' + m;
}
async function load(silent) {
  if (busy) return; busy = true; setSpin(true);
  try {
    D = await api('getAll');
    applyRecent();
    ls.set(KEY.data, JSON.stringify(D));
    lastLoad = Date.now();
    if (D.me && D.me.lang && !ls.get(KEY.lang)) { lang = D.me.lang; }
    render();
  } catch (e) {
    if (/^device_/.test(e && e.message)) { busy = false; setSpin(false); gateFrom(e.message); return; }
    if (!silent || !D) toast(errMsg(e));
    if (!D) render();
  } finally { busy = false; setSpin(false); }
}
function setSpin(on) { const b = document.getElementById('refreshBtn'); if (b) b.classList.toggle('spin', on); }
function upsert(sheet, obj) { const list = D[sheet]; const i = list.findIndex((x) => x.id === obj.id); if (i >= 0) list[i] = obj; else list.push(obj); cache(); }
function cache() { try { ls.set(KEY.data, JSON.stringify(D)); } catch (e) {} }
/* v1.6.4: a refresh that started before a save must not bring back the old version of what was just saved */
const RECENT = {};
function applyRecent() {
  const cut = Date.now() - 180000;
  Object.keys(RECENT).forEach((k) => {
    const v = RECENT[k];
    if (v.at < cut) { delete RECENT[k]; return; }
    const L = D[v.sheet] || (D[v.sheet] = []);
    if (v.del) { D[v.sheet] = L.filter((x) => x.id !== v.id); return; }
    const i = L.findIndex((x) => x.id === v.obj.id); if (i >= 0) L[i] = v.obj; else L.push(v.obj);
  });
  cache();
}
async function save(sheet, item, msg) {
  try { const r = await api('save', { sheet, item }); RECENT[sheet + '|' + r.id] = { sheet, obj: r, at: Date.now() }; upsert(sheet, r); closeSheet(); render(); toast(msg || t('saved')); return r; }
  catch (e) { toast(errMsg(e)); render(); return null; }
}
let armed = null;
async function remove(sheet, id) {
  if (armed !== id) { armed = id; toast(t('confirm_delete')); setTimeout(() => { if (armed === id) armed = null; }, 3500); return; }
  armed = null;
  try { await api('remove', { sheet, id }); RECENT[sheet + '|' + id] = { sheet, id, del: true, at: Date.now() }; D[sheet] = D[sheet].filter((x) => x.id !== id); cache(); closeSheet(); if (route().b === id) history.back(); else render(); toast(t('deleted')); }
  catch (e) { toast(errMsg(e)); }
}

/* ------------------------------------------------------------------ helpers on data */
const today = () => (D && D.today) || new Date().toISOString().slice(0, 10);
const me = () => (D && D.me && D.me.name) || '';
/* Everyone who can be given a task: the 5 officials (app users) first, then committee, then all members. */
function personGroups() {
  const users = (D.users || []).map((u) => u.name), seen = new Set(users), g = [[t('grp_officials'), users]];
  const ord = Object.keys(LABELS.role), mem = (D.Members || []).filter((m) => m.name && !seen.has(m.name)).sort((a, b) => ord.indexOf(a.role) - ord.indexOf(b.role) || a.name.localeCompare(b.name));
  const com = mem.filter((m) => ['committee', 'legal', 'coordinator'].includes(m.role)).map((m) => m.name), rest = mem.filter((m) => !com.includes(m.name)).map((m) => m.name);
  if (com.length) g.push([t('grp_committee'), com]); if (rest.length) g.push([t('grp_members'), rest]);
  return g;
}
const isUser = (n) => (D.users || []).some((u) => u.name === n);
const memberOf = (n) => (D.Members || []).find((m) => m.name === n);
const people = () => { const s = new Set(); (D.users || []).forEach((u) => s.add(u.name)); (D.Members || []).forEach((m) => m.name && s.add(m.name)); return [...s]; };
const isLate = (x) => x.status !== 'done' && x.dueDate && x.dueDate < today();
const openTasks = () => D.Tasks.filter((x) => x.status !== 'done');
const myTasks = () => openTasks().filter((x) => x.owner === me());
const byDue = (a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
const desc = (k) => (a, b) => String(b[k] || '').localeCompare(String(a[k] || ''));
const pollsToVote = () => D.Polls.filter((p) => p.status === 'open' && !(me() in (p.votes || {})));
const commentsOf = (id) => D.Comments.filter((c) => c.parentId === id);
const filesOf = (id) => D.Files.filter((f) => f.parentId === id);
function totals(list) {
  let inc = 0, exp = 0; (list || D.Finance).forEach((f) => { const a = Number(f.amount) || 0; if (f.type === 'expense') exp += a; else inc += a; });
  return { inc, exp };
}
const balance = () => { const x = totals(); return (D.settings.openingBalance || 0) + x.inc - x.exp; };

/* ------------------------------------------------------------------ router */
function route() { const p = (location.hash || '#/home').slice(2).split('/'); return { a: p[0] || 'home', b: p[1] || '', c: p[2] || '' }; }
const go = (hash) => { if (location.hash !== hash) location.hash = hash; else render(); };
window.addEventListener('hashchange', () => { closeSheet(); render(); window.scrollTo(0, 0); });

/* ------------------------------------------------------------------ shell */
const MAIN_TABS = ['home', 'Tasks', 'Meetings', 'menu'];
const TITLES = { Requests: 'requests', Devices: 'devices', Signups: 'signups', Constitution: 'constitution', Story: 'story', Projects: 'projects', Registration: 'registration', Officers: 'officers', Contacts: 'contacts', Ideas: 'ideas', Register: 'register', Voice: 'voice_notes', Fees: 'fees', Timeline: 'timeline', Tasks: 'tasks', Topics: 'topics_decisions', Meetings: 'meetings', Minutes: 'minutes_lib', Finance: 'finance', Members: 'members', Reports: 'reports', Settings: 'settings', Polls: 'polls', menu: 'menu', more: 'menu', search: 'search' };
function tabFor(a) { if (a === 'more') return 'menu'; if (MAIN_TABS.includes(a)) return a; if (a === 'Minutes' || a === 'ai') return 'Meetings'; return 'menu'; }

/* All sections, grouped – used by the menu, the home grid and the desktop sidebar. */
function NAV() {
  const upcoming = D.Meetings.filter((m) => m.date >= today()).length;
  const openTopics = D.Topics.filter((x) => x.status === 'open' || x.status === 'discussing').length;
  return [
    { g: 'grp_work', items: [(D.Signups || []).length || today() <= '2027-01-31' ? ['Signups', 'flag', 'signups', (D.Signups || []).filter((x) => x.status !== 'cancelled').length || null, 'signups_d'] : null, ['Voice', 'mic', 'voice_notes', null, 'voice_d'], ['Tasks', 'tasks', 'tasks', myTasks().length, 'my_open_tasks'], ['Topics', 'topics', 'topics_decisions', openTopics, 'open_topics'], ['Polls', 'poll', 'polls', pollsToVote().length, 'polls_to_vote']].filter(Boolean) },
    { g: 'grp_members', items: [['Requests', 'inbox', 'requests', (D.Applications || []).filter((a) => a.status === 'new').length || null, 'requests_d'], ['Members', 'users', 'members', D.Members.length, 'total_members']] },
    { g: 'grp_meet', items: [['Meetings', 'meet', 'meetings', upcoming, 'upcoming'], ['Minutes', 'book', 'minutes_lib', minutesList().length, 'minutes_lib_d']] },
    { g: 'grp_society', items: [['Constitution', 'shield', 'constitution', null, 'constitution_d'], D.canPrivate ? ['Register', 'lock', 'register', null, 'register_d'] : null, ['Fees', 'wallet', 'fees', null, 'fees_d'], ['Finance', 'money', 'finance', null, 'balance']].filter(Boolean) },
    { g: 'grp_history', items: [['Story', 'book', 'story', null, 'story_d'], ['Projects', 'flag', 'projects', (D.Projects || []).filter((p) => p.status === 'active' || p.status === 'planned').length, 'projects_d'], ['Registration', 'shield', 'registration', null, 'registration_d'],
      ['Officers', 'users', 'officers', null, 'officers_d'], ['Contacts', 'phone', 'contacts', (D.Contacts || []).length, 'contacts_d'], ['Ideas', 'bulb', 'ideas', (D.Ideas || []).length, 'ideas_d'], ['Timeline', 'timeline', 'timeline', null, 'timeline_d']] },
    { g: 'grp_insights', items: [['Reports', 'report', 'reports', null, 'r_monthly_d']] },
    { g: 'grp_app', items: [['Devices', 'lock', 'devices', null, D.me && D.me.admin ? 'devices_admin_d' : 'devices_d'], ['Settings', 'gear', 'settings', null, 'language']] },
  ];
}

function render() {
  document.documentElement.lang = lang;
  if (!ls.get(KEY.code)) return renderLogin();
  if (GATE) return renderGate();
  if (!D) {
    root.replaceChildren(topBar(true, t('appName')), h('main', null, [1, 2, 3, 4].map(() => h('div', { class: 'skel' }))));
    return;
  }
  const r = route();
  if (r.a !== 'Register' && PRIV) PRIV = null;
  if (r.a === 'new' && FORMS[r.b]) { history.replaceState(null, '', '#/' + (r.b === 'Polls' ? 'Polls' : r.b)); setTimeout(() => openForm(r.b), 50); return render(); }
  let view, isMain = MAIN_TABS.includes(r.a) && !r.b, title = t('appName');
  try {
    if (r.b && DETAIL[r.a]) { view = detailView(r.a, r.b); title = (t('t_' + r.a) || ''); title = title.charAt(0).toUpperCase() + title.slice(1); }
    else if (r.a === 'home') view = viewHome();
    else if (r.a === 'Tasks') view = viewTasks();
    else if (r.a === 'Topics') { F.topicSeg = 'topics'; view = viewTopics(); }
    else if (r.a === 'Polls') { F.topicSeg = 'polls'; view = viewTopics(); }
    else if (r.a === 'menu' || r.a === 'more') { view = viewMenu(); isMain = true; }
    else if (r.a === 'Meetings') view = viewMeetings();
    else if (r.a === 'Minutes') { view = r.b ? minutesReader(r.b) : viewMinutes(); if (r.b) title = t('minutes'); }
    else if (r.a === 'Finance') view = viewFinance();
    else if (r.a === 'Fees') view = viewFees();
    else if (r.a === 'Voice') view = viewVoice();
    else if (r.a === 'Story') view = viewStory();
    else if (r.a === 'Constitution') view = viewStory('constitution', 'constitution');
    else if (r.a === 'Projects') view = viewProjects();
    else if (r.a === 'Registration') view = viewRegistration();
    else if (r.a === 'Officers') view = viewOfficers();
    else if (r.a === 'Contacts') view = viewContacts();
    else if (r.a === 'Ideas') view = viewIdeas();
    else if (r.a === 'Register') view = viewRegister();
    else if (r.a === 'Members') view = viewMembers();
    else if (r.a === 'Reports') view = viewReports();
    else if (r.a === 'Settings') view = viewSettings();
    else if (r.a === 'Devices') view = viewDevices();
    else if (r.a === 'Requests') view = viewRequests();
    else if (r.a === 'Signups') view = viewSignups();
    else if (r.a === 'Timeline') view = viewTimeline();
    else if (r.a === 'search') view = viewSearch();
    else if (r.a === 'ai') { view = viewAI(r.b); title = t('ai_title'); }
    else view = viewHome();
    if (!r.b && TITLES[r.a]) title = t(TITLES[r.a]);
  } catch (e) { console.error(e); view = h('div', { class: 'empty' }, String(e.message || e)); }
  const tab = tabFor(r.a);
  root.replaceChildren(sideRail(r.a), h('div', { class: 'shell' }, topBar(isMain, r.a === 'home' ? t('appName') : title), ...banners(), h('main', { class: 'page-enter' }, view)), tabBar(tab));
  polish(isMain);
  ls.set(KEY.filters, JSON.stringify(F));
}

/* v1.6: one title per page (large title in the page, small title in the bar once it scrolls away)
   and quiet zeros, so the numbers that matter stand out */
let titleIO = null;
function polish(isMain) {
  if (titleIO) { titleIO.disconnect(); titleIO = null; }
  const ph = root.querySelector('main .pagehead h1'), tb = root.querySelector('.top .ttl b');
  if (ph && tb && 'IntersectionObserver' in window) {
    const pageT = ph.textContent, restT = isMain ? t('appName') : '';
    const top = root.querySelector('.top .ttl'); top.classList.add('lt'); tb.textContent = restT || pageT;
    if (!restT) top.classList.add('hide');
    titleIO = new IntersectionObserver(([en]) => { const away = !en.isIntersecting; tb.textContent = away ? pageT : (restT || pageT); top.classList.toggle('hide', !away && !restT); top.classList.toggle('away', away); }, { rootMargin: '-64px 0px 0px 0px' });
    titleIO.observe(ph);
  }
  root.querySelectorAll('.stat b, .tstat b, .tiles b, .money-hero .split b, .money-hero .big, .balance-strip b').forEach((b) => {
    if (/^(Rs\.?\s*)?0(\.00)?%?$/.test(b.textContent.trim())) b.classList.add('zero');
  });
}
function topBar(isMain, title) {
  const left = isMain ? h('img', { class: 'logo', src: 'icons/logo.png', alt: '' }) : h('button', { class: 'iconbtn', 'aria-label': t('back'), onclick: () => (history.length > 1 ? history.back() : go('#/home')) }, I('back'));
  return h('header', { class: 'top' + (isMain ? '' : ' sub') }, h('div', { class: 'bar' }, left,
    h('div', { class: 'ttl' }, h('b', null, title), isMain ? h('small', null, D && D.me ? D.me.name + ' · ' + L('role', D.me.role) : t('appSub')) : null),
    D ? h('button', { class: 'iconbtn', 'aria-label': t('search'), onclick: () => go('#/search') }, I('search')) : null,
    h('button', { class: 'iconbtn', id: 'refreshBtn', 'aria-label': t('refresh'), onclick: () => load() }, I('refresh'))));
}
function banners() {
  const out = [];
  if (CFG.demo) out.push(h('div', { class: 'banner', style: 'background:var(--gold-soft);color:var(--ink)' }, lang === 'en' ? 'Preview · sample data only – changes are not saved' : 'Preview · නියැදි දත්ත පමණි – වෙනස්කම් සුරැකෙන්නේ නැත'));
  if (!navigator.onLine) out.push(h('div', { class: 'banner' }, t('offline')));
  if (waitingSW) out.push(h('div', { class: 'banner update' }, t('update_ready'), h('button', { onclick: applyUpdate }, t('update_now'))));
  return out;
}
function tabBar(active) {
  const tab = (k, icon, label, badge) => h('button', { class: 'tab' + (active === k ? ' on' : ''), onclick: () => go('#/' + k) }, I(icon), h('span', null, label), badge ? h('span', { class: 'dot' }, badge) : null);
  const myN = D ? myTasks().length : 0, menuN = D ? pollsToVote().length : 0, upN = D ? D.Meetings.filter((m) => m.date === today()).length : 0;
  return h('nav', { class: 'tabbar' }, h('div', { class: 'in' },
    tab('home', 'home', t('nav_home')), tab('Tasks', 'tasks', t('nav_tasks'), myN || null),
    h('button', { class: 'fab', 'aria-label': t('quick_add'), onclick: quickAdd }, I('plus')),
    tab('Meetings', 'meet', t('nav_meetings'), upN || null), tab('menu', 'grid', t('nav_menu'), menuN || null)));
}
/* Desktop / tablet sidebar (hidden on phones) */
function sideRail(active) {
  if (!D) return h('aside', { class: 'rail' });
  const cur = active === 'more' ? 'menu' : active;
  const link = (hash, icon, label, n) => h('button', { class: 'rl' + (cur === hash ? ' on' : ''), onclick: () => go('#/' + hash) }, I(icon), h('span', null, label), n ? h('i', null, n) : null);
  return h('aside', { class: 'rail' },
    h('div', { class: 'rail-brand' }, h('img', { src: 'icons/logo.png', alt: '' }), h('div', null, h('b', null, t('appName')), h('small', null, t('appSub')))),
    h('button', { class: 'btn gold', style: 'width:100%;margin:4px 0 14px', onclick: quickAdd }, I('plus'), t('quick_add')),
    link('home', 'home', t('nav_home')),
    NAV().map((grp) => [h('div', { class: 'rail-g' }, t(grp.g)), grp.items.map(([k, icon, label, n]) => link(k, icon, t(label), k === 'Members' ? null : n))]),
    h('div', { class: 'rail-me' }, h('span', { class: 'avatar' }, initials(me())), h('div', null, h('b', null, me()), h('small', null, L('role', D.me.role)))));
}

/* ------------------------------------------------------------------ login */
function renderLogin(err) {
  const inp = h('input', { class: 'code', maxlength: '10', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', inputmode: 'text', placeholder: '••••••••', 'aria-label': t('login_code') });
  const msg = h('div', { class: 'err' }, err || '');
  const btn = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px' }, t('login_btn'));
  const submit = async () => {
    const code = inp.value.trim().toUpperCase(); if (code.length < 4) { msg.textContent = t('login_bad'); return; }
    btn.disabled = true; btn.textContent = t('loading');
    ls.set(KEY.code, code);
    try { const u = await api('login'); if (u.lang && !ls.get(KEY.lang)) lang = u.lang; D = null; render(); load(); }
    catch (e) {
      if (/^device_/.test(e.message)) { gateFrom(e.message); return; }
      ls.del(KEY.code); msg.textContent = (e.message === 'auth_invalid') ? t('login_bad') : errMsg(e); btn.disabled = false; btn.textContent = t('login_btn');
    }
  };
  btn.addEventListener('click', submit); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  root.replaceChildren(h('div', { class: 'login' },
    h('img', { src: 'icons/logo.png', alt: 'logo' }), h('h1', null, 'හෙට දැක්ම පදනම'), h('div', { class: 'en' }, 'Heta Dakma Foundation'),
    h('div', { class: 'card2' }, h('h2', null, t('login_title')), h('p', null, t('login_sub')), inp, msg, btn, h('div', { class: 'help' }, t('login_help')), CFG.demo ? h('div', { class: 'help', style: 'color:var(--brand);font-weight:700' }, 'Demo: DEMO01') : null),
    langSwitch(false)));
  setTimeout(() => inp.focus(), 100);
}
function langSwitch(light) {
  const b = (code, label) => h('button', { class: lang === code ? 'on' : '', onclick: () => setLang(code) }, label);
  return h('div', { class: 'langsw' + (light ? ' light' : '') }, b('si', 'සිංහල'), b('en', 'English'));
}
function setLang(code) { lang = code; ls.set(KEY.lang, code); render(); if (D && D.me) api('setProfile', { lang: code }).catch(() => {}); }
function logout() { GATE = null; ls.del(KEY.code); ls.del(KEY.data); D = null; go('#/home'); render(); }

/* ------------------------------------------------------------------ v1.7 device check
   Each officer's code works on the device(s) registered for them. A new device needs a one-time code sent
   to the officer's registered e-mail; a second device also needs the admin's (vice-chair's) approval. */
let GATE = null;   // { step: 'start'|'otp'|'pending'|'revoked', email, msg }
function devId() {
  let d = ls.get(KEY.dev);
  if (!d || d.length < 16) {
    const a = new Uint8Array(18); (self.crypto || window.msCrypto).getRandomValues(a);
    d = Array.from(a, (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'[b % 57]).join('');
    ls.set(KEY.dev, d);
  }
  return d;
}
function devLabel() {
  const u = navigator.userAgent || '';
  const os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? ((u.match(/Android[^;]*;\s*([^;)]+?)(?:\sBuild|\))/) || [])[1] || 'Android') : /Windows/.test(u) ? 'Windows' : /Mac OS X/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'Device';
  const br = /Edg\//.test(u) ? 'Edge' : /SamsungBrowser/.test(u) ? 'Samsung Internet' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /FxiOS|Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : '';
  const app = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) ? ' (app)' : '';
  return (os + (br ? ' · ' + br : '') + app).slice(0, 80);
}
function gateFrom(err) {
  D = null; ls.del(KEY.data);
  GATE = { step: err === 'device_pending' ? 'pending' : err === 'device_revoked' ? 'revoked' : 'start' };
  // a code was e-mailed a moment ago (e.g. the page was reloaded): ask for it instead of sending another
  const sent = Number(ls.get('hd_otp_at') || 0);
  if (GATE.step === 'start' && Date.now() - sent < 9 * 60000) GATE = { step: 'otp', email: ls.get('hd_otp_mail') || '' };
  render();
  if (GATE.step === 'start') gateSend();
}
async function gateSend() {
  GATE = Object.assign(GATE || {}, { step: 'sending', msg: '' }); render();
  try {
    const r = await api('devStart', { label: devLabel() });
    if (r.step === 'ok') return gateDone();
    GATE = { step: r.step === 'pending' ? 'pending' : 'otp', email: r.email || '' };
    if (r.step === 'otp') { ls.set('hd_otp_at', String(Date.now())); ls.set('hd_otp_mail', r.email || ''); }
  } catch (e) {
    if (e.message === 'auth_invalid') return logout();
    GATE = { step: e.message === 'device_revoked' ? 'revoked' : 'otp', msg: errMsg(e), email: (GATE && GATE.email) || '' };
  }
  render();
}
async function gateDone() { GATE = null; D = null; ls.del('hd_otp_at'); ls.del('hd_otp_mail'); render(); load(); }
function renderGate() {
  const g = GATE, wrap = (...kids) => root.replaceChildren(h('div', { class: 'login' },
    h('img', { src: 'icons/logo.png', alt: 'logo' }), h('h1', null, 'හෙට දැක්ම පදනම'), h('div', { class: 'en' }, 'Heta Dakma Foundation'),
    h('div', { class: 'card2 gate' }, ...kids, h('button', { class: 'btn ghost', style: 'width:100%;margin-top:10px', onclick: logout }, t('dv_other_code'))), langSwitch(false)));
  if (g.step === 'sending' || g.step === 'start') return wrap(h('div', { class: 'gate-ic' }, I('shield')), h('h2', null, t('dv_title')), h('p', null, t('dv_sending')));
  if (g.step === 'pending') {
    const btn = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px' }, I('refresh'), ' ' + t('dv_check'));
    btn.onclick = async () => { btn.disabled = true; try { await api('login'); gateDone(); } catch (e) { btn.disabled = false; if (e.message === 'device_revoked') { GATE = { step: 'revoked' }; render(); } else toast(e.message === 'device_pending' ? t('dv_still') : errMsg(e), 3500); } };
    return wrap(h('div', { class: 'gate-ic wait' }, I('clock')), h('h2', null, t('dv_pending_t')), h('p', null, t('dv_pending_d')), h('div', { class: 'gate-dev' }, I('phone'), devLabel()), btn);
  }
  if (g.step === 'revoked') return wrap(h('div', { class: 'gate-ic stop' }, I('lock')), h('h2', null, t('dv_revoked_t')), h('p', null, t('dv_revoked_d')));
  // otp
  const inp = h('input', { class: 'code otp', maxlength: '6', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '••••••', 'aria-label': t('dv_otp') });
  const msg = h('div', { class: 'err' }, g.msg || '');
  const btn = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px' }, t('dv_verify'));
  const submit = async () => {
    const otp = inp.value.replace(/\D/g, ''); if (otp.length !== 6) { msg.textContent = t('e_otp_wrong'); return; }
    btn.disabled = true; btn.textContent = t('loading');
    try { const r = await api('devVerify', { otp }); if (r.step === 'ok') return gateDone(); GATE = { step: 'pending' }; render(); }
    catch (e) { btn.disabled = false; btn.textContent = t('dv_verify'); msg.textContent = errMsg(e); }
  };
  btn.onclick = submit; inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  inp.addEventListener('input', () => { if (inp.value.replace(/\D/g, '').length === 6) submit(); });
  setTimeout(() => inp.focus(), 100);
  return wrap(h('div', { class: 'gate-ic' }, I('shield')), h('h2', null, t('dv_title')),
    h('p', null, g.email ? t('dv_sent', g.email) : t('dv_sent_noaddr')), inp, msg, btn,
    h('button', { class: 'linkbtn', onclick: gateSend }, t('dv_resend')), h('div', { class: 'help' }, t('dv_help')));
}

/* ------------------------------------------------------------------ cards */
const who = (v) => (v === 'Archive' ? t('from_records') : v);
function emptyBox(msg) { return h('div', { class: 'empty' }, I('inbox'), msg || t('empty')); }
function taskCard(x) {
  const late = isLate(x), done = x.status === 'done';
  const chk = h('div', { class: 'check' + (done ? ' on' : ''), role: 'checkbox', 'aria-checked': String(done), title: t('mark_done'),
    onclick: (e) => { e.stopPropagation(); if (chk.classList.contains('busy')) return; chk.classList.add('busy'); chk.classList.toggle('on'); save('Tasks', Object.assign({}, x, { status: done ? 'todo' : 'done' }), done ? t('reopen') : t('saved')); } });
  const nc = commentsOf(x.id).length, nf = filesOf(x.id).length;
  return h('div', { class: 'card' + (done ? ' done' : ''), onclick: () => go('#/Tasks/' + x.id) }, late ? h('div', { class: 'stripe' }) : null,
    h('div', { class: 'row' }, chk, h('div', { class: 'grow' }, h('div', { class: 't' }, x.title),
      h('div', { class: 'meta' }, x.owner ? h('span', null, I('user'), x.owner) : null,
        x.dueDate ? h('span', { style: late ? 'color:var(--red);font-weight:600' : '' }, I('cal'), prettyDate(x.dueDate)) : null,
        x.priority === 'high' ? h('span', { class: 'badge red' }, L('priority', 'high')) : null,
        x.status === 'doing' ? h('span', { class: 'badge amber' }, L('taskStatus', 'doing')) : null,
        nc || nf ? h('span', { class: 'counts' }, nc ? h('span', null, I('chat'), nc) : null, nf ? h('span', null, I('clip'), nf) : null) : null))));
}
function statusBadge(g, s) {
  const cls = { done: 'green', decided: 'green', doing: 'amber', discussing: 'amber', closed: 'gray', inactive: 'gray', open: '' }[s] ?? '';
  return h('span', { class: 'badge ' + cls }, L(g, s));
}
function topicCard(x) {
  const nt = D.Tasks.filter((k) => k.topicId === x.id).length, nc = commentsOf(x.id).length, np = D.Polls.filter((p) => p.topicId === x.id).length;
  return h('div', { class: 'card', onclick: () => go('#/Topics/' + x.id) },
    h('div', { class: 'row' }, h('div', { class: 'grow t' }, x.title), statusBadge('topicStatus', x.status)),
    h('div', { class: 'meta' }, x.raisedBy ? h('span', null, I('user'), x.raisedBy) : null, x.date ? h('span', null, I('cal'), prettyDate(x.date)) : null,
      h('span', { class: 'counts' }, nt ? h('span', null, I('tasks'), nt) : null, np ? h('span', null, I('poll'), np) : null, nc ? h('span', null, I('chat'), nc) : null)),
    x.decision ? h('div', { class: 'decision' }, x.decision) : (x.details ? h('div', { class: 'body' }, x.details.length > 160 ? x.details.slice(0, 160) + '…' : x.details) : null));
}
function meetingCard(m) {
  const up = m.date >= today();
  return h('div', { class: 'card', onclick: () => go('#/Meetings/' + m.id) },
    h('div', { class: 'row' }, h('div', { class: 'grow t' }, m.title), up ? h('span', { class: 'badge gold' }, t('upcoming')) : (m.minutes ? h('span', { class: 'badge ' + (m.minutesStatus === 'approved' ? 'green' : 'amber') }, L('minutesStatus', m.minutesStatus || 'draft')) : null)),
    h('div', { class: 'meta' }, h('span', null, I('cal'), prettyDate(m.date) + (m.time ? ' · ' + m.time : '')), m.place ? h('span', null, I('pin'), m.place) : null,
      m.attendance ? h('span', null, I('users'), m.attendance) : null));
}
function pollCard(p) {
  const n = Object.keys(p.votes || {}).length, mine = me() in (p.votes || {});
  return h('div', { class: 'card', onclick: () => go('#/Polls/' + p.id) },
    h('div', { class: 'row' }, h('div', { class: 'grow t' }, p.question), p.status === 'closed' ? h('span', { class: 'badge gray' }, t('poll_closed')) : (mine ? h('span', { class: 'badge green' }, t('voted')) : h('span', { class: 'badge red' }, t('vote_now')))),
    h('div', { class: 'meta' }, h('span', null, I('poll'), n + ' / ' + (D.users || []).length + ' ' + t('votes')), p.createdBy ? h('span', null, I('user'), p.createdBy) : null, p.closesOn ? h('span', null, I('cal'), prettyDate(p.closesOn)) : null));
}
function financeCard(f) {
  const out = f.type === 'expense';
  return h('div', { class: 'card', onclick: () => go('#/Finance/' + f.id) },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't' }, f.description || L('finCat', f.category)),
      h('div', { class: 'meta' }, h('span', null, prettyDate(f.date)), h('span', null, L('finCat', f.category)), f.member ? h('span', null, I('user'), f.member) : null, filesOf(f.id).length ? h('span', null, I('clip'), filesOf(f.id).length) : null)),
      h('span', { class: 'amt ' + (out ? 'out' : 'in') }, (out ? '− ' : '+ ') + money(f.amount))));
}

/* ------------------------------------------------------------------ views */
function greeting() { const hr = new Date().getHours(); return t(hr < 12 ? 'good_morning' : hr < 17 ? 'good_afternoon' : 'good_evening'); }
function viewHome() {
  const mine = myTasks().sort(byDue), late = openTasks().filter(isLate), pv = pollsToVote();
  const next = D.Meetings.filter((m) => m.date >= today()).sort((a, b) => a.date.localeCompare(b.date))[0];
  const lastMin = minutesList()[0];
  const first = (me().split(' ')[0]) || '';
  const stat = (n, label, hash, warn) => h('div', { class: 'stat' + (warn && n ? ' warn' : ''), onclick: () => go(hash) }, h('b', null, n), h('span', null, label));
  const tiles = NAV().flatMap((g) => g.items).filter((x) => ['Voice', 'Topics', 'Minutes', 'Members'].includes(x[0]));
  return h('div', null,
    installEvt ? h('div', { class: 'card install', onclick: doInstall }, h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'qa-ic' }, I('download')), h('div', { class: 'grow' }, h('div', { class: 't' }, t('install')), h('div', { class: 'meta' }, t('install_help'))))) : null,
    h('div', { class: 'hero' }, h('small', null, greeting() + ' · ' + prettyDate(today())), h('h1', null, first || t('hello')),
      h('div', { class: 'stats' }, stat(mine.length, t('my_open_tasks'), '#/Tasks'), stat(late.length, t('overdue'), '#/Tasks', true), stat(pv.length, t('polls_to_vote'), '#/Polls', true), stat(D.Meetings.filter((m) => m.date >= today()).length, t('upcoming'), '#/Meetings')),
      h('div', { class: 'balance-strip', onclick: () => go('#/Finance') }, h('span', null, t('balance')), h('b', null, money(balance())))),
    h('h2', { class: 'sec' }, t('quick_access')),
    h('div', { class: 'qgrid' }, tiles.map(([k, icon, label, n]) => h('button', { class: 'qtile', onclick: () => go('#/' + k) }, h('span', { class: 'qi' }, I(icon)), h('span', { class: 'ql' }, t(label)), n ? h('span', { class: 'qn' }, n) : null))),
    h('h2', { class: 'sec' }, t('next_meeting'), h('button', { onclick: () => go('#/Meetings') }, t('see_all'))),
    next ? meetingCard(next) : emptyBox(t('no_meeting')),
    lastMin ? [h('h2', { class: 'sec' }, t('latest_minutes'), h('button', { onclick: () => go('#/Minutes') }, t('see_all'))), minutesCard(lastMin)] : null,
    pv.length ? [h('h2', { class: 'sec' }, t('vote_now')), pv.map(pollCard)] : null,
    h('h2', { class: 'sec' }, t('my_tasks'), h('button', { onclick: () => { F.tasks = 'mine'; go('#/Tasks'); } }, t('see_all'))),
    mine.length ? mine.slice(0, 5).map(taskCard) : emptyBox(t('no_my_tasks')),
    late.filter((x) => x.owner !== me()).length ? [h('h2', { class: 'sec' }, t('overdue')), late.filter((x) => x.owner !== me()).sort(byDue).slice(0, 5).map(taskCard)] : null,
    activityFeed(10));
}
function viewMenu() {
  const item = (hash, icon, label, sub, gold) => h('button', { onclick: () => go('#/' + hash) }, h('span', { class: 'ic' + (gold ? ' gold' : '') }, I(icon)), h('span', { class: 'lbl' }, h('b', null, label), sub ? h('small', null, sub) : null), I('chev', 'chev'));
  const subFor = (k, n, key) => k === 'Finance' ? money(balance()) : (n != null ? n + ' · ' + t(key) : t(key));
  return h('div', null,
    h('div', { class: 'profile-card', onclick: () => go('#/Settings') }, h('span', { class: 'avatar lg' }, initials(me())), h('div', { class: 'grow' }, h('b', null, me()), h('small', null, L('role', D.me.role))), I('chev', 'chev')),
    NAV().map((grp) => [h('div', { class: 'menu-g' }, t(grp.g)), h('div', { class: 'menu' }, grp.items.map(([k, icon, label, n, key], i) => item(k, icon, t(label), subFor(k, n, key), false)))]),
    h('div', { class: 'menu-g' }, t('recent')), activityFeed(25));
}
/* ------------------------------------------------------------------ minutes library */
const minutesList = () => D.Meetings.filter((m) => (m.minutes && m.minutes.trim()) || filesOf(m.id).length).sort(desc('date'));
function minutesCard(m) {
  const st = m.minutesStatus || 'draft', nd = D.Topics.filter((x) => x.meetingId === m.id && x.decision).length, nf = filesOf(m.id).length;
  return h('div', { class: 'card mcard', onclick: () => go('#/Minutes/' + m.id) },
    h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'doc-ic' }, I('book')),
      h('div', { class: 'grow' }, h('div', { class: 't' }, m.title), h('div', { class: 'meta' }, h('span', null, I('cal'), prettyDate(m.date)), m.attendance ? h('span', null, I('users'), m.attendance) : null, nd ? h('span', null, I('star'), nd) : null, nf ? h('span', null, I('clip'), nf) : null)),
      h('span', { class: 'badge ' + (st === 'approved' ? 'green' : 'amber') }, L('minutesStatus', st))),
    m.minutes ? h('div', { class: 'body clamp' }, m.minutes) : null);
}
function viewMinutes() {
  const box = h('div');
  const draw = () => { const q = (F.minq || '').trim().toLowerCase(); const l = minutesList().filter((m) => !q || [m.title, m.minutes, m.agenda].join(' ').toLowerCase().includes(q)); box.replaceChildren(...(l.length ? l.map(minutesCard) : [emptyBox(t('no_minutes'))])); };
  const inp = h('input', { class: 'searchbox', placeholder: t('search') + '…', value: F.minq || '', oninput: (e) => { F.minq = e.target.value; draw(); } });
  draw();
  return h('div', null, h('div', { class: 'pagehead' }, h('h1', null, t('minutes_lib'))), h('div', { class: 'meta', style: 'margin:-6px 2px 12px;color:var(--muted)' }, t('minutes_lib_d')), inp, box);
}
function minutesReader(id) {
  const m = findItem('Meetings', id); if (!m) return emptyBox();
  const st = m.minutesStatus || 'draft', dec = D.Topics.filter((x) => x.meetingId === m.id && x.decision), tasks = D.Tasks.filter((x) => x.meetingId === m.id), files = filesOf(m.id);
  return h('div', null,
    h('div', { class: 'toolbar' }, h('button', { class: 'btn gold', onclick: () => openReport('minutes', { meetingId: m.id }) }, I('print'), 'PDF'), h('button', { class: 'btn ghost', onclick: () => go('#/Meetings/' + m.id) }, t('open_meeting'))),
    h('article', { class: 'reader' },
      h('div', { class: 'rd-head' }, h('img', { src: 'icons/logo.png', alt: '' }), h('div', null, h('b', null, lang === 'en' ? 'Heta Dakma Foundation' : 'හෙට දැක්ම පදනම'), h('small', null, t('minutes_lib')))),
      h('h1', null, m.title),
      h('div', { class: 'rd-meta' }, h('span', null, I('cal'), prettyDate(m.date) + (m.time ? ' · ' + m.time : '')), m.place ? h('span', null, I('pin'), m.place) : null, m.attendance ? h('span', null, I('users'), t('attendance') + ': ' + m.attendance) : null),
      h('div', { class: 'rd-status ' + st }, I(st === 'approved' ? 'tasks' : 'info'), h('span', null, L('minutesStatus', st) + (st === 'approved' && m.approvedOn ? ' · ' + t('approved_on') + ' ' + prettyDate(m.approvedOn) : ''))),
      m.agenda ? [h('h2', null, t('agenda')), h('div', { class: 'rd-txt' }, m.agenda)] : null,
      h('h2', null, t('minutes')), h('div', { class: 'rd-txt' }, m.minutes || '—'),
      dec.length ? [h('h2', null, t('decisions')), h('ol', { class: 'rd-list' }, dec.map((x) => h('li', null, h('b', null, x.title + ': '), x.decision)))] : null,
      tasks.length ? [h('h2', null, t('tasks')), h('ol', { class: 'rd-list' }, tasks.map((x) => h('li', null, x.title, h('span', { class: 'rd-own' }, ' — ' + (x.owner || '-') + (x.dueDate ? ' · ' + prettyDate(x.dueDate) : '')))))] : null,
      files.length ? [h('h2', null, t('official_files')), files.map((f) => h('a', { class: 'rd-file', href: '#', onclick: (e) => openFile(f, e) }, I('file'), h('span', { class: 'grow' }, f.name), I('download')))] : null));
}
/* ------------------------------------------------------------------ search */
function viewSearch() {
  const res = h('div');
  const run = () => {
    const q = (F.q || '').trim().toLowerCase();
    if (q.length < 2) { res.replaceChildren(h('div', { class: 'empty' }, I('search'), t('type_to_search'))); return; }
    const has = (...v) => v.join(' ').toLowerCase().includes(q);
    const groups = [
      [t('tasks'), D.Tasks.filter((x) => has(x.title, x.details, x.owner)).map(taskCard)],
      [t('topics_decisions'), D.Topics.filter((x) => has(x.title, x.details, x.decision, x.raisedBy)).map(topicCard)],
      [t('polls'), D.Polls.filter((x) => has(x.question, (x.options || []).join(' '))).map(pollCard)],
      [t('meetings'), D.Meetings.filter((x) => has(x.title, x.agenda, x.place)).map(meetingCard)],
      [t('minutes_lib'), D.Meetings.filter((x) => x.minutes && has(x.minutes)).map(minutesCard)],
      [t('members'), D.Members.filter((x) => has(x.name, x.nameEn, L('role', x.role), x.phone)).map((m) => h('div', { class: 'card', onclick: () => go('#/Members/' + m.id) }, h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'avatar' }, initials(m.name)), h('div', { class: 'grow' }, h('div', { class: 't' }, m.name), h('div', { class: 'meta' }, L('role', m.role))))))],
      [t('finance'), D.Finance.filter((x) => has(x.description, L('finCat', x.category), x.member, x.receipt)).map(financeCard)],
      [t('projects'), (D.Projects || []).filter((x) => has(x.title, x.description, x.why, x.notes, x.owner)).map(projectCard)],
      [t('registration'), (D.Registration || []).filter((x) => has(x.title, x.org, x.details, x.why, x.nextAction)).map(regCard)],
      [t('contacts'), (D.Contacts || []).filter((x) => has(x.name, x.org, x.role, x.stance, x.notes)).map(contactCard)],
      [t('ideas'), (D.Ideas || []).filter((x) => has(x.title, x.details, x.proposedBy)).map(ideaCard)],
      [t('officers'), (D.Officers || []).filter((x) => has(x.name, L('position', x.position), x.notes)).map(officerCard)],
    ].filter((g) => g[1].length);
    res.replaceChildren(...(groups.length ? groups.flatMap(([title, cards]) => [h('h2', { class: 'sec' }, title, h('span', { class: 'meta' }, cards.length)), ...cards.slice(0, 8)]) : [h('div', { class: 'empty' }, I('search'), t('no_results'))]));
  };
  const inp = h('input', { class: 'searchbox big', type: 'search', placeholder: t('search_ph'), value: F.q || '', oninput: (e) => { F.q = e.target.value; run(); } });
  setTimeout(() => inp.focus(), 60);
  run();
  return h('div', null, inp, res);
}
function activityFeed(n) {
  const list = (D.Activity || []).slice(0, n);
  if (!list.length) return null;
  return [h('h2', { class: 'sec' }, t('recent')), h('div', { class: 'feed' }, list.map((a) => h('div', { class: 'it', onclick: () => { if (DETAIL[a.type] && a.action !== 'deleted' && findItem(a.type, a.refId)) go('#/' + a.type + '/' + a.refId); } },
    h('span', { class: 'avatar' }, initials(a.who)),
    h('div', { class: 'tx' }, h('b', null, a.who), ' ', t('a_' + a.action), ' ', a.type && I18N[lang]['t_' + a.type] ? t('t_' + a.type) : '', a.summary ? [' ', h('q', null, a.summary)] : null, h('small', null, ago(a.at))))))];
}
const findItem = (type, id) => (D[type] || []).find((x) => x.id === id);

function chips(key, list) {
  return h('div', { class: 'chips' }, list.map(([v, label, n]) => h('button', { class: 'chip' + (F[key] === v ? ' on' : ''), onclick: () => { F[key] = v; render(); } }, label, n != null ? h('i', null, n) : null)));
}
function pageHead(title, sheet, preset, extra) { return h('div', { class: 'pagehead' }, h('h1', null, title), h('div', { class: 'ph-actions' }, extra || null, sheet ? h('button', { class: 'pill-btn', onclick: () => openForm(sheet, preset) }, I('plus'), t('add')) : null)); }
const reportBtn = (kind, p) => h('button', { class: 'pill-btn ghostish', onclick: () => openReport(kind, p || {}), title: t('report_btn_d') }, I('download'), t('report_btn'));

function viewTasks() {
  const all = D.Tasks, f = F.tasks || 'open';
  const todo = all.filter((x) => x.status === 'todo' || !x.status), doing = all.filter((x) => x.status === 'doing'), done = all.filter((x) => x.status === 'done');
  const sets = { open: openTasks(), mine: myTasks(), late: openTasks().filter(isLate), done, all };
  const pct = all.length ? Math.round((done.length / all.length) * 100) : 0;
  const stat = (key, n, label, cls) => h('button', { class: 'tstat ' + cls + (f === key ? ' on' : ''), onclick: () => { F.tasks = key; render(); } }, h('b', null, n), h('span', null, label));
  const board = h('div', { class: 'tboard' },
    h('div', { class: 'tprog' }, h('div', { class: 'tprog-top' }, h('span', null, t('task_progress')), h('b', null, done.length + ' / ' + all.length + ' · ' + pct + '%')), h('div', { class: 'pbar dark' }, h('i', { style: 'width:' + pct + '%' }))),
    h('div', { class: 'tstats' }, stat('open', sets.open.length, t('pending'), 'st-open'), stat('late', sets.late.length, t('f_late'), 'st-late'), stat('done', done.length, t('completed_tasks'), 'st-done')),
    h('div', { class: 'tsub' }, t('st_todo') + ' ' + todo.length + ' · ' + t('st_doing') + ' ' + doing.length));
  let body;
  if (f === 'done') {
    const groups = {}; done.slice().sort(desc('completedAt')).forEach((x) => { const k = (x.completedAt || '').slice(0, 7) || '—'; (groups[k] = groups[k] || []).push(x); });
    body = Object.keys(groups).length ? Object.keys(groups).map((k) => [h('h2', { class: 'sec' }, (k === '—' ? '—' : monthName(k)) + ' · ' + groups[k].length), groups[k].map(taskCard)]) : emptyBox();
  } else if (f === 'open') {
    const late = sets.open.filter(isLate), rest = sets.open.filter((x) => !isLate(x));
    const d = rest.filter((x) => x.status === 'doing').sort(byDue), td = rest.filter((x) => x.status !== 'doing').sort(byDue);
    body = sets.open.length ? [late.length ? [h('h2', { class: 'sec warn' }, t('f_late') + ' · ' + late.length), late.sort(byDue).map(taskCard)] : null,
      d.length ? [h('h2', { class: 'sec' }, t('st_doing') + ' · ' + d.length), d.map(taskCard)] : null,
      td.length ? [h('h2', { class: 'sec' }, t('st_todo') + ' · ' + td.length), td.map(taskCard)] : null] : emptyBox();
  } else {
    const list = (sets[f] || sets.open).slice().sort(byDue);
    body = list.length ? list.map(taskCard) : emptyBox();
  }
  return h('div', null, pageHead(t('tasks'), 'Tasks'), board,
    chips('tasks', [['open', t('pending'), sets.open.length], ['mine', t('f_mine'), sets.mine.length], ['late', t('f_late'), sets.late.length], ['done', t('completed_tasks'), done.length], ['all', t('f_all'), all.length]]),
    body);
}
function viewTopics() {
  const seg = h('div', { class: 'seg' }, h('button', { class: F.topicSeg === 'topics' ? 'on' : '', onclick: () => { F.topicSeg = 'topics'; go('#/Topics'); } }, t('topics')),
    h('button', { class: F.topicSeg === 'polls' ? 'on' : '', onclick: () => { F.topicSeg = 'polls'; go('#/Topics'); } }, t('polls') + (pollsToVote().length ? ' • ' + pollsToVote().length : '')));
  if (F.topicSeg === 'polls') {
    const open = D.Polls.filter((p) => p.status === 'open').sort(desc('createdAt')), closed = D.Polls.filter((p) => p.status !== 'open').sort(desc('createdAt'));
    return h('div', null, pageHead(t('polls'), 'Polls'), seg, open.length ? open.map(pollCard) : emptyBox(), closed.length ? [h('h2', { class: 'sec' }, t('poll_closed')), closed.map(pollCard)] : null);
  }
  const act = D.Topics.filter((x) => x.status === 'open' || x.status === 'discussing'), dec = D.Topics.filter((x) => x.status === 'decided');
  const list = (F.topics === 'active' ? act : F.topics === 'decided' ? dec : D.Topics).slice().sort(F.topics === 'decided' ? desc('decisionDate') : desc('date'));
  return h('div', null, pageHead(t('topics_decisions'), 'Topics'), seg,
    chips('topics', [['active', t('f_open'), act.length], ['decided', t('f_decided'), dec.length], ['all', t('f_all'), D.Topics.length]]),
    list.length ? list.map(topicCard) : emptyBox());
}
function viewMeetings() {
  const up = D.Meetings.filter((m) => m.date >= today()).sort((a, b) => a.date.localeCompare(b.date)), past = D.Meetings.filter((m) => !(m.date >= today())).sort(desc('date'));
  return h('div', null, pageHead(t('meetings'), 'Meetings', { title: lang === 'en' ? 'Monthly General Meeting' : 'මාසික මහා සභා රැස්වීම', time: '20:00', place: 'WhatsApp Voice Call' }),
    D.settings.calendarOn ? h('div', { class: 'meta', style: 'margin:-4px 2px 12px;font-size:12.5px;color:var(--muted)' }, I('cal'), t('add_to_calendar')) : null,
    h('h2', { class: 'sec' }, t('upcoming')), up.length ? up.map(meetingCard) : emptyBox(t('no_meeting')),
    h('h2', { class: 'sec' }, t('past')), past.length ? past.map(meetingCard) : emptyBox());
}
function barChart() {
  const months = []; let [yy, mm] = today().slice(0, 7).split('-').map(Number);
  for (let i = 0; i < 6; i++) { months.unshift(yy + '-' + String(mm).padStart(2, '0')); mm--; if (mm === 0) { mm = 12; yy--; } }
  const data = months.map((m) => totals(D.Finance.filter((f) => (f.date || '').startsWith(m))));
  const max = Math.max(1, ...data.map((x) => Math.max(x.inc, x.exp)));
  const W = 320, H = 150, bw = 15, gap = W / 6;
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H + 22}`); svg.style.width = '100%';
  const add = (tag, a, txt) => { const e = document.createElementNS(ns, tag); for (const k in a) e.setAttribute(k, a[k]); if (txt) e.textContent = txt; svg.append(e); };
  add('line', { x1: 0, y1: H, x2: W, y2: H, stroke: '#E3E8F1' });
  data.forEach((v, i) => {
    const cx = gap * i + gap / 2, hi = (v.inc / max) * (H - 10), he = (v.exp / max) * (H - 10);
    add('rect', { x: cx - bw - 1, y: H - hi, width: bw, height: Math.max(hi, 1), rx: 4, fill: '#102F82' });
    add('rect', { x: cx + 1, y: H - he, width: bw, height: Math.max(he, 1), rx: 4, fill: '#DFB25E' });
    add('text', { x: cx, y: H + 15, 'text-anchor': 'middle', 'font-size': 10, fill: '#6A7489' }, monShort(months[i]));
  });
  return h('div', { class: 'chart' }, h('h4', null, t('last6'), h('span', { class: 'legend' }, h('span', null, h('i', { style: 'background:#102F82' }), t('income')), h('span', null, h('i', { style: 'background:#DFB25E' }), t('expense')))), svg);
}
function viewFinance() {
  const tot = totals(), list = D.Finance.slice().sort(desc('date')), groups = {};
  list.forEach((f) => { const k = (f.date || '').slice(0, 7); (groups[k] = groups[k] || []).push(f); });
  const fr = D.Finance.map((f) => f.date).filter(Boolean).sort();
  return h('div', null, pageHead(t('finance'), 'Finance', { date: today(), type: 'income', category: 'contributions' }, D.Finance.length ? reportBtn('finance', { from: fr[0], to: today() }) : null),
    !D.Finance.length ? h('div', { class: 'quiet-empty' }, I('wallet'), h('b', null, t('fin_empty_t')), h('p', null, t('fin_empty_d')), h('button', { class: 'btn primary', onclick: () => openForm('Finance', { date: today(), type: 'income', category: 'contributions' }) }, I('plus'), ' ' + t('fin_empty_btn'))) :
    h('div', { class: 'money-hero' }, h('small', null, t('current_balance')), h('div', { class: 'big' }, money(balance())),
      h('div', { class: 'split' }, h('div', null, h('span', null, t('income')), h('b', null, money(tot.inc))), h('div', null, h('span', null, t('expense')), h('b', null, money(tot.exp))))),
    D.Finance.length ? barChart() : null,
    Object.keys(groups).length ? Object.keys(groups).map((k) => { const s = totals(groups[k]); return [h('h2', { class: 'sec' }, monthName(k), h('span', { style: 'font-size:12px;color:var(--muted);font-weight:600' }, '+' + money(s.inc) + '  −' + money(s.exp))), groups[k].map(financeCard)]; }) : null);
}
function viewMembers() {
  const roleOrder = Object.keys(LABELS.role);
  const memberCards = () => {
    const q = F.members.trim().toLowerCase();
    const l = D.Members.filter((m) => !q || [m.name, L('role', m.role), m.phone, m.whatsapp].join(' ').toLowerCase().includes(q))
      .sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role) || String(a.name).localeCompare(String(b.name)));
    return l.length ? l.map((m) => h('div', { class: 'card', onclick: () => go('#/Members/' + m.id) }, h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'avatar' }, initials(m.name)),
      h('div', { class: 'grow' }, h('div', { class: 't' }, m.name), h('div', { class: 'meta' }, h('span', null, L('role', m.role || 'member')), m.phone ? h('span', null, m.phone) : null)), m.status === 'inactive' ? statusBadge('memberStatus', 'inactive') : null))) : [emptyBox()];
  };
  const search = h('input', { class: 'searchbox', placeholder: t('search_members'), value: F.members, oninput: (e) => { F.members = e.target.value; document.getElementById('mlist').replaceChildren(...memberCards()); } });
  const active = D.Members.filter((m) => m.status !== 'inactive').length;
  return h('div', null, pageHead(t('members'), 'Members', { role: 'member', status: 'active' }),
    h('div', { class: 'kv', style: 'margin:0 0 12px' }, h('div', null, h('small', null, t('total_members')), h('b', { style: 'font-size:20px' }, D.Members.length)), h('div', null, h('small', null, t('active')), h('b', { style: 'font-size:20px' }, active))),
    search, h('div', { id: 'mlist' }, memberCards()));
}

/* ------------------------------------------------------------------ detail pages */
const DETAIL = { Tasks: 1, Topics: 1, Meetings: 1, Polls: 1, Finance: 1, Members: 1 };
function detailView(type, id) {
  const x = findItem(type, id);
  if (!x) return emptyBox(t('empty'));
  const kv = (pairs) => h('div', { class: 'kv' }, pairs.filter((p) => p[1]).map(([k, v]) => h('div', null, h('small', null, k), h('b', null, v))));
  const editBtn = h('button', { class: 'btn ghost', onclick: () => openForm(type, x) }, t('edit'));
  const block = (title, txt, cls) => txt ? h('div', { class: 'block' }, h('h4', null, title), h('div', { class: 'txt' + (cls ? ' ' + cls : '') }, txt)) : null;
  const linked = (title, list, card, addLabel, addFn) => h('div', { class: 'block' }, h('h4', null, title, addFn ? h('button', { class: 'linkbtn', onclick: addFn }, addLabel) : null), list.length ? list.map(card) : h('div', { class: 'meta', style: 'color:var(--muted);font-size:13px' }, t('empty')));
  let head, body = [];
  if (type === 'Tasks') {
    const topic = x.topicId && findItem('Topics', x.topicId), done = x.status === 'done';
    head = [h('div', { class: 'row' }, statusBadge('taskStatus', x.status), x.priority === 'high' ? h('span', { class: 'badge red' }, L('priority', 'high')) : null, isLate(x) ? h('span', { class: 'badge red' }, t('overdue')) : null), h('h1', null, x.title),
      kv([[t('owner'), x.owner], [t('due'), prettyDate(x.dueDate)], [t('created_by'), who(x.createdBy)], [t('completed'), x.completedAt ? ago(x.completedAt) : '']])];
    body = [h('div', { class: 'toolbar' }, h('button', { class: 'btn ' + (done ? 'ghost' : 'primary'), onclick: () => save('Tasks', Object.assign({}, x, { status: done ? 'todo' : 'done' })) }, done ? t('reopen') : '✓ ' + t('mark_done')), editBtn),
      (x.owner && !isUser(x.owner) && !done) ? (() => { const m = memberOf(x.owner), tel = ((m && (m.whatsapp || m.phone)) || '').replace(/[^0-9+]/g, '').replace(/^0/, '94').replace(/^\+/, '');
        const msg = t('remind_msg', x.owner.split(' ').slice(-2)[0], x.title, x.dueDate ? prettyDate(x.dueDate) : '-');
        return h('div', { class: 'block' }, h('h4', null, t('not_app_user')), h('div', { class: 'meta', style: 'margin:-4px 0 10px;font-size:12.5px' }, t('not_app_user_d')),
          h('a', { class: 'btn ghost', style: 'width:100%;text-align:center', href: 'https://wa.me/' + tel + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, I('send'), ' ' + t('remind_wa'))); })() : null,
      block(t('details'), x.details), topic ? h('div', { class: 'block' }, h('h4', null, t('related_topic')), topicCard(topic)) : null];
  } else if (type === 'Topics') {
    head = [statusBadge('topicStatus', x.status), h('h1', null, x.title), kv([[t('raised_by'), x.raisedBy], [t('date'), prettyDate(x.date)], [t('related_meeting'), (findItem('Meetings', x.meetingId) || {}).title]])];
    body = [h('div', { class: 'toolbar' }, editBtn), block(t('details'), x.details),
      x.decision ? h('div', { class: 'block', style: 'border-left:4px solid var(--gold)' }, h('h4', null, h('span', null, I('star', 'h4i'), t('decision')), h('span', { class: 'meta' }, prettyDate(x.decisionDate))), h('div', { class: 'txt' }, x.decision)) : null,
      linked(t('related_tasks'), D.Tasks.filter((k) => k.topicId === x.id).sort(byDue), taskCard, t('new_task_for'), () => openForm('Tasks', { topicId: x.id })),
      linked(t('related_polls'), D.Polls.filter((p) => p.topicId === x.id), pollCard, t('new_poll_for'), () => openForm('Polls', { topicId: x.id, question: '' }))];
  } else if (type === 'Meetings') {
    head = [h('div', { class: 'row' }, x.date >= today() ? h('span', { class: 'badge gold' }, t('upcoming')) : h('span', { class: 'badge gray' }, t('past')), x.minutes ? h('span', { class: 'badge ' + (x.minutesStatus === 'approved' ? 'green' : 'amber') }, L('minutesStatus', x.minutesStatus || 'draft')) : null), h('h1', null, x.title),
      kv([[t('date'), prettyDate(x.date)], [t('time'), x.time], [t('place'), x.place], [t('attendance'), x.attendance]])];
    body = [h('div', { class: 'toolbar' }, x.minutes ? h('button', { class: 'btn primary', style: 'flex-basis:100%', onclick: () => go('#/Minutes/' + x.id) }, I('book'), t('read') + ' · ' + t('minutes')) : null, h('button', { class: 'btn ghost', style: 'flex-basis:100%', onclick: () => go('#/ai/' + x.id) }, I('spark'), t('ai_btn')), editBtn, h('button', { class: 'btn gold', onclick: () => openReport('minutes', { meetingId: x.id }) }, I('print'), ' PDF')),
      block(t('agenda'), x.agenda), block(t('minutes'), x.minutes),
      linked(t('decisions'), D.Topics.filter((k) => k.meetingId === x.id), topicCard, '+', () => openForm('Topics', { meetingId: x.id, status: 'decided' })),
      linked(t('related_tasks'), D.Tasks.filter((k) => k.meetingId === x.id), taskCard, t('new_task_for'), () => openForm('Tasks', { meetingId: x.id }))];
  } else if (type === 'Polls') {
    head = [p_status(x), h('h1', null, x.question), kv([[t('created_by'), who(x.createdBy)], [t('closes_on'), prettyDate(x.closesOn)], [t('related_topic'), (findItem('Topics', x.topicId) || {}).title]])];
    body = [pollBlock(x), h('div', { class: 'toolbar' }, h('button', { class: 'btn ghost', onclick: () => closePoll(x, x.status !== 'open') }, x.status === 'open' ? t('close_poll') : t('reopen_poll')), editBtn)];
  } else if (type === 'Finance') {
    const out = x.type === 'expense';
    head = [statusBadge('finType', x.type), h('h1', { style: 'color:' + (out ? 'var(--red)' : 'var(--green)') }, (out ? '− ' : '+ ') + money(x.amount)), h('div', { class: 't' }, x.description),
      kv([[t('date'), prettyDate(x.date)], [t('category'), L('finCat', x.category)], [t('member'), x.member], [t('receipt'), x.receipt], [t('created_by'), x.recordedBy]])];
    body = [h('div', { class: 'toolbar' }, editBtn)];
  } else if (type === 'Members') {
    const tel = String(x.phone || '').replace(/[^\d+]/g, ''), wa = String(x.whatsapp || x.phone || '').replace(/[^\d+]/g, '').replace(/^0/, '94').replace(/^\+/, '');
    head = [h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'avatar lg' }, initials(x.name)), h('div', { class: 'grow' }, h('h1', { style: 'margin:0' }, x.name), h('div', { class: 'meta' }, L('role', x.role)))),
      kv([[t('phone'), x.phone], [t('whatsapp'), x.whatsapp && x.whatsapp !== x.phone ? x.whatsapp : ''], [t('email'), x.email], [t('joined'), prettyDate(x.joinedDate)], [t('status'), L('memberStatus', x.status)]])];
    body = [h('div', { class: 'toolbar' }, tel ? h('a', { class: 'btn primary', href: 'tel:' + tel, style: 'text-align:center' }, I('phone'), t('call')) : null,
      wa ? h('a', { class: 'btn ghost', href: 'https://wa.me/' + wa, target: '_blank', rel: 'noopener', style: 'text-align:center' }, 'WhatsApp') : null, editBtn), block(t('notes'), x.notes), feeHistory(x.name)];
  }
  const withExtras = type !== 'Members';
  return h('div', null, h('div', { class: 'detail-head' }, head), body, withExtras ? filesBlock(type, x.id) : null, withExtras ? commentsBlock(type, x.id) : null);
}
function p_status(x) { return x.status === 'open' ? (me() in (x.votes || {}) ? h('span', { class: 'badge green' }, t('voted')) : h('span', { class: 'badge red' }, t('vote_now'))) : h('span', { class: 'badge gray' }, t('poll_closed')); }
function pollBlock(p) {
  const votes = p.votes || {}, total = Object.keys(votes).length, mine = votes[me()];
  const closed = p.status !== 'open';
  const opts = (p.options || []).map((o, i) => {
    const who = Object.keys(votes).filter((n) => Number(votes[n]) === i), pct = total ? Math.round((who.length / total) * 100) : 0;
    return h('div', { class: 'poll-opt' + (Number(mine) === i && mine !== undefined ? ' mine' : ''), onclick: closed ? null : () => vote(p, i) },
      h('div', { class: 'fill', style: 'width:' + pct + '%' }), h('div', { class: 'in' }, h('span', null, (Number(mine) === i && mine !== undefined ? '✓ ' : '') + o), h('b', null, who.length + ' · ' + pct + '%')),
      who.length ? h('div', { class: 'names' }, who.join(', ')) : null);
  });
  const notVoted = (D.users || []).map((u) => u.name).filter((n) => !(n in votes));
  return h('div', { class: 'block' + (closed ? ' closed' : '') }, h('h4', null, t('options'), h('span', { class: 'meta' }, total + ' ' + t('votes'))), opts,
    !closed && mine !== undefined ? h('div', { class: 'meta', style: 'color:var(--muted);font-size:12px' }, t('change_vote')) : null,
    notVoted.length && !closed ? h('div', { class: 'meta', style: 'margin-top:8px;font-size:12px;color:var(--muted)' }, t('not_voted') + ': ' + notVoted.join(', ')) : null);
}
async function vote(p, i) {
  try { const r = await api('vote', { pollId: p.id, option: i }); upsert('Polls', r); render(); toast(t('voted') + ' ✓'); } catch (e) { toast(errMsg(e)); }
}
async function closePoll(p, close) {
  try { const r = await api('closePoll', { pollId: p.id, reopen: !close }); upsert('Polls', r); render(); } catch (e) { toast(errMsg(e)); }
}

/* --- comments --- */
function commentsBlock(type, id) {
  const list = commentsOf(id).sort((a, b) => a.at.localeCompare(b.at));
  const ta = h('textarea', { rows: '1', placeholder: t('write_comment'), oninput: (e) => { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px'; } });
  const send = async () => {
    const text = ta.value.trim(); if (!text) return; ta.disabled = true;
    try { const c = await api('comment', { parentType: type, parentId: id, text }); D.Comments.push(c); cache(); render(); }
    catch (e) { toast(errMsg(e)); ta.disabled = false; }
  };
  return h('div', { class: 'block' }, h('h4', null, t('comments') + (list.length ? ' (' + list.length + ')' : '')),
    list.map((c) => h('div', { class: 'comment' + (c.author === me() ? ' me' : '') }, h('span', { class: 'avatar' }, initials(c.author)),
      h('div', { class: 'bub' }, h('div', { class: 'who' }, c.author, h('span', null, ago(c.at))), h('div', { class: 'msg' }, c.text)))),
    h('div', { class: 'composer' }, ta, h('button', { 'aria-label': t('send'), onclick: send }, I('send'))));
}

/* --- files --- */
/* v1.6.1: files are private to the society's Google account. The app fetches each one through the API
   (after the personal-code check) and shows it inside the app, so a forwarded link opens nothing. */
const TRANSPARENT = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const FILE_CACHE = {};
function fileBlob(f, thumb) {
  const k = f.driveId + (thumb ? ':t' : '');
  if (!FILE_CACHE[k]) {
    FILE_CACHE[k] = api('fileData', { driveId: f.driveId, thumb: !!thumb }).then((d) => {
      const bin = atob(d.base64), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return URL.createObjectURL(new Blob([u8], { type: d.mime || f.mime || 'application/octet-stream' }));
    });
    FILE_CACHE[k].catch(() => { delete FILE_CACHE[k]; });
  }
  return FILE_CACHE[k];
}
function openFile(f, e) {
  if (e) e.preventDefault();
  const isImg = /^image\//.test(f.mime), body = h('div', { class: 'fv-body' }, h('div', { class: 'skel', style: 'height:180px' }));
  openSheet(h('div', null, h('h3', { class: 'sheet-title fv-title' }, f.name), body, h('p', { class: 'paste-note' }, I('lock'), ' ', t('file_private'))));
  const show = (url) => {
    body.replaceChildren(
      isImg ? h('img', { class: 'paste-img', src: url, alt: f.name }) : h('div', { class: 'paste-file' }, I('file'), h('span', null, f.name)),
      h('div', { class: 'actions' },
        h('a', { class: 'btn ghost', href: url, target: '_blank', rel: 'noopener' }, t('file_open')),
        h('a', { class: 'btn primary', href: url, download: f.name }, I('download'), ' ' + t('file_download'))));
  };
  if (!f.driveId) { if (f.thumb) show(f.thumb); else if (f.url && f.url !== '#') show(f.url); else body.replaceChildren(emptyBox(t('empty'))); return; }
  fileBlob(f).then(show).catch((err) => body.replaceChildren(h('div', { class: 'empty' }, errMsg(err))));
}
let PASTE_TO = null; // the files block currently on screen, for Ctrl+V
const clipName = (mime) => { const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return 'Clipboard_' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.' + ((mime || 'image/png').split('/')[1] || 'png').replace('jpeg', 'jpg'); };
const asFile = (blob) => (blob instanceof File && blob.name && !/^image\.\w+$/.test(blob.name)) ? blob : new File([blob], clipName(blob.type), { type: blob.type || 'image/png' });
function confirmPaste(type, id, files) {
  const prev = files.map((f) => /^image\//.test(f.type) ? h('img', { class: 'paste-img', src: URL.createObjectURL(f), alt: f.name }) : h('div', { class: 'paste-file' }, I('file'), h('span', null, f.name)));
  openSheet(h('div', null, h('h3', { class: 'sheet-title' }, files.length > 1 ? t('paste_title_n', files.length) : t('paste_title')),
    h('div', { class: 'paste-prev' }, prev), h('p', { class: 'paste-note' }, t('paste_hint')),
    h('div', { class: 'actions' }, h('button', { class: 'btn ghost', type: 'button', onclick: closeSheet }, t('cancel')),
      h('button', { class: 'btn primary', type: 'button', onclick: () => { closeSheet(); upload(type, id, files); } }, t('paste_upload')))));
}
async function pasteFromButton(type, id) {
  if (!navigator.clipboard || !navigator.clipboard.read) return toast(t('paste_key'), 5000);
  try {
    const items = await navigator.clipboard.read(), files = [];
    for (const it of items) { const ty = it.types.find((x) => /^image\//.test(x)); if (ty) files.push(asFile(await it.getType(ty))); }
    if (!files.length) return toast(t('paste_none'), 5000);
    confirmPaste(type, id, files);
  } catch (e) { toast(t('paste_key'), 5000); }
}
document.addEventListener('paste', (e) => {
  if (!PASTE_TO || !document.body.contains(PASTE_TO.el) || sheetEl) return;
  const files = [...((e.clipboardData && e.clipboardData.files) || [])];
  if (!files.length) return; // plain text paste keeps working as usual
  e.preventDefault(); confirmPaste(PASTE_TO.type, PASTE_TO.id, files.map(asFile));
});
function filesBlock(type, id) {
  const list = filesOf(id);
  const input = h('input', { type: 'file', accept: 'image/*,application/pdf,.doc,.docx,.xls,.xlsx', multiple: true, style: 'display:none', onchange: (e) => upload(type, id, [...e.target.files]) });
  const tile = (f) => {
    const isImg = /^image\//.test(f.mime);
    let img = null;
    if (isImg) {
      img = h('img', { alt: f.name, src: f.thumb || TRANSPARENT });
      if (!f.thumb && f.driveId) fileBlob(f, true).then((u) => { img.src = u; }).catch(() => { img.replaceWith(I('file')); });
    }
    return h('a', { class: 'file', href: '#', onclick: (e) => openFile(f, e) }, isImg ? img : [I('file'), h('div', { class: 'nm' }, f.name)]);
  };
  const block = h('div', { class: 'block',
    ondragover: (e) => { e.preventDefault(); block.classList.add('drop'); },
    ondragleave: (e) => { if (!block.contains(e.relatedTarget)) block.classList.remove('drop'); },
    ondrop: (e) => { e.preventDefault(); block.classList.remove('drop'); const fs = [...e.dataTransfer.files]; if (fs.length) upload(type, id, fs); } },
    h('h4', null, t('files') + (list.length ? ' (' + list.length + ')' : '')),
    h('div', { class: 'files' }, list.map(tile),
      h('div', { class: 'file add', role: 'button', tabindex: '0', onclick: () => input.click() }, I('clip'), t('upload')),
      h('div', { class: 'file add', role: 'button', tabindex: '0', onclick: () => pasteFromButton(type, id) }, I('paste'), t('paste_btn'))),
    h('div', { class: 'files-hint' }, t('paste_tip')), input);
  PASTE_TO = { type, id, el: block };
  return block;
}
function compressImage(file, maxSide) {
  return new Promise((res) => {
    if (!/^image\//.test(file.type) || /gif|svg/.test(file.type)) return res(file);
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const max = maxSide || 1600, s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob((b) => res(b ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file), 'image/jpeg', 0.82);
    };
    img.onerror = () => res(file); img.src = url;
  });
}
const toB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
async function upload(type, id, files) {
  for (const f0 of files) {
    const f = await compressImage(f0);
    if (f.size > 12 * 1024 * 1024) { toast('> 12MB'); continue; }
    toast(t('uploading'), 4000);
    try { const rec = await api('upload', { parentType: type, parentId: id, name: f.name, mime: f.type, base64: await toB64(f) }); D.Files.push(rec); cache(); render(); toast(t('uploaded')); }
    catch (e) { toast(errMsg(e)); }
  }
}

/* ------------------------------------------------------------------ forms */
const FORMS = {
  Tasks: { title: 'qa_task', fields: () => [['title', t('task') + ' *', 'text'], ['details', t('details'), 'area'], ['owner', t('owner'), 'person'], ['dueDate', t('due'), 'date'],
    ['status', t('status'), 'sel', opts('taskStatus')], ['priority', t('priority'), 'sel', opts('priority')], ['topicId', t('related_topic'), 'sel', [['', '—']].concat(D.Topics.slice().sort(desc('date')).map((x) => [x.id, x.title]))]], req: ['title'] },
  Topics: { title: 'qa_topic', fields: () => [['title', t('topic') + ' *', 'text'], ['details', t('details'), 'area'], ['raisedBy', t('raised_by'), 'list', people()],
    ['status', t('status'), 'sel', opts('topicStatus')], ['decision', t('decision'), 'area'], ['meetingId', t('related_meeting'), 'sel', [['', '—']].concat(D.Meetings.slice().sort(desc('date')).map((m) => [m.id, prettyDate(m.date) + ' – ' + m.title]))]], req: ['title'] },
  Meetings: { title: 'qa_meeting', fields: () => [['title', t('title') + ' *', 'text'], ['date', t('date') + ' *', 'date'], ['time', t('time'), 'time'], ['place', t('place'), 'text'],
    ['agenda', t('agenda'), 'area'], ['minutes', t('minutes'), 'area'], ['attendance', t('attendance'), 'number'], ['minutesStatus', t('minutes_status'), 'sel', opts('minutesStatus')], ['approvedOn', t('approved_on'), 'date']], req: ['title', 'date'] },
  Finance: { title: 'qa_finance', fields: () => [['type', t('type'), 'sel', opts('finType')], ['amount', t('amount') + ' *', 'number'], ['date', t('date') + ' *', 'date'], ['category', t('category'), 'sel', opts('finCat')],
    ['description', t('description'), 'text'], ['member', t('member'), 'list', people()], ['forMonth', t('for_month'), 'month'], ['receipt', t('receipt'), 'text']], req: ['amount', 'date'] },
  Members: { title: 'qa_member', fields: () => [['name', t('name') + ' *', 'text'], ['nameEn', t('name_en'), 'text'], ['role', t('role'), 'sel', opts('role')], ['phone', t('phone'), 'tel'], ['whatsapp', t('whatsapp'), 'tel'], ['email', t('email'), 'email'],
    ['joinedDate', t('joined'), 'date'], ['status', t('status'), 'sel', opts('memberStatus')], ['notes', t('notes'), 'area']], req: ['name'] },
  Projects: { title: 'qa_project', fields: () => [['title', t('title') + ' *', 'text'], ['category', t('category'), 'sel', opts('projCat')], ['status', t('status'), 'sel', opts('projStatus')], ['budget', t('budget'), 'number'],
    ['owner', t('owner'), 'person'], ['startDate', t('start_date'), 'date'], ['targetDate', t('target_date'), 'date'], ['description', t('description'), 'area'], ['why', t('why'), 'area'], ['notes', t('notes'), 'area']], req: ['title'] },
  Registration: { title: 'qa_reg', fields: () => [['date', t('date') + ' *', 'date'], ['title', t('title') + ' *', 'text'], ['org', t('org'), 'text'], ['status', t('status'), 'sel', opts('regStatus')], ['details', t('details'), 'area'], ['why', t('why'), 'area'], ['nextAction', t('next_action'), 'area']], req: ['date', 'title'] },
  Officers: { title: 'qa_officer', fields: () => [['name', t('name') + ' *', 'list', people()], ['position', t('position'), 'sel', opts('position')], ['fromDate', t('from_date') + ' *', 'date'], ['toDate', t('to_date'), 'date'], ['meetingRef', t('appointed_at'), 'text'], ['notes', t('notes'), 'area']], req: ['name', 'fromDate'] },
  Contacts: { title: 'qa_contact', fields: () => [['name', t('name') + ' *', 'text'], ['org', t('org'), 'text'], ['role', t('position'), 'text'], ['phone', t('phone'), 'tel'], ['email', t('email'), 'email'], ['lastContact', t('last_contact'), 'date'], ['stance', t('stance'), 'area'], ['notes', t('notes'), 'area']], req: ['name'] },
  Journey: { title: 'qa_journey', fields: () => [['date', t('j_date_hint') + ' *', 'text'], ['title', t('title') + ' *', 'text'], ['category', t('category'), 'sel', opts('jCat')], ['body', t('j_body'), 'area'], ['why', t('j_why'), 'area'], ['result', t('j_result'), 'area'], ['public', t('j_visible'), 'sel', opts('jPublic')]], req: ['date', 'title'] },
  Ideas: { title: 'qa_idea', fields: () => [['title', t('title') + ' *', 'text'], ['category', t('category'), 'sel', opts('projCat')], ['status', t('status'), 'sel', opts('ideaStatus')], ['proposedBy', t('proposed_by'), 'text'], ['date', t('date'), 'date'], ['estCost', t('budget'), 'number'], ['details', t('details'), 'area']], req: ['title'] },
  Polls: { title: 'qa_poll', fields: () => [['question', t('question') + ' *', 'text'], ['options', t('options') + ' *', 'options'], ['closesOn', t('closes_on'), 'date'],
    ['topicId', t('related_topic'), 'sel', [['', '—']].concat(D.Topics.slice().sort(desc('date')).map((x) => [x.id, x.title]))]], req: ['question'] },
};
let sheetEl = null;
function openSheet(content) {
  closeSheet(); document.body.classList.add('lock');
  sheetEl = h('div', { class: 'overlay', onclick: (e) => { if (e.target === sheetEl) closeSheet(); } }, h('div', { class: 'sheet' }, h('div', { class: 'grab' }), content));
  document.body.append(sheetEl);
}
function closeSheet() { if (sheetEl) { sheetEl.remove(); sheetEl = null; document.body.classList.remove('lock'); } }
function openForm(type, item) {
  const it = Object.assign({}, item || {}), isEdit = !!it.id, cfg = FORMS[type], inputs = {};
  const form = h('form', { onsubmit: (e) => { e.preventDefault(); submit(); } });
  cfg.fields().forEach(([k, label, kind, list]) => {
    let inp;
    if (kind === 'area') inp = h('textarea', { name: k });
    else if (kind === 'sel') { inp = h('select', { name: k }, list.map(([v, l]) => h('option', { value: v }, l))); if (!it[k]) it[k] = list[0][0]; }
    else if (kind === 'person') {
      inp = h('select', { name: k }, h('option', { value: '' }, '— ' + t('choose_person') + ' —'),
        personGroups().map(([label, names]) => h('optgroup', { label }, names.map((n) => h('option', { value: n }, n)))));
      if (it[k] && !people().includes(it[k])) inp.append(h('option', { value: it[k] }, it[k]));
    }
    else if (kind === 'list') { const dl = 'dl_' + k; inp = h('input', { name: k, list: dl, autocomplete: 'off' }); form.append(h('datalist', { id: dl }, list.map((v) => h('option', { value: v })))); }
    else if (kind === 'options') {
      const box = h('div'); const arr = (Array.isArray(it.options) && it.options.length ? it.options : ['', '']).slice();
      const draw = () => box.replaceChildren(...arr.map((v, i) => h('div', { class: 'opt' }, h('input', { value: v, placeholder: t('option') + ' ' + (i + 1), oninput: (e) => { arr[i] = e.target.value; } }),
        arr.length > 2 ? h('button', { type: 'button', onclick: () => { arr.splice(i, 1); draw(); } }, '✕') : null)), arr.length < 8 ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { arr.push(''); draw(); } }, t('add_option')) : null);
      draw(); inputs[k] = { get value() { return arr.map((s) => s.trim()).filter(Boolean); } };
      form.append(h('div', { class: 'field' }, h('label', null, label), box)); return;
    } else inp = h('input', { name: k, type: kind === 'text' ? 'text' : kind, inputmode: kind === 'number' ? 'decimal' : null, step: kind === 'number' ? 'any' : null });
    inp.value = it[k] == null ? '' : it[k];
    inputs[k] = inp; form.append(h('div', { class: 'field' }, h('label', null, label), inp));
  });
  if (!isEdit && type === 'Tasks' && !it.owner) inputs.owner.value = '';
  const actions = h('div', { class: 'actions' }, h('button', { class: 'btn ghost', type: 'button', onclick: closeSheet }, t('cancel')), h('button', { class: 'btn primary', type: 'submit' }, t('save')));
  if (isEdit) actions.prepend(h('button', { class: 'btn danger', type: 'button', onclick: () => remove(type, it.id) }, t('delete')));
  form.append(actions);
  const submit = async () => {
    const out = Object.assign({}, it);
    for (const k in inputs) { const v = inputs[k].value; out[k] = Array.isArray(v) ? v : String(v).trim(); }
    const miss = cfg.req.filter((k) => !out[k]);
    if (type === 'Polls' && out.options.length < 2) miss.push('options');
    if (miss.length) { toast(t('required')); return; }
    const btn = form.querySelector('.btn.primary'); btn.disabled = true; btn.textContent = t('loading');
    const fromIdea = out._fromIdea; delete out._fromIdea;
    const fromApp = out._fromApp; delete out._fromApp;
    const r = await save(type, out);
    if (r && fromApp) { try { upsert('Applications', await api('appSet', { id: fromApp, status: 'added' })); render(); } catch (e) {} }
    if (r && fromIdea) { const idea = H().Ideas.find((i) => i.id === fromIdea); if (idea) await save('Ideas', Object.assign({}, idea, { status: 'used' }), t('idea_promoted')); }
    if (!r) { btn.disabled = false; btn.textContent = t('save'); }
    else if (!isEdit && DETAIL[type] && type !== 'Finance' && type !== 'Members') go('#/' + type + '/' + r.id);
  };
  openSheet([h('h3', null, (isEdit ? t('edit') + ' · ' : '') + t(cfg.title)), form]);
  if (!isEdit) setTimeout(() => { const f = form.querySelector('input,textarea'); if (f) f.focus(); }, 280);
}
function quickAdd() {
  const qa = (icon, label, type, preset) => h('button', { class: 'qa', onclick: () => { closeSheet(); setTimeout(() => openForm(type, preset), 60); } }, h('span', { class: 'ic' }, I(icon)), label);
  openSheet([h('h3', null, t('quick_add')), h('button', { class: 'qa-voice', onclick: () => { closeSheet(); go('#/Voice'); } }, h('span', { class: 'ic' }, I('mic')), h('div', null, h('b', null, t('voice_notes')), h('small', null, t('voice_d')))), h('div', { class: 'qa-grid' },
    qa('tasks', t('qa_task'), 'Tasks'), qa('topics', t('qa_topic'), 'Topics'), qa('poll', t('qa_poll'), 'Polls'),
    qa('meet', t('qa_meeting'), 'Meetings', { title: lang === 'en' ? 'Monthly General Meeting' : 'මාසික මහා සභා රැස්වීම', time: '20:00', place: 'WhatsApp Voice Call' }),
    qa('money', t('qa_finance'), 'Finance', { date: today(), type: 'expense', category: 'project' }), qa('users', t('qa_member'), 'Members', { role: 'member', status: 'active' }))]);
}

/* ------------------------------------------------------------------ reports */
function viewReports() {
  const ym = today().slice(0, 7);
  const card = (icon, title, sub, controls, run) => h('div', { class: 'block' }, h('div', { class: 'row', style: 'align-items:center;margin-bottom:10px' }, h('span', { class: 'avatar', style: 'background:var(--gold-soft);color:var(--gold-2)' }, I(icon)),
    h('div', { class: 'grow' }, h('b', null, title), h('div', { class: 'meta' }, sub))), controls, h('button', { class: 'btn primary', style: 'width:100%;margin-top:8px', onclick: run }, I('print'), ' ' + t('generate')));
  const month = h('input', { type: 'month', value: ym, class: 'searchbox', style: 'margin:0' });
  const from = h('input', { type: 'date', value: today().slice(0, 4) + '-01-01', class: 'searchbox', style: 'margin:0' }), to = h('input', { type: 'date', value: today(), class: 'searchbox', style: 'margin:0' });
  const mSel = h('select', { class: 'searchbox', style: 'margin:0' }, D.Meetings.slice().sort(desc('date')).map((m) => h('option', { value: m.id }, prettyDate(m.date) + ' – ' + m.title)));
  return h('div', null, h('div', { class: 'pagehead' }, h('h1', null, t('reports'))),
    card('report', t('r_monthly'), t('r_monthly_d'), h('div', { class: 'field' }, h('label', null, t('month')), month), () => openReport('monthly', { month: month.value })),
    card('money', t('r_finance'), t('r_finance_d'), h('div', { class: 'two' }, h('div', { class: 'field' }, h('label', null, t('from')), from), h('div', { class: 'field' }, h('label', null, t('to')), to)), () => openReport('finance', { from: from.value, to: to.value })),
    D.Meetings.length ? card('meet', t('r_minutes'), t('r_minutes_d'), h('div', { class: 'field' }, h('label', null, t('meeting')), mSel), () => openReport('minutes', { meetingId: mSel.value })) : null,
    card('wallet', t('r_fees'), t('r_fees_d'), null, () => openReport('fees', {})),
    card('tasks', t('r_tasks'), t('r_tasks_d'), null, () => openReport('tasks', {})),
    (() => { const f2 = h('input', { type: 'date', value: today().slice(0, 4) + '-01-01', class: 'searchbox', style: 'margin:0' }), t2 = h('input', { type: 'date', value: today(), class: 'searchbox', style: 'margin:0' });
      return card('timeline', t('r_timeline'), t('r_timeline_d'), h('div', { class: 'two' }, h('div', { class: 'field' }, h('label', null, t('from')), f2), h('div', { class: 'field' }, h('label', null, t('to')), t2)), () => openReport('timeline', { from: f2.value, to: t2.value })); })());
}
function table(headers, rows, opts2) {
  const o = opts2 || {};
  return h('table', null, h('thead', null, h('tr', null, headers.map((x, i) => h('th', { class: (o.right || []).includes(i) ? 'r' : null }, x)))),
    h('tbody', null, rows.length ? rows.map((r, ri) => h('tr', { class: o.totalLast && ri === rows.length - 1 ? 'tot' : null }, r.map((c, i) => h('td', { class: (o.right || []).includes(i) ? 'r' : null }, c)))) : h('tr', null, h('td', { colspan: headers.length }, t('no_data')))));
}
function openReport(kind, p) {
  const paper = h('div', { class: 'paper' });
  let xl = null; // v1.6.3: data for the Excel export of this report
  const head = (title, period) => [h('div', { class: 'rh' }, h('img', { src: 'icons/logo.png', alt: '' }), h('div', null, h('b', null, lang === 'en' ? 'Heta Dakma Foundation' : 'හෙට දැක්ම පදනම'), h('span', null, lang === 'en' ? 'හෙට දැක්ම පදනම' : 'Heta Dakma Foundation'))),
    h('h2', null, title), period ? h('div', { class: 'period' }, period) : null];
  const sig = (a, b) => h('div', { class: 'sig' }, h('div', null, t('prepared_by') + ': ' + (a || '')), h('div', null, t('approved_by') + ': ' + (b || '')));
  const roleName = (r) => ((D.users || []).find((u) => u.role === r) || {}).name || L('role', r);
  const foot = h('div', { class: 'foot' }, t('report_generated') + ': ' + prettyDate(today()) + ' · ' + me());
  if (kind === 'monthly') {
    const m = p.month, inM = (d) => (d || '').startsWith(m);
    const fin = D.Finance.filter((f) => inM(f.date)).sort((a, b) => a.date.localeCompare(b.date)), tt = totals(fin);
    const dec = D.Topics.filter((x) => x.decision && inM(x.decisionDate)), meets = D.Meetings.filter((x) => inM(x.date)), doneT = D.Tasks.filter((x) => x.status === 'done' && inM(x.completedAt));
    paper.append(...head(t('r_monthly'), monthName(m)),
      h('div', { class: 'tiles' }, [[t('tasks_completed'), doneT.length], [t('tasks_open'), openTasks().length], [t('decisions'), dec.length], [t('meetings'), meets.length]].map(([a, b]) => h('div', null, h('small', null, a), h('b', null, b)))),
      h('div', { class: 'tiles', style: 'margin-top:8px' }, [[t('income'), money(tt.inc)], [t('expense'), money(tt.exp)], [t('balance'), money(balance())], [t('members'), D.Members.length]].map(([a, b]) => h('div', null, h('small', null, a), h('b', null, b)))),
      h('h3', null, t('decisions')), table([t('date'), t('topic'), t('decision')], dec.map((x) => [prettyDate(x.decisionDate), x.title, x.decision])),
      h('h3', null, t('meetings')), table([t('date'), t('title'), t('attendance')], meets.map((x) => [prettyDate(x.date), x.title, x.attendance || '-']), { right: [2] }),
      h('h3', null, t('tasks_completed')), table([t('task'), t('owner'), t('completed')], doneT.map((x) => [x.title, x.owner || '-', prettyDate(x.completedAt)])),
      h('h3', null, t('transactions')), table([t('date'), t('description'), t('category'), t('income'), t('expense')], fin.map((f) => [prettyDate(f.date), f.description || '-', L('finCat', f.category), f.type === 'expense' ? '' : money(f.amount), f.type === 'expense' ? money(f.amount) : '']).concat([['', t('total'), '', money(tt.inc), money(tt.exp)]]), { right: [3, 4], totalLast: true }),
      sig(roleName('secretary'), roleName('chair')), foot);
  } else if (kind === 'finance') {
    const inR = (d) => d >= p.from && d <= p.to;
    const before = totals(D.Finance.filter((f) => f.date < p.from)), open = (D.settings.openingBalance || 0) + before.inc - before.exp;
    const fin = D.Finance.filter((f) => inR(f.date)).sort((a, b) => a.date.localeCompare(b.date)), tt = totals(fin), close = open + tt.inc - tt.exp;
    const cats = {}; fin.forEach((f) => { const k = f.type + '|' + f.category; cats[k] = (cats[k] || 0) + Number(f.amount || 0); });
    xl = { title: t('r_finance'), period: prettyDate(p.from) + ' – ' + prettyDate(p.to), file: 'HetaDakma_Mulya_Warthawa_' + today(),
      head: [t('date'), t('description'), t('category'), t('member'), t('receipt'), t('income') + ' (Rs.)', t('expense') + ' (Rs.)'],
      pre: [[t('opening'), open], [t('income'), tt.inc], [t('expense'), tt.exp], [t('current_balance'), close]],
      rows: fin.map((f) => [f.date, f.description || L('finCat', f.category), L('finCat', f.category), f.member || '', f.receipt || '', f.type === 'expense' ? '' : Number(f.amount || 0), f.type === 'expense' ? Number(f.amount || 0) : '']),
      total: [t('total'), '', '', '', '', tt.inc, tt.exp], widths: [12, 46, 20, 30, 28, 14, 14] };
    paper.append(...head(t('r_finance'), prettyDate(p.from) + ' – ' + prettyDate(p.to)),
      h('div', { class: 'tiles' }, [[t('opening'), money(open)], [t('income'), money(tt.inc)], [t('expense'), money(tt.exp)], [t('current_balance'), money(close)]].map(([a, b]) => h('div', null, h('small', null, a), h('b', null, b)))),
      h('h3', null, t('summary')), table([t('type'), t('category'), t('amount')], Object.keys(cats).sort().map((k) => { const [ty, c] = k.split('|'); return [L('finType', ty), L('finCat', c), money(cats[k])]; }), { right: [2] }),
      h('h3', null, t('transactions')), table([t('date'), t('description'), t('member'), t('receipt'), t('income'), t('expense')], fin.map((f) => [prettyDate(f.date), f.description || L('finCat', f.category), f.member || '', f.receipt || '', f.type === 'expense' ? '' : money(f.amount), f.type === 'expense' ? money(f.amount) : '']).concat([['', t('total'), '', '', money(tt.inc), money(tt.exp)]]), { right: [4, 5], totalLast: true }),
      sig(roleName('treasurer'), roleName('chair')), foot);
  } else if (kind === 'minutes') {
    const m = findItem('Meetings', p.meetingId); if (!m) return;
    const dec = D.Topics.filter((x) => x.meetingId === m.id), tasks = D.Tasks.filter((x) => x.meetingId === m.id);
    paper.append(...head(m.title, prettyDate(m.date) + (m.time ? ' · ' + m.time : '') + (m.place ? ' · ' + m.place : '')),
      m.attendance ? h('p', null, h('b', null, t('attendance') + ': '), m.attendance) : null,
      h('h3', null, t('agenda')), h('div', { class: 'pre' }, m.agenda || '-'), h('h3', null, t('minutes')), h('div', { class: 'pre' }, m.minutes || '-'),
      h('h3', null, t('decisions')), table([t('topic'), t('decision')], dec.map((x) => [x.title, x.decision || L('topicStatus', x.status)])),
      h('h3', null, t('tasks')), table([t('task'), t('owner'), t('due'), t('status')], tasks.map((x) => [x.title, x.owner || '-', prettyDate(x.dueDate), L('taskStatus', x.status)])),
      sig(roleName('secretary'), roleName('chair')), foot);
  } else if (kind === 'tasks') {
    const owners = [...new Set(D.Tasks.map((x) => x.owner || '—'))].sort();
    const rows = owners.map((o) => { const l = D.Tasks.filter((x) => (x.owner || '—') === o); return [o, l.filter((x) => x.status === 'done').length, l.filter((x) => x.status !== 'done').length, l.filter(isLate).length]; });
    paper.append(...head(t('r_tasks'), prettyDate(today())),
      table([t('person'), t('done_count'), t('open_count'), t('late_count')], rows, { right: [1, 2, 3] }),
      h('h3', null, t('tasks_open')), table([t('task'), t('owner'), t('due'), t('status')], openTasks().sort(byDue).map((x) => [x.title, x.owner || '-', prettyDate(x.dueDate) + (isLate(x) ? ' ⚠' : ''), L('taskStatus', x.status)])), foot);
  }
  if (kind === 'fees') {
    const g = feeGrid('payers'), rate = D.settings.monthlyFee || 500, V = VOLUNTARY;
    const rows = g.people.map((n) => [n].concat(g.months.map((mo) => g.paid(n, mo) ? '✓' : '–'), V ? [String(g.count(n)), money(g.count(n) * rate)] : [String(g.count(n)), money(g.count(n) * rate), money((g.months.length - g.count(n)) * rate)]));
    rows.push([t('total')].concat(g.months.map((mo) => String(g.people.filter((n) => g.paid(n, mo)).length)), V ? [String(g.totalCount), money(g.received)] : [String(g.totalCount), money(g.received), money(g.expected - g.received)]));
    const tiles = V ? [[t('received'), money(g.received)], [t('f_payers'), String(g.people.length)], [t('vol_months'), String(g.totalCount)]]
      : [[t('expected'), money(g.expected)], [t('received'), money(g.received)], [t('outstanding'), money(g.expected - g.received)], [t('rate_pct'), (g.expected ? Math.round(g.received / g.expected * 100) : 0) + '%']];
    const period = monthName(g.months[0]) + ' – ' + monthName(g.months[g.months.length - 1]);
    xl = { title: t('r_fees'), period, file: (V ? 'HetaDakma_Swechcha_Dayakathwa_' : 'HetaDakma_Samajika_Gasthu_') + today(), note: t('fees_note'),
      head: [t('name')].concat(g.months.map(monShort), V ? [t('paid_months'), t('received') + ' (Rs.)'] : [t('paid_months'), t('received') + ' (Rs.)', t('outstanding') + ' (Rs.)']),
      rows: g.people.map((n) => [n].concat(g.months.map((mo) => g.paid(n, mo) ? '✓' : ''), V ? [g.count(n), g.count(n) * rate] : [g.count(n), g.count(n) * rate, (g.months.length - g.count(n)) * rate])),
      total: [t('total')].concat(g.months.map((mo) => g.people.filter((n) => g.paid(n, mo)).length), V ? [g.totalCount, g.received] : [g.totalCount, g.received, g.expected - g.received]),
      widths: [34].concat(g.months.map(() => 7), [14, 16, 16]) };
    paper.append(...[head(t('r_fees'), period + (V ? '' : ' · ' + t('monthly_fee') + ' ' + money(rate))),
      h('div', { class: 'tiles' }, tiles.map(([x, y]) => h('div', null, h('small', null, x), h('b', null, y)))),
      h('h3', null, t('fees')), table([t('name')].concat(g.months.map((mo) => monShort(mo)), V ? [t('paid_months'), t('received')] : [t('paid_months'), t('received'), t('outstanding')]), rows, { right: V ? [g.months.length + 2] : [g.months.length + 2, g.months.length + 3], totalLast: true }),
      h('p', { style: 'font-size:11px;color:var(--muted)' }, t('fees_note')), foot].flat(Infinity));
  }
  if (kind === 'timeline') {
    const ev = timelineEvents().filter((e) => e.date >= p.from && e.date <= p.to + 'T99');
    const months = [...new Set(ev.map((e) => e.date.slice(0, 7)))].sort();
    paper.append(...[head(t('r_timeline'), prettyDate(p.from) + ' – ' + prettyDate(p.to)),
      months.length ? months.map((mo) => [h('h3', null, monthName(mo) + ' · ' + t('tl_items', ev.filter((e) => e.date.startsWith(mo)).length)),
        table([t('date'), t('type'), t('title'), t('details')], ev.filter((e) => e.date.startsWith(mo)).sort((x, y) => x.date.localeCompare(y.date)).map((e) => [prettyDate(e.date), e.label, e.title, e.sub || '']))]) : h('p', null, t('no_data')),
      foot].flat(Infinity));
  }
  const wrap = h('div', { class: 'report-wrap' }, h('div', { class: 'report-tools' }, h('button', { class: 'iconbtn', onclick: () => wrap.remove() }, I('back')), h('span', { class: 'hint' }, t('print_hint')),
    xl ? h('button', { class: 'btn ghost', style: 'flex:none;padding:9px 16px;margin-right:8px', onclick: () => exportXlsx(xl) }, I('download'), ' Excel') : null,
    h('button', { class: 'btn gold', style: 'flex:none;padding:9px 16px', onclick: () => { api('logExport', { kind: (xl && xl.title) || kind, format: 'PDF/Print' }).catch(() => {}); try { window.print(); } catch (e) {} if (CFG.demo) toast(lang === 'en' ? 'PDF/Print works in the installed app (blocked in this preview)' : 'PDF/Print ස්ථාපිත app එකේ වැඩ කරයි (මෙම preview එකේ අවහිරයි)', 4000); } }, I('print'), ' ' + t('print_pdf'))), paper);
  document.body.append(wrap);
}


/* v1.6.3 – Excel export. The spreadsheet library is loaded only when someone presses "Excel". */
let XLSX_P = null;
function loadXlsx() {
  if (self.XLSX) return Promise.resolve(self.XLSX);
  if (!XLSX_P) XLSX_P = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = () => ok(self.XLSX); s.onerror = () => { XLSX_P = null; no(new Error('xlsx_load')); }; document.head.append(s); });
  return XLSX_P;
}
async function exportXlsx(x) {
  toast(t('xl_making'), 2500);
  try {
    const X = await loadXlsx();
    const aoa = [[lang === 'en' ? 'Heta Dakma Foundation' : 'හෙට දැක්ම පදනම'], [x.title], [x.period], []];
    (x.pre || []).forEach((r) => aoa.push(r));
    if (x.pre) aoa.push([]);
    const headRow = aoa.length; aoa.push(x.head); x.rows.forEach((r) => aoa.push(r)); if (x.total) aoa.push(x.total);
    aoa.push([]); if (x.note) aoa.push([x.note]);
    aoa.push([t('xl_private') + ' · ' + t('report_generated') + ': ' + prettyDate(today()) + ' · ' + me()]);
    const ws = X.utils.aoa_to_sheet(aoa);
    ws['!cols'] = (x.widths || []).map((w) => ({ wch: w }));
    ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: headRow, c: 0 }, e: { r: headRow + x.rows.length, c: x.head.length - 1 } }) };
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Report');
    X.writeFile(wb, x.file + '.xlsx');
    api('logExport', { kind: x.title, format: 'Excel' }).catch(() => {});
  } catch (e) { toast(t('xl_failed'), 4000); }
}

/* ------------------------------------------------------------------ timeline */
function timelineEvents() {
  const ev = [];
  (D.Registration || []).filter((x) => x.date).forEach((x) => ev.push({ date: x.date, kind: 'decisions', icon: 'shield', color: '#2E7D6B', label: t('registration'), title: x.title, sub: x.org || '', hash: '#/Registration' }));
  D.Tasks.filter((x) => x.status === 'done' && x.completedAt).forEach((x) => ev.push({ date: x.completedAt.slice(0, 10), kind: 'tasks', icon: 'tasks', color: 'var(--green)', label: t('tl_task_done'), title: x.title, sub: x.owner, hash: '#/Tasks/' + x.id }));
  D.Topics.filter((x) => x.decision).forEach((x) => ev.push({ date: (x.decisionDate || x.date || '').slice(0, 10), kind: 'decisions', icon: 'star', color: 'var(--gold-2)', label: t('tl_decision'), title: x.title, sub: x.decision, hash: '#/Topics/' + x.id }));
  D.Meetings.filter((m) => m.date && m.date <= today()).forEach((m) => ev.push({ date: m.date, kind: 'meetings', icon: 'meet', color: 'var(--brand)', label: t('tl_meeting'), title: m.title, sub: m.attendance ? t('attendance') + ': ' + m.attendance : '', hash: '#/Meetings/' + m.id }));
  D.Polls.filter((p) => p.createdAt).forEach((p) => { const v = p.votes || {}, n = Object.keys(v).length; const cnt = (p.options || []).map((_, i) => Object.values(v).filter((x) => Number(x) === i).length); const best = cnt.length ? cnt.indexOf(Math.max(...cnt)) : -1;
    ev.push({ date: p.createdAt.slice(0, 10), kind: 'decisions', icon: 'poll', color: '#7B5CC4', label: t('tl_poll'), title: p.question, sub: n ? (p.options[best] + ' · ' + cnt[best] + '/' + n) : '', hash: '#/Polls/' + p.id }); });
  const fp = feePayments(), byMo = {}; fp.forEach((f) => { (byMo[f.forMonth] = byMo[f.forMonth] || []).push(f); });
  Object.keys(byMo).forEach((mo) => { const l = byMo[mo]; ev.push({ date: mo + '-28' > today() ? today() : mo + '-28', kind: 'finance', icon: 'wallet', color: 'var(--green)', label: t('tl_contrib'), title: monthName(mo) + ' · ' + l.length + ' ' + (lang === 'en' ? 'members' : 'දෙනා'), sub: '+ ' + money(l.reduce((s, f) => s + Number(f.amount || 0), 0)), hash: '#/Fees' }); });
  D.Finance.filter((f) => !f.forMonth).forEach((f) => ev.push({ date: f.date, kind: 'finance', icon: 'money', color: f.type === 'expense' ? 'var(--red)' : 'var(--green)', label: f.type === 'expense' ? t('tl_expense') : t('tl_income'), title: f.description || L('finCat', f.category), sub: (f.type === 'expense' ? '− ' : '+ ') + money(f.amount), hash: '#/Finance/' + f.id }));
  D.Members.filter((m) => m.joinedDate).forEach((m) => ev.push({ date: m.joinedDate, kind: 'members', icon: 'users', color: 'var(--brand-2)', label: t('tl_member'), title: m.name, sub: L('role', m.role), hash: '#/Members/' + m.id }));
  return ev.filter((e) => e.date).sort((a, b) => b.date.localeCompare(a.date));
}
const J_COL = {};
const jKey = (d) => { d = String(d || ''); return d.length === 7 ? d + '-15' : d; };
const jDate = (d) => !d ? '' : String(d).length <= 7 ? monthName(d) : prettyDate(d);
function journeyPublicUrl() { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'journey.html'; }
function viewJourney(allCount) {
  const list = H().Journey.slice().sort((a, b) => jKey(a.date).localeCompare(jKey(b.date)) || String(a.id).localeCompare(String(b.id)));
  const months = [...new Set(list.map((e) => String(e.date).slice(0, 7)))];
  let n = 0;
  const share = h('button', { class: 'pill-btn', onclick: async () => { try { await navigator.clipboard.writeText(journeyPublicUrl()); toast(t('j_copied'), 3500); } catch (e) { prompt('', journeyPublicUrl()); } } }, I('share'), ' ' + t('j_share'));
  return h('div', null,
    h('div', { class: 'block', style: 'margin-bottom:12px' }, h('div', { class: 'meta', style: 'font-size:13px;line-height:1.6' }, t('j_intro')),
      h('div', { class: 'row', style: 'margin-top:10px;gap:8px;flex-wrap:wrap' }, share, h('button', { class: 'pill-btn', onclick: () => openForm('Journey', { date: today(), category: 'decision', public: 'yes' }) }, I('plus'), ' ' + t('j_add')))),
    list.length ? months.map((mo) => h('div', { class: 'tl-month' }, h('div', { class: 'tl-mh' }, h('b', null, monthName(mo))),
      h('div', { class: 'tl' }, list.filter((e) => String(e.date).startsWith(mo)).map((e) => { n++; const col = 'var(--brand-2)', next = e.category === 'upcoming';
        return h('div', { class: 'tl-item', onclick: () => openForm('Journey', e) }, h('span', { class: 'tl-dot', style: (next ? 'background:var(--bg);border:1.5px dashed var(--gold);color:var(--gold-2)' : 'background:var(--gold-soft);color:var(--brand)') + ';font-family:\'Noto Serif\',serif;font-weight:600;font-size:13px;display:flex;align-items:center;justify-content:center' }, String(n).padStart(2, '0')),
          h('div', { class: 'tl-card' },
            h('div', { class: 'tl-top' }, h('span', { class: 'tl-lbl', style: 'color:' + col }, L('jCat', e.category)), h('span', { class: 'tl-date' }, jDate(e.date))),
            h('div', { class: 't', style: 'font-size:15px' }, e.title),
            e.body ? h('div', { class: 'tl-sub', style: 'max-height:none;font-size:13.5px;color:var(--ink);line-height:1.65;margin-top:4px' }, e.body) : null,
            e.why ? h('div', { class: 'tl-sub', style: 'max-height:none;font-size:13px;margin-top:6px;line-height:1.6' }, h('b', null, t('j_why') + ' '), e.why) : null,
            e.result ? h('div', { class: 'tl-sub', style: 'max-height:none;font-size:13px;margin-top:4px;line-height:1.6' }, h('b', null, t('j_result') + ': '), e.result) : null,
            e.public === 'no' ? h('span', { class: 'badge gray', style: 'margin-top:6px;display:inline-block' }, L('jPublic', 'no')) : null)); })))) : emptyBox());
}
function viewTimeline() {
  F.tl = F.tl || 'journey';
  const all = timelineEvents(), list = F.tl === 'all' ? all : all.filter((e) => e.kind === F.tl);
  const months = [...new Set(list.map((e) => e.date.slice(0, 7)))];
  const cnt = (k) => all.filter((e) => e.kind === k).length;
  return h('div', null, h('div', { class: 'pagehead' }, h('h1', null, t('timeline')), h('button', { class: 'pill-btn', onclick: () => openReport('timeline', { from: (all[all.length - 1] || {}).date || today(), to: today() }) }, I('print'), 'PDF')),
    chips('tl', [['journey', t('tl_journey'), H().Journey.length], ['all', t('tl_activity'), all.length], ['tasks', t('tasks'), cnt('tasks')], ['decisions', t('decisions'), cnt('decisions')], ['meetings', t('meetings'), cnt('meetings')], ['finance', t('finance'), cnt('finance')]]),
    F.tl === 'journey' ? viewJourney() : months.length ? months.map((mo) => { const items = list.filter((e) => e.date.startsWith(mo));
      return h('div', { class: 'tl-month' }, h('div', { class: 'tl-mh' }, h('b', null, monthName(mo)), h('span', null, t('tl_items', items.length))),
        h('div', { class: 'tl' }, items.map((e) => h('div', { class: 'tl-item', onclick: () => go(e.hash) }, h('span', { class: 'tl-dot', style: 'background:' + e.color }, I(e.icon)),
          h('div', { class: 'tl-card' }, h('div', { class: 'tl-top' }, h('span', { class: 'tl-lbl', style: 'color:' + e.color }, e.label), h('span', { class: 'tl-date' }, prettyDate(e.date))),
            h('div', { class: 't' }, e.title), e.sub ? h('div', { class: 'tl-sub' }, e.sub) : null))))); }) : emptyBox());
}

/* ------------------------------------------------------------------ AI meeting report */
let AI = null;
function aiReset(mid) { AI = { mid, transcript: '', notes: '', images: [], audio: null, step: 'input', progress: 0, draft: null, selD: [], selT: [] }; }
function cleanTranscript(name, text) {
  if (/\.json$/i.test(name)) {
    try { const j = JSON.parse(text); const pick = (o) => typeof o === 'string' ? o : Array.isArray(o) ? o.map(pick).join('\n') : (o && (o.text || o.transcript)) ? (typeof (o.text || o.transcript) === 'string' ? (o.speaker ? o.speaker + ': ' : '') + (o.text || o.transcript) : pick(o.text || o.transcript)) : (o && (o.segments || o.results || o.utterances)) ? pick(o.segments || o.results || o.utterances) : '';
      const out = pick(j); if (out.trim()) return out; } catch (e) {}
  }
  if (/\.(srt|vtt)$/i.test(name)) return text.split(/\r?\n/).filter((l) => l.trim() && !/^\d+$/.test(l.trim()) && !/-->/.test(l) && !/^WEBVTT/.test(l)).join('\n');
  return text;
}
const AUDIO_MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', oga: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac', amr: 'audio/amr', webm: 'audio/webm', '3gp': 'audio/3gpp' };
function viewAI(mid) {
  const m = findItem('Meetings', mid); if (!m) return emptyBox();
  if (!AI || AI.mid !== mid) aiReset(mid);
  const head = h('div', { class: 'detail-head' }, h('span', { class: 'badge gold' }, t('ai_btn')), h('h1', null, m.title), h('div', { class: 'meta' }, prettyDate(m.date) + (m.time ? ' · ' + m.time : '')), h('div', { class: 'meta', style: 'margin-top:6px' }, t('ai_sub')));
  if (!D.settings.aiOn) return h('div', null, head, h('div', { class: 'empty' }, I('spark'), t('ai_off')));
  if (AI.step === 'working') return h('div', null, head, h('div', { class: 'block', style: 'text-align:center;padding:30px 16px' }, h('div', { class: 'ai-orb' }, I('spark')), h('div', { id: 'aiMsg', style: 'margin-top:14px;font-weight:600;color:var(--ink)' }, AI.audio && AI.progress < 100 ? t('ai_uploading', AI.progress) : t('ai_working')), h('div', { class: 'prog' }, h('i', { id: 'aiBar', style: 'width:' + (AI.audio ? AI.progress : 100) + '%' }))));
  if (AI.step === 'review') return h('div', null, head, aiReview(m));
  // ---- input step
  const ta = h('textarea', { class: 'ai-ta', placeholder: t('ai_paste'), value: AI.transcript, oninput: (e) => { AI.transcript = e.target.value; } });
  const txtIn = h('input', { type: 'file', accept: '.txt,.srt,.vtt,.json,text/plain', style: 'display:none', onchange: async (e) => { const f = e.target.files[0]; if (!f) return; AI.transcript = cleanTranscript(f.name, await f.text()); render(); } });
  const imgIn = h('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none', onchange: async (e) => { for (const f0 of [...e.target.files].slice(0, 12 - AI.images.length)) { const f = await compressImage(f0, 1400); AI.images.push({ name: f.name, mime: f.type || 'image/jpeg', b64: await toB64(f), url: URL.createObjectURL(f) }); } render(); } });
  const audIn = h('input', { type: 'file', accept: 'audio/*,.m4a,.opus,.ogg,.mp3,.wav,.aac,.amr', style: 'display:none', onchange: (e) => { const f = e.target.files[0]; if (!f) return; if (f.size > 50 * 1024 * 1024) { toast(t('ai_audio_big'), 4000); return; } AI.audio = f; render(); } });
  const notes = h('textarea', { placeholder: t('ai_notes_ph'), value: AI.notes, oninput: (e) => { AI.notes = e.target.value; }, style: 'min-height:60px' });
  return h('div', null, head,
    h('div', { class: 'block' }, h('h4', null, h('span', null, I('file', 'h4i'), t('ai_transcript')), h('button', { class: 'linkbtn', onclick: () => txtIn.click() }, t('ai_file_txt'))), ta, txtIn,
      AI.transcript ? h('div', { class: 'meta', style: 'margin-top:6px;color:var(--muted);font-size:12px' }, AI.transcript.length.toLocaleString() + ' chars') : null),
    h('div', { class: 'block' }, h('h4', null, h('span', null, I('image', 'h4i'), t('ai_photos')), h('span', { class: 'meta' }, AI.images.length + '/12')), h('div', { class: 'meta', style: 'margin:-4px 0 10px;font-size:12px;color:var(--muted)' }, t('ai_photos_help')),
      h('div', { class: 'files' }, AI.images.map((im, i) => h('div', { class: 'file' }, h('img', { src: im.url, alt: '' }), h('button', { class: 'xbtn', onclick: () => { AI.images.splice(i, 1); render(); } }, '✕'))),
        AI.images.length < 12 ? h('div', { class: 'file add', onclick: () => imgIn.click() }, I('image'), t('ai_add_photos')) : null), imgIn),
    h('div', { class: 'block' }, h('h4', null, h('span', null, I('mic', 'h4i'), t('ai_audio'))), h('div', { class: 'meta', style: 'margin:-4px 0 10px;font-size:12px;color:var(--muted)' }, t('ai_audio_help')),
      AI.audio ? h('div', { class: 'audio-chip' }, I('mic'), h('span', { class: 'grow' }, AI.audio.name + ' · ' + (AI.audio.size / 1048576).toFixed(1) + 'MB'), h('button', { class: 'linkbtn', style: 'color:var(--red)', onclick: () => { AI.audio = null; render(); } }, t('ai_remove')))
        : h('button', { class: 'btn ghost', style: 'width:100%', onclick: () => audIn.click() }, I('mic'), t('ai_pick_audio')), audIn),
    h('div', { class: 'block' }, h('h4', null, t('ai_notes')), notes),
    h('div', { class: 'meta', style: 'font-size:11.5px;color:var(--muted);margin:0 4px 10px' }, I('info', 'h4i'), t('ai_privacy')),
    h('button', { class: 'btn gold', style: 'width:100%;padding:15px;font-size:16px', onclick: () => aiRun(m) }, I('spark'), t('ai_generate')));
}
/* Streams an audio file/blob to Gemini's Files API through the backend, in 4 MB pieces. */
async function uploadAudio(f, onProg) {
  const name = f.name || 'voice-note.wav', ext = (name.split('.').pop() || '').toLowerCase(), mime = (f.type && f.type !== 'application/octet-stream' ? f.type.split(';')[0] : AUDIO_MIME[ext]) || 'audio/mpeg';
  const st = await api('aiAudioStart', { size: f.size, mime, name });
  const CH = 4 * 1024 * 1024; let out = null;
  for (let off = 0; off < f.size; off += CH) {
    const last = off + CH >= f.size;
    const r = await api('aiAudioChunk', { sessionId: st.sessionId, offset: off, last, base64: await toB64(f.slice(off, Math.min(off + CH, f.size))) });
    if (onProg) onProg(Math.min(100, Math.round(((off + CH) / f.size) * 100)));
    if (last) out = r;
  }
  return out;
}
async function aiRun(m) {
  if (!AI.transcript.trim() && !AI.images.length && !AI.audio) { toast(t('ai_need_input')); return; }
  AI.step = 'working'; AI.progress = 0; render();
  const upd = () => { const msg = document.getElementById('aiMsg'), bar = document.getElementById('aiBar'); if (msg) msg.textContent = AI.progress < 100 ? t('ai_uploading', AI.progress) : t('ai_working'); if (bar) bar.style.width = AI.progress + '%'; };
  try {
    let audio = null;
    if (AI.audio) {
      audio = await uploadAudio(AI.audio, (p) => { AI.progress = p; upd(); });
    }
    AI.progress = 100; upd();
    const draft = await api('aiMinutes', { meetingId: m.id, transcript: AI.transcript, notes: AI.notes, images: AI.images.map((x) => ({ mime: x.mime, base64: x.b64 })), audio });
    draft.decisions = draft.decisions || []; draft.tasks = draft.tasks || []; draft.attendees = draft.attendees || []; draft.openQuestions = draft.openQuestions || [];
    AI.draft = draft; AI.selD = draft.decisions.map(() => true); AI.selT = draft.tasks.map(() => true); AI.step = 'review';
  } catch (e) { toast(errMsg(e), 5000); AI.step = 'input'; }
  render();
}
function aiReview(m) {
  const d = AI.draft, ppl = people();
  const dl = h('datalist', { id: 'ai_people' }, ppl.map((p) => h('option', { value: p })));
  const att = h('input', { type: 'number', value: d.attendance || '', oninput: (e) => { d.attendance = e.target.value; } });
  const mins = h('textarea', { class: 'ai-ta', style: 'min-height:340px', value: d.minutes || '', oninput: (e) => { d.minutes = e.target.value; } });
  const save2 = async (btn) => {
    btn.disabled = true; btn.textContent = t('loading');
    try {
      const r = await api('aiApply', { meetingId: m.id, minutes: d.minutes, attendance: d.attendance, decisions: d.decisions.filter((_, i) => AI.selD[i]), tasks: d.tasks.filter((_, i) => AI.selT[i]) });
      upsert('Meetings', r.meeting); r.Topics.forEach((x) => upsert('Topics', x)); r.Tasks.forEach((x) => upsert('Tasks', x));
      const mid = m.id; AI = null; toast(t('ai_applied'), 3500); go('#/Meetings/' + mid);
    } catch (e) { toast(errMsg(e)); btn.disabled = false; btn.textContent = t('ai_apply'); }
  };
  const applyBtn = h('button', { class: 'btn primary', onclick: (e) => save2(e.currentTarget) }, t('ai_apply'));
  return h('div', null, dl,
    h('div', { class: 'block', style: 'border-left:4px solid var(--gold)' }, h('h4', null, t('ai_review')), h('div', { class: 'meta', style: 'margin:-4px 0 8px;color:var(--muted)' }, t('ai_review_help')), h('div', { class: 'txt' }, d.summary || '')),
    d.openQuestions.length ? h('div', { class: 'block', style: 'background:var(--amber-soft)' }, h('h4', { style: 'color:var(--amber)' }, h('span', null, I('alert', 'h4i'), t('ai_check'))), d.openQuestions.map((q) => h('div', { class: 'txt', style: 'margin-bottom:4px' }, '• ' + q))) : null,
    h('div', { class: 'block' }, h('div', { class: 'field' }, h('label', null, t('attendance')), att), d.attendees.length ? h('div', null, h('label', { style: 'font-size:12.5px;color:var(--muted);font-weight:600' }, t('ai_attendees')), h('div', { class: 'meta', style: 'margin-top:6px;gap:6px' }, d.attendees.map((n) => h('span', { class: 'badge' }, n)))) : null),
    h('div', { class: 'block' }, h('h4', null, t('minutes')), mins),
    h('div', { class: 'block' }, h('h4', null, t('decisions') + ' (' + d.decisions.length + ')'), d.decisions.length ? d.decisions.map((x, i) => h('div', { class: 'ai-item' + (AI.selD[i] ? '' : ' off') },
      h('div', { class: 'check' + (AI.selD[i] ? ' on' : ''), onclick: (e) => { AI.selD[i] = !AI.selD[i]; e.currentTarget.classList.toggle('on'); e.currentTarget.parentNode.classList.toggle('off'); } }),
      h('div', { class: 'grow' }, h('input', { value: x.title, oninput: (e) => { x.title = e.target.value; } }), h('textarea', { value: x.decision, oninput: (e) => { x.decision = e.target.value; } })))) : h('div', { class: 'meta' }, t('empty'))),
    h('div', { class: 'block' }, h('h4', null, t('tasks') + ' (' + d.tasks.length + ')'), d.tasks.length ? d.tasks.map((x, i) => h('div', { class: 'ai-item' + (AI.selT[i] ? '' : ' off') },
      h('div', { class: 'check' + (AI.selT[i] ? ' on' : ''), onclick: (e) => { AI.selT[i] = !AI.selT[i]; e.currentTarget.classList.toggle('on'); e.currentTarget.parentNode.classList.toggle('off'); } }),
      h('div', { class: 'grow' }, h('input', { value: x.title, oninput: (e) => { x.title = e.target.value; } }),
        h('div', { class: 'two' }, h('input', { value: x.owner || '', list: 'ai_people', placeholder: t('owner'), oninput: (e) => { x.owner = e.target.value; } }), h('input', { type: 'date', value: x.dueDate || '', oninput: (e) => { x.dueDate = e.target.value; } }))))) : h('div', { class: 'meta' }, t('empty'))),
    h('div', { class: 'actions', style: 'position:sticky;bottom:calc(84px + var(--safe-b));background:var(--bg);padding:8px 0' }, h('button', { class: 'btn ghost', onclick: () => { AI.step = 'input'; render(); } }, t('ai_again')), applyBtn));
}




/* ------------------------------------------------------------------ society history & knowledge (v1.4) */
const H = () => ({ Projects: D.Projects || [], Registration: D.Registration || [], Officers: D.Officers || [], Contacts: D.Contacts || [], Ideas: D.Ideas || [], Pages: D.Pages || [], Journey: D.Journey || [] });
const kv = (rows) => h('div', { class: 'kv', style: 'margin-top:0' }, rows.filter(([, v]) => v).map(([k, v]) => h('div', null, h('small', null, k), h('b', null, v))));
const para = (title, text) => text ? h('div', { class: 'block' }, h('h4', null, title), h('div', { class: 'pre' }, text)) : null;
function infoSheet(type, x, head, body) {
  openSheet([h('h3', null, head), ...body.filter(Boolean), h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: closeSheet }, t('close')), h('button', { class: 'btn primary', onclick: () => { closeSheet(); setTimeout(() => openForm(type, x), 60); } }, t('edit')))]);
}
const PSTAT_C = { idea: 'gray', planned: '', active: 'gold', postponed: 'red', done: 'green', cancelled: 'gray' };
function projectCard(p) {
  return h('div', { class: 'card', onclick: () => projectSheet(p) }, h('div', { class: 'row' }, h('div', { class: 'grow' },
    h('div', { class: 't' }, p.title), h('div', { class: 'meta' }, [L('projCat', p.category), p.owner, p.targetDate ? prettyDate(p.targetDate) : ''].filter(Boolean).join(' · ')),
    p.description ? h('div', { class: 'meta clamp', style: 'margin-top:4px' }, p.description) : null),
    h('div', { style: 'text-align:right' }, h('span', { class: 'badge ' + (PSTAT_C[p.status] || 'gray') }, L('projStatus', p.status)), p.budget ? h('div', { class: 'meta', style: 'margin-top:6px;font-weight:700' }, money(p.budget)) : null)));
}
function projectSheet(p) {
  const tasks = D.Tasks.filter((x) => (x.details || '').includes(p.title) || (x.details || '').includes(p.id));
  infoSheet('Projects', p, p.title, [kv([[t('status'), L('projStatus', p.status)], [t('category'), L('projCat', p.category)], [t('budget'), p.budget ? money(p.budget) : ''], [t('owner'), p.owner], [t('start_date'), p.startDate ? prettyDate(p.startDate) : ''], [t('target_date'), p.targetDate ? prettyDate(p.targetDate) : '']]),
    para(t('description'), p.description), para(t('why'), p.why), para(t('notes'), p.notes), tasks.length ? h('div', { class: 'block' }, h('h4', null, t('tasks')), tasks.map(taskCard)) : null]);
}
function viewProjects() {
  const all = H().Projects, f = F.proj || 'all';
  const order = ['active', 'planned', 'postponed', 'idea', 'done', 'cancelled'];
  const list = (f === 'all' ? all : all.filter((p) => p.status === f)).slice().sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const total = all.filter((p) => ['active', 'planned'].includes(p.status)).reduce((s, p) => s + Number(p.budget || 0), 0);
  return h('div', null, pageHead(t('projects'), 'Projects'),
    h('div', { class: 'tboard' }, h('div', { class: 'tstats', style: 'grid-template-columns:repeat(4,1fr)' }, ['active', 'planned', 'postponed', 'done'].map((s) => h('button', { class: 'tstat' + (f === s ? ' on' : ''), onclick: () => { F.proj = f === s ? 'all' : s; render(); } }, h('b', null, all.filter((p) => p.status === s).length), h('span', null, L('projStatus', s))))),
      total ? h('div', { class: 'tsub' }, t('planned_budget') + ': ' + money(total)) : null),
    chips('proj', [['all', t('f_all'), all.length]].concat(order.map((s) => [s, L('projStatus', s), all.filter((p) => p.status === s).length]).filter((x) => x[2]))),
    list.length ? list.map(projectCard) : emptyBox(),
    (() => { const open = H().Ideas.filter((i) => !['used', 'dropped'].includes(i.status)).length; return open ? h('button', { class: 'card', style: 'width:100%;text-align:left;display:flex;align-items:center;gap:12px;margin-top:6px;background:var(--gold-soft);border-color:rgba(210,163,58,.45)', onclick: () => go('#/Ideas') },
      h('span', { class: 'avatar', style: 'background:#fff;color:var(--gold-2)' }, I('bulb')), h('div', { class: 'grow' }, h('div', { class: 't' }, t('ideas_more', open)), h('div', { class: 'meta' }, t('ideas_more_d')))) : null; })());
}
const RSTAT = { done: ['var(--green)', 'check'], pending: ['var(--gold-2)', 'clock'], blocked: ['var(--red)', 'alert'], info: ['var(--brand)', 'info'] };
function regCard(x) { return h('div', { class: 'card', onclick: () => regSheet(x) }, h('div', { class: 't' }, x.title), h('div', { class: 'meta' }, prettyDate(x.date) + (x.org ? ' · ' + x.org : ''))); }
function regSheet(x) { infoSheet('Registration', x, x.title, [kv([[t('date'), prettyDate(x.date)], [t('org'), x.org], [t('status'), L('regStatus', x.status)]]), para(t('details'), x.details), para(t('why'), x.why), para(t('next_action'), x.nextAction)]); }
function viewRegistration() {
  const list = H().Registration.slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const last = list[list.length - 1], next = list.slice().reverse().find((x) => x.nextAction);
  return h('div', null, pageHead(t('registration'), 'Registration'),
    last ? h('div', { class: 'money-hero' }, h('small', null, t('reg_now')), h('div', { style: 'font-size:17px;font-weight:700;margin:4px 0 8px' }, last.title), h('small', null, prettyDate(last.date) + (last.org ? ' · ' + last.org : '')),
      next ? h('div', { style: 'margin-top:12px;background:rgba(255,255,255,.1);border-radius:12px;padding:10px 12px;font-size:13px' }, h('b', null, t('next_action') + ': '), next.nextAction) : null) : null,
    list.length ? h('div', { class: 'stepper' }, list.map((x) => { const [c, ic] = RSTAT[x.status] || RSTAT.info;
      return h('div', { class: 'step', onclick: () => regSheet(x) }, h('span', { class: 'dot', style: 'background:' + c }, I(ic)), h('div', { class: 'grow' }, h('div', { class: 'meta' }, prettyDate(x.date) + (x.org ? ' · ' + x.org : '')), h('div', { class: 't' }, x.title), x.details ? h('div', { class: 'meta clamp' }, x.details) : null)); })) : emptyBox());
}
function officerCard(o) { return h('div', { class: 'card', onclick: () => infoSheet('Officers', o, o.name, [kv([[t('position'), L('position', o.position)], [t('from_date'), prettyDate(o.fromDate)], [t('to_date'), o.toDate ? prettyDate(o.toDate) : t('to_now')], [t('appointed_at'), o.meetingRef]]), para(t('notes'), o.notes)]) },
  h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'avatar' }, initials(o.name)), h('div', { class: 'grow' }, h('div', { class: 't' }, o.name), h('div', { class: 'meta' }, L('position', o.position))))); }
function viewOfficers() {
  const all = H().Officers, periods = {};
  all.forEach((o) => { (periods[o.fromDate] = periods[o.fromDate] || []).push(o); });
  const posOrder = Object.keys(LABELS.position);
  const keys = Object.keys(periods).sort().reverse();
  return h('div', null, pageHead(t('officers'), 'Officers'), keys.length ? keys.map((k, i) => { const l = periods[k].sort((a, b) => posOrder.indexOf(a.position) - posOrder.indexOf(b.position)); const ref = l.find((o) => o.meetingRef);
    return [h('h2', { class: 'sec' }, (i === 0 ? t('current_board') : t('board_from')) + ' · ' + prettyDate(k), ref ? h('span', { class: 'meta' }, ref.meetingRef) : null), h('div', { class: 'board' + (i === 0 ? ' now' : '') }, l.map((o) => h('div', { class: 'bm', onclick: () => infoSheet('Officers', o, o.name, [kv([[t('position'), L('position', o.position)], [t('from_date'), prettyDate(o.fromDate)], [t('to_date'), o.toDate ? prettyDate(o.toDate) : t('to_now')], [t('appointed_at'), o.meetingRef]]), para(t('notes'), o.notes)]) },
      h('span', { class: 'avatar' }, initials(o.name)), h('div', null, h('b', null, o.name), h('small', null, L('position', o.position))))))]; }) : emptyBox());
}
function contactCard(c) { return h('div', { class: 'card', onclick: () => contactSheet(c) }, h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'avatar', style: 'background:var(--soft);color:var(--brand)' }, I('phone')), h('div', { class: 'grow' }, h('div', { class: 't' }, c.name), h('div', { class: 'meta' }, [c.role, c.org].filter(Boolean).join(' · '))))); }
function contactSheet(c) { const tel = (c.phone || '').replace(/[^0-9+]/g, ''), wa = tel.replace(/^0/, '94').replace(/^\+/, '');
  infoSheet('Contacts', c, c.name, [kv([[t('org'), c.org], [t('position'), c.role], [t('phone'), c.phone], [t('email'), c.email], [t('last_contact'), c.lastContact ? prettyDate(c.lastContact) : '']]),
    tel ? h('div', { class: 'two', style: 'margin:8px 0' }, h('a', { class: 'btn ghost', href: 'tel:' + tel, style: 'text-align:center' }, t('call')), h('a', { class: 'btn ghost', href: 'https://wa.me/' + wa, target: '_blank', rel: 'noopener', style: 'text-align:center' }, 'WhatsApp')) : null,
    para(t('stance'), c.stance), para(t('notes'), c.notes)]); }
function viewContacts() {
  const all = H().Contacts, orgs = {};
  all.forEach((c) => { (orgs[c.org || '—'] = orgs[c.org || '—'] || []).push(c); });
  return h('div', null, pageHead(t('contacts'), 'Contacts'), all.length ? Object.keys(orgs).sort().map((o) => [h('h2', { class: 'sec' }, o, h('span', { class: 'meta' }, orgs[o].length)), orgs[o].map(contactCard)]) : emptyBox());
}
const ISTAT_C = { new: '', shortlisted: 'gold', used: 'green', dropped: 'gray' };
function ideaToProject(x) {
  closeSheet();
  setTimeout(() => openForm('Projects', { title: x.title, category: x.category, status: 'planned', budget: x.estCost || '', description: x.details || '', notes: (x.proposedBy ? t('proposed_by') + ': ' + x.proposedBy + (x.date ? ' (' + x.date + ')' : '') : ''), _fromIdea: x.id }), 60);
}
function ideaSheet(x) {
  const canPromote = !['used', 'dropped'].includes(x.status);
  openSheet([h('h3', null, x.title), kv([[t('category'), L('projCat', x.category)], [t('status'), L('ideaStatus', x.status)], [t('proposed_by'), x.proposedBy], [t('date'), x.date ? prettyDate(x.date) : ''], [t('budget'), x.estCost ? money(x.estCost) : '']]), para(t('details'), x.details),
    canPromote ? h('button', { class: 'btn gold', style: 'width:100%;margin-top:14px', onclick: () => ideaToProject(x) }, I('flag'), ' ' + t('idea_to_project')) : null,
    h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: closeSheet }, t('close')), h('button', { class: 'btn primary', onclick: () => { closeSheet(); setTimeout(() => openForm('Ideas', x), 60); } }, t('edit')))].filter(Boolean));
}
function ideaCard(x) { return h('div', { class: 'card', onclick: () => ideaSheet(x) },
  h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't' }, x.title), x.details ? h('div', { class: 'meta clamp' }, x.details) : null), h('span', { class: 'badge ' + (ISTAT_C[x.status] || 'gray') }, L('ideaStatus', x.status)))); }
function viewIdeas() {
  const all = H().Ideas, f = F.idea || 'all';
  const list = (f === 'all' ? all : all.filter((x) => x.category === f));
  const cats = Object.keys(LABELS.projCat).filter((c) => all.some((x) => x.category === c));
  return h('div', null, pageHead(t('ideas'), 'Ideas'), chips('idea', [['all', t('f_all'), all.length]].concat(cats.map((c) => [c, L('projCat', c), all.filter((x) => x.category === c).length]))), list.length ? list.map(ideaCard) : emptyBox());
}
/* "Our story" – a long page loaded on demand (not part of the start-up data) */
const PAGE_CACHE = {};
let STORY = null;
function viewStory(key = 'story', titleKey = 'story') {
  STORY = PAGE_CACHE[key] || null;
  const meta = H().Pages.find((p) => p.key === key);
  const wrap = h('div', null, pageHead(t(titleKey), null));
  if (!meta) return h('div', null, wrap, emptyBox(), h('button', { class: 'btn primary', style: 'width:100%', onclick: () => storyEdit({ key, title: t(titleKey), body: '' }) }, t('edit')));
  if (!STORY || STORY.updatedAt !== meta.updatedAt) {
    const box = h('div', { class: 'skel' }); api('getPage', { key }).then((p) => { PAGE_CACHE[key] = p; render(); }).catch((e) => toast(errMsg(e)));
    return h('div', null, wrap, box);
  }
  const paras = String(STORY.body || '').split(key === 'constitution' ? /\n+/ : /\n{2,}/).filter((p) => !/^# /.test(p));
  return h('div', null, wrap,
    h('div', { class: 'paper story' }, paras.map((p) => /^#{1,3} /.test(p) ? h('h3', null, p.replace(/^#+ /, '')) : h('p', null, p))),
    h('div', { class: 'vactions' }, h('button', { class: 'btn gold vcopy', onclick: async () => toast((await copyText(STORY.body)) ? t('vn_copied') : t('vn_copy_fail')) }, I('copy'), ' ' + t('vn_copy')),
      h('button', { class: 'btn ghost', onclick: () => storyEdit(STORY) }, t('edit'))),
    h('div', { class: 'meta', style: 'margin:8px 4px;font-size:12px' }, t('updated') + ': ' + (STORY.updatedAt || '').slice(0, 10) + (STORY.updatedBy ? ' · ' + STORY.updatedBy : '')));
}
function storyEdit(p) {
  const ta = h('textarea', { class: 'ai-ta', style: 'height:60vh' }); ta.value = p.body || '';
  const btn = h('button', { class: 'btn primary', onclick: async () => { btn.disabled = true; try { const m = await api('savePage', { key: p.key, title: p.title, body: ta.value }); D.Pages = H().Pages.filter((x) => x.key !== p.key).concat([m]); STORY = PAGE_CACHE[p.key] = Object.assign({}, m, { body: ta.value, updatedBy: D.me.name }); cache(); closeSheet(); render(); toast(t('saved')); } catch (e) { toast(errMsg(e)); btn.disabled = false; } } }, t('save'));
  openSheet([h('h3', null, t('edit') + ' · ' + t('story')), ta, h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: closeSheet }, t('cancel')), btn)]);
}
/* ---- Confidential member register (NIC, birthday, address, police & GN reports)
   Loaded only for chair / vice chair / secretary, kept in memory only (never saved on the phone), cleared when you leave. */
let PRIV = null;
function policeState(p) {
  if (!p || !p.policeDate) return { k: 'none', label: t('pol_none'), cls: 'gray' };
  const months = 6, d = new Date(p.policeDate + 'T00:00:00'); if (isNaN(d)) return { k: 'none', label: t('pol_none'), cls: 'gray' };
  const exp = new Date(d); exp.setMonth(exp.getMonth() + months);
  const days = Math.round((exp - new Date(today() + 'T00:00:00')) / 86400000), es = exp.getFullYear() + '-' + String(exp.getMonth() + 1).padStart(2, '0') + '-' + String(exp.getDate()).padStart(2, '0');
  if (days < 0) return { k: 'expired', label: t('pol_expired', prettyDate(es)), cls: 'red', exp: es };
  if (days <= 30) return { k: 'soon', label: t('pol_soon', days), cls: 'gold', exp: es };
  return { k: 'valid', label: t('pol_valid', prettyDate(es)), cls: 'green', exp: es };
}
const maskNic = (n) => n ? '•••• ' + String(n).slice(-4) : '—';
function viewRegister() {
  if (!D.canPrivate) return h('div', { class: 'empty' }, I('lock'), t('no_access'));
  if (!PRIV) { api('getPrivate', {}).then((r) => { PRIV = { rows: r, shown: {} }; render(); }).catch((e) => { toast(errMsg(e)); go('#/menu'); }); return h('div', null, pageHead(t('register'), null), h('div', { class: 'skel' }), h('div', { class: 'skel' })); }
  const byId = {}; PRIV.rows.forEach((p) => { byId[p.memberId] = p; });
  const roleOrder = Object.keys(LABELS.role);
  const mem = D.Members.slice().sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role) || a.name.localeCompare(b.name));
  const f = F.reg || 'all', st = (m) => policeState(byId[m.id]).k;
  const cnt = (k) => mem.filter((m) => st(m) === k).length;
  const list = f === 'all' ? mem : mem.filter((m) => st(m) === f);
  return h('div', null, pageHead(t('register'), null),
    h('div', { class: 'privnote' }, I('lock'), h('span', null, t('register_note'))),
    h('div', { class: 'tboard' }, h('div', { class: 'tstats', style: 'grid-template-columns:repeat(4,1fr)' }, [['valid', 'st-done'], ['soon', 'st-open'], ['expired', 'st-late'], ['none', '']].map(([k, c]) => h('button', { class: 'tstat ' + c + (f === k ? ' on' : ''), onclick: () => { F.reg = f === k ? 'all' : k; render(); } }, h('b', null, cnt(k)), h('span', null, t('pol_' + k + '_s'))))),
      h('div', { class: 'tsub' }, t('pol_rule'))),
    list.map((m) => { const p = byId[m.id] || {}, ps = policeState(p), show = PRIV.shown[m.id];
      return h('div', { class: 'card' }, h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'avatar' }, initials(m.name)),
        h('div', { class: 'grow' }, h('div', { class: 't' }, m.name), h('div', { class: 'meta' }, L('role', m.role) + ' · NIC ' + (show ? (p.nic || '—') : maskNic(p.nic)))),
        h('button', { class: 'iconbtn dark', 'aria-label': t('show'), onclick: () => { PRIV.shown[m.id] = !show; render(); } }, I('eye')),
        h('button', { class: 'iconbtn dark', 'aria-label': t('edit'), onclick: () => privForm(m, p) }, I('edit'))),
        show ? kv([[t('dob'), p.dob ? prettyDate(p.dob) : ''], [t('address'), p.address], [t('police_date'), p.policeDate ? prettyDate(p.policeDate) : ''], [t('police_station'), p.policeStation], [t('police_ref'), p.policeRef], [t('gn_date'), p.gnDate ? prettyDate(p.gnDate) : ''], [t('gn_division'), p.gnDivision], [t('notes'), p.notes]]) : null,
        h('div', { style: 'margin-top:8px' }, h('span', { class: 'badge ' + ps.cls }, I('shield'), ' ' + ps.label))); }));
}
function privForm(m, p) {
  const fields = [['nic', t('nic'), 'text'], ['dob', t('dob'), 'date'], ['address', t('address'), 'area'], ['policeDate', t('police_date'), 'date'], ['policeStation', t('police_station'), 'text'], ['policeRef', t('police_ref'), 'text'], ['gnDate', t('gn_date'), 'date'], ['gnDivision', t('gn_division'), 'text'], ['notes', t('notes'), 'area']];
  const ins = {};
  const body = fields.map(([k, l, kind]) => { const i = kind === 'area' ? h('textarea', { style: 'min-height:60px' }) : h('input', { type: kind, autocomplete: 'off' }); i.value = p[k] || ''; ins[k] = i; return h('div', { class: 'field' }, h('label', null, l), i); });
  const btn = h('button', { class: 'btn primary', onclick: async () => { btn.disabled = true; const item = { memberId: m.id, name: m.name }; for (const k in ins) item[k] = ins[k].value.trim();
    try { const r = await api('savePrivate', { item }); PRIV.rows = PRIV.rows.filter((x) => x.memberId !== m.id).concat([r]); closeSheet(); render(); toast(t('saved')); } catch (e) { toast(errMsg(e)); btn.disabled = false; } } }, t('save'));
  openSheet([h('h3', null, I('lock'), ' ' + m.name), ...body, h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: closeSheet }, t('cancel')), btn)]);
}

/* ------------------------------------------------------------------ voice notes */
/* Records straight from the phone's mic as 16 kHz mono WAV (a format Gemini always accepts), then asks Gemini for
   a summary / decisions / transcript in Sinhala or English, ready to copy and paste anywhere. */
const VKEY = 'hd_voice_hist';
let VN = null;
const vnInit = () => { if (!VN) VN = { step: 'idle', mode: ls.get('hd_vmode') || 'decisions', outLang: ls.get('hd_vout') || 'si', speechLang: ls.get('hd_vin') || 'mix', secs: 0, level: 0 }; return VN; };
const vHist = () => { try { return JSON.parse(ls.get(VKEY) || '[]'); } catch (e) { return []; } };
const VOUT = {
  si: { dec: 'ගත් තීරණ', tasks: 'ඉදිරි කාර්ය', points: 'ප්‍රධාන කරුණු', sum: 'සාරාංශය', tr: 'කියූ දේ (පිටපත)', unclear: 'තහවුරු කරගත යුතු', by: 'භාරකරු', due: 'අවසන් දිනය', org: 'හෙට දැක්ම පදනම' },
  en: { dec: 'Decisions', tasks: 'Action items', points: 'Key points', sum: 'Summary', tr: 'Transcript', unclear: 'To confirm', by: 'Owner', due: 'Due', org: 'Heta Dakma Foundation' },
};
function voiceText(r, mode, ol) {
  const o = VOUT[ol] || VOUT.si, L = [], d = new Date();
  const ds = ol === 'en' ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : prettyDate(today());
  L.push('*' + o.org + ' – ' + (r.title || o.sum) + '*', ds, '');
  const dec = (r.decisions || []).filter((x) => x.decision), tk = (r.tasks || []).filter((x) => x.title), pts = (r.points || []).filter(Boolean);
  const decBlock = () => { if (dec.length) { L.push('*' + o.dec + '*'); dec.forEach((x, i) => L.push((i + 1) + '. ' + (x.title ? x.title + ': ' : '') + x.decision)); L.push(''); } };
  const taskBlock = () => { if (tk.length) { L.push('*' + o.tasks + '*'); tk.forEach((x) => L.push('• ' + x.title + (x.owner ? ' – ' + x.owner : '') + (x.dueDate ? ' (' + o.due + ': ' + x.dueDate + ')' : ''))); L.push(''); } };
  if (mode === 'transcript') { L.push(String(r.transcript || '').trim(), ''); }
  else if (mode === 'summary') { if (r.summary) L.push(r.summary, ''); if (pts.length) { L.push('*' + o.points + '*'); pts.forEach((p) => L.push('• ' + p)); L.push(''); } decBlock(); taskBlock(); }
  else { decBlock(); taskBlock(); if (!dec.length && !tk.length) { if (r.summary) L.push(r.summary, ''); pts.forEach((p) => L.push('• ' + p)); if (pts.length) L.push(''); } }
  if ((r.unclear || []).length) { L.push('_' + o.unclear + ': ' + r.unclear.join(' · ') + '_'); }
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
async function copyText(s) {
  try { await navigator.clipboard.writeText(s); return true; } catch (e) {
    try { const ta = h('textarea', { style: 'position:fixed;top:-1000px;opacity:0' }); ta.value = s; document.body.append(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch (e2) { return false; }
  }
}
function wavEncode(chunks, rate) {
  let n = 0; chunks.forEach((c) => { n += c.length; });
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  let o = 44; chunks.forEach((c) => { for (let i = 0; i < c.length; i++, o += 2) { const s = Math.max(-1, Math.min(1, c[i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); } });
  return new Blob([buf], { type: 'audio/wav' });
}
const VMAX = 15 * 60;
async function vnStart() {
  const V = vnInit(); V.chunks = []; V.secs = 0; V.result = null; V.text = ''; V.blob = null; if (V.url) { URL.revokeObjectURL(V.url); V.url = null; }
  const RATE = 16000;
  try {
    V.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const AC = window.AudioContext || window.webkitAudioContext; V.ctx = new AC();
    const src = V.ctx.createMediaStreamSource(V.stream), proc = V.ctx.createScriptProcessor(4096, 1, 1), ratio = V.ctx.sampleRate / RATE;
    proc.onaudioprocess = (e) => {
      if (V.paused) return;
      const x = e.inputBuffer.getChannelData(0), out = new Float32Array(Math.floor(x.length / ratio)); let sum = 0;
      for (let i = 0; i < out.length; i++) { const a = Math.floor(i * ratio), b = Math.min(x.length, Math.floor((i + 1) * ratio)); let s = 0; for (let j = a; j < b; j++) s += x[j]; out[i] = s / Math.max(1, b - a); sum += out[i] * out[i]; }
      V.chunks.push(out); V.level = Math.min(1, Math.sqrt(sum / Math.max(1, out.length)) * 6);
    };
    src.connect(proc); proc.connect(V.ctx.destination); V.proc = proc; V.sim = false;
  } catch (e) {
    if (!CFG.demo) { toast(t('vn_mic_denied'), 5000); return; }
    V.sim = true; toast(t('vn_demo_sim'), 4000);   // preview sandbox: simulate so the flow can be seen
  }
  V.step = 'rec'; V.paused = false; V.t0 = Date.now(); V.acc = 0; render(); vnTick();
}
function vnTick() {
  const V = VN; if (!V || V.step !== 'rec') return;
  V.secs = V.acc + (V.paused ? 0 : (Date.now() - V.t0) / 1000);
  if (V.sim && !V.paused) V.level = 0.25 + Math.abs(Math.sin(Date.now() / 180)) * 0.6 * Math.random();
  const tm = document.getElementById('vnTime'), ring = document.getElementById('vnRing'), bars = document.querySelectorAll('.vn-wave i');
  if (tm) tm.textContent = fmtSecs(V.secs);
  if (ring) ring.style.transform = 'scale(' + (1 + (V.paused ? 0 : V.level) * 0.45) + ')';
  bars.forEach((b, i) => { b.style.height = (V.paused ? 4 : 4 + V.level * 34 * (0.4 + Math.abs(Math.sin(Date.now() / 140 + i * 0.9)) * 0.6)) + 'px'; });
  if (V.secs >= VMAX) { vnStop(); return; }
  V.raf = requestAnimationFrame(vnTick);
}
const fmtSecs = (s) => { s = Math.floor(s); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
function vnPause() { const V = VN; if (V.paused) { V.paused = false; V.t0 = Date.now(); } else { V.acc += (Date.now() - V.t0) / 1000; V.paused = true; } render(); vnTick(); }
function vnStop() {
  const V = VN; cancelAnimationFrame(V.raf);
  if (!V.paused) V.acc += (Date.now() - V.t0) / 1000; V.secs = V.acc;
  try { V.proc && V.proc.disconnect(); V.ctx && V.ctx.close(); V.stream && V.stream.getTracks().forEach((tr) => tr.stop()); } catch (e) {}
  if (V.secs < 1.5) { V.step = 'idle'; toast(t('vn_too_short')); render(); return; }
  V.blob = V.sim ? wavEncode([new Float32Array(16000)], 16000) : wavEncode(V.chunks, 16000); V.chunks = [];
  V.url = URL.createObjectURL(V.blob); V.name = 'voice-note-' + today() + '.wav'; V.step = 'ready'; render();
}
function vnCancel() { const V = VN; cancelAnimationFrame(V.raf); try { V.proc && V.proc.disconnect(); V.ctx && V.ctx.close(); V.stream && V.stream.getTracks().forEach((tr) => tr.stop()); } catch (e) {} V.step = 'idle'; V.chunks = []; render(); }
async function vnRun() {
  const V = VN; V.step = 'working'; V.progress = 0; render();
  const upd = () => { const m = document.getElementById('aiMsg'), b = document.getElementById('aiBar'); if (m) m.textContent = V.progress < 100 ? t('ai_uploading', V.progress) : t('vn_working'); if (b) b.style.width = V.progress + '%'; };
  try {
    const audio = await uploadAudio(V.file || new File([V.blob], V.name, { type: 'audio/wav' }), (p) => { V.progress = p; upd(); });
    V.progress = 100; upd();
    const r = await api('aiVoice', { audio, mode: V.mode, outLang: V.outLang, speechLang: V.speechLang });
    r.decisions = r.decisions || []; r.tasks = r.tasks || []; r.points = r.points || []; r.unclear = r.unclear || [];
    V.result = r; V.text = voiceText(r, V.mode, V.outLang); V.step = 'result'; V.saved = false;
    const hist = vHist(); const nw = new Date(); hist.unshift({ at: new Date(nw - nw.getTimezoneOffset() * 60000).toISOString().slice(0, 16), title: r.title || '', mode: V.mode, outLang: V.outLang, text: V.text, secs: Math.round(V.secs || 0) }); ls.set(VKEY, JSON.stringify(hist.slice(0, 20)));
  } catch (e) { toast(errMsg(e), 5000); V.step = 'ready'; }
  render();
}
function vnChip(key, val, label) { const V = VN; return h('button', { class: 'vchip' + (V[key] === val ? ' on' : ''), onclick: () => { V[key] = val; ls.set({ mode: 'hd_vmode', outLang: 'hd_vout', speechLang: 'hd_vin' }[key], val); if (V.step === 'result' && V.result) { if (key === 'mode') V.text = voiceText(V.result, V.mode, V.outLang); else { vnRun(); return; } } render(); } }, label); }
function viewVoice() {
  const V = vnInit();
  const head = h('div', { class: 'pagehead' }, h('h1', null, t('voice_notes')));
  if (!D.settings.aiOn) return h('div', null, head, h('div', { class: 'empty' }, I('mic'), t('ai_off')));
  const opts = h('div', { class: 'block vopts' },
    h('div', { class: 'vrow' }, h('label', null, t('vn_mode')), h('div', { class: 'vchips' }, vnChip('mode', 'decisions', t('vn_m_dec')), vnChip('mode', 'summary', t('vn_m_sum')), vnChip('mode', 'transcript', t('vn_m_tr')))),
    h('div', { class: 'vrow' }, h('label', null, t('vn_speak')), h('div', { class: 'vchips' }, vnChip('speechLang', 'si', 'සිංහල'), vnChip('speechLang', 'en', 'English'), vnChip('speechLang', 'mix', t('vn_mix')))),
    h('div', { class: 'vrow' }, h('label', null, t('vn_out')), h('div', { class: 'vchips' }, vnChip('outLang', 'si', 'සිංහල'), vnChip('outLang', 'en', 'English'))));
  if (V.step === 'working') return h('div', null, head, h('div', { class: 'block', style: 'text-align:center;padding:30px 16px' }, h('div', { class: 'ai-orb' }, I('mic')), h('div', { id: 'aiMsg', style: 'margin-top:14px;font-weight:600;color:var(--ink)' }, V.progress < 100 ? t('ai_uploading', V.progress) : t('vn_working')), h('div', { class: 'prog' }, h('i', { id: 'aiBar', style: 'width:' + V.progress + '%' }))));
  if (V.step === 'result') {
    const ta = h('textarea', { class: 'ai-ta vresult', value: V.text, oninput: (e) => { V.text = e.target.value; } });
    const r = V.result, canSave = r.decisions.length || r.tasks.length;
    const copyBtn = h('button', { class: 'btn gold vcopy', onclick: async () => { const ok = await copyText(V.text); copyBtn.replaceChildren(I(ok ? 'check' : 'info'), ' ' + (ok ? t('vn_copied') : t('vn_copy_fail'))); toast(ok ? t('vn_copied') : t('vn_copy_fail')); setTimeout(() => copyBtn.replaceChildren(I('copy'), ' ' + t('vn_copy')), 2200); } }, I('copy'), ' ' + t('vn_copy'));
    return h('div', null, head, opts,
      h('div', { class: 'block' }, h('h4', null, h('span', null, I('spark', 'h4i'), r.title || t('vn_result')), h('span', { class: 'meta' }, t('vn_editable'))), ta,
        h('div', { class: 'vactions' }, copyBtn,
          h('a', { class: 'btn ghost', href: 'https://wa.me/?text=' + encodeURIComponent(V.text), target: '_blank', rel: 'noopener' }, I('share'), ' WhatsApp'),
          navigator.share ? h('button', { class: 'btn ghost', onclick: () => navigator.share({ text: V.text }).catch(() => {}) }, I('share'), ' ' + t('vn_share')) : null)),
      canSave ? h('div', { class: 'block' }, h('h4', null, t('vn_save_title')), h('div', { class: 'meta', style: 'margin:-4px 0 10px;font-size:12.5px' }, t('vn_save_d', r.decisions.length, r.tasks.length)),
        h('button', { class: 'btn primary', style: 'width:100%', disabled: !!V.saved, onclick: async (e) => { const btn = e.currentTarget; btn.disabled = true;
          try { for (const d of r.decisions) upsert('Topics', await api('save', { sheet: 'Topics', item: { title: d.title || d.decision.slice(0, 60), decision: d.decision, status: 'decided', date: today(), decisionDate: today() } }));
            for (const k of r.tasks) upsert('Tasks', await api('save', { sheet: 'Tasks', item: { title: k.title, owner: k.owner || '', dueDate: k.dueDate || '', status: 'todo', priority: 'normal' } }));
            V.saved = true; toast(t('vn_saved')); render(); } catch (err) { toast(errMsg(err)); btn.disabled = false; } } }, V.saved ? t('vn_saved') : t('vn_save_btn'))) : null,
      h('button', { class: 'btn ghost', style: 'width:100%;margin-top:4px', onclick: () => { V.step = 'idle'; V.file = null; render(); } }, I('mic'), ' ' + t('vn_new')));
  }
  let stage;
  if (V.step === 'rec') {
    stage = h('div', { class: 'vstage rec' },
      h('div', { class: 'vmic-wrap' }, h('div', { class: 'vring', id: 'vnRing' }), h('button', { class: 'vmic on', onclick: vnStop, 'aria-label': t('vn_stop') }, h('span', { class: 'vstop' }))),
      h('div', { class: 'vtime', id: 'vnTime' }, fmtSecs(V.secs)), h('div', { class: 'vn-wave' }, Array.from({ length: 24 }, () => h('i'))),
      h('div', { class: 'vhint' }, V.paused ? t('vn_paused') : t('vn_listening')),
      h('div', { class: 'vctl' }, h('button', { class: 'btn ghost', onclick: vnCancel }, t('cancel')), h('button', { class: 'btn ghost', onclick: vnPause }, V.paused ? t('vn_resume') : t('vn_pause')), h('button', { class: 'btn primary', onclick: vnStop }, t('vn_stop'))));
  } else if (V.step === 'ready') {
    stage = h('div', { class: 'vstage' },
      h('div', { class: 'vready' }, h('span', { class: 'avatar', style: 'background:var(--green-soft);color:var(--green)' }, I('mic')), h('div', { class: 'grow' }, h('b', null, V.file ? V.file.name : t('vn_recorded')), h('small', null, V.file ? (V.file.size / 1048576).toFixed(1) + 'MB' : fmtSecs(V.secs)))),
      V.url && !V.file ? h('audio', { controls: true, src: V.url, style: 'width:100%;margin:10px 0' }) : null,
      h('button', { class: 'btn gold', style: 'width:100%;padding:15px;font-size:16px', onclick: vnRun }, I('spark'), ' ' + t('vn_make')),
      h('button', { class: 'btn ghost', style: 'width:100%;margin-top:8px', onclick: () => { V.file = null; vnStart(); } }, t('vn_redo')));
  } else {
    const fin = h('input', { type: 'file', accept: 'audio/*,.m4a,.opus,.ogg,.mp3,.wav,.aac,.amr', style: 'display:none', onchange: (e) => { const f = e.target.files[0]; if (!f) return; if (f.size > 50 * 1024 * 1024) { toast(t('ai_audio_big'), 4000); return; } V.file = f; V.secs = 0; V.step = 'ready'; render(); } });
    stage = h('div', { class: 'vstage' },
      h('div', { class: 'vmic-wrap' }, h('button', { class: 'vmic', onclick: () => { V.file = null; vnStart(); }, 'aria-label': t('vn_start') }, I('mic'))),
      h('div', { class: 'vtitle' }, t('vn_tap')), h('div', { class: 'vhint' }, t('vn_help')),
      h('button', { class: 'linkbtn', style: 'margin-top:14px', onclick: () => fin.click() }, I('file', 'h4i'), t('vn_or_file')), fin);
  }
  const hist = vHist();
  return h('div', null, head, opts, stage,
    hist.length && V.step === 'idle' ? [h('h2', { class: 'sec' }, t('vn_recent')), hist.slice(0, 8).map((x, i) => h('div', { class: 'card' },
      h('div', { class: 'row', style: 'align-items:center' }, h('div', { class: 'grow' }, h('div', { class: 't' }, x.title || t('voice_notes')), h('div', { class: 'meta' }, prettyDate(x.at.slice(0, 10)) + ' · ' + x.at.slice(11) + ' · ' + (x.outLang === 'en' ? 'English' : 'සිංහල')), h('div', { class: 'meta clamp', style: 'margin-top:4px' }, x.text.split('\n').slice(3).join(' ').slice(0, 140))),
        h('button', { class: 'iconbtn dark', 'aria-label': t('vn_copy'), onclick: async (e) => { e.stopPropagation(); toast((await copyText(x.text)) ? t('vn_copied') : t('vn_copy_fail')); } }, I('copy'))))),
      h('button', { class: 'linkbtn', style: 'margin:4px 4px 10px;color:var(--muted)', onclick: () => { ls.del(VKEY); render(); } }, t('vn_clear'))] : null,
    h('div', { class: 'meta', style: 'font-size:11.5px;color:var(--muted);margin:6px 4px 10px' }, I('info', 'h4i'), t('vn_privacy')));
}

/* ------------------------------------------------------------------ membership fees */
const feePayments = () => D.Finance.filter((f) => f.type !== 'expense' && f.member && /^\d{4}-\d{2}$/.test(f.forMonth || ''));
function monthRange(start, end) { const out = []; let [y, m] = start.split('-').map(Number); const [ey, em] = end.split('-').map(Number); let guard = 0; while ((y < ey || (y === ey && m <= em)) && guard++ < 120) { out.push(y + '-' + String(m).padStart(2, '0')); m++; if (m > 12) { m = 1; y++; } } return out; }
function feeGrid(scope) {
  const fp = feePayments(), now = today().slice(0, 7);
  const first = D.settings.feeStart || (fp.map((f) => f.forMonth).sort()[0]) || now;
  const months = monthRange(first, now), rate = D.settings.monthlyFee || 500;
  const idx = {}; fp.forEach((f) => { idx[f.member + '|' + f.forMonth] = f; });
  const payers = [...new Set(fp.map((f) => f.member))];
  const roleOrder = Object.keys(LABELS.role);
  const all = D.Members.slice().sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role)).map((m) => m.name);
  payers.forEach((n) => { if (!all.includes(n)) all.push(n); });
  const people = scope === 'all' ? all : all.filter((n) => payers.includes(n));
  const paid = (n, mo) => idx[n + '|' + mo];
  const count = (n) => months.filter((mo) => paid(n, mo)).length;
  const totalCount = people.reduce((s, n) => s + count(n), 0);
  const received = people.reduce((s, n) => s + months.reduce((x, mo) => x + (paid(n, mo) ? Number(paid(n, mo).amount || 0) : 0), 0), 0);
  return { months, people, paid, count, totalCount, received, expected: people.length * months.length * rate, rate };
}
function viewFees() {
  F.feeScope = F.feeScope || 'payers';
  const g = feeGrid(F.feeScope), pct = g.expected ? Math.round((g.received / g.expected) * 100) : 0;
  const short = monShort;
  const head = h('tr', null, h('th', { class: 'fname' }, t('name')), g.months.map((mo) => h('th', null, short(mo), h('small', null, mo.slice(2, 4)))), h('th', null, '∑'));
  const rows = g.people.map((n) => h('tr', null,
    h('td', { class: 'fname', onclick: () => payForm(n) }, n),
    g.months.map((mo) => { const p = g.paid(n, mo); return h('td', { class: 'fcell' + (p ? ' paid' : '') , onclick: () => p ? paymentInfo(p) : payForm(n, [mo]) }, p ? I('tasks') : ''); }),
    h('td', { class: 'fsum' }, g.count(n) + '/' + g.months.length)));
  const foot = h('tr', { class: 'ftot' }, h('td', { class: 'fname' }, t('total')), g.months.map((mo) => h('td', null, g.people.filter((n) => g.paid(n, mo)).length)), h('td', { class: 'fsum' }, g.totalCount));
  return h('div', null,
    h('div', { class: 'pagehead' }, h('h1', null, t('fees')), h('div', { class: 'ph-actions' }, g.people.length ? reportBtn('fees') : null, h('button', { class: 'pill-btn', onclick: () => payForm('') }, I('plus'), t('record_payment')))),
    VOLUNTARY
      ? h('div', { class: 'money-hero' }, h('small', null, t('received') + ' · ' + t('fees')), h('div', { class: 'big' }, money(g.received)),
          h('div', { class: 'split' }, h('div', null, h('span', null, t('f_payers')), h('b', null, String(feeGrid('payers').people.length))), h('div', null, h('span', null, t('vol_months')), h('b', null, String(g.totalCount)))))
      : h('div', { class: 'money-hero' }, h('small', null, t('received') + ' · ' + t('monthly_fee') + ' ' + money(g.rate)), h('div', { class: 'big' }, money(g.received)),
          h('div', { class: 'split' }, h('div', null, h('span', null, t('expected')), h('b', null, money(g.expected))), h('div', null, h('span', null, t('outstanding')), h('b', null, money(g.expected - g.received)))),
          h('div', { class: 'pbar' }, h('i', { style: 'width:' + pct + '%' })), h('small', null, t('rate_pct') + ': ' + pct + '%')),
    chips('feeScope', [['payers', t('f_payers'), feeGrid('payers').people.length], ['all', t('f_all'), feeGrid('all').people.length]]),
    g.people.length ? h('div', { class: 'ftable-wrap' }, h('table', { class: 'ftable' }, h('thead', null, head), h('tbody', null, rows, foot))) : emptyBox(),
    h('div', { class: 'meta', style: 'margin:10px 4px;font-size:12px;color:var(--muted)' }, I('info'), t('fees_note')));
}
function payForm(member, preset) {
  const g = feeGrid('all'), sel = new Set(preset || []);
  const who = h('input', { list: 'fee_people', value: member || '', placeholder: t('member') });
  const amt = h('input', { type: 'number', value: g.rate, inputmode: 'decimal' }), date = h('input', { type: 'date', value: today() }), rec = h('input', { type: 'text' });
  const box = h('div', { class: 'mchips' });
  const draw = () => box.replaceChildren(...g.months.slice().reverse().map((mo) => { const done = who.value && g.paid(who.value, mo);
    return h('button', { type: 'button', class: 'mchip' + (sel.has(mo) ? ' on' : '') + (done ? ' done' : ''), disabled: !!done, onclick: () => { sel.has(mo) ? sel.delete(mo) : sel.add(mo); draw(); } }, monthName(mo)); }));
  who.addEventListener('input', draw); draw();
  const saveBtn = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
    if (!who.value.trim() || !sel.size) { toast(t('required')); return; }
    saveBtn.disabled = true;
    try { const rows = await api('savePayments', { member: who.value.trim(), months: [...sel].sort(), amount: amt.value, date: date.value, receipt: rec.value }); rows.forEach((r) => upsert('Finance', r)); closeSheet(); render(); toast(t('payment_saved')); }
    catch (e) { toast(errMsg(e)); saveBtn.disabled = false; }
  } }, t('save'));
  openSheet([h('h3', null, t('record_payment')), h('datalist', { id: 'fee_people' }, people().map((p) => h('option', { value: p }))),
    h('div', { class: 'field' }, h('label', null, t('member') + ' *'), who),
    h('div', { class: 'field' }, h('label', null, t('months_to_pay') + ' *'), box),
    h('div', { class: 'two' }, h('div', { class: 'field' }, h('label', null, t('amount_per_month')), amt), h('div', { class: 'field' }, h('label', null, t('paid_on')), date)),
    h('div', { class: 'field' }, h('label', null, t('receipt')), rec),
    h('div', { class: 'actions' }, h('button', { class: 'btn ghost', type: 'button', onclick: closeSheet }, t('cancel')), saveBtn)]);
}
function paymentInfo(p) {
  openSheet([h('h3', null, p.member), h('div', { class: 'kv', style: 'margin-top:0' }, [[t('for_month'), monthName(p.forMonth)], [t('amount'), money(p.amount)], [t('paid_on'), prettyDate(p.date)], [t('receipt'), p.receipt || '—'], [t('created_by'), p.recordedBy || '—']].map(([k, v]) => h('div', null, h('small', null, k), h('b', null, v)))),
    h('div', { class: 'actions' }, h('button', { class: 'btn danger', onclick: () => remove('Finance', p.id) }, t('undo_payment')), h('button', { class: 'btn ghost', onclick: closeSheet }, t('cancel')))]);
}
function feeHistory(name) {
  const l = feePayments().filter((f) => f.member === name).sort((a, b) => b.forMonth.localeCompare(a.forMonth));
  return h('div', { class: 'block' }, h('h4', null, t('fee_history'), h('button', { class: 'linkbtn', onclick: () => payForm(name) }, '+ ' + t('record_payment'))),
    l.length ? [h('div', { class: 'mchips' }, l.map((f) => h('span', { class: 'mchip done' }, monthName(f.forMonth)))), h('div', { class: 'meta', style: 'margin-top:8px' }, t('total_paid') + ': ' + money(l.reduce((s, f) => s + Number(f.amount || 0), 0)))] : h('div', { class: 'meta' }, t('empty')));
}

/* ------------------------------------------------------------------ settings */
function viewSettings() {
  const email = h('input', { type: 'email', value: (D.me && D.me.email) || '', placeholder: 'name@gmail.com', readonly: !(D.me && D.me.admin), title: D.me && D.me.admin ? '' : t('email_locked_h') }), phone = h('input', { type: 'tel', value: (D.me && D.me.phone) || '' });
  const notifState = !CFG.firebase || !CFG.vapidKey ? t('notif_off_cfg') : (typeof Notification !== 'undefined' && Notification.permission === 'denied' ? t('notif_denied') : (typeof Notification !== 'undefined' && Notification.permission === 'granted' ? t('notif_on') : ''));
  return h('div', null, h('div', { class: 'pagehead' }, h('h1', null, t('settings'))),
    h('div', { class: 'block' }, h('h4', null, t('language')), langSwitch(true)),
    h('div', { class: 'block' }, h('h4', null, t('notifications')), notifState ? h('div', { class: 'meta', style: 'margin-bottom:10px' }, notifState) : null,
      CFG.firebase && CFG.vapidKey ? h('div', { class: 'two' }, h('button', { class: 'btn primary', onclick: enablePush }, I('bell'), ' ' + t('enable_notif')), h('button', { class: 'btn ghost', onclick: () => api('testPush').then(() => toast('✓')).catch((e) => toast(errMsg(e))) }, t('test_notif'))) : null),
    h('div', { class: 'block' }, h('h4', null, 'AI'), h('div', { class: 'meta' }, D.settings.aiOn ? '✨ Gemini ✓' : t('ai_off'))),
    h('div', { class: 'block' }, h('h4', null, t('profile')), h('div', { class: 'meta', style: 'margin:-4px 0 10px' }, t('profile_help')),
      h('div', { class: 'field' }, h('label', null, t('email')), email, D.me && D.me.admin ? null : h('div', { class: 'meta', style: 'margin-top:4px;font-size:12.5px' }, t('email_locked_h'))), h('div', { class: 'field' }, h('label', null, t('phone')), phone),
      h('button', { class: 'btn primary', style: 'width:100%', onclick: async () => { try { D.me = await api('setProfile', D.me && D.me.admin ? { email: email.value, phone: phone.value } : { phone: phone.value }); cache(); toast(t('saved')); } catch (e) { toast(errMsg(e)); } } }, t('save'))),
    installEvt ? h('div', { class: 'block' }, h('h4', null, t('install')), h('div', { class: 'meta', style: 'margin-bottom:10px' }, t('install_help')), h('button', { class: 'btn gold', style: 'width:100%', onclick: doInstall }, I('download'), ' ' + t('install'))) : null,
    h('div', { class: 'block' }, h('h4', null, t('version'), h('span', { class: 'badge' }, 'v' + (CFG.version || '1'))),
      h('button', { class: 'btn ghost', style: 'width:100%', onclick: checkUpdate }, I('refresh'), ' ' + t('check_update'))),
    h('button', { class: 'btn danger', style: 'width:100%', onclick: logout }, I('logout'), ' ' + t('logout')));
}

/* ------------------------------------------------------------------ v1.7 devices page
   Admin (vice-chair): every officer's devices – approve a waiting one, remove a lost one.
   Everyone else: their own devices, read-only. */
let DEVS = null, DEVS_AT = 0;
async function loadDevices(force) {
  if (!force && DEVS && Date.now() - DEVS_AT < 30000) return;
  try { DEVS = await api('devList'); DEVS_AT = Date.now(); } catch (e) { toast(errMsg(e)); DEVS = DEVS || []; }
  if (route().a === 'Devices') render();
}
const DV_ST = { active: ['green', 'dv_active'], pending_admin: ['amber', 'dv_waiting'], pending_otp: ['gray', 'dv_otp_wait'], revoked: ['gray', 'dv_removed'] };
async function devSet(d, status) {
  if (status === 'revoked' && !confirm(t('dv_remove_q', d.user, d.label || ''))) return;
  try { await api('devSet', { id: d.id, status }); toast(status === 'active' ? t('dv_approved') : t('dv_removed_ok')); await loadDevices(true); }
  catch (e) { toast(errMsg(e)); }
}
function viewDevices() {
  if (!DEVS) { loadDevices(); return h('div', null, pageHead(t('devices')), [1, 2, 3].map(() => h('div', { class: 'skel' }))); }
  if (Date.now() - DEVS_AT > 30000) setTimeout(() => loadDevices(), 0);
  const admin = D.me && D.me.admin, byUser = {};
  DEVS.forEach((d) => { (byUser[d.user] = byUser[d.user] || []).push(d); });
  const order = (D.users || []).map((u) => u.name).concat(Object.keys(byUser)).filter((n, i, a) => a.indexOf(n) === i && (admin || n === me()));
  const waiting = DEVS.filter((d) => d.status === 'pending_admin');
  const row = (d) => { const st = DV_ST[d.status] || ['gray', d.status];
    return h('div', { class: 'dv-row' + (d.status === 'revoked' ? ' off' : '') },
      h('span', { class: 'dv-ic' }, I(/iPhone|Android|iPad/.test(d.label) ? 'phone' : 'file')),
      h('div', { class: 'grow' }, h('div', { class: 't' }, d.label || t('dv_unknown'), d.mine ? h('span', { class: 'dv-this' }, t('dv_this')) : null),
        h('div', { class: 'meta' }, h('span', { class: 'badge ' + st[0] }, t(st[1])), ' ', t('dv_since', d.createdAt ? prettyDate(d.createdAt) : '—'), d.lastSeen ? ' · ' + t('dv_seen', ago(d.lastSeen)) : '')),
      admin ? h('div', { class: 'dv-act' },
        d.status === 'pending_admin' ? h('button', { class: 'pill-btn', onclick: () => devSet(d, 'active') }, t('dv_approve')) : null,
        d.status === 'revoked' ? h('button', { class: 'pill-btn ghostish', onclick: () => devSet(d, 'active') }, t('dv_restore')) : null,
        d.status !== 'revoked' && !d.mine ? h('button', { class: 'pill-btn ghostish danger-t', onclick: () => devSet(d, 'revoked') }, d.status === 'pending_admin' ? t('dv_reject') : t('dv_remove')) : null) : null); };
  return h('div', null, pageHead(t('devices'), null, null, h('button', { class: 'pill-btn ghostish', onclick: () => loadDevices(true) }, I('refresh'))),
    h('div', { class: 'block dv-intro' }, h('div', { class: 'meta', style: 'line-height:1.7' }, admin ? t('dv_intro_admin') : t('dv_intro'))),
    admin && waiting.length ? h('div', { class: 'dv-wait' }, I('alert'), h('b', null, t('dv_wait_n', waiting.length))) : null,
    order.map((n) => { const list = (byUser[n] || []).sort((a, b) => (a.status === 'revoked') - (b.status === 'revoked') || String(b.lastSeen).localeCompare(String(a.lastSeen)));
      const u = (D.users || []).find((x) => x.name === n);
      return h('section', { class: 'dv-user' }, h('h2', { class: 'sec' }, n, h('span', { class: 'meta' }, u ? L('role', u.role) : '')),
        list.length ? list.map(row) : h('div', { class: 'meta dv-none' }, t('dv_none'))); }));
}

/* ------------------------------------------------------------------ v1.8 from members: applications, skills, member page link */
const APP_ST = { new: ['amber', 'ap_new'], approved: ['green', 'ap_approved'], added: ['green', 'ap_added'], rejected: ['gray', 'ap_rejected'] };
function membersPageUrl() { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'members.html'; }
function joinUrl() { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'join.html'; }
async function appSet(a, status) {
  try { upsert('Applications', await api('appSet', { id: a.id, status })); closeSheet(); render(); toast(t('saved')); } catch (e) { toast(errMsg(e)); }
}
function appSheet(a) {
  const tel = String(a.phone || '').replace(/[^0-9+]/g, ''), wa = String(a.whatsapp || a.phone || '').replace(/[^0-9+]/g, '').replace(/^0/, '94').replace(/^\+/, '');
  const st = APP_ST[a.status] || APP_ST.new;
  openSheet([h('h3', null, a.name), h('div', { class: 'meta', style: 'margin:-6px 0 10px' }, h('span', { class: 'badge ' + st[0] }, t(st[1])), ' · ' + ago(a.at)),
    kv([[t('name_en'), a.nameEn], [t('phone'), a.phone], [t('whatsapp'), a.whatsapp], [t('email'), a.email], [t('ap_area'), a.area], [t('ap_interests'), (a.interests || []).join(', ')], [t('ap_skills'), (a.skills || []).join(', ')], [t('ap_how'), a.howHeard], [t('ap_reviewed'), a.reviewedBy]]),
    para(t('notes'), a.note),
    tel ? h('div', { class: 'two', style: 'margin:10px 0' }, h('a', { class: 'btn ghost', href: 'tel:' + tel, style: 'text-align:center' }, t('call')), h('a', { class: 'btn ghost', href: 'https://wa.me/' + wa, target: '_blank', rel: 'noopener', style: 'text-align:center' }, 'WhatsApp')) : null,
    h('div', { class: 'meta', style: 'font-size:12.5px;line-height:1.6;margin:6px 0 10px' }, t('ap_rule')),
    a.status !== 'added' ? h('button', { class: 'btn primary', style: 'width:100%;margin-bottom:8px', onclick: () => { closeSheet(); setTimeout(() => openForm('Members', { name: a.name, nameEn: a.nameEn, phone: a.phone, whatsapp: a.whatsapp, email: a.email, role: 'member', status: 'active', joinedDate: today(), notes: t('ap_from') + ' ' + String(a.at || '').slice(0, 10) + (a.area ? ' · ' + a.area : ''), _fromApp: a.id }), 60); } }, I('plus'), ' ' + t('ap_add')) : null,
    h('div', { class: 'two' },
      a.status !== 'approved' && a.status !== 'added' ? h('button', { class: 'btn ghost', onclick: () => appSet(a, 'approved') }, t('ap_mark_ok')) : h('button', { class: 'btn ghost', onclick: () => appSet(a, 'new') }, t('ap_mark_new')),
      a.status !== 'rejected' ? h('button', { class: 'btn ghost', style: 'color:var(--red)', onclick: () => { if (confirm(t('ap_reject_q', a.name))) appSet(a, 'rejected'); } }, t('ap_reject')) : h('button', { class: 'btn ghost', onclick: () => appSet(a, 'new') }, t('ap_mark_new'))),
    h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: closeSheet }, t('close')))].filter(Boolean));
}
function viewRequests() {
  const seg = F.reqSeg || 'apps', apps = (D.Applications || []).slice().sort((a, b) => (a.status === 'new' ? 0 : 1) - (b.status === 'new' ? 0 : 1) || String(b.at).localeCompare(String(a.at)));
  const skills = D.Skills || [], bySkill = {};
  skills.forEach((k) => (k.skills || []).forEach((s) => { (bySkill[s] = bySkill[s] || []).push(k); }));
  const share = (url, label, msg) => h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:8px' },
    h('a', { class: 'pill-btn', href: 'https://wa.me/?text=' + encodeURIComponent(msg + '\n' + url), target: '_blank', rel: 'noopener' }, I('send'), ' ' + label),
    h('button', { class: 'pill-btn ghostish', onclick: async () => { if (await copyText(url)) toast(t('j_copied'), 3000); } }, I('copy'), ' ' + t('su_copy')),
    h('a', { class: 'pill-btn ghostish', href: url, target: '_blank', rel: 'noopener' }, I('globe'), ' ' + t('su_open')));
  const tabs = h('div', { class: 'seg', style: 'margin-bottom:12px' }, [['apps', t('rq_apps') + (apps.filter((a) => a.status === 'new').length ? ' · ' + apps.filter((a) => a.status === 'new').length : '')], ['skills', t('rq_skills') + ' · ' + skills.length], ['links', t('rq_links')]].map(([k, l]) => h('button', { class: seg === k ? 'on' : '', onclick: () => { F.reqSeg = k; render(); } }, l)));
  let body;
  if (seg === 'skills') body = skills.length ? [h('div', { class: 'meta', style: 'margin-bottom:8px' }, t('rq_skills_d')), Object.keys(bySkill).sort((a, b) => bySkill[b].length - bySkill[a].length).map((s) => h('div', { class: 'block', style: 'margin-bottom:8px' }, h('h4', null, s, ' ', h('span', { class: 'meta' }, bySkill[s].length)), h('div', { class: 'meta', style: 'color:var(--ink);line-height:1.8' }, bySkill[s].map((k) => k.name + ((k.availability || []).length ? ' (' + k.availability.join(', ') + ')' : '')).join(' · ')))) ,
    skills.some((k) => k.note) ? h('div', { class: 'block' }, h('h4', null, t('notes')), skills.filter((k) => k.note).map((k) => h('div', { class: 'meta', style: 'color:var(--ink);margin:4px 0' }, h('b', null, k.name + ': '), k.note))) : null] : h('div', { class: 'quiet-empty' }, I('users'), h('b', null, t('rq_skills_empty')), h('p', null, t('rq_skills_empty_d')));
  else if (seg === 'links') body = [
    h('div', { class: 'block', style: 'margin-bottom:10px' }, h('h4', null, t('rq_mpage')), h('div', { class: 'meta', style: 'line-height:1.7' }, t('rq_mpage_d')), share(membersPageUrl(), t('su_share_wa'), t('rq_mpage_msg'))),
    h('div', { class: 'block' }, h('h4', null, t('rq_join')), h('div', { class: 'meta', style: 'line-height:1.7' }, t('rq_join_d')), share(joinUrl(), t('rq_share'), t('rq_join_msg')))];
  else body = apps.length ? h('div', { class: 'su-list' }, apps.map((a) => { const st = APP_ST[a.status] || APP_ST.new;
    return h('div', { class: 'su-row', style: 'cursor:pointer' + (a.status === 'rejected' ? ';opacity:.55' : ''), onclick: () => appSheet(a) }, h('span', { class: 'avatar', style: 'width:36px;height:36px;font-size:13px' }, initials(a.nameEn || a.name)),
      h('div', { class: 'grow' }, h('div', { class: 't' }, a.name), h('div', { class: 'meta' }, h('span', { class: 'badge ' + st[0] }, t(st[1])), ' ', [a.area, (a.interests || []).slice(0, 2).join(', '), ago(a.at)].filter(Boolean).join(' · '))), I('chev')); }))
    : h('div', { class: 'quiet-empty' }, I('inbox'), h('b', null, t('rq_apps_empty')), h('p', null, t('rq_apps_empty_d')));
  return h('div', null, pageHead(t('requests')), tabs, body);
}

/* ------------------------------------------------------------------ v1.7 event sign-ups (beach clean) */
const EVENT_ID = 'beach2027';
function signupUrl() { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'beach.html'; }
function viewSignups() {
  const all = (D.Signups || []).filter((x) => x.event === EVENT_ID).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const on = all.filter((x) => x.status !== 'cancelled'), off = all.filter((x) => x.status === 'cancelled');
  const people = on.reduce((a, x) => a + (Number(x.people) || 1), 0), kids = on.reduce((a, x) => a + (Number(x.children) || 0), 0);
  const msg = t('su_share_msg', signupUrl());
  const xl = { title: t('su_title'), period: t('su_when'), file: 'HetaDakma_Werala_Liyapadinchi_' + today(), head: ['#', t('name'), t('phone'), t('su_people'), t('su_children'), t('notes'), t('su_at')],
    rows: on.map((x, i) => [i + 1, x.name, x.phone, Number(x.people) || 1, Number(x.children) || 0, x.note || '', x.at ? x.at.replace('T', ' ') : '']),
    total: ['', t('total'), '', people, kids, '', ''], widths: [4, 28, 15, 10, 10, 30, 17] };
  const card = (x, i) => { const tel = String(x.phone || '').replace(/[^0-9+]/g, ''), wa = tel.replace(/^0/, '94').replace(/^\+/, '');
    return h('div', { class: 'su-row' + (x.status === 'cancelled' ? ' off' : '') }, h('span', { class: 'su-n' }, x.status === 'cancelled' ? '×' : String(i + 1)),
      h('div', { class: 'grow' }, h('div', { class: 't' }, x.name), h('div', { class: 'meta' }, t('su_people_n', Number(x.people) || 1) + (Number(x.children) ? ' · ' + t('su_children_n', x.children) : '') + ' · ' + ago(x.at)), x.note ? h('div', { class: 'meta', style: 'color:var(--ink)' }, x.note) : null),
      tel ? h('a', { class: 'iconbtn', href: 'tel:' + tel, 'aria-label': t('call') }, I('phone')) : null,
      tel ? h('a', { class: 'iconbtn', href: 'https://wa.me/' + wa, target: '_blank', rel: 'noopener', 'aria-label': 'WhatsApp' }, I('chat')) : null); };
  return h('div', null, pageHead(t('signups'), null, null, on.length ? h('button', { class: 'pill-btn ghostish', onclick: () => exportXlsx(xl) }, I('download'), ' Excel') : null),
    h('div', { class: 'su-hero' }, h('div', { class: 'su-ev' }, h('b', null, t('su_title')), h('span', null, t('su_when'))),
      h('div', { class: 'tiles' }, h('div', null, h('b', null, on.length), h('span', null, t('su_families'))), h('div', null, h('b', null, people), h('span', null, t('su_people_total'))), h('div', null, h('b', null, kids), h('span', null, t('su_children'))))),
    h('div', { class: 'block' }, h('div', { class: 'meta', style: 'line-height:1.7;margin-bottom:10px' }, t('su_how')),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
        h('a', { class: 'pill-btn', href: 'https://wa.me/?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, I('send'), ' ' + t('su_share_wa')),
        h('button', { class: 'pill-btn ghostish', onclick: async () => { if (await copyText(signupUrl())) toast(t('j_copied'), 3000); } }, I('copy'), ' ' + t('su_copy')),
        h('a', { class: 'pill-btn ghostish', href: signupUrl(), target: '_blank', rel: 'noopener' }, I('globe'), ' ' + t('su_open')))),
    on.length ? h('div', { class: 'su-list' }, on.map(card)) : h('div', { class: 'quiet-empty' }, I('flag'), h('b', null, t('su_empty_t')), h('p', null, t('su_empty_d'))),
    off.length ? [h('h2', { class: 'sec' }, t('su_cancelled'), h('span', { class: 'meta' }, off.length)), h('div', { class: 'su-list' }, off.map(card))] : null);
}

/* ------------------------------------------------------------------ PWA: service worker, updates, install, push */
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    swReg = reg;
    const track = (w) => w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) { waitingSW = w; render(); } });
    if (reg.waiting && navigator.serviceWorker.controller) { waitingSW = reg.waiting; render(); }
    reg.addEventListener('updatefound', () => track(reg.installing));
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'navigate') { location.hash = e.data.hash; load(true); } });
}
function applyUpdate() { if (waitingSW) waitingSW.postMessage('skipWaiting'); else location.reload(); }
async function checkUpdate() { if (!swReg) { location.reload(); return; } await swReg.update().catch(() => {}); setTimeout(() => toast(waitingSW ? t('update_ready') : t('up_to_date')), 1200); }
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (D) render(); });
async function doInstall() { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; render(); }
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.append(s); }); }
let messaging = null;
async function initMessaging() {
  if (messaging || !CFG.firebase || !CFG.vapidKey || !('Notification' in window)) return messaging;
  await loadScript('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
  await loadScript('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
  if (!firebase.apps.length) firebase.initializeApp(CFG.firebase);
  messaging = firebase.messaging();
  messaging.onMessage((payload) => { const d = payload.data || {}; toast((d.title ? d.title + ': ' : '') + (d.body || ''), 4500); load(true); });
  return messaging;
}
async function enablePush() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast(t('notif_denied')); return; }
    const m = await initMessaging(); const reg = swReg || await navigator.serviceWorker.ready;
    const token = await m.getToken({ vapidKey: CFG.vapidKey, serviceWorkerRegistration: reg });
    if (token) { await api('registerPush', { token }); ls.set('hd_push', '1'); toast(t('notif_on')); render(); }
  } catch (e) { toast(errMsg(e)); }
}

/* ------------------------------------------------------------------ boot */
window.addEventListener('online', () => { render(); load(true); });
window.addEventListener('offline', render);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ls.get(KEY.code) && Date.now() - lastLoad > 60000) load(true); });
try { const c = ls.get(KEY.data); if (c && ls.get(KEY.code)) D = JSON.parse(c); } catch (e) {}
render();
if (ls.get(KEY.code)) load(!!D);
registerSW();
if (ls.get('hd_push') && typeof Notification !== 'undefined' && Notification.permission === 'granted') initMessaging().catch(() => {});
window.__app = { render, go };
})();
