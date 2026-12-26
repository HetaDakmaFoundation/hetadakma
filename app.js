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
const money = (n) => (lang === 'en' ? 'Rs. ' : 'රු. ') + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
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
  if (attrs && attrs.onclick && /^(div|span|article|section|tr)$/.test(tag) && !attrs.role && !/overlay/.test(attrs.class || '')) {
    e.setAttribute('role', 'button'); e.tabIndex = 0;
    e.addEventListener('keydown', (ev) => { if (ev.target === e && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); e.click(); } });
  }
  kids.flat(Infinity).forEach((c) => { if (c == null || c === false) return; e.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return e;
}
const P = {
  moon: 'M21 14A9 9 0 0 1 10 3A9 9 0 1 0 21 14', sun: 'M12 7a5 5 0 1 0 .01 0M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4', x: 'M6 6L18 18M18 6L6 18', folder: 'M3 5h7l2 3h9v12H3zM3 11h18', chart: 'M4 4h16v16H4z M8 15v-3 M12 15V8 M16 15v-5', idcard: 'M3 5H21V19H3Z M7 10a2 2 0 1 0 .01 0 M5 16q2 -4 5 0 M13 10h5 M13 14h4', eyeoff: 'M2 12Q12 -3 22 12Q12 27 2 12Z M12 9a3 3 0 1 0 .01 0 M3 3L21 21',
  home: 'M3 10L12 3L21 10V21H15V14H9V21H3Z', tasks: 'M4 5H20V21H4Z M8 3V7M16 3V7M8 13L11 16L16 10',
  topics: 'M4 5h16v13H9l-5 4zM8 9h8M8 13h5', more: 'M4 6h16M4 12h16M4 18h16', plus: 'M12 4V20M4 12H20',
  meet: 'M3 6H21V21H3Z M3 10H21M8 3V7M16 3V7', money: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  users: 'M15 21V18Q15 14 9 14T3 18V21 M9 3A4 4 0 1 1 8.99 3 M17 4Q23 8 17 11M18 15Q22 16 21 21',
  report: 'M5 3H19V21H5Z M9 9H15M9 14H15', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  poll: 'M4 19V12M12 19V5M20 19V9', back: 'M15 5L8 12L15 19', refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',
  chev: 'M9 5L16 12L9 19', user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', cal: 'M3 6H21V21H3Z M3 10H21M8 3V7M16 3V7',
  like: 'M7 11l4-9a3 3 0 0 1 3 3v4h5.7a2 2 0 0 1 2 2.3l-1.4 9a2 2 0 0 1-2 1.7H7zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3', unlike: 'M17 13l-4 9a3 3 0 0 1-3-3v-4H4.3a2 2 0 0 1-2-2.3l1.4-9a2 2 0 0 1 2-1.7H17zM17 2h3a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-3',
  pin: 'M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', chat: 'M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l2-5.2a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5z',
  paste: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM9 13h6M9 17h4',
  clip: 'M21.4 11l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5', send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z', file: 'M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM13 2v7h7',
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  bell: 'M5 16Q7 14 7 9A5 5 0 0 1 17 9Q17 14 19 16V18H5ZM10 20Q12 23 14 20', globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3', logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9', inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', edit: 'M4 20l5 -1L21 7l-4 -4L5 15Z M14 6l4 4', clock: 'M12 3A9 9 0 1 1 11.99 3 M12 7V12L16 14', lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', flag: 'M5 21V4h11l-1.5 4L16 12H5', shield: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM9 12l2 2 4-4', phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2', bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z', eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', check: 'M4 12L10 18L20 6', share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
  wallet: 'M3 7H21V20H3Z M3 7L17 3V7 M21 12H15V16H21',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5', search: 'M10 3a7 7 0 1 0 .01 14A7 7 0 1 0 10 3M15 15l6 6', alert: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01', info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01', grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  photo: 'M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 2v4M21 4h-4', timeline: 'M3 12h4l3-8 4 16 3-8h4', mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8', image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z', print: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
};
function I(name, cls) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const a = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }; for (const k in a) s.setAttribute(k, a[k]); if (cls) s.setAttribute('class', cls); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', P[name] || ''); s.append(p); return s; }
function toast(msg, ms, undo) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const el = h('div', { class: 'toast', role: 'status' }, h('span', null, msg), undo ? h('button', { onclick: () => { el.remove(); undo(); } }, t('undo')) : null);
  // an open dialog sits above the page, so the message has to go inside it to be seen
  (sheetEl || document.body).append(el); setTimeout(() => el.remove(), ms || (undo ? 6500 : 2600));
}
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
/* The same request pressed twice goes once: the second press waits for the first. While something is being sent a thin line runs along the top. */
const FLY = {}, FLY_QUIET = /^(getPage|getPrivate|fileData|activityOf|devList|login|desk|day|logExport|push\w+|setProfile|comment|ai\w+)$/;
function api(action, payload) {
  const k = action + JSON.stringify(payload || {}); if (FLY[k]) return FLY[k];
  const show = () => document.body.classList.toggle('sending', Object.keys(FLY).some((x) => FLY[x].loud)), p = FLY[k] = api0(action, payload); p.loud = !FLY_QUIET.test(action); show();
  const end = () => { delete FLY[k]; show(); }; p.then(end, end); return p;
}
/* Messages to others, the calendar and the like are done by a second call right after the answer, so nobody waits for them. If it does not get through, it goes with the next opening. */
const AKEY = 'hd_after'; let afterT = 0;
function afterSoon(ms) { ls.set(AKEY, '1'); clearTimeout(afterT); afterT = setTimeout(async () => { try { const r = await api0('after'); ls.del(AKEY); if (r && r.changed) load(true); } catch (e) { /* next time, or at 7 in the morning */ } }, ms || 200); }
async function api0(action, payload) {
  if (window.__mockApi) return window.__mockApi(action, payload || {});
  if (!/^https:\/\//.test(CFG.apiUrl || '')) throw new Error('not_configured');
  const ac = new AbortController(), lim = setTimeout(() => ac.abort(), /^ai/.test(action) ? 200000 : 60000);   // a dead connection must not leave the app turning for ever
  try {
  const res = await fetch(CFG.apiUrl, { signal: ac.signal, method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, keepalive: action === 'after', body: JSON.stringify(Object.assign({ action, code: ls.get(KEY.code), dev: devId(), later: 1 }, payload || {})) });
  const j = await res.json();
  if (j.more) afterSoon();
  if (!j.ok) throw new Error(j.error || 'error');
  return j.data;
  } catch (e) { throw e.name === 'AbortError' ? new Error('slow_net') : e; } finally { clearTimeout(lim); }
}
function errMsg(e) {
  const m = (e && e.message) || String(e);
  if (m === 'Failed to fetch' || m.includes('NetworkError')) return t('offline_write');
  if (m === 'slow_net') return t('slow_net');
  if (m === 'not_configured') return t('not_configured');
  if (m === 'ai_not_configured') return t('ai_off');
  if (m === 'audio_too_large') return t('ai_audio_big');
  if (m === 'ai_rate_limit') return lang === 'en' ? 'The free AI limit was reached. Try again in a few minutes.' : 'නොමිලේ AI සීමාව ඉක්මවා ඇත. මිනිත්තු කිහිපයකින් නැවත උත්සාහ කරන්න.';
  if (m === 'ai_busy') return t('sp_busy');
  if (m === 'image_too_large') return t('sh_big');
  if (m === 'ai_no_input') return t('ai_need_input');
  if (m === 'auth_invalid' || m === 'auth_required') { logout(); return t('login_bad'); }
  if (/^device_(unverified|pending|revoked)$/.test(m)) { setTimeout(() => gateFrom(m), 0); return t('dv_needed'); }
  if (['otp_wrong', 'otp_expired', 'otp_too_many', 'no_email', 'email_locked', 'cant_remove_own', 'not_allowed', 'device_required', 'gone', 'changed_elsewhere', 'dup_fee', 'need_day', 'no_money', 'no_topic', 'no_basic', 'desk_approved', 'too_long', 'own_spend', 'own_answer', 'bad_day'].includes(m)) return t('e_' + m);
  return t('error') + ': ' + m;
}
async function load(silent, fresh) {
  if (busy) return; busy = true; setSpin(true);
  try {
    D = await api('getAll', fresh ? { fresh: 1 } : {}); LOAD_ERR = null; setTimeout(iconCount, 0); setTimeout(bqLoad, 900);
    applyRecent(); setTimeout(outAll, 1500); if (ls.get(AKEY)) afterSoon(4000);
    lastLoad = Date.now();
    if (D.me && D.me.lang && !ls.get(KEY.lang)) { lang = D.me.lang; }
    paint();
  } catch (e) {
    if (/^device_/.test(e && e.message)) { busy = false; setSpin(false); gateFrom(e.message); return; }
    if (!D) { if (ls.get(KEY.code)) LOAD_ERR = errMsg(e); render(); } else if (!silent) toast(errMsg(e));
  } finally { busy = false; setSpin(false); }
}
/* new data never takes the page away from someone who is typing on it: it is drawn when they are done */
const typing = () => { const a = document.activeElement; return !!(a && root.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
let paintDue = false;
function paint() { if (!typing()) { paintDue = false; return render(); } if (paintDue) return; paintDue = true; document.activeElement.addEventListener('blur', () => setTimeout(() => { if (paintDue) { paintDue = false; paint(); } }, 150), { once: true }); }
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
async function save(sheet, item, msg, base) {
  const o = item.id && (base || (D[sheet] || []).find((x) => x.id === item.id)), str = (v) => v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); let was;
  if (o) { const all = item; item = { id: all.id }; was = {}; for (const k in all) if (k !== 'id' && str(all[k]) !== str(o[k])) { item[k] = all[k]; was[k] = o[k]; } }   // only what was changed: nobody's work is written over
  try { const r = await api('save', { sheet, item, was }); RECENT[sheet + '|' + r.id] = { sheet, obj: r, at: Date.now() }; upsert(sheet, r); closeSheet(); render(); if (msg !== ' ') toast(msg || t('saved')); return r; }
  catch (e) { toast(errMsg(e)); render(); return null; }
}
let armed = null;
async function remove(sheet, id) {
  if (armed !== id) { armed = id; toast(t('confirm_delete')); setTimeout(() => { if (armed === id) armed = null; }, 3500); return; }
  armed = null; const gone = D[sheet].find((x) => x.id === id) || {};
  try { await api('remove', { sheet, id }); RECENT[sheet + '|' + id] = { sheet, id, del: true, at: Date.now() }; D[sheet] = D[sheet].filter((x) => x.id !== id); D.Trash = [{ refId: id, type: sheet, title: gone.title || gone.question || gone.name || gone.description || '', by: me(), at: today() }].concat(D.Trash || []); cache(); closeSheet(); if (route().b === id) history.back(); else render(); toast(t('deleted'), 9000, () => putBack(id)); }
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
const near = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) <= 6e5;
/* a comment that was sent twice by mistake is shown once */
const commentsOf = (id) => { const l = D.Comments.filter((c) => c.parentId === id && !isAg(c)).sort((a, b) => a.at.localeCompare(b.at)); return l.filter((c, i) => !l.some((x, j) => j < i && x.author === c.author && x.text === c.text && near(x.at, c.at))); };
const filesOf = (id) => D.Files.filter((f) => f.parentId === id);
function totals(list) {
  let inc = 0, exp = 0; (list || D.Finance).forEach((f) => { const a = Number(f.amount) || 0; if (f.type === 'expense') exp += a; else inc += a; });
  return { inc, exp };
}
/* how a record of money is shown: a gift that is not money has no amount; the payments taken over from the report of 2026-12-19, and the totals of a month, have a month and not a day; of the number only the number */
const fGift = (f) => f.type !== 'expense' && f.category === 'donations' && !(Number(f.amount) > 0), fCash = (l) => l.filter((f) => !fGift(f));
const fDesc = (f) => (f.category === 'donations' ? tlWhat(f) : f.description) || L('finCat', f.category), fNo = (f) => tlHd(f) || f.receipt || '';
const fDate = (f) => (tlOld(f) || /^SUM/.test(f.id) ? monthName(String(f.date).slice(0, 7)) : prettyDate(f.date));
const balance = () => { const x = totals(); return (D.settings.openingBalance || 0) + x.inc - x.exp; };

/* ------------------------------------------------------------------ router */
function route() { const p = (location.hash || '#/home').slice(2).split('/'); return { a: p[0] || 'home', b: p[1] || '', c: p[2] || '' }; }
const go = (hash) => { if (location.hash !== hash) location.hash = hash; else render(); };
window.addEventListener('hashchange', () => { const l = PCL; closeSheet(); render(); if (!PCL || PCL !== l) { window.scrollTo(0, 0); pcShow(); } });

/* ------------------------------------------------------------------ shell */
const MAIN_TABS = ['home', 'Tasks', 'Meetings', 'menu'];
const TITLES = { Say: 'say', Decisions: 'decisions', Activity: 'recent', Speak: 'speak', Requests: 'requests', Devices: 'devices', Signups: 'signups', Constitution: 'constitution', Story: 'story', Projects: 'projects', Registration: 'registration', Officers: 'officers', Contacts: 'contacts', Ideas: 'ideas', Register: 'register', Voice: 'voice_notes', Fees: 'fees', Mine: 'my_t', Timeline: 'timeline', Tasks: 'tasks', Topics: 'topics_decisions', Meetings: 'meetings', Desk: 'dk_title', Till: 'tl_title', Pack: 'pk_title', Letters: 'lt_title', Spend: 'ex_t', Assets: 'as_t', Birthdays: 'bd2_t', Minutes: 'minutes_lib', Finance: 'finance', Members: 'members', Reports: 'reports', Settings: 'settings', Polls: 'polls', menu: 'menu', more: 'menu', search: 'search' };
function tabFor(a) { if (a === 'Speak' || a === 'Voice') return 'home'; const ar = areaOf(a); if (ar && ['Tasks', 'Meetings'].includes(ar.k)) return ar.k; if (a === 'more') return 'menu'; if (MAIN_TABS.includes(a)) return a; if (a === 'Minutes' || a === 'ai' || a === 'Desk') return 'Meetings'; return 'menu'; }

/* Two views (v2.17). The simple one shows four big buttons and keeps the rest behind one press; nothing is taken away.
   The office holders begin with the full one. Anybody can change over, and the phone remembers. A computer has room for everything. */
const simple = () => { if (!D || PCM) return false; const v = ls.get('hd_simple'); return v ? v === '1' : !(dkMay() || canDo('Finance')); };
const viewSwitch = () => (PCM ? null : h('button', { type: 'button', class: 'btn', style: 'width:100%;margin-top:18px', onclick: () => { ls.set('hd_simple', simple() ? '0' : '1'); closeSheet(); go('#/home'); render(); window.scrollTo(0, 0); } }, I('eye'), t(simple() ? 'sv_full' : 'sv_simple')));
/** the four things most people come for: [page, icon, name, a short line, how many wait] */
function big4() {
  const m = nextMeet(), k = myTasks().length, n = topicsForMe().length, v = pollsToVote().length;
  return [['Tasks', 'tasks', t('my_tasks'), k ? t('sv_k', k) : t('sv_k0'), k], ['Meetings', 'meet', t('meetings'), m ? shortDate(m.date) + (m.time ? ' · ' + clock(m.time) : '') : t('sv_m0'), 0],
    [n || !v ? 'Topics' : 'Polls', 'topics', t('sv_say'), n + v ? t('sv_n', n + v) : t('sv_n0'), n + v], ['Say', 'chat', t('say'), t('sv_s'), newConcerns().length]]
    .map(([p, icon, label, sub, c]) => h('button', { type: 'button', onclick: () => { if (p === 'Tasks') F.tk = ''; go('#/' + p); } }, h('b', { class: 'ic' }, I(icon), c ? h('i', { 'aria-hidden': 'true' }, c) : null), h('span', null, label, h('small', null, sub))));
}
const SIMPLE_TABS = [['Meetings', 'Minutes', 'Decisions'], ['Topics', 'Polls']];   // the only pages that keep a row of names above them

/* All sections, grouped – used by the menu, the home grid and the desktop sidebar. */
function areaOf(a) { const k = a === 'ai' || a === 'Desk' ? 'Meetings' : a; return NAV().find((x) => x.items.some((i) => i[0] === k)) || null; }
function shortName(k, label) { const s = 'm_' + k; return I18N.si[s] ? t(s) : t(label); }
function areaTabs(area, cur) {
  const nav = h('nav', { class: 'areatabs', 'aria-label': t(area.g) }, area.items.map(([k, , label, n]) => h('button', { class: cur === k ? 'on' : null, 'aria-current': cur === k ? 'page' : null, onclick: () => go('#/' + k) }, shortName(k, label), n ? h('i', null, n) : null)));
  requestAnimationFrame(() => { const on = nav.querySelector('.on'); if (on) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2; });
  return nav;
}
function NAV() {
  /* One place for everything: each page belongs to exactly one area. The menu, the page tabs, the side bar and search all read this list. */
  const newApps = (D.Applications || []).filter((a) => a.status === 'new').length || null, beach = (D.Signups || []).length || today() <= '2027-01-31';
  return [
    { g: 'ar_work', k: 'Tasks', icon: 'tasks', items: [['Tasks', 'tasks', 'tasks', myTasks().length || null], ['Projects', 'folder', 'projects'], ['Ideas', 'bulb', 'ideas'], beach ? ['Signups', 'flag', 'signups'] : null] },
    { g: 'ar_meet', k: 'Meetings', icon: 'meet', items: [['Meetings', 'meet', 'meetings'], ['Minutes', 'book', 'minutes_lib'], ['Topics', 'topics', 'topics_all', topicsForMe().length || null], ['Decisions', 'check', 'decisions'], ['Polls', 'poll', 'polls', pollsToVote().length || null]] },
    { g: 'ar_money', k: 'Finance', icon: 'wallet', items: [['Finance', 'wallet', 'finance'], ['Mine', 'user', 'my_t'], canDo('Finance') ? ['Fees', 'money', 'fees_s'] : null, canDo('Finance') ? ['Till', 'inbox', 'tl_title', tlNotes().length || null] : null, ['Spend', 'file', 'ex_t', exMine().length || null], ['Assets', 'folder', 'as_t', asMine().length || null]] },
    { g: 'ar_people', k: 'Members', icon: 'users', items: [['Members', 'users', 'members'], ['Birthdays', 'cal', 'bd2_t', bqDue().length || null], ['Requests', 'inbox', 'requests', newApps], ['Contacts', 'phone', 'contacts'], D.canPrivate ? ['Register', 'lock', 'register'] : null] },
    { g: 'say', k: 'Say', icon: 'chat', solo: true, items: [['Say', 'chat', 'say', newConcerns().length || null]] },
    { g: 'ar_docs', k: 'Reports', icon: 'report', items: [['Reports', 'report', 'reports'], ['Letters', 'file', 'lt_title'], ['Constitution', 'shield', 'constitution']] },
    { g: 'ar_reg', k: 'Registration', icon: 'flag', items: [['Registration', 'flag', 'registration'], ['Pack', 'folder', 'pk_title']] },
    { g: 'ar_hist', k: 'Story', icon: 'book', items: [['Story', 'book', 'story'], ['Timeline', 'timeline', 'timeline'], ['Officers', 'users', 'officers']] },
    { g: 'ar_me', k: 'menu', icon: 'gear', own: true, items: [['Activity', 'clock', D.seeAll ? 'm_Activity' : 'act_mine'], ['Devices', 'lock', 'devices'], ['Settings', 'gear', 'settings']] },
  ].map((x) => Object.assign(x, { items: x.items.filter((i) => i && !basicOut(i[0])) })).filter((x) => x.items.length).map((x) => (basicOut(x.k) ? Object.assign(x, { k: x.items[0][0] }) : x));
}

function render() {
  document.documentElement.lang = lang; document.title = t('appName');
  pcSet(); applyTheme();
  if (!ls.get(KEY.code)) { if (waitingSW) applyUpdate(); return instDone ? renderInstall() : renderLogin(); }   // nothing typed or open yet: a new release can take over at once
  if (GATE) return renderGate();
  if (!D) return renderOpening();
  const r = route();
  if (r.a !== 'Register' && PRIV) PRIV = null;
  if (r.a === 'new' && FORMS[r.b]) { history.replaceState(null, '', '#/' + (r.b === 'Polls' ? 'Polls' : r.b)); setTimeout(() => openForm(r.b), 50); return render(); }
  if (((r.a === 'Speak' || r.a === 'Voice') && !micOn()) || (V_KNOWN(r.a) && basicOut(r.a)) || (D.basic && r.a === 'ai') || (r.a === 'Desk' && !(r.b && dkMay())) || (r.a === 'Till' && !canDo('Finance')) || (PCM && /^(menu|more)$/.test(r.a))) { history.replaceState(null, '', '#/home'); return render(); }
  if (r.a === 'Fees' && !canDo('Finance')) { history.replaceState(null, '', '#/Mine'); return render(); }
  let view, title = t('appName'), bs = null;
  const isMain = (MAIN_TABS.includes(r.a) || r.a === 'more') && !r.b;
  try {
    const V = { home: viewHome, Tasks: viewTasks, Topics: () => { F.topicSeg = 'topics'; return viewTopics(); }, Polls: () => { F.topicSeg = 'polls'; return viewTopics(); }, Decisions: viewDecisions, menu: viewMenu, more: viewMenu,
      Meetings: viewMeetings, Minutes: viewMinutes, Finance: viewFinance, Fees: viewFees, Mine: () => viewMine(r.b), Voice: viewVoice, Speak: viewSpeak, Say: viewSay, Story: () => viewStory(), Constitution: () => viewStory('constitution', 'constitution'), Projects: viewProjects,
      Registration: viewRegistration, Officers: viewOfficers, Contacts: viewContacts, Ideas: viewIdeas, Register: viewRegister, Members: viewMembers, Reports: viewReports, Settings: viewSettings, Devices: viewDevices,
      Requests: viewRequests, Till: viewTill, Pack: viewPack, Letters: () => bkView('Letters', t('lt_title')), Spend: viewSpend, Assets: viewAssets, Birthdays: viewBirthdays, Signups: viewSignups, Timeline: viewTimeline, Activity: viewActivity, search: viewSearch };
    bs = PCM > 1 ? beside(r) : null;
    if (bs) view = bs.view;
    else if (r.b && DETAIL[r.a]) { view = detailView(r.a, r.b); title = t('dt_' + r.a); }
    else if (r.a === 'Projects' && r.b) { view = projectView(r.b); title = t('dt_Projects'); }
    else if (r.a === 'Spend' && r.b) { view = exOne(r.b); title = t('ex_t'); }
    else if (r.a === 'Assets' && r.b) { view = asOne(r.b); title = t('as_t'); }
    else if (r.a === 'Mine' && r.b) { view = viewMine(r.b); title = t((myRows().filter((l) => l.some((f) => f.id === r.b)).some(tlThing)) ? 'my_note_g' : 'my_note'); }
    else if (r.a === 'Minutes' && r.b) { view = minutesReader(r.b); title = t('minutes'); }
    else if (r.a === 'Desk') { view = viewDesk(r.b); title = t('dk_title'); }
    else if (r.a === 'ai') { view = viewAI(r.b); title = t('ai_title'); }
    else view = (V[r.a] || viewHome)();
    if (!r.b && TITLES[r.a]) title = t(TITLES[r.a]);
    if (PCM > 1 && !bs && PCLAY[r.a]) PCLAY[r.a](view);
  } catch (e) { console.error(e); view = stateBox('error', 'alert', t('st_err_t'), String(e.message || e)); }
  const home = !V_KNOWN(r.a) || r.a === 'home', key = location.hash, keep = focusKey(), two = bs ? bs.a : PCM > 1 && r.a === 'Letters' ? r.a : '', same = two && two === PCL; PCL = two;
  document.body.classList.toggle('home-top', home);
  const main = h('main', { id: 'main', class: (home ? 'home' : '') + (two ? 'pc2' : '') + (lastKey !== key && !same ? ' enter' : '') }, view);
  let area = !home && !r.b ? areaOf(r.a) : null; if (area && simple()) { const own = SIMPLE_TABS.find((l) => l.includes(r.a)); area = own ? Object.assign({}, area, { items: area.items.filter((i) => own.includes(i[0])) }) : null; }
  const strip = area && !area.own && area.items.length > 1 && !PCM;
  if (strip) main.prepend(areaTabs(area, r.a));
  const rs = (root.querySelector('.rail') || {}).scrollTop, ps = same && lastKey === key && (root.querySelector('.sp-r') || {}).scrollTop;
  root.replaceChildren(h('a', { class: 'sr skip', href: '#main', onclick: (e) => { e.preventDefault(); main.tabIndex = -1; main.focus(); } }, t('skip')), sideRail(r.a), h('div', { class: 'shell' }, ...banners(), topBar(home), main), tabBar(tabFor(r.a)), nameMark(r) || '');
  pcSeen(rs); if (ps && root.querySelector('.sp-r')) root.querySelector('.sp-r').scrollTop = ps;
  if (PCM && !home) document.title = ((main.querySelector('h1') || {}).textContent || title) + ' · ' + t('appName');
  if (!isMain && !home && !strip && !two) backLink(main, title, r);
  lastKey = key; tieLabels(main); evenTiles(main); onScroll(); refocus(keep);
  ls.set(KEY.filters, JSON.stringify(F));
}

function topBar(home) {
  const dark = document.body.classList.contains('dark');
  return h('header', { class: 'top' },
    h('div', { class: 'brand' }, h('img', { src: 'icons/seal.webp', alt: '', width: 36, height: 36 }), h('span', null, t('brand'), h('small', null, 'HETA DAKMA FOUNDATION'))),
    PCM ? pcFind() : h('div', { class: 'crumb' }, h('button', { class: 'iconbtn', id: 'railBtn', type: 'button', 'aria-controls': 'rail', 'aria-expanded': String(railOpen()), 'aria-label': t(railOpen() ? 'rail_close' : 'rail_open'), title: t(railOpen() ? 'rail_close' : 'rail_open'), onclick: toggleRail }, I('more')), h('b', null, t('appName')), h('span', null, '·'), h('span', null, t('appSub'))),
    h('div', { class: 'acts' },
      PCM || simple() ? null : h('button', { class: 'iconbtn', 'aria-label': t('search'), title: t('search') + ' (Ctrl+K)', onclick: lookup }, I('search')),
      h('button', { class: 'iconbtn bell' + (alertsUnread() ? ' unread' : ''), 'aria-label': t('alerts') + (alertsUnread() ? ' – ' + t('alerts_new') : ''), title: t('alerts'), onclick: alertsPanel }, I('bell')),
      simple() ? null : h('button', { class: 'iconbtn', lang: lang === 'en' ? 'si' : 'en', 'aria-label': lang === 'en' ? 'සිංහලට මාරු වන්න' : 'Switch to English', onclick: () => setLang(lang === 'en' ? 'si' : 'en') }, lang === 'en' ? 'සිං' : 'EN'),
      simple() ? null : h('button', { class: 'iconbtn', 'aria-label': t(dark ? 'to_day' : 'to_night'), title: t(dark ? 'to_day' : 'to_night'), onclick: () => setTheme(dark ? 'day' : 'night') }, I(dark ? 'sun' : 'moon')),
      h('button', { class: 'me', 'aria-label': t('profile'), title: me(), onclick: profilePanel }, initials(me()))));
}
function banners() {
  const out = [];
  if (CFG.demo) out.push(h('div', { class: 'banner' }, lang === 'en' ? 'Preview · sample data only. Changes are not saved.' : 'පෙරදසුන · නියැදි දත්ත පමණයි. වෙනස්කම් නොසුරැකේ.'));
  if (!navigator.onLine) out.push(h('div', { class: 'banner', role: 'status' }, t('offline')));
  if (waitingSW) out.push(h('div', { class: 'banner', role: 'status' }, t('update_ready'), h('button', { onclick: applyUpdate }, t('update_now'))));
  return out;
}
function tabBar(active) {
  const tab = (k, icon, label, badge, fn) => h('button', { class: 'tab' + (active === k ? ' on' : ''), 'aria-current': active === k ? 'page' : null, onclick: fn || (() => go('#/' + k)) }, I(icon), h('span', null, label), badge ? h('span', { class: 'dot', 'aria-label': badge }, badge) : null);
  const upN = D ? D.Meetings.filter((m) => m.date === today()).length : 0;
  return h('nav', { class: 'tabbar', 'aria-label': t('nav_main') }, h('div', { class: 'in', style: '--tab:' + ({ home: 5.5, Tasks: 25.5, Meetings: 65.5 }[active] || 85.5) + '%' },
    tab('home', 'home', t('nav_home')), tab('Tasks', 'tasks', t('nav_tasks'), D && myTasks().length || null),
    h('button', { class: 'fab', 'aria-label': t('quick_add'), onclick: quickAdd }, I('plus')),
    tab('Meetings', 'meet', t('nav_meetings'), upN || null), tab('menu', 'more', t('nav_menu'), D && !simple() && pollsToVote().length || null, openMenu)));
}
/* Desktop / tablet sidebar (hidden on phones) */
function sideRail(active) {
  if (!D) return h('aside', { class: 'rail' }); if (PCM) return pcRail(active);
  const area = areaOf(active), cur = !V_KNOWN(active) || active === 'home' ? 'home' : area && !area.own ? area.k : active === 'Speak' || active === 'Voice' ? 'Speak' : 'menu';
  const link = (k, icon, label, fn) => h('button', { class: 'rl' + (cur === k ? ' on' : ''), 'aria-current': cur === k ? 'page' : null, title: label, 'aria-label': label, onclick: fn || (() => go('#/' + k)) }, I(icon), h('span', null, label));
  return h('aside', { class: 'rail', id: 'rail', 'aria-label': t('nav_main') },
    h('div', { class: 'brand' }, h('img', { src: 'icons/seal.webp', alt: '', width: 78, height: 78 }), h('div', null, t('brand'), h('small', null, 'HETA DAKMA FOUNDATION'))),
    link('home', 'home', t('nav_home')), NAV().filter((x) => !x.own).map((x) => link(x.k, x.icon, t(x.g))), micOn() ? link('Speak', 'mic', t('speak')) : null, link('menu', 'more', t('menu'), openMenu),
    h('div', { class: 'add' }, h('button', { title: t('quick_add'), 'aria-label': t('quick_add'), onclick: quickAdd }, I('plus'), h('span', null, t('quick_add')))));
}

/* ============================== the computer (v2.12) ==============================
   A wide screen has room, so every area stands in the side bar and the open one shows its pages under it,
   and a list stands beside whatever was opened from it. Phones never come in here (below 1000 px none of this is used). */
const isPC = () => window.innerWidth >= 1000, isWide = () => window.innerWidth >= 1200, pcMode = () => (isWide() ? 2 : isPC() ? 1 : 0);
let PCM = 0, PCL = '', PCS = '', PCF = '', CAP = null, pcT = 0;   // the mode drawn, the list drawn, what is open beside it, the filters drawn
function pcSet() { PCM = pcMode(); document.body.classList.toggle('pc', PCM > 0); document.body.classList.toggle('wide', PCM > 1); }
window.addEventListener('resize', () => { clearTimeout(pcT); pcT = setTimeout(() => { if (D && !GATE && pcMode() !== PCM) render(); }, 150); });
function pcRail(active) {
  const now = !V_KNOWN(active) ? 'home' : active === 'ai' || active === 'Desk' ? 'Meetings' : active === 'Voice' ? 'Speak' : active === 'Topics' && PCL === 'Decisions' ? 'Decisions' : active;
  const row = (k, label, n, icon) => h('button', { class: 'rp' + (now === k ? ' on' : ''), 'aria-current': now === k ? 'page' : null, onclick: () => go('#/' + k) }, icon ? I(icon) : null, h('span', null, label), n ? h('i', null, n > 99 ? '99+' : n) : null);
  return h('aside', { class: 'rail', id: 'rail', 'aria-label': t('nav_main') },
    h('div', { class: 'brand', 'aria-label': t('nav_home'), onclick: () => go('#/home') }, h('img', { src: 'icons/seal.webp', alt: '', width: 78, height: 78 }), h('div', null, t('brand'), h('small', null, 'HETA DAKMA FOUNDATION'))),
    row('home', t('nav_home'), 0, 'home'),
    NAV().map((x) => {   // one press on an area opens its first page, and its other pages show under it
      const open = x.items.some((i) => i[0] === now), n = x.items.reduce((a, i) => a + (i[3] || 0), 0);
      return h('section', { class: open ? 'open' : null }, h('button', { class: 'rg' + (open && x.solo ? ' on' : ''), 'aria-expanded': x.solo ? null : String(open), 'aria-current': open && x.solo ? 'page' : null, onclick: () => go('#/' + x.items[0][0]) }, I(x.icon), h('span', null, t(x.g)), n && !open ? h('i', null, n > 99 ? '99+' : n) : null),
        open ? x.solo ? null : h('div', { class: 'rsub' }, x.items.map(([k, , label, m]) => row(k, shortName(k, label), m))) : null);
    }),
    h('div', { class: 'rdo' }, h('button', { class: 'gold', onclick: quickAdd }, I('plus'), h('span', null, t('quick_add'))), micOn() ? h('button', { class: now === 'Speak' ? 'on' : null, 'aria-current': now === 'Speak' ? 'page' : null, onclick: () => go('#/Speak') }, I('mic'), h('span', null, t('pc_speak'))) : null));
}
/* The side bar stays where it was scrolled to, and the page that is open is always in sight in it. */
function pcSeen(top) { const r = PCM && root.querySelector('.rail'); if (!r) return; r.scrollTop = top || 0; const e = r.querySelector('.rp.on'); if (!e) return; const a = e.getBoundingClientRect(), b = r.getBoundingClientRect(); if (a.bottom > b.bottom - 84) r.scrollTop += a.bottom - b.bottom + 96; else if (a.top < b.top) r.scrollTop -= b.top - a.top + 40; }
const pcFind = () => h('button', { class: 'pcfind', onclick: lookup, title: t('search') + ' (Ctrl+K)' }, I('search'), h('span', null, t('find_all')));
/* The list, and beside it the item that was opened. Nothing opened yet: the first one of the list
   (in a story that goes on, the last one), so the space is never empty. */
function pcTwo(list, open, id, last) {
  const rows = [...list.querySelectorAll('[data-id]')].filter((e) => !e.closest('.lane')), ids = rows.map((e) => e.dataset.id), still = lastKey === location.hash && ids.includes(PCS);   // new data must not put another item under someone who is reading
  const sel = id || (still ? PCS : ids[last ? ids.length - 1 : 0]); if (!sel) { PCS = ''; return list; }
  const fresh = PCS !== sel; PCS = sel; pcMark(list);
  return h('div', { class: 'sp2' }, h('div', { class: 'sp-l' }, list), h('section', { class: 'sp-r' + (fresh ? ' enter' : ''), 'aria-label': t('pc_open') }, open(sel)));
}
function pcMark(box) { (box || root).querySelectorAll('[data-id]').forEach((e) => { if (e.closest('.sp-r')) return; const on = e.dataset.id === PCS; e.classList.toggle('picked', on); if (on) e.setAttribute('aria-current', 'true'); else e.removeAttribute('aria-current'); }); }
/* What a small window would show, laid out beside the list instead. */
function pcSheet(fn) {
  const c = CAP = []; try { fn(); } finally { CAP = null; }
  const box = h('div', { class: 'stack pc-in' }, c); [...box.querySelectorAll('.actions > .btn')].forEach((b) => { if (b.textContent === t('close')) b.remove(); });
  return box;
}
const pcGo = (a, x, fn) => (PCM > 1 ? go('#/' + a + '/' + x.id) : fn()), pcOpen = (a, x, fn) => (PCM > 1 && route().a === a ? go('#/' + a + '/' + x.id) : fn());
function pcMeetings() {
  const up = D.Meetings.filter((m) => m.date >= today()).sort((a, b) => a.date.localeCompare(b.date)), past = D.Meetings.filter((m) => !(m.date >= today())).sort(desc('date'));
  return h('div', null, meetHead(), up.length ? [h('h2', { class: 'sec' }, t('upcoming')), up.map(meetingCard)] : null, h('h2', { class: 'sec' }, t('past')), past.length ? past.map(meetingCard) : emptyBox());
}
const PC2 = {
  Tasks: [() => viewTasks(), (id) => detailView('Tasks', id)],
  Topics: [() => { F.topicSeg = 'topics'; return viewTopics(); }, (id) => detailView('Topics', id)],
  Decisions: [() => viewDecisions(), (id) => detailView('Topics', id)],
  Polls: [() => { F.topicSeg = 'polls'; return viewTopics(); }, (id) => detailView('Polls', id)],
  Meetings: [pcMeetings, (id) => detailView('Meetings', id)],
  Minutes: [() => viewMinutes(), (id) => minutesReader(id)],
  Projects: [() => viewProjects(), (id) => projectView(id)],
  Finance: [() => viewFinance('list'), (id) => (id === 'sum' ? viewFinance('sum') : detailView('Finance', id))],
  Mine: [() => viewMine(), (id) => (HIDE ? emptyBox() : myOne(id))],
  Members: [() => viewMembers(), (id) => detailView('Members', id)],
  Spend: [() => viewSpend(), (id) => exOne(id)],
  Assets: [() => viewAssets(), (id) => asOne(id)],
  Ideas: [() => viewIdeas(), (id) => pcSheet(() => ideaSheet(findItem('Ideas', id)))],
  Registration: [() => viewRegistration(), (id) => pcSheet(() => regSheet(findItem('Registration', id))), 1],
  Requests: [() => viewRequests(), (id) => pcSheet(() => appSheet(findItem('Applications', id)))],
  Contacts: [() => viewContacts(), (id) => pcSheet(() => contactSheet(findItem('Contacts', id)))],
};
function beside(r) {
  let a = r.a, id = r.b; const x = id && findItem({ Minutes: 'Meetings', Requests: 'Applications' }[a] || a, id);
  if (a === 'Topics' && x) { if (decisionsList().includes(x) && (PCL === 'Decisions' || x.status === 'decided')) a = 'Decisions'; else if (lastKey !== location.hash) F.room = roomOf(x); }
  if (!PC2[a]) return null;
  const list = PC2[a][0](), f = [F.tk, F.dec, F.proj, F.idea, F.room, F.reqSeg].join('|');
  // another filter was picked and the open item is not in it: the first one of the new list opens
  if (id && lastKey === location.hash && PCF !== f && ![...list.querySelectorAll('[data-id]')].some((e) => e.dataset.id === id)) { id = r.b = ''; history.replaceState(null, '', '#/' + a); }
  PCF = f; const view = pcTwo(list, (k) => (id && !x ? emptyBox() : PC2[a][1](k)), id, PC2[a][2]); return PCS ? { a, view } : null;
}
/* Opened from another page: its row may be far down the list. */
function pcShow() { const e = route().b && root.querySelector('.sp-l .picked'); if (!e) return; const b = e.getBoundingClientRect(); if (b.bottom > window.innerHeight - 20) window.scrollTo(0, Math.max(0, b.top + window.scrollY - window.innerHeight / 3)); }
/* Up and down keys go through the list. */
document.addEventListener('keydown', (e) => {
  const c = PCM > 1 && !sheetEl && /^Arrow(Up|Down)$/.test(e.key) && document.activeElement.closest('.sp-l [data-id]'); if (!c) return;
  const l = [...root.querySelectorAll('.sp-l [data-id]')].filter((x) => !x.closest('.lane')), n = l[l.indexOf(c) + (e.key === 'ArrowDown' ? 1 : -1)]; if (!n) return;
  e.preventDefault(); const b = n.querySelector('.open') || n; b.focus(); b.click();
});
/* A page that is one long column on a phone: the part from `a` up to `b` goes to the right of the rest. */
function pcCols(v, a, b, cls) {
  const k = PCM > 1 && v ? [...v.children] : [], i = k.findIndex((e) => e.matches(a)); if (i < 0) return v;
  let j = b ? k.findIndex((e, n) => n > i && e.matches(b)) : -1; if (j < 0) j = k.length;
  const hd = k.findIndex((e) => e.classList.contains('pagehead')), L = h('div'), R = h('div'); k.forEach((e, n) => { if (n > hd) (n >= i && n < j ? R : L).append(e); });
  v.append(h('div', { class: 'cols2 ' + (cls || '') }, L, R)); v.style.maxWidth = 'none'; return v;
}
/* A long text: its chapters on the left, always in sight. */
function pcToc(v) {
  const p = v.querySelector('.paper.story'), hs = p ? [...p.querySelectorAll('h3')] : []; if (hs.length < 3) return;
  const rest = [...v.children].filter((e) => !e.querySelector('.pagehead') && !e.classList.contains('pagehead')), box = h('div', { class: 'pc-read' });
  v.append(h('div', { class: 'pc-book' }, h('nav', { class: 'pc-toc', 'aria-label': t('pc_toc') }, hs.map((e) => h('button', { type: 'button', onclick: () => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 100, behavior: 'smooth' }) }, e.textContent))), box)); box.append(...rest);
}
/* The first page: what waits for me, my own work and the news side by side. */
function pcHome(g) {
  const a = g.children[0], k = [...a.children], i = k.findIndex((e) => e.matches('h2.rest')), af = g.querySelector('.after'), b = h('div', { class: 'stack flat' }); if (PCM < 2 || i < 0) return g;
  b.append(...k.slice(i)); if (af) { b.append(...af.childNodes); af.remove(); } a.after(b); g.classList.add('g3'); return g;
}
const PCLAY = {
  Timeline: (v) => { v.style.maxWidth = '1080px'; },
  ai: (v) => { v.style.maxWidth = '980px'; },
  Speak: (v) => pcCols(v, '.vstage ~ h2.sec, .sp-heard', '', 'soft'), Voice: (v) => pcCols(v, '.vstage, .vopts + .block', '', 'r'), Say: (v) => pcCols(v, 'h2.sec'), Activity: (v) => pcCols(v, '.pc-who ~ *', '', 'who'),
  Constitution: pcToc, Story: pcToc, Settings: (v) => { v.style.maxWidth = 'none'; v.classList.add('pc-set'); }, Reports: (v) => v.classList.add('pc-cards'), Devices: (v) => v.classList.add('pc-dev'), Register: (v) => v.classList.add('pc-reg'),
};

/* ------------------------------------------------------------------ login */
function renderLogin(err) {
  if (!err && canInstall() && !ls.get('hd_web')) return renderInstall();
  const inp = h('input', { maxlength: '10', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', inputmode: 'text', placeholder: '••••••••', 'aria-label': t('login_code'), 'aria-describedby': 'loginMsg' });
  const msg = h('div', { class: 'err', id: 'loginMsg', role: 'alert' }, err || '');
  const lab = h('span', null, t('login_btn')), btn = h('button', { class: 'go' }, lab, I('chev'));
  const bad = (m) => { msg.textContent = m; inp.setAttribute('aria-invalid', 'true'); };
  const submit = async () => {
    const code = inp.value.trim().toUpperCase(); if (code.length < 4) { bad(t('login_bad')); inp.focus(); return; }
    btn.disabled = true; lab.textContent = t('loading');
    ls.set(KEY.code, code);
    try { const u = await api('login'); if (!ls.get('hd_tour')) ls.set('hd_tour', 'go'); if (u.lang && !ls.get(KEY.lang)) lang = u.lang; D = null; LOAD_ERR = null; render(); load(); }
    catch (e) {
      if (/^device_/.test(e.message)) { gateFrom(e.message); return; }
      ls.del(KEY.code); bad((e.message === 'auth_invalid') ? t('login_bad') : errMsg(e)); btn.disabled = false; lab.textContent = t('login_btn');
    }
  };
  btn.addEventListener('click', submit); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); }); inp.addEventListener('input', () => { inp.removeAttribute('aria-invalid'); msg.textContent = ''; });
  splash([h('p', null, t('login_sub')), inp, msg, btn, h('div', { class: 'help' }, t('login_help')), CFG.demo ? h('div', { class: 'help' }, 'Demo: DEMO01') : null]);
  setTimeout(() => inp.focus(), 100);
}
function langSwitch(light) {
  const b = (code, label) => h('button', { class: lang === code ? 'on' : null, lang: code, 'aria-pressed': String(lang === code), onclick: () => setLang(code) }, label);
  return h('div', { class: 'langsw' + (light ? ' light' : '') }, b('si', 'සිංහල'), b('en', 'English'));
}
function setLang(code) { lang = code; ls.set(KEY.lang, code); render(); if (D && D.me) api('setProfile', { lang: code }).catch(() => {}); }
async function logout() { ls.del('hd_bday'); ls.del('hd_wish'); if (ls.get('hd_push')) await Promise.race([disablePush(), new Promise((r) => setTimeout(r, 4000))]); GATE = null; ls.del(KEY.code); ls.del(KEY.data); ls.del(LS.drafts); ls.del(LS.seen); ls.del(DKEY); if (DK) clearTimeout(DK.timer); DK = null; BK.Letters = null; PK = null; TL = { tab: '', ask: '', rep: '' }; ls.del(BKEY); ls.del(OKEY); OUTBOX = null; if (BD) clearTimeout(BD.timer); BD = null; D = null; LOAD_ERR = null; closeSheet(); go('#/home'); render(); }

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
  const g = GATE, other = () => h('button', { class: 'quiet', onclick: logout }, t('dv_other_code'));
  const goBtn = (label, icon) => h('button', { class: 'go' }, h('span', null, label), icon ? I(icon) : null);
  const wrap = (...kids) => splash([...kids, other()]);
  if (g.step === 'sending' || g.step === 'start') return wrap(h('h2', null, t('dv_title')), h('p', { role: 'status' }, t('dv_sending')));
  if (g.step === 'pending') {
    const btn = goBtn(t('dv_check'), 'refresh');
    btn.onclick = async () => { btn.disabled = true; try { await api('login'); gateDone(); } catch (e) { btn.disabled = false; if (e.message === 'device_revoked') { GATE = { step: 'revoked' }; render(); } else toast(e.message === 'device_pending' ? t('dv_still') : errMsg(e), 3500); } };
    return wrap(h('div', { class: 'gate-ic' }, I('clock')), h('h2', null, t('dv_pending_t')), h('p', null, t('dv_pending_d')), h('div', { class: 'gate-dev' }, I('phone'), devLabel()), btn);
  }
  if (g.step === 'revoked') return wrap(h('div', { class: 'gate-ic stop' }, I('lock')), h('h2', null, t('dv_revoked_t')), h('p', null, t('dv_revoked_d')));
  // otp
  const inp = h('input', { maxlength: '6', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '••••••', 'aria-label': t('dv_otp'), 'aria-describedby': 'otpMsg' });
  const msg = h('div', { class: 'err', id: 'otpMsg', role: 'alert' }, g.msg || '');
  const btn = goBtn(t('dv_verify'), 'chev'), lab = btn.firstChild;
  const submit = async () => {
    const otp = inp.value.replace(/\D/g, ''); if (otp.length !== 6) { msg.textContent = t('e_otp_wrong'); return; }
    btn.disabled = true; lab.textContent = t('loading');
    try { const r = await api('devVerify', { otp }); if (r.step === 'ok') return gateDone(); GATE = { step: 'pending' }; render(); }
    catch (e) { btn.disabled = false; lab.textContent = t('dv_verify'); msg.textContent = errMsg(e); }
  };
  btn.onclick = submit; inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  inp.addEventListener('input', () => { if (inp.value.replace(/\D/g, '').length === 6) submit(); });
  setTimeout(() => inp.focus(), 100);
  return wrap(h('h2', null, t('dv_title')), h('p', null, g.email ? t('dv_sent', g.email) : t('dv_sent_noaddr')), inp, msg, btn,
    h('button', { class: 'quiet', onclick: gateSend }, t('dv_resend')), h('div', { class: 'help' }, t('dv_help')));
}

/* ------------------------------------------------------------------ V11 · appearance and small shared pieces */
const WEEK = { si: ['ඉරිදා', 'සඳුදා', 'අඟහරුවාදා', 'බදාදා', 'බ්‍රහස්පතින්දා', 'සිකුරාදා', 'සෙනසුරාදා'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] };
const LS = { theme: 'hd_theme', hide: 'hd_hide', mini: 'hd_mini', seen: 'hd_seen', drafts: 'hd_drafts' };
let HIDE = ls.get(LS.hide) === '1', LOAD_ERR = null, lastKey = null, FMONTH = null;
const V_KNOWN = (a) => a === 'home' || a === 'menu' || a === 'more' || a === 'ai' || a in TITLES || a in DETAIL;
/* Day is the default for everyone; night or "follow the device" only when the person has chosen it. */
const themePref = () => ls.get(LS.theme) || 'day';
const sysDark = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : { matches: false };
function applyTheme() {
  const dark = themePref() === 'night' || (themePref() === 'system' && sysDark.matches);
  document.body.classList.toggle('dark', dark);
  document.body.classList.toggle('mini', ls.get(LS.mini) === '1' && !PCM);
  const mt = document.querySelector('meta[name="theme-color"]'); if (mt) mt.content = dark ? '#09162C' : '#0B1933';
}
function setTheme(v) { ls.set(LS.theme, v); render(); }
if (sysDark.addEventListener) sysDark.addEventListener('change', () => { if (themePref() === 'system') render(); });
const railOpen = () => ls.get(LS.mini) !== '1';
/* The button always says what it will do next, and carries the present state for screen readers. */
function railState() { const b = document.getElementById('railBtn'); if (!b) return; const s = t(railOpen() ? 'rail_close' : 'rail_open'); b.setAttribute('aria-expanded', String(railOpen())); b.setAttribute('aria-label', s); b.title = s; }
function toggleRail() { ls.set(LS.mini, railOpen() ? '1' : '0'); applyTheme(); railState(); }
function toggleHide() { HIDE = !HIDE; ls.set(LS.hide, HIDE ? '1' : '0'); render(); }
/* Hide amounts: everything drawn on screen goes through cash() / words(). money() is the plain formatter and is only for
   a report the person has deliberately opened (see reveal) and for the figures behind it. */
const MASK = '••••';
const cash = (n, sign) => HIDE ? MASK : (sign ? sign + ' ' : '') + money(n);
const words = (s) => HIDE ? String(s || '').replace(/(?:Rs\.?|LKR|රු\.?|රුපියල්)\s*\d[\d,]*(?:\.\d+)?(?:\s*\/=)?|\d[\d,]*(?:\.\d+)?\s*\/=/gi, MASK) : s;
/* Runs fn at once when amounts are visible; otherwise asks first. The setting itself stays on. */
function reveal(fn) {
  if (!HIDE) return fn();
  openSheet([h('h3', null, t('hidden_t')), h('p', { class: 'meta', style: 'margin-bottom:14px' }, t('reveal_d')), h('div', { class: 'two' }, h('button', { class: 'btn', onclick: closeSheet }, t('cancel')), h('button', { class: 'btn primary', onclick: () => { closeSheet(); setTimeout(fn, 30); } }, I('eye'), t('reveal_go')))]);
}
/* Another tab of the app changed the setting: close anything that may show an amount and redraw. */
window.addEventListener('storage', (e) => { if (e.key !== LS.hide) return; HIDE = e.newValue === '1'; closeSheet(); document.querySelectorAll('.report-wrap').forEach((x) => x.remove()); render(); });
const shortDate = (d) => { if (!d) return ''; const m = monShort(d), dd = Number(d.slice(8, 10)); return lang === 'en' ? dd + ' ' + m : m + (/^(ජන|පෙබ|අගෝ|සැප්|ඔක්|නොවැ|දෙසැ)$/.test(m) ? '. ' : ' ') + dd; };
const fullDate = (d) => lang === 'en' ? Number(d.slice(8, 10)) + ' ' + MONTHS.en[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4) : prettyDate(d);
/* 20:00 -> රාත්‍රී 8.00 / 8:00 pm; anything else (free text) is shown as it was written */
const clock = (v) => { const m = /^(\d{1,2}):(\d\d)/.exec(v || ''); if (!m) return v || ''; const hh = Number(m[1]), h12 = hh % 12 || 12; return lang === 'en' ? h12 + ':' + m[2] + (hh < 12 ? ' am' : ' pm') : (hh < 12 ? 'පෙ.ව. ' : hh < 18 ? 'ප.ව. ' : 'රාත්‍රී ') + h12 + '.' + m[2]; };
const firstName = (n) => String(n || '').split(/\s+/).filter((w) => w && !/\.$/.test(w))[0] || '';
const buzz = () => { try { navigator.vibrate && navigator.vibrate(12); } catch (e) {} };
function tabs(list, cur, pick) {
  return h('div', { class: 'tabs n' + list.length, role: 'group' }, list.map(([v, label, n]) => h('button', { class: cur === v ? 'on' : null, 'aria-pressed': String(cur === v), onclick: () => pick(v) }, h('span', null, label), n != null ? h('i', null, '· ' + n) : null)));
}
function item(title, sub, fn, extra) { return h('button', { class: 'item', onclick: fn }, h('span', null, title, sub ? h('small', null, sub) : null), extra || null, I('chev', 'go')); }
function meter(done, all) { const pct = all ? Math.round(100 * done / all) : 0; return h('div', null, h('div', { class: 'meter-top' }, h('small', { class: 'meta' }, t('done_tasks') + ' · ' + done + ' / ' + all), h('b', null, pct + '%')), h('div', { class: 'meter', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': t('done_tasks') }, h('i', { style: 'width:' + pct + '%' }))); }
function stateBox(kind, icon, title, text, label, fn) { return h('div', { class: 'state ' + kind, role: kind === 'error' ? 'alert' : null }, h('div', { class: 'ic' }, I(icon)), h('h3', null, title), h('p', null, text || ''), label ? h('button', { class: 'btn primary', onclick: fn }, label) : null); }
function ledger(label, amount, o) {
  o = o || {};
  return h('section', { class: 'ledger' }, h('span', { class: 'crest', 'aria-hidden': 'true' }), h('div', { class: 'bar' }, h('div', null, h('small', null, label), h('div', { class: 'amount' }, amount)),
    o.side || h('button', { class: 'iconbtn', 'aria-label': t(HIDE ? 'show_amounts' : 'hide_amounts'), title: t(HIDE ? 'show_amounts' : 'hide_amounts'), onclick: toggleHide }, I(HIDE ? 'eyeoff' : 'eye'))), o.foot ? h('small', { style: 'margin-top:10px' }, o.foot) : null);
}
function splash(body, inst) {
  document.body.classList.remove('home-top');
  root.replaceChildren(h('main', { class: 'splash', style: 'width:auto;max-width:none;margin:0;padding:34px 20px' }, h('div', { class: 'loader' + (body ? '' : ' on') }, [0, 1].map(() => h('img', { src: 'icons/seal.webp', alt: '', width: 112, height: 112 }))), h('h1', null, t('appName')), h('div', { class: 'caps' }, 'HETA DAKMA FOUNDATION'),
    body ? h('div', { class: 'signin' }, body, !inst && canInstall() ? h('button', { class: 'btn ghost onnavy', style: 'width:100%;margin-top:14px', onclick: () => { ls.del('hd_web'); renderInstall(); } }, I('download'), ' ' + t('install')) : null) : h('p', { class: 'sr', role: 'status' }, t('loading')), body ? langSwitch(false) : null));
}
/* First load: the branded opening screen while the data comes in; if it cannot come in, say so and offer a retry. */
function renderOpening() {
  if (!LOAD_ERR) return splash(null);
  splash([h('h2', { role: 'alert' }, t('st_load_t')), h('p', null, LOAD_ERR), h('button', { class: 'go', onclick: () => { LOAD_ERR = null; render(); load(); } }, I('refresh'), t('retry')), h('button', { class: 'quiet', onclick: logout }, t('dv_other_code'))]);
}
/* Back to where the page belongs, in the page heading (all pages except the four main ones). */
function backLink(main, title, r) {
  const up = { Tasks: 'Tasks', Meetings: 'Meetings', Minutes: 'Minutes', Projects: 'Projects', Finance: 'Finance', Members: 'Members', Spend: 'Spend', Assets: 'Assets', Polls: 'Polls', Topics: (findItem('Topics', r.b) || {}).status === 'decided' ? 'Decisions' : 'Topics' }[r.a];
  const btn = h('button', { class: 'pill-btn backbtn', onclick: () => (r.b && up ? go('#/' + up) : r.a === 'Fees' || (r.a === 'Mine' && !r.b) ? go('#/Finance') : r.a === 'Mine' ? go('#/Mine') : r.a === 'Letters' && r.b ? go('#/Letters') : r.a === 'ai' || r.a === 'Desk' ? go('#/Meetings/' + r.b) : go('#/home')) }, I('back'), h('span', null, r.b && up ? t({ Tasks: 'tasks', Meetings: 'meetings', Minutes: 'minutes_lib', Projects: 'projects', Finance: 'finance', Members: 'members', Spend: 'ex_t', Assets: 'as_t', Polls: 'polls', Topics: 'topics_decisions', Decisions: 'decisions' }[up]) : r.a === 'Fees' || (r.a === 'Mine' && !r.b) ? t('finance') : r.a === 'Mine' ? t('my_t') : r.a === 'Letters' && r.b ? t('lt_title') : r.a === 'ai' || r.a === 'Desk' ? t('meeting') : t('nav_home')));
  const plain = PCM && !['ai', 'Desk'].includes(r.a) && !r.b;
  let ph = main.querySelector('.pagehead');
  if (!ph) { ph = h('div', { class: 'pagehead' }, h('h1', null, title)); main.firstChild.prepend(ph); }
  if (plain) return;
  let acts = ph.querySelector('.ph-actions'); if (!acts) { acts = h('div', { class: 'ph-actions' }); acts.append(...[...ph.children].filter((e) => e.tagName === 'BUTTON')); ph.append(acts); }
  acts.prepend(btn);
}
/* A redraw replaces the page, so put the keyboard focus back on the same control. */
function focusKey(el) { el = el || document.activeElement; if (!el || el === document.body || !root.contains(el) || !/^(BUTTON|A)$/.test(el.tagName) && el.getAttribute('role') !== 'button') return null; const k = (el.closest('.rail') ? 'r' : el.closest('.tabbar') ? 'b' : el.closest('.top') ? 't' : 'm'), c = String(el.className).split(' ')[0]; const list = [...root.querySelectorAll(el.tagName.toLowerCase())]; return { tag: el.tagName, c, k, text: (el.getAttribute('aria-label') || el.textContent).replace(/[\d·\s]+/g, ''), i: list.indexOf(el) }; }
function refocus(f) { if (!f || sheetEl) return; const list = [...root.querySelectorAll(f.tag.toLowerCase())]; const name = (e) => (e.getAttribute('aria-label') || e.textContent).replace(/[\d·\s]+/g, ''); const el = (list[f.i] && name(list[f.i]) === f.text && list[f.i]) || list.find((e) => name(e) === f.text); if (el) el.focus({ preventScroll: true }); }
let LAB = 0;
function tieLabels(box) { box.querySelectorAll('.field').forEach((f) => { const l = f.querySelector('label'), c = f.querySelector('input,select,textarea'); if (l && c && !l.htmlFor && !c.getAttribute('aria-label')) { if (!c.id) c.id = 'c' + (++LAB); l.htmlFor = c.id; } }); }
function onScroll() { const tb = root.querySelector('.top'); if (tb) tb.classList.toggle('solid', window.scrollY > 60); }
window.addEventListener('scroll', onScroll, { passive: true });

/* ------------------------------------------------------------------ V11 · tasks: tick, undo, swipe, long press */
async function finishTask(x) {
  buzz(); const was = x.status, r = await save('Tasks', Object.assign({}, x, { status: was === 'done' ? 'todo' : 'done' }), ' ');
  if (!r) return;
  toast(t(was === 'done' ? 'reopened' : 'task_done'), 0, () => save('Tasks', Object.assign({}, r, { status: was || 'todo' }), t('undone')));
}
let DRAG = null, noClick = 0;
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || sheetEl) return;
  const row = e.target.closest && e.target.closest('.todo'); if (!row || e.target.closest('.tick')) return;
  DRAG = { x: e.clientX, y: e.clientY, row, dx: 0, timer: setTimeout(() => { if (!DRAG) return; const x = findItem('Tasks', DRAG.row.dataset.id); DRAG = null; buzz(); noClick = Date.now() + 600; if (x) openForm('Tasks', x); }, 550) };
});
function endDrag(cancel) { if (!DRAG) return; clearTimeout(DRAG.timer); const { row, dx } = DRAG; DRAG = null; row.style.transform = ''; row.classList.remove('sliding'); if (dx > 12) noClick = Date.now() + 400; if (!cancel && dx > 76) { const x = findItem('Tasks', row.dataset.id); if (x) finishTask(x); } }
document.addEventListener('pointermove', (e) => { if (!DRAG) return; const x = e.clientX - DRAG.x, y = e.clientY - DRAG.y; if (Math.abs(y) > 12 && Math.abs(y) > Math.abs(x)) return endDrag(true); if (Math.abs(x) > 8 || Math.abs(y) > 8) clearTimeout(DRAG.timer); if (x > 8) { DRAG.dx = x; DRAG.row.style.transform = 'translateX(' + Math.min(95, x) + 'px)'; DRAG.row.classList.add('sliding'); } });
document.addEventListener('pointerup', () => endDrag(false)); document.addEventListener('pointercancel', () => endDrag(true));
document.addEventListener('click', (e) => { if (Date.now() < noClick && e.target.closest('.todo')) { e.stopPropagation(); e.preventDefault(); } }, true);
/* pull down at the top of a page to refresh */
let PULL = null; const pullEl = h('div', { id: 'pull', hidden: true });
document.body.append(pullEl);
document.addEventListener('touchstart', (e) => { PULL = D && !sheetEl && !document.querySelector('.report-wrap') && window.scrollY <= 0 && !e.target.closest('.todo,.tabbar,.ftable-wrap,textarea,input') ? e.touches[0].clientY : null; }, { passive: true });
document.addEventListener('touchmove', (e) => { if (PULL === null) return; const y = e.touches[0].clientY - PULL; pullEl.hidden = y <= 24; pullEl.dataset.go = y > 84 ? '1' : ''; pullEl.textContent = t(y > 84 ? 'pull_go' : 'pull_more'); }, { passive: true });
document.addEventListener('touchend', async () => { if (PULL !== null && pullEl.dataset.go) { buzz(); pullEl.textContent = t('refreshing'); await load(false, true); } pullEl.hidden = true; pullEl.dataset.go = ''; PULL = null; });

/* ------------------------------------------------------------------ V11 · notifications, profile, card, menu, search */
function alertsList() {
  const out = [], lim = new Date(new Date(today()).getTime() + 7 * 86400000).toISOString().slice(0, 10);
  myTasks().filter((x) => x.dueDate && x.dueDate <= today()).sort(byDue).forEach((x) => out.push({ k: 'T' + x.id + x.dueDate, el: () => taskCard(x) }));
  pollsToVote().forEach((p) => out.push({ k: 'P' + p.id, el: () => item(p.question, t('vote_now'), () => go('#/Polls/' + p.id)) }));
  D.Meetings.filter((m) => m.date >= today() && m.date <= lim).forEach((m) => out.push({ k: 'M' + m.id + m.date, el: () => item(m.title, t('next_meeting') + ' · ' + prettyDate(m.date) + (m.time ? ' · ' + clock(m.time) : ''), () => go('#/Meetings/' + m.id)) }));
  (D.Applications || []).filter((a) => a.status === 'new').forEach((a) => out.push({ k: 'A' + a.id, el: () => item(a.name, t('new_app'), () => { F.reqSeg = 'apps'; go('#/Requests'); }) }));
  return out;
}
function alertsUnread() { if (!D) return false; let seen = []; try { seen = JSON.parse(ls.get(LS.seen) || '[]'); } catch (e) {} return alertsList().some((a) => !seen.includes(a.k)); }
const inDialog = (el) => { el.addEventListener('click', (e) => { if (e.target.closest('.open,.item') && sheetEl) setTimeout(closeSheet, 0); }); return el; };
function alertsPanel() {
  const l = alertsList(); ls.set(LS.seen, JSON.stringify(l.map((a) => a.k))); render();
  openSheet([h('h3', null, t('alerts')), l.length ? inDialog(h('div', null, l.map((a) => a.el()))) : stateBox('success', 'check', t('alerts_none'), t('alerts_none_d'))]);
}
function profilePanel() {
  const th = themePref();
  openSheet([h('h3', null, t('my_account')), h('div', { class: 'person' }, h('span', { class: 'avatar' }, initials(me())), h('span', { class: 'who' }, me(), h('small', null, L('role', D.me.role)))),
    h('div', { class: 'meta' }, t('appearance')), tabs([['day', t('th_day')], ['night', t('th_night')], ['system', t('th_system')]], th, (v) => { ls.set(LS.theme, v); render(); profilePanel(); }),
    inDialog(h('div', null, item(t('card'), t('card_d'), () => setTimeout(cardPanel, 30)), item(t('devices'), t(D.me.admin ? 'devices_admin_d' : 'devices_d'), () => go('#/Devices')), item(t('settings'), t('settings_d'), () => go('#/Settings')), PCM ? [item(t('drafts'), t('drafts_d'), () => setTimeout(draftsPanel, 30)), item(t('refresh'), t('pc_ref'), () => { toast(t('refreshing')); load(false, true); })] : null)),
    h('button', { class: 'btn', style: 'margin-top:16px', onclick: () => { closeSheet(); logout(); } }, I('logout'), t('logout'))]);
}
/* The card shows only what the records hold: there is no official membership number yet, so none is printed. */
function cardPanel(m) {
  m = m && m.name ? m : (memberOf(me()) || { name: me(), role: D.me.role });
  openSheet([h('h3', null, t('card')), h('div', { class: 'idcard' }, h('span', { class: 'crest', 'aria-hidden': 'true' }), h('div', { class: 'row', style: 'align-items:center' }, h('img', { src: 'icons/seal.webp', alt: '', width: 50, height: 50 }), h('div', { class: 'caps' }, 'HETA DAKMA', h('br'), 'FOUNDATION')),
    h('h2', null, m.name), h('small', null, L('role', m.role || 'member')), h('div', { class: 'caps', style: 'margin-top:22px' }, 'MEMBER' + (m.joinedDate ? '  ·  SINCE ' + m.joinedDate.slice(0, 4) : '')))]);
}
const DRAFTS = () => { try { return JSON.parse(ls.get(LS.drafts) || '[]'); } catch (e) { return []; } };
const setDrafts = (l) => ls.set(LS.drafts, JSON.stringify(l.slice(0, 20)));
function draftTitle(d) { return d.item.title || d.item.question || d.item.name || d.item.description || t(FORMS[d.type].title); }
function draftsPanel() {
  const l = DRAFTS().filter((d) => FORMS[d.type]);
  openSheet([h('h3', null, t('drafts')), h('p', { class: 'meta' }, t('drafts_d')), l.length ? h('div', null, l.map((d) => h('div', { class: 'row', style: 'align-items:center;gap:4px' }, h('div', { class: 'grow' }, item(draftTitle(d), t(FORMS[d.type].title) + ' · ' + ago(d.at), () => { closeSheet(); setTimeout(() => openForm(d.type, Object.assign({}, d.item, { _draft: d.id })), 60); })),
    h('button', { class: 'iconbtn', 'aria-label': t('delete') + ': ' + draftTitle(d), onclick: () => { setDrafts(DRAFTS().filter((x) => x.id !== d.id)); draftsPanel(); } }, I('x'))))) : stateBox('small', 'edit', t('drafts_none'), t('drafts_none_d')),
    h('button', { class: 'btn primary', style: 'margin-top:14px', onclick: () => { closeSheet(); setTimeout(quickAdd, 60); } }, I('plus'), t('new_entry'))]);
}
/* Find first, then every page once, in the area it belongs to. */
function menuBody(all) {
  const tile = (icon, label, fn, n, full) => h('button', { 'aria-label': (full || label) + (n ? ' · ' + n : ''), title: full && full !== label ? full : null, onclick: () => { closeSheet(); fn(); } }, h('b', { class: 'ic' }, I(icon), n ? h('i', null, n > 99 ? '99+' : n) : null), h('span', null, label));
  const g = (k) => () => go('#/' + k), late = (fn) => () => setTimeout(fn, 60);
  const few = [['Mine', 'user', 'my_t'], ['Members', 'users', 'members'], ['Constitution', 'shield', 'constitution'], ['Settings', 'gear', 'settings']].filter((x) => !basicOut(x[0]));
  const areas = () => NAV().filter((x) => !x.solo).map((x) => h('section', { class: 'area', 'aria-label': t(x.g) }, h('div', { class: 'menu-g' }, t(x.g)), h('div', { class: 'tiles2' },
      x.own ? [tile('idcard', t('card'), late(cardPanel)), tile('edit', t('drafts'), late(draftsPanel), DRAFTS().length)] : null,
      x.items.map(([k, icon, label, n]) => tile(icon, k === 'Fees' ? t('fees_s') : shortName(k, label), g(k), n, t(label))),
      x.own ? tile('refresh', t('m_Refresh'), () => { toast(t('refreshing')); load(false, true); }, 0, t('refresh')) : null)));
  return [h('button', { class: 'person', onclick: () => { closeSheet(); setTimeout(profilePanel, 60); } }, h('span', { class: 'avatar' }, initials(me())), h('span', { class: 'who' }, me(), h('small', null, L('role', D.me.role))), I('chev')),
    h('button', { class: 'findbar', onclick: () => { closeSheet(); setTimeout(lookup, 60); } }, I('search'), h('span', null, t('find_all'))),
    NAV().filter((x) => x.solo).map((x) => h('button', { class: 'findbar saybar', 'aria-label': t(x.g) + (x.items[0][3] ? ' · ' + x.items[0][3] : ''), onclick: () => { closeSheet(); go('#/' + x.k); } }, I(x.icon), h('span', null, t(x.g)), x.items[0][3] ? h('b', null, x.items[0][3]) : I('chev'))),
    simple() ? [h('div', { class: 'tiles2 sv-few' }, few.map(([k, icon, label]) => tile(icon, shortName(k, label), g(k), 0, t(label)))), h('details', { class: 'more-f sv-all', open: all === true }, h('summary', null, t('sv_all'), I('chev')), areas())] : areas(), viewSwitch()];
}
/* All menu tiles share one height: the tallest one's, whichever group it is in (56 px or more; grows with larger text). */
let tileRO = null;
function evenTiles(box) {
  const tiles = [...box.querySelectorAll('.tiles2 button')]; if (!tiles.length) return;
  const fit = () => { box.style.removeProperty('--menu-tile'); const m = Math.ceil(Math.max(...tiles.map((b) => b.getBoundingClientRect().height / (Number(getComputedStyle(b).scale) || 1)))); box.style.setProperty('--menu-tile', m + 'px'); };
  fit(); if (tileRO) tileRO.disconnect();
  if ('ResizeObserver' in window) { tileRO = new ResizeObserver(() => requestAnimationFrame(() => box.isConnected && fit())); tiles.forEach((b) => tileRO.observe(b.lastChild)); tileRO.observe(box); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => box.isConnected && fit());
}
function openMenu(all) { openSheet([h('h3', null, t('menu')), menuBody(all)]); }
const norm = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/[\u200b-\u200d]/g, '');
function finderList() {
  const o = [], add = (k, label, title, text, fn, sub) => { if (title) o.push({ k, label, title, text: norm(title + ' ' + text.filter(Boolean).join(' ')), fn, sub }); };
  (D.Projects || []).forEach((x) => add('proj', t('projects'), x.title, [x.description, x.why, x.notes, x.owner], () => go('#/Projects/' + x.id), L('projStatus', x.status)));
  D.Topics.forEach((x) => add('dec', x.decision || x.status === 'decided' ? t('tl_decision') : t('topic'), x.title, [plainText(x.details), x.decision, x.raisedBy], () => go('#/Topics/' + x.id), x.decisionDate ? shortDate(x.decisionDate) : ''));
  D.Tasks.forEach((x) => add('task', t('task'), x.title, [plainText(x.details), x.owner], () => go('#/Tasks/' + x.id), x.owner));
  D.Meetings.forEach((x) => { add('meet', t('meeting'), x.title, [x.agenda, x.place, prettyDate(x.date)], () => go('#/Meetings/' + x.id), prettyDate(x.date)); if (x.minutes) add('meet', t('minutes'), x.title, [x.minutes], () => go('#/Minutes/' + x.id), prettyDate(x.date)); });
  D.Polls.forEach((x) => add('other', t('tl_poll'), x.question, x.options || [], () => go('#/Polls/' + x.id)));
  D.Members.forEach((x) => add('other', t('member'), x.name, [x.nameEn, L('role', x.role), x.phone], () => go('#/Members/' + x.id), L('role', x.role)));
  D.Finance.forEach((x) => add('other', t('finance'), words(fDesc(x)), [L('finCat', x.category), x.member, x.receipt], () => go('#/Finance/' + x.id), fDate(x)));
  (D.Registration || []).forEach((x) => add('other', t('registration'), x.title, [x.org, x.details, x.why, x.nextAction], () => pcGo('Registration', x, () => regSheet(x)), prettyDate(x.date)));
  (D.Contacts || []).forEach((x) => add('other', t('contacts'), x.name, [x.org, x.role, x.stance, x.notes], () => pcGo('Contacts', x, () => contactSheet(x)), x.org));
  (D.Ideas || []).forEach((x) => add('other', t('ideas'), x.title, [x.details, x.proposedBy], () => pcGo('Ideas', x, () => ideaSheet(x))));
  (D.Officers || []).forEach((x) => add('other', t('officers'), x.name, [L('position', x.position), x.notes], () => go('#/Officers'), L('position', x.position)));
  [...NAV().flatMap((g) => g.items), ...(micOn() ? [['Speak', 'mic', 'speak'], ['Voice', 'mic', 'sp_sum']] : [])].forEach(([k, , label]) => add('other', t('page'), t(label), [I18N.en[label], I18N.si[label]], () => go('#/' + k)));
  return o;
}
function finderBody(inPage) {
  const all = finderList(), filt = h('div'), res = h('div', { class: 'results', 'aria-live': 'polite' });
  let scope = F.scope || 'all';
  const draw = () => {
    const q = norm((F.q || '').trim()).split(/\s+/).filter(Boolean);
    const l = all.filter((x) => (scope === 'all' || x.k === scope) && q.every((w) => x.text.includes(w)));
    filt.replaceChildren(tabs([['all', t('f_all')], ['proj', t('projects')], ['dec', t('decisions')], ['task', t('tasks')], ['meet', t('meetings')], ['other', t('other')]], scope, (v) => { scope = F.scope = v; draw(); }));
    res.replaceChildren(h('div', { class: 'meta' }, t('results') + ' · ' + l.length), ...(l.length ? l.slice(0, 60).map((x) => item(x.title, x.label + (x.sub ? ' · ' + x.sub : ''), () => { closeSheet(); setTimeout(x.fn, 30); })) : [stateBox('small', 'search', t('no_results'), '', t('clear_search'), () => { F.q = inp.value = ''; draw(); inp.focus(); })]));
  };
  const inp = h('input', { type: 'search', autocomplete: 'off', 'aria-label': t('search'), placeholder: t('search_ph'), value: F.q || '', oninput: (e) => { F.q = e.target.value; draw(); } });
  draw(); setTimeout(() => inp.focus(), 60);
  return inPage ? h('div', null, inp, filt, res) : [inp, filt, res];
}
function lookup() { F.q = ''; F.scope = 'all'; openSheet([h('h3', null, t('search')), finderBody()], 'finder'); }
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && D && !sheetEl && !GATE) { e.preventDefault(); lookup(); } });

/* ------------------------------------------------------------------ V11 · home lane, meetings, decisions, projects, fund */
const nextMeet = () => D.Meetings.filter((x) => x.date >= today()).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
function nextMeeting(withLink) {
  const m = nextMeet();
  if (!m) return h('section', null, h('h2', { class: 'sec' }, t('next_meeting')), emptyBox(t('no_meeting')));
  const days = Math.round((new Date(m.date) - new Date(today())) / 86400000);
  return h('section', null, h('h2', { class: 'sec' }, t('next_meeting')), h('div', { class: 'date link', onclick: () => go('#/Meetings/' + m.id) }, h('div', { class: 'd' }, monShort(m.date), h('strong', null, Number(m.date.slice(8, 10)))), h('div', null, h('b', null, m.title), h('small', null, [clock(m.time), m.place].filter(Boolean).join(' · ')), withLink ? null : h('small', null, days ? t('days_left', days) : t('f_today')))), withLink && !rvA(m) ? null : rvBox(m, true),
    withLink ? h('button', { class: 'btn', style: 'margin-top:12px', onclick: () => go('#/Meetings') }, t('see_meetings')) : null);
}
/* ---------- installing the app: every browser gets the way that works in it ---------- */
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
const isApp = () => navigator.standalone === true || ['standalone', 'fullscreen', 'minimal-ui'].some((m) => matchMedia('(display-mode: ' + m + ')').matches);
function browserIs(ua, brands) {
  const all = ua + ' ' + (brands || []).map((b) => b.brand).join(' ');
  if (/DuckDuckGo|Ddg\//i.test(all)) return 'DuckDuckGo';
  if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|WhatsApp|MicroMessenger|GSA\//.test(ua) || /Android.*; wv\)/.test(ua)) return 'inapp';
  if (/SamsungBrowser/.test(ua)) return 'Samsung Internet';
  if (/Edg(A|iOS)?\//.test(ua)) return 'Edge';
  if (/OPR\/|OPT\/|OPiOS|Opera/.test(ua)) return 'Opera';
  if (/Firefox\/|FxiOS/.test(ua)) return 'Firefox';
  if (/Brave/.test(all) || (navigator.brave && ua === navigator.userAgent)) return 'Brave';
  if (/CriOS|Chrome\//.test(ua)) return 'Chrome';
  return /Safari\//.test(ua) ? 'Safari' : '';
}
/* { name, steps, note }, or null where nothing can be installed (Firefox and DuckDuckGo on a computer). */
function installWay(ua, ios, brands) {
  const name = browserIs(ua, brands), droid = /Android/.test(ua);
  if (name === 'inapp') return { name: '', steps: ['in_w1', 'in_w2', 'in_w3'], copy: true };
  if (ios) return { name, steps: name === 'Safari' ? ['in_s1', 'in_s2', 'in_s3'] : ['in_s1', 'in_s2', 'in_s3', 'in_s4'], copy: name !== 'Safari' };
  if (droid) return { name, steps: ['in_a1', 'in_a2', 'in_a3'], prompt: !['Firefox', 'DuckDuckGo'].includes(name), short: name === 'DuckDuckGo' };
  if (name === 'Firefox' || name === 'DuckDuckGo') return null;
  if (name === 'Safari') return { name, steps: ['in_m1', 'in_m2'] };
  return { name, steps: ['in_d1', 'in_d2'], prompt: true };
}
const WAY = isApp() ? null : installWay(navigator.userAgent, IOS, navigator.userAgentData && navigator.userAgentData.brands);
let instWait = false, instDone = false;
const canInstall = () => !isApp() && !instDone && !!(installEvt || WAY);
async function copyLink() {
  const u = location.origin + location.pathname;
  try { await navigator.clipboard.writeText(u); } catch (e) { const i = h('textarea', { style: 'position:fixed;opacity:0' }); i.value = u; (sheetEl || document.body).append(i); i.select(); document.execCommand('copy'); i.remove(); }
  toast(t('in_copied'));
}
function installBody(redraw) {
  const W = WAY || { name: '', steps: [] };
  return [installEvt || W.prompt ? h('button', { class: 'go', onclick: () => { if (installEvt) doInstall(); else { instWait = true; redraw(); } } }, I('download'), t('in_go')) : null,
    instWait && !installEvt ? h('p', { class: 'in-wait', role: 'status' }, t('in_wait')) : null,
    installEvt ? null : h('div', { class: 'in-steps' }, h('b', null, W.name ? t('in_how', W.name) : t('install')), h('ol', null, W.steps.map((k) => h('li', null, t(k)))), W.short ? h('p', null, t('in_short', W.name)) : null),
    W.copy ? h('button', { class: 'btn ghost onnavy', onclick: copyLink }, I('copy'), ' ' + t('in_copy')) : null];
}
/* First thing a link opens in a browser. */
function renderInstall() {
  if (instDone) return splash([h('h2', { role: 'status' }, t('in_done_t')), h('p', null, t('in_done')), h('button', { class: 'quiet', onclick: skipInstall }, t('in_skip'))], true);
  splash([h('h2', null, t('install')), h('p', null, t('in_sub')), installBody(renderInstall), h('button', { class: 'quiet', onclick: skipInstall }, t('in_skip'))], true);
}
function skipInstall() { ls.set('hd_web', '1'); instDone = false; renderLogin(); }
function installSheet() { if (installEvt) return doInstall(); openSheet([h('h3', null, t('install')), h('div', { class: 'in-sheet' }, installBody(() => { closeSheet(); installSheet(); }), h('button', { class: 'btn ghost', onclick: () => { ls.set('hd_ios_tip', '1'); closeSheet(); render(); } }, t('ios_hide')))]); }
/* What waits for this person, above the task list: the first ones, then red (late, complaints), then gold. The plain rows stay beside the news. */
function homeRows() {
  const R = ROOMS(), up = R.m0 ? topTopics().sort((a, b) => (a.replyBy || '9').localeCompare(b.replyBy || '9')) : [], isUp = (x) => up.includes(x), top = [];
  const pv = pollsToVote().filter((p) => (findItem('Topics', p.topicId) || {}).room !== 'm0'), apps = (D.Applications || []).filter((a) => a.status === 'new'), out = [];
  const said = (x) => x.title + (x.replyBy ? ' · ' + t('tp_by', shortDate(x.replyBy)) : ''), open = (l, room) => () => { if (l.length === 1) go('#/Topics/' + l[0].id); else { F.room = room; go('#/Topics'); } };
  const soon = (l) => (l.some((d) => d && d <= plusDays(2)) ? 'waits' : 'soft');   // gold is for what cannot wait: today, tomorrow or the day after
  const approval = (icon, title, sub, n, fn, kind) => h('button', { class: 'approval ' + (kind || 'soft'), onclick: fn }, I(icon), h('span', null, title, h('small', null, sub)), n ? h('b', null, n) : null, I('chev'));
  if (canInstall() && !ls.get('hd_ios_tip')) out.push(approval('download', t('install'), t('install_help'), 0, installSheet, 'calm'));
  if (up.length) top.push(approval('lock', t('hr_talk'), up[0].replyBy ? t('tp_by', shortDate(up[0].replyBy)) : '', up.length, open(up, 'm0'), up.some((x) => x.replyBy && x.replyBy < today()) ? 'late' : soon(up.map((x) => x.replyBy))));
  const td = topDue(); if (td.length) top.push(approval('lock', t('hr_work'), shortDate(td[0][1].d), td.length, () => { F.room = 'm0'; go(td.length === 1 ? '#/Topics/' + td[0][0].id : '#/Topics'); }, soon(td.map((x) => x[1].d))));
  if (today() === EVENT_DAY && !D.basic) out.push(approval('flag', t('bd_today'), t('su_when'), 0, () => go('#/Signups'), 'waits'));
  const ap = exMine(); if (ap.length) out.push(approval('wallet', t(ap[0].status === 'new' ? 'ex_h_ok' : 'ex_h_pay'), words(ap[0].title) + ' · ' + cash(ap[0].amount), ap.length, () => go('#/Spend/' + ap[0].id), 'waits'));
  ['r1', 'all'].forEach((k) => { const l = topicsForMe().filter((x) => roomOf(x) === k); if (l.length) out.push(approval('topics', t('tp_need') + (R.r1 ? ' · ' + R[k].name : ''), said(l[0]), l.length, open(l, k), soon(l.map((x) => x.replyBy)))); });
  const ni = newIdeas(); if (ni.length) out.push(approval('bulb', t(ni.length > 1 ? 'id_new_n' : 'id_new'), (ni[0].proposedBy ? ni[0].proposedBy + ': ' : '') + ni[0].title, ni.length > 1 ? ni.length : 0, () => { F.idea = 'all'; go('#/Ideas'); if (ni.length === 1) setTimeout(() => pcOpen('Ideas', ni[0], () => ideaSheet(ni[0])), 120); else markIdeas(ni); }));
  if (pv.length) out.push(approval('chat', t('vote_now'), pv[0].question, pv.length, () => go(pv.length === 1 ? '#/Polls/' + pv[0].id : '#/Polls'), soon(pv.map((p) => p.closesOn))));
  const lt = D.Topics.filter((x) => lateTalk(x) && !isUp(x)), cn = newConcerns(); if (lt.length) out.push(approval('topics', t('tk_late'), lt[0].title, lt.length, () => go('#/Topics/' + lt[0].id), 'late')); if (cn.length) out.push(approval('lock', t('say_in'), t('cn_new'), cn.length, () => go('#/Say'), 'late'));
  const nb = dkNotice(); if (nb) out.push(approval('meet', t('dk_home'), t('dk_by', shortDate(dkRule(nb).by)), 0, () => go('#/Desk/' + nb.id), dkRule(nb).by < plusDays(3) ? 'late' : dkRule(nb).by < plusDays(8) ? 'waits' : 'soft'));
  const am = asMine(); if (am.length) out.push(approval('inbox', t('as_home'), am.map((x) => x.name).join(', '), am.length, () => go(am.length === 1 ? '#/Assets/' + am[0].id : '#/Assets')));
  const bd = bqDue(); if (bd.length) out.push(approval('cal', t('bd2_today'), bd.map((x) => x.n).join(', '), 0, () => (bd.length === 1 ? bqWish(bd[0]) : go('#/Birthdays')), 'waits'));   // today only
  if (wkDue()) out.push(approval('share', t('wk_t'), t('wk_d'), 0, wkSheet, 'waits'));
  if (D.me && D.me.role === 'treasurer') { const l = tlNotes(); if (l.length) out.push(approval('wallet', t('tl_home'), l[0][0].member, l.length, () => { TL.tab = 'got'; go('#/Till'); }, 'calm')); }
  const my = myNew()[0]; if (my) out.push(approval('wallet', t('my_got', tlThing(my) ? tGift() : tlRs(tlSum(my))), tlFor(my), 0, () => go('#/Mine/' + my[0].id)));
  if (apps.length) out.push(approval('inbox', t('new_apps'), apps.map((a) => a.name).slice(0, 2).join(', '), apps.length, () => { F.reqSeg = 'apps'; go('#/Requests'); }));
  if (PUSH_OK && isApp() && !pushOn() && Notification.permission !== 'denied') out.push(approval('bell', tDev('pn_on_t'), t('pn_on_d'), 0, enablePush));
  const dr = DRAFTS().length; if (dr) out.push(approval('edit', t('drafts'), ((d) => (d.item.room === 'm0' || d.item.where === 'm0' ? t(FORMS[d.type].title) : draftTitle(d)))(DRAFTS()[0]), dr, draftsPanel, 'calm'));
  const is = (k) => out.filter((x) => x.classList.contains(k)); const red = (x) => x.classList.contains('late'); return { late: top.filter(red).concat(is('late')), rest: top.filter((x) => !red(x)).concat(is('waits'), is('soft')), calm: is('calm') };
}
function homeLane(out) {
  const dec = decisionsList().filter((x) => roomOf(x) !== 'm0')[0], min = minutesList()[0], ev = NAV()[0].items.find((x) => x[0] === 'Signups');
  return [out.length ? h('div', { class: 'stack', style: 'gap:10px;border:0;padding:0' }, out) : null, rvNext() && rvNext().id === (nextMeet() || {}).id ? null : nextMeeting(true),
    h('section', null, h('h2', { class: 'sec' }, t('news')), ev ? item(t('signups'), t('su_when'), () => go('#/Signups')) : null, dec ? item(t('latest_decision'), dec.title + (dec.decisionDate ? ' · ' + shortDate(dec.decisionDate) : ''), () => go('#/Topics/' + dec.id)) : null, min ? item(t('latest_minutes'), min.title + ' · ' + shortDate(min.date), () => go('#/Minutes/' + min.id)) : null, !ev && !dec && !min ? emptyBox() : null),
    (D.Activity || []).length ? h('section', null, h('h2', { class: 'sec' }, t('recent'), h('button', { onclick: () => go('#/Activity') }, t('see_all'), I('chev'))), activityFeed(4)) : null];
}
/* What was done in the app. The chair and the admin pick a person; everyone else sees only their own. */
let ACT = null;
const ACT_L = { status: { Tasks: 'taskStatus', Topics: 'topicStatus', Members: 'memberStatus', Projects: 'projStatus', Registration: 'regStatus', Ideas: 'ideaStatus' }, priority: 'priority', role: 'role', minutesStatus: 'minutesStatus' };
function actDetail(a) {
  let l; try { l = JSON.parse(a.detail || '[]'); } catch (e) { l = []; }
  const val = (k, v) => { if (!v) return '—'; if (a.type === 'Concerns' && k === 'status') return t('cs_' + v); const g = k === 'status' ? ACT_L.status[a.type] : ACT_L[k]; if (g && LABELS[g] && LABELS[g][v]) return L(g, v); if (/^\d{4}-\d\d-\d\d$/.test(v)) return prettyDate(v); if (k === 'amount' || k === 'budget') return cash(v); const o = /Id$/.test(k) && (findItem('Topics', v) || findItem('Meetings', v)); return o ? o.title : words(plainText(v)); };
  const long = (v) => String(v || '').length > 40;
  return l.map(([k, x, y]) => { const n = I18N[lang]['af_' + k] ? t('af_' + k) : k; return h('small', { class: 'chg' }, h('b', null, n), x === undefined || (long(x) && long(y)) ? null : [': ', val(k, x), ' → ', val(k, y)]); });
}
function loadAct(who, from) {
  ACT = from ? Object.assign(ACT, { busy: true }) : { who, rows: [], busy: true };
  api('activityOf', { who, from: from || 0 }).then((r) => { if (ACT.who !== who) return; ACT = { who, rows: from ? ACT.rows.concat(r.rows) : r.rows, total: r.total }; if (route().a === 'Activity') render(); }).catch((e) => { ACT.busy = false; ACT.err = errMsg(e); if (route().a === 'Activity') render(); });
}
function viewActivity() {
  const adm = D.seeAll, us = (D.users || []).map((x) => x.name), f = F.act === undefined ? '' : F.act, key = adm ? f : me();
  const opts = [['', t('act_all')]].concat(us.map((n) => [n, n]), [['*', t('members')]]);
  const pick = adm && PCM > 1 ? h('div', { class: 'pc-who' }, opts.map(([v, l]) => h('button', { class: 'item' + (v === f ? ' picked' : ''), 'aria-pressed': String(v === f), onclick: () => { F.act = v; ACT = null; render(); } }, h('span', null, l)))) : adm ? h('div', { class: 'field' }, h('label', { for: 'act_who' }, t('act_who')), h('select', { id: 'act_who', onchange: (e) => { F.act = e.target.value; ACT = null; render(); } }, opts.map(([v, l]) => { const o = h('option', { value: v }, l); if (v === f) o.selected = true; return o; }))) : null;
  const head = [h('div', { class: 'pagehead' }, h('h1', null, t(adm ? 'm_Activity' : 'act_mine'))), h('div', { class: 'meta', style: 'margin-bottom:14px' }, t(adm ? 'act_note_a' : 'act_note')), pick];
  if (!ACT || ACT.who !== key) loadAct(key);
  if (ACT.err) return h('div', { style: 'max-width:760px' }, head, stateBox('error', 'alert', ACT.err));
  let day = '';
  const u = (D.users || []).find((x) => x.name === key);
  return h('div', { style: 'max-width:760px' }, head,
    u ? h('div', { class: 'meta', style: 'margin:12px 0' }, u.lastSeen ? t('act_seen', prettyDate(u.lastSeen.slice(0, 10)) + ' ' + u.lastSeen.slice(11, 16)) : t('act_never')) : null,
    ACT.rows.length ? h('div', { class: 'feed' }, ACT.rows.map((a) => { const d = (a.at || '').slice(0, 10), hd = d !== day ? h('h2', { class: 'sec' }, prettyDate(d)) : null; day = d; const cn = a.type === 'Concerns' && inboxOf().find((c) => c.id === a.refId), can = cn ? () => concernView(cn) : actOpen(a);
      return [hd, h('div', { class: 'it', onclick: can }, h('span', { class: 'atime' }, (a.at || '').slice(11, 16)),
        h('div', { class: 'tx' }, key && key !== '*' ? null : [h('b', null, a.who), ' '], actWords(a), a.summary ? [' ', h('q', null, words(a.summary))] : null, actDetail(a)))]; })) : ACT.busy ? h('div', { class: 'skel' }) : emptyBox(),
    ACT.rows.length && ACT.rows.length < ACT.total ? h('button', { class: 'btn', style: 'width:100%;margin-top:16px', disabled: !!ACT.busy, onclick: (e) => { e.currentTarget.disabled = true; loadAct(key, ACT.rows.length); } }, t('act_more')) : null);
}
/* The reader's own name, faint, over the pages that must not travel: a screenshot shows whose phone it came from. */
function nameMark(r) {
  const x = r.a === 'Topics' && r.b ? findItem('Topics', r.b) : null, on = ['Finance', 'Fees', 'Mine', 'Register'].includes(r.a) || (x && x.room) || (r.a === 'Topics' && !r.b && curRoom() !== 'all');
  if (!on) return null;
  const n = new Date(), s = me() + ' · ' + today() + ' ' + String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
  return h('div', { class: 'wmark', 'aria-hidden': 'true' }, Array.from({ length: 36 }, () => h('span', null, s)));
}
/* Decisions: only real links are used (Tasks.topicId). A decision with no linked task says so instead of showing 0%. */
const decisionsList = () => D.Topics.filter((x) => x.status === 'decided' || x.decision).sort((a, b) => String(b.decisionDate || b.date || '').localeCompare(String(a.decisionDate || a.date || '')));
const decisionTasks = (x) => D.Tasks.filter((k) => k.topicId === x.id);
const decisionState = (x) => { const l = decisionTasks(x); return !l.length ? 'none' : l.some((k) => k.status !== 'done') ? 'waiting' : 'done'; };
function decisionRow(x) { const l = decisionTasks(x), left = l.filter((k) => k.status !== 'done').length, st = decisionState(x), b = item(x.title, st === 'none' ? t('dec_none') : left ? t('tasks_left') + ' · ' + left : t('tasks_all_done'), () => go('#/Topics/' + x.id), h('i', { class: 'signal ' + st })); b.dataset.id = x.id; return b; }
function viewDecisions() {
  const all = decisionsList(), f = F.dec || 'all', by = (k) => all.filter((x) => decisionState(x) === k), sets = { all, waiting: by('waiting'), done: by('done'), none: by('none') }, l = sets[f] || all;
  const meets = [...new Set(all.map((x) => x.meetingId).filter(Boolean))].map((id) => findItem('Meetings', id)).filter(Boolean).sort(desc('date'));
  return h('div', null, pageHead(t('decisions'), 'Topics', { status: 'decided' }), h('div', { class: 'grid' }, h('div', { class: 'stack flat' },
    tabs([['all', t('f_all'), all.length], ['waiting', t('d_waiting'), sets.waiting.length], ['done', t('f_done'), sets.done.length], ['none', t('d_none'), sets.none.length]], f, (v) => { F.dec = v; render(); }), l.length ? l.map(decisionRow) : emptyBox(t('no_dec'))),
    h('div', { class: 'stack lane' }, h('section', null, h('h2', { class: 'sec' }, t('source')), meets.length ? meets.slice(0, 8).map((m) => item(m.title, prettyDate(m.date), () => go((m.minutes ? '#/Minutes/' : '#/Meetings/') + m.id))) : emptyBox(t('no_source'))), item(t('topics_all'), t('topics_all_d'), () => { F.topics = 'active'; go('#/Topics'); }))));
}
/* Which project does a task or decision belong to?
   Confirmed: 1. the link written by the Project field, kept at the end of the details as [#ID] (no new sheet column);
              2. otherwise exactly one project's ID standing on its own in the text (PR1 never matches PR10);
              3. a task whose linked topic (Tasks.topicId) is itself confirmed for that project.
   A project's title in the text, or several IDs, is only a suggestion: shown for review, never counted. */
const TAG = /\s*\[#([\w-]+)\]/g;
const plainText = (s) => String(s || '').replace(TAG, '').trim();
const withProject = (s, id) => plainText(s) + (id ? (plainText(s) ? '\n' : '') + '[#' + id + ']' : '');
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const keyOf = (v) => String(v == null ? '' : v).trim();
const hasId = (text, id) => !!keyOf(id) && new RegExp('(^|[^\\w-])' + escRe(keyOf(id)) + '(?![\\w-])').test(text);
const hasTitle = (text, title) => keyOf(title).length > 3 && new RegExp('(^|[^\\p{L}\\p{M}\\p{N}])' + escRe(keyOf(title).normalize('NFC')) + '(?![\\p{L}\\p{M}\\p{N}\\u200d])', 'u').test(text.normalize('NFC'));
function projectLink(x) {
  const all = (D.Projects || []).filter((p) => keyOf(p.id)), raw = [x.details, x.decision].filter(Boolean).join('\n');
  const tags = [...raw.matchAll(TAG)].map((m) => m[1]);
  if (tags.length) { const ids = [...new Set(tags)].filter((id) => all.some((p) => keyOf(p.id) === id)); return { ids: ids.slice(0, 1), maybe: ids.slice(1) }; }
  const byId = all.filter((p) => hasId(raw, p.id)).map((p) => keyOf(p.id));
  if (byId.length === 1) return { ids: byId, maybe: [] };
  const tp = x.topicId && (D.Topics || []).find((k) => k.id === x.topicId), viaTopic = tp ? projectLink(Object.assign({}, tp, { topicId: '' })).ids : [];
  if (!byId.length && viaTopic.length) return { ids: viaTopic, maybe: [] };
  return { ids: [], maybe: [...new Set(byId.concat(all.filter((p) => hasTitle(raw, p.title)).map((p) => keyOf(p.id))))] };
}
const linkedTo = (x, p) => !!keyOf(p.id) && projectLink(x).ids.includes(keyOf(p.id));
const maybeFor = (x, p) => !!keyOf(p.id) && projectLink(x).maybe.includes(keyOf(p.id));
const projectTasks = (p) => D.Tasks.filter((x) => linkedTo(x, p)).sort(byDue);
const projectMaybe = (p) => D.Tasks.filter((x) => maybeFor(x, p)).map((x) => ['Tasks', x]).concat(decisionsList().filter((x) => maybeFor(x, p)).map((x) => ['Topics', x]));
const projectField = () => ['_project', t('project'), 'sel', [['', '—']].concat((D.Projects || []).filter((p) => keyOf(p.id)).map((p) => [p.id, p.title + ((D.Projects || []).filter((q) => q.title === p.title).length > 1 ? ' (' + (p.targetDate ? prettyDate(p.targetDate) : p.id) + ')' : '')]))];
function projectRow(x) { const id = projectLink(x).ids[0], p = id && (D.Projects || []).find((q) => keyOf(q.id) === id); return p ? h('div', { class: 'block' }, h('h4', null, t('project')), item(p.title, L('projStatus', p.status), () => go('#/Projects/' + p.id))) : null; }
async function confirmLink(sheet, x, p) { await save(sheet, Object.assign({}, x, { details: withProject(x.details, p.id) }), t('link_ok')); }
function projectView(id) {
  const p = (D.Projects || []).find((x) => x.id === id); if (!p) return emptyBox();
  const ts = projectTasks(p), dn = ts.filter((x) => x.status === 'done'), dec = decisionsList().filter((x) => linkedTo(x, p)), maybe = projectMaybe(p);
  const assign = () => openForm('Tasks', { _project: p.id });
  const ev = [p.startDate ? [p.startDate, t('start_date')] : null].concat(dec.map((x) => [x.decisionDate || x.date, x.title]), dn.map((x) => [(x.completedAt || '').slice(0, 10), x.title])).filter((x) => x && x[0]).sort((a, b) => a[0].localeCompare(b[0]));
  if (p.targetDate) ev.push([p.targetDate, t('target_date'), p.targetDate >= today()]);
  return h('div', null, h('div', { class: 'grid' }, h('div', { class: 'stack' },
    h('section', { class: 'ledger', style: 'margin:0' }, h('span', { class: 'crest', 'aria-hidden': 'true' }), h('small', null, L('projStatus', p.status) + ' · ' + L('projCat', p.category) + (p.targetDate ? ' · ' + prettyDate(p.targetDate) : '')), h('h2', null, p.title), p.budget ? h('small', null, t('budget_s') + ' · ' + cash(p.budget)) : null, p.owner ? h('small', null, t('owner') + ' · ' + p.owner) : null,
      ts.length ? [h('div', { class: 'bar' }, h('small', null, t('done_tasks') + ' · ' + dn.length + ' / ' + ts.length), h('b', null, Math.round(100 * dn.length / ts.length) + '%')), h('div', { class: 'meter', style: 'margin:8px 0 0' }, h('i', { style: 'width:' + Math.round(100 * dn.length / ts.length) + '%' }))] : h('small', { style: 'margin-top:8px' }, t('dec_none'))),
    D.basic ? null : h('div', { class: 'two' }, h('button', { class: 'btn primary', onclick: assign }, I('plus'), t('assign')), h('button', { class: 'btn', onclick: () => openForm('Projects', p) }, t('edit'))),
    para(t('description'), words(p.description)), para(t('why'), words(p.why)), para(t('notes'), words(p.notes)),
    dec.length ? h('section', null, h('h2', { class: 'sec' }, t('decisions')), dec.map(decisionRow)) : null,
    h('section', null, h('h2', { class: 'sec' }, t('tasks')), ts.length ? ts.map(taskCard) : emptyBox(t('proj_no_tasks'))),
    maybe.length && !D.basic ? h('section', null, h('h2', { class: 'sec' }, h('div', null, t('maybe_t') + ' ', h('span', { class: 'cnt' }, '· ' + maybe.length))), h('p', { class: 'meta' }, t('maybe_d')), maybe.map(([sheet, x]) => h('div', { class: 'maybe' }, item(x.title, t(sheet === 'Tasks' ? 'task' : 'tl_decision') + (x.owner ? ' · ' + x.owner : ''), () => go('#/' + sheet + '/' + x.id)), h('button', { class: 'pill-btn', 'aria-label': t('link_it') + ': ' + x.title, onclick: (e) => { e.currentTarget.disabled = true; confirmLink(sheet, x, p); } }, t('link_it'))))) : null),
  h('div', { class: 'stack lane' }, h('section', null, h('h2', { class: 'sec' }, t('timeline')), ev.length ? h('ol', { class: 'trail' }, ev.map(([d, s, next]) => h('li', { class: next ? 'next' : null }, h('small', null, prettyDate(d)), s))) : emptyBox(t('no_dates'))))));
}
/* Closing balance of each of the last six months, worked out from the transactions themselves. */
function balanceChart() {
  const months = []; let [yy, mm] = today().slice(0, 7).split('-').map(Number);
  for (let i = 0; i < 6; i++) { months.unshift(yy + '-' + String(mm).padStart(2, '0')); mm--; if (!mm) { mm = 12; yy--; } }
  const data = months.map((mo) => { const s = totals(D.Finance.filter((f) => (f.date || '').startsWith(mo))), c = totals(D.Finance.filter((f) => (f.date || '').slice(0, 7) <= mo)); return { mo, inc: s.inc, exp: s.exp, bal: (D.settings.openingBalance || 0) + c.inc - c.exp }; });
  const sel = data.find((d) => d.mo === FMONTH) || data[5], lo = Math.min(0, ...data.map((d) => d.bal)), hi = Math.max(1, ...data.map((d) => d.bal)), pos = data.map((d, i) => [20 + 52 * i, 112 - 90 * (d.bal - lo) / (hi - lo)]);
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), add = (tag, a) => { const e = document.createElementNS(ns, tag); for (const k in a) e.setAttribute(k, a[k]); svg.append(e); };
  svg.setAttribute('viewBox', '0 0 300 130'); svg.setAttribute('class', 'graph'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', t('monthly_bal') + ': ' + data.map((d) => monShort(d.mo) + ' ' + cash(d.bal)).join(', '));
  add('path', { d: 'M20 22H280M20 67H280M20 112H280', stroke: 'currentColor', opacity: '.12' }); add('polyline', { points: pos.map((p) => p.join(',')).join(' '), stroke: 'currentColor', fill: 'none', 'stroke-width': 2.5 });
  pos.forEach(([x, y], i) => add('circle', { cx: x, cy: y, r: data[i] === sel ? 6 : 4, fill: data[i] === sel ? '#D6B77A' : 'var(--paper)', stroke: 'currentColor', 'stroke-width': 2 }));
  return h('section', null, h('h2', { class: 'sec' }, t('monthly_bal')), h('div', { class: 'bar2' }, h('b', null, monthName(sel.mo)), h('b', null, cash(sel.bal))), HIDE ? null : svg,
    h('div', { class: 'months' }, data.map((d) => h('button', { class: d === sel ? 'on' : null, 'aria-pressed': String(d === sel), 'aria-label': monthName(d.mo), onclick: () => { FMONTH = d.mo; render(); } }, monShort(d.mo)))),
    h('div', { class: 'split' }, h('div', null, h('small', null, t('income')), h('b', null, cash(sel.inc))), h('div', null, h('small', null, t('expense')), h('b', null, cash(sel.exp)))));
}
/* Puts a meeting in the phone's own calendar (an .ics file made on the device). */
function addToCalendar(m) {
  const z = (s) => s.replace(/[-:]/g, '').replace(/\.\d+/, ''), esc = (s) => String(s || '').replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
  const st = new Date(m.date + 'T' + (/^\d\d:\d\d/.test(m.time || '') ? m.time.slice(0, 5) : '20:00') + ':00+05:30'), en = new Date(st.getTime() + 3600000);
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Heta Dakma Foundation//App//EN', 'BEGIN:VEVENT', 'UID:' + m.id + '@hetadakma', 'DTSTAMP:' + z(new Date().toISOString()), 'DTSTART:' + z(st.toISOString()), 'DTEND:' + z(en.toISOString()), 'SUMMARY:' + esc(t('appName') + ' – ' + m.title), 'LOCATION:' + esc(m.place), 'DESCRIPTION:' + esc(m.agenda), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = h('a', { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'HetaDakma_' + m.date + '.ics' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast(t('cal_ok'), 4000);
}

/* ------------------------------------------------------------------ cards */
const who = (v) => (v === 'Archive' ? t('from_records') : v);
function emptyBox(msg) { return h('div', { class: 'state small' }, h('div', { class: 'ic' }, I('inbox')), h('p', null, msg || t('empty'))); }
function taskCard(x) {
  const late = isLate(x), done = x.status === 'done', nc = commentsOf(x.id).length, nf = filesOf(x.id).length;
  const days = late ? Math.round((new Date(today()) - new Date(x.dueDate)) / 86400000) : 0;
  const pill = done ? ['p2', t('f_done')] : late ? ['p0', t('days_late', days)] : x.dueDate === today() ? ['p1', t('f_today')] : x.dueDate ? ['p3', shortDate(x.dueDate)] : null;
  const tick = h('button', { class: 'tick', 'aria-label': (done ? t('reopen') : t('mark_done')) + ': ' + x.title, onclick: () => { tick.classList.add('busy'); finishTask(x); } }, done ? I('check') : h('i'));
  const sub = [x.owner || t('no_owner'), x.status === 'doing' ? L('taskStatus', 'doing') : ''].filter(Boolean).join(' · ');
  return h('div', { class: 'todo' + (done ? ' done' : ''), 'data-id': x.id }, tick,
    h('button', { class: 'open', onclick: () => go('#/Tasks/' + x.id) }, h('span', null, x.title, h('small', null, sub, x.priority === 'high' && !done ? h('span', { class: 'hi' }, ' · ' + L('priority', 'high')) : null, nc ? h('span', { class: 'n' }, '  ', I('chat'), nc) : null, nf ? h('span', { class: 'n' }, '  ', I('clip'), nf) : null)),
      pill ? h('span', { class: 'pill ' + pill[0] }, pill[1]) : null));
}
function statusBadge(g, s) {
  const cls = { done: 'green', decided: 'green', doing: 'amber', discussing: 'amber', closed: 'gray', inactive: 'gray', open: '' }[s] ?? '';
  return h('span', { class: 'badge ' + cls }, L(g, s));
}
function topicCard(x) {
  const nt = D.Tasks.filter((k) => k.topicId === x.id).length, nc = commentsOf(x.id).length, np = D.Polls.filter((p) => p.topicId === x.id).length, ag = agOf(x.id);
  return h('div', { class: 'card', 'data-id': x.id, onclick: () => go('#/Topics/' + x.id) },
    h('div', { class: 'row' }, h('div', { class: 'grow t' }, x.title), lateTalk(x) ? h('span', { class: 'badge amber' }, t('tk_late')) : needsMe(x) ? h('span', { class: 'badge red' }, t('tp_need')) : statusBadge('topicStatus', x.status)),
    h('div', { class: 'meta' }, x.replyBy && liveTopic(x) ? h('span', null, I('clock'), t('tp_by', shortDate(x.replyBy))) : null, x.raisedBy ? h('span', null, I('user'), x.raisedBy) : null, x.date ? h('span', null, I('cal'), prettyDate(x.date)) : null,
      h('span', { class: 'counts' }, nt ? h('span', null, I('tasks'), nt) : null, np ? h('span', null, I('poll'), np) : null, nc ? h('span', null, I('chat'), nc) : null, ag.y.length ? h('span', null, I('like'), ag.y.length) : null, ag.n.length ? h('span', null, I('unlike'), ag.n.length) : null)),
    x.decision ? h('div', { class: 'decision' }, x.decision) : (plainText(x.details) ? h('div', { class: 'body' }, plainText(x.details).slice(0, 160)) : null));
}
function meetingCard(m) {
  const up = m.date >= today();
  return h('div', { class: 'card', 'data-id': m.id, onclick: () => go('#/Meetings/' + m.id) },
    h('div', { class: 'row' }, h('div', { class: 'grow t' }, m.title), up ? h('span', { class: 'badge gold' }, t('upcoming')) : (m.minutes ? h('span', { class: 'badge ' + (m.minutesStatus === 'approved' ? 'green' : 'amber') }, L('minutesStatus', m.minutesStatus || 'draft')) : null)),
    h('div', { class: 'meta' }, h('span', null, I('cal'), prettyDate(m.date) + (m.time ? ' · ' + clock(m.time) : '')), m.place ? h('span', null, I('pin'), m.place) : null,
      m.attendance ? h('span', null, I('users'), m.attendance) : null, meetKind(m) === 'op' ? h('span', null, I('lock'), t('mk_op_s')) : null));
}
function pollCard(p) {
  const n = Object.keys(p.votes || {}).length, mine = me() in (p.votes || {});
  return h('div', { class: 'card', 'data-id': p.id, onclick: () => go('#/Polls/' + p.id) },
    h('div', { class: 'row' }, h('div', { class: 'grow t' }, p.question), p.status === 'closed' ? h('span', { class: 'badge gray' }, t('poll_closed')) : (mine ? h('span', { class: 'badge green' }, t('voted')) : h('span', { class: 'badge red' }, t('vote_now')))),
    h('div', { class: 'meta' }, h('span', null, I('poll'), n + ' / ' + (D.users || []).length + ' ' + t('votes')), p.createdBy ? h('span', null, I('user'), p.createdBy) : null, p.closesOn ? h('span', null, I('cal'), prettyDate(p.closesOn)) : null));
}
function financeCard(f) {
  const out = f.type === 'expense';
  return h('div', { class: 'card', 'data-id': f.id, onclick: () => go('#/Finance/' + f.id) },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't' }, words(fDesc(f))),
      h('div', { class: 'meta' }, h('span', null, fDate(f)), h('span', null, L('finCat', f.category)), f.member ? h('span', null, I('user'), f.member) : null, filesOf(f.id).length ? h('span', null, I('clip'), filesOf(f.id).length) : null)),
      fGift(f) ? null : h('span', { class: 'amt ' + (out ? 'out' : 'in') }, cash(f.amount, out ? '−' : '+'))));
}

/* ------------------------------------------------------------------ views */
function greeting() { const hr = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Colombo' }).format()); return t(hr >= 5 && hr < 12 ? 'good_morning' : hr >= 12 && hr < 18 ? 'good_afternoon' : 'good_evening'); }
function viewHome() {
  tourMaybe();
  const rows = homeRows(), open = openTasks(), late = open.filter(isLate), mrec = memberOf(me()), first = firstName(lang === 'en' && mrec && mrec.nameEn || me());
  const meetNow = D.Meetings.find((m) => m.date === today()), all = myTasks().slice().sort(byDue), now = all.filter((x) => x.dueDate && x.dueDate <= today()), mine = all.filter((x) => !now.includes(x));
  const theirs = late.filter((x) => x.owner !== me()).sort(byDue);
  const stat = (icon, n, label, fn, cls) => h('button', { class: cls || null, onclick: fn }, h('span', { class: 'medal' }, I(icon)), h('span', null, h('small', null, label), h('strong', null, n)));
  const see = (fn) => h('button', { onclick: fn }, t('see_all'), I('chev'));
  const wd = new Date(today() + 'T00:00:00');
  const spot = meetNow ? h('button', { class: 'spot', onclick: () => go((dkMay() && !(meetNow.dk && meetNow.dk.s === 'done') ? '#/Desk/' : '#/Meetings/') + meetNow.id) }, I('meet'), h('span', null, h('small', null, t('meet_today')), meetNow.title + (meetNow.time ? ' · ' + clock(meetNow.time) : '')), I('chev'))
    : now.length || rows.late.length || rows.rest.length ? null : h('button', { class: 'spot', onclick: () => { F.tk = 'open'; go('#/Tasks'); } }, I('check'), h('span', null, t('today_clear')), I('chev'));
  // what must be done today, then what is wrong, then the meeting, then at most three more: the others wait behind one press
  const sv = simple(), some = rows.rest.length > 4 ? 3 : 4, more = rows.rest.slice(some), fold = more.length ? h('div', { class: 'calls', hidden: !F.hm }, more) : null;
  const wait = [rows.late.length ? h('div', { class: 'calls' }, rows.late) : null, rvHome(), rows.rest.length ? h('div', { class: 'calls' }, rows.rest.slice(0, some)) : null, fold,
    fold ? h('button', { class: 'btn hm-more', 'aria-expanded': String(!!F.hm), onclick: (e) => { F.hm = !F.hm; fold.hidden = !F.hm; e.currentTarget.setAttribute('aria-expanded', String(F.hm)); e.currentTarget.firstChild.textContent = F.hm ? t('hm_less') : t('hm_more', more.length); ls.set(KEY.filters, JSON.stringify(F)); } }, h('span', null, F.hm ? t('hm_less') : t('hm_more', more.length)), I('chev')) : null];
  const today_ = now.length ? h('section', { class: 'hm-now' }, h('h3', null, t('hm_today')), now.slice(0, 4).map(taskCard), now.length > 4 ? h('button', { class: 'linkbtn', onclick: () => { F.tk = 'mine'; go('#/Tasks'); } }, t('hm_more', now.length - 4)) : null) : null;
  // simple: the one thing that matters most, then the four buttons, all on the first screen; the others wait below them
  const one = sv ? [meetNow ? spot : null, today_, ...rows.late, rvHome(), ...rows.rest, ...rows.calm].filter(Boolean) : [];
  return [
    h('section', { class: 'hero' + (sv ? ' sv' : '') }, h('span', { class: 'crest', 'aria-hidden': 'true' }), h('div', { class: 'eyebrow' }, lang === 'en' ? WEEK.en[wd.getDay()] + ' · ' + fullDate(today()) : prettyDate(today()) + ' · ' + WEEK.si[wd.getDay()]),
      h('h1', null, greeting() + (first ? ', ' + first : '')), h('small', null, L('role', D.me.role) + '  ·  ' + t('appName'))),
    sv ? h('div', { class: 'grid home-grid sv-home' }, h('div', { class: 'stack flat' }, one[0] || null, h('h2', { class: 'sec' }, t('sv_q')), h('div', { class: 'big4' }, big4()), one.length > 1 ? foldBox('svw', false, [t('sv_w'), h('b', { class: 'cnt' }, one.length - 1)], one.slice(1)) : null, h('button', { type: 'button', class: 'btn sv-more', onclick: () => openMenu(true) }, t('sv_all'), I('chev')))) : null,
    sv ? null : h('div', { class: 'stats' }, stat('tasks', open.length, t('open_tasks'), () => { F.tk = 'open'; go('#/Tasks'); }), stat('clock', late.length, t('overdue'), () => { F.tk = 'late'; go('#/Tasks'); }, late.length ? 'late' : null), stat('wallet', cash(balance()), t('balance'), () => go('#/Finance'))),
    sv ? null : pcHome(h('div', { class: 'grid home-grid' },
      h('div', { class: 'stack flat' }, spot, today_, wait,
        micOn() && !PCM ? h('button', { class: 'btn speakbtn', onclick: () => go('#/Speak') }, I('mic'), t('speak')) : null,
        mine.length || !now.length || PCM > 1 ? [h('h2', { class: 'sec rest' }, h('div', null, t(now.length ? 'other_tasks' : 'my_tasks') + ' ', h('span', { class: 'cnt' }, '· ' + mine.length)), see(() => { F.tk = 'mine'; go('#/Tasks'); })),
        mine.length ? mine.slice(0, 3).map(taskCard) : emptyBox(t(now.length ? 'no_my_tasks' : 'hm_none'))] : null,
        null),
      h('div', { class: 'stack lane' }, homeLane(rows.calm)),
      theirs.length ? h('div', { class: 'after' }, h('h2', { class: 'sec' }, h('div', null, t('late_others') + ' ', h('span', { class: 'cnt' }, '· ' + theirs.length)), see(() => { F.tk = 'late'; go('#/Tasks'); })), theirs.slice(0, 3).map(taskCard)) : null)),
  ];
}
function viewMenu() { return h('div', null, h('div', { class: 'pagehead' }, h('h1', null, t('menu'))), h('div', { style: 'max-width:640px' }, menuBody())); }
/* ------------------------------------------------------------------ minutes library */
const minutesList = () => D.Meetings.filter((m) => (m.minutes && m.minutes.trim()) || filesOf(m.id).length).sort(desc('date'));
function minutesCard(m) {
  const st = m.minutesStatus || 'draft', nd = D.Topics.filter((x) => x.meetingId === m.id && x.decision).length, nf = filesOf(m.id).length;
  return h('div', { class: 'card mcard', 'data-id': m.id, onclick: () => go('#/Minutes/' + m.id) },
    h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'doc-ic' }, I('book')),
      h('div', { class: 'grow' }, h('div', { class: 't' }, m.title), h('div', { class: 'meta' }, h('span', null, I('cal'), prettyDate(m.date)), m.attendance ? h('span', null, I('users'), m.attendance) : null, nd ? h('span', null, I('star'), nd) : null, nf ? h('span', null, I('clip'), nf) : null)),
      h('span', { class: 'badge ' + (st === 'approved' ? 'green' : 'amber') }, L('minutesStatus', st))),
    m.minutes ? h('div', { class: 'body clamp' }, m.minutes) : null);
}
function viewMinutes() {
  const box = h('div');
  const draw = () => { const q = (F.minq || '').trim().toLowerCase(); const l = minutesList().filter((m) => !q || [m.title, m.minutes, m.agenda].join(' ').toLowerCase().includes(q)); box.replaceChildren(...(l.length ? l.map(minutesCard) : [emptyBox(t('no_minutes'))])); pcMark(); };
  const inp = h('input', { class: 'searchbox', type: 'search', 'aria-label': t('search'), placeholder: t('search') + '…', value: F.minq || '', oninput: (e) => { F.minq = e.target.value; draw(); } });
  draw();
  return h('div', null, h('div', { class: 'pagehead' }, h('h1', null, t('minutes_lib'))), h('p', { class: 'lead' }, t('minutes_lib_d')), inp, box);
}
function minutesReader(id) {
  const m = findItem('Meetings', id); if (!m) return emptyBox();
  const st = m.minutesStatus || 'draft', dec = D.Topics.filter((x) => x.meetingId === m.id && x.decision), tasks = D.Tasks.filter((x) => x.meetingId === m.id), files = filesOf(m.id);
  return h('div', null,
    h('div', { class: 'toolbar' }, h('button', { class: 'btn gold', onclick: () => openReport('minutes', { meetingId: m.id }) }, I('print'), 'PDF'), h('button', { class: 'btn ghost', onclick: () => go('#/Meetings/' + m.id) }, t('open_meeting'))),
    h('article', { class: 'reader' },
      h('div', { class: 'rd-head' }, h('img', { src: 'icons/seal.webp', alt: '' }), h('div', null, h('b', null, lang === 'en' ? 'Heta Dakma Foundation' : 'හෙට දැක්ම පදනම'), h('small', null, t('minutes_lib')))),
      h('h1', null, m.title),
      h('div', { class: 'rd-meta' }, h('span', null, I('cal'), prettyDate(m.date) + (m.time ? ' · ' + clock(m.time) : '')), m.place ? h('span', null, I('pin'), m.place) : null, m.attendance ? h('span', null, I('users'), t('attendance') + ': ' + m.attendance) : null),
      h('div', { class: 'rd-status ' + st }, I(st === 'approved' ? 'tasks' : 'info'), h('span', null, L('minutesStatus', st) + (st === 'approved' && m.approvedOn ? ' · ' + t('approved_on') + ' ' + prettyDate(m.approvedOn) : ''))),
      m.agenda ? [h('h2', null, t('agenda')), h('div', { class: 'rd-txt' }, m.agenda)] : null,
      minutesDoc(m.minutes, 'h2') || [h('h2', null, t('minutes')), h('div', { class: 'rd-txt' }, m.minutes || '—')],
      dkIs(m.minutes) ? null : dec.length ? [h('h2', null, t('decisions')), h('ol', { class: 'rd-list' }, dec.map((x) => h('li', null, h('b', null, x.title + ': '), x.decision)))] : null,
      dkIs(m.minutes) ? null : tasks.length ? [h('h2', null, t('tasks')), h('ol', { class: 'rd-list' }, tasks.map((x) => h('li', null, x.title, h('span', { class: 'rd-own' }, ' — ' + (x.owner || '-') + (x.dueDate ? ' · ' + prettyDate(x.dueDate) : '')))))] : null,
      files.length ? [h('h2', null, t('official_files')), files.map((f) => h('a', { class: 'rd-file', href: '#', onclick: (e) => openFile(f, e) }, I('file'), h('span', { class: 'grow' }, f.name), I('download')))] : null));
}
/* ============================== the meeting desk (v2.7): agenda, the meeting itself, minutes ==============================
   Every change is made here at once and sent in small steps. If the connection drops, the steps wait on the phone and go when it is back. */
let DK = null;   // { id, desk, q: steps not sent yet, busy, err }
const DKEY = 'hd_desk', dkStore = () => { try { return JSON.parse(ls.get(DKEY) || '{}') || {}; } catch (e) { return {}; } }, dkId = () => Math.random().toString(36).slice(2, 9);
const dkMay = () => !!D && !D.basic && canDo('Topics'), clip_ = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const DESK_SET = ['start', 'end', 'sent', 'guests', 'host', 'next', 'stage'];
function deskStep_(d, s) {
  const id = function (v) { return String(v || '').replace(/[^\w-]/g, '').slice(0, 24); }, it = d.items.filter(function (x) { return x.i === id(s.i); })[0];
  const put = function (list, v, keys) { let o = list.filter(function (x) { return x.i === id(v.i); })[0]; if (!o) { if (!id(v.i) || list.length >= 30) return; o = { i: id(v.i) }; list.push(o); } if (!o.done) keys.forEach(function (k) { if (v[k[0]] !== undefined) o[k[0]] = clip_(v[k[0]], k[1]); }); };
  if (s.o === 'init') { if (!d.items.length) (Array.isArray(s.l) ? s.l : []).slice(0, 40).forEach(function (x) { deskStep_(d, { o: 'item', i: x.i, f: x, end: 1 }); (x.mo || []).forEach(function (q) { deskStep_(d, { o: 'mo', i: x.i, m: q }); }); }); }
  else if (s.o === 'set') { if (DESK_SET.indexOf(s.k) >= 0) d[s.k] = clip_(s.v, 400); }
  else if (s.o === 'at') { if (s.on) { if (!d.at[id(s.id)]) d.at[id(s.id)] = clip_(s.t, 5) || '1'; } else delete d.at[id(s.id)]; }
  else if (s.o === 'item') { const f = s.f || {}; let o = it; if (!o) { if (!id(s.i) || d.items.length >= 40) return; o = { i: id(s.i), mo: [], ac: [] }; const n = d.items.length; d.items.splice(s.end || !n ? n : n - 1, 0, o); } [['t', 200], ['p', 120], ['m', 3], ['q', 1500], ['n', 6000], ['x', 6000], ['k', 40], ['ok', 1]].forEach(function (k) { if (f[k[0]] !== undefined) o[k[0]] = clip_(f[k[0]], k[1]); }); }
  else if (s.o === 'del') d.items = d.items.filter(function (x) { return x.i !== id(s.i) || (x.mo || []).concat(x.ac || []).some(function (q) { return q.done; }); });
  else if (s.o === 'order') { const l = (s.l || []).map(id); d.items.sort(function (a, b) { const p = l.indexOf(a.i), q = l.indexOf(b.i); return (p < 0 ? 99 : p) - (q < 0 ? 99 : q); }); }
  else if (it && s.o === 'mo') { put(it.mo = it.mo || [], s.m || {}, [['t', 1500], ['by', 120], ['se', 120], ['r', 8], ['src', 40], ['e', 600]]); }
  else if (it && s.o === 'model') it.mo = (it.mo || []).filter(function (x) { return x.i !== id(s.id) || x.done; });
  else if (it && s.o === 'ac') { put(it.ac = it.ac || [], s.a || {}, [['t', 300], ['w', 120], ['d', 10]]); }
  else if (it && s.o === 'acdel') it.ac = (it.ac || []).filter(function (x) { return x.i !== id(s.id) || x.done; });
}
function dkKeep() { const a = dkStore(); a[DK.id] = { desk: DK.desk, q: DK.q, at: Date.now() }; Object.keys(a).sort((x, y) => a[y].at - a[x].at).slice(4).forEach((k) => { if (!a[k].q.length) delete a[k]; }); ls.set(DKEY, JSON.stringify(a)); }
function dkOpen(id) { if (DK && DK.id === id) return; const c = dkStore()[id] || {}; if (DK) clearTimeout(DK.timer); DK = { id, desk: c.desk || null, q: c.q || [], tab: '', open: '', fresh: false }; dkSync(); }
function dkDo(...ops) {
  ops.forEach((s) => {
    if (DK.desk.stage === 'done' && !(s.o === 'set' && s.k === 'stage')) return; deskStep_(DK.desk, s);
    const last = DK.q[DK.q.length - 1]; if (last && DK.q.length > (DK.sending || 0) && s.o === 'item' && last.o === 'item' && last.i === s.i && Object.keys(s.f).join() === Object.keys(last.f).join()) last.f = s.f; else DK.q.push(s);
  });
  dkKeep(); dkSay(); clearTimeout(DK.timer); DK.timer = setTimeout(dkSync, 1200);
}
const dkTyping = () => { const a = document.activeElement; return !!sheetEl || !!(a && a.closest && a.closest('.desk') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
async function dkSync() {
  const k = DK; if (!k || k.busy) return k && k.busy; clearTimeout(k.timer);
  return k.busy = (async () => {
    const sent = k.q.slice(0, 300), n = sent.length; k.sending = n;
    try {
      const r = await api('desk', { id: k.id, ops: sent }), bare = (d) => JSON.stringify(Object.assign({}, d, { by: '', up: '' })), was = bare(k.desk || {});
      if (r.skipped) toast(t('dk_skipped'), 7000); k.q = k.q.slice(n); k.sending = 0; const d = r.desk; k.q.forEach((s) => deskStep_(d, s)); k.desk = d; k.err = ''; k.fresh = true; upsert('Meetings', r.meeting); RECENT['Meetings|' + k.id] = { sheet: 'Meetings', obj: r.meeting, at: Date.now() };
      if (DK === k) { dkKeep(); if (bare(d) !== was && !dkTyping()) dkDraw(); else dkSay(); }
    } catch (e) {
      k.sending = 0; k.err = /^(Failed to fetch|Load failed|slow_net)$/.test(e.message) || /NetworkError/i.test(e.message) ? 'net' : errMsg(e); if (DK === k) { if (!k.desk) dkDraw(); else dkSay(); }
    } finally { k.busy = null; }
    if (DK !== k) return; clearTimeout(k.timer);
    if (k.err === 'net') k.timer = setTimeout(dkSync, 8000); else if (!k.err && k.q.length) k.timer = setTimeout(dkSync, 600); else if (!k.err && k.desk.stage === 'live' && route().a === 'Desk') k.timer = setTimeout(() => (document.hidden ? 0 : dkSync()), 20000);   // someone else may be writing too
  })();
}
window.addEventListener('online', () => { if (DK && DK.q.length) dkSync(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && DK && route().a === 'Desk') dkSync(); });
const dkState = () => (DK.err === 'net' ? ['wait', t('dk_off')] : DK.err ? ['bad', DK.err] : DK.q.length ? ['wait', t('dk_saving')] : ['ok', t('dk_saved')]);
function dkSay() { const el = document.getElementById('dkState'); if (el) { const [c, s] = dkState(); el.className = 'dk-state ' + c; el.textContent = s; } }

/* ---------- what the agenda is made of ---------- */
const dkRole = (r) => ((D.users || []).find((u) => u.role === r) || (D.Members || []).find((m) => m.role === r) || {}).name || '';
function dkFirst(m) {
  const big = meetKind(m) === 'sabha', L1 = [], add = (t1, p, mins, more) => L1.push(Object.assign({ i: dkId(), t: t1, p: p || '', m: String(mins) }, more)), sec = dkRole('secretary');
  const past = D.Meetings.filter((x) => x.id !== m.id && meetKind(x) === meetKind(m) && x.date < m.date).sort(desc('date')), drafts = past.filter((x) => (x.minutes || '').trim() && x.minutesStatus !== 'approved').slice(0, 3).reverse();
  const todo = D.Tasks.filter((k) => k.status !== 'done' && past[0] && k.meetingId === past[0].id).slice(0, 15), known = /ආරම්භ|පිළිගැනීම|වාර්තාව? සම්මත|මූල්‍ය|වෙනත් කරුණු|අවසන්|ඊළඟ රැස්වීම/;
  add('ආරම්භය සහ පිළිගැනීම', sec, 5);
  if (drafts.length) add('පසුගිය රැස්වීමේ වාර්තාව සම්මත කිරීම', sec, 5, { mo: drafts.map((x) => ({ i: dkId(), t: prettySi(x.date) + ' පැවති "' + x.title + '" රැස්වීමේ වාර්තාව සම්මත කිරීම.', src: 'prev:' + x.id })) });
  if (todo.length) add('පසුගිය රැස්වීමේ තීරණවල ප්‍රගතිය', sec, 10, { q: todo.map((k) => '- ' + k.title + (k.owner ? ' (' + k.owner + ')' : '')).join('\n') });
  if (big) { const mo = plusMonth(m.date.slice(0, 7), -1), x = totals(D.Finance.filter((f) => (f.date || '').startsWith(mo))), si = (n) => 'රු. ' + Number(n || 0).toLocaleString('en-US'); add('මූල්‍ය වාර්තාව', dkRole('treasurer'), 10, { q: siMonth(mo) + ' මාසයේ ආදායම ' + si(x.inc) + ', වියදම ' + si(x.exp) + '. අරමුදලේ ශේෂය ' + si(balance()) + '.' }); }
  String(m.agenda || '').split('\n').map((l) => l.replace(/^\s*(\d+[.)]|[-•*])\s*/, '').trim()).filter((l) => l.length > 2 && !known.test(l)).slice(0, 12).forEach((l) => add(l.slice(0, 200), '', 10));
  const got = (s) => L1.some((x) => x.t === s);
  D.Topics.filter((x) => !x.room && (big ? x.status === 'sabha' : liveTopic(x))).slice(0, 12).forEach((x) => { if (!got(x.title)) add(x.title, x.raisedBy, 10, { mo: [{ i: dkId(), t: x.resolve || x.title, src: 'topic:' + x.id }] }); });
  const apps = big ? (D.Applications || []).filter((a) => a.status === 'new').slice(0, 25) : [];
  if (apps.length) add('නව සාමාජික අයදුම්පත්', sec, 5, { mo: apps.map((a) => ({ i: dkId(), t: a.name + ' සාමාජිකත්වයට ඇතුළත් කර ගැනීම.', src: 'app:' + a.id })) });
  const bd = (D.Days || {})[EVENT_ID]; if (big && bd && bd.done && m.date > EVENT_DAY && !D.Meetings.some((x) => x.id !== m.id && meetKind(x) === 'sabha' && x.date > EVENT_DAY && x.date < m.date)) { const n = Object.values(bd.in).concat(bd.walk).reduce((a, x) => a + (Number(x.n) || 0), 0), kg = Math.round(bd.bags.reduce((a, x) => a + (Number(x.kg) || 0), 0) * 10) / 10; add('වෙරළ පිරිසිදු කිරීමේ ව්‍යාපෘති වාර්තාව', '', 10, { q: 'සහභාගී වූ පිරිස ' + n + ', එකතු කළ බෑග් ' + bd.bags.length + ', මුළු බර කිලෝග්‍රෑම් ' + kg + '.' }); }
  add('වෙනත් කරුණු', '', 10); add('ඊළඟ රැස්වීම සහ අවසන් කිරීම', '', 5); return L1;
}
const prettySi = (d) => { const [y, m, dd] = d.split('-'); return y + ' ' + MONTHS.si[m - 1] + ' ' + Number(dd); }, siMonth = (ym) => ym.slice(0, 4) + ' ' + MONTHS.si[Number(ym.slice(5, 7)) - 1];
const siClock = (v) => { const m = /^(\d{1,2}):(\d\d)/.exec(v || ''); if (!m) return v || ''; const n = Number(m[1]); return (n < 12 ? 'පෙ.ව. ' : 'ප.ව. ') + (n % 12 || 12) + '.' + m[2]; };
const plusMonth = (ym, n) => { const x = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)); return x.toISOString().slice(0, 7); };
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dkMins = (n) => { const x = String(n % 1440); return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
function dkTimes(m, d) { const a = /^(\d{1,2}):(\d\d)/.exec(m.time || ''); let n = a ? a[1] * 60 + Number(a[2]) : 0; return d.items.map((x) => { const s = n; n += Number(x.m) || 0; return a && Number(x.m) ? siClock(dkMins(s)) + ' – ' + siClock(dkMins(n)) : ''; }); }
/* constitution 12.6.1: 14 days for the general assembly and the committee, one day for a special one; 12.6.2: 10 members, or more than half of the committee */
const DAY_SI = ['ඉරිදා', 'සඳුදා', 'අඟහරුවාදා', 'බදාදා', 'බ්‍රහස්පතින්දා', 'සිකුරාදා', 'සෙනසුරාදා'];
function dkRule(m) { const big = meetKind(m) === 'sabha', com = !big && /කමිටු|කාරක|committee/i.test(m.title), sp = /විශේෂ|special/i.test(m.title); return { days: big || com ? (sp ? 1 : 14) : 0, need: big ? 10 : com ? 5 : 0, by: big || com ? addDays(m.date, sp ? -1 : -14) : '' }; }
/** the meeting whose notice is still to be sent, from ten days before the last day for it */
const dkNotice = () => (dkMay() ? D.Meetings.filter((m) => { const r = m.date >= today() ? dkRule(m) : {}; return r.by && !(m.dk && m.dk.sent) && addDays(r.by, -10) <= today(); }).sort((a, b) => a.date.localeCompare(b.date))[0] : null);
function dkNote(m, d) {
  const s = ['📢 හෙට දැක්ම පදනම', '*' + m.title + '*', '', '📅 ' + prettySi(m.date) + ' (' + DAY_SI[new Date(m.date + 'T00:00:00Z').getUTCDay()] + ')']; if (m.time) s.push('⏰ ' + siClock(m.time)); if (m.place) s.push('📍 ' + m.place);
  s.push('', '*න්‍යාය පත්‍රය*'); d.items.forEach((x, i) => s.push((i + 1) + '. ' + x.t)); s.push('', 'සභාවට ඉදිරිපත් කිරීමට කරුණක් ඇත්නම්, රැස්වීමට පෙර ලේකම්ට දන්වන්න.', 'ඔබගේ සහභාගීත්වය අගය කරමු.', '', 'ලේකම්', 'හෙට දැක්ම පදනම'); return s.join('\n');
}

/* ---------- the minutes: one text, from which the page, the PDF and the members' page are all drawn ---------- */
const DK_SUM = 'තීරණ සාරාංශය', DK_ACT = 'ඉදිරි කටයුතු', DK_RES = { ok: 'සම්මත විය', amend: 'සංශෝධනය සමඟ සම්මත විය', no: 'සම්මත නොවීය', later: 'පසුවට කල් දමන ලදී' };
const dkHere = (d) => D.Members.filter((m) => d.at[m.id]), dkFull = (n) => { const m = D.Members.find((x) => x.name === n), r = m && m.role; return n + (r && r !== 'member' && LABELS.role[r] ? ' (' + LABELS.role[r][0] + ')' : ''); };
function dkText(m, d) {
  const here = dkHere(d), need = dkRule(m).need, S = [], sum = [], act = [], line = (s) => String(s || '').replace(/^\s*(\d+)[.)]\s+/gm, '- ').replace(/^(යෝජනාව|තීරණ සාරාංශය|ඉදිරි කටයුතු)(?=\s*(:|$))/gm, '$1 ').replace(/\n{2,}/g, '\n').trim();
  if (d.start || d.end) S.push(['ආරම්භ වූ වේලාව: ' + (siClock(d.start) || '–'), 'අවසන් වූ වේලාව: ' + (siClock(d.end) || '–')].join('\n'));
  if (d.host) S.push('රැස්වීම මෙහෙයවූයේ: ' + dkFull(d.host));
  S.push('සහභාගී වූ සාමාජිකයන් (' + here.length + '): ' + (here.map((x) => dkFull(x.name)).join(', ') || '–')); if (d.guests) S.push('වෙනත් සහභාගී වූ අය: ' + d.guests);
  if (need) S.push('ගණපූරණය: ' + (here.length >= need ? 'සම්පූර්ණයි' : 'සම්පූර්ණ නැත') + ' (අවශ්‍ය අවම සංඛ්‍යාව ' + need + ')');
  d.items.forEach((x, i) => {
    S.push('', (i + 1) + '. ' + x.t); const n = line(x.x || x.n); if (n) S.push(n);
    (x.mo || []).forEach((q) => { const w = line(q.t).replace(/\n/g, ' '), r = DK_RES[q.r] ? DK_RES[q.r] + (q.r === 'amend' && q.e ? ' (' + q.e + ')' : '') : 'තීරණයක් සටහන් වී නැත'; S.push('යෝජනාව: ' + w, 'යෝජනා කළේ: ' + (q.by || '–') + ' | ස්ථිර කළේ: ' + (q.se || '–') + ' | සභාවේ තීරණය: ' + r); if (q.r === 'ok' || q.r === 'amend') sum.push('- ' + w + (q.r === 'amend' && q.e ? ' සංශෝධනය: ' + q.e : '')); });
    (x.ac || []).forEach((a) => { if (a.t) act.push('- ' + line(a.t).replace(/\n/g, ' ') + ' — ' + (a.w || '–') + ' — ' + (a.d ? prettySi(a.d) : '–')); });
  });
  if (sum.length) S.push('', DK_SUM, ...sum); if (act.length) S.push('', DK_ACT, ...act); if (d.next) S.push('', 'ඊළඟ රැස්වීම: ' + prettySi(d.next)); return S.join('\n');
}
const dkIs = (s) => /^සහභාගී වූ සාමාජිකයන් \(/m.test(s || '');
/** draws that text; any other minutes are shown as they were written */
function minutesDoc(s, H) {
  if (!dkIs(s)) return null; const out = [], L1 = s.split('\n'); let mode = '', p = [], acts = []; const flush = () => { if (p.length) out.push(h('div', { class: 'pre' }, p.join('\n'))); p = []; }, end = () => { if (acts.length) out.push(table(['කටයුත්ත', 'භාරකරු', 'කාලය'], acts)); acts = []; };
  for (let i = 0; i < L1.length; i++) { const l = L1[i], hd = /^\d+\. /.test(l);
    if (hd || l === DK_SUM || l === DK_ACT) { flush(); end(); mode = hd ? '' : l; out.push(h(H, null, l)); }
    else if (l.startsWith('යෝජනාව: ')) { flush(); const r = (L1[i + 1] || '').split(' | '); out.push(h('div', { class: 'motion' }, h('div', null, h('b', null, 'යෝජනාව: '), l.slice('යෝජනාව: '.length)), r.length === 3 ? h('div', { class: 'by' }, r.map((x) => { const c = x.indexOf(': '); return h('span', null, h('small', null, x.slice(0, c)), x.slice(c + 2)); })) : null)); if (r.length === 3) i++; }
    else if (mode === DK_ACT && l.startsWith('- ')) { const r = l.slice(2).split(' — '); while (r.length > 3) r.splice(0, 2, r[0] + ' — ' + r[1]); acts.push([r[0], r[1] || '–', r[2] || '–']); }
    else if (l) { if (mode === DK_ACT) end(); p.push(l); } else flush(); }
  flush(); end(); return out;
}

/* ---------- the page ---------- */
let dkBox = null; const dkCur = (x) => (x && DK.desk.items.find((y) => y.i === x.i)) || x, dkMeet = () => findItem('Meetings', DK.id);
function viewDesk(id) { const m = findItem('Meetings', id); if (!m) return emptyBox(); dkOpen(id); dkBox = h('div', { class: 'desk' }); dkFill(); return h('div', null, dkBox); }
function dkDraw() { if (dkBox && dkBox.isConnected && route().a === 'Desk') { dkFill(); tieLabels(dkBox); } }
function dkFill() {
  const m = dkMeet(), d = DK.desk, st = d && d.stage || 'plan', tab = DK.tab || (st === 'done' ? 'done' : st === 'live' ? (d.end ? 'done' : 'live') : 'plan'); if (!m) return dkBox.replaceChildren(emptyBox());
  const [c, s] = d ? dkState() : ['wait', DK.err === 'net' ? t('offline_write') : DK.err || t('loading')], keep = document.activeElement && dkBox.contains(document.activeElement) ? focusKey() : null;
  const head = [h('div', { class: 'dk-head' }, h('h2', null, m.title), h('div', { class: 'meta' }, [prettyDate(m.date), clock(m.time), m.place].filter(Boolean).join(' · ')), h('div', { id: 'dkState', class: 'dk-state ' + c, role: 'status' }, s))];
  const body = !d ? null : !d.items.length ? dkStart(m) : [tabs([['plan', '1. ' + t('dk_1')], ['live', '2. ' + t('dk_2')], ['done', '3. ' + t('dk_3')]], tab, (v) => { DK.tab = v; dkDraw(); }), { plan: dkPlan, live: dkLive, done: dkDone }[tab](m, d)];
  dkBox.replaceChildren(...[head, body].flat(Infinity).filter(Boolean));
  if (PCM > 1 && d && d.items.length) { if (tab === 'plan' && m.date >= today()) dkBox.append(h('div', { class: 'pc-pane' }, pcSheet(() => dkNoticeSheet(m, d)))); pcCols(dkBox, { plan: '.pc-pane', live: '.dk-at', done: 'h2.sec' }[tab], { live: '.dk-sec:not(.dk-at)', done: '.dk-paper ~ *' }[tab], 'keep'); }
  if (keep) refocus(keep);
}
const dkBtn = (label, icon, fn, cls) => h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick: fn }, icon ? I(icon) : null, ' ' + label), dkOver = (d) => d.stage === 'done';
function dkStart(m) {
  return h('div', { class: 'block panel' }, h('h4', null, t('dk_make')), h('p', { class: 'meta', style: 'margin-bottom:14px' }, t(meetKind(m) === 'sabha' ? 'dk_make_d' : 'dk_make_op')), dkBtn(t('dk_make'), 'plus', () => { dkDo({ o: 'init', l: dkFirst(m) }); dkSync(); dkDraw(); }, 'primary'));
}
function dkRuleLine(m, d) {
  const r = dkRule(m); if (!r.by) return null; const left = Math.round((new Date(r.by) - new Date(today())) / 864e5);
  if (d.sent) return h('div', { class: 'dk-rule ok' }, I('check'), h('span', null, h('b', null, t('dk_sent_on', prettyDate(d.sent))), d.sent > r.by ? h('small', null, t('dk_sent_late', r.days)) : null));
  if (m.date < today()) return null;
  return h('div', { class: 'dk-rule ' + (left < 0 ? 'late' : 'waits') }, I('cal'), h('span', null, h('b', null, left < 0 ? t('dk_by_past', prettyDate(r.by)) : t('dk_by', prettyDate(r.by))), h('small', null, left < 0 ? t('dk_by_past_d', r.days) : left ? t('dk_by_d', left, r.days) : t('dk_by_0', r.days))));
}
function dkPlan(m, d) {
  const tm = dkTimes(m, d), over = dkOver(d), total = d.items.reduce((a, x) => a + (Number(x.m) || 0), 0);
  return [dkRuleLine(m, d), h('h2', { class: 'sec' }, t('agenda'), total ? h('span', { class: 'meta' }, t('dk_mins', total)) : null),
    h('ol', { class: 'dk-list' }, d.items.map((x, i) => h('li', null, h('button', { type: 'button', class: 'dk-item', disabled: over, onclick: () => dkItemSheet(x) }, h('i', null, i + 1), h('span', null, x.t, h('small', null, [tm[i], x.p, (x.mo || []).length ? t('dk_mo_n', x.mo.length) : ''].filter(Boolean).join(' · '))), over ? null : I('edit'))))),
    over ? null : dkBtn(t('dk_add'), 'plus', () => dkItemSheet(null)),
    h('div', { class: 'toolbar', style: 'margin-top:18px' }, m.date >= today() && PCM < 2 ? dkBtn(t('dk_notice'), 'share', () => dkNoticeSheet(m, d), 'primary wide') : null, dkBtn(t('dk_agenda_pdf'), 'print', () => drawReport('agenda', { meetingId: m.id, desk: d }), 'gold wide'))];
}
const dkNames = () => { const at = DK.desk.at, l = D.Members.filter((x) => x.name && x.status !== 'inactive'), a = l.filter((x) => at[x.id]).map((x) => x.name), b = l.filter((x) => !at[x.id]).map((x) => x.name); return [[t('dk_here'), a], [t('dk_nothere'), b]]; };
function dkPick(id, v, none) { const g = dkNames(), all = g.flatMap((x) => x[1]), s = h('select', { id }, h('option', { value: '' }, none || '—'), v && !all.includes(v) ? h('option', { value: v }, v) : null, g.map(([l, n]) => (n.length ? h('optgroup', { label: l }, n.map((x) => h('option', { value: x }, x))) : null))); s.value = v || ''; return s; }
const dkField = (l, i) => h('div', { class: 'field' }, h('label', { for: i.id }, l), i), dkArea = (id, v, rows) => { const a = h('textarea', { id, rows: String(rows || 3) }); a.value = v || ''; return a; };
function dkSheet(title, fields, save, del, extra) {
  const er = h('div', { class: 'err', role: 'alert' });
  openSheet([h('h3', null, title), h('form', { onsubmit: (e) => { e.preventDefault(); const bad = save(); if (bad) { er.textContent = bad; return; } closeSheet(); dkDraw(); }, onchange: () => { er.textContent = ''; } }, fields, er, extra || null,
    h('div', { class: 'actions' }, del ? h('button', { type: 'button', class: 'btn danger', onclick: () => { del(); closeSheet(); dkDraw(); } }, t('delete')) : null, h('button', { type: 'submit', class: 'btn primary' }, t('save'))))]);
}
function dkItemSheet(x) {
  x = dkCur(x); const d = DK.desk, i = x ? d.items.indexOf(x) : -1, ti = h('input', { id: 'dk_t', type: 'text', maxlength: '200', value: x ? x.t : '' }), pr = dkPick('dk_p', x && x.p), mi = h('input', { id: 'dk_m', type: 'number', min: '0', max: '180', inputmode: 'numeric', value: x ? x.m || '' : '10' }), q = dkArea('dk_q', x && x.q);
  const move = (n) => () => { const l = d.items.map((y) => y.i); l.splice(i + n, 0, l.splice(i, 1)[0]); dkDo({ o: 'order', l }); closeSheet(); dkDraw(); };
  const held = x && (x.mo || []).concat(x.ac || []).some((k) => k.done);
  dkSheet(t(x ? 'dk_item' : 'dk_add'), [dkField(t('title') + ' *', ti), h('div', { class: 'two' }, dkField(t('dk_p'), pr), dkField(t('dk_m'), mi)), dkField(t('dk_q'), q), h('div', { class: 'meta', style: 'margin:-8px 0 12px' }, t('dk_q_d'))],
    () => { if (!ti.value.trim()) { ti.focus(); return t('field_need'); } dkDo({ o: 'item', i: x ? x.i : dkId(), f: { t: ti.value, p: pr.value, m: String(Number(mi.value) || ''), q: q.value } }); },
    x && !held ? () => dkDo({ o: 'del', i: x.i }) : null,
    x && d.items.length > 1 ? h('div', { class: 'two', style: 'margin-bottom:10px' }, h('button', { type: 'button', class: 'btn', disabled: i < 1, onclick: move(-1) }, '↑ ' + t('dk_up')), h('button', { type: 'button', class: 'btn', disabled: i === d.items.length - 1, onclick: move(1) }, '↓ ' + t('dk_down'))) : null);
}
function dkNoticeSheet(m, d) {
  const tx = dkNote(m, d), sent = () => { dkDo({ o: 'set', k: 'sent', v: today() }); dkSync(); closeSheet(); dkDraw(); toast(t('saved')); };
  openSheet([h('h3', null, t('dk_notice')), h('div', { class: 'block pre dk-note' }, tx), h('div', { class: 'two' }, h('a', { class: 'btn primary', href: 'https://wa.me/?text=' + encodeURIComponent(tx), target: '_blank', rel: 'noopener' }, I('share'), ' WhatsApp'), dkBtn(t('dk_copy'), 'copy', async () => toast(t((await copyText(tx)) ? 'dk_copied' : 'error')))),
    h('div', { class: 'meta', style: 'margin:16px 0 8px' }, t('dk_sent_q')), dkBtn(d.sent ? t('dk_sent_on', prettyDate(d.sent)) : t('dk_sent_b'), 'check', sent, d.sent ? '' : 'gold')]);
}
const nowHM = () => { const x = new Date(Date.now() + 330 * 6e4); return x.toISOString().slice(11, 16); };
/* ---------- during the meeting ---------- */
function dkLive(m, d) {
  const over = dkOver(d), n = dkHere(d).length, need = dkRule(m).need;
  if (!d.start) return [h('div', { class: 'block panel', style: 'text-align:center' }, h('h4', { style: 'justify-content:center' }, t('dk_ready')), h('p', { class: 'meta', style: 'margin-bottom:14px' }, t('dk_ready_d')), dkBtn(t('dk_begin'), 'check', () => { dkDo({ o: 'set', k: 'start', v: nowHM() }, { o: 'set', k: 'stage', v: 'live' }, ...(d.host ? [] : [{ o: 'set', k: 'host', v: dkRole('chair') }])); DK.open = PCM > 1 ? DK.desk.items[0].i : 'at'; DK.tab = 'live'; dkSync(); dkDraw(); }, 'primary'))];
  const times = (k, l) => { const i = h('input', { type: 'time', id: 'dk_' + k, value: d[k] || '', disabled: over, onchange: (e) => dkDo({ o: 'set', k, v: e.target.value }) }); return dkField(l, i); };
  const host = dkPick('dk_host', d.host); host.disabled = over; host.addEventListener('change', () => dkDo({ o: 'set', k: 'host', v: host.value })); const gu = h('input', { type: 'text', id: 'dk_g', value: d.guests || '', disabled: over, onchange: (e) => dkDo({ o: 'set', k: 'guests', v: e.target.value }) });
  const ord = Object.keys(LABELS.role), all = D.Members.filter((x) => x.name && (x.status !== 'inactive' || d.at[x.id])).sort((a, b) => ord.indexOf(a.role) - ord.indexOf(b.role) || a.name.localeCompare(b.name));
  const cnt = h('b', null), sum = () => { const k = dkHere(DK.desk).length; cnt.textContent = need ? k + ' / ' + need : String(k); at.classList.toggle('ok', !need || k >= need); sub.textContent = need ? t(k >= need ? 'dk_quorum' : 'dk_quorum_no', need - k) : t('dk_people', k); };
  const sub = h('small', null), toggle = (k) => () => { DK.open = DK.open === k ? '' : k; dkDraw(); }, aside = PCM > 1, at = h('section', { class: 'dk-sec dk-at' + (DK.open === 'at' || aside ? ' open' : '') }, h('button', { type: 'button', class: 'dk-item', 'aria-expanded': String(DK.open === 'at'), onclick: toggle('at') }, I('users'), h('span', null, t('dk_at_t'), sub), cnt, I('chev')),
    DK.open === 'at' || aside ? h('div', { class: 'dk-in' }, h('div', { class: 'meta', style: 'margin-bottom:10px' }, t('dk_tick')), h('div', { class: 'mchips' }, all.map((x) => h('button', { type: 'button', class: 'mchip' + (d.at[x.id] ? ' on' : ''), 'aria-pressed': String(!!d.at[x.id]), disabled: over, onclick: (e) => { const on = !DK.desk.at[x.id]; dkDo({ o: 'at', id: x.id, on, t: nowHM() }); e.currentTarget.classList.toggle('on', on); e.currentTarget.setAttribute('aria-pressed', String(on)); sum(); } }, x.name))),
      h('div', { class: 'dk-two' }, dkField(t('dk_host'), host), dkField(t('dk_guests'), gu), times('start', t('dk_start')), times('end', t('dk_end'))), aside ? null : dkBtn(t('dk_at_ok'), 'check', () => { DK.open = (DK.desk.items.find((x) => !x.ok) || {}).i || ''; dkDraw(); }, 'primary')) : null);
  sum();
  return [at, d.items.map((x, i) => dkOne(x, i, d, over, toggle)), over ? null : h('div', { style: 'margin-top:18px' }, h('div', { class: 'two' }, dkBtn(t('dk_add'), 'plus', () => dkItemSheet(null)), dkBtn(t('dk_finish'), 'check', () => { dkDo(...(d.end ? [] : [{ o: 'set', k: 'end', v: nowHM() }])); DK.tab = 'done'; dkSync(); dkDraw(); window.scrollTo(0, 0); }, d.items.every((x) => x.ok) ? 'primary' : '')))];
}
function dkOne(x, i, d, over, toggle) {
  const on = DK.open === x.i, mo = x.mo || [], ac = x.ac || [], left = mo.filter((q) => !q.r).length;
  const box = h('section', { class: 'dk-sec' + (on ? ' open' : '') + (x.ok ? ' ok' : '') }, h('button', { type: 'button', class: 'dk-item', 'aria-expanded': String(on), onclick: toggle(x.i) }, h('i', null, x.ok ? '✓' : i + 1), h('span', null, x.t, h('small', null, [x.p, left ? t('dk_mo_left', left) : mo.length ? t('dk_mo_n', mo.length) : ''].filter(Boolean).join(' · '))), I('chev')));
  if (!on) return box;
  const no = dkArea('dk_n', x.n, 5); no.disabled = over; no.placeholder = t('dk_n_ph'); no.addEventListener('input', () => dkDo({ o: 'item', i: x.i, f: { n: no.value, x: '' } }));
  const next = () => { const k = DK.desk.items[DK.desk.items.findIndex((y) => y.i === x.i) + 1]; dkDo({ o: 'item', i: x.i, f: { ok: '1' } }); DK.open = k ? k.i : ''; dkDraw(); const el = dkBox.querySelector('.dk-sec.open'); if (el) el.scrollIntoView({ block: 'start' }); };
  box.append(h('div', { class: 'dk-in' }, x.q ? h('div', { class: 'dk-q' }, h('div', { class: 'pre' }, words(x.q)), over ? null : h('button', { type: 'button', class: 'linkbtn', onclick: () => reveal(() => { no.value = (no.value.trim() ? no.value.trim() + '\n' : '') + x.q; dkDo({ o: 'item', i: x.i, f: { n: no.value, x: '' } }); }) }, I('plus'), t('dk_q_use'))) : null,
    dkField(t('dk_n'), no),
    mo.map((q) => h('button', { type: 'button', class: 'dk-mo ' + (q.r || 'open'), disabled: over || !!q.done, onclick: () => dkMotion(x, q) }, h('span', null, h('b', null, t('dk_motion') + ': '), q.t, h('small', null, [t('dk_by_n') + ': ' + (q.by || '–'), t('dk_se_n') + ': ' + (q.se || '–')].join(' · '))), h('em', null, q.r ? t('dk_r_' + q.r) : t('dk_r_none')))),
    ac.map((a) => h('button', { type: 'button', class: 'dk-mo act', disabled: over || !!a.done, onclick: () => dkAct(x, a) }, h('span', null, h('b', null, t('task') + ': '), a.t, h('small', null, [a.w || '–', a.d ? prettyDate(a.d) : ''].filter(Boolean).join(' · '))))),
    over ? null : [h('div', { class: 'two' }, dkBtn(t('dk_motion'), 'plus', () => dkMotion(x, null)), dkBtn(t('task'), 'plus', () => dkAct(x, null))), dkBtn(t(i < d.items.length - 1 ? 'dk_next' : 'dk_ok'), 'check', next, 'primary dk-next')]));
  return box;
}
function dkMotion(x, q) {
  if (q) q = (dkCur(x).mo || []).find((y) => y.i === q.i) || q;
  const tx = dkArea('dk_mt', q && q.t, 3), by = dkPick('dk_by', q ? q.by : ''), se = dkPick('dk_se', q ? q.se : ''), am = dkArea('dk_e', q && q.e, 2), af = dkField(t('dk_e') + ' *', am); let r = q ? q.r || '' : '';
  const box = h('div', { class: 'dk-res', role: 'group', 'aria-label': t('dk_res') }), draw = () => { af.hidden = r !== 'amend'; box.replaceChildren(...['ok', 'amend', 'no', 'later'].map((k) => h('button', { type: 'button', class: 'mchip' + (r === k ? ' on' : ''), 'aria-pressed': String(r === k), onclick: () => { r = r === k ? '' : k; draw(); } }, t('dk_r_' + k)))); }; draw();
  dkSheet(t('dk_motion'), [dkField(t('dk_mt') + ' *', tx), h('div', { class: 'two' }, dkField(t('dk_by_n'), by), dkField(t('dk_se_n'), se)), h('div', { class: 'field' }, h('div', { style: 'font-size:14px;margin-bottom:4px' }, t('dk_res')), box), af],
    () => { if (!tx.value.trim()) { tx.focus(); return t('field_need'); } if (r === 'amend' && !am.value.trim()) { am.focus(); return t('field_need'); } if (by.value && by.value === se.value) return t('dk_same'); dkDo({ o: 'mo', i: x.i, m: { i: q ? q.i : dkId(), t: tx.value, by: by.value, se: se.value, r, e: r === 'amend' ? am.value : '' } }); },
    q ? () => dkDo({ o: 'model', i: x.i, id: q.i }) : null);
}
function dkAct(x, a) {
  if (a) a = (dkCur(x).ac || []).find((y) => y.i === a.i) || a;
  const tx = h('input', { id: 'dk_at', type: 'text', maxlength: '300', value: a ? a.t : '' }), w = h('select', { id: 'dk_w' }, h('option', { value: '' }, '—'), personGroups().map(([l, n]) => (n.length ? h('optgroup', { label: l }, n.map((k) => h('option', { value: k }, k))) : null))), dt = h('input', { id: 'dk_d', type: 'date', min: today(), value: a ? a.d || '' : '' }); w.value = a ? a.w || '' : '';
  dkSheet(t('task'), [dkField(t('dk_at') + ' *', tx), dkField(t('owner') + ' *', w), dkField(t('due') + ' *', dt)], () => { if (!tx.value.trim() || !w.value || !dt.value) { (!tx.value.trim() ? tx : !w.value ? w : dt).focus(); return t('field_need'); } dkDo({ o: 'ac', i: x.i, a: { i: a ? a.i : dkId(), t: tx.value, w: w.value, d: dt.value } }); }, a ? () => dkDo({ o: 'acdel', i: x.i, id: a.i }) : null);
}
/* ---------- after it ---------- */
function dkGaps(m, d) {
  const need = dkRule(m).need, mo = d.items.flatMap((x) => x.mo || []), out = [], n = dkHere(d).length;
  if (need && n < need) out.push(t('dk_g_q', n, need)); if (!d.end) out.push(t('dk_g_end'));
  const a = mo.filter((q) => !q.r).length, b = mo.filter((q) => (q.r === 'ok' || q.r === 'amend') && (!q.by || !q.se)).length; if (a) out.push(t('dk_g_r', a)); if (b) out.push(t('dk_g_by', b));
  const e = d.items.filter((x) => !(x.x || x.n || '').trim() && !(x.mo || []).length); if (e.length) out.push(t('dk_g_n', e.map((x) => x.t).join(', '))); if (!filesOf(m.id).length) out.push(t('dk_g_shot')); return out;
}
function dkDone(m, d) {
  const over = dkOver(d), gaps = dkGaps(m, d), text = over ? m.minutes || '' : dkText(m, d), mo = d.items.flatMap((x) => x.mo || []).filter((q) => !q.done && (q.r === 'ok' || q.r === 'amend') && !/^(app|prev):/.test(q.src || '')).length, ac = d.items.flatMap((x) => x.ac || []).filter((a) => !a.done).length, has = d.items.some((x) => x.n), appr = m.minutesStatus === 'approved';
  const nx = h('input', { type: 'date', id: 'dk_next', value: d.next || '', disabled: over, onchange: (e) => { dkDo({ o: 'set', k: 'next', v: e.target.value }); dkDraw(); } });
  const pdf = (cls) => dkBtn('PDF', 'print', () => drawReport('minutes', { meetingId: m.id, text }), cls);
  return [over ? h('div', { class: 'dk-rule ok' }, I('check'), h('span', null, h('b', null, t(appr ? 'dk_done_a' : 'dk_done')), h('small', null, t(appr ? 'dk_done_ad' : 'dk_done_d')))) : gaps.length ? h('div', { class: 'dk-gaps' }, h('b', null, t('dk_gaps')), h('ul', null, gaps.map((g) => h('li', null, g)))) : null,
    over ? h('div', { class: 'toolbar' }, pdf('primary'), dkBtn(t('open_meeting'), 'meet', () => go('#/Meetings/' + m.id), 'wide'), appr ? null : dkBtn(t('dk_reopen'), 'edit', () => { dkDo({ o: 'set', k: 'stage', v: 'live' }); DK.tab = 'live'; dkSync(); dkDraw(); }, 'ghost wide'))
      : [dkField(t('dk_nextday'), nx), D.settings.aiOn && has ? h('div', { class: 'block panel' }, h('p', { class: 'meta', style: 'margin-bottom:10px' }, t('dk_ai_d')), dkPolish(d)) : null],
    h('h2', { class: 'sec' }, t('dk_paper')), over ? null : h('div', { class: 'meta', style: 'margin-bottom:10px' }, t('dk_fix')),
    h('div', { class: 'dk-paper reader' }, dkPens(minutesDoc(text, 'h2'), over) || h('div', { class: 'rd-txt' }, text)),
    over ? null : [h('div', { class: 'meta', style: 'margin:18px 0 8px' }, t('dk_save_d', mo, ac)), h('div', { class: 'toolbar' }, dkBtn(t('dk_save'), 'check', (e) => dkFinish(m, e.currentTarget), 'primary wide'), pdf('gold wide'))]];
}
/** a pencil beside every item that has words */
function dkPens(l, over) {
  if (!l || over) return l; l.forEach((e) => { const k = e.tagName === 'H2' && /^(\d+)\. /.exec(e.textContent), x = k && DK.desk.items[k[1] - 1]; if (x) e.append(h('button', { type: 'button', class: 'linkbtn dk-pen', 'aria-label': t('dk_words') + ': ' + x.t, onclick: () => dkWords(x) }, I('edit'))); }); return l;
}
function dkPolish(d) {
  const b = dkBtn(t(d.items.some((x) => x.x) ? 'dk_ai2' : 'dk_ai'), 'spark', async () => {
    b.disabled = true; b.textContent = t('sh_wait'); try { await dkFlush(); const l = await api('aiPolish', { id: DK.id }); dkDo(...l.map((r) => ({ o: 'item', i: r.i, f: { x: r.x } }))); toast(t('dk_ai_ok'), 5000); } catch (e) { toast(errMsg(e), 6000); } dkDraw();
  }, 'gold'); return b;
}
function dkWords(x) {
  x = dkCur(x);
  const a = dkArea('dk_x', x.x || x.n, 9), raw = x.x && x.n && x.x !== x.n ? h('div', { class: 'dk-q' }, h('small', null, t('dk_raw')), h('div', { class: 'pre' }, x.n), h('button', { type: 'button', class: 'linkbtn', onclick: () => { a.value = x.n; } }, t('dk_raw_use'))) : null;
  dkSheet(x.t, [dkField(t('dk_words'), a), raw], () => dkDo({ o: 'item', i: x.i, f: { x: a.value } }));
}
async function dkFlush() { for (let i = 0; i < 4 && (DK.busy || DK.q.length); i++) { await dkSync(); if (DK.err) throw new Error(DK.err === 'net' ? 'Failed to fetch' : DK.err); } }
async function dkFinish(m, b) {
  const old = (m.minutes || '').trim(); if (old && !dkIs(old) && !b._sure) { b._sure = true; toast(t('dk_over'), 7000); return; }
  b.disabled = true;
  try {
    await dkFlush(); const r = await api('deskFinish', { id: m.id, minutes: dkText(m, DK.desk) }); DK.desk = r.desk; DK.tab = 'done'; dkKeep();
    const put = (sheet, o) => { upsert(sheet, o); RECENT[sheet + '|' + o.id] = { sheet, obj: o, at: Date.now() }; }; put('Meetings', r.meeting); r.prev.forEach((x) => put('Meetings', x)); r.topics.forEach((x) => put('Topics', x)); r.tasks.forEach((x) => put('Tasks', x)); r.apps.forEach((x) => put('Applications', x));
    dkDraw(); window.scrollTo(0, 0); toast(t('dk_done'));
  } catch (e) { b.disabled = false; toast(errMsg(e), 6000); }
}
/* ------------------------------------------------------------------ search */
function viewSearch() { return h('div', { style: 'max-width:760px' }, h('div', { class: 'pagehead' }, h('h1', null, t('search'))), finderBody(true)); }
const saidBeside = (a) => { const x = a.type === 'Topics' && a.action === 'created' ? findItem('Topics', a.refId) : null; return x && x.raisedBy && x.raisedBy !== a.who ? h('small', null, t('raised_by') + ': ' + x.raisedBy) : null; };
/* What was done, in words, and what a press on the line opens. An idea or a project is named too, so that nobody looks for it in the wrong place. */
const actWords = (a) => { const k = a.type && a.who !== 'Admin' && !['commented', 'uncommented', 'agreed', 'voted', 'uploaded'].includes(a.action) && I18N[lang]['t_' + a.type] ? t('t_' + a.type) : '', w = t('a_' + a.action); return (lang === 'si' ? [k, w] : [w, k]).filter(Boolean).join(' '); };
function actOpen(a) {
  if (a.action === 'deleted') return null; const x = findItem(a.type, a.refId); if (!x) return null;
  if (a.type === 'Ideas') return () => { F.idea = 'all'; go('#/Ideas'); setTimeout(() => pcOpen('Ideas', x, () => ideaSheet(x)), 120); };
  return DETAIL[a.type] || a.type === 'Projects' ? () => go('#/' + a.type + '/' + a.refId) : null;
}
function activityFeed(n) {
  const list = (D.Activity || []).slice(0, n);
  if (!list.length) return null;
  return h('div', { class: 'feed' }, list.map((a) => { const can = actOpen(a);
    return h('div', { class: 'it', onclick: can },
      h('span', { class: 'avatar' }, initials(a.who)),
      h('div', { class: 'tx' }, h('b', null, a.who), ' ', actWords(a), a.summary ? [' ', h('q', null, words(a.summary))] : null, saidBeside(a), h('small', null, ago(a.at))), can ? I('chev') : null); }));
}
const findItem = (type, id) => (D[type] || []).find((x) => x.id === id);

function chips(key, list) { return tabs(list, F[key], (v) => { F[key] = v; render(); }); }
/* who may enter or change it: the server decides and says so in D.can */
const canDo = (type) => !D || !D.can || D.can[type] !== false, noRight = (type) => t(D && D.basic ? 'e_no_basic' : type === 'Finance' ? 'e_no_money' : 'e_no_topic');
/* Committee members and the legal adviser: a short menu. The server refuses the rest in any case. */
const BASIC = ['Tasks', 'Projects', 'Ideas', 'Meetings', 'Minutes', 'Topics', 'Decisions', 'Polls', 'Finance', 'Mine', 'Officers', 'Say', 'Constitution', 'Story', 'Assets', 'Activity', 'Devices', 'Settings'], basicOut = (a) => !!(D && D.basic) && !BASIC.concat('home', 'menu', 'more', 'search').includes(a);
function pageHead(title, sheet, preset, extra) { return h('div', { class: 'pagehead' }, h('h1', null, title), h('div', { class: 'ph-actions' }, extra || null, sheet && canDo(sheet) ? h('button', { class: 'pill-btn main', onclick: () => openForm(sheet, preset) }, I('plus'), t('add')) : null)); }
const reportBtn = (kind, p) => h('button', { class: 'pill-btn ghostish', onclick: () => openReport(kind, p || {}), title: t('report_btn_d') }, I('download'), t('report_btn'));

function viewTasks() {
  const sv = simple(), all = D.Tasks, f = (!sv || ['mine', 'open', 'done'].includes(F.tk) ? F.tk : '') || (sv || myTasks().length ? 'mine' : 'open');
  const todo = all.filter((x) => x.status === 'todo' || !x.status), doing = all.filter((x) => x.status === 'doing'), done = all.filter((x) => x.status === 'done');
  const sets = { open: openTasks(), mine: myTasks(), late: openTasks().filter(isLate), done, today: openTasks().filter((x) => x.dueDate === today()), all };
  const pct = all.length ? Math.round((done.length / all.length) * 100) : 0;
  const sub = (label, n, cls) => h('h2', { class: 'sec' + (cls || '') }, h('div', null, label + ' ', h('span', { class: 'cnt' }, '· ' + n)));
  let body;
  if (f === 'done') {
    const groups = {}; done.slice().sort(desc('completedAt')).forEach((x) => { const k = (x.completedAt || '').slice(0, 7) || '—'; (groups[k] = groups[k] || []).push(x); });
    body = Object.keys(groups).length ? Object.keys(groups).map((k) => [sub(k === '—' ? t('no_date') : monthName(k), groups[k].length), groups[k].map(taskCard)]) : null;
  } else if (f === 'open' || f === 'mine') {
    const late = sets[f].filter(isLate), rest = sets[f].filter((x) => !isLate(x));
    const d = rest.filter((x) => x.status === 'doing').sort(byDue), td = rest.filter((x) => x.status !== 'doing').sort(byDue);
    body = sets[f].length ? [late.length ? [sub(t('f_late'), late.length), late.sort(byDue).map(taskCard)] : null,
      d.length ? [sub(t('st_doing'), d.length), d.map(taskCard)] : null, td.length ? [sub(t('st_todo'), td.length), td.map(taskCard)] : null] : null;
  } else { const list = (sets[f] || sets.open).slice().sort(byDue); body = list.length ? list.map(taskCard) : null; }
  return h('div', null, pageHead(t('tasks'), 'Tasks'),
    h('div', { class: 'grid' }, h('div', { class: 'stack flat' },
      tabs([['mine', t('f_mine'), sets.mine.length], ['late', t('f_late'), sets.late.length], ['today', t('f_today'), sets.today.length], ['open', t('f_open'), sets.open.length], ['done', t('f_done'), done.length], ['all', t('f_all'), all.length]].filter((x) => !sv || ['mine', 'open', 'done'].includes(x[0])), f, (v) => { F.tk = v; render(); }),
      body || (f === 'open' ? stateBox('', 'tasks', t('st_empty_t'), t('st_empty_d'), t('new_task'), () => openForm('Tasks')) : stateBox('', 'tasks', t('no_tasks_here'), '', t('see_open'), () => { F.tk = 'open'; render(); }))),
    sv ? null : h('div', { class: 'stack lane' },
      h('section', null, h('h2', { class: 'sec' }, t('task_progress')), meter(done.length, all.length), h('div', { class: 'meta' }, t('st_todo') + ' ' + todo.length + ' · ' + t('st_doing') + ' ' + doing.length)),
      nextMeeting(true))));
}
/* ---------- discussion rooms: the server sends a room only to its members, so whoever is not in it never sees that it exists ---------- */
const ROOMS = () => D.rooms || { all: { name: '', names: (D.users || []).map((u) => u.name) } };
const roomOf = (x) => (x.room === 'm0' || x.room === 'r1' ? x.room : 'all');
const roomList = () => { const R = ROOMS(); return [R.r1 ? ['r1', R.r1.name] : null, ['all', R.all.name], R.m0 ? ['m0', R.m0.name] : null].filter(Boolean); };
const saidBy = (x, n) => D.Comments.some((c) => c.parentId === x.id && (c.author === n || likesOf(c).includes(n))) || D.Polls.some((p) => p.topicId === x.id && n in (p.votes || {}));
const liveTopic = (x) => (x.status === 'open' || x.status === 'discussing') && !x.movedTo;
const needsMe = (x) => liveTopic(x) && !!x.replyBy && x.createdBy !== me() && !saidBy(x, me());
const topicsForMe = () => D.Topics.filter(needsMe).sort((a, b) => a.replyBy.localeCompare(b.replyBy));
/* Where it was talked about: the server sends only the places of this person's own layer and below. */
const PLACES = () => D.places || [{ k: 'all', name: ROOMS().all.name }, { k: 'sabha', name: '' }];
const placeName = (p) => p.k === 'sabha' ? t('st2') : p.name;
const inner = (k) => k !== 'all' && k !== 'sabha' && k !== 'none' && !!k;
const roomFor = (k) => !ROOMS().r1 ? 'all' : k === 'm0' && ROOMS().m0 ? 'm0' : inner(k) ? 'r1' : k === 'all' || k === 'sabha' ? 'all' : '';
const whereList = (dec) => [['', '— ' + t('wh_pick') + ' —']].concat(PLACES().filter((p) => !dec || !inner(p.k)).map((p) => [p.k, placeName(p)]), dec ? [] : [['none', t('wh_none')]]);
const whereEdit = (x) => !x.id || (x.createdBy === me() && (x.path || []).length > 0 && x.path.length <= 2 && !x.meetingId);
const seenBy = (k) => { const n = (ROOMS()[k] || ROOMS().all).names; return k === 'r1' || k === 'm0' ? t('wh_see', n.join(', ')) : t('wh_see_all', ROOMS().all.name, n.length); };
const bag = (s) => [...new Set(String(s || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\u200d ]/gu, ' ').split(/\s+/).filter((w) => w.length > 2))];
function alike(title, id) { const a = bag(title); if (a.length < 2) return null; return D.Topics.find((x) => { if (x.id === id || x.movedTo || x.status === 'closed') return false; const b = bag(x.title), n = a.filter((w) => b.includes(w)).length; return n > 1 && n / Math.min(a.length, b.length) >= 0.6; }) || null; }
const alikeNote = (x) => h('p', { class: 'sp-ask', role: 'status' }, I('alert'), h('span', null, t('wh_same', x.title), x.raisedBy ? ' ' + t('id_first', x.raisedBy, shortDate(x.date)) : '', ' ', h('button', { class: 'linkbtn', type: 'button', onclick: () => { closeSheet(); go('#/Topics/' + x.id); } }, t('wh_same_go'))));
/* The same idea again: the first one keeps the name, the next person agrees with it instead of racing for it. */
const backers = (x) => { try { const l = typeof x.backers === 'string' ? JSON.parse(x.backers || '[]') : x.backers; return Array.isArray(l) ? l : []; } catch (e) { return []; } };
const canBack = (x) => x.proposedBy !== me() && !backers(x).includes(me()) && !['used', 'dropped'].includes(x.status);
function alikeIdea(title, id) { const a = bag(title); if (a.length < 2) return null; return (D.Ideas || []).find((x) => { if (x.id === id || x.status === 'dropped') return false; const b = bag(x.title), n = a.filter((w) => b.includes(w)).length; return n > 1 && n / Math.min(a.length, b.length) >= 0.6; }) || null; }
async function backIdea(x) { try { upsert('Ideas', await api('backIdea', { id: x.id })); closeSheet(); render(); toast(t('id_backed'), 5000); return true; } catch (e) { toast(errMsg(e)); return false; } }
const ideaNote = (x, after) => h('div', { class: 'sp-ask', role: 'status' }, I('bulb'), h('div', null, h('div', null, t('id_same', x.title), ' ', t('id_first', x.proposedBy || '–', shortDate(x.date))), canBack(x) ? h('button', { class: 'btn primary', type: 'button', style: 'margin-top:8px', onclick: async () => { if (await backIdea(x) && after) after(); } }, I('check'), ' ' + t('id_back')) : null, h('div', { class: 'meta', style: 'margin-top:6px' }, t('id_apart'))));
function ideaForm(inputs, it) {
  const same = h('div'); inputs.title.parentNode.append(same); if (it.id) { inputs.proposedBy.readOnly = true; inputs.date.readOnly = true; } else if (!inputs.proposedBy.value) inputs.proposedBy.value = me();
  inputs.title.addEventListener('input', () => { const x = alikeIdea(inputs.title.value, it.id); same.replaceChildren(...(x ? [ideaNote(x)] : [])); });
}
const ideaPeople = (x) => backers(x).length ? h('div', { class: 'block' }, h('h4', null, t('id_agree', backers(x).length)), h('div', null, backers(x).join(', '))) : null;
function joinIdea(x) {
  const l = (D.Ideas || []).filter((y) => y.id !== x.id && y.status !== 'dropped'); if (!l.length || !D.me || !['chair', 'vicechair', 'secretary'].includes(D.me.role)) return null;
  const s = h('select', { 'aria-label': t('id_join') }, [h('option', { value: '' }, t('id_join'))].concat(l.map((y) => h('option', { value: y.id }, y.title))));
  s.onchange = async () => { if (!s.value) return; s.disabled = true; try { const r = await api('mergeIdea', { id: x.id, into: s.value }); D.Ideas = D.Ideas.filter((y) => y.id !== r.gone); upsert('Ideas', r.item); closeSheet(); render(); toast(t('id_joined'), 9000); } catch (e) { s.disabled = false; toast(errMsg(e)); } };
  return h('div', { style: 'margin-top:12px' }, s, h('div', { class: 'meta', style: 'margin-top:4px' }, t('id_join_d')));
}
/* The day to discuss it, in one tap. */
const plusDays = (n) => { const d = new Date(today() + 'T12:00:00'); d.setDate(d.getDate() + n); const p = (k) => String(k).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
function dayPick(set) {
  const m = D.Meetings.filter((k) => k.date && k.date > today()).sort((a, c) => a.date.localeCompare(c.date))[0], b = (l, v) => h('button', { type: 'button', class: 'pill-btn', onclick: () => set(v) }, l);
  return h('div', { class: 'daypick' }, b(t('dy_1'), plusDays(1)), b(t('dy_3'), plusDays(3)), b(t('dy_7'), plusDays(7)), m ? b(t('dy_m', shortDate(m.date)), m.date) : null);
}
const dayFor = (i) => dayPick((v) => { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); });
/* The form: choosing the place also chooses who will see it, and says so before anything is saved. */
/* Who said it. The names offered are those of the place where it was said, so that a wrong one is hard to pick. */
const mayWho = (x) => !x.id || x.createdBy === me() || !!D.seeAll;
function whoFrom(k) { const g = personGroups(); return inner(k) && ROOMS()[k === 'm0' ? 'm0' : 'r1'] ? [['', ROOMS()[k === 'm0' ? 'm0' : 'r1'].names]] : k === 'all' ? g.filter(([l]) => l !== t('grp_members')) : g; }
function whoForm(sel, k) {
  const cur = sel.value, g = whoFrom(k), opt = (n) => h('option', { value: n }, n); sel.replaceChildren(h('option', { value: '' }, '— ' + t('choose_person') + ' —'), ...g.flatMap(([l, n]) => (l ? [h('optgroup', { label: l }, n.map(opt))] : n.map(opt))));
  sel.value = g.some(([, n]) => n.includes(cur)) ? cur : '';
}
function whereForm(inputs, it) {
  const by = inputs.raisedBy;
  if (by) {
    const v = by.value; let auto = false; whoForm(by, inputs.where ? inputs.where.value : it.where);
    if (it.id && v && !by.value) { by.append(h('option', { value: v }, v)); by.value = v; }
    by.addEventListener('change', () => { auto = false; });
    // a new idea is one's own; anything said somewhere has to be given its person
    if (inputs.where) inputs.where.addEventListener('change', () => { const k = inputs.where.value; if (auto) by.value = ''; auto = false; whoForm(by, k); if (k === 'none' && !by.value) { by.value = me(); auto = true; } });
  }
  const w = inputs.where, d = inputs.whereDate, r = inputs.room;
  if (inputs.replyBy) { if (!it.id) inputs.replyBy.min = today(); inputs.replyBy.after(dayFor(inputs.replyBy)); }
  if (!w) return;
  const see = h('div', { class: 'meta seeline', role: 'status' }), same = h('div'); (r || w).parentNode.append(see); inputs.title.parentNode.append(same); d.max = today(); if (!d.value) d.value = today();
  const say = () => { d.parentNode.hidden = !w.value || w.value === 'none'; see.textContent = it.id ? '' : seenBy(r ? r.value : 'all') + (r && r.value === 'all' && inner(w.value) ? ' ' + t('wh_inner') : ''); };
  w.addEventListener('change', () => { const k = roomFor(w.value); if (r && k) r.value = k; say(); }); if (r) r.addEventListener('change', say);
  inputs.title.addEventListener('input', () => { const x = alike(inputs.title.value, it.id); same.replaceChildren(...(x ? [alikeNote(x)] : [])); }); say();
}
/* What a recording says goes to the discussions: the place and the day are asked once for all of it. */
function vnWhere(V) {
  const w = h('select', { id: 'vn_w', onchange: (e) => { V.sw = e.target.value; } }, whereList().map(([v, l]) => h('option', { value: v }, l))), d = h('input', { type: 'date', id: 'vn_d', min: today(), oninput: (e) => { V.sd = e.target.value; } }); w.value = V.sw || ''; d.value = V.sd || '';
  return h('div', null, h('div', { class: 'field' }, h('label', { for: 'vn_w' }, t('wh_q') + ' *'), w), h('div', { class: 'field' }, h('label', { for: 'vn_d' }, t('tp_replyby') + ' *'), d, dayFor(d)));
}
function wayBlock(x) {
  const p = (x.path || []).map((s) => [PLACES().find((y) => y.k === s.k), s.d]).filter((s) => s[0]); if (!p.length) return null;
  return h('div', { class: 'block' }, h('h4', null, t('wh_way')), h('ol', { class: 'way' }, p.map(([k, d]) => h('li', null, h('b', null, placeName(k)), h('span', null, prettyDate(d))))));
}
const curRoom = () => (F.room === 'm0' && ROOMS().m0 ? 'm0' : ROOMS().r1 && F.room !== 'all' ? 'r1' : 'all');
function topicRooms() {
  const R = ROOMS(), k = curRoom(), mine = D.Topics.filter((x) => roomOf(x) === k), rank = (x) => (needsMe(x) ? 0 : x.replyBy ? 1 : 2);
  const live = mine.filter(liveTopic).sort((a, b) => rank(a) - rank(b) || (a.replyBy || '').localeCompare(b.replyBy || '') || String(b.date || '').localeCompare(String(a.date || '')));
  const sb = mine.filter((x) => x.status === 'sabha');
  const old = mine.filter((x) => !liveTopic(x) && x.status !== 'decided' && x.status !== 'sabha').sort(desc('updatedAt')).slice(0, 12), n = (r) => D.Topics.filter((x) => roomOf(x) === r && needsMe(x)).length || null;
  return h('div', null, pageHead(t('tp_title'), 'Topics', { room: k }),
    R.r1 ? tabs([R.m0 ? ['m0', R.m0.name, n('m0')] : null, ['r1', R.r1.name, n('r1')], ['all', R.all.name, n('all')]].filter(Boolean), k, (v) => { F.room = v; render(); }) : null,
    k === 'm0' ? topWork() : null,
    live.length ? [h('h2', { class: 'sec' }, t('tp_todo')), live.map(topicCard)] : emptyBox(t('tp_empty')),
    sb.length ? [h('h2', { class: 'sec' }, t('rs_sabha')), sb.map(topicCard)] : null,
    old.length ? [h('h2', { class: 'sec' }, t('tp_rest')), old.map(topicCard)] : null,
    k === 'all' && decisionsList().length ? item(t('decisions'), decisionsList().length + '', () => go('#/Decisions')) : null);
}
const linkTo = (type, id) => location.origin + location.pathname + '#/' + type + '/' + id;
const waBtn = (label, tx) => h('a', { class: 'btn ghost wide', style: 'text-align:center', href: 'https://wa.me/?text=' + encodeURIComponent(tx), target: '_blank', rel: 'noopener' }, I('share'), ' ' + label);
function topicExtras(x) {
  const R = ROOMS(), k = roomOf(x), names = (R[k] || R.all).names.filter((n) => n !== x.createdBy && (joined(n) || saidBy(x, n))), said = names.filter((n) => saidBy(x, n)), left = names.filter((n) => !said.includes(n)), out = k === 'all' ? [] : (R[k] || R.all).names.filter((n) => n !== x.createdBy && !joined(n) && !saidBy(x, n));
  const url = location.origin + location.pathname + '#/Topics/' + x.id, wa = t('tp_wa_t', (R[k] || R.all).name || t('appName'), x.title, x.replyBy ? t('tp_wa_by', fullDate(x.replyBy)) : '', url);
  return { room: R.r1 ? (R[k] || {}).name : '',
    buttons: [liveTopic(x) && canDo('Topics') ? h('button', { class: 'btn primary wide', onclick: () => talkedSheet(x) }, I('check'), ' ' + t('tk_done')) : null,
      x.movedTo && findItem('Topics', x.movedTo) ? h('button', { class: 'btn primary wide', onclick: () => go('#/Topics/' + x.movedTo) }, t('tp_moved_go')) : null,
      x.status === 'sabha' && canDo('Topics') ? [h('button', { class: 'btn primary wide', onclick: () => passSheet(x) }, I('check'), ' ' + t('rs_pass')), h('button', { class: 'btn wide', onclick: () => resolve(x, { step: 'failed' }) }, t('rs_fail'))] : null,
      k === 'all' && (x.status === 'sabha' || (x.status === 'decided' && x.decision)) ? [x.pub === 'yes' ? h('a', { class: 'btn wide', style: 'text-align:center', href: 'https://wa.me/?text=' + encodeURIComponent(x.status === 'sabha' ? t('rs_wa_p', x.title, x.resolve) : t('rs_wa_t', x.title, x.decision, fullDate(x.decisionDate || today()))), target: '_blank', rel: 'noopener' }, I('share'), ' ' + t('rs_wa')) : null,
        canDo('Topics') ? h('button', { class: 'btn ghost wide', onclick: () => resolve(x, { step: 'pub', pub: x.pub !== 'yes' }) }, I(x.pub === 'yes' ? 'eyeoff' : 'eye'), ' ' + t(x.pub === 'yes' ? 'rs_hide' : 'rs_show')) : null] : null,
      liveTopic(x) && k !== 'm0' ? h('a', { class: 'btn ghost wide', style: 'text-align:center', href: 'https://wa.me/?text=' + encodeURIComponent(wa), target: '_blank', rel: 'noopener' }, I('share'), ' ' + t('tp_wa')) : null],
    way: wayBlock(x), from: k === 'm0' ? [fromBlock(x), stepsBlock(x)] : null, up: upBtn('Topics', x),
    track: k === 'all' && (x.status !== 'closed') ? topicTrack(x) : null,
    prop: x.resolve && x.status !== 'decided' ? h('div', { class: 'block mark' }, h('h4', null, t('rs_prop')), h('div', { class: 'txt' }, x.resolve), x.status === 'sabha' ? h('div', { class: 'meta', style: 'margin-top:8px' }, t('rs_wait')) : null) : null,
    said: liveTopic(x) && x.replyBy && (names.length || out.length) ? h('div', { class: 'block' }, h('h4', null, t('tp_said', said.length, names.length)), h('div', { class: 'meter' }, h('i', { style: 'width:' + Math.round(100 * said.length / (names.length || 1)) + '%' })), left.length ? h('div', { class: 'meta', style: 'margin-top:8px' }, t('tp_wait', left.join(', '))) : null, out.length ? h('div', { class: 'meta', style: 'margin-top:8px' }, t('tp_out', out.join(', '))) : null) : null };
}
const stepsOf = (x) => { try { const l = typeof x.todo === 'string' ? JSON.parse(x.todo || '[]') : x.todo; return Array.isArray(l) ? l : []; } catch (e) { return []; } };
const topTopics = () => D.Topics.filter((x) => x.room === 'm0' && liveTopic(x));
const topDue = () => (ROOMS().m0 ? topTopics().flatMap((x) => stepsOf(x).filter((s) => !s.x && s.w === me() && s.d <= plusDays(1)).map((s) => [x, s])) : []);
async function stepDo(x, b) { try { upsert('Topics', await api('step', Object.assign({ id: x.id }, b))); render(); return true; } catch (e) { toast(errMsg(e)); return false; } }
const stepRow = (x, s, link) => h('div', { class: 'steprow' + (s.x ? ' ok' : '') }, h('input', { type: 'checkbox', 'aria-label': s.t, checked: s.x ? 'checked' : null, onchange: (e) => { e.target.disabled = true; stepDo(x, { op: 'done', i: s.i }); } }),
  h('div', { class: 'grow' }, h('span', null, s.t), h('small', { class: !s.x && s.d < today() ? 'late' : null }, s.w + ' · ' + shortDate(s.d)), link ? h('button', { class: 'linkbtn', type: 'button', onclick: () => go('#/Topics/' + x.id) }, x.title) : null),
  link || s.x ? null : h('button', { class: 'iconbtn', type: 'button', 'aria-label': t('delete') + ': ' + s.t, onclick: () => stepDo(x, { op: 'del', i: s.i }) }, I('x')));
function stepsBlock(x) {
  const l = stepsOf(x).slice().sort((a, b) => (a.x ? 1 : 0) - (b.x ? 1 : 0) || a.d.localeCompare(b.d));
  return h('div', { class: 'block' }, h('h4', null, t('tm_work'), liveTopic(x) ? h('button', { class: 'linkbtn', onclick: () => stepSheet(x) }, t('tm_add')) : null), l.length ? l.map((s) => stepRow(x, s)) : h('div', { class: 'meta' }, t('tm_none')));
}
function stepSheet(x) {
  const tx = h('input', { type: 'text', id: 'ts_t', maxlength: '200' }), w = h('select', { id: 'ts_w' }, [h('option', { value: '' }, '— ' + t('choose_person') + ' —')].concat(ROOMS().m0.names.map((n) => h('option', { value: n }, n)))), d = h('input', { type: 'date', id: 'ts_d', min: today() }), er = h('div', { class: 'err', role: 'alert' }), f = (l, i, m) => h('div', { class: 'field' }, h('label', { for: i.id }, l + ' *'), i, m || null);
  const btn = h('button', { class: 'btn primary', type: 'submit', style: 'width:100%' }, t('save'));
  openSheet([h('h3', null, t('tm_add')), h('form', { onsubmit: async (e) => { e.preventDefault(); if (!tx.value.trim() || !w.value || !(d.value >= today())) { er.textContent = t('tm_need'); return; } btn.disabled = true; if (await stepDo(x, { op: 'add', text: tx.value, who: w.value, date: d.value })) closeSheet(); else btn.disabled = false; } }, f(t('task'), tx), f(t('owner'), w), f(t('due'), d, dayFor(d)), er, btn)]);
}
function topWork() {
  const l = topTopics().flatMap((x) => stepsOf(x).filter((s) => !s.x).map((s) => [x, s])).sort((a, b) => (a[1].w === me() ? 0 : 1) - (b[1].w === me() ? 0 : 1) || a[1].d.localeCompare(b[1].d));
  return [h('p', { class: 'meta', style: 'margin:12px 0' }, I('lock'), ' ' + seenBy('m0')), l.length ? [h('h2', { class: 'sec' }, t('tm_work')), h('div', { class: 'block' }, l.map(([x, s]) => stepRow(x, s, true)))] : null];
}
const inTop = () => { const n = ROOMS().m0.name; return lang === 'en' ? n : /ය$/.test(n) ? n + 'ේ' : n + ' එකේ'; };
function upBtn(type, x) {
  const R = ROOMS(); if (!R.m0 || x.room === 'm0') return null;
  const key = type + '|' + x.id, was = D.Topics.find((k) => k.room === 'm0' && k.link === key && liveTopic(k)); if (!was && !canDo('Topics')) return null;
  return h('button', { class: 'btn wide', type: 'button', style: 'width:100%', onclick: () => (was ? go('#/Topics/' + was.id) : upSheet(key, x)) }, I('lock'), ' ' + t(was ? 'tm_open' : 'tm_talk', inTop()));
}
function upSheet(key, x) {
  const R = ROOMS(), ti = h('input', { type: 'text', id: 'up_t' }), de = h('textarea', { id: 'up_d', rows: '4' }), d = h('input', { type: 'date', id: 'up_b', min: today() }), er = h('div', { class: 'err', role: 'alert' }), f = (l, i, m) => h('div', { class: 'field' }, h('label', { for: i.id }, l), i, m || null); ti.value = x.title;
  const btn = h('button', { class: 'btn primary', type: 'submit', style: 'width:100%' }, t('tm_put'));
  openSheet([h('h3', null, t('tm_talk', inTop())), h('form', { onsubmit: async (e) => { e.preventDefault(); if (!ti.value.trim()) { ti.focus(); return; } if (!(d.value >= today())) { er.textContent = t('dy_need'); d.focus(); return; } btn.disabled = true;
    try { const r = await api('save', { sheet: 'Topics', item: { title: ti.value.trim(), details: de.value.trim(), raisedBy: me(), date: today(), status: 'open', room: 'm0', where: 'none', replyBy: d.value, link: key } }); RECENT['Topics|' + r.id] = { sheet: 'Topics', obj: r, at: Date.now() }; upsert('Topics', r); closeSheet(); F.room = 'm0'; go('#/Topics/' + r.id); toast(t('saved')); } catch (e2) { btn.disabled = false; toast(errMsg(e2)); } } },
    h('p', { class: 'sp-ask' }, I('lock'), h('span', null, seenBy('m0') + '. ' + t('tm_quiet'))), f(t('topic') + ' *', ti), f(t('tm_why'), de), f(t('tp_replyby') + ' *', d, dayFor(d)), er, btn)]);
}
function fromBlock(x) {
  const [ty, id] = String(x.link || '').split('|'), o = id && findItem(ty, id); if (!o) return null;
  return h('div', { class: 'block' }, h('h4', null, t(ty === 'Tasks' ? 'tm_from_k' : 'tm_from_t')), item(o.title, [o.owner || o.raisedBy, o.dueDate ? prettyDate(o.dueDate) : '', ty === 'Tasks' ? L('taskStatus', o.status || 'todo') : ''].filter(Boolean).join(' · '), () => go('#/' + ty + '/' + id)));
}
/* Where a topic stands, in one line. */
function topicTrack(x) {
  const viaSabha = !!x.resolve, dec = x.status === 'decided', st = [['st1', !liveTopic(x)], viaSabha ? ['st2', dec] : null, ['st3', dec], ['st4', dec && x.pub === 'yes']].filter(Boolean), now = st.findIndex((s) => !s[1]);
  return h('ol', { class: 'track' }, st.map(([k, ok], i) => h('li', { class: ok ? 'ok' : i === now ? 'now' : null, 'aria-current': i === now ? 'step' : null }, h('i', null, ok ? I('check') : i + 1), t(k))));
}
/* Waiting for its day, and the day has gone: only the one who added it is asked. */
const lateTalk = (x) => liveTopic(x) && !!x.replyBy && x.replyBy < today() && x.createdBy === me();
/* "We talked about it": one question, three ways on. Until one is chosen the topic stays on the list. */
function talkedSheet(x) {
  const R = ROOMS(), rm = roomOf(x), inn = rm !== 'all', pick = (ic, a, b, fn) => h('button', { type: 'button', class: 'pickcard', onclick: () => { closeSheet(); setTimeout(fn, 60); } }, h('b', null, I(ic), ' ' + a), h('small', null, b));
  openSheet([h('h3', null, t('tk_q')), h('div', { class: 'picks' }, rm === 'm0' ? pick('send', t('tp_move', R.r1.name), t('tm_down_d'), () => moveSheet(x, 'r1')) : null, inn ? pick('send', t('tp_move', R.all.name), t(rm === 'm0' ? 'tm_down_d' : 'tk_down_d'), () => moveSheet(x, 'all')) : pick('check', t('rs_go'), t('tk_dec_d'), () => decideSheet(x)),
    pick('cal', t('tk_again'), t('tk_again_d'), () => talkSheet(x, 'again')), pick('x', t('tk_stop'), t('tk_stop_d'), () => talkSheet(x, 'stop')))]);
}
function talkSheet(x, step) {
  const ag = step === 'again', d = h('input', { type: 'date', id: 'tk_d', min: today() }), tx = h('textarea', { id: 'tk_t', rows: '3' }), er = h('div', { class: 'err', role: 'alert' }), f = (l, i) => h('div', { class: 'field' }, h('label', { for: i.id }, l), i);
  const btn = h('button', { class: 'btn primary', type: 'submit', style: 'width:100%' }, t('save'));
  openSheet([h('h3', null, t(ag ? 'tk_again' : 'tk_stop')), h('form', { onsubmit: async (e) => { e.preventDefault(); if (ag ? !d.value || d.value < today() : !tx.value.trim()) { er.textContent = t('field_need'); (ag ? d : tx).focus(); return; } btn.disabled = true;
    try { const r = await api('talked', { id: x.id, step, date: d.value, text: tx.value }); upsert('Topics', r.topic); if (r.comment) upsert('Comments', r.comment); closeSheet(); render(); toast(t('saved')); } catch (e2) { btn.disabled = false; toast(errMsg(e2)); } } },
    ag ? h('div', { class: 'field' }, h('label', { for: 'tk_d' }, t('tk_day')), d, dayFor(d)) : null, f(t(ag ? 'tk_note' : 'tk_why'), tx), er, btn)]);
}
/* A screenshot of a message fills the form. What the person has already typed is never replaced, and nothing is saved until they save. */
function shotBox(inputs, type) {
  let filling = false; const mine = {}, map = { Topics: { title: 'title', details: 'details', date: 'replyBy' }, Tasks: { title: 'title', details: 'details', date: 'dueDate', owner: 'owner' }, Meetings: { title: 'title', details: 'agenda', date: 'date', time: 'time', place: 'place' } }[type];
  for (const k in inputs) if (inputs[k].addEventListener) ['input', 'change'].forEach((e) => inputs[k].addEventListener(e, () => { if (!filling) mine[k] = true; }));
  const put = (k, v) => { const el = inputs[k]; if (!el || !v || mine[k]) return false; filling = true; el.value = v; el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input')); filling = false; return el.value === v; };
  const note = h('div', { class: 'meta shotnote', role: 'status' }, t('sh_d')), lab = h('span', null, t('sh_btn'));
  const pick = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'shotpick', tabindex: '-1', 'aria-hidden': 'true', onchange: async (e) => {
    const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return;
    btn.disabled = true; lab.textContent = t('sh_wait'); note.textContent = fs.length > 4 ? t('sh_four') : t('sh_wait_d'); note.classList.remove('bad');
    try {
      const images = []; for (const f0 of fs.slice(0, 4)) { const f = await compressImage(f0, 1800); if (!/^image\/(jpeg|png|webp)$/.test(f.type)) throw new Error('shot_unread'); images.push({ mime: f.type, base64: await toB64(f) }); }
      const r = await spAsk({ type, images }, 'aiShot', 9000), old = r.date && r.date < today();
      Object.entries(map).forEach(([k, f]) => { if (k !== 'date' || !old) put(f, r[k]); });
      if (type === 'Topics' && r.where) put('where', r.where);
      const by = type === 'Topics' && !mine.raisedBy && inputs.raisedBy; if (by) { by.value = r.by || ''; if (by.selectedIndex < 0) by.value = ''; }
      note.replaceChildren(h('b', null, t('sh_ok')), [by && !by.value ? ' ' + t('sh_noby') : '', old || (!r.date && !mine[map.date]) ? ' ' + t('sh_nodate') : '', r.unsure ? ' ' + r.unsure : ''].join(''));
    } catch (er) { note.textContent = er.message === 'shot_unread' ? t('sh_bad') : errMsg(er); note.classList.add('bad'); }
    btn.disabled = false; lab.textContent = t('sh_again');
  } });
  const btn = h('button', { type: 'button', class: 'btn shotbtn', onclick: () => pick.click() }, I('photo'), lab);
  return h('div', { class: 'shot' }, btn, pick, note);
}
/* Whose meeting it is: members are told only of the society's own. Guessed from the name, and always shown so it can be corrected. */
const meetKind = (m) => m.kind || (!/මෙහෙයුම්|කමිටු|කාරක|operation|committee/i.test(m.title || '') && /සභා|රැස්වීම් අංක|general|assembly/i.test(m.title || '') ? 'sabha' : 'op');
function kindForm(inputs, it) {
  const k = inputs.kind; let own = !!it.id && !!it.kind; k.value = meetKind(it); const see = h('div', { class: 'meta seeline', role: 'status' }), say = () => { see.textContent = t(k.value === 'sabha' ? 'mk_sabha_d' : 'mk_op_d'); }; k.parentNode.append(see);
  k.addEventListener('change', () => { own = true; say(); }); inputs.title.addEventListener('input', () => { if (!own) { k.value = meetKind({ title: inputs.title.value }); say(); } }); say();
}
/* ---------- mistakes caught before anything is saved ---------- */
/* what a new entry cannot do without, beyond the fields always needed: [field, words] */
function mustFill(type, o, inputs) {
  const m = [], need = (k, bad, msg) => { if (inputs[k] && bad) m.push([k, t(msg)]); }, day = today();
  if (type === 'Tasks') { need('owner', !o.owner, 'nd_owner'); need('dueDate', !o.dueDate, 'nd_due'); need('dueDate', o.dueDate && o.dueDate < day && o.status !== 'done', 'nd_past'); }
  if (type === 'Ideas' || type === 'Projects') need('category', !o.category, 'nd_cat');
  if (type === 'Meetings') need('time', !o.time && o.date >= day, 'nd_time');
  if (type === 'Finance') { const fee = o.category === 'contributions' && o.type !== 'expense'; need('amount', o.amount && !(Number(o.amount) > 0) && o.category !== 'donations', 'nd_amount'); need('date', o.date > day, 'nd_future'); need('member', fee && !o.member, 'nd_member'); need('forMonth', fee && !o.forMonth, 'nd_month'); need('description', !fee && !o.description, 'nd_what'); }
  return m;
}
/* things that may be right but are often a slip: asked once, saved on the second press */
function askTwice(type, o) {
  const same = (x, y) => String(x || '').trim() === String(y || '').trim(), num = (p) => String(p || '').replace(/\D/g, '').slice(-9);
  if (type === 'Finance') { if (D.Finance.some((f) => f.date === o.date && Number(f.amount) === Number(o.amount) && f.type === o.type && same(f.member, o.member) && same(f.forMonth, o.forMonth))) return t('ak_money'); if (o.category === 'contributions' && o.type !== 'expense' && D.Finance.some((f) => f.member === o.member && f.forMonth === o.forMonth && f.type !== 'expense')) return t('ak_fee', o.member, monthName(o.forMonth)); if (Number(o.amount) >= 20000) return t('ak_big', cash(o.amount)); }
  if (type === 'Meetings') { const m = D.Meetings.find((x) => x.date === o.date); if (m) return t('ak_meet', m.title); if (meetKind(o) === 'sabha' && o.date >= today() && o.date < plusDays(14) && !/විශේෂ|special/i.test(o.title)) return t('ak_14'); }
  if (type === 'Members') { const m = D.Members.find((x) => same(x.name, o.name) || (num(o.phone).length === 9 && num(x.phone) === num(o.phone))); if (m) return t('ak_member', m.name); }
  if (type === 'Tasks') { const m = D.Tasks.find((x) => x.status !== 'done' && same(x.title, o.title) && same(x.owner, o.owner)); if (m) return t('ak_task'); }
  return '';
}
async function putBack(id) { try { const r = await api('restore', { id }); delete RECENT[r.type + '|' + id]; upsert(r.type, r.item); D.Trash = (D.Trash || []).filter((x) => x.refId !== id); cache(); render(); toast(t('undone')); } catch (e) { toast(errMsg(e)); } }
const trashBlock = () => (D.Trash || []).length ? h('div', { class: 'block' }, h('h4', null, t('tr_t')), h('div', { class: 'meta', style: 'margin-bottom:8px' }, t('tr_d')), D.Trash.slice(0, 15).map((x) => h('div', { class: 'row', style: 'align-items:center;padding:6px 0' }, h('div', { class: 'grow' }, h('b', null, x.title || '–'), h('div', { class: 'meta' }, x.by + ' · ' + shortDate(String(x.at).slice(0, 10)))), h('button', { class: 'pill-btn', onclick: () => putBack(x.refId) }, t('tr_b'))))) : null;
/* ---------- said to the society: ideas, proposals, and what is told in confidence ---------- */
const CST = ['new', 'looking', 'solved'], micOn = () => !!(D && D.settings.aiOn && D.settings.mic !== false), inboxOf = () => (D.Concerns && D.Concerns.inbox) || [], newConcerns = () => inboxOf().filter((c) => c.status === 'new');
function viewSay() {
  const box = inboxOf().slice().sort((a, b) => CST.indexOf(a.status) - CST.indexOf(b.status) || b.date.localeCompare(a.date)), mine = ((D.Concerns && D.Concerns.mine) || []).slice().reverse(), pick = (ic, k, fn) => h('button', { type: 'button', class: 'pickcard', onclick: fn }, h('b', null, I(ic), ' ' + t(k)), h('small', null, t(k + '_d')));
  return h('div', null, h('div', { class: 'pagehead' }, h('h1', null, t('say'))),
    h('div', { class: 'picks' }, pick('bulb', 'say_idea', () => openForm('Ideas', { proposedBy: me() })), canDo('Topics') ? pick('topics', 'say_prop', () => openForm('Topics', { room: 'all', where: 'none' })) : null, pick('lock', 'say_con', concernSheet)),
    box.length ? [h('h2', { class: 'sec' }, t('say_in')), box.map((c) => item(c.title, t('cs_' + c.status) + ' · ' + c.from + ' · ' + shortDate(c.date), () => concernView(c)))] : null,
    mine.length ? [h('h2', { class: 'sec' }, t('say_mine')), mine.map((c) => h('div', { class: 'item' }, h('div', { class: 'grow' }, h('b', null, c.title), h('div', { class: 'meta' }, t('cs_' + c.status) + ' · ' + shortDate(c.date)))))] : null);
}
function concernSheet() {
  const ti = h('input', { type: 'text', id: 'cn_t', maxlength: '120' }), de = h('textarea', { id: 'cn_d', rows: '5', maxlength: '3000' }), er = h('div', { class: 'err', role: 'alert' }), hide = h('input', { type: 'checkbox', id: 'cn_h' }), f = (l, i) => h('div', { class: 'field' }, h('label', { for: i.id }, l), i);
  const ab = h('select', { id: 'cn_a' }, [['', '— ' + t('wh_pick') + ' —'], ['-', t('cn_none')]].concat((D.users || []).filter((u) => u.name !== me()).map((u) => [u.name, u.name]), [['?', t('cn_other')]]).map(([v, l]) => h('option', { value: v }, l)));
  const btn = h('button', { class: 'btn primary', type: 'submit', style: 'width:100%;margin-top:12px' }, t('cn_send'));
  openSheet([h('h3', null, t('say_con')), h('form', { onsubmit: async (e) => { e.preventDefault(); if (ti.value.trim().length < 3 || !de.value.trim() || !ab.value) { er.textContent = t('cn_need'); return; } btn.disabled = true;
    try { const r = await api('concern', { title: ti.value, details: de.value, about: ab.value, hide: hide.checked }); D.Concerns = D.Concerns || { inbox: [], mine: [] }; D.Concerns.mine.push(r); closeSheet(); render(); toast(t('cn_sent'), 6000); } catch (e2) { btn.disabled = false; toast(errMsg(e2)); } } },
    h('p', { class: 'sp-ask' }, I('lock'), h('span', null, t('cn_who'))), f(t('cn_about'), ab), f(t('cn_title'), ti), f(t('details'), de), h('label', { class: 'tickline', for: 'cn_h' }, hide, h('span', null, t('cn_hide'), h('small', null, t('cn_hide_d')))), er, btn)]);
}
function concernView(c) {
  const st = h('select', { id: 'cv_s' }, CST.map((k) => h('option', { value: k }, t('cs_' + k)))), no = h('textarea', { id: 'cv_n', rows: '3' }), f = (l, i) => h('div', { class: 'field' }, h('label', { for: i.id }, l), i); st.value = c.status; no.value = c.note || '';
  const btn = h('button', { class: 'btn primary', type: 'submit', style: 'width:100%' }, t('save'));
  openSheet([h('h3', null, c.title), kv([[t('cn_from'), c.from], [t('cn_about'), c.about === '-' ? t('cn_none') : c.about === '?' ? t('cn_other') : c.about], [t('date'), prettyDate(c.date)]]),
    c.hide === 'yes' ? h('p', { class: 'sp-ask' }, I('lock'), h('span', null, t('cv_hide'))) : null, c.via === 'member' ? h('p', { class: 'sp-ask' }, I('phone'), h('span', null, t('cv_call'))) : null, h('p', { style: 'white-space:pre-line' }, c.details),
    h('form', { onsubmit: async (e) => { e.preventDefault(); btn.disabled = true; try { Object.assign(c, await api('concernSet', { id: c.id, status: st.value, note: no.value })); closeSheet(); render(); toast(t('saved')); } catch (e2) { btn.disabled = false; toast(errMsg(e2)); } } }, f(t('status'), st), f(t('cv_note'), no), btn)]);
}
async function resolve(x, b) { try { const r = await api('resolveTopic', Object.assign({ id: x.id }, b)); RECENT['Topics|' + r.id] = { sheet: 'Topics', obj: r, at: Date.now() }; upsert('Topics', r); closeSheet(); render(); toast(t('saved')); return true; } catch (e) { toast(errMsg(e)); return false; } }
function decideSheet(x) {
  let kind = ''; const tx = h('textarea', { id: 'rs_t', rows: '4' }), pub = h('input', { type: 'checkbox', id: 'rs_p' }), er = h('div', { class: 'err', role: 'alert' });
  const pick = (k, a, b) => h('button', { type: 'button', class: 'pickcard', 'aria-pressed': 'false', onclick: (e) => { kind = k; er.textContent = ''; e.currentTarget.parentNode.querySelectorAll('.pickcard').forEach((y) => y.setAttribute('aria-pressed', String(y === e.currentTarget))); } }, h('b', null, t(a)), h('small', null, t(b)));
  const btn = h('button', { class: 'btn primary', type: 'submit', style: 'width:100%;margin-top:14px' }, t('save'));
  openSheet([h('h3', null, t('rs_go')), h('form', { onsubmit: async (e) => { e.preventDefault(); if (!tx.value.trim()) { er.textContent = t('field_need'); tx.focus(); return; } if (!kind) { er.textContent = t('rs_pick'); return; } btn.disabled = true; if (!await resolve(x, { step: kind, text: tx.value, pub: pub.checked })) btn.disabled = false; } },
    h('div', { class: 'field' }, h('label', { for: 'rs_t' }, t('rs_text')), tx), h('div', { class: 'field' }, h('label', null, t('rs_q')), h('div', { class: 'picks' }, pick('sabha', 'rs_big', 'rs_big_d'), pick('decide', 'rs_small', 'rs_small_d'))),
    h('label', { class: 'tickline', for: 'rs_p' }, pub, h('span', null, t('rs_pub'), h('small', null, t('rs_pub_d')))), er, btn)]);
}
function passSheet(x) {
  const d = h('input', { type: 'date', id: 'ps_d', max: today() }), tx = h('textarea', { id: 'ps_t', rows: '4' }), ms = D.Meetings.filter((m) => m.date && m.date <= today()).sort(desc('date')).slice(0, 6), m = h('select', { id: 'ps_m' }, h('option', { value: '' }, '—'), ms.map((k) => h('option', { value: k.id }, prettyDate(k.date) + ' – ' + k.title))); d.value = (ms[0] || {}).date || today(); m.value = (ms[0] || {}).id || ''; tx.value = x.resolve;
  m.onchange = () => { const k = ms.find((y) => y.id === m.value); if (k) d.value = k.date; };
  const btn = h('button', { class: 'btn primary', type: 'submit', style: 'width:100%' }, t('rs_pass')), f = (l, i) => h('div', { class: 'field' }, h('label', { for: i.id }, l), i);
  openSheet([h('h3', null, t('rs_pass')), h('form', { onsubmit: async (e) => { e.preventDefault(); btn.disabled = true; if (!await resolve(x, { step: 'passed', text: tx.value, date: d.value, meetingId: m.value })) btn.disabled = false; } }, f(t('rs_text'), tx), f(t('related_meeting'), m), f(t('rs_date'), d), btn)]);
}
function moveSheet(x, to) {
  const R = ROOMS(), To = R[to] || R.all, ti = h('input', { id: 'mv_t', type: 'text' }), de = h('textarea', { id: 'mv_d', rows: '6' }), by = h('input', { id: 'mv_b', type: 'date', min: today() }), er = h('div', { class: 'err', role: 'alert' }); ti.value = x.title; de.value = x.room === 'm0' ? '' : plainText(x.details); by.value = x.replyBy && x.replyBy > today() ? x.replyBy : '';
  const btn = h('button', { class: 'btn primary', type: 'submit', style: 'width:100%' }, t('tp_move', To.name)), f = (l, i) => h('div', { class: 'field' }, h('label', { for: i.id }, l), i);
  const send = async (e) => { e.preventDefault(); if (!ti.value.trim()) { ti.focus(); return; } if (x.room === 'm0' && !de.value.trim()) { er.textContent = t('tm_say'); de.focus(); return; } if (!by.value || by.value < today()) { er.textContent = t('dy_need'); by.focus(); return; } btn.disabled = true;
    try { const r = await api('moveTopic', { id: x.id, to, title: ti.value, details: de.value, replyBy: by.value }); upsert('Topics', r.from); upsert('Topics', r.topic); closeSheet(); F.room = r.topic.room || 'all'; go('#/Topics/' + r.topic.id); toast(t('tp_moved', To.name)); } catch (er) { btn.disabled = false; toast(errMsg(er)); } };
  openSheet([h('h3', null, t('tp_move', To.name)), h('form', { onsubmit: send }, h('p', { class: 'meta', style: 'margin-bottom:12px' }, t(x.room === 'm0' ? 'tm_move_d' : 'tp_move_d', To.name)), f(t('topic'), ti), f(x.room === 'm0' ? t('tm_final') : t('details'), de), h('div', { class: 'field' }, h('label', { for: 'mv_b' }, t('tp_replyby') + ' *'), by, dayFor(by)), er, btn)]);
}
/* ---------- phone notifications (standard Web Push) ---------- */
const PUSH_OK = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !CFG.demo;
/* notifications are turned on per device, so a computer is called a computer */
const tDev = (k) => t(!IOS && !/Android/.test(navigator.userAgent) ? 'pc_' + k : k);
const pushOn = () => PUSH_OK && Notification.permission === 'granted' && !!ls.get('hd_push');
const keyBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
async function pushSub(ask) {
  const reg = await navigator.serviceWorker.ready; let s = await reg.pushManager.getSubscription();
  if (!ask) { if (!s) { ls.del('hd_push'); return null; } if (s.endpoint === ls.get('hd_push')) return s; }
  const key = keyBytes(await api('pushKey')), had = s && s.options && s.options.applicationServerKey && new Uint8Array(s.options.applicationServerKey);
  if (s && (!had || had.some((v, i) => v !== key[i]))) { await s.unsubscribe(); s = null; }
  s = s || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api('pushSave', { sub: s.toJSON(), label: (IOS ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'PC') + (isApp() ? ' (app)' : '') }); ls.set('hd_push', s.endpoint); return s;
}
async function enablePush() {
  try { if (await Notification.requestPermission() !== 'granted') { toast(tDev('notif_denied'), 9000); render(); return; } toast(t('loading')); await pushSub(true); toast(t('notif_on')); } catch (e) { toast(errMsg(e), 6000); }
  render();
}
async function disablePush() { try { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) { await api('pushOff', { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); } } catch (e) { /* nothing to turn off */ } ls.del('hd_push'); }
async function tryPush(digest) { try { const r = await api('testPush', { digest }); toast(r && r !== 'none' ? tDev('pn_sent') : t(r ? 'pn_none' : 'pn_fail'), 6000); } catch (e) { toast(errMsg(e)); } }
function pushBlock() {
  const off = !PUSH_OK, on = pushOn(), denied = !off && Notification.permission === 'denied';
  return h('div', { class: 'block' }, h('h4', null, tDev('notifications'), on ? h('span', { class: 'badge green' }, t('notif_on')) : null),
    h('div', { class: 'meta', style: 'margin-bottom:10px' }, off ? t(IOS ? 'pn_ios' : 'pn_no') : denied ? tDev('notif_denied') : t('pn_info')),
    off || denied ? null : on ? h('div', { class: 'stack flat', style: 'gap:8px' }, h('button', { class: 'btn', onclick: () => tryPush(false) }, t('test_notif')), h('button', { class: 'btn', onclick: () => tryPush(true) }, t('pn_morning')), h('button', { class: 'btn ghost', onclick: async () => { await disablePush(); toast(t('pn_offed')); render(); } }, tDev('pn_off')))
      : h('button', { class: 'btn primary', style: 'width:100%', onclick: enablePush }, I('bell'), ' ' + t('enable_notif')));
}
/* The number on the app's icon: what is due, late or waiting for a reply. */
function iconCount() {
  if (!D || !navigator.setAppBadge || !isApp()) return;
  const n = D.Tasks.filter((x) => x.owner === me() && x.status !== 'done' && x.dueDate && x.dueDate <= today()).length + topicsForMe().length;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
function viewTopics() {
  if (F.topicSeg === 'polls') {
    const open = D.Polls.filter((p) => p.status === 'open').sort(desc('createdAt')), closed = D.Polls.filter((p) => p.status !== 'open').sort(desc('createdAt'));
    return h('div', null, pageHead(t('polls'), 'Polls'), open.length ? open.map(pollCard) : emptyBox(t('no_open_polls')), closed.length ? [h('h2', { class: 'sec' }, t('poll_closed')), closed.map(pollCard)] : null);
  }
  return topicRooms();
}
const meetHead = () => pageHead(t('meetings'), 'Meetings', { title: lang === 'en' ? 'Monthly General Meeting' : 'මාසික මහා සභා රැස්වීම', time: '20:00', place: 'WhatsApp Voice Call' });
function viewMeetings() {
  const up = D.Meetings.filter((m) => m.date >= today()).sort((a, b) => a.date.localeCompare(b.date)), past = D.Meetings.filter((m) => !(m.date >= today())).sort(desc('date'));
  const next = up[0], lastMin = minutesList()[0], left = decisionsList().filter((x) => decisionState(x) === 'waiting').length;
  return h('div', null, meetHead(),
    h('div', { class: 'grid' }, h('div', { class: 'stack' }, nextMeeting(false),
      next && next.agenda ? h('section', null, h('h2', { class: 'sec' }, t('agenda')), h('div', { class: 'pre' }, next.agenda)) : null,
      next ? h('div', { class: 'two' }, h('button', { class: 'btn primary', onclick: () => go('#/Meetings/' + next.id) }, t('open_meeting')), h('button', { class: 'btn', onclick: () => addToCalendar(next) }, I('meet'), t('cal_add'))) : null,
      D.settings.calendarOn ? h('div', { class: 'meta' }, t('add_to_calendar')) : null,
      up.length > 1 ? h('section', null, h('h2', { class: 'sec' }, t('upcoming')), up.slice(1).map(meetingCard)) : null,
      h('section', null, h('h2', { class: 'sec' }, t('past')), past.length ? past.map(meetingCard) : emptyBox())),
    h('div', { class: 'stack lane' }, h('section', null, h('h2', { class: 'sec' }, t('minutes_lib')),
      item(t('recent_decisions'), left ? t('dec_left_n', left) : t('dec_all_done'), () => go('#/Decisions')),
      lastMin ? item(t('latest_minutes'), lastMin.title + ' · ' + shortDate(lastMin.date), () => go('#/Minutes/' + lastMin.id)) : null,
      item(t('minutes_lib'), t('minutes_lib_d'), () => go('#/Minutes'))))));
}
/** a part that opens and closes, and stays the way it was left */
function foldBox(id, open, head, body) { const m = F.fold = F.fold || {}; return h('details', { class: 'fold', open: m[id] === undefined ? open : m[id], ontoggle: (e) => { m[id] = e.currentTarget.open; ls.set(KEY.filters, JSON.stringify(F)); } }, h('summary', null, head, I('chev')), body); }
function viewFinance(part) {
  const tot = totals(), list = fCash(D.Finance).sort(desc('date')), gifts = D.Finance.filter(fGift).sort(desc('date')), groups = {};
  list.forEach((f) => { const k = (f.date || '').slice(0, 7); (groups[k] = groups[k] || []).push(f); });
  const fr = D.Finance.map((f) => f.date).filter(Boolean).sort();
  const head = h('div', { class: 'pagehead' }, h('h1', null, t('finance')), h('div', { class: 'ph-actions' }, D.Finance.length && !D.basic ? reportBtn('finance', { from: fr[0], to: today() }) : null, canDo('Finance') ? h('button', { class: 'pill-btn main', onclick: moneyAdd }, I('plus'), t('add')) : null));
  if (!D.Finance.length) return h('div', null, head, ledger(t('current_balance'), cash(balance())), stateBox('', 'wallet', t('fin_empty_t'), t('fin_empty_d'), canDo('Finance') ? t('fin_empty_btn') : null, moneyAdd));
  const g = feeGrid('payers'), members = D.Members.filter((m) => m.status !== 'inactive').length;
  const side = () => [
      !canDo('Finance') ? dkBtn(t('my_t'), 'user', () => go('#/Mine'), 'wide') : h('section', null, h('h2', { class: 'sec' }, t('participation')), h('div', { class: 'meta' }, t('part_of', g.people.length, members)), h('div', { class: 'meter' }, h('i', { style: 'width:' + (members ? Math.min(100, Math.round(100 * g.people.length / members)) : 0) + '%' })), h('button', { class: 'btn', onclick: () => go('#/Fees') }, t('fee_table'), I('chev'))),
      h('section', null, h('h2', { class: 'sec' }, t('all_time')), h('div', { class: 'bar2' }, h('span', null, t('income')), h('b', null, cash(tot.inc))), h('div', { class: 'bar2' }, h('span', null, t('expense')), h('b', null, cash(tot.exp))))], rows = () => Object.keys(groups).map((k, i) => { const s = totals(groups[k]); const sum = h('span', { class: 'meta', style: 'font-family:var(--sans)' }, HIDE ? MASK : cash(s.inc, '+') + (s.exp ? ' · ' + cash(s.exp, '−') : '')); return part === 'list' ? [h('h3', { class: 'menu-g' }, monthName(k), sum), groups[k].map(financeCard)] : foldBox('fin' + k, i < 1, [monthName(k), sum], groups[k].map(financeCard)); }).concat(gifts.length ? [part === 'list' ? [h('h3', { class: 'menu-g' }, t('gifts_t')), gifts.map(financeCard)] : foldBox('fingift', false, [t('gifts_t'), h('span', { class: 'meta' }, gifts.length)], gifts.map(financeCard))] : []);
  if (part === 'sum') return h('div', { class: 'pc-sum' }, balanceChart(), h('div', { class: 'stack' }, side()));
  if (part === 'list') { const s = item(t('pc_sum'), t('pc_sum_d'), () => go('#/Finance')); s.dataset.id = 'sum'; return h('div', null, head, ledger(t('current_balance'), cash(balance())), s, h('h2', { class: 'sec', style: 'margin-top:26px' }, t('transactions')), rows()); }
  return h('div', null, head, ledger(t('current_balance'), cash(balance())), canDo('Finance') ? h('div', { style: 'margin:0 0 18px' }, dkBtn(t('tl_title'), 'inbox', () => go('#/Till'), 'gold wide')) : null,
    h('div', { class: 'grid' }, h('div', { class: 'stack' }, balanceChart()), h('div', { class: 'stack lane' }, side()),
      h('section', { class: 'after' }, h('h2', { class: 'sec' }, t('transactions')), rows())));
}
function viewMembers() {
  const roleOrder = Object.keys(LABELS.role);
  const memberCards = () => {
    const q = F.members.trim().toLowerCase();
    const l = D.Members.filter((m) => !q || [m.name, L('role', m.role), m.phone, m.whatsapp].join(' ').toLowerCase().includes(q))
      .sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role) || String(a.name).localeCompare(String(b.name)));
    return l.length ? l.map((m) => h('div', { class: 'card', 'data-id': m.id, onclick: () => go('#/Members/' + m.id) }, h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'avatar' }, initials(m.name)),
      h('div', { class: 'grow' }, h('div', { class: 't' }, m.name), h('div', { class: 'meta' }, h('span', null, L('role', m.role || 'member')), m.phone ? h('span', null, m.phone) : null)), m.status === 'inactive' ? statusBadge('memberStatus', 'inactive') : null))) : [emptyBox()];
  };
  const search = h('input', { class: 'searchbox', placeholder: t('search_members'), value: F.members, oninput: (e) => { F.members = e.target.value; document.getElementById('mlist').replaceChildren(...memberCards()); pcMark(); } });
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
  const kv = (pairs) => h('div', { class: 'kv', style: 'margin:0' }, pairs.filter((p) => p[1]).map(([k, v]) => h('div', null, h('small', null, k), h('b', null, v))));
  const editBtn = canDo(type) ? h('button', { class: 'btn ghost', onclick: () => openForm(type, x) }, t('edit')) : null;
  const block = (title, txt, cls) => txt ? h('div', { class: 'block' }, h('h4', null, title), h('div', { class: 'txt' + (cls ? ' ' + cls : '') }, txt)) : null;
  const linked = (title, list, card, addLabel, addFn) => h('div', { class: 'block' }, h('h4', null, title, addFn ? h('button', { class: 'linkbtn', onclick: addFn }, addLabel) : null), list.length ? list.map(card) : h('div', { class: 'meta', style: 'color:var(--muted);font-size:13px' }, t('empty')));
  let head, body = [];
  if (type === 'Tasks') {
    const topic = x.topicId && findItem('Topics', x.topicId), done = x.status === 'done';
    head = [h('div', { class: 'row' }, statusBadge('taskStatus', x.status), x.priority === 'high' ? h('span', { class: 'badge red' }, L('priority', 'high')) : null, isLate(x) ? h('span', { class: 'badge red' }, t('overdue')) : null), h('h2', null, x.title),
      kv([[t('owner'), x.owner], [t('due'), prettyDate(x.dueDate)], [t('created_by'), who(x.createdBy)], [t('completed'), x.completedAt ? ago(x.completedAt) : '']])];
    body = [h('div', { class: 'toolbar' }, h('button', { class: 'btn ' + (done ? 'ghost' : 'primary'), onclick: (e) => { e.currentTarget.disabled = true; finishTask(x); } }, done ? null : I('check'), done ? t('reopen') : t('mark_done')), editBtn, done || D.basic || (topic && topic.room) ? null : waBtn(t('wa_send'), t('wa_task', x.title, x.owner || '–', x.dueDate ? fullDate(x.dueDate) : '–', linkTo('Tasks', x.id)))),
      (x.owner && !isUser(x.owner) && !done) ? (() => { const m = memberOf(x.owner), tel = ((m && (m.whatsapp || m.phone)) || '').replace(/[^0-9+]/g, '').replace(/^0/, '94').replace(/^\+/, '');
        const msg = t('remind_msg', x.owner.split(' ').slice(-2)[0], x.title, x.dueDate ? prettyDate(x.dueDate) : '-');
        return h('div', { class: 'block' }, h('h4', null, t('not_app_user')), h('div', { class: 'meta', style: 'margin:-4px 0 10px;font-size:12.5px' }, t('not_app_user_d')),
          h('a', { class: 'btn ghost', style: 'width:100%;text-align:center', href: 'https://wa.me/' + tel + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, I('send'), ' ' + t('remind_wa'))); })() : null,
      block(t('details'), plainText(x.details)), projectRow(x), topic ? h('div', { class: 'block' }, h('h4', null, t('related_topic')), decisionRow(topic)) : null, upBtn('Tasks', x)];
  } else if (type === 'Topics') {
    const TX = topicExtras(x);
    head = [h('div', { class: 'row' }, statusBadge('topicStatus', x.status), TX.room ? h('span', { class: 'badge gold' }, TX.room) : null), h('h2', null, x.title), kv([[t('raised_by'), x.raisedBy], [t('date'), prettyDate(x.date)], [t('tp_replyby'), liveTopic(x) ? prettyDate(x.replyBy) : ''], [t('related_meeting'), (findItem('Meetings', x.meetingId) || {}).title]])];
    body = [TX.track, TX.way, block(t('details'), plainText(x.details)), TX.from, TX.prop, agBar(x), commentsBlock(type, x.id), TX.said, projectRow(x),
      decisionTasks(x).length ? meter(decisionTasks(x).filter((k) => k.status === 'done').length, decisionTasks(x).length) : null,
      x.decision ? h('div', { class: 'block mark' }, h('h4', null, h('span', null, I('star', 'h4i'), t('decision')), h('span', { class: 'meta' }, prettyDate(x.decisionDate))), h('div', { class: 'txt' }, x.decision)) : null,
      x.room ? null : linked(t('related_tasks'), D.Tasks.filter((k) => k.topicId === x.id).sort(byDue), taskCard, t('new_task_for'), canDo('Tasks') ? () => openForm('Tasks', { topicId: x.id }) : null),
      linked(t('related_polls'), D.Polls.filter((p) => p.topicId === x.id), pollCard, t('new_poll_for'), canDo('Polls') ? () => openForm('Polls', { topicId: x.id, question: '' }) : null), h('div', { class: 'toolbar' }, TX.buttons, TX.up, editBtn)];
  } else if (type === 'Meetings') {
    head = [h('div', { class: 'row' }, x.date >= today() ? h('span', { class: 'badge gold' }, t('upcoming')) : h('span', { class: 'badge gray' }, t('past')), x.minutes ? h('span', { class: 'badge ' + (x.minutesStatus === 'approved' ? 'green' : 'amber') }, L('minutesStatus', x.minutesStatus || 'draft')) : null), h('h2', null, x.title),
      kv([[t('date'), prettyDate(x.date)], [t('time'), clock(x.time)], [t('place'), x.place], [t('attendance'), x.attendance], [t('mk'), t(meetKind(x) === 'sabha' ? 'mk_sabha' : 'mk_op')]])];
    const soon = x.date >= today(), hasD = D.Topics.some((k) => k.meetingId === x.id), hasT = D.Tasks.some((k) => k.meetingId === x.id);
    body = [soon ? rvPage(x) : null, h('div', { class: 'toolbar' }, dkMay() && (x.dk || x.minutesStatus !== 'approved') ? h('button', { class: 'btn wide ' + (x.date >= today() || x.dk ? 'primary' : ''), onclick: () => go('#/Desk/' + x.id) }, I('meet'), t(x.dk ? 'dk_go_' + x.dk.s : x.date >= today() ? 'dk_go' : 'dk_go_past')) : null, x.minutes ? h('button', { class: 'btn wide' + (dkMay() && x.dk ? '' : ' primary'), onclick: () => go('#/Minutes/' + x.id) }, I('book'), t('read') + ' · ' + t('minutes')) : null, D.basic || simple() ? null : h('button', { class: 'btn ghost wide', onclick: () => go('#/ai/' + x.id) }, I('spark'), t('ai_btn')), soon && !D.basic ? waBtn(t('wa_ask'), t('wa_meet', x.title, fullDate(x.date) + (x.time ? ', ' + clock(x.time) : ''), x.place ? '\n' + t('place') + ': ' + x.place : '', linkTo('Meetings', x.id))) : null, editBtn, h('button', { class: 'btn gold', onclick: () => openReport('minutes', { meetingId: x.id }) }, I('print'), ' PDF'), PCM > 1 && x.date >= today() ? h('button', { class: 'btn', onclick: () => addToCalendar(x) }, I('meet'), t('cal_add')) : null),
      block(t('agenda'), x.agenda), dkIs(x.minutes) ? h('div', { class: 'block' }, h('h4', null, t('minutes')), h('div', { class: 'dk-paper reader small' }, minutesDoc(x.minutes, 'h3'))) : block(t('minutes'), x.minutes),
      x.date >= today() && D.Topics.some((k) => k.status === 'sabha') ? h('div', { class: 'block' }, h('h4', null, t('rs_sabha')), D.Topics.filter((k) => k.status === 'sabha').map(topicCard)) : null,
      soon && !hasD ? null : linked(t('decisions'), D.Topics.filter((k) => k.meetingId === x.id), topicCard, '+', canDo('Topics') ? () => openForm('Topics', { meetingId: x.id, status: 'decided' }) : null),
      soon && !hasT ? null : linked(t('related_tasks'), D.Tasks.filter((k) => k.meetingId === x.id), taskCard, t('new_task_for'), canDo('Tasks') ? () => openForm('Tasks', { meetingId: x.id }) : null)];
  } else if (type === 'Polls') {
    head = [p_status(x), h('h2', null, x.question), kv([[t('created_by'), who(x.createdBy)], [t('closes_on'), prettyDate(x.closesOn)], [t('related_topic'), (findItem('Topics', x.topicId) || {}).title]])];
    body = [pollBlock(x), D.basic ? null : h('div', { class: 'toolbar' }, x.status !== 'open' || (findItem('Topics', x.topicId) || {}).room ? null : waBtn(t('wa_ask'), t('wa_poll', x.question, x.closesOn ? fullDate(x.closesOn) : '–', linkTo('Polls', x.id))), h('button', { class: 'btn ghost', onclick: () => closePoll(x, x.status !== 'open') }, x.status === 'open' ? t('close_poll') : t('reopen_poll')), editBtn)];
  } else if (type === 'Finance') {
    const out = x.type === 'expense';
    head = [statusBadge('finType', x.type), fGift(x) ? h('h2', null, words(fDesc(x))) : h('h2', { style: 'color:' + (out ? 'var(--red)' : 'var(--green)') }, cash(x.amount, out ? '−' : '+')), HIDE && !fGift(x) ? h('button', { class: 'linkbtn', onclick: toggleHide }, I('eye'), t('show_amounts')) : null, fGift(x) ? null : h('div', { class: 't' }, words(fDesc(x))),
      kv([[tlOld(x) || /^SUM/.test(x.id) ? t('month_w') : t('date'), fDate(x)], [t('category'), fGift(x) ? t('gifts_t') : L('finCat', x.category)], [t('member'), x.member], [t('receipt'), fNo(x)], [t('notes_own'), canDo('Finance') ? words([fDesc(x) !== (x.description || '') ? x.description : '', tlHd(x) ? String(x.receipt).replace(tlHd(x), '').replace(/^\s*·\s*/, '') : ''].filter(Boolean).join(' · ')) : ''], [t('created_by'), x.recordedBy]])];
    const ex = out && (D.Spend || []).find((s) => s.financeId === x.id);
    body = [h('div', { class: 'toolbar' }, ex ? dkBtn(t('ex_voucher') + ' ' + ex.no, 'file', () => go('#/Spend/' + ex.id), 'wide') : null, !out && canDo('Finance') ? dkBtn(t('tl_note'), 'send', () => tlNote(tlSame(x)), 'primary') : null, editBtn)];
  } else if (type === 'Members') {
    const tel = String(x.phone || '').replace(/[^\d+]/g, ''), wa = String(x.whatsapp || x.phone || '').replace(/[^\d+]/g, '').replace(/^0/, '94').replace(/^\+/, '');
    head = [h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'avatar lg' }, initials(x.name)), h('div', { class: 'grow' }, h('h2', { style: 'margin:0' }, x.name), h('div', { class: 'meta' }, L('role', x.role)))),
      kv([[t('phone'), x.phone], [t('whatsapp'), x.whatsapp && x.whatsapp !== x.phone ? x.whatsapp : ''], [t('email'), x.email], [t('joined'), prettyDate(x.joinedDate)], [t('status'), L('memberStatus', x.status)]])];
    body = [h('div', { class: 'toolbar' }, tel ? h('a', { class: 'btn primary', href: 'tel:' + tel, style: 'text-align:center' }, I('phone'), t('call')) : null,
      wa ? h('a', { class: 'btn ghost', href: 'https://wa.me/' + wa, target: '_blank', rel: 'noopener', style: 'text-align:center' }, 'WhatsApp') : null, editBtn), block(t('notes'), x.notes), feeHistory(x.name), h('button', { class: 'btn', onclick: () => cardPanel(x) }, I('idcard'), t('card'))];
  }
  const withExtras = type !== 'Members';
  const left = h('div', { class: 'stack' }, h('div', { class: 'detail-head', style: 'margin:0' }, head), body);
  return h('div', null, withExtras ? h('div', { class: 'grid' }, left, h('div', { class: 'stack lane' }, filesBlock(type, x.id), type === 'Topics' ? null : commentsBlock(type, x.id))) : left);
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
  const notVoted = ((ROOMS()[(findItem('Topics', p.topicId) || {}).room] || {}).names || (D.users || []).map((u) => u.name)).filter((n) => !(n in votes));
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
/* A comment appears the moment it is sent. Until the server has it, it waits here (and on the phone, if the app is closed), and says so. */
const OKEY = 'hd_out', CDRAFT = {}; let OUTBOX = null;
const outbox = () => { if (!OUTBOX) { try { OUTBOX = JSON.parse(ls.get(OKEY) || '[]') || []; } catch (e) { OUTBOX = []; } OUTBOX.forEach((x) => { x.busy = false; x.bad = x.bad || t('cm_wait'); }); } return OUTBOX; };
const outKeep = () => ls.set(OKEY, JSON.stringify(outbox()));
async function outSend(p, draw) {
  if (p.busy) return; p.busy = true; p.bad = ''; draw && draw();
  try { const c = await api('comment', { parentType: p.type, parentId: p.id, text: p.text }); OUTBOX = outbox().filter((x) => x !== p); outKeep(); upsert('Comments', c); RECENT['Comments|' + c.id] = { sheet: 'Comments', obj: c, at: Date.now() }; }
  catch (e) { p.bad = errMsg(e); if (e.message === 'not_found' || e.message === 'no_basic') { OUTBOX = outbox().filter((x) => x !== p); toast(p.bad); } outKeep(); } finally { p.busy = false; }
  const a = document.activeElement; if (D && !sheetEl && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) render(); else draw && draw();
}
const outAll = () => { if (D && ls.get(KEY.code)) outbox().filter((x) => x.bad && !x.busy).forEach((x) => outSend(x)); };
window.addEventListener('online', () => setTimeout(outAll, 800));
function commentsBlock(type, id) {
  const ta = h('textarea', { rows: '1', 'aria-label': t('write_comment'), placeholder: t('write_comment'), oninput: (e) => { CDRAFT[id] = e.target.value; e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px'; } });
  if (CDRAFT[id]) ta.value = CDRAFT[id];
  const head = h('h4'), box = h('div'), row = (n, side, text, cls, c) => h('div', { class: 'comment' + (n === me() ? ' me' : '') + (cls || '') }, h('span', { class: 'avatar' }, initials(n)), h('div', { class: 'bub' }, h('div', { class: 'who' }, n, side), h('div', { class: 'msg' }, text), c ? likeRow(c) : null));
  const draw = () => {
    const list = commentsOf(id), out = outbox().filter((p) => p.id === id); head.textContent = t('comments') + (list.length + out.length ? ' (' + (list.length + out.length) + ')' : '');
    box.replaceChildren(...list.map((c) => row(c.author, h('span', null, ago(c.at)), c.text, '', c)), ...out.map((p) => row(me(), p.bad ? [h('span', { class: 'cm-bad' }, t('cm_bad')), h('button', { type: 'button', class: 'linkbtn', onclick: () => outSend(p, draw) }, I('refresh'), t('cm_again'))] : h('span', { class: 'cm-go', role: 'status' }, t('cm_go')), p.text, p.bad ? ' bad' : ' going')));
  };
  const send = () => { const text = ta.value.trim(); if (!text) return; const p = { type, id, text }; ta.value = ''; ta.style.height = 'auto'; delete CDRAFT[id]; ta.blur(); outbox().push(p); outKeep(); outSend(p, draw); };
  draw();
  return h('div', { class: 'block' }, head, box,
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
  fileBlob(f).then(show).catch((err) => body.replaceChildren(stateBox('error small', 'alert', errMsg(err))));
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
    ondrop: (e) => { e.preventDefault(); block.classList.remove('drop'); const fs = [...e.dataTransfer.files]; if (fs.length && !D.basic) upload(type, id, fs); } },
    h('h4', null, t('files') + (list.length ? ' (' + list.length + ')' : '')),
    h('div', { class: 'files' }, list.map(tile),
      D.basic || (type === 'Finance' && !canDo('Finance')) ? null : [h('div', { class: 'file add', role: 'button', tabindex: '0', onclick: () => input.click() }, I('clip'), t('upload')),
      h('div', { class: 'file add', role: 'button', tabindex: '0', onclick: () => pasteFromButton(type, id) }, I('paste'), t('paste_btn'))]),
    D.basic || (type === 'Finance' && !canDo('Finance')) ? null : matchMedia('(hover: hover) and (pointer: fine)').matches ? h('div', { class: 'files-hint' }, t('paste_tip')) : null, input);
  PASTE_TO = D.basic ? null : { type, id, el: block };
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
  Tasks: { title: 'qa_task', fields: () => [['title', t('task') + ' *', 'text'], ['details', t('details'), 'area'], ['owner', t('owner') + ' *', 'person'], ['dueDate', t('due') + ' *', 'date'],
    ['status', t('status'), 'sel', opts('taskStatus')], ['priority', t('priority'), 'sel', opts('priority')], ['topicId', t('related_topic'), 'sel', [['', '—']].concat(D.Topics.filter((x) => !x.room).sort(desc('date')).map((x) => [x.id, x.title]))], projectField()], req: ['title'], more: ['status', 'priority', 'topicId', '_project'], hint: { title: 'eg_task' } },
  Topics: { title: 'qa_topic', fields: (it) => [['title', t('topic') + ' *', 'text'], ['details', t('details'), 'area'],
    whereEdit(it) && !it.meetingId ? ['where', t('wh_q') + ' *', 'sel', whereList(it.status === 'decided')] : null, whereEdit(it) && !it.meetingId ? ['whereDate', t('wh_date'), 'date'] : null, mayWho(it) ? ['raisedBy', t('who_q') + (it.id && !it.raisedBy ? '' : ' *'), 'person'] : null,
    ROOMS().r1 && !it.id && it.status !== 'decided' && !it.meetingId ? ['room', t('tp_room') + ' *', 'sel', roomList()] : null, it.status === 'decided' ? null : ['replyBy', t('tp_replyby') + ' *', 'date']]
    .concat((it.id && !it.room) || it.status === 'decided' || it.meetingId ? [['status', t('status'), 'sel', opts('topicStatus')], ['decision', t('decision'), 'area'], ['meetingId', t('related_meeting'), 'sel', [['', '—']].concat(D.Meetings.slice().sort(desc('date')).map((m) => [m.id, prettyDate(m.date) + ' – ' + m.title]))]] : []).concat([projectField()]).filter(Boolean), req: ['title'] },
  Meetings: { title: 'qa_meeting', fields: (it) => [['title', t('title') + ' *', 'text'], ['kind', t('mk') + ' *', 'sel', [['sabha', t('mk_sabha')], ['op', t('mk_op')]]], ['date', t('date') + ' *', 'date'], ['time', t('time'), 'time'], ['place', t('place'), 'text'],
    ['agenda', t('agenda'), 'area']].concat(!it.id || (it.date > today() && !it.minutes) ? [] : [['minutes', t('minutes'), 'area'], ['attendance', t('attendance'), 'number'], ['minutesStatus', t('minutes_status'), 'sel', opts('minutesStatus')], ['approvedOn', t('approved_on'), 'date']]), req: ['title', 'date'] },
  Finance: { title: 'qa_finance', fields: (it) => [it.id || it.type === 'expense' ? ['type', t('type'), 'sel', opts('finType')] : null, ['amount', t('amount') + ' *', 'number'], ['date', t('date') + ' *', 'date'], ['category', t('category'), 'sel', opts('finCat')],
    ['description', t('description'), 'text'], ['member', t('member'), 'list', people()], ['forMonth', t('for_month'), 'month'], ['receipt', t('receipt'), 'text']].filter(Boolean), req: ['amount', 'date'] },
  Members: { title: 'qa_member', fields: () => [['name', t('name') + ' *', 'text'], ['nameEn', t('name_en'), 'text'], ['role', t('role'), 'sel', opts('role')], ['phone', t('phone'), 'tel'], ['whatsapp', t('whatsapp'), 'tel'], ['email', t('email'), 'email'],
    ['joinedDate', t('joined'), 'date'], ['status', t('status'), 'sel', opts('memberStatus')], ['notes', t('notes'), 'area']], req: ['name'], more: ['nameEn', 'whatsapp', 'joinedDate', 'status', 'notes'] },
  Projects: { title: 'qa_project', fields: (it) => [['title', t('title') + ' *', 'text'], ['category', t('category') + ' *', 'sel', (it.id && it.category ? [] : [['', t('cat_pick')]]).concat(opts('projCat'))], ['status', t('status'), 'sel', opts('projStatus')], ['budget', t('budget'), 'number'],
    ['owner', t('owner'), 'person'], ['startDate', t('start_date'), 'date'], ['targetDate', t('target_date'), 'date'], ['description', t('description'), 'area'], ['why', t('why'), 'area'], ['notes', t('notes'), 'area']], req: ['title'], more: ['status', 'budget', 'startDate', 'why', 'notes'] },
  Registration: { title: 'qa_reg', fields: () => [['date', t('date') + ' *', 'date'], ['title', t('title') + ' *', 'text'], ['org', t('org'), 'text'], ['status', t('status'), 'sel', opts('regStatus')], ['details', t('details'), 'area'], ['why', t('why'), 'area'], ['nextAction', t('next_action'), 'area']], req: ['date', 'title'] },
  Officers: { title: 'qa_officer', fields: () => [['name', t('name') + ' *', 'list', people()], ['position', t('position'), 'sel', opts('position')], ['fromDate', t('from_date') + ' *', 'date'], ['toDate', t('to_date'), 'date'], ['meetingRef', t('appointed_at'), 'text'], ['notes', t('notes'), 'area']], req: ['name', 'fromDate'] },
  Contacts: { title: 'qa_contact', fields: () => [['name', t('name') + ' *', 'text'], ['org', t('org'), 'text'], ['role', t('position'), 'text'], ['phone', t('phone'), 'tel'], ['email', t('email'), 'email'], ['lastContact', t('last_contact'), 'date'], ['stance', t('stance'), 'area'], ['notes', t('notes'), 'area']], req: ['name'] },
  Journey: { title: 'qa_journey', fields: () => [['date', t('j_date_hint') + ' *', 'text'], ['title', t('title') + ' *', 'text'], ['category', t('category'), 'sel', opts('jCat')], ['body', t('j_body'), 'area'], ['why', t('j_why'), 'area'], ['result', t('j_result'), 'area'], ['public', t('j_visible'), 'sel', opts('jPublic')]], req: ['date', 'title'] },
  Ideas: { title: 'qa_idea', fields: (it) => [['title', t('title') + ' *', 'text'], ['category', t('category') + ' *', 'sel', (it.id && it.category ? [] : [['', t('cat_pick')]]).concat(opts('projCat'))], ['status', t('status'), 'sel', opts('ideaStatus')], ['proposedBy', t('proposed_by'), 'text'], ['date', t('date'), 'date'], ['estCost', t('budget'), 'number'], ['details', t('details'), 'area']], req: ['title'], more: ['status', 'proposedBy', 'date', 'estCost'] },
  Polls: { title: 'qa_poll', fields: () => [['question', t('question') + ' *', 'text'], ['options', t('options') + ' *', 'options'], ['closesOn', t('closes_on'), 'date'],
    ['topicId', t('related_topic'), 'sel', [['', '—']].concat(D.Topics.slice().sort(desc('date')).map((x) => [x.id, x.title]))]], req: ['question'] },
};
let sheetEl = null;
function openSheet(content, kind) {
  if (CAP) { CAP.push(content); return; }
  closeSheet(); document.body.classList.add('lock');
  const box = h('div', { class: 'sheet' }, h('div', { class: 'grab' }), content), from = document.activeElement;
  // every dialog gets the same head: its title and a close button
  const h3 = box.querySelector('h3'), title = h('h2', { id: 'dlgTitle' }); if (h3) { title.append(...h3.childNodes); h3.remove(); }
  box.insertBefore(h('div', { class: 'bar' }, title, h('button', { class: 'iconbtn', type: 'button', 'aria-label': t('close'), onclick: closeSheet }, I('x'))), box.children[1] || null);
  const el = h('dialog', { class: 'overlay ' + (kind || ''), 'aria-labelledby': 'dlgTitle', onclick: (e) => { if (e.target === el) closeSheet(); }, oncancel: (e) => { e.preventDefault(); closeSheet(); } }, box);
  sheetEl = el; el._from = focusKey(from);
  tieLabels(box); document.body.append(el); el.showModal(); evenTiles(box); box.querySelector('.bar .iconbtn').focus(); box.scrollTop = 0;
}
function closeSheet() { if (sheetEl) { const el = sheetEl; sheetEl = null; el.close(); el.remove(); document.body.classList.remove('lock'); refocus(el._from); } }
/* A form that would show a recorded amount asks first while amounts are hidden. */
function openForm(type, item) { if (!canDo(type)) return toast(noRight(type), 5000); return item && ['amount', 'budget', 'estCost'].some((k) => Number(item[k])) ? reveal(() => drawForm(type, item)) : drawForm(type, item); }
function drawForm(type, item) {
  const it = Object.assign({}, item || {}), draftId = it._draft; delete it._draft; const isEdit = !!it.id, cfg = FORMS[type], inputs = {}, linkable = type === 'Tasks' || type === 'Topics';
  if (linkable) { it._project = it._project || (projectLink(it).ids[0] || ''); it.details = plainText(it.details); }
  const form = h('form', { onsubmit: (e) => { e.preventDefault(); submit(); } });
  if (type === 'Topics' && isEdit && (it.path || []).length) { it.where = it.path[0].k; it.whereDate = it.path[0].d; }
  if (type === 'Finance' && !isEdit) it.type = it.type || 'income';
  if (type === 'Topics' && !isEdit) { it.status = it.status || 'open'; it.raisedBy = it.raisedBy || (it.meetingId ? me() : ''); }
  const extra = !isEdit && cfg.more ? h('details', { class: 'more-f' }, h('summary', null, t('f_more'), I('chev'))) : null, had = { topicId: it.topicId, _project: it._project };
  cfg.fields(it).forEach(([k, label, kind, list]) => {
    let inp; const into = extra && cfg.more.includes(k) ? extra : form;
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
      const draw = () => box.replaceChildren(...arr.map((v, i) => h('div', { class: 'opt' }, h('input', { value: v, 'aria-label': t('option') + ' ' + (i + 1), placeholder: t('option') + ' ' + (i + 1), oninput: (e) => { arr[i] = e.target.value; } }),
        arr.length > 2 ? h('button', { type: 'button', class: 'iconbtn', 'aria-label': t('delete'), onclick: () => { arr.splice(i, 1); draw(); } }, I('x')) : null)), arr.length < 8 ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { arr.push(''); draw(); } }, t('add_option')) : null);
      draw(); inputs[k] = { get value() { return arr.map((s) => s.trim()).filter(Boolean); } };
      form.append(h('div', { class: 'field' }, h('label', null, label), box)); return;
    } else inp = h('input', { name: k, type: kind === 'text' ? 'text' : kind, inputmode: kind === 'number' ? 'decimal' : null, step: kind === 'number' ? 'any' : null });
    inp.value = it[k] == null ? '' : it[k];
    inp.id = 'f_' + k; inputs[k] = inp; if (cfg.hint && cfg.hint[k]) inp.placeholder = t(cfg.hint[k]); into.append(h('div', { class: 'field' }, h('label', { for: inp.id }, label), inp));
    inp.addEventListener('input', () => { inp.removeAttribute('aria-invalid'); const er = inp.parentNode.querySelector('.err'); if (er) er.remove(); });
  });
  if (extra) { form.append(extra); extra.open = !!(had.topicId || had._project); }
  if (inputs.topicId && inputs._project) inputs.topicId.addEventListener('change', () => { const x = findItem('Topics', inputs.topicId.value), p = x && projectLink(x).ids[0]; if (p && !inputs._project.value) inputs._project.value = p; });   // the topic already says which project it is
  if (type === 'Topics') whereForm(inputs, it);
  if (type === 'Meetings') kindForm(inputs, it);
  if (type === 'Ideas') ideaForm(inputs, it);
  if (!isEdit && type === 'Tasks' && !it.owner) inputs.owner.value = '';
  if (!isEdit && micOn() && ['Topics', 'Tasks', 'Meetings'].includes(type)) form.prepend(shotBox(inputs, type));
  const actions = h('div', { class: 'actions' }, h('button', { class: 'btn ghost', type: 'button', onclick: closeSheet }, t('cancel')), h('button', { class: 'btn primary', type: 'submit' }, t('save')));
  if (isEdit) actions.prepend(h('button', { class: 'btn danger', type: 'button', onclick: () => remove(type, it.id) }, t('delete')));
  form.append(actions);
  if (!isEdit && type !== 'Members') form.append(h('button', { class: 'btn', type: 'button', style: 'margin-top:8px', onclick: () => {
    const o = Object.assign({}, it); for (const k in inputs) o[k] = inputs[k].value; delete o._fromIdea; delete o._fromApp;
    setDrafts([{ id: draftId || String(Date.now()), type, item: o, at: new Date(Date.now() + 19800000).toISOString().slice(0, 16) }].concat(DRAFTS().filter((d) => d.id !== draftId))); closeSheet(); render(); toast(t('draft_ok')); } }, I('edit'), t('draft_save')));
  const submit = async () => {
    const out = Object.assign({}, it);
    for (const k in inputs) { const v = inputs[k].value; out[k] = Array.isArray(v) ? v : String(v).trim(); }
    const miss = cfg.req.concat(inputs.where ? ['where'] : [], inputs.raisedBy && (!isEdit || it.raisedBy) ? ['raisedBy'] : []).filter((k) => !out[k]);
    if (inputs.replyBy && (isEdit ? liveTopic(out) && !out.replyBy : !(out.replyBy >= today()))) miss.push('replyBy');
    if (type === 'Polls' && out.options.length < 2) miss.push('options');
    form.querySelectorAll('.err').forEach((x) => x.remove());
    const bad = isEdit ? [] : mustFill(type, out, inputs).filter(([k]) => !miss.includes(k)), words = Object.fromEntries(bad); bad.forEach(([k]) => { if (!miss.includes(k)) miss.push(k); }); if (miss.includes('replyBy')) words.replyBy = t('dy_need');
    if (miss.length) {
      miss.forEach((k) => { const el = inputs[k]; if (el && el.nodeType) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', 'e_' + k); el.after(h('div', { class: 'err', id: 'e_' + k }, words[k] || t('field_need'))); } });
      const f1 = inputs[miss[0]]; if (extra && miss.some((k) => cfg.more.includes(k))) extra.open = true; if (f1 && f1.focus) f1.focus(); toast(t('required')); return;
    }
    const ask = isEdit ? '' : askTwice(type, out), note = form.querySelector('.asktwice');
    if (ask && form.asked !== ask) { form.asked = ask; if (note) note.remove(); actions.before(h('p', { class: 'sp-ask asktwice', role: 'alert' }, I('alert'), h('span', null, ask))); form.querySelector('.btn.primary').textContent = t('ak_yes'); return; }
    if (linkable) { out.details = withProject(out.details, out._project); delete out._project; }
    const btn = form.querySelector('.btn.primary'); btn.disabled = true; btn.textContent = t('loading');
    const fromIdea = out._fromIdea; delete out._fromIdea;
    const fromApp = out._fromApp; delete out._fromApp;
    const r = await save(type, out, undefined, isEdit ? Object.assign({}, item, { where: it.where, whereDate: it.whereDate }) : undefined);
    if (r && draftId) { setDrafts(DRAFTS().filter((d) => d.id !== draftId)); render(); }
    if (r && fromApp) { try { upsert('Applications', await api('appSet', { id: fromApp, status: 'added' })); render(); } catch (e) {} }
    if (r && fromIdea) { const idea = H().Ideas.find((i) => i.id === fromIdea); if (idea) await save('Ideas', Object.assign({}, idea, { status: 'used' }), t('idea_promoted')); }
    if (!r) { btn.disabled = false; btn.textContent = t('save'); }
    else if (!isEdit && type === 'Finance' && r.type !== 'expense') tlNote([r]);
    else if (!isEdit && DETAIL[type] && type !== 'Finance' && type !== 'Members') go('#/' + type + '/' + r.id);
  };
  openSheet([h('h3', null, (isEdit ? t('edit') + ' · ' : '') + t(type === 'Finance' && it.type === 'income' ? 'qa_in' : cfg.title)), form]);
  if (!isEdit) setTimeout(() => { const f = form.querySelector('.field input,.field textarea'); if (f && !form.querySelector('.shot')) f.focus(); }, 280);
}
function quickAdd() {
  if (D.basic) return openForm('Ideas');
  const run = (fn) => () => { closeSheet(); setTimeout(fn, 60); }, f = (type, preset) => run(() => openForm(type, preset));
  const rows = [
    [1, qaRow('tasks', t('qa_task'), t('qa_task_d'), f('Tasks'))],
    canDo('Topics') ? [1, qaRow('topics', t('qa_topic'), t('qa_topic_d'), f('Topics'))] : null,
    [0, qaRow('meet', t('qa_meeting'), t('qa_meeting_d'), f('Meetings', { title: lang === 'en' ? 'Monthly General Meeting' : 'මාසික මහා සභා රැස්වීම', time: '20:00', place: 'WhatsApp Voice Call' }))],
    canDo('Finance') ? [0, qaRow('wallet', t('qa_in'), t('qa_in_d'), run(() => payForm('')))] : null,
    [1, qaRow('file', t('qa_out'), t('qa_out_d'), run(() => exForm()))],
    [1, qaRow('bulb', t('qa_idea'), t('qa_idea_d'), f('Ideas'))],
    [0, qaRow('folder', t('qa_project'), t('qa_project_d'), f('Projects'))],
    [0, qaRow('poll', t('qa_poll'), t('qa_poll_d'), f('Polls'))],
    [0, qaRow('users', t('qa_member'), t('qa_member_d'), f('Members', { role: 'member', status: 'active' }))]];   // 1: among the first ones in the simple view
  openSheet([h('h3', null, t('quick_add')),
    micOn() ? [h('button', { class: 'qa-mic', onclick: run(() => go('#/Speak')) }, h('span', { class: 'ic' }, I('mic')), h('span', null, t('speak'), h('small', null, t('sp_help'))), I('chev')), h('div', { class: 'menu-g' }, t('qa_type'))] : null,
    simple() ? [h('div', { class: 'qa-grid' }, rows.filter((x) => x && x[0]).map((x) => x[1])), h('details', { class: 'more-f sv-all' }, h('summary', null, t('sv_more'), I('chev')), h('div', { class: 'qa-grid' }, rows.filter((x) => x && !x[0]).map((x) => x[1])))] : h('div', { class: 'qa-grid' }, rows.map((x) => x && x[1]))], 'bottom');
}

/* ------------------------------------------------------------------ reports */
function viewReports() {
  const ym = today().slice(0, 7);
  const card = (icon, title, sub, controls, run) => h('div', { class: 'block panel' }, h('div', { class: 'row', style: 'align-items:center;margin-bottom:12px' }, h('span', { class: 'avatar', style: 'background:var(--soft);color:var(--bronze);border-color:transparent' }, I(icon)),
    h('div', { class: 'grow' }, h('b', null, title), h('div', { class: 'meta' }, sub))), controls, h('button', { class: 'btn primary', style: 'margin-top:8px', onclick: run }, I('print'), t('generate')));
  const month = h('input', { type: 'month', value: ym, class: 'searchbox', style: 'margin:0' });
  const from = h('input', { type: 'date', value: today().slice(0, 4) + '-01-01', class: 'searchbox', style: 'margin:0' }), to = h('input', { type: 'date', value: today(), class: 'searchbox', style: 'margin:0' });
  const mSel = h('select', { class: 'searchbox', style: 'margin:0' }, D.Meetings.slice().sort(desc('date')).map((m) => h('option', { value: m.id }, prettyDate(m.date) + ' – ' + m.title)));
  return h('div', null, h('div', { class: 'pagehead' }, h('h1', null, t('reports'))),
    D.basic ? null : h('div', { style: 'margin:0 0 16px' }, dkBtn(t('wk_t'), 'share', wkSheet, 'gold wide')),
    card('report', t('r_monthly'), t('r_monthly_d'), h('div', { class: 'field' }, h('label', null, t('month')), month), () => openReport('monthly', { month: month.value })),
    card('money', t('r_finance'), t('r_finance_d'), h('div', { class: 'two' }, h('div', { class: 'field' }, h('label', null, t('from')), from), h('div', { class: 'field' }, h('label', null, t('to')), to)), () => openReport('finance', { from: from.value, to: to.value })),
    D.Meetings.length ? card('meet', t('r_minutes'), t('r_minutes_d'), h('div', { class: 'field' }, h('label', null, t('meeting')), mSel), () => openReport('minutes', { meetingId: mSel.value })) : null,
    canDo('Finance') ? card('wallet', t('r_fees'), t('r_fees_d'), null, () => openReport('fees', {})) : null,
    card('tasks', t('r_tasks'), t('r_tasks_d'), null, () => openReport('tasks', {})),
    (() => { const f2 = h('input', { type: 'date', value: today().slice(0, 4) + '-01-01', class: 'searchbox', style: 'margin:0' }), t2 = h('input', { type: 'date', value: today(), class: 'searchbox', style: 'margin:0' });
      return card('timeline', t('r_timeline'), t('r_timeline_d'), h('div', { class: 'two' }, h('div', { class: 'field' }, h('label', null, t('from')), f2), h('div', { class: 'field' }, h('label', null, t('to')), t2)), () => openReport('timeline', { from: f2.value, to: t2.value })); })());
}
function table(headers, rows, opts2) {
  const o = opts2 || {};
  return h('table', null, h('thead', null, h('tr', null, headers.map((x, i) => h('th', { class: (o.right || []).includes(i) ? 'r' : null }, x)))),
    h('tbody', null, rows.length ? rows.map((r, ri) => h('tr', { class: o.totalLast && ri === rows.length - 1 ? 'tot' : null }, r.map((c, i) => h('td', { class: (o.right || []).includes(i) ? 'r' : null }, c)))) : h('tr', null, h('td', { colspan: headers.length }, t('no_data')))));
}
const MONEY_REPORTS = ['monthly', 'finance', 'fees', 'timeline'];
function openReport(kind, p) { return MONEY_REPORTS.includes(kind) ? reveal(() => drawReport(kind, p)) : drawReport(kind, p); }
function drawReport(kind, p) {
  const paper = h('div', { class: 'paper' });
  let xl = null; // v1.6.3: data for the Excel export of this report
  const head = (title, period) => [h('div', { class: 'rh' }, h('img', { src: 'icons/seal.webp', alt: '' }), h('div', null, h('b', null, lang === 'en' ? 'Heta Dakma Foundation' : 'හෙට දැක්ම පදනම'), h('span', null, lang === 'en' ? 'හෙට දැක්ම පදනම' : 'Heta Dakma Foundation'))),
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
      h('h3', null, t('transactions')), table([t('date'), t('description'), t('category'), t('income'), t('expense')], fCash(fin).map((f) => [fDate(f), fDesc(f), L('finCat', f.category), f.type === 'expense' ? '' : money(f.amount), f.type === 'expense' ? money(f.amount) : '']).concat([['', t('total'), '', money(tt.inc), money(tt.exp)]]), { right: [3, 4], totalLast: true }), ...giftsOf(fin),
      sig(roleName('secretary'), roleName('chair')), foot);
  } else if (kind === 'finance') {
    const inR = (d) => d >= p.from && d <= p.to;
    const before = totals(D.Finance.filter((f) => f.date < p.from)), open = (D.settings.openingBalance || 0) + before.inc - before.exp;
    const fin = D.Finance.filter((f) => inR(f.date)).sort((a, b) => a.date.localeCompare(b.date)), tt = totals(fin), close = open + tt.inc - tt.exp;
    const cats = {}, gf = fin.filter(fGift); fCash(fin).forEach((f) => { const k = f.type + '|' + f.category; cats[k] = (cats[k] || 0) + Number(f.amount || 0); });
    xl = { title: t('r_finance'), period: prettyDate(p.from) + ' – ' + prettyDate(p.to), file: 'HetaDakma_Mulya_Warthawa_' + today(),
      head: [t('date'), t('description'), t('category'), t('member'), t('receipt'), t('income') + ' (Rs.)', t('expense') + ' (Rs.)'],
      pre: [[t('opening'), open], [t('income'), tt.inc], [t('expense'), tt.exp], [t('current_balance'), close]],
      rows: fCash(fin).map((f) => [fDate(f) === prettyDate(f.date) ? f.date : fDate(f), fDesc(f), L('finCat', f.category), f.member || '', fNo(f), f.type === 'expense' ? '' : Number(f.amount || 0), f.type === 'expense' ? Number(f.amount || 0) : '']),
      after: gf.length ? [[], [t('gifts_t')]].concat(gf.map((f) => [fDate(f) === prettyDate(f.date) ? f.date : fDate(f), fDesc(f), '', f.member || '', fNo(f)])) : null,
      total: [t('total'), '', '', '', '', tt.inc, tt.exp], widths: [12, 46, 20, 30, 28, 14, 14] };
    paper.append(...head(t('r_finance'), prettyDate(p.from) + ' – ' + prettyDate(p.to)),
      h('div', { class: 'tiles' }, [[t('opening'), money(open)], [t('income'), money(tt.inc)], [t('expense'), money(tt.exp)], [t('current_balance'), money(close)]].map(([a, b]) => h('div', null, h('small', null, a), h('b', null, b)))),
      h('h3', null, t('summary')), table([t('type'), t('category'), t('amount')], Object.keys(cats).sort().map((k) => { const [ty, c] = k.split('|'); return [L('finType', ty), L('finCat', c), money(cats[k])]; }), { right: [2] }),
      h('h3', null, t('transactions')), table([t('date'), t('description'), t('member'), t('receipt'), t('income'), t('expense')], fCash(fin).map((f) => [fDate(f), fDesc(f), f.member || '', fNo(f), f.type === 'expense' ? '' : money(f.amount), f.type === 'expense' ? money(f.amount) : '']).concat([['', t('total'), '', '', money(tt.inc), money(tt.exp)]]), { right: [4, 5], totalLast: true }), ...giftsOf(fin),
      sig(roleName('treasurer'), roleName('chair')), foot);
  } else if (kind === 'minutes') {
    const m = findItem('Meetings', p.meetingId); if (!m) return;
    const dec = D.Topics.filter((x) => x.meetingId === m.id), tasks = D.Tasks.filter((x) => x.meetingId === m.id), doc = minutesDoc(p.text || m.minutes, 'h3');
    paper.append(...head(m.title, prettyDate(m.date) + (m.time ? ' · ' + clock(m.time) : '') + (m.place ? ' · ' + m.place : '')),
      ...(doc ? [h('p', { class: 'dk-st' }, 'රැස්වීම් වාර්තාව' + (m.minutesStatus === 'approved' && m.minutes === (p.text || m.minutes) ? ' · සම්මත කළ දිනය ' + prettyDate(m.approvedOn || '') : ' · කෙටුම්පත')), ...doc] : [m.attendance ? h('p', null, h('b', null, t('attendance') + ': '), m.attendance) : '',
      h('h3', null, t('agenda')), h('div', { class: 'pre' }, m.agenda || '-'), h('h3', null, t('minutes')), h('div', { class: 'pre' }, m.minutes || '-'),
      h('h3', null, t('decisions')), table([t('topic'), t('decision')], dec.map((x) => [x.title, x.decision || L('topicStatus', x.status)])),
      h('h3', null, t('tasks')), table([t('task'), t('owner'), t('due'), t('status')], tasks.map((x) => [x.title, x.owner || '-', prettyDate(x.dueDate), L('taskStatus', x.status)]))]),
      sig(roleName('secretary'), roleName('chair')), foot);
  } else if (kind === 'agenda') {
    const m = findItem('Meetings', p.meetingId), tm = dkTimes(m, p.desk);
    paper.append(...head(m.title + ' – ' + 'න්‍යාය පත්‍රය', prettySi(m.date) + ' (' + DAY_SI[new Date(m.date + 'T00:00:00Z').getUTCDay()] + ')' + (m.time ? ' · ' + siClock(m.time) : '') + (m.place ? ' · ' + m.place : '')),
      table(['', 'කරුණ', 'ඉදිරිපත් කරන්නේ', 'වේලාව'], p.desk.items.map((x, i) => [String(i + 1), x.t, x.p || '', tm[i]])), h('div', { class: 'sig' }, h('div', null, 'ලේකම්: ' + roleName('secretary')), h('div', null, 'සභාපති: ' + roleName('chair'))));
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
    const ev = timelineEvents(true).filter((e) => e.date >= p.from && e.date <= p.to + 'T99');
    const months = [...new Set(ev.map((e) => e.date.slice(0, 7)))].sort();
    paper.append(...[head(t('r_timeline'), prettyDate(p.from) + ' – ' + prettyDate(p.to)),
      months.length ? months.map((mo) => [h('h3', null, monthName(mo) + ' · ' + t('tl_items', ev.filter((e) => e.date.startsWith(mo)).length)),
        table([t('date'), t('type'), t('title'), t('details')], ev.filter((e) => e.date.startsWith(mo)).sort((x, y) => x.date.localeCompare(y.date)).map((e) => [e.mon || prettyDate(e.date), e.label, e.title, e.sub || '']))]) : h('p', null, t('no_data')),
      foot].flat(Infinity));
  }
  const wrap = h('div', { class: 'report-wrap' }, h('div', { class: 'report-tools' }, h('button', { class: 'iconbtn', style: 'color:#fff', 'aria-label': t('close'), onclick: () => wrap.remove() }, I('back')), h('span', { class: 'hint' }, t('print_hint')),
    xl ? h('button', { class: 'btn ghost', onclick: () => exportXlsx(xl) }, I('download'), ' Excel') : null,
    h('button', { class: 'btn primary', onclick: () => { api('logExport', { kind: (xl && xl.title) || kind, format: 'PDF/Print' }).catch(() => {}); try { window.print(); } catch (e) {} if (CFG.demo) toast(lang === 'en' ? 'PDF/Print works in the installed app (blocked in this preview)' : 'PDF/Print ස්ථාපිත app එකේ වැඩ කරයි (මෙම preview එකේ අවහිරයි)', 4000); } }, I('print'), ' ' + t('print_pdf'))), paper);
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
    const headRow = aoa.length; aoa.push(x.head); x.rows.forEach((r) => aoa.push(r)); if (x.total) aoa.push(x.total); (x.after || []).forEach((r) => aoa.push(r));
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

/** what was given that is not money: its own part of a report, with no amount */
const giftsOf = (l) => { const g = l.filter(fGift), who = g.some((f) => f.member); return g.length ? [h('h3', null, t('gifts_t')), table([t('gift_w')].concat(who ? [t('member'), t('receipt')] : [t('month_w')]), g.map((f) => [fDesc(f)].concat(who ? [f.member || '', fNo(f)] : [fDate(f)])))] : []; };

/* ------------------------------------------------------------------ timeline */
function timelineEvents(plain) {
  const amt = plain ? (n, s) => s + ' ' + money(n) : cash, txt = plain ? (s) => s : words;
  const ev = [];
  (D.Registration || []).filter((x) => x.date).forEach((x) => ev.push({ date: x.date, kind: 'decisions', icon: 'shield', color: '#2E7D6B', label: t('registration'), title: x.title, sub: x.org || '', hash: '#/Registration' }));
  D.Tasks.filter((x) => x.status === 'done' && x.completedAt).forEach((x) => ev.push({ date: x.completedAt.slice(0, 10), kind: 'tasks', icon: 'tasks', color: 'var(--green)', label: t('tl_task_done'), title: x.title, sub: x.owner, hash: '#/Tasks/' + x.id }));
  D.Topics.filter((x) => x.decision).forEach((x) => ev.push({ date: (x.decisionDate || x.date || '').slice(0, 10), kind: 'decisions', icon: 'star', color: 'var(--gold-2)', label: t('tl_decision'), title: x.title, sub: x.decision, hash: '#/Topics/' + x.id }));
  D.Meetings.filter((m) => m.date && m.date <= today()).forEach((m) => ev.push({ date: m.date, kind: 'meetings', icon: 'meet', color: 'var(--brand)', label: t('tl_meeting'), title: m.title, sub: m.attendance ? t('attendance') + ': ' + m.attendance : '', hash: '#/Meetings/' + m.id }));
  D.Polls.filter((p) => p.createdAt && !(findItem('Topics', p.topicId) || {}).room).forEach((p) => { const v = p.votes || {}, n = Object.keys(v).length; const cnt = (p.options || []).map((_, i) => Object.values(v).filter((x) => Number(x) === i).length); const best = cnt.length ? cnt.indexOf(Math.max(...cnt)) : -1;
    ev.push({ date: p.createdAt.slice(0, 10), kind: 'decisions', icon: 'poll', color: '#7B5CC4', label: t('tl_poll'), title: p.question, sub: n ? (p.options[best] + ' · ' + cnt[best] + '/' + n) : '', hash: '#/Polls/' + p.id }); });
  const fp = feePayments(), byMo = {}; fp.forEach((f) => { (byMo[f.forMonth] = byMo[f.forMonth] || []).push(f); });
  Object.keys(byMo).forEach((mo) => { const l = byMo[mo]; ev.push({ date: mo + '-28' > today() ? today() : mo + '-28', kind: 'finance', icon: 'wallet', color: 'var(--green)', label: t('tl_contrib'), title: monthName(mo) + ' · ' + l.length + ' ' + (lang === 'en' ? 'members' : 'දෙනා'), sub: amt(l.reduce((s, f) => s + Number(f.amount || 0), 0), '+'), hash: canDo('Finance') ? '#/Fees' : '#/Finance', mon: monthName(mo) }); });
  D.Finance.filter((f) => !f.forMonth).forEach((f) => ev.push({ date: f.date, kind: 'finance', icon: 'money', color: f.type === 'expense' ? 'var(--red)' : 'var(--green)', label: f.type === 'expense' ? t('tl_expense') : t('tl_income'), title: txt(fDesc(f)), sub: fGift(f) ? t('gifts_t') : amt(f.amount, f.type === 'expense' ? '−' : '+'), hash: '#/Finance/' + f.id, mon: tlOld(f) || /^SUM/.test(f.id) ? fDate(f) : '' }));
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
      h('div', { class: 'tl' }, list.filter((e) => String(e.date).startsWith(mo)).map((e) => { n++; const next = e.category === 'upcoming';
        return h('div', { class: 'tl-item', onclick: () => openForm('Journey', e) }, h('span', { class: 'tl-dot' + (next ? ' next' : '') }, String(n).padStart(2, '0')),
          h('div', { class: 'tl-card' },
            h('div', { class: 'tl-top' }, h('span', { class: 'tl-lbl' }, L('jCat', e.category)), h('span', { class: 'tl-date' }, jDate(e.date))),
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
        h('div', { class: 'tl' }, items.map((e) => h('div', { class: 'tl-item', onclick: () => go(e.hash) }, h('span', { class: 'tl-dot' }, I(e.icon)),
          h('div', { class: 'tl-card' }, h('div', { class: 'tl-top' }, h('span', { class: 'tl-lbl' }, e.label), h('span', { class: 'tl-date' }, e.mon || prettyDate(e.date))),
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
  const head = h('div', { class: 'detail-head' }, h('span', { class: 'badge gold' }, t('ai_btn')), h('h1', null, m.title), h('div', { class: 'meta' }, prettyDate(m.date) + (m.time ? ' · ' + clock(m.time) : '')), h('div', { class: 'meta', style: 'margin-top:6px' }, t('ai_sub')));
  if (!D.settings.aiOn) return h('div', null, head, stateBox('small', 'spark', t('ai_off')));
  if (AI.step === 'working') return h('div', null, head, h('div', { class: 'block', style: 'text-align:center;padding:30px 0' }, h('div', { class: 'ai-orb' }, I('spark')), h('div', { id: 'aiMsg', style: 'margin-top:14px;font-weight:600;color:var(--ink)' }, AI.audio && AI.progress < 100 ? t('ai_uploading', AI.progress) : t('ai_working')), h('div', { class: 'prog' }, h('i', { id: 'aiBar', style: 'width:' + (AI.audio ? AI.progress : 100) + '%' }))));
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
    AI.draft = draft; AI.selD = draft.decisions.map(() => canDo('Topics')); AI.selT = draft.tasks.map(() => true); AI.step = 'review';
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
    h('div', { class: 'block mark' }, h('h4', null, t('ai_review')), h('div', { class: 'meta', style: 'margin:-4px 0 8px;color:var(--muted)' }, t('ai_review_help')), h('div', { class: 'txt' }, d.summary || '')),
    d.openQuestions.length ? h('div', { class: 'block panel', style: 'background:var(--cream)' }, h('h4', { style: 'color:var(--amber)' }, h('span', null, I('alert', 'h4i'), t('ai_check'))), d.openQuestions.map((q) => h('div', { class: 'txt', style: 'margin-bottom:4px' }, '• ' + q))) : null,
    h('div', { class: 'block' }, h('div', { class: 'field' }, h('label', null, t('attendance')), att), d.attendees.length ? h('div', null, h('label', { style: 'font-size:12.5px;color:var(--muted);font-weight:600' }, t('ai_attendees')), h('div', { class: 'meta', style: 'margin-top:6px;gap:6px' }, d.attendees.map((n) => h('span', { class: 'badge' }, n)))) : null),
    h('div', { class: 'block' }, h('h4', null, t('minutes')), mins),
    h('div', { class: 'block' }, h('h4', null, t('decisions') + ' (' + d.decisions.length + ')'), d.decisions.length ? d.decisions.map((x, i) => h('div', { class: 'ai-item' + (AI.selD[i] ? '' : ' off') },
      h('div', { class: 'check' + (AI.selD[i] ? ' on' : ''), onclick: (e) => { if (!canDo('Topics')) return toast(noRight('Topics'), 5000); AI.selD[i] = !AI.selD[i]; e.currentTarget.classList.toggle('on'); e.currentTarget.parentNode.classList.toggle('off'); } }),
      h('div', { class: 'grow' }, h('input', { value: x.title, oninput: (e) => { x.title = e.target.value; } }), h('textarea', { value: x.decision, oninput: (e) => { x.decision = e.target.value; } })))) : h('div', { class: 'meta' }, t('empty'))),
    h('div', { class: 'block' }, h('h4', null, t('tasks') + ' (' + d.tasks.length + ')'), d.tasks.length ? d.tasks.map((x, i) => h('div', { class: 'ai-item' + (AI.selT[i] ? '' : ' off') },
      h('div', { class: 'check' + (AI.selT[i] ? ' on' : ''), onclick: (e) => { AI.selT[i] = !AI.selT[i]; e.currentTarget.classList.toggle('on'); e.currentTarget.parentNode.classList.toggle('off'); } }),
      h('div', { class: 'grow' }, h('input', { value: x.title, oninput: (e) => { x.title = e.target.value; } }),
        h('div', { class: 'two' }, h('input', { value: x.owner || '', list: 'ai_people', placeholder: t('owner'), oninput: (e) => { x.owner = e.target.value; } }), h('input', { type: 'date', value: x.dueDate || '', oninput: (e) => { x.dueDate = e.target.value; } }))))) : h('div', { class: 'meta' }, t('empty'))),
    h('div', { class: 'actions stickybar' }, h('button', { class: 'btn ghost', onclick: () => { AI.step = 'input'; render(); } }, t('ai_again')), applyBtn));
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
  const ts = projectTasks(p), mb = projectMaybe(p).length;
  return h('button', { class: 'ptile', 'data-id': p.id, onclick: () => go('#/Projects/' + p.id) }, h('span', null,
    h('small', { class: 'sum' }, h('span', { class: 'badge ' + (PSTAT_C[p.status] || 'gray') }, L('projStatus', p.status)), p.targetDate ? h('span', null, prettyDate(p.targetDate)) : null, h('span', null, L('projCat', p.category)), p.owner ? h('span', null, p.owner) : null),
    h('h2', null, p.title), p.budget ? h('small', null, t('budget_s') + ' · ' + cash(p.budget)) : null,
    ts.length ? meter(ts.filter((x) => x.status === 'done').length, ts.length) : h('small', null, t('dec_none')), mb ? h('small', null, t('maybe_t') + ' · ' + mb) : null), I('chev'));
}
function projectSheet(p) { go('#/Projects/' + p.id); }
function viewProjects() {
  const all = H().Projects, f = F.proj = F.proj || 'all';
  const order = ['active', 'planned', 'postponed', 'idea', 'done', 'cancelled'];
  const list = (f === 'all' ? all : all.filter((p) => p.status === f)).slice().sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const total = all.filter((p) => ['active', 'planned'].includes(p.status)).reduce((s, p) => s + Number(p.budget || 0), 0), dec = decisionsList();
  const open = H().Ideas.filter((i) => !['used', 'dropped'].includes(i.status)).length;
  return h('div', null, pageHead(t('projects'), 'Projects'),
    h('div', { class: 'grid' }, h('div', { class: 'stack flat' },
      chips('proj', [['all', t('f_all'), all.length]].concat(order.map((s) => [s, L('projStatus', s), all.filter((p) => p.status === s).length]).filter((x) => x[2]))),
      list.length ? h('div', null, list.map(projectCard)) : emptyBox()),
    h('div', { class: 'stack lane' },
      total ? h('section', null, h('div', { class: 'meta' }, t('planned_budget')), h('b', { style: 'font-size:22px' }, cash(total))) : null,
      open ? h('button', { class: 'approval', onclick: () => go('#/Ideas') }, I('bulb'), h('span', null, t('ideas_more', open), h('small', null, t('ideas_more_d'))), I('chev')) : null,
      h('section', null, h('h2', { class: 'sec' }, t('recent_decisions'), h('button', { onclick: () => go('#/Decisions') }, t('see_all'), I('chev'))), dec.length ? dec.slice(0, 5).map(decisionRow) : emptyBox()))));
}
const RSTAT = { done: ['var(--green)', 'check'], pending: ['var(--gold-2)', 'clock'], blocked: ['var(--red)', 'alert'], info: ['var(--brand)', 'info'] };
function regCard(x) { return h('div', { class: 'card', 'data-id': x.id, onclick: () => pcOpen('Registration', x, () => regSheet(x)) }, h('div', { class: 't' }, x.title), h('div', { class: 'meta' }, prettyDate(x.date) + (x.org ? ' · ' + x.org : ''))); }
function regSheet(x) { infoSheet('Registration', x, x.title, [kv([[t('date'), prettyDate(x.date)], [t('org'), x.org], [t('status'), L('regStatus', x.status)]]), para(t('details'), x.details), para(t('why'), x.why), para(t('next_action'), x.nextAction)]); }
function viewRegistration() {
  const list = H().Registration.slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const last = list[list.length - 1], next = list.slice().reverse().find((x) => x.nextAction);
  return h('div', null, pageHead(t('registration'), 'Registration'), PCM ? null : h('div', { style: 'margin:0 0 16px' }, dkBtn(t('pk_title'), 'folder', () => go('#/Pack'), 'gold wide')),
    last ? h('section', { class: 'ledger' }, h('span', { class: 'crest', 'aria-hidden': 'true' }), h('small', null, t('reg_now')), h('h2', { style: 'margin:4px 0' }, last.title), h('small', null, prettyDate(last.date) + (last.org ? ' · ' + last.org : '')),
      next ? h('div', { style: 'margin-top:14px' }, h('small', null, t('next_action')), next.nextAction) : null) : null,
    list.length ? h('div', { class: 'stepper' }, list.map((x) => { const [c, ic] = RSTAT[x.status] || RSTAT.info;
      return h('div', { class: 'step', 'data-id': x.id, onclick: () => pcOpen('Registration', x, () => regSheet(x)) }, h('span', { class: 'dot', style: 'color:' + c }, I(ic)), h('div', { class: 'grow' }, h('div', { class: 'meta' }, prettyDate(x.date) + (x.org ? ' · ' + x.org : '')), h('div', { class: 't' }, x.title), x.details ? h('div', { class: 'meta clamp' }, x.details) : null)); })) : emptyBox());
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
function contactCard(c) { return h('div', { class: 'card', 'data-id': c.id, onclick: () => pcOpen('Contacts', c, () => contactSheet(c)) }, h('div', { class: 'row', style: 'align-items:center' }, h('span', { class: 'avatar', style: 'background:var(--soft);color:var(--bronze);border-color:transparent' }, I('phone')), h('div', { class: 'grow' }, h('div', { class: 't' }, c.name), h('div', { class: 'meta' }, [c.role, c.org].filter(Boolean).join(' · '))))); }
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
/* New for a week. Those of others that this phone has not opened yet are called out on the first page. */
const freshIdea = (x) => x.status === 'new' && String(x.at || '').slice(0, 10) >= plusDays(-7);
const seenIdeas = () => { try { return JSON.parse(ls.get('hd_ideas_seen') || '[]'); } catch (e) { return []; } };
const markIdeas = (l) => ls.set('hd_ideas_seen', JSON.stringify([...new Set(l.map((x) => x.id).concat(seenIdeas()))].slice(0, 80)));
const newIdeas = () => { const s = seenIdeas(); return (D.Ideas || []).filter((x) => freshIdea(x) && x.proposedBy !== me() && !s.includes(x.id)).sort((x, y) => String(y.at).localeCompare(String(x.at))); };
function ideaSheet(x) {
  if (freshIdea(x)) markIdeas([x]);
  const canPromote = !D.basic && !['used', 'dropped'].includes(x.status), mayEdit = !D.basic || (x.proposedBy === me() && x.status === 'new');
  openSheet([h('h3', null, x.title), kv([[t('category'), L('projCat', x.category)], [t('status'), L('ideaStatus', x.status)], [t('proposed_by'), x.proposedBy], [t('date'), x.date ? prettyDate(x.date) : ''], [t('budget'), x.estCost ? cash(x.estCost) : '']]), para(t('details'), x.details), ideaPeople(x), canBack(x) ? h('button', { class: 'btn', style: 'width:100%;margin-top:12px', onclick: () => backIdea(x) }, I('check'), ' ' + t('id_back')) : null, joinIdea(x),
    canPromote ? h('button', { class: 'btn gold', style: 'width:100%;margin-top:14px', onclick: () => ideaToProject(x) }, I('flag'), ' ' + t('idea_to_project')) : null,
    h('div', { class: 'actions' }, h('button', { class: 'btn ghost', onclick: closeSheet }, t('close')), mayEdit ? h('button', { class: 'btn primary', onclick: () => { closeSheet(); setTimeout(() => openForm('Ideas', x), 60); } }, t('edit')) : null)].filter(Boolean));
}
function ideaCard(x) { return h('div', { class: 'card', 'data-id': x.id, onclick: () => pcOpen('Ideas', x, () => ideaSheet(x)) },
  h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't' }, x.title), h('div', { class: 'meta' }, [x.proposedBy, backers(x).length ? t('id_agree', backers(x).length) : ''].filter(Boolean).join(' · ')), words(x.details) ? h('div', { class: 'meta clamp' }, words(x.details)) : null), freshIdea(x) ? h('span', { class: 'badge green' }, t('id_fresh')) : x.status === 'new' ? null : h('span', { class: 'badge ' + (ISTAT_C[x.status] || 'gray') }, L('ideaStatus', x.status)))); }
function viewIdeas() {
  const all = H().Ideas, f = F.idea = F.idea || 'all';
  const list = (f === 'all' ? all : all.filter((x) => x.category === f)).slice().sort((x, y) => String(y.at || y.date || '').slice(0, 10).localeCompare(String(x.at || x.date || '').slice(0, 10)) || all.indexOf(y) - all.indexOf(x));   // the newest first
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
  if (!meta) return h('div', null, wrap, emptyBox(), D.basic ? null : h('button', { class: 'btn primary', style: 'width:100%', onclick: () => storyEdit({ key, title: t(titleKey), body: '' }) }, t('edit')));
  if (!STORY || STORY.updatedAt !== meta.updatedAt) {
    const box = h('div', { class: 'skel' }); api('getPage', { key }).then((p) => { PAGE_CACHE[key] = p; render(); }).catch((e) => toast(errMsg(e)));
    return h('div', null, wrap, box);
  }
  const paras = String(STORY.body || '').split(key === 'constitution' ? /\n+/ : /\n{2,}/).filter((p) => !/^# /.test(p));
  return h('div', null, wrap,
    h('div', { class: 'paper story' }, paras.map((p) => /^#{1,3} /.test(p) ? h('h3', null, p.replace(/^#+ /, '')) : h('p', null, p))),
    h('div', { class: 'vactions' }, h('button', { class: 'btn gold vcopy', onclick: async () => toast((await copyText(STORY.body)) ? t('vn_copied') : t('vn_copy_fail')) }, I('copy'), ' ' + t('vn_copy')),
      D.basic ? null : h('button', { class: 'btn ghost', onclick: () => storyEdit(STORY) }, t('edit'))),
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
  if (!D.canPrivate) return stateBox('small', 'lock', t('no_access'));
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
  si: { dec: 'ගත් තීරණ', tasks: 'ඉදිරි කාර්යයන්', points: 'ප්‍රධාන කරුණු', sum: 'සාරාංශය', tr: 'කියූ දේ (පිටපත)', unclear: 'තහවුරු කරගත යුතු', by: 'භාරකරු', due: 'අවසන් දිනය', org: 'හෙට දැක්ම පදනම' },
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
/* ------------------------------------------------------------------ speak and file it */
/* The officer talks; Gemini writes it down and sorts it into tasks, money, topics…; nothing is stored until the
   officer has looked at the cards and pressed save. Uses the same recorder as the voice notes page. */
const VNS = {};
const vnUse = (k) => { if (!VNS[k]) { VN = null; VNS[k] = vnInit(); VNS[k].kind = k; } VN = VNS[k]; return VN; };
const SPMAX = 3 * 60;
const spMay = (k) => k === 'money' ? canDo('Finance') : k === 'topic' || k === 'decision' ? canDo('Topics') : true;
const SPK = { task: ['tasks', 'sp_task'], done: ['check', 'sp_done'], money: ['wallet', 'sp_money'], topic: ['topics', 'sp_topic'], decision: ['star', 'sp_decision'], meeting: ['meet', 'sp_meeting'], idea: ['spark', 'sp_idea'] };
const spMonth = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s || '') ? s : '', spDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s || '') && !isNaN(new Date(s)) ? s : '';
const spIsFee = (x) => x.kind === 'money' && x.finType === 'income' && x.category === 'contributions';
/* the months of a contribution that are already on record for that member */
const spDup = (x) => spIsFee(x) && x.member ? x.months.filter((m) => D.Finance.some((f) => f.member === x.member && f.forMonth === m && f.type !== 'expense')) : [];
/* Whatever the AI returned is only a suggestion: unknown names, ids and dates are emptied, never guessed. */
function spClean(r) {
  const names = people(), who = (n) => names.includes(n) ? n : '';
  return (Array.isArray(r.items) ? r.items : []).slice(0, 15).filter((x) => x && SPK[x.kind]).map((x) => {
    const o = { kind: x.kind, title: String(x.title || '').slice(0, 200), details: String(x.details || ''), owner: who(x.owner), date: spDate(x.date), time: /^\d\d:\d\d$/.test(x.time || '') ? x.time : '', place: String(x.place || ''),
      amount: Number(x.amount) > 0 ? String(Number(x.amount)) : '', finType: x.finType === 'expense' ? 'expense' : 'income', category: LABELS.finCat[x.category] ? x.category : 'other', member: who(x.member), months: (x.months || []).map(spMonth).filter(Boolean).slice(0, 24),
      project: D.Projects.some((p) => p.id === x.projectId) ? x.projectId : '', taskId: openTasks().some((k) => k.id === x.taskId) ? x.taskId : '', ask: String(x.unsure || '') };
    const heard = [x.owner, x.member].filter((n) => n && !who(n)); if (heard.length) o.ask = [o.ask, t('sp_unknown', heard.join(', '))].filter(Boolean).join(' · ');
    if (o.kind === 'money' && !o.date) o.date = today();
    if (!spMay(o.kind)) { if (o.kind === 'money') o.no = o.off = true; else { o.kind = 'idea'; o.ask = t('sp_asidea'); } }
    if (spDup(o).length) o.off = true;
    return o;
  });
}
/* Nobody should stand waiting: every SPHEDGE another model is asked as well (three at most) and whichever answers first is
   used. After the limit it gives up: words are then sorted by the app itself (spLocal), a recording is kept with the reason. */
const SPHEDGE = 4000, SPLIMIT = 40000, SPTEXT = 14000;
function spAsk(body, act = 'aiFeed', gap = SPHEDGE) {
  return new Promise((ok, no) => {
    let open = 0, sent = 0, over = false, last = null; const timers = [], end = (f, x) => { if (over) return; over = true; timers.forEach(clearTimeout); f(x); };
    const ask = () => { if (over || sent > 2) return; const turn = sent++; open++; api(act, Object.assign({ turn }, body)).then((r) => end(ok, r), (e) => { last = e; open--; if (sent < 3) ask(); else if (!open) end(no, last); }); };
    ask(); timers.push(setTimeout(ask, gap), setTimeout(ask, gap * 2), setTimeout(() => end(no, new Error('ai_busy')), body.text ? SPTEXT : SPLIMIT));
  });
}
/* Sorting without any AI, for when Google does not answer: looks for the words people really use. Simple on purpose; whatever
   it cannot find stays empty and has to be chosen by hand. */
const SPNUM = { 'සීයක්': 100, 'දෙසීයක්': 200, 'තුන්සීයක්': 300, 'හාරසීයක්': 400, 'පන්සීයක්': 500, 'දාහක්': 1000, 'දහසක්': 1000, 'දෙදාහක්': 2000, 'දෙදහසක්': 2000, 'තුන්දාහක්': 3000, 'පන්දාහක්': 5000, 'දහදාහක්': 10000 };
const SPDAY = ['ඉරිදා', 'සඳුදා', 'අඟහරුවාදා', 'බදාදා', 'බ්‍රහස්පතින්දා', 'සිකුරාදා', 'සෙනසුරාදා'];
const spNorm = (w) => w.replace(/[\u200c\u200d.,!?]/g, '');
function spNear(a, b) { // the same, or one letter apart in a longer word
  if (a === b) return true; if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; } }
  return d + (a.length - i) + (b.length - j) <= 1;
}
function spLocal(text) {
  const iso = (d) => { const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }, now = new Date(today() + 'T12:00:00'), plus = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return iso(d); };
  const END = /^(ඕන|ඕනේ|ඕනෑ|ඕනි|දුන්නා|දුන්නේ|ගෙව්වා|ලැබුණා|ලැබුනා|ඉවරයි|වුණා|වුනා|උනා|කරමු|ගියා)$/, parts = []; let cur = [];
  text.split(/\s+/).filter(Boolean).forEach((w) => { cur.push(w); if (END.test(spNorm(w)) || /[.!?]$/.test(w)) { parts.push(cur); cur = []; } }); if (cur.length) { if (cur.length < 3 && parts.length) parts[parts.length - 1].push(...cur); else parts.push(cur); }
  return parts.map((ws) => {
    const n = ws.map(spNorm), s = n.join(' '), used = new Set(), has = (re) => re.test(s), x = { kind: 'task', title: '', months: [] };
    let hit = [], at = -1; n.forEach((w, i) => { if (hit.length) return; const f = (p) => spNorm(p.split(/\s+/)[0]), by = (g) => people().filter((p) => g(f(p))); let m = by((q) => q === w); if (!m.length) m = by((q) => q.length >= 4 && w.startsWith(q)); if (!m.length) m = by((q) => spNear(w, q)); if (m.length) { hit = m; at = i; } });
    if (hit.length) { used.add(at); const sur = hit.filter((p) => n[at + 1] && p.split(/\s+/).slice(1).some((q) => spNear(spNorm(q), n[at + 1]) || spNorm(q).slice(0, 3) === n[at + 1].slice(0, 3))); if (sur.length) { hit = sur; used.add(at + 1); } }
    const who = hit.length === 1 ? hit[0] : ''; if (hit.length > 1) x.unsure = hit.join(' / ') + ' – ' + t('sp_who');
    let sum = 0; n.forEach((w, i) => { const d = /^(\d[\d,]*)(ක්)?$/.exec(w.replace(/^රු/, '')); if (/^(රුපියල්|රු)$/.test(w)) used.add(i); if (SPNUM[w]) { sum += SPNUM[w]; used.add(i); } else if (d && (/^(රුපියල්|රු)$/.test(n[i - 1] || '') || /^රුපියල්/.test(n[i + 1] || '') || /^රු/.test(w))) { sum = Number(d[1].replace(/,/g, '')); used.add(i); } });
    n.forEach((w, i) => { const mi = MONTHS.si.findIndex((m) => spNorm(m) === w || (w.length > 4 && w.startsWith(spNorm(m)))); if (mi < 0) return; used.add(i);
      const best = [-1, 0, 1].map((y) => new Date(now.getFullYear() + y, mi, 15)).sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0], ym = iso(best).slice(0, 7), day = /^(\d{1,2})(වෙනිදා|වැනිදා|වෙනදා)?$/.exec(n[i + 1] || '');
      if (day && Number(day[1]) > 0 && Number(day[1]) < 32) { x.date = ym + '-' + day[1].padStart(2, '0'); used.add(i + 1); } else x.months.push(ym); if (/^(මාසෙට|මාසයට|මාසේ|මාසෙ|මාස)$/.test(n[i + 1] || '')) used.add(i + 1); });
    n.forEach((w, i) => { const k = { 'අද': 0, 'හෙට': 1, 'අනිද්දා': 2 }[w], di = SPDAY.findIndex((d) => spNear(spNorm(d), w) || spNear(spNorm(d).replace('ඳ', 'ද'), w)); if (k !== undefined) { x.date = plus(k); used.add(i); } else if (di >= 0) { x.date = plus(((di - now.getDay() + 7) % 7) || 7); used.add(i); } if (/^(ලබන|වෙනකොට|වෙද්දී|වෙනකන්|වෙනකම්|කලින්)$/.test(w)) used.add(i); });
    const rest = ws.filter((w, i) => !used.has(i) && !/^(ඕන|ඕනේ|ඕනෑ|ඕනි)$/.test(n[i])).join(' ').replace(/[.,]+$/, '');
    if (sum) { const out = has(/වියදම්|මිලදී|බිල|ගියා/); Object.assign(x, { kind: 'money', amount: x.months.length > 1 && !has(/ගානේ|බැගින්/) ? sum / x.months.length : sum, finType: out ? 'expense' : 'income', category: !out && x.months.length ? 'contributions' : 'other', member: out ? '' : who, title: out ? rest : t('sp_given'), date: today() }); if (out) x.months = []; if (!who && !out && !x.unsure) x.unsure = t('sp_nowho'); }
    else if (has(/ඉවරයි/)) { const sc = openTasks().map((k) => [k, k.title.split(/\s+/).map(spNorm).filter((q) => q.length > 2 && n.some((w) => w.slice(0, 4) === q.slice(0, 4))).length]).sort((a, b) => b[1] - a[1])[0]; Object.assign(x, { kind: 'done', title: rest, taskId: sc && sc[1] ? sc[0].id : '', unsure: t('sp_whichtask') }); }
    else if (has(/කතා කර|සාකච්ඡා|ඇජෙන්ඩා|agenda|න්.?යාය පත්/i)) Object.assign(x, { kind: 'topic', title: rest, details: rest.length < s.length ? ws.join(' ') : '' });
    else Object.assign(x, { owner: who, title: rest });
    if (x.kind !== 'money') x.months = [];
    return x;
  }).filter((x) => x.kind === 'money' || x.title).filter((x, i, l) => { // the same matter said again, straight after, is one topic
    if (!i || x.kind !== 'topic' || l[i - 1].kind !== 'topic' || !/^(ඒක|ඒ|ඒකත්|මේක)\s/.test(x.title)) return true; l[i - 1].details = [l[i - 1].details || l[i - 1].title, x.details || x.title].join('. '); return false; });
}
async function spRun(text) {
  const V = VN, job = V.job = {}, t0 = Date.now(); V.step = 'working'; V.err = ''; render();
  const tick = setInterval(() => { const el = document.getElementById('spSecs'); if (el) el.textContent = fmtSecs((Date.now() - t0) / 1000); }, 500);
  try {
    const r = await spAsk(text ? { text } : { base64: await toB64(V.blob), mime: 'audio/wav' });
    if (V.job !== job) return;
    V.heard = String(r.transcript || text || ''); V.items = spClean(r); V.unclear = (r.unclear || []).filter(Boolean); V.seen = false; V.local = false; V.check = false; V.step = 'result'; V.took = Math.round((Date.now() - t0) / 1000) + 's' + (r.model ? ' · ' + r.model : '');
  } catch (e) { if (V.job !== job) return; V.err = errMsg(e);
    const own = text && !V.items && !/^(auth|device|not_allowed)/.test(e.message || '') ? spClean({ items: spLocal(text) }) : [];
    if (own.length) { Object.assign(V, { heard: text, items: own, unclear: [], seen: false, check: false, local: true, took: 'app', step: 'result' }); return; } if (V.items) toast(V.err, 6000); V.step = V.items ? 'result' : 'ready'; } finally { clearInterval(tick); if (V.job === job && route().a === 'Speak') setTimeout(render, 0); }
}
/* Live words: the browser's own speech recognition writes Sinhala on the screen while the person talks, and only the
   text goes to Gemini. Where the browser cannot do it (or refuses Sinhala) the sound recorder is used instead. */
/* Apple devices (Safari, and every browser on an iPhone or iPad): no Sinhala dictation there. Asked for Sinhala it may write
   down English-sounding words, or nothing at all in the home-screen app, so the recorder is used from the start. */
const APPLE = /^Apple/.test(navigator.vendor || '');
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
/* A phone whose speech service gives no words is remembered for a week, so the person is not asked to say it again and again. */
let srOff = APPLE || Date.now() - Number(ls.get('hd_sr_bad') || 0) < 7 * 864e5;
function srBad(V) { spLiveEnd(V); srOff = true; ls.set('hd_sr_bad', String(Date.now())); V.step = 'idle'; toast(t('sp_switch'), 8000); vnStart(); }
/* Some phones repeat the whole sentence in every result instead of only the new words: keep the longer one, not both. */
function srText(list) { const parts = []; for (const r of list) { const s = r[0].transcript.trim(), n = parts.length; if (!s) continue; if (n && s.startsWith(parts[n - 1])) parts[n - 1] = s; else parts.push(s); } return parts.join(' '); }
/* Microphone refused: the steps for this very phone, not a hint about an address bar that may show nothing. */
function micPanel() {
  const own = navigator.standalone || matchMedia('(display-mode: standalone)').matches, k = IOS ? 'mi' : /Android/.test(navigator.userAgent) ? (own ? 'mw' : 'ma') : 'mp';
  openSheet([h('h3', null, t('mic_title')), h('ol', { class: 'rd-list' }, [1, 2, 3, 4].map((n) => k + '_' + n).filter((x) => I18N.si[x]).map((x) => h('li', null, t(x)))),
    h('button', { class: 'btn', style: 'margin-top:14px;width:100%', onclick: () => { closeSheet(); location.reload(); } }, t('mic_again'))]);
}
function spPaint(V) { const el = document.getElementById('spLive'), s = [V.said, V.now].filter(Boolean).join(' '); if (!el) return; el.textContent = s ? words(s) : t('sp_listening'); el.classList.toggle('empty', !s); el.scrollTop = el.scrollHeight; }
function spStart() {
  const V = VN; if (!SR || srOff) return vnStart();
  Object.assign(V, { said: '', now: '', text: '', err: '', blob: null, url: null, stopped: false, secs: 0 });
  const t0 = Date.now(); let heardAny = false, quick = 0, spoke = 0;
  const listen = () => {
    const at = Date.now(), r = V.sr = new SR(); r.lang = 'si-LK'; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
    r.onresult = (e) => { if (V.sr !== r) return; heardAny = true; V.now = srText(e.results); spPaint(V); };
    r.onspeechstart = () => { if (V.sr === r && !spoke) spoke = Date.now(); };
    r.onerror = (e) => { if (V.sr !== r) return; V.srErr = e.error; };
    r.onend = () => {
      if (V.sr !== r) return; V.said = [V.said, V.now].filter(Boolean).join(' '); V.now = ''; const er = V.srErr; V.srErr = '';
      if (!V.stopped && !heardAny && (['language-not-supported', 'service-not-allowed', 'network'].includes(er) || (CFG.demo && er))) { spLiveEnd(V); srOff = true; V.step = 'idle'; vnStart(); return; }
      if (!V.stopped && (er === 'not-allowed' || er === 'audio-capture')) { spLiveEnd(V); V.step = 'idle'; render(); if (er === 'audio-capture') toast(t('sp_nomic'), 8000); else micPanel(); return; }
      quick = Date.now() - at < 400 ? quick + 1 : 0;   // a browser that keeps closing at once is not asked for ever
      if (!V.stopped && quick < 4 && Date.now() - t0 < SPMAX * 1000) { try { listen(); return; } catch (e) { /* finish with what was heard */ } }
      spLiveDone(V);
    };
    r.start();
  };
  try { listen(); } catch (e) { srOff = true; return vnStart(); }
  V.step = 'live'; V.srTick = setInterval(() => { V.secs = (Date.now() - t0) / 1000; const el = document.getElementById('spTime'); if (el) el.textContent = fmtSecs(V.secs); if (V.secs >= SPMAX && !V.stopped) spStop(); else if (!V.stopped && !heardAny && (spoke ? Date.now() - spoke > 5000 : V.secs > 9)) srBad(V); }, 300); render(); spPaint(V);
}
function spLiveEnd(V) { clearInterval(V.srTick); clearTimeout(V.srWait); const r = V.sr; V.sr = null; if (r) try { r.abort(); } catch (e) { /* already closed */ } }
function spStop() { const V = VN; V.stopped = true; V.srWait = setTimeout(() => { V.said = [V.said, V.now].filter(Boolean).join(' '); V.now = ''; spLiveDone(V); }, 1500); try { V.sr.stop(); } catch (e) { spLiveDone(V); } }
function spLiveDone(V) {
  if (V.step !== 'live') return; spLiveEnd(V); V.text = V.said.trim();
  if (!V.text) { if (V.secs > 2) { srBad(V); return; } V.step = 'idle'; render(); toast(t('sp_nothing'), 6000); return; }
  VN = V; spRun(V.text);
}
/* What still has to be filled in before a card can be stored. */
function spMissing(x) {
  if (x.kind === 'done') return x.taskId ? [] : ['taskId'];
  if (x.kind === 'money') return [!(Number(x.amount) > 0) && 'amount', !x.date && 'date', spIsFee(x) && !x.member && 'member', spIsFee(x) && !x.months.length && 'months'].filter(Boolean);
  if (x.kind === 'meeting') return [!x.title.trim() && 'title', !x.date && 'date'].filter(Boolean);
  if (x.kind === 'decision') return [!x.title.trim() && 'title', !x.details.trim() && 'details', !x.where && 'where', x.where === 'all' && !x.step && 'step', inner(x.where) && !(x.replyBy >= today()) && 'replyBy'].filter(Boolean);
  if (x.kind === 'topic') return [!x.title.trim() && 'title', !x.where && 'where', !(x.replyBy >= today()) && 'replyBy'].filter(Boolean);
  if (x.kind === 'task') return [!x.title.trim() && 'title', !x.owner && 'owner', !x.date && 'date'].filter(Boolean);
  return x.title.trim() ? [] : ['title'];
}
async function spStore(x) {
  const put = async (sheet, item) => { const r = await api('save', { sheet, item }); RECENT[sheet + '|' + r.id] = { sheet, obj: r, at: Date.now() }; upsert(sheet, r); return '#/' + sheet + '/' + r.id; };
  if (x.kind === 'task') return put('Tasks', { title: x.title.trim(), details: withProject(x.details, x.project), owner: x.owner, dueDate: x.date, status: 'todo', priority: 'normal' });
  if (x.kind === 'done') return put('Tasks', Object.assign({}, findItem('Tasks', x.taskId), { status: 'done' }));
  if (x.kind === 'topic') return put('Topics', { title: x.title.trim(), details: withProject(x.details, x.project), raisedBy: me(), status: 'open', date: today(), room: x.room, where: x.where, whereDate: x.whereDate, replyBy: x.replyBy });
  if (x.kind === 'decision') {   // a decision belongs to the officers or the assembly: from anywhere else it is kept as a topic
    const o = { title: x.title.trim(), raisedBy: me(), date: today(), where: x.where, whereDate: x.whereDate };
    if (x.where === 'sabha') return put('Topics', Object.assign(o, { details: withProject('', x.project), decision: x.details.trim(), status: 'decided', decisionDate: x.whereDate || today() }));
    if (x.where !== 'all') return put('Topics', Object.assign(o, { details: withProject(x.details, x.project), status: 'open', room: roomFor(x.where), replyBy: x.replyBy }));
    if (!x.tid) x.tid = (await put('Topics', Object.assign(o, { details: withProject('', x.project), status: 'open', replyBy: today() }))).split('/').pop();
    const r = await api('resolveTopic', { id: x.tid, step: x.step, text: x.details.trim() }); RECENT['Topics|' + r.id] = { sheet: 'Topics', obj: r, at: Date.now() }; upsert('Topics', r); return '#/Topics/' + r.id;
  }
  if (x.kind === 'meeting') return put('Meetings', { title: x.title.trim(), date: x.date, time: x.time, place: x.place, agenda: x.details });
  if (x.kind === 'idea') { await put('Ideas', { title: x.title.trim(), details: x.details, category: 'social', status: 'new', proposedBy: me(), date: today(), estCost: x.amount }); return '#/Ideas'; }
  if (spIsFee(x)) { const l = await api('savePayments', { member: x.member, months: x.months, amount: Number(x.amount), date: x.date, receipt: '' }); l.forEach((r) => { RECENT['Finance|' + r.id] = { sheet: 'Finance', obj: r, at: Date.now() }; upsert('Finance', r); }); return '#/Finance/' + l[0].id; }
  if (x.finType === 'expense') { const p = x.project && (D.Projects || []).find((q) => q.id === x.project || keyOf(q.id) === x.project), r = await api('spend', { o: 'add', title: x.title.trim() || t('qa_out'), amount: Number(x.amount), payee: x.member || '', projectId: p ? p.id : '', note: x.date ? t('date') + ': ' + prettyDate(x.date) : '' }); D.Spend = D.Spend || []; upsert('Spend', r.row); return '#/Spend/' + r.row.id; }   // spoken or typed, it is asked for first
  return put('Finance', { type: x.finType, amount: Number(x.amount), date: x.date, category: x.category, description: x.title.trim(), member: x.member, forMonth: '', receipt: '' });
}
async function spSave() {
  const V = VN, todo = V.items.filter((x) => !x.off && !x.link);
  if (HIDE && !V.seen && todo.some((x) => x.kind === 'money')) { reveal(() => { V.seen = true; render(); }); return; }
  V.check = true; const bad = todo.find((x) => spMissing(x).length);
  if (bad) { render(); toast(t('required')); const el = document.querySelector('.sp-card [aria-invalid=true]'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } return; }
  V.saving = true; render();
  // one at a time, each marked as it is stored: after a lost connection, pressing save again sends only the rest
  try { for (const x of todo) x.link = await spStore(x); V.step = 'saved'; buzz(); } catch (e) { toast(errMsg(e), 6000); }
  V.saving = false; render();
}
/* The card in plain words, so one look is enough: who, how much, for when. */
function spSay(x) {
  const pr = (D.Projects.find((p) => p.id === x.project) || {}).title, day = x.date && prettyDate(x.date);
  if (x.kind === 'done') return [(findItem('Tasks', x.taskId) || {}).title, t('sp_isdone')];
  if (x.kind === 'money') { const sum = HIDE && !VN.seen ? MASK : money(x.amount); return spIsFee(x) ? [x.member + ' – ' + sum, x.months.map(monthName).join(', ') + (x.months.length > 1 ? ' · ' + t('sp_each') : '')] : [(x.member ? x.member + ' – ' : '') + sum, [L('finType', x.finType), x.title, day].filter(Boolean).join(' · ')]; }
  if (x.kind === 'task') return [x.title, [x.owner || t('sp_noowner'), day || t('sp_nodate'), pr].filter(Boolean).join(' · ')];
  if (x.kind === 'meeting') return [x.title, [day, x.time, x.place].filter(Boolean).join(' · ')];
  return [x.title, [x.details, pr].filter(Boolean).join(' · ')];
}
function spCard(x, i) {
  if (x.open === undefined) x.open = !!(x.ask || spMissing(x).length);   // something to answer: open; otherwise just the plain words
  if (VN.check && !x.off && spMissing(x).length) x.open = true;
  const V = VN, miss = V.check && !x.off ? spMissing(x) : [], id = (k) => 'sp' + i + '_' + k;
  const wrap = (k, label, el, wide) => { el.id = id(k); if (miss.includes(k)) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', id(k) + '_e'); }
    return h('div', { class: 'field' + (wide ? ' wide' : '') }, h('label', { for: el.id }, label), el, miss.includes(k) ? h('div', { class: 'err', id: id(k) + '_e' }, t('field_need')) : null); };
  const inp = (k, label, type, wide) => wrap(k, label, h('input', { type, value: x[k], inputmode: type === 'number' ? 'decimal' : null, oninput: (e) => { x[k] = e.target.value; }, onchange: k === 'date' ? render : null }), wide);
  const area = (k, label) => { const el = h('textarea', { rows: '2', oninput: (e) => { x[k] = e.target.value; } }); el.value = x[k]; return wrap(k, label, el, true); };
  const sel = (k, label, list, wide) => { const el = h('select', { onchange: (e) => { x[k] = e.target.value; render(); } }, list.map(([v, l]) => h('option', { value: v }, l))); el.value = x[k]; return wrap(k, label, el, wide); };
  const names = [['', '—']].concat(people().map((n) => [n, n])), proj = () => sel('project', t('project'), [['', '—']].concat(D.Projects.map((p) => [p.id, p.title])), true);
  const whereF = () => [sel('where', t('wh_q') + ' *', whereList().filter((o) => x.kind !== 'decision' || o[0] !== 'none'), true), x.where && x.where !== 'none' ? inp('whereDate', t('wh_date'), 'date', true) : null];
  const dayF = () => [inp('replyBy', t('tp_replyby') + ' *', 'date', true), h('div', { class: 'wide' }, dayPick((v) => { x.replyBy = v; render(); }))];
  const roomF = () => { if (x.asked !== x.where) { x.asked = x.where; x.room = roomFor(x.where) || x.room; x.whereDate = x.whereDate || today(); } if (!x.room) x.room = ROOMS().r1 ? 'r1' : 'all';
    return x.where ? [ROOMS().r1 ? sel('room', t('tp_room'), roomList(), true) : null, h('div', { class: 'meta wide' }, seenBy(x.room))] : null; };
  const f = { task: () => [inp('title', t('task'), 'text', true), sel('owner', t('owner'), names), inp('date', t('due'), 'date'), x.details ? area('details', t('details')) : null, proj()],
    done: () => [sel('taskId', t('task'), [['', '—']].concat(openTasks().map((k) => [k.id, k.title + (k.owner ? ' – ' + k.owner : '')])), true)],
    money: () => [sel('finType', t('type'), opts('finType')), HIDE && !V.seen ? h('div', { class: 'field' }, h('label', null, t('amount')), h('button', { class: 'btn', type: 'button', onclick: () => reveal(() => { V.seen = true; render(); }) }, I('eye'), MASK)) : inp('amount', t('amount') + (spIsFee(x) && x.months.length > 1 ? ' · ' + t('sp_each') : ''), 'number'),
      sel('category', t('category'), opts('finCat')), inp('date', t('date'), 'date'), sel('member', t('member'), names, true),
      spIsFee(x) ? h('div', { class: 'field wide' }, h('label', null, t('for_month')), h('div', { class: 'sp-months', id: id('months') }, x.months.map((m, j) => h('button', { type: 'button', class: 'pill-btn', 'aria-label': t('delete') + ': ' + monthName(m), onclick: () => { x.months.splice(j, 1); render(); } }, monthName(m), I('x'))),
        h('input', { type: 'month', 'aria-label': t('for_month'), 'aria-invalid': miss.includes('months') ? 'true' : null, onchange: (e) => { const m = spMonth(e.target.value); if (m && !x.months.includes(m)) { x.months.push(m); x.months.sort(); } render(); } })), miss.includes('months') ? h('div', { class: 'err' }, t('field_need')) : null) : HIDE && !V.seen ? null : inp('title', t('description'), 'text', true)],
    topic: () => [inp('title', t('topic'), 'text', true), area('details', t('details')), whereF(), roomF(), dayF(), proj()],
    decision: () => [inp('title', t('topic'), 'text', true), area('details', t('decision')), whereF(), x.where === 'all' ? sel('step', t('rs_q'), [['', '— ' + t('wh_pick') + ' —'], ['sabha', t('rs_big')], ['decide', t('rs_small')]], true) : inner(x.where) ? h('p', { class: 'sp-ask' }, I('info'), t('wh_nodec', seenBy(roomFor(x.where)))) : null, inner(x.where) ? dayF() : null, proj()],
    meeting: () => [inp('title', t('title'), 'text', true), inp('date', t('date'), 'date'), inp('time', t('time'), 'time'), inp('place', t('place'), 'text', true), area('details', t('agenda'))],
    idea: () => [inp('title', t('title'), 'text', true), area('details', t('details'))] }[x.kind];
  const twin = (x.kind === 'topic' || x.kind === 'decision') && !x.off && !x.link ? alike(x.title) : null, dup = spDup(x), kindSel = h('select', { 'aria-label': t('sp_where'), onchange: (e) => { x.kind = e.target.value; if (x.kind === 'money' && !x.date) x.date = today(); render(); } }, Object.keys(SPK).filter(spMay).map((k) => h('option', { value: k }, t(SPK[k][1])))); kindSel.value = x.kind;
  return h('section', { class: 'block panel sp-card' + (x.off ? ' off' : ''), 'aria-label': t(SPK[x.kind][1]) },
    h('div', { class: 'sp-head' }, h('span', { class: 'medal' }, I(x.link ? 'check' : SPK[x.kind][0])), x.link ? h('b', null, t(SPK[x.kind][1]) + ' · ' + t('sp_in')) : x.open && !x.off ? kindSel : h('b', null, t(SPK[x.kind][1])),
      x.link || x.no ? null : h('button', { class: x.off ? 'pill-btn' : 'iconbtn', type: 'button', 'aria-label': x.off ? null : t('sp_leave'), title: x.off ? null : t('sp_leave'), onclick: () => { x.off = !x.off; render(); } }, x.off ? t('sp_include') : I('x'))),
    x.open && !x.off && !x.link ? null : h('div', { class: 'sp-say' }, h('b', null, words(spSay(x)[0] || '')), h('span', null, words(spSay(x)[1] || ''))),
    dup.length ? h('p', { class: 'sp-ask' }, I('alert'), t('sp_dup', dup.map(monthName).join(', '))) : null,
    twin ? alikeNote(twin) : null, x.kind === 'idea' && !x.off && !x.link && alikeIdea(x.title) ? ideaNote(alikeIdea(x.title), () => { x.off = true; render(); }) : null,
    x.no ? h('p', { class: 'sp-ask' }, I('info'), noRight('Finance')) : null, x.ask && !x.off && !x.link ? h('p', { class: 'sp-ask' }, I('info'), words(x.ask)) : null,
    x.off || x.link ? null : x.open ? h('div', { class: 'sp-fields' }, f()) : h('button', { class: 'linkbtn sp-edit', type: 'button', onclick: () => { x.open = true; render(); } }, I('edit'), t('sp_edit')));
}
/* One microphone page, two results: put it into the app, or write it up as text to copy. */
function micTabs(cur) { return tabs([['Speak', t('sp_put')], ['Voice', t('sp_sum')]], cur, (v) => go('#/' + v)); }
function viewSpeak() {
  const V = vnUse('feed'), head = [h('div', { class: 'pagehead' }, h('h1', null, t('speak'))), V.step === 'idle' ? micTabs('Speak') : null];
  const again = () => { if (V.url) URL.revokeObjectURL(V.url); Object.assign(V, { url: null, blob: null, items: null, err: '', heard: '', text: '', check: false, local: false, step: 'idle' }); render(); };
  const page = (...k) => h('div', { class: 'sp-page', style: 'max-width:760px' }, head, ...k);
  if (!D.settings.aiOn) return page(stateBox('small', 'mic', t('ai_off')));
  if (V.step === 'working') return page(V.text && !V.items ? h('div', { class: 'sp-live done' }, words(V.text)) : null, h('div', { class: 'block', role: 'status', style: 'text-align:center;padding:30px 0' }, h('div', { class: 'ai-orb' }, I('mic')), h('div', { style: 'margin-top:14px;font-weight:600' }, t('sp_working')), h('div', { class: 'meta', id: 'spSecs', 'aria-hidden': 'true' }, '00:00'), h('button', { class: 'btn ghost', style: 'margin-top:16px', onclick: () => { V.job = null; V.step = V.items ? 'result' : V.blob || V.text ? 'ready' : 'idle'; render(); } }, t('cancel'))));
  if (V.step === 'saved') { const l = V.items.filter((x) => x.link);
    return page(stateBox('small', 'check', t('sp_saved', l.length), t('sp_saved_d'), t('sp_again'), again), l.map((x) => item(words(x.kind === 'done' ? (findItem('Tasks', x.taskId) || {}).title : [x.member, x.title].filter(Boolean).join(' · ')) || t(SPK[x.kind][1]), t(SPK[x.kind][1]), () => go(x.link)))); }
  if (V.step === 'result') {
    const n = V.items.filter((x) => !x.off && !x.link).length, ta = h('textarea', { class: 'ai-ta', id: 'spHeard', style: 'min-height:96px', oninput: (e) => { V.heard = e.target.value; } }); ta.value = HIDE && !V.seen ? words(V.heard) : V.heard; ta.readOnly = HIDE && !V.seen;
    setTimeout(() => { if (ta.isConnected) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 220) + 'px'; } }, 0);
    // cards first, then the button, then the words: nobody can press yes without passing every card
    return page(CFG.demo ? h('p', { class: 'sp-ask' }, I('info'), t('sp_demo')) : null, V.local ? h('p', { class: 'sp-ask', role: 'status' }, I('info'), t('sp_local')) : null,
      V.items.length ? h('h2', { class: 'sec', style: 'margin-top:0' }, t('sp_check')) : stateBox('small', 'mic', t('sp_none'), t('sp_none_d')),
      V.items.map(spCard),
      V.unclear.length ? h('p', { class: 'sp-ask' }, I('info'), t('sp_unclear') + ': ' + words(V.unclear.join(' · '))) : null,
      h('div', { class: 'actions sp-actions' }, V.items.length ? h('button', { class: 'btn primary', disabled: !n || V.saving, onclick: spSave }, I('check'), V.saving ? t('loading') : t(n > 1 ? 'sp_ok' : 'sp_ok1')) : null, h('button', { class: 'btn', disabled: V.saving, onclick: again }, I('mic'), t('sp_again'))),
      h('div', { class: 'block sp-heard' }, h('label', { for: 'spHeard', class: 'meta' }, t('sp_heard')), ta, CFG.test && V.took ? h('p', { class: 'meta' }, V.took) : null, h('button', { class: 'linkbtn', disabled: ta.readOnly || V.saving || V.items.some((x) => x.link), onclick: () => { if (V.heard.trim()) spRun(V.heard.trim()); } }, I('refresh'), t('sp_resort'))));
  }
  const eg = () => [h('h2', { class: 'sec' }, t('sp_eg')), h('ul', { class: 'rd-list' }, ['sp_e1', 'sp_e2', 'sp_e3', 'sp_e4'].map((k) => h('li', null, t(k)))), h('p', { class: 'meta', style: 'margin-top:16px' }, t(srOff || !SR ? 'sp_private_rec' : 'sp_private'))], pcEg = () => (PCM > 1 ? eg() : null);
  if (V.step === 'live') return page(h('div', { class: 'vstage rec' }, h('div', { class: 'sp-live empty', id: 'spLive', role: 'log', 'aria-live': 'polite', lang: 'si' }, t('sp_listening')),
    h('div', { class: 'vmic-wrap' }, h('div', { class: 'vring' }), h('button', { class: 'vmic on', onclick: spStop, 'aria-label': t('sp_stop') }, h('span', { class: 'vstop' }))), h('div', { class: 'vtime', id: 'spTime' }, fmtSecs(V.secs)), h('div', { class: 'vhint' }, t('sp_stop')),
    h('div', { class: 'vctl', style: 'grid-template-columns:1fr' }, h('button', { class: 'btn ghost', onclick: () => { spLiveEnd(V); again(); } }, t('cancel')))), pcEg());
  if (V.step === 'rec') return page(h('div', { class: 'vstage rec' },
    h('div', { class: 'vmic-wrap' }, h('div', { class: 'vring', id: 'vnRing' }), h('button', { class: 'vmic on', onclick: vnStop, 'aria-label': t('sp_stop') }, h('span', { class: 'vstop' }))),
    h('div', { class: 'vtime', id: 'vnTime' }, fmtSecs(V.secs)), h('div', { class: 'vn-wave' }, Array.from({ length: 24 }, () => h('i'))), h('div', { class: 'vhint' }, t('sp_stop')), h('div', { class: 'vhint' }, t('sp_after')),
    h('div', { class: 'vctl', style: 'grid-template-columns:1fr' }, h('button', { class: 'btn ghost', onclick: vnCancel }, t('cancel')))), pcEg());
  if (V.step === 'ready' && V.text) { const ta = h('textarea', { class: 'ai-ta', id: 'spText', style: 'min-height:120px', 'aria-label': t('sp_heard'), oninput: (e) => { V.text = e.target.value; } }); ta.value = V.text;
    return page(V.err ? h('p', { class: 'sp-ask', role: 'alert' }, I('alert'), V.err) : null, h('div', { class: 'block' }, ta), h('button', { class: 'btn primary', style: 'width:100%', onclick: () => { if (V.text.trim()) spRun(V.text.trim()); } }, I('refresh'), t('sp_retry')), h('button', { class: 'btn', style: 'width:100%;margin-top:8px', onclick: again }, I('mic'), t('sp_again'))); }
  if (V.step === 'ready') return page(h('div', { class: 'vstage' }, h('div', { class: 'vhint', style: 'margin-bottom:14px' }, t('sp_kept')), V.err ? h('p', { class: 'sp-ask', role: 'alert' }, I('alert'), V.err) : null, V.url ? h('audio', { controls: true, src: V.url, style: 'width:100%;margin-bottom:12px' }) : null,
    h('button', { class: 'btn gold', style: 'width:100%', onclick: () => spRun() }, I('refresh'), t('sp_retry')), h('button', { class: 'btn ghost', style: 'width:100%;margin-top:8px', onclick: again }, t('vn_redo'))));
  return page(h('div', { class: 'vstage' }, h('div', { class: 'vmic-wrap' }, h('div', { class: 'vring' }), h('button', { class: 'vmic', onclick: spStart, 'aria-label': t('sp_tap') }, I('mic'))), h('div', { class: 'vtitle' }, t('sp_tap')), h('div', { class: 'vhint' }, t('sp_help'))),
    eg());
}
/* Leaving the page while it is listening turns the microphone off. */
window.addEventListener('hashchange', () => { const V = VNS.feed; if (V && route().a !== 'Speak') { if (V.step === 'rec') { VN = V; vnCancel(); } else if (V.step === 'live') { spLiveEnd(V); V.step = 'idle'; } } });

if (CFG.demo) Object.assign(window, { __spLocal: spLocal, __people: people });   // sample-data preview only, for the tests
const VMAX = 15 * 60;
async function vnStart() {
  const V = vnInit(); V.chunks = []; V.secs = 0; V.result = null; V.text = ''; V.blob = null; if (V.url) { URL.revokeObjectURL(V.url); V.url = null; }
  const RATE = 16000;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; V.ctx = new AC(); V.peak = 0;   // made inside the tap: an iPhone keeps it silent otherwise
    V.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    if (V.ctx.state !== 'running') await Promise.race([V.ctx.resume(), new Promise((r) => setTimeout(r, 1500))]);
    V.ctx.onstatechange = () => { if (V.step === 'rec' && V.ctx.state !== 'running' && V.ctx.state !== 'closed') V.ctx.resume().catch(() => {}); };   // after a phone call
    const src = V.ctx.createMediaStreamSource(V.stream), proc = V.ctx.createScriptProcessor(4096, 1, 1), ratio = V.ctx.sampleRate / RATE;
    proc.onaudioprocess = (e) => {
      if (V.paused) return;
      const x = e.inputBuffer.getChannelData(0), out = new Float32Array(Math.floor(x.length / ratio)); let sum = 0;
      for (let i = 0; i < out.length; i++) { const a = Math.floor(i * ratio), b = Math.min(x.length, Math.floor((i + 1) * ratio)); let s = 0; for (let j = a; j < b; j++) s += x[j]; out[i] = s / Math.max(1, b - a); sum += out[i] * out[i]; }
      V.chunks.push(out); V.peak = Math.max(V.peak, sum / Math.max(1, out.length)); V.level = Math.min(1, Math.sqrt(sum / Math.max(1, out.length)) * 6);
    };
    src.connect(proc); proc.connect(V.ctx.destination); V.proc = proc; V.sim = false;
  } catch (e) {
    try { V.ctx && V.ctx.close(); } catch (x) { /* never opened */ }
    if (!CFG.demo) { V.step = 'idle'; render(); if (e && e.name === 'NotFoundError') toast(t('sp_nomic'), 8000); else if (e && e.name === 'NotReadableError') toast(t('sp_micbusy'), 8000); else micPanel(); return; }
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
  if (V.secs >= (V.kind === 'feed' ? SPMAX : VMAX)) { vnStop(); return; }
  V.raf = requestAnimationFrame(vnTick);
}
const fmtSecs = (s) => { s = Math.floor(s); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
function vnPause() { const V = VN; if (V.paused) { V.paused = false; V.t0 = Date.now(); } else { V.acc += (Date.now() - V.t0) / 1000; V.paused = true; } render(); vnTick(); }
function vnStop() {
  const V = VN; cancelAnimationFrame(V.raf);
  if (!V.paused) V.acc += (Date.now() - V.t0) / 1000; V.secs = V.acc;
  try { V.proc && V.proc.disconnect(); V.ctx && V.ctx.close(); V.stream && V.stream.getTracks().forEach((tr) => tr.stop()); } catch (e) {}
  if (V.secs < 1.5) { V.step = 'idle'; toast(t('vn_too_short')); render(); return; }
  if (!V.sim && !(V.peak > 1e-7)) { V.step = 'idle'; V.chunks = []; toast(t('sp_silent'), 9000); render(); return; }   // a silent recording is never sent
  V.blob = V.sim ? wavEncode([new Float32Array(16000)], 16000) : wavEncode(V.chunks, 16000); V.chunks = [];
  V.url = URL.createObjectURL(V.blob); V.name = 'voice-note-' + today() + '.wav'; V.step = 'ready'; if (V.kind === 'feed') { spRun(); return; } render();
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
  const V = vnUse('note');
  const head = [h('div', { class: 'pagehead' }, h('h1', null, t('speak'))), V.step === 'idle' ? micTabs('Voice') : null];
  if (!D.settings.aiOn) return h('div', null, head, stateBox('small', 'mic', t('ai_off')));
  const opts = h('div', { class: 'block vopts' },
    h('div', { class: 'vrow' }, h('label', null, t('vn_mode')), h('div', { class: 'vchips' }, vnChip('mode', 'decisions', t('vn_m_dec')), vnChip('mode', 'summary', t('vn_m_sum')), vnChip('mode', 'transcript', t('vn_m_tr')))),
    h('div', { class: 'vrow' }, h('label', null, t('vn_speak')), h('div', { class: 'vchips' }, vnChip('speechLang', 'si', 'සිංහල'), vnChip('speechLang', 'en', 'English'), vnChip('speechLang', 'mix', t('vn_mix')))),
    h('div', { class: 'vrow' }, h('label', null, t('vn_out')), h('div', { class: 'vchips' }, vnChip('outLang', 'si', 'සිංහල'), vnChip('outLang', 'en', 'English'))));
  if (V.step === 'working') return h('div', null, head, h('div', { class: 'block', style: 'text-align:center;padding:30px 0' }, h('div', { class: 'ai-orb' }, I('mic')), h('div', { id: 'aiMsg', style: 'margin-top:14px;font-weight:600;color:var(--ink)' }, V.progress < 100 ? t('ai_uploading', V.progress) : t('vn_working')), h('div', { class: 'prog' }, h('i', { id: 'aiBar', style: 'width:' + V.progress + '%' }))));
  if (V.step === 'result') {
    const ta = h('textarea', { class: 'ai-ta vresult', value: V.text, oninput: (e) => { V.text = e.target.value; } });
    const r = V.result, dcs = canDo('Topics') ? r.decisions : [], canSave = dcs.length || r.tasks.length;
    const copyBtn = h('button', { class: 'btn gold vcopy', onclick: async () => { const ok = await copyText(V.text); copyBtn.replaceChildren(I(ok ? 'check' : 'info'), ' ' + (ok ? t('vn_copied') : t('vn_copy_fail'))); toast(ok ? t('vn_copied') : t('vn_copy_fail')); setTimeout(() => copyBtn.replaceChildren(I('copy'), ' ' + t('vn_copy')), 2200); } }, I('copy'), ' ' + t('vn_copy'));
    return h('div', null, head, opts,
      h('div', { class: 'block' }, h('h4', null, h('span', null, I('spark', 'h4i'), r.title || t('vn_result')), h('span', { class: 'meta' }, t('vn_editable'))), ta,
        h('div', { class: 'vactions' }, copyBtn,
          h('a', { class: 'btn ghost', href: 'https://wa.me/?text=' + encodeURIComponent(V.text), target: '_blank', rel: 'noopener' }, I('share'), ' WhatsApp'),
          navigator.share ? h('button', { class: 'btn ghost', onclick: () => navigator.share({ text: V.text }).catch(() => {}) }, I('share'), ' ' + t('vn_share')) : null)),
      canSave ? h('div', { class: 'block' }, h('h4', null, t('vn_save_title')), h('div', { class: 'meta', style: 'margin:-4px 0 10px;font-size:12.5px' }, t('vn_save_d', dcs.length, r.tasks.length)),
        dcs.length && !V.saved ? vnWhere(V) : null,
        h('button', { class: 'btn primary', style: 'width:100%', disabled: !!V.saved, onclick: async (e) => { if (dcs.length && (!V.sw || !(V.sd >= today()))) { toast(t('dy_need2')); return; } const btn = e.currentTarget; btn.disabled = true;
          try { for (const d of dcs) upsert('Topics', await api('save', { sheet: 'Topics', item: { title: d.title || d.decision.slice(0, 60), details: d.decision, status: 'open', raisedBy: me(), date: today(), room: ROOMS().r1 ? 'r1' : 'all', where: V.sw, whereDate: today(), replyBy: V.sd } }));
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
      h('div', { class: 'vready' }, h('span', { class: 'avatar', style: 'background:var(--soft);color:var(--bronze);border-color:transparent' }, I('mic')), h('div', { class: 'grow' }, h('b', null, V.file ? V.file.name : t('vn_recorded')), h('small', null, V.file ? (V.file.size / 1048576).toFixed(1) + 'MB' : fmtSecs(V.secs)))),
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
  const g = feeGrid(F.feeScope), pct = g.expected ? Math.round((g.received / g.expected) * 100) : 0, payers = feeGrid('payers').people.length, all = feeGrid('all').people.length;
  const head = h('div', { class: 'pagehead' }, h('div', null, h('small', { class: 'over' }, g.months.length ? monthName(g.months[0]) + ' – ' + monthName(g.months[g.months.length - 1]) : ''), h('h1', null, t('fees_s'))),
    h('div', { class: 'ph-actions' }, g.people.length ? reportBtn('fees') : null, canDo('Finance') ? h('button', { class: 'pill-btn main', onclick: () => payForm('') }, I('plus'), t('record_s')) : null));
  if (HIDE) return h('div', null, head, stateBox('', 'eye', t('hidden_t'), t('hidden_d'), t('show_amounts'), toggleHide));
  const cols = g.months.slice().reverse();
  const th = h('tr', null, h('th', { class: 'fname', scope: 'col' }, t('member')), cols.map((mo) => h('th', { scope: 'col' }, monShort(mo), h('small', null, mo.slice(0, 4)))), h('th', { scope: 'col' }, t('total')));
  const rows = g.people.map((n) => h('tr', null, h('td', { class: 'fname' }, h('button', { onclick: () => payForm(n) }, n)),
    cols.map((mo) => { const p = g.paid(n, mo); return h('td', { class: 'fcell' + (p ? ' paid' : '') }, h('button', { 'aria-label': n + ', ' + monthName(mo) + ': ' + t(p ? 'fee_yes' : 'fee_no'), onclick: () => p ? paymentInfo(p) : payForm(n, [mo]) }, p ? I('check') : '—')); }),
    h('td', { class: 'fsum' }, g.count(n) + '/' + g.months.length)));
  const foot = h('tr', { class: 'ftot' }, h('td', { class: 'fname' }, t('total')), cols.map((mo) => h('td', null, g.people.filter((n) => g.paid(n, mo)).length)), h('td', { class: 'fsum' }, g.totalCount));
  return h('div', null, head,
    ledger(t('fee_received'), cash(g.received), { side: h('div', { style: 'text-align:right' }, h('small', null, t('f_payers')), h('div', { class: 'frac' }, payers + ' / ' + all)),
      foot: VOLUNTARY ? t('vol_months') + ' · ' + g.totalCount : [t('expected') + ' · ' + cash(g.expected) + ' · ' + t('outstanding') + ' · ' + cash(g.expected - g.received), h('div', { class: 'meter' }, h('i', { style: 'width:' + pct + '%' })), t('rate_pct') + ' · ' + pct + '%'] }),
    h('h2', { class: 'sec' }, t('monthly_records')),
    chips('feeScope', [['payers', t('f_payers'), payers], ['all', t('f_all'), all]]),
    h('p', { class: 'meta', style: 'margin-bottom:10px' }, t('fee_key')),
    g.people.length ? h('div', { class: 'ftable-wrap', tabindex: '0', role: 'region', 'aria-label': t('monthly_records') }, h('table', { class: 'ftable' }, h('thead', null, th), h('tbody', null, rows, foot))) : emptyBox(),
    h('p', { class: 'meta', style: 'margin-top:14px;max-width:80ch' }, t('fees_note')));
}
/** money comes in, or it is to be spent: nothing is spent without being agreed to (10.3.1) */
function moneyAdd() {
  const run = (fn) => () => { closeSheet(); setTimeout(fn, 60); };
  openSheet([h('h3', null, t('money_t')), h('div', { class: 'qa-grid' }, qaRow('wallet', t('qa_in'), t('qa_in_d'), run(() => payForm(''))), qaRow('file', t('qa_out'), t('qa_out_d'), run(() => exForm())))], 'bottom');
}
const qaRow = (icon, label, sub, fn) => h('button', { type: 'button', onclick: fn }, h('b', { class: 'ic' }, I(icon)), h('span', null, label, h('small', null, sub)), I('chev'));
function payForm(member, preset) {
  if (!canDo('Finance')) return toast(noRight('Finance'), 5000);
  const g = feeGrid('all'), sel = new Set(preset || []);
  const who = h('input', { list: 'fee_people', value: member || '', placeholder: t('member') });
  const amt = h('input', { type: 'number', value: g.rate, inputmode: 'decimal' }), date = h('input', { type: 'date', value: today() }), rec = h('input', { type: 'text' });
  const box = h('div', { class: 'mchips' });
  const draw = () => box.replaceChildren(...g.months.slice().reverse().map((mo) => { const done = who.value && g.paid(who.value, mo);
    return h('button', { type: 'button', class: 'mchip' + (sel.has(mo) ? ' on' : '') + (done ? ' done' : ''), disabled: !!done, onclick: () => { sel.has(mo) ? sel.delete(mo) : sel.add(mo); draw(); } }, monthName(mo)); }));
  who.addEventListener('input', draw); draw();
  const saveBtn = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
    if (!who.value.trim() || !sel.size) { toast(t('required')); return; }
    if (!people().includes(who.value.trim())) { toast(t('nd_list')); who.focus(); return; } if (!(Number(amt.value) > 0)) { toast(t('nd_amount')); amt.focus(); return; } if (!date.value || date.value > today()) { toast(t('nd_future')); date.focus(); return; }
    saveBtn.disabled = true;
    try { const rows = await api('savePayments', { member: who.value.trim(), months: [...sel].sort(), amount: amt.value, date: date.value, receipt: rec.value }); rows.forEach((r) => upsert('Finance', r)); closeSheet(); render(); toast(t('payment_saved')); if (rows.length) tlNote(rows.map((r) => findItem('Finance', r.id) || r)); }
    catch (e) { toast(errMsg(e)); saveBtn.disabled = false; }
  } }, t('save'));
  openSheet([h('h3', null, t('qa_in')), member ? null : h('button', { type: 'button', class: 'btn', style: 'width:100%;margin-bottom:16px', onclick: () => { closeSheet(); setTimeout(() => openForm('Finance', { date: today(), type: 'income', category: 'donations' }), 60); } }, t('in_other')), h('datalist', { id: 'fee_people' }, people().map((p) => h('option', { value: p }))),
    h('div', { class: 'field' }, h('label', null, t('member') + ' *'), who),
    h('div', { class: 'field' }, h('label', null, t('months_to_pay') + ' *'), box),
    h('div', { class: 'two' }, h('div', { class: 'field' }, h('label', null, t('amount_per_month')), amt), h('div', { class: 'field' }, h('label', null, t('paid_on')), date)),
    h('div', { class: 'field' }, h('label', null, t('receipt')), rec),
    h('div', { class: 'actions' }, h('button', { class: 'btn ghost', type: 'button', onclick: closeSheet }, t('cancel')), saveBtn)]);
}
function paymentInfo(p) {
  openSheet([h('h3', null, p.member), h('div', { class: 'kv', style: 'margin-top:0' }, [[t('for_month'), monthName(p.forMonth)], [t('amount'), cash(p.amount)], [tlOld(p) ? t('my_old') : t('paid_on'), tlOld(p) ? t('my_old_v') : prettyDate(p.date)], [t('receipt'), fNo(p) || '—'], [t('created_by'), p.recordedBy || '—']].map(([k, v]) => h('div', null, h('small', null, k), h('b', null, v)))),
    h('div', { class: 'actions' }, canDo('Finance') ? h('button', { class: 'btn danger', onclick: () => remove('Finance', p.id) }, t('undo_payment')) : null, h('button', { class: 'btn ghost', onclick: closeSheet }, t('cancel')))]);
}
function feeHistory(name) {
  if (!canDo('Finance')) return name === me() ? h('div', { class: 'block' }, dkBtn(t('my_t'), 'user', () => go('#/Mine'))) : null;   // who paid what is for the treasurer and the admin
  const l = feePayments().filter((f) => f.member === name).sort((a, b) => b.forMonth.localeCompare(a.forMonth));
  return h('div', { class: 'block' }, h('h4', null, t('fee_history'), canDo('Finance') ? h('button', { class: 'linkbtn', onclick: () => payForm(name) }, '+ ' + t('record_s')) : null),
    l.length ? [h('div', { class: 'mchips' }, l.map((f) => h('span', { class: 'mchip done' }, monthName(f.forMonth)))), h('div', { class: 'meta', style: 'margin-top:8px' }, t('total_paid') + ': ' + cash(l.reduce((s, f) => s + Number(f.amount || 0), 0)))] : h('div', { class: 'meta' }, t('empty')));
}

/* ------------------------------------------------------------------ settings */
function viewSettings() {
  const email = h('input', { type: 'email', value: (D.me && D.me.email) || '', placeholder: 'name@gmail.com', readonly: !(D.me && D.me.admin), title: D.me && D.me.admin ? '' : t('email_locked_h') }), phone = h('input', { type: 'tel', value: (D.me && D.me.phone) || '' });
  return h('div', { style: 'max-width:760px' }, h('div', { class: 'pagehead' }, h('h1', null, t('settings'))),
    h('div', { class: 'block' }, h('h4', null, t('language')), langSwitch(true)),
    h('div', { class: 'block' }, h('h4', null, t('appearance')), tabs([['day', t('th_day')], ['night', t('th_night')], ['system', t('th_system')]], themePref(), setTheme)),
    sizeBlock(), PCM ? null : h('div', { class: 'block' }, h('h4', null, t('sv_t')), h('div', { class: 'meta' }, t(simple() ? 'sv_d1' : 'sv_d0')), viewSwitch()), h('div', { class: 'block' }, h('h4', null, t('gd_t')), h('button', { type: 'button', class: 'btn ghost', style: 'width:100%', onclick: tour }, I('info'), ' ' + t('gd_again'))),
    pushBlock(), trashBlock(),
    D.settings.backup ? h('div', { class: 'block' }, h('h4', null, t('bk_t')), h('div', { class: 'meta' }, D.settings.backup === '-' ? t('bk_none') : t('bk_last', prettyDate(D.settings.backup)) + (Date.parse(D.today) - Date.parse(D.settings.backup) > 2 * 864e5 ? ' ⚠ ' + t('bk_old') : ' ✓')), h('div', { class: 'meta', style: 'margin-top:4px' }, t('bk_d'))) : null,
    h('div', { class: 'block' }, h('h4', null, 'AI'), h('div', { class: 'meta' }, D.settings.aiOn ? 'Gemini ✓' : t('ai_off'))),
    h('div', { class: 'block' }, h('h4', null, t('profile')), h('div', { class: 'meta', style: 'margin:-4px 0 10px' }, t('profile_help')),
      h('div', { class: 'field' }, h('label', null, t('email')), email, D.me && D.me.admin ? null : h('div', { class: 'meta', style: 'margin-top:4px;font-size:12.5px' }, t('email_locked_h'))), h('div', { class: 'field' }, h('label', null, t('phone')), phone),
      h('button', { class: 'btn primary', style: 'width:100%', onclick: async () => { try { D.me = await api('setProfile', D.me && D.me.admin ? { email: email.value, phone: phone.value } : { phone: phone.value }); cache(); toast(t('saved')); } catch (e) { toast(errMsg(e)); } } }, t('save'))),
    canInstall() ? h('div', { class: 'block' }, h('h4', null, t('install')), h('div', { class: 'meta', style: 'margin-bottom:10px' }, t('install_help')), h('button', { class: 'btn gold', style: 'width:100%', onclick: installSheet }, I('download'), ' ' + t('install'))) : null,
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
  return h('div', null, pageHead(t('devices'), null, null, h('button', { class: 'pill-btn', onclick: () => loadDevices(true) }, I('refresh'), t('refresh'))),
    h('div', { class: 'dv-intro' }, h('div', { class: 'meta', style: 'line-height:1.7' }, admin ? t('dv_intro_admin') : t('dv_intro'))),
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
  const nNew = apps.filter((a) => a.status === 'new').length, tabsEl = tabs([['apps', t('rq_apps'), nNew || null], ['skills', t('rq_skills'), skills.length], ['links', t('rq_links')]], seg, (v) => { F.reqSeg = v; render(); });
  let body;
  if (seg === 'skills') body = skills.length ? [h('div', { class: 'meta', style: 'margin-bottom:8px' }, t('rq_skills_d')), Object.keys(bySkill).sort((a, b) => bySkill[b].length - bySkill[a].length).map((s) => h('div', { class: 'block', style: 'margin-bottom:8px' }, h('h4', null, s, ' ', h('span', { class: 'meta' }, bySkill[s].length)), h('div', { class: 'meta', style: 'color:var(--ink);line-height:1.8' }, bySkill[s].map((k) => k.name + ((k.availability || []).length ? ' (' + k.availability.join(', ') + ')' : '')).join(' · ')))) ,
    skills.some((k) => k.note) ? h('div', { class: 'block' }, h('h4', null, t('notes')), skills.filter((k) => k.note).map((k) => h('div', { class: 'meta', style: 'color:var(--ink);margin:4px 0' }, h('b', null, k.name + ': '), k.note))) : null] : h('div', { class: 'state' }, h('div', { class: 'ic' }, I('users')), h('h3', null, t('rq_skills_empty')), h('p', null, t('rq_skills_empty_d')));
  else if (seg === 'links') body = [
    h('div', { class: 'block', style: 'margin-bottom:10px' }, h('h4', null, t('rq_mpage')), h('div', { class: 'meta', style: 'line-height:1.7' }, t('rq_mpage_d')), share(membersPageUrl(), t('su_share_wa'), t('rq_mpage_msg'))),
    h('div', { class: 'block' }, h('h4', null, t('rq_join')), h('div', { class: 'meta', style: 'line-height:1.7' }, t('rq_join_d')), share(joinUrl(), t('rq_share'), t('rq_join_msg')))];
  else body = apps.length ? h('div', { class: 'su-list' }, apps.map((a) => { const st = APP_ST[a.status] || APP_ST.new;
    return h('div', { class: 'su-row', 'data-id': a.id, style: 'cursor:pointer' + (a.status === 'rejected' ? ';opacity:.55' : ''), onclick: () => pcOpen('Requests', a, () => appSheet(a)) }, h('span', { class: 'avatar', style: 'width:36px;height:36px;font-size:13px' }, initials(a.nameEn || a.name)),
      h('div', { class: 'grow' }, h('div', { class: 't' }, a.name), h('div', { class: 'meta' }, h('span', { class: 'badge ' + st[0] }, t(st[1])), ' ', [a.area, (a.interests || []).slice(0, 2).join(', '), ago(a.at)].filter(Boolean).join(' · '))), I('chev')); }))
    : h('div', { class: 'state' }, h('div', { class: 'ic' }, I('inbox')), h('h3', null, t('rq_apps_empty')), h('p', null, t('rq_apps_empty_d')));
  return h('div', null, pageHead(t('requests')), tabsEl, body);
}

/* ------------------------------------------------------------------ v1.7 event sign-ups (beach clean) */
const EVENT_ID = 'beach2027';
function signupUrl() { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'beach.html'; }
function signupList() {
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
  return [h('div', { class: 'su-hero' }, h('div', { class: 'tiles', style: 'margin-top:0' }, h('div', null, h('b', null, on.length), h('span', null, t('su_families'))), h('div', null, h('b', null, people), h('span', null, t('su_people_total'))), h('div', null, h('b', null, kids), h('span', null, t('su_children'))))),
    today() <= EVENT_DAY ? h('div', { class: 'block' }, h('div', { class: 'meta', style: 'line-height:1.7;margin-bottom:10px' }, t('su_how')),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
        h('a', { class: 'pill-btn main', href: 'https://wa.me/?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener' }, I('send'), ' ' + t('su_share_wa')),
        h('button', { class: 'pill-btn ghostish', onclick: async () => { if (await copyText(signupUrl())) toast(t('j_copied'), 3000); } }, I('copy'), ' ' + t('su_copy')),
        h('a', { class: 'pill-btn ghostish', href: signupUrl(), target: '_blank', rel: 'noopener' }, I('globe'), ' ' + t('su_open')))) : null,
    h('div', { class: 'toolbar' }, today() <= EVENT_DAY ? dkBtn(t('bd_remind'), 'bell', bdRemindSheet, 'wide') : null, dkBtn(t('bd_sheet'), 'print', bdSheetPaper), on.length ? dkBtn('Excel', 'download', () => exportXlsx(xl)) : null),
    on.length ? h('div', { class: 'su-list' }, on.map(card)) : h('div', { class: 'state' }, h('div', { class: 'ic' }, I('flag')), h('h3', null, t('su_empty_t')), h('p', null, t('su_empty_d'))),
    off.length ? [h('h2', { class: 'sec' }, t('su_cancelled'), h('span', { class: 'meta' }, off.length)), h('div', { class: 'su-list' }, off.map(card))] : null];
}
/* ============================== the day of the beach clean (v2.8): who came, teams, bags, the report ==============================
   Like the meeting: everything is kept here first and sent in small steps, because the signal on a beach is poor. */
const BKEY = 'hd_day', EVENT_DAY = '2027-01-22'; let BD = null;
function dayFix_(d) { d = d && typeof d === 'object' ? d : {}; ['in', 'tick', 'g'].forEach(function (k) { if (!d[k] || typeof d[k] !== 'object') d[k] = {}; }); ['walk', 'bags', 'teams'].forEach(function (k) { if (!Array.isArray(d[k])) d[k] = []; }); return d; }
function dayStep_(d, s) {
  const id = function (v) { return String(v || '').replace(/[^\w-]/g, '').slice(0, 24); }, num = function (v, max) { return Math.max(0, Math.min(max, Math.round((Number(v) || 0) * 10) / 10)); }, k = id(s.i);
  if (s.o === 'in' && k) { if (s.on) { const o = d.in[k]; d.in[k] = { n: Math.max(1, num(s.n, 40)), c: num(s.c, 40), t: (o && o.t) || clip_(s.t, 5) }; } else delete d.in[k]; }
  else if (s.o === 'walk' && k) { let o = d.walk.filter(function (x) { return x.i === k; })[0]; if (!o) { if (d.walk.length >= 150 || !clip_(s.name, 80)) return; o = { i: k, t: clip_(s.t, 5) }; d.walk.push(o); } o.name = clip_(s.name, 80) || o.name; o.n = Math.max(1, num(s.n, 40)); o.c = num(s.c, 40); }
  else if (s.o === 'walkdel') { d.walk = d.walk.filter(function (x) { return x.i !== k; }); delete d.g[k]; }
  else if (s.o === 'bag' && k) { if (d.bags.length < 400 && !d.bags.some(function (x) { return x.i === k; })) d.bags.push({ i: k, k: ['p', 'o', 's'].indexOf(s.k) >= 0 ? s.k : 'p', kg: num(s.kg, 200), t: clip_(s.t, 5) }); }
  else if (s.o === 'bagdel') d.bags = d.bags.filter(function (x) { return x.i !== k; });
  else if (s.o === 'tick' && k) { if (s.on) { if (!d.tick[k]) d.tick[k] = clip_(s.t, 5) || '1'; } else delete d.tick[k]; }
  else if (s.o === 'teams') { d.teams = (Array.isArray(s.l) ? s.l : []).slice(0, 30).map(function (x) { return { i: id(x.i), l: clip_(x.l, 80) }; }); d.g = {}; Object.keys(s.g || {}).slice(0, 500).forEach(function (p) { d.g[id(p)] = id(s.g[p]); }); }
  else if (s.o === 'team' && k) { if (d.teams.some(function (x) { return x.i === s.g; })) d.g[k] = s.g; }
  else if (s.o === 'lead') d.teams.forEach(function (x) { if (x.i === k) x.l = clip_(s.l, 80); });
  else if (s.o === 'set') { if (['place', 'map', 'note', 'done'].indexOf(s.k) >= 0) d[s.k] = clip_(s.v, 1500); }
  else if (s.o === 'reset') ['in', 'tick', 'g', 'walk', 'bags', 'teams', 'done'].forEach(function (x) { delete d[x]; dayFix_(d); });
}
function bdKeep() { ls.set(BKEY, JSON.stringify({ d: BD.d, q: BD.q })); }
function bdOpen() { if (!BD) { let c = {}; try { c = JSON.parse(ls.get(BKEY) || '{}') || {}; } catch (e) { c = {}; } BD = { d: dayFix_(c.d || (D.Days || {})[EVENT_ID] || {}), q: c.q || [], tab: '', find: '', kind: 'p' }; bdSync(); } }
function bdDo(...l) { l.forEach((s) => { dayStep_(BD.d, s); BD.q.push(s); }); bdKeep(); bdSay(); clearTimeout(BD.timer); BD.timer = setTimeout(bdSync, 1200); }
async function bdSync() {
  const k = BD; if (!k || k.busy) return k && k.busy; clearTimeout(k.timer);
  return k.busy = (async () => {
    const sent = k.q.slice(0, 300), n = sent.length;
    try { const d = dayFix_(await api('day', { event: EVENT_ID, ops: sent })), was = JSON.stringify(k.d); k.q = k.q.slice(n); k.q.forEach((s) => dayStep_(d, s)); k.d = d; k.err = ''; if (BD === k) { D.Days = Object.assign({}, D.Days, { [EVENT_ID]: d }); bdKeep(); if (JSON.stringify(d) !== was && !bdTyping()) bdDraw(); else bdSay(); } }
    catch (e) { k.err = /^(Failed to fetch|Load failed|slow_net)$/.test(e.message) || /NetworkError/i.test(e.message) ? 'net' : errMsg(e); if (BD === k) bdSay(); } finally { k.busy = null; }
    if (BD !== k) return; clearTimeout(k.timer);
    if (k.err === 'net') k.timer = setTimeout(bdSync, 8000); else if (!k.err && k.q.length) k.timer = setTimeout(bdSync, 600); else if (!k.err && route().a === 'Signups' && k.tab === 'day') k.timer = setTimeout(() => (document.hidden ? 0 : bdSync()), 20000);
  })();
}
window.addEventListener('online', () => { if (BD && BD.q.length) bdSync(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && BD && route().a === 'Signups') bdSync(); });
const bdTyping = () => { const a = document.activeElement; return !!sheetEl || !!(a && a.closest && a.closest('.bday') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
const bdState = () => (BD.err === 'net' ? ['wait', t('dk_off')] : BD.err ? ['bad', BD.err] : BD.q.length ? ['wait', t('dk_saving')] : ['ok', t('dk_saved')]);
function bdSay() { const el = document.getElementById('bdState'); if (el) { const [c, s] = bdState(); el.className = 'dk-state ' + c; el.textContent = s; } }

/* everyone in one list: those who signed up, then those who came without signing up */
function bdPeople() {
  const l = (D.Signups || []).filter((x) => x.event === EVENT_ID), d = BD.d;
  return l.filter((x) => x.status !== 'cancelled' || d.in[x.id]).sort((a, b) => a.name.localeCompare(b.name)).map((x) => { const o = d.in[x.id]; return { i: x.id, name: x.name, phone: x.phone, note: x.note, n: o ? o.n : Number(x.people) || 1, c: o ? o.c : Number(x.children) || 0, on: !!o, t: o && o.t, g: d.g[x.id] }; })
    .concat(d.walk.map((x) => ({ i: x.i, name: x.name, n: x.n, c: x.c, on: true, t: x.t, g: d.g[x.i], walk: true })));
}
const bdSum = () => { const p = bdPeople(), a = p.filter((x) => x.on), s = (l, k) => l.reduce((n, x) => n + (Number(x[k]) || 0), 0), b = BD.d.bags, kg = Math.round(s(b, 'kg') * 10) / 10; return { fam: a.length, n: s(a, 'n'), c: s(a, 'c'), all: (D.Signups || []).filter((x) => x.event === EVENT_ID && x.status !== 'cancelled').reduce((n, x) => n + (Number(x.people) || 1), 0), bags: b.length, kg, p: b.filter((x) => x.k === 'p').length, o: b.filter((x) => x.k === 'o').length, s: b.filter((x) => x.k === 's').length }; };
const bdCost = () => D.Finance.filter((f) => f.type === 'expense' && /වෙරළ|beach/i.test(f.description || '')).reduce((a, f) => a + (Number(f.amount) || 0), 0);
/** teams of about six; a family is never split, and the largest families are placed first */
function bdSplit() {
  const p = bdPeople(), here = p.filter((x) => x.on), l = (here.length ? here : p).slice().sort((a, b) => b.n - a.n), tot = l.reduce((a, x) => a + x.n, 0), k = Math.max(1, Math.round(tot / 6)), T = Array.from({ length: k }, () => ({ i: dkId(), n: 0, l: '' })), g = {}, off = new Set((D.users || []).map((u) => u.name));
  l.forEach((x) => { const m = T.reduce((a, b) => (b.n < a.n ? b : a)); m.n += x.n; g[x.i] = m.i; if (!m.l && off.has(x.name)) m.l = x.name; }); return { o: 'teams', l: T.map((x) => ({ i: x.i, l: x.l })), g };
}
const BD_TICKS = ['brief', 'before', 'after', 'group', 'gave'];

let bdBox = null;
function bdDraw() { if (bdBox && bdBox.isConnected && route().a === 'Signups') { bdFill(); tieLabels(bdBox); } }
function viewSignups() { bdOpen(); bdBox = h('div', { class: 'bday' }); bdFill(); return h('div', { class: 'desk' }, pageHead(t('bd_title')), bdBox); }
function bdFill() {
  const tab = BD.tab || (BD.d.done ? 'rep' : today() >= EVENT_DAY ? 'day' : 'list'), [c, s] = bdState(); BD.tab = tab;
  bdBox.replaceChildren(...[h('div', { class: 'dk-head' }, h('div', { class: 'meta' }, t('su_when')), h('div', { id: 'bdState', class: 'dk-state ' + c, role: 'status' }, s)),
    tabs([['list', '1. ' + t('bd_1')], ['day', '2. ' + t('bd_2')], ['rep', '3. ' + t('bd_3')]], tab, (v) => { BD.tab = v; bdDraw(); if (v === 'day') bdSync(); }), { list: signupList, day: bdDay, rep: bdRep }[tab]()].flat(Infinity).filter(Boolean)); pcCols(bdBox, { list: '.su-list, .state', day: 'h2.sec ~ h2.sec', rep: '.block' }[tab], tab === 'rep' ? '.toolbar' : '');
}
/* ---------- the day itself ---------- */
function bdDay() {
  const S = bdSum(), d = BD.d, big = h('div', { class: 'bd-big' }), say = () => { const x = bdSum(); big.replaceChildren(h('b', null, x.n), h('span', null, t('bd_came', x.all), x.c ? h('small', null, t('su_children_n', x.c)) : null)); };
  const list = h('div'), draw = () => {
    const q = BD.find.trim().toLowerCase(), l = bdPeople().filter((x) => !q || (x.name + ' ' + (x.phone || '')).toLowerCase().includes(q));
    list.replaceChildren(...(l.length ? l.map((x) => h('div', { class: 'bd-p' + (x.on ? ' on' : '') }, h('button', { type: 'button', class: 'bd-t', 'aria-pressed': String(x.on), onclick: () => (x.walk ? bdWalk(x) : (bdDo({ o: 'in', i: x.i, on: !x.on, n: x.n, c: x.c, t: nowHM() }, ...(!x.on && d.teams.length && !BD.d.g[x.i] ? [{ o: 'team', i: x.i, g: bdSmall() }] : [])), draw(), say())) }, h('i', null, x.on ? '✓' : ''), h('span', null, x.name, h('small', null, [t('su_people_n', x.n), x.c ? t('su_children_n', x.c) : '', x.walk ? t('bd_walk_s') : ''].filter(Boolean).join(' · ')))),
      x.on && !x.walk ? h('span', { class: 'bd-n' }, h('button', { type: 'button', 'aria-label': t('bd_less') + ': ' + x.name, disabled: x.n <= 1, onclick: () => { bdDo({ o: 'in', i: x.i, on: true, n: x.n - 1, c: Math.min(x.c, x.n - 1) }); draw(); say(); } }, '−'), h('b', null, x.n), h('button', { type: 'button', 'aria-label': t('bd_more') + ': ' + x.name, onclick: () => { bdDo({ o: 'in', i: x.i, on: true, n: x.n + 1, c: x.c }); draw(); say(); } }, '+')) : null)) : [emptyBox(q ? null : t('su_empty_t'))])); };
  draw(); say();
  const tick = (k) => h('button', { type: 'button', class: 'mchip' + (d.tick[k] ? ' done' : ''), 'aria-pressed': String(!!d.tick[k]), onclick: () => { bdDo({ o: 'tick', i: k, on: !BD.d.tick[k], t: nowHM() }); bdDraw(); } }, (d.tick[k] ? '✓ ' : '') + t('bd_k_' + k));
  return [today() < EVENT_DAY ? h('div', { class: 'dk-gaps' }, t('bd_try'), S.n || S.bags || d.teams.length || Object.keys(d.tick).length ? h('div', null, h('button', { type: 'button', class: 'linkbtn', onclick: (e) => { const b = e.currentTarget; if (!b._sure) { b._sure = 1; toast(t('confirm_delete')); return; } bdDo({ o: 'reset' }); bdSync(); bdDraw(); } }, I('x'), t('bd_reset'))) : null) : null,
    big, h('div', { class: 'bd-ticks' }, BD_TICKS.map(tick)),
    h('h2', { class: 'sec' }, t('dk_at_t')), h('input', { class: 'searchbox', type: 'search', 'aria-label': t('search'), placeholder: t('bd_find'), value: BD.find, oninput: (e) => { BD.find = e.target.value; draw(); } }), list, dkBtn(t('bd_walk'), 'plus', () => bdWalk(null)),
    h('h2', { class: 'sec' }, t('bd_teams')), bdTeams(d), h('h2', { class: 'sec' }, t('bd_bags'), S.bags ? h('span', { class: 'meta' }, t('bd_bags_n', S.bags, S.kg)) : null), bdBags(d)];
}
const bdSmall = () => { const n = {}; BD.d.teams.forEach((x) => { n[x.i] = 0; }); bdPeople().forEach((x) => { if (x.on && x.g in n) n[x.g] += x.n; }); return Object.keys(n).sort((a, b) => n[a] - n[b])[0]; };
function bdWalk(x) {
  const nm = h('input', { id: 'bd_nm', type: 'text', maxlength: '80', value: x ? x.name : '' }), n = h('input', { id: 'bd_n', type: 'number', min: '1', max: '40', inputmode: 'numeric', value: x ? x.n : 1 }), c = h('input', { id: 'bd_c', type: 'number', min: '0', max: '40', inputmode: 'numeric', value: x ? x.c : 0 });
  bdSheet(t('bd_walk'), [dkField(t('name') + ' *', nm), h('div', { class: 'two' }, dkField(t('su_people'), n), dkField(t('su_children'), c))], () => { if (!nm.value.trim()) { nm.focus(); return t('field_need'); } const i = x ? x.i : dkId(); bdDo({ o: 'walk', i, name: nm.value, n: n.value, c: Math.min(Number(c.value) || 0, Number(n.value) || 1), t: nowHM() }, ...(!x && BD.d.teams.length ? [{ o: 'team', i, g: bdSmall() }] : [])); }, x ? () => bdDo({ o: 'walkdel', i: x.i }) : null);
}
function bdSheet(title, f, save, del) {
  const er = h('div', { class: 'err', role: 'alert' });
  openSheet([h('h3', null, title), h('form', { onsubmit: (e) => { e.preventDefault(); const bad = save(); if (bad) { er.textContent = bad; return; } closeSheet(); bdDraw(); } }, f, er, h('div', { class: 'actions' }, del ? h('button', { type: 'button', class: 'btn danger', onclick: () => { del(); closeSheet(); bdDraw(); } }, t('delete')) : null, h('button', { type: 'submit', class: 'btn primary' }, t('save'))))]);
}
const bdTeamText = () => { const p = bdPeople(); return ['🌊 *වෙරළ පිරිසිදු කිරීම: කණ්ඩායම්*'].concat(BD.d.teams.map((x, i) => { const l = p.filter((y) => y.g === x.i); return '\n*කණ්ඩායම ' + (i + 1) + '* (' + l.reduce((a, y) => a + y.n, 0) + ' දෙනයි)' + (x.l ? '\nනායක: ' + x.l : '') + '\n' + l.map((y) => '• ' + y.name + (y.n > 1 ? ' (' + y.n + ')' : '')).join('\n'); })).join('\n'); };
function bdTeams(d) {
  const p = bdPeople(), go2 = () => { bdDo(bdSplit()); bdDraw(); }; if (!d.teams.length) return [h('div', { class: 'meta', style: 'margin-bottom:10px' }, t('bd_split_d')), dkBtn(t('bd_split'), 'users', go2, 'gold')];
  return [d.teams.map((x, i) => { const l = p.filter((y) => y.g === x.i), s = h('select', { id: 'bd_l' + i, 'aria-label': t('bd_lead') + ' ' + (i + 1), onchange: (e) => bdDo({ o: 'lead', i: x.i, l: e.target.value }) }, h('option', { value: '' }, '— ' + t('bd_lead') + ' —'), [...new Set(l.map((y) => y.name).concat(x.l ? [x.l] : []))].map((n) => h('option', { value: n }, n))); s.value = x.l;
    return h('div', { class: 'bd-team' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, t('bd_team', i + 1)), h('span', { class: 'meta' }, t('su_people_n', l.reduce((a, y) => a + y.n, 0)))), h('div', { class: 'meta', style: 'margin:4px 0 10px' }, l.map((y) => y.name + (y.n > 1 ? ' (' + y.n + ')' : '')).join(', ') || '–'), s); }),
    h('div', { class: 'two' }, h('a', { class: 'btn', href: 'https://wa.me/?text=' + encodeURIComponent(bdTeamText()), target: '_blank', rel: 'noopener' }, I('share'), ' WhatsApp'), dkBtn(t('bd_again'), 'refresh', (e) => { const b = e.currentTarget; if (!b._sure) { b._sure = 1; toast(t('bd_again_q'), 5000); return; } go2(); }))];
}
function bdBags(d) {
  const kg = h('input', { type: 'number', id: 'bd_kg', min: '0', max: '200', step: '0.1', inputmode: 'decimal', placeholder: 'kg' }), kinds = h('div', { class: 'mchips', role: 'group', 'aria-label': t('bd_kind') }), dk = () => kinds.replaceChildren(...['p', 'o', 's'].map((k) => h('button', { type: 'button', class: 'mchip' + (BD.kind === k ? ' on' : ''), 'aria-pressed': String(BD.kind === k), onclick: () => { BD.kind = k; dk(); } }, t('bd_b_' + k)))); dk();
  const add = (e) => { e.preventDefault(); bdDo({ o: 'bag', i: dkId(), k: BD.kind, kg: String(kg.value).replace(',', '.'), t: nowHM() }); bdDraw(); const n = document.getElementById('bd_kg'); if (n) n.focus({ preventScroll: true }); };
  return [h('form', { class: 'bd-bag', onsubmit: add }, kinds, h('div', { class: 'row', style: 'align-items:end;margin-top:10px' }, h('div', { class: 'grow' }, dkField(t('bd_kg'), kg)), h('button', { type: 'submit', class: 'btn primary', style: 'width:auto;margin-bottom:14px' }, I('plus'), ' ' + t('bd_bag_add')))),
    d.bags.length ? h('div', { class: 'bd-bags' }, d.bags.slice().reverse().map((x, i) => h('button', { type: 'button', class: 'mchip', 'aria-label': t('delete') + ' ' + (d.bags.length - i), onclick: (e) => { const b = e.currentTarget; if (!b._sure) { b._sure = 1; toast(t('confirm_delete')); return; } bdDo({ o: 'bagdel', i: x.i }); bdDraw(); } }, (d.bags.length - i) + '. ' + t('bd_b_' + x.k) + (x.kg ? ' · ' + x.kg + ' kg' : '')))) : null];
}
/* ---------- after it ---------- */
const bdPost = () => { const S = bdSum(); return ['🌊 අද අපි වැල්ලවත්ත වෙරළ පිරිසිදු කළා.', '', 'හෙට දැක්ම පදනමේ පළමු ප්‍රජා සේවා ව්‍යාපෘතිය අද (2027 ජනවාරි 22) සාර්ථකව අවසන් වුණා.', '', '👥 සහභාගී වූ පිරිස: ' + S.n + (S.c ? ' (ළමුන් ' + S.c + ')' : ''), S.bags ? '🗑️ එකතු කළ බෑග්: ' + S.bags : '', S.kg ? '⚖️ මුළු බර: කිලෝග්‍රෑම් ' + S.kg : '', '', 'උදෑසනම පවුලේ අයද සමඟ පැමිණ එක් වූ සියලු දෙනාට අපගේ හෘදයාංගම ස්තූතිය. 🙏', '', 'හෙට දැක්ම පදනම'].filter((x, i, a) => x || a[i - 1]).join('\n'); };
function bdRep() {
  const S = bdSum(), d = BD.d, cost = bdCost(), no = dkArea('bd_note', d.note, 4); no.addEventListener('input', () => { const l = BD.q[BD.q.length - 1]; if (l && !BD.busy && l.o === 'set' && l.k === 'note') BD.q.pop(); bdDo({ o: 'set', k: 'note', v: no.value }); }); no.placeholder = t('bd_note_ph');
  const left = [S.n ? '' : t('bd_g_in'), S.bags ? '' : t('bd_g_bags'), filesOf(EVENT_ID).some((f) => /^image\//.test(f.mime)) ? '' : t('bd_g_photo'), cost ? '' : t('bd_g_cost')].filter(Boolean), box = (a, b) => h('div', null, h('b', null, a), h('span', null, b));
  return [today() >= EVENT_DAY && left.length ? h('div', { class: 'dk-gaps' }, h('b', null, t('dk_gaps')), h('ul', null, left.map((x) => h('li', null, x)))) : null,
    h('div', { class: 'su-hero' }, h('div', { class: 'tiles', style: 'margin-top:0' }, box(S.n, t('bd_t_n')), box(S.bags, t('bd_t_b')), box(S.kg, t('bd_t_kg')))),
    dkField(t('bd_note'), no), filesBlock('Days', EVENT_ID), h('div', { class: 'meta', style: 'margin:-6px 0 14px' }, t('bd_kids')),
    h('div', { class: 'toolbar' }, dkBtn(t('bd_pdf'), 'print', () => reveal(bdPaper), 'primary wide'), h('a', { class: 'btn wide', href: 'https://wa.me/?text=' + encodeURIComponent(bdPost()), target: '_blank', rel: 'noopener' }, I('share'), ' ' + t('bd_thanks')), dkBtn(t('bd_fb'), 'copy', async () => toast(t((await copyText(bdPost())) ? 'dk_copied' : 'error')), 'wide'),
      today() >= EVENT_DAY ? dkBtn(t(d.done ? 'bd_done_on' : 'bd_done'), 'check', () => { bdDo({ o: 'set', k: 'done', v: d.done ? '' : today() }); bdDraw(); toast(t(d.done ? 'saved' : 'bd_done_d'), 6000); }, 'gold wide') : null)];
}
async function bdPaper() {
  const S = bdSum(), d = BD.d, p = bdPeople().filter((x) => x.on), pics = filesOf(EVENT_ID).filter((f) => /^image\//.test(f.mime)).slice(0, 6), g = h('div', { class: 'bd-pics' }), team = (i) => { const k = d.teams.findIndex((x) => x.i === i); return k < 0 ? '' : String(k + 1); }, cost = bdCost();
  const wait = Promise.all(pics.map((f) => fileBlob(f, true).then((u) => new Promise((r) => { const im = h('img', { alt: '' }); im.onload = im.onerror = r; im.src = u; g.append(im); })).catch(() => {})));
  paperOf('වෙරළ පිරිසිදු කිරීමේ ව්‍යාපෘති වාර්තාව', [
    table(['විස්තරය', ''], [['ව්‍යාපෘතිය', 'වැල්ලවත්ත වෙරළ පිරිසිදු කිරීම'], ['දිනය සහ වේලාව', '2027 ජනවාරි 22 (සිකුරාදා, දුරුතු පොහොය) · පෙ.ව. 6.30 – 9.30'], ['ස්ථානය', 'වැල්ලවත්ත වෙරළ තීරය' + (d.place ? ' (රැස් වූ ස්ථානය: ' + d.place + ')' : '')], ['සහභාගී වූ පිරිස', S.n + (S.c ? ' (ළමුන් ' + S.c + ')' : '')], ['එකතු කළ බෑග්', S.bags + ' (ප්ලාස්ටික් ' + S.p + ', වෙනත් ' + S.o + ', තියුණු ද්‍රව්‍ය ' + S.s + ')'], ['මුළු බර', 'කිලෝග්‍රෑම් ' + S.kg], ['වියදම', cost ? money(cost) : 'සටහන් වී නැත'], ['අපද්‍රව්‍ය භාර දීම', d.tick.gave ? 'කොළඹ මහ නගර සභා වාහනයට භාර දෙන ලදී' + (d.tick.gave.length > 2 ? ' (' + siClock(d.tick.gave) + ')' : '') : 'සටහන් වී නැත']]),
    d.note ? [h('h3', null, 'සටහන්'), h('div', { class: 'pre' }, d.note)] : null,
    h('h3', null, 'සහභාගී වූ අය'), table(['', 'නම', 'පිරිස', 'ළමුන්', 'කණ්ඩායම'], p.map((x, i) => [String(i + 1), x.name, String(x.n), x.c ? String(x.c) : '', team(x.g)]).concat([['', 'එකතුව', String(S.n), String(S.c), '']]), { totalLast: true }), pics.length ? [h('h3', null, 'ඡායාරූප'), g] : null], true); await wait;
}
/** the attendance sheet to take along on paper, in case the phones fail */
function bdSheetPaper() { const l = bdPeople().filter((x) => !x.walk); paperOf('වෙරළ පිරිසිදු කිරීම: පැමිණීමේ ලේඛනය · 2027 ජනවාරි 22', [table(['', 'නම', 'පිරිස', 'ආපු ගණන', 'අත්සන'], l.map((x, i) => [String(i + 1), x.name, String(x.n), '', '']).concat(Array.from({ length: 15 }, (_, i) => [String(l.length + i + 1), ' ', '', '', ''])))], false); }
/** plain = on ordinary paper: outside the society the emblem may be used only after registration (constitution 2.2) */
function paperOf(title, body, sig, plain) {   // without a title: a letter, nothing above it
  const nm = (r) => ((D.users || []).find((u) => u.role === r) || {}).name || '', wrap = h('div', { class: 'report-wrap' }, h('div', { class: 'report-tools' }, h('button', { class: 'iconbtn', style: 'color:#fff', 'aria-label': t('close'), onclick: () => wrap.remove() }, I('back')), h('span', { class: 'hint' }, t('print_hint')), h('button', { class: 'btn primary', onclick: () => { api('logExport', { kind: title || 'ලිපිය', format: 'PDF/Print' }).catch(() => {}); try { window.print(); } catch (e) {} } }, I('print'), ' ' + t('print_pdf'))),
    h('div', { class: 'paper bd-paper' + (title ? '' : ' lt-paper') }, title ? [h('div', { class: 'rh' }, plain ? null : h('img', { src: 'icons/seal.webp', alt: '' }), h('div', null, h('b', null, 'හෙට දැක්ම පදනම'), h('span', null, 'Heta Dakma Foundation'))), h('h2', null, title)] : null, body, sig ? h('div', { class: 'sig' }, (Array.isArray(sig) ? sig : ['සකස් කළේ: ' + nm('secretary'), 'අනුමත කළේ: ' + nm('chair')]).map((x) => h('div', null, x))) : null));
  document.body.append(wrap);
}
/* ---------- before it: the reminder ---------- */
const bdRemind = () => ['🌊 *හෙට දැක්ම පදනම: වැල්ලවත්ත වෙරළ පිරිසිදු කිරීම*', '📅 2027 ජනවාරි 22 (සිකුරාදා, දුරුතු පොහොය)', '⏰ උදේ 6.30', BD.d.place ? '📍 රැස්වන ස්ථානය: ' + BD.d.place : '', BD.d.map ? BD.d.map : '', '', '*රැගෙන එන්න*', '• වතුර බෝතලයක්', '• තොප්පියක් සහ වැසුණු පාවහන් (සෙරෙප්පු නොවේ)', '• හැකි නම් අත්වැසුම්', '', '*ආරක්ෂාව*', '• දුම්රිය මාර්ගය හරහා යා යුත්තේ නියමිත ආරක්ෂිත ස්ථානයෙන් පමණයි. ළමයින් සැමවිටම වැඩිහිටියෙකු සමඟ.', '• කිසිවෙකු මුහුදට නොබැසිය යුතුයි.', '• වීදුරු, ඉඳිකටු වැනි දේ අතින් නොඅල්ලන්න. කණ්ඩායම් නායකයාට දන්වන්න.', '', 'සහභාගී විය නොහැකි නම් කරුණාකර දැනුම් දෙන්න. 🙏'].filter((x, i, a) => x || a[i - 1]).join('\n');
function bdRemindSheet() {
  const pl = h('input', { id: 'bd_pl', type: 'text', maxlength: '200', value: BD.d.place || '' }), mp = h('input', { id: 'bd_mp', type: 'url', maxlength: '300', value: BD.d.map || '', placeholder: 'https://maps.app.goo.gl/…' }), pre = h('div', { class: 'block pre dk-note' }), wa = h('a', { class: 'btn primary', target: '_blank', rel: 'noopener' }, I('share'), ' WhatsApp');
  const draw = () => { pre.textContent = bdRemind(); wa.href = 'https://wa.me/?text=' + encodeURIComponent(bdRemind()); }, put = (k, i) => i.addEventListener('change', () => { bdDo({ o: 'set', k, v: i.value }); draw(); }); put('place', pl); put('map', mp); draw();
  openSheet([h('h3', null, t('bd_remind')), dkField(t('bd_place'), pl), dkField(t('bd_map'), mp), pre, h('div', { class: 'two' }, wa, dkBtn(t('dk_copy'), 'copy', async () => toast(t((await copyText(bdRemind())) ? 'dk_copied' : 'error'))))]);
}

/* ============================== "I agree" with one tap (v2.11) ============================== */
const AG = { y: '👍 එකඟයි', n: '👎 එකඟ නෑ' }, isAg = (c) => c.text === AG.y || c.text === AG.n, likesOf = (c) => String(c.likes || '').split(',').filter(Boolean);
const agOf = (id) => { const o = { y: [], n: [] }, seen = {}; D.Comments.filter((c) => c.parentId === id && isAg(c)).sort((a, b) => b.at.localeCompare(a.at)).forEach((c) => { if (seen[c.author]) return; seen[c.author] = 1; o[c.text === AG.y ? 'y' : 'n'].push(c.author); }); return o; };
/* whoever has never opened the app cannot be waited for */
const joined = (n) => { const u = (D.users || []).find((x) => x.name === n); return !u || u.on !== 0; };
const agMine = (id) => (c) => c.parentId === id && c.author === me() && isAg(c), keepRow = (r) => { upsert('Comments', r); RECENT['Comments|' + r.id] = { sheet: 'Comments', obj: r, at: Date.now() }; };
async function agSend(x, k) {
  const was = D.Comments.filter(agMine(x.id)), v = was.some((c) => c.text === AG[k]) ? '' : k, put = (l) => { D.Comments = D.Comments.filter((c) => !agMine(x.id)(c)).concat(l); };
  put(v ? [{ id: 'tmp' + x.id, parentType: 'Topics', parentId: x.id, author: me(), text: AG[v], at: today() + 'T' + nowHM() }] : []); render();
  if (v === 'n') setTimeout(() => { const ta = document.querySelector('.composer textarea'); if (ta) { ta.placeholder = t('ag_why'); ta.focus(); } }, 80);
  try { const r = await api('agree', { id: x.id, v }); put([]); (r.gone || []).forEach((id) => { RECENT['Comments|' + id] = { sheet: 'Comments', id, del: true, at: Date.now() }; }); if (r.row) keepRow(r.row); cache(); paint(); }
  catch (e) { put(was); paint(); toast(errMsg(e)); }
}
function agBar(x) {
  const o = agOf(x.id), live = liveTopic(x), mine = (k) => o[k].includes(me()); if (!live && !o.y.length && !o.n.length) return null;
  const b = (k, icon) => h('button', { type: 'button', class: 'ag ' + k + (mine(k) ? ' on' : ''), 'aria-pressed': String(mine(k)), disabled: !live, onclick: () => agSend(x, k) }, I(icon), h('span', null, t('ag_' + k)), o[k].length ? h('b', null, o[k].length) : null);
  return h('div', { class: 'block' }, h('h4', null, t(live ? 'ag_q' : 'ag_was')), h('div', { class: 'ag-two' }, b('y', 'like'), b('n', 'unlike')), ['y', 'n'].map((k) => (o[k].length ? h('div', { class: 'meta', style: 'margin-top:8px' }, h('b', null, t('ag_' + k) + ': '), o[k].join(', ')) : null)));
}
async function likeSend(c) {
  const was = c.likes || '', l = likesOf(c), on = !l.includes(me()); c.likes = (on ? l.concat(me()) : l.filter((n) => n !== me())).join(','); render();
  try { keepRow((await api('agree', { c: c.id, on: on ? 1 : 0 })).row); paint(); } catch (e) { c.likes = was; paint(); toast(errMsg(e)); }
}
function likeRow(c) {
  const l = likesOf(c), own = c.author === me(), on = l.includes(me()); if (own && !l.length) return null;
  return h('div', { class: 'cm-like' }, own ? null : h('button', { type: 'button', class: on ? 'on' : null, 'aria-pressed': String(on), onclick: () => likeSend(c) }, I('like'), t('ag_y')), l.length ? h('span', null, own ? t('ag_y') + ': ' : '', l.join(', ')) : null);
}

/* ============================== bigger letters (v2.11) ==============================
   The page is laid out for a narrower phone and then fills the screen, so everything grows together and nothing is cut off. A computer has its own zoom (Ctrl and +). */
const ZOOM = { 2: 1.13, 3: 1.27 }, VIEW = document.querySelector('meta[name=viewport]'), VIEW0 = VIEW ? VIEW.content : ''; let sizeT = 0;
const sizeOf = () => ls.get('hd_size') || '1';
function sizeApply(first) {   // the real width is known only while the page is laid out for it: at the start it is; later it is set back for a moment and measured again
  const z = ZOOM[sizeOf()]; if (!VIEW || (!z && VIEW.content === VIEW0)) return; clearTimeout(sizeT);
  const set = () => { const w = window.innerWidth; if (w < 200) { sizeT = setTimeout(set, 200); return; } if (w < 760) VIEW.content = 'width=' + Math.max(300, Math.round(w / z)) + ', viewport-fit=cover'; };
  if (first === true) return set(); VIEW.content = VIEW0; if (z) sizeT = setTimeout(set, 170);
}
const sizePick = () => h('div', { class: 'size-pick', role: 'group', 'aria-label': t('sz_t') }, ['1', '2', '3'].map((k) => h('button', { type: 'button', class: sizeOf() === k ? 'on' : null, 'aria-pressed': String(sizeOf() === k), onclick: (e) => { ls.set('hd_size', k); sizeApply(); e.currentTarget.parentNode.replaceWith(sizePick()); } }, h('span', { style: 'font-size:' + (14 + Number(k) * 3) + 'px' }, 'අ'), h('small', null, t('sz_' + k)))));
const sizeBlock = () => h('div', { class: 'block' }, h('h4', null, t('sz_t')), matchMedia('(min-width: 760px)').matches && sizeOf() === '1' ? h('div', { class: 'meta' }, t('sz_pc')) : sizePick());
sizeApply(true); window.addEventListener('orientationchange', () => setTimeout(sizeApply, 350));

/* ============================== the week in one message (v2.11): only what the whole Operation group may see ============================== */
const wkDay = () => new Date(today() + 'T12:00:00').getDay(), wkKey = () => plusDays(wkDay() === 1 ? -1 : 0);
const wkDue = () => canDo('Topics') && !D.basic && wkDay() < 2 && (D.settings.weekSent || '') < wkKey();
function wkText() {
  const to = wkKey(), off = to === today() ? 0 : -1, from = plusDays(off - 6), next = plusDays(off + 7), inW = (d) => { d = String(d || '').slice(0, 10); return d >= from && d <= to; }, md = (d) => MONTHS.si[Number(d.slice(5, 7)) - 1] + ' ' + Number(d.slice(8, 10));
  const out = (id) => { if (!id) return true; const x = findItem('Topics', id); return !!x && !x.room; }, T1 = D.Topics.filter((x) => !x.room), K = D.Tasks.filter((k) => out(k.topicId));
  const cut = (l, f) => l.slice(0, 8).map((x) => '• ' + f(x)).concat(l.length > 8 ? ['• තව ' + (l.length - 8) + 'ක්'] : []), sec = (head, l) => (l.length ? ['', head].concat(l) : []), who = (k) => k.owner || 'භාරකරුවෙක් නැත';
  const dec = T1.filter((x) => x.decision && inW(x.decisionDate)), done = K.filter((k) => k.status === 'done' && inW(k.completedAt)), left = K.filter((k) => k.status !== 'done' && k.dueDate && k.dueDate <= next).sort((a, b) => a.dueDate.localeCompare(b.dueDate)), talk = T1.filter((x) => liveTopic(x) && x.replyBy >= today()), meet = D.Meetings.filter((m) => m.date >= today() && m.date <= plusDays(30)).sort((a, b) => a.date.localeCompare(b.date))[0];
  const days = Math.round((Date.parse(EVENT_DAY) - Date.parse(today())) / 864e5), sg = (D.Signups || []).filter((x) => x.event === EVENT_ID && x.status !== 'cancelled').reduce((a, x) => a + (Number(x.people) || 1), 0);
  const L1 = [].concat(sec('✅ *ගත් තීරණ*', cut(dec, (x) => x.title + ': ' + x.decision)), sec('👏 *අවසන් කළ වැඩ*', cut(done, (k) => k.title + ' (' + who(k) + ')')), sec('⏰ *ඉතිරි වැඩ*', cut(left, (k) => k.title + ' – ' + who(k) + ', ' + md(k.dueDate))), sec('💬 *අදහස් අපේක්ෂිත කරුණු*', cut(talk, (x) => x.title + ' – ' + md(x.replyBy) + ' දක්වා')),
    meet ? sec('📅 *ඊළඟ රැස්වීම*', ['• ' + meet.title + ' – ' + md(meet.date) + (meet.time ? ', ' + siClock(meet.time) : '')]) : [], days >= 0 && days <= 40 ? sec('🌊 *වැල්ලවත්ත වෙරළ පිරිසිදු කිරීම*', ['• තව දින ' + days + 'යි. ලියාපදිංචි පිරිස ' + sg + '.', '• ලියාපදිංචි වන්න: ' + signupUrl()]) : []);
  return ['📋 *හෙට දැක්ම: සතියේ සාරාංශය*', md(from) + ' – ' + md(to)].concat(L1.length ? L1 : ['', 'මෙම සතියේ අලුත් කරුණු නැත.']).join('\n');
}
function wkSheet() { tlSay(t('wk_t'), wkText(), '', async () => { if (!canDo('Topics')) return; try { await api('weekSent', { d: wkKey() }); D.settings.weekSent = wkKey(); cache(); paint(); } catch (e) { /* only the reminder stays */ } }); }

/* ============================== the first day (v2.11): a few pages for someone who has just signed in ============================== */
let tourOn = false;
function tour() {
  if (tourOn || sheetEl) return; tourOn = true; let i = 0; const r = (D.me || {}).role, runs = dkMay(), m = rvNext(), n = topicsForMe().length, pic = (...c) => h('div', { class: 'tour-pic', 'aria-hidden': 'true' }, c);
  const box = h('div', { class: 'tour' }), end = () => { ls.set('hd_tour', 'done'); tourOn = false; closeSheet(); }, next = () => { if (i === P.length - 1) return end(); i++; draw(); };
  const say = (v, label) => h('button', { type: 'button', class: 'rv-b ' + v, onclick: async (e) => { const w = e.currentTarget.parentNode; w.classList.add('busy'); if (await rvSet(m, v)) next(); else w.classList.remove('busy'); } }, t(label));
  const first = m ? h('div', { class: 'rv-card tour-do' }, h('b', null, t('rv_q')), h('small', null, m.title + ' · ' + shortDate(m.date) + (m.time ? ' · ' + clock(m.time) : '')), h('div', { class: 'rv' }, h('div', { class: 'two', role: 'group', 'aria-label': t('rv_q') }, say('y', 'rv_y'), say('n', 'rv_n')))) : n ? h('button', { type: 'button', class: 'btn primary', style: 'width:100%', onclick: () => { end(); go('#/Topics'); } }, t('gd_say')) : null;
  const P = [[t('gd_1'), t(first ? 'gd_1a' : 'gd_1d'), first || pic(h('img', { src: 'icons/logo-512.png', alt: '' })), !!first],
    r === 'treasurer' ? [t('tl_title'), t('gd_4t'), pic(I('wallet'))] : runs ? [t('gd_4r_t'), t('gd_4r'), pic(I('meet'))] : null,
    [t('gd_5'), t('gd_5d'), h('div', null, matchMedia('(min-width: 760px)').matches ? null : sizePick(), PUSH_OK && !pushOn() && Notification.permission !== 'denied' ? dkBtn(tDev('pn_on_t'), 'bell', enablePush, 'gold wide') : null)]].filter(Boolean);
  const draw = () => { const [head, text, what, doIt] = P[i], last = i === P.length - 1; box.replaceChildren(...[doIt ? null : what, h('h4', { class: 'tour-t' }, head), h('p', null, text), doIt ? what : null, h('div', { class: 'actions' }, i ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { i--; draw(); } }, t('back')) : null, h('button', { type: 'button', class: 'btn' + (doIt ? ' ghost' : ' primary'), onclick: next }, t(doIt ? 'gd_skip' : last ? 'gd_done' : 'gd_next')))].filter(Boolean)); };
  draw(); openSheet([h('h3', null, t('gd_t')), box]); if (sheetEl) sheetEl.addEventListener('close', () => { tourOn = false; ls.set('hd_tour', 'done'); });
}
const tourMaybe = () => { if (ls.get('hd_tour') === 'go' && D && !tourOn) setTimeout(() => { if (route().a === 'home' && !sheetEl && ls.get('hd_tour') === 'go') tour(); }, 900); };

/* ============================== letters (v2.11): read when their page is opened ============================== */
const BK = {}; let bkBox = null;
async function bkDo(name, b) { try { BK[name] = await api('book', Object.assign({ book: name }, b || {})); bkDraw(name); return true; } catch (e) { if (b || (BK[name] && BK[name].rows)) toast(errMsg(e)); else { BK[name] = { err: errMsg(e) }; bkDraw(name); } return false; } }
const BKV = { Letters: () => (PCM > 1 ? pcTwo(h('div', null, pageHead(t('lt_title')), ltList()), (id) => h('div', null, ltOne(id)), route().b) : route().b ? ltOne() : ltList()) };
function bkDraw(name) { if (!bkBox || route().a !== name) return; const B = BK[name]; bkBox.replaceChildren(...[PCM > 1 && !(B && B.rows) ? pageHead(t(TITLES[name])) : null, B && B.rows ? BKV[name]() : B && B.err ? stateBox('error', 'info', B.err, '', t('retry'), () => { BK[name] = null; bkDraw(name); bkDo(name); }) : h('div', { class: 'state small' }, h('p', null, t('loading')))].flat(Infinity).filter(Boolean)); tieLabels(bkBox); }
function bkView(name, title) { bkBox = h('div', { class: 'bday' }); bkDraw(name); if (!BK[name] || !route().b) bkDo(name); return h('div', { class: 'desk' }, PCM > 1 ? null : pageHead(title), bkBox); }

/* ---------- letters ---------- */
const ltGaps = (x) => [...new Set(((x.to || '') + '\n' + (x.body || '') + '\n' + (x.copies || '')).match(/\[[^\]\n]+\]/g) || [])], ltDays = (d) => Math.round((Date.parse(today()) - Date.parse(d)) / 864e5);
function ltList() {
  const B = BK.Letters, l = B.rows.filter((x) => !x.off).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))), out = l.filter((x) => x.dir !== 'in'), row = (sub, icon) => (x) => tlItem(x.subject, [x.no, String(x.to || '').split('\n')[0].replace(/,\s*$/, ''), sub(x)].filter(Boolean).join(' · '), () => go('#/Letters/' + x.id), icon, x.id), sec = (label, a, f) => (a.length ? [h('h2', { class: 'sec' }, label, h('span', { class: 'meta' }, a.length)), h('ul', { class: 'dk-list' }, a.map(f))] : null);
  return [B.may ? h('div', { class: 'toolbar' }, dkBtn(t('lt_new'), 'plus', ltPick, 'gold wide'), dkBtn(t('lt_in'), 'inbox', () => ltForm({ dir: 'in', date: today() }), 'wide')) : null, l.length ? null : stateBox('', 'file', t('lt_empty'), t('lt_empty_d')),
    sec(t('lt_s1'), out.filter((x) => !x.sentOn), row((x) => (ltGaps(x).length ? t('lt_gaps', ltGaps(x).length) : t('lt_ready')))), sec(t('lt_s2'), out.filter((x) => x.sentOn && !x.replyOn), row((x) => t('lt_since', ltDays(x.sentOn)))), sec(t('lt_s3'), out.filter((x) => x.sentOn && x.replyOn), row((x) => t('lt_got', shortDate(x.replyOn)), 'check')), sec(t('lt_s4'), l.filter((x) => x.dir === 'in'), row((x) => shortDate(x.date)))];
}
function ltPick() { const pick = (title, sub, x) => tlItem(title, sub, () => { closeSheet(); ltForm(x); }); openSheet([h('h3', null, t('lt_new')), h('ul', { class: 'dk-list' }, [today() <= EVENT_DAY ? pick(t('lt_cmc'), t('lt_cmc_d'), ltCmc()) : null, pick(t('lt_blank'), t('lt_blank_d'), { dir: 'out', body: 'ගරු මහත්මයාණෙනි / මහත්මියනි,\n\n\n\nස්තූතියි.' })].filter(Boolean))]); }
function ltCmc() {
  const n = (D.Signups || []).filter((x) => x.event === EVENT_ID && x.status !== 'cancelled').reduce((a, x) => a + (Number(x.people) || 1), 0);
  return { dir: 'out', to: 'නාගරික කොමසාරිස්,\nකොළඹ මහ නගර සභාව,\nනගර ශාලාව,\nකොළඹ 07.\n(ඝන අපද්‍රව්‍ය කළමනාකරණ අංශයේ අවධානය පිණිසයි)', subject: 'වැල්ලවත්ත වෙරළ තීරය පිරිසිදු කිරීම සඳහා අවසරය සහ සහාය: 2027 ජනවාරි 22',
    body: 'ගරු මහත්මයාණෙනි / මහත්මියනි,\n\nහෙට දැක්ම පදනම ලාභ අපේක්ෂාවෙන් තොර ප්‍රජා සේවා සංවිධානයකි. අපගේ පළමු ප්‍රජා සේවා ව්‍යාපෘතිය ලෙස 2027 ජනවාරි 22 සිකුරාදා (දුරුතු පොහොය දින) පෙ.ව. 6.30 සිට 9.30 දක්වා වැල්ලවත්ත වෙරළ තීරය පිරිසිදු කිරීමේ ස්වේච්ඡා වැඩසටහනක් පැවැත්වීමට සැලසුම් කර ඇත. සාමාජිකයින් සහ ඔවුන්ගේ පවුල්වල අය ඇතුළුව ආසන්න වශයෙන් ' + (n > 9 ? n : '[ගණන]') + ' දෙනෙකු මේ සඳහා සහභාගී වනු ඇත.\n\nපිරිසිදු කිරීමට අපේක්ෂිත කොටස: [වෙරළ කොටස]\n\nමේ සඳහා පහත සහාය ලබා දෙන මෙන් කාරුණිකව ඉල්ලා සිටිමු.\n\n1. වැඩසටහන පැවැත්වීමට අවශ්‍ය අවසරය.\n2. එකතු කරන අපද්‍රව්‍ය රැගෙන යාමට වාහනයක්. අපද්‍රව්‍ය බෑග්වල බහා [භාර දෙන ස්ථානය] දී පෙ.ව. 9.30 ට පමණ භාර දිය හැකිය.\n3. හැකි නම් කුණු බෑග් සහ අත්වැසුම්.\n\nවැඩසටහන අතරතුර ආරක්ෂක උපදෙස් පිළිපැදීමටත්, වෙරළ තීරය පිරිසිදුව තබා යාමටත් අපි වග බලා ගන්නෙමු. වැඩිදුර විස්තර සඳහා ඉහත දුරකථන අංකයෙන් අප අමතන්න.\n\nඔබගේ කාරුණික අනුමැතිය සහ සහාය බලාපොරොත්තු වෙමු.\n\nස්තූතියි.', copies: 'වෙරළ සංරක්ෂණ හා වෙරළ සම්පත් කළමනාකරණ දෙපාර්තමේන්තුව\nසමුද්‍රීය පරිසර ආරක්ෂණ අධිකාරිය (MEPA)\nවැල්ලවත්ත පොලිස් ස්ථානය' };
}
function ltForm(x) {
  const inn = x.dir === 'in', to = dkArea('lt_to', x.to, inn ? 2 : 4), su = dkArea('lt_su', x.subject, 2), bo = dkArea('lt_bo', x.body, inn ? 4 : 14), co = dkArea('lt_co', x.copies, 3), da = h('input', { type: 'date', id: 'lt_da', value: x.date || today(), max: today() }), er = h('div', { class: 'err', role: 'alert' }), btn = h('button', { type: 'submit', class: 'btn primary' }, t('save'));
  openSheet([h('h3', null, t(inn ? 'lt_in' : x.id ? 'edit' : 'lt_new')), h('form', { onsubmit: async (e) => { e.preventDefault(); if (!su.value.trim() || !to.value.trim()) { er.textContent = t('field_need'); return; } btn.disabled = true; const it = { id: x.id, dir: x.dir, to: to.value, subject: su.value.replace(/\s*\n\s*/g, ' '), body: bo.value, copies: co.value }; if (inn) it.date = da.value; const had = BK.Letters.rows.map((k) => k.id); if (!(await bkDo('Letters', { items: [it] }))) { btn.disabled = false; return; } closeSheet(); const nw = x.id || (BK.Letters.rows.find((k) => !had.includes(k.id)) || {}).id; if (nw) go('#/Letters/' + nw); bkDraw('Letters'); } },
    dkField(t(inn ? 'lt_f_from' : 'lt_f_to') + ' *', to), inn ? dkField(t('lt_f_got'), da) : null, dkField(t('lt_f_su') + ' *', su), dkField(t(inn ? 'notes' : 'lt_f_bo'), bo), inn ? null : dkField(t('lt_f_co'), co), er, h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn ghost', onclick: closeSheet }, t('cancel')), btn))]);
}
function ltOne(id) {
  const B = BK.Letters, x = B.rows.find((k) => k.id === (id || route().b)); if (!x) return [emptyBox(), dkBtn(t('lt_title'), 'back', () => go('#/Letters'))]; const g = ltGaps(x), inn = x.dir === 'in', may = B.may;
  return [h('div', { class: 'meta', style: 'margin-bottom:12px' }, [x.no, inn ? t('lt_got', prettyDate(x.date)) : x.sentOn ? t('lt_sent', prettyDate(x.sentOn)) + (x.how ? ' (' + x.how + ')' : '') : t('lt_s1'), x.replyOn ? t('lt_got', prettyDate(x.replyOn)) : ''].filter(Boolean).join(' · ')), !x.sentOn && g.length ? h('div', { class: 'dk-gaps' }, h('b', null, t('lt_fill')), h('ul', null, g.map((k) => h('li', null, k.slice(1, -1))))) : null,
    h('div', { class: 'dk-paper lt-view' }, h('p', { class: 'meta pre' }, x.to), h('h3', null, x.subject), h('div', { class: 'pre' }, x.body), x.copies ? h('p', { class: 'meta pre' }, 'පිටපත්:\n' + x.copies) : null), x.reply ? h('div', { class: 'dk-q pre', style: 'margin-top:14px' }, x.reply) : null,
    h('div', { class: 'toolbar', style: 'margin-top:16px' }, inn ? null : dkBtn('PDF', 'print', () => ltPaper(x), 'primary wide'), may && !inn && !x.sentOn ? dkBtn(t('lt_send'), 'send', () => ltSent(x), 'gold wide') : null, may && !inn && x.sentOn && !x.replyOn ? dkBtn(t('lt_reply'), 'inbox', () => ltReply(x), 'gold wide') : null, may && !x.sentOn ? dkBtn(t('edit'), 'edit', () => ltForm(x), 'wide') : null, may && !x.sentOn ? dkBtn(t('lt_off'), 'x', (e) => { const b = e.currentTarget; if (!b._sure) { b._sure = 1; toast(t('confirm_delete')); return; } bkDo('Letters', { items: [{ id: x.id, off: today() }] }).then((k) => k && go('#/Letters')); }, 'wide') : null),
    filesBlock('Letters', x.id), h('div', { class: 'meta' }, t('lt_plain'))];
}
function ltSent(x) {
  const d = h('input', { type: 'date', id: 'lt_d', value: today(), max: today() }), how = h('select', { id: 'lt_h' }, ['අතින් භාර දුන්නා', 'තැපෑලෙන්', 'Email', 'WhatsApp'].map((k) => h('option', { value: k }, k))), re = h('input', { type: 'checkbox', id: 'lt_r', checked: 'checked' }), g = ltGaps(x);
  openSheet([h('h3', null, t('lt_send')), g.length ? h('div', { class: 'dk-gaps' }, t('lt_fill') + ' ' + g.map((k) => k.slice(1, -1)).join(', ')) : null, dkField(t('date'), d), dkField(t('lt_how'), how), h('label', { class: 'lt-re', for: 'lt_r' }, re, h('span', null, t('lt_task'))), h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn ghost', onclick: closeSheet }, t('cancel')), h('button', { type: 'button', class: 'btn primary', onclick: async (e) => { e.currentTarget.disabled = true; const task = re.checked; if (!(await bkDo('Letters', { items: [{ id: x.id, sentOn: d.value || today(), how: how.value }] }))) return; closeSheet(); if (task) await save('Tasks', { title: 'ලිපියට පිළිතුර ලැබුණාදැයි බලන්න: ' + x.subject.slice(0, 120), owner: me(), dueDate: plusDays(10), status: 'todo', priority: 'normal' }, t('lt_task_ok')); bkDraw('Letters'); } }, t('save')))]);
}
function ltReply(x) { const d = h('input', { type: 'date', id: 'lt_d', value: today(), max: today() }), n = dkArea('lt_n', '', 4); openSheet([h('h3', null, t('lt_reply')), dkField(t('date'), d), dkField(t('lt_reply_n'), n), h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn ghost', onclick: closeSheet }, t('cancel')), h('button', { type: 'button', class: 'btn primary', onclick: async () => { if (await bkDo('Letters', { items: [{ id: x.id, replyOn: d.value || today(), reply: n.value }] })) closeSheet(); } }, t('save')))]); }
function ltPaper(x) { const sg = (r, l) => h('div', null, dkRole(r), h('br'), l); const pp = (s) => String(s || '').split(/\n\s*\n+/).map((k) => h('p', { class: 'pre' }, k.trim())).filter((k) => k.textContent); paperOf('', [h('div', { class: 'lt-top' }, h('div', { class: 'pre' }, 'අංකය: ' + x.no + '\nදිනය: ' + (x.sentOn ? prettySi(x.sentOn) : '....................')), h('div', { class: 'pre' }, BK.Letters.from)), pp(x.to), h('p', { class: 'lt-su' }, x.subject), pp(x.body), h('div', { class: 'sig' }, sg('secretary', 'ලේකම්'), sg('chair', 'සභාපති')), x.copies ? h('p', { class: 'pre lt-co' }, 'පිටපත්:\n' + x.copies) : null], null, true); }

/* ============================== the treasurer's desk (v2.10): "received" notes, kind reminders, the monthly report ============================== */
let TL = { tab: '', ask: '', rep: '' }, tlBox = null;
const tlRs = (n) => 'රු. ' + Number(n || 0).toLocaleString('en-US'), tlSum = (l) => l.reduce((a, f) => a + (Number(f.amount) || 0), 0), tlWa = (tx, name) => { const m = memberOf(name) || {}, n = String(m.whatsapp || m.phone || '').replace(/\D/g, '').replace(/^0/, '94'); return 'https://wa.me/' + (n.length > 8 ? n : '') + '?text=' + encodeURIComponent(tx); };
/** what one person gave on one day goes into one note */
const tlKey = (f) => f.member + '|' + f.date + '|' + (tlHd(f) || f.category), tlSame = (x) => (x.member ? D.Finance.filter((f) => f.type !== 'expense' && tlKey(f) === tlKey(x)) : [x]);
function tlNotes(sent) { const from = plusDays(-31), g = {}; D.Finance.filter((f) => f.type !== 'expense' && f.member && !!f.ack === !!sent && f.date >= from).forEach((f) => { const k = tlKey(f); (g[k] = g[k] || []).push(f); }); return Object.values(g).sort((a, b) => b[0].date.localeCompare(a[0].date) || a[0].member.localeCompare(b[0].member)); }
/* what was given: the words of the record, without "not money:" in front and without the society's own remark after the dash */
const TL_GIFT = 'පරිත්\u200dයාගය', tlWhat = (f) => String(f.description || '').replace(/^මුදල් නොවන[^:]*:\s*/, '').split(/\s+[–—]\s+/)[0].trim(), tlThing = (l) => l[0].category === 'donations' && !tlSum(l), tlGiven = (l) => l[0].category === 'donations' && !l[0].forMonth, tGift = () => (lang === 'si' ? TL_GIFT : 'gift');
const tlFor = (l) => { const mo = l.map((f) => f.forMonth).filter(Boolean).sort(); return mo.length ? mo.map(siMonth).join(', ') + ' දායකත්වය' : l[0].category === 'donations' ? tlWhat(l[0]) || TL_GIFT : l[0].description || 'දායකත්වය'; }, tlHd = (f) => (/HD-\d{4}-\d+/.exec(f.receipt || '') || [''])[0], tlNo = (l) => tlHd(l[0]) || (String(l[0].id).replace(/^F/, '').slice(0, 6).toUpperCase());
/* the payments taken over from the financial report of 2026-12-19 carry the last day of the month: the day the money really came is not known, so it is not stated */
const tlOld = (f) => /වාර්තාව/.test(f.receipt || '') && (f.date === '2026-12-19' || /-(07-31|08-31|09-30|10-31|11-30)$/.test(f.date)), tlOldSrc = '2026.12.19 මූල්\u200dය වාර්තාවෙන්';
const tlText = (l, name) => ['🙏 *ස්තූතියි ' + (name || '') + '*', '', tlGiven(l) ? 'හෙට දැක්ම පදනමට ඔබ ලබා දුන් ' + (tlThing(l) ? '' : tlRs(tlSum(l)) + ' ') + TL_GIFT + ' ලැබුණා.' : 'හෙට දැක්ම පදනමට ඔබ දුන් ' + tlRs(tlSum(l)) + ' ලැබුණා.', '', (tlThing(l) ? TL_GIFT : 'විස්තරය') + ': ' + tlFor(l), tlOld(l[0]) ? 'සටහන් කළේ: ' + tlOldSrc : 'ලැබුණු දිනය: ' + prettySi(l[0].date), 'අංකය: ' + tlNo(l), '', dkRole('treasurer'), 'භාණ්ඩාගාරික, හෙට දැක්ම පදනම'].join('\n');
async function tlSent(l) { if (!canDo('Finance') || l.every((f) => f.ack === today())) return; try { const r = await api('till', { o: 'sent', ids: l.map((f) => f.id) }); r.rows.forEach((x) => { upsert('Finance', x); RECENT['Finance|' + x.id] = { sheet: 'Finance', obj: x, at: Date.now() }; }); cache(); tlDraw(); } catch (e) { toast(errMsg(e)); } }
function tlNote(l) {
  if (!l || !l.length || !canDo('Finance')) return; const nm = h('input', { id: 'tl_nm', type: 'text', maxlength: '80', value: l[0].member || '' }), pre = h('div', { class: 'block pre dk-note' }), wa = h('a', { class: 'btn primary', target: '_blank', rel: 'noopener', onclick: () => tlSent(l) }, I('share'), ' WhatsApp');
  const draw = () => { pre.textContent = tlText(l, nm.value.trim()); wa.href = tlWa(tlText(l, nm.value.trim()), l[0].member); }; nm.addEventListener('input', draw); draw();
  openSheet([h('h3', null, t('tl_note')), l[0].member ? null : dkField(t('tl_who'), nm), pre, h('div', { class: 'two' }, wa, dkBtn('PDF', 'print', () => { closeSheet(); tlSlip(l, nm.value.trim()); tlSent(l); })), h('div', { class: 'meta', style: 'margin-top:12px' }, t('tl_not_official'))]);
}
const tlTitle = (l) => (tlThing(l) ? TL_GIFT : 'මුදල්') + ' ලැබුණු බවට දැන්වීම';
function tlSlip(l, name) { paperOf(tlTitle(l), [table(['විස්තරය', ''], [['අංකය', tlNo(l)], tlOld(l[0]) ? ['සටහන් කළේ', tlOldSrc] : ['ලැබුණු දිනය', prettySi(l[0].date)], ['ලබා දුන්නේ', name || ' '], ...(tlThing(l) ? [[TL_GIFT, tlFor(l)]] : [['මුදල', tlRs(tlSum(l))], ['කුමක් සඳහාද', tlFor(l)]])]), h('p', { class: 'meta', style: 'margin-top:18px' }, 'මෙය ' + (tlThing(l) ? TL_GIFT : 'මුදල්') + ' ලැබුණු බව දැන්වීමක් පමණි. පදනමේ නිල රිසිට්පත් නිකුත් කරන්නේ ලියාපදිංචියෙන් පසුවය (ව්‍යවස්ථාවේ 11.3.2).')], ['භාණ්ඩාගාරික: ' + dkRole('treasurer')], true); }

/* ============================== my own contributions (v2.13): what I gave, and what the society did with it ==============================
   Only what was given is shown here: a month without a payment is never named. */
const myRows = () => { const g = {}; (D.Mine || []).forEach((f) => { const k = tlHd(f) || f.date + '|' + f.category; (g[k] = g[k] || []).push(f); }); return Object.values(g).sort((a, b) => String(b[0].date).localeCompare(String(a[0].date)) || String(b[0].forMonth).localeCompare(String(a[0].forMonth))); };
const mySeen = () => (ls.get('hd_mine') || '').split(','), myNew = () => myRows().filter((l) => (tlSum(l) || tlThing(l)) && l[0].date >= plusDays(-14) && l[0].recordedBy !== me() && !mySeen().includes(l[0].id));
function mySlip(l) {
  if (!mySeen().includes(l[0].id)) ls.set('hd_mine', mySeen().concat(l[0].id).slice(-40).join(','));
  const amt = tlSum(l), kv = (k, v) => h('div', null, h('dt', null, k), h('dd', null, v)), tx = ['*හෙට දැක්ම පදනම*', tlTitle(l), '', 'අංකය: ' + tlNo(l), 'ලබා දුන්නේ: ' + l[0].member, ...(tlThing(l) ? [TL_GIFT + ': ' + tlFor(l)] : ['මුදල: ' + tlRs(amt), 'කාරණය: ' + tlFor(l)]), tlOld(l[0]) ? 'සටහන් කළේ: ' + tlOldSrc : 'දිනය: ' + prettySi(l[0].date), 'භාර ගත්තේ: ' + dkRole('treasurer') + ' (භාණ්ඩාගාරික)'].join('\n');
  return h('div', { class: 'my-one' }, h('div', { class: 'rc' }, h('img', { src: 'icons/seal.webp', alt: '', width: 74, height: 74 }), h('h2', null, t('brand')), h('div', { class: 'rc-t' }, t(tlThing(l) ? 'my_note_g' : 'my_note')), h('div', { class: 'rc-a' + (amt ? '' : ' g') }, amt ? cash(amt) : tlFor(l)),
    h('dl', null, kv(t('my_no'), tlNo(l)), kv(t('my_from'), l[0].member), kv(t('my_for'), tlThing(l) ? tGift() : lang === 'si' || tlGiven(l) ? tlFor(l) : l.map((f) => (f.forMonth ? monthName(f.forMonth) : L('finCat', f.category))).join(', ')), tlOld(l[0]) ? kv(t('my_old'), t('my_old_v')) : kv(t('date'), prettyDate(l[0].date)), kv(t('my_by'), [dkRole('treasurer'), h('br'), L('role', 'treasurer')])), h('div', { class: 'rc-h' }, t(tlGiven(l) ? 'my_thanks_g' : 'my_thanks'))),
    h('div', { class: 'two' }, dkBtn('PDF', 'print', () => tlSlip(l, l[0].member), 'primary'), h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: 'https://wa.me/?text=' + encodeURIComponent(tx) }, I('share'), ' WhatsApp')), h('div', { class: 'meta', style: 'margin-top:12px' }, t('tl_not_official')));
}
function myList() {
  const l = myRows(), tot = totals(), out = D.Finance.filter((f) => f.type === 'expense').sort(desc('date')), n = new Set((D.Mine || []).map((f) => f.forMonth).filter(Boolean)).size, line = (k, v, c) => h('div', { class: 'my-u' + (c || '') }, h('span', null, k), h('b', null, v)), more = out.slice(5).reduce((a, f) => a + (Number(f.amount) || 0), 0), open = D.settings.openingBalance || 0;
  return h('div', null, pageHead(t('my_t')), ledger(t('my_sum'), cash(tlSum(D.Mine || [])), { foot: n ? t('my_months', n) : t('my_none') }),
    l.length ? [h('h2', { class: 'sec' }, t('my_list')), l.map((x) => h('button', { type: 'button', class: 'my-r', 'data-id': x[0].id, onclick: () => go('#/Mine/' + x[0].id) }, h('span', { class: 'c' }, I('check')), h('span', { class: 'g' }, x[0].forMonth ? x.map((f) => monthName(f.forMonth)).join(', ') : words(tlGiven(x) ? tlWhat(x[0]) : x[0].description) || L('finCat', x[0].category), h('small', null, [tlSum(x) ? cash(tlSum(x)) : '', tlOld(x[0]) ? tlHd(x[0]) : prettyDate(x[0].date)].filter(Boolean).join(' · '))), I('chev')))] : null,
    h('h2', { class: 'sec', style: 'margin-top:26px' }, t('my_use')), open ? line(t('opening'), cash(open)) : null, line(t('my_all'), cash(tot.inc)), out.length ? [out.slice(0, 5).map((f) => line(words(f.description) || L('finCat', f.category), cash(f.amount, '−'))), more ? line(t('my_more'), cash(more, '−')) : null] : line(t('my_spent0'), cash(0)), line(t('my_left'), cash(balance()), ' t'));
}
const myOne = (id) => { const l = myRows().find((x) => x.some((f) => f.id === id)); return l ? mySlip(l) : emptyBox(); };
const viewMine = (id) => (HIDE ? h('div', null, pageHead(t('my_t')), stateBox('', 'eye', t('hidden_t'), t('hidden_d'), t('show_amounts'), toggleHide)) : id ? myOne(id) : myList());

/* ---------- the monthly report ---------- */
function tlData(mo) {
  const at = (f) => String(f.date || '').slice(0, 7), b = totals(D.Finance.filter((f) => at(f) < mo)), l = D.Finance.filter((f) => at(f) === mo), x = totals(l), open = (D.settings.openingBalance || 0) + b.inc - b.exp, by = {}, inc = [];
  fCash(l).filter((f) => f.type !== 'expense').forEach((f) => { if (f.forMonth && f.member) (by[f.forMonth] = by[f.forMonth] || []).push(f); else inc.push([f.category === 'donations' ? 'පරිත්‍යාග' + (tlWhat(f) ? ': ' + tlWhat(f) : '') : f.description || L('finCat', f.category), Number(f.amount) || 0]); });
  const who = new Set(); Object.keys(by).sort().reverse().forEach((m) => { by[m].forEach((f) => who.add(f.member)); inc.unshift([(VOLUNTARY ? 'ස්වේච්ඡා දායකත්ව' : 'සාමාජික ගාස්තු') + ': ' + siMonth(m) + ' (සාමාජිකයින් ' + new Set(by[m].map((f) => f.member)).size + ')', tlSum(by[m])]); });
  return { open, inc: x.inc, exp: x.exp, close: open + x.inc - x.exp, rows: inc, gifts: l.filter(fGift).map(fDesc), who: who.size, out: l.filter((f) => f.type === 'expense').sort((a, c) => a.date.localeCompare(c.date)), now: mo === today().slice(0, 7) };
}
const tlRepText = (mo) => { const d = tlData(mo); return ['📒 *' + siMonth(mo) + ' මාසික ආදායම් වියදම් වාර්තාව*', d.now ? '(' + prettySi(today()) + ' දක්වා)' : '', '', 'මාසය මුල ශේෂය: ' + tlRs(d.open), 'ආදායම: ' + tlRs(d.inc) + (d.who ? ' (සාමාජිකයින් ' + d.who + ')' : ''), 'වියදම: ' + tlRs(d.exp), '*' + (d.now ? 'දැනට' : 'මාසය අග') + ' ශේෂය: ' + tlRs(d.close) + '*', d.gifts.length ? I18N.si.gifts_t + ': ' + d.gifts.join(', ') : '', '', dkRole('treasurer'), 'භාණ්ඩාගාරික, හෙට දැක්ම පදනම'].filter((x, i, a) => x || a[i - 1]).join('\n'); };
function tlPaper(mo) {
  const d = tlData(mo), kept = ((D.Till || {}).kept || '').trim(), ms = [...new Set(D.Finance.map((f) => String(f.date || '').slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))].sort()[0], all = ms ? monthRange(ms, mo).slice(-12) : [mo], n = [2];
  paperOf('මාසික ආදායම් වියදම් වාර්තාව', [h('div', { class: 'period' }, siMonth(mo) + (d.now ? ' (' + prettySi(today()) + ' දක්වා)' : '')), VOLUNTARY ? h('p', null, 'මෙම වාර්තාවේ දැක්වෙන්නේ සමිතියේ ස්වේච්ඡා අරමුදලයි. නිල සාමාජික ගාස්තු එකතු කිරීම ආරම්භ කර නැත.') : null,
    h('h3', null, '1. සාරාංශය'), table(['විස්තරය', 'මුදල'], [['මාසය ආරම්භයේ ශේෂය', tlRs(d.open)], ['මුළු ආදායම', tlRs(d.inc)], ['මුළු වියදම', tlRs(d.exp)], [d.now ? 'දැනට ශේෂය' : 'මාසය අවසානයේ ශේෂය', tlRs(d.close)]], { right: [1], totalLast: true }),
    h('h3', null, '2. ආදායම'), d.rows.length ? table(['විස්තරය', 'මුදල'], d.rows.map((x) => [x[0], tlRs(x[1])]).concat([['එකතුව', tlRs(d.inc)]]), { right: [1], totalLast: true }) : h('p', null, 'මෙම මාසයේ ආදායමක් ලැබී නැත.'),
    h('h3', null, '3. වියදම්'), d.out.length ? table(['දිනය', 'විස්තරය', 'මුදල'], d.out.map((f) => [prettySi(f.date), f.description || L('finCat', f.category), tlRs(f.amount)]).concat([['', 'එකතුව', tlRs(d.exp)]]), { right: [2], totalLast: true }) : h('p', null, 'මෙම මාසයේ වියදමක් සිදු කර නැත.'),
    all.length > 1 ? [h('h3', null, '4. මාසයෙන් මාසයට'), table(['මාසය', 'ආදායම', 'වියදම', 'ශේෂය'], all.map((m) => { const x = tlData(m); n[0] = 5; return [siMonth(m), tlRs(x.inc), tlRs(x.exp), tlRs(x.close)]; }), { right: [1, 2, 3] })] : (n[0] = 4, null),
    d.gifts.length ? [h('h3', null, n[0]++ + '. ' + I18N.si.gifts_t), h('ul', null, d.gifts.map((x) => h('li', null, x)))] : null,
    kept ? [h('h3', null, n[0] + '. මුදල් තබා ඇති ආකාරය'), h('p', null, kept)] : null], ['සකස් කළේ: ' + dkRole('treasurer') + ' (භාණ්ඩාගාරික)', 'අනුමත කළේ: ' + dkRole('chair') + ' (සභාපති)']);
}

/* ---------- the page ---------- */
const tlDraw = () => { if (tlBox && tlBox.isConnected && route().a === 'Till' && !HIDE) { tlFill(); tieLabels(tlBox); } }, tlItem = (title, sub, fn, icon, id) => h('li', null, h('button', { type: 'button', class: 'dk-item', 'data-id': id || null, onclick: fn }, h('span', null, title, h('small', null, sub)), I(icon || 'chev')));
const tlMonths = (n, k, cur) => h('div', { class: 'mchips', style: 'margin:14px 0' }, Array.from({ length: n }, (_, i) => plusMonth(today().slice(0, 7), -i)).map((m) => h('button', { type: 'button', class: 'mchip' + (m === cur ? ' on' : ''), 'aria-pressed': String(m === cur), onclick: () => { TL[k] = m; tlDraw(); } }, monthName(m))));
function viewTill() { const head = pageHead(t('tl_title')); if (HIDE) return h('div', { class: 'desk' }, head, stateBox('', 'eye', t('hidden_t'), t('hidden_d'), t('show_amounts'), toggleHide)); tlBox = h('div', { class: 'bday' }); tlFill(); return h('div', { class: 'desk' }, PCM > 1 ? null : head, tlBox); }
function tlFill() { const n = tlNotes().length, tab = TL.tab || (n ? 'got' : 'rep'); TL.tab = tab;
  const all = [tabs([['got', t('tl_1')], ['ask', t('tl_2')], ['rep', t('tl_3')]], tab, (v) => { TL.tab = v; TL.sel = ''; tlDraw(); }), { got: tlGot, ask: tlAsk, rep: tlRep }[tab]()].flat(Infinity).filter(Boolean);
  if (PCM < 2) { tlBox.replaceChildren(...all); return; }
  const L = h('div', null, pageHead(t('tl_title')), all), mo = TL.ask || today().slice(0, 7), one = (id) => tlNotes().concat(tlNotes(true)).find((l) => l[0].id === id), has = [...L.querySelectorAll('[data-id]')].some((e) => e.dataset.id === TL.sel);
  tlBox.replaceChildren(pcTwo(L, (id) => pcSheet(() => (tab === 'got' ? tlNote(one(id)) : tab === 'ask' ? tlAskOne(id, mo) : tlSay(t('tl_wa'), tlRepText(TL.repMo), ''))), tab === 'rep' ? 'rep' : has ? TL.sel : ''));
}
const tlPick = (id, fn) => () => { if (PCM < 2) return fn(); TL.sel = id; tlDraw(); };
function tlGot() {
  const l = tlNotes(), old = tlNotes(true).slice(0, 10), row = (x) => tlItem(x[0].member, (tlThing(x) ? words(tlWhat(x[0])) || '' : cash(tlSum(x))) + ' · ' + (x.map((f) => f.forMonth).filter(Boolean).sort().map(monShort).join(', ') || L('finCat', x[0].category)) + (tlOld(x[0]) ? '' : ' · ' + shortDate(x[0].date)), tlPick(x[0].id, () => tlNote(x)), x[0].ack ? 'check' : 'send', x[0].id);
  return [h('div', { style: 'margin:16px 0' }, dkBtn(t('tl_add'), 'plus', () => payForm(''), 'gold wide')), h('h2', { class: 'sec' }, t('tl_todo'), l.length ? h('span', { class: 'meta' }, l.length) : null), l.length ? [h('div', { class: 'meta' }, t('tl_todo_d')), h('ul', { class: 'dk-list' }, l.map(row))] : h('div', { class: 'meta' }, t('tl_todo_0')),
    old.length ? [h('h2', { class: 'sec' }, t('tl_done')), h('ul', { class: 'dk-list' }, old.map(row))] : null];
}
function tlAsk() {
  const mo = TL.ask || today().slice(0, 7), g = feeGrid('payers'), on = g.people.filter((n) => (memberOf(n) || {}).status !== 'inactive'), last = (n) => feePayments().filter((f) => f.member === n && f.forMonth < mo).map((f) => f.forMonth).sort().pop() || '', no = on.filter((n) => !g.paid(n, mo)), asked = ((D.Till || {}).ask || {})[mo] || {}, back = plusMonth(mo, -2);
  const now = no.filter((n) => last(n) >= back), far = no.filter((n) => last(n) < back), row = (n) => tlItem(n, [last(n) ? t('tl_last', monthName(last(n))) : '', asked[n] ? t('tl_asked', shortDate(asked[n])) : ''].filter(Boolean).join(' · '), tlPick(n, () => tlAskOne(n, mo)), asked[n] ? 'check' : 'send', n);
  return [tlMonths(3, 'ask', mo), h('div', { class: 'bd-big' }, h('b', null, on.length - no.length), h('span', null, t('tl_gave', no.length))), dkBtn(t('tl_group'), 'share', () => tlSay(t('tl_group'), tlAskAll(mo, on.length - no.length), ''), 'gold wide'),
    now.length ? [h('h2', { class: 'sec' }, t('tl_ask1')), h('div', { class: 'meta' }, t(VOLUNTARY ? 'tl_soft' : 'tl_rule')), h('ul', { class: 'dk-list' }, now.map(row))] : null, far.length ? [h('h2', { class: 'sec' }, t('tl_far')), h('ul', { class: 'dk-list' }, far.map(row))] : null];
}
const tlAskAll = (mo, n) => { const got = tlSum(feePayments().filter((f) => f.forMonth === mo)), rate = tlRs(D.settings.monthlyFee || 500); return ['🌱 *හෙට දැක්ම පදනම: ' + siMonth(mo) + (VOLUNTARY ? ' දායකත්වය*' : ' සාමාජික ගාස්තුව*'), '', n ? 'මේ වන විට ' + n + ' දෙනෙකුගෙන් ' + tlRs(got) + 'ක් ලැබී ඇත. ඒ සියලු දෙනාට ස්තූතියි.' : '', '', VOLUNTARY ? 'තවත් දායක වීමට කැමති අයට මසකට ' + rate + ' බැගින් භාණ්ඩාගාරික ' + dkRole('treasurer') + ' වෙත ලබා දිය හැක. මෙය සම්පූර්ණයෙන්ම ස්වේච්ඡා දායකත්වයකි.' : 'මාසික ගාස්තුව ' + rate + '. කරුණාකර මාසයේ 10 වැනිදාට පෙර සමිතියේ බැංකු ගිණුමට බැර කරන්න (ව්‍යවස්ථාව 7.2).', '', 'ස්තූතියි 🙏'].filter((x, i, a) => x || a[i - 1]).join('\n'); };
function tlSay(title, tx, name, then) { openSheet([h('h3', null, title), h('div', { class: 'block pre dk-note' }, tx), h('div', { class: 'two' }, h('a', { class: 'btn primary', href: tlWa(tx, name), target: '_blank', rel: 'noopener', onclick: () => then && then() }, I('share'), ' WhatsApp'), dkBtn(t('dk_copy'), 'copy', async () => toast(t((await copyText(tx)) ? 'dk_copied' : 'error'))))]); }
function tlAskOne(n, mo) {
  const tx = ['ආයුබෝවන් ' + n + ',', '', VOLUNTARY ? 'හෙට දැක්ම පදනමේ ' + siMonth(mo) + ' දායකත්වය (' + tlRs(D.settings.monthlyFee || 500) + ') පිළිබඳ කාරුණික මතක් කිරීමකි. ඔබට පහසු අවස්ථාවක ලබා දෙන්නේ නම් එය මහත් සහයකි.' : 'හෙට දැක්ම පදනමේ ' + siMonth(mo) + ' සාමාජික ගාස්තුව (' + tlRs(D.settings.monthlyFee || 500) + ') තවම ලැබී නැත. කරුණාකර සමිතියේ බැංකු ගිණුමට බැර කරන්න.', '', 'දැනටමත් ලබා දී ඇත්නම් කරුණාකර දන්වන්න; පරීක්ෂා කර බලන්නම්. ස්තූතියි 🙏', '', dkRole('treasurer'), 'භාණ්ඩාගාරික, හෙට දැක්ම පදනම'].join('\n');
  tlSay(n, tx, n, async () => { try { const r = await api('till', { o: 'ask', m: mo, n }); D.Till = r.till; cache(); tlDraw(); } catch (e) { toast(errMsg(e)); } });
}
function tlRep() {
  const mo = TL.rep || (Number(today().slice(8)) <= 20 ? plusMonth(today().slice(0, 7), -1) : today().slice(0, 7)), d = tlData(mo), box = (a, b) => h('div', null, h('b', null, cash(a)), h('span', null, b)), k = dkArea('tl_kept', (D.Till || {}).kept, 3); k.maxLength = 600;
  k.addEventListener('change', async () => { try { D.Till = (await api('till', { o: 'kept', v: k.value })).till; cache(); toast(t('saved')); } catch (e) { toast(errMsg(e)); } });
  TL.repMo = mo; return [tlMonths(4, 'rep', mo), h('div', { class: 'su-hero tl-sum' }, h('div', { class: 'tiles', style: 'margin-top:0' }, box(d.open, t('tl_open')), box(d.inc, t('income')), box(d.exp, t('expense')), box(d.close, t('tl_close')))),
    h('div', { class: 'toolbar' }, dkBtn(t('tl_pdf'), 'print', () => tlPaper(mo), 'primary wide'), dkBtn(t('tl_wa'), 'share', () => tlSay(t('tl_wa'), tlRepText(mo), ''), 'wide')), h('div', { class: 'meta', style: 'margin:0 0 16px' }, t('tl_rep_d')), dkField(t('tl_kept'), k)];
}

/* ============================== the registration file (v2.10): what is ready, what is left, when the police reports run out ============================== */
let PK = null, pkBox = null;
function viewPack() { pkBox = h('div', { class: 'bday' }); pkFill(); pkDo(); return h('div', { class: 'desk' }, pageHead(t('pk_title')), pkBox); }
async function pkDo(op) { try { PK = await api('pack', op || {}); } catch (e) { if (op || PK) toast(errMsg(e)); else PK = { err: errMsg(e) }; } if (pkBox && pkBox.isConnected) { pkFill(); tieLabels(pkBox); } }
const pkLeft = (l) => l.filter((x) => x.s === 'todo').length;
function pkFill() {
  if (!PK || PK.err) { pkBox.replaceChildren(PK && PK.err ? stateBox('error', 'info', PK.err, '', t('retry'), () => { PK = null; pkFill(); pkDo(); }) : h('div', { class: 'state small' }, h('p', null, t('loading')))); return; }
  const n = pkLeft(PK.todo) + pkLeft(PK.docs), may = PK.may, row = (x) => h('div', { class: 'bd-p' + (x.s === 'ok' ? ' on' : '') }, h('button', { type: 'button', class: 'bd-t', disabled: !may || x.s === 'na', 'aria-pressed': String(x.s === 'ok'), onclick: () => { x.s = x.s === 'ok' ? 'todo' : 'ok'; pkFill(); pkDo({ o: 'set', i: x.i, v: x.s }); } }, h('i', null, x.s === 'ok' ? '✓' : x.s === 'na' ? '–' : ''), h('span', null, (/^\d/.test(x.i) ? x.i + '. ' : '') + x.t, x.s === 'na' || x.n ? h('small', null, x.s === 'na' ? t('pk_na') : x.n) : null)),
    may ? h('button', { type: 'button', class: 'iconbtn dark', 'aria-label': t('edit') + ': ' + x.t, onclick: () => pkEdit(x) }, I('edit')) : null);
  const P = PK.police && PK.police.slice().sort((a, b) => (a.till || '0').localeCompare(b.till || '0')), days = (d) => Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
  pkBox.replaceChildren(...[h('div', { class: 'meta', style: 'margin-bottom:12px' }, PK.to), h('div', { class: 'bd-big' }, h('b', null, PK.given ? '✓' : n), h('span', null, PK.given ? t('pk_given', prettyDate(PK.given)) : t(n ? 'pk_left' : 'pk_ready'), P && P[0] && P[0].till ? h('small', null, t('pk_first', shortDate(P[0].till), days(P[0].till))) : null)),
    h('h2', { class: 'sec' }, t('pk_todo'), h('span', { class: 'meta' }, pkLeft(PK.todo) || '✓')), PK.todo.slice().sort((a, b) => (a.s === 'ok') - (b.s === 'ok')).map(row),
    h('h2', { class: 'sec' }, t('pk_docs'), h('span', { class: 'meta' }, PK.docs.filter((x) => x.s === 'ok').length + ' / ' + PK.docs.filter((x) => x.s !== 'na').length)), PK.docs.map(row),
    P ? [h('h2', { class: 'sec' }, t('pk_police')), P.map((x) => h('div', { class: 'bar2' }, h('span', null, x.name, h('small', { style: 'display:block;color:var(--sub)' }, L('role', x.role))), h('b', { style: x.till && days(x.till) > 30 ? 'font-size:15px' : 'font-size:15px;color:var(--red)' }, x.till ? t('pk_till', shortDate(x.till)) : t('pol_none')))), h('div', { class: 'meta', style: 'margin-top:8px' }, t('pk_police_d'))] : null,
    h('div', { class: 'toolbar', style: 'margin-top:22px' }, dkBtn(t('pk_pdf'), 'print', pkPaper, 'wide'), may ? dkBtn(t(PK.given ? 'pk_undo' : 'pk_give'), 'check', () => pkGive(n), PK.given ? 'wide' : 'gold wide') : null)].flat(Infinity).filter(Boolean)); pcCols(pkBox, 'h2.sec ~ h2.sec', 'h2.sec ~ h2.sec ~ h2.sec, .toolbar');
}
function pkGive(n) {
  const on = PK.given; openSheet([h('h3', null, t(on ? 'pk_undo' : 'pk_give')), h('p', { class: 'meta' }, t(on ? 'pk_undo_q' : n ? 'pk_give_q' : 'pk_give_ok', n)), h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn ghost', onclick: closeSheet }, t('cancel')), h('button', { type: 'button', class: 'btn primary', onclick: () => { closeSheet(); pkDo({ o: 'given', v: on ? '' : today() }); } }, t(on ? 'pk_yes' : 'pk_give')))]);
}
function pkEdit(x) {
  const no = dkArea('pk_n', x.n, 3); let s = x.s; no.maxLength = 300; const box = h('div', { class: 'mchips', role: 'group', 'aria-label': t('status') }), dr = () => box.replaceChildren(...[['ok', 'pk_s_ok'], ['todo', 'pk_s_todo'], ['na', 'pk_na']].map(([k, l]) => h('button', { type: 'button', class: 'mchip' + (s === k ? ' on' : ''), 'aria-pressed': String(s === k), onclick: () => { s = k; dr(); } }, t(l)))); dr();
  openSheet([h('h3', null, x.t), box, h('div', { style: 'height:14px' }), dkField(t('notes'), no), h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn ghost', onclick: closeSheet }, t('cancel')), h('button', { type: 'button', class: 'btn primary', onclick: async () => { const v = no.value.trim(), a = s !== x.s, b = v !== x.n; closeSheet(); if (a) await pkDo({ o: 'set', i: x.i, v: s }); if (b) await pkDo({ o: 'note', i: x.i, v }); } }, t('save')))]);
}
/** goes with the documents: the office signs our copy */
function pkPaper() { const l = PK.docs.filter((x) => x.s === 'ok'); paperOf('භාර දෙන ලේඛන ලැයිස්තුව', [h('p', null, PK.to + ' වෙත'), h('p', null, 'හෙට දැක්ම පදනම, 1980 අංක 31 දරන ස්වේච්ඡා සමාජ සේවා සංවිධාන පනත යටතේ ලියාපදිංචි කිරීම සඳහා පහත ලේඛන භාර දෙන ලදී.'), table(['අංකය', 'ලේඛනය', 'ලැබුණා'], l.map((x) => [x.i, x.t, '☐'])), h('table', { class: 'pk-sign' }, h('tbody', null, [['භාර දුන්නේ', 'භාර ගත්තේ'], ['නම:', 'නම සහ තනතුර:'], ['දිනය:', 'දිනය:'], ['අත්සන:', 'අත්සන සහ නිල මුද්‍රාව:']].map((r, i) => h('tr', null, r.map((c) => h(i ? 'td' : 'th', null, c))))))], null, true); }

/* ============================== birthdays (v2.15): the day and the month, never the year ============================== */
const bqAll = () => { try { return (D && !D.basic && JSON.parse(ls.get('hd_bday') || 'null')) || null; } catch (e) { return null; } };
let BQL = false;
async function bqLoad(b) { if (!D || D.basic || BQL) return; const c = bqAll(); if (!b && c && c.day === today() && (c.l || []).every((x) => x.f)) return; BQL = true; try { const r = await api('birthdays', b && b.o ? b : {}); ls.set('hd_bday', JSON.stringify(Object.assign({ day: today() }, r))); if (route().a === 'Birthdays' || (route().a === 'home' && !sheetEl)) paint(); } catch (e) { if (b) toast(errMsg(e)); } finally { BQL = false; } }
/** the next time the day comes round; 29 February is kept on the 28th in other years */
const bqNext = (md) => { const at = (y) => { const s = y + '-' + md, leap = new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1; return md === '02-29' && !leap ? y + '-02-28' : s; }, y = Number(today().slice(0, 4)); return at(y) >= today() ? at(y) : at(y + 1); };
const bqList = () => ((bqAll() || {}).l || []).map((x) => ({ n: x.n, f: x.f || x.n, d: bqNext(x.d) })).sort((a, b) => a.d.localeCompare(b.d) || a.n.localeCompare(b.n)), bqSent = (x) => (ls.get('hd_wish') || '').split(',').includes(x.d + x.n), bqDue = () => (D.basic ? [] : bqList().filter((x) => x.d === today() && x.n !== me() && !bqSent(x)));
const bqDays = (d) => Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
const BQ_TX = (n) => ['🎂 *සුබ උපන්දිනයක් ' + n + '!*', '', 'හෙට දැක්ම පදනමේ අප සියලු දෙනාගෙන් හදපිරි සුබ පැතුම්.', 'නිදුක් නිරෝගී සුවය සහ සතුට සමඟින්, ඔබේ සියලු යහපත් සිහින සැබෑ වේවා! 🎉'];   // the same words for everybody
function bqWish(x) {
  const pre = h('div', { class: 'block pre dk-note' }), wa = h('a', { class: 'btn primary', target: '_blank', rel: 'noopener', onclick: () => { ls.set('hd_wish', (ls.get('hd_wish') || '').split(',').concat(x.d + x.n).slice(-20).join(',')); setTimeout(() => { closeSheet(); render(); }, 600); } }, I('share'), ' WhatsApp'), tx = () => BQ_TX(x.f).join('\n'), draw = () => { pre.textContent = tx(); wa.href = 'https://wa.me/?text=' + encodeURIComponent(tx()); }, cv = h('canvas', { class: 'bq-pic', width: 1080, height: 1080, role: 'img', 'aria-label': t('bd2_pic') + ': ' + x.n }); draw(); bqPic(cv, x.f);
  openSheet([h('h3', null, t('bd2_wish')), pre, h('div', { class: 'two' }, wa, dkBtn(t('dk_copy'), 'copy', async () => toast(t((await copyText(tx())) ? 'dk_copied' : 'error')))), h('div', { style: 'height:18px' }), cv, dkBtn(t('bd2_get'), 'download', () => bqShare(cv, x.n), 'gold wide')]);
}
/** a picture with the name, drawn here in the phone */
async function bqPic(cv, n) {
  const c = cv.getContext('2d'), W = 1080; try { await Promise.all([document.fonts.load('600 90px "Abhaya HD"', 'සුබ'), document.fonts.load('600 40px "Noto HD"', 'සුබ')]); } catch (e) {}
  const g = c.createLinearGradient(0, 0, 0, W); g.addColorStop(0, '#0B1933'); g.addColorStop(1, '#19356A'); c.fillStyle = g; c.fillRect(0, 0, W, W); c.strokeStyle = '#D6B77A'; c.lineWidth = 3; c.strokeRect(44, 44, W - 88, W - 88); c.lineWidth = 1; c.strokeRect(58, 58, W - 116, W - 116);
  const col = ['#D6B77A', '#F4DDAE', '#7FA3E0', '#E8A6A0', '#9BD3B8']; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 110; i++) { const x = 80 + rnd() * (W - 160), y = 80 + rnd() * (W - 160); if (x > 170 && x < 910 && y > 170 && y < 975) continue; c.save(); c.translate(x, y); c.rotate(rnd() * 6.3); c.fillStyle = col[i % 5]; c.globalAlpha = .85; if (i % 3) c.fillRect(-9, -4, 18, 8); else { c.beginPath(); c.arc(0, 0, 6, 0, 7); c.fill(); } c.restore(); }
  // the cake
  const bar = (x, y, w, h2, r, f) => { c.fillStyle = f; c.beginPath(); c.roundRect(x, y, w, h2, r); c.fill(); };
  [-70, 0, 70].forEach((d) => { bar(533 + d, 232, 14, 66, 5, '#F4DDAE'); c.fillStyle = '#FFB648'; c.beginPath(); c.moveTo(540 + d, 186); c.quadraticCurveTo(562 + d, 214, 540 + d, 228); c.quadraticCurveTo(518 + d, 214, 540 + d, 186); c.fill(); });
  bar(420, 296, 240, 84, [20, 20, 0, 0], '#F6EDDB'); bar(370, 376, 340, 100, [20, 20, 0, 0], '#E8C686'); bar(330, 474, 420, 14, 7, '#D6B77A'); c.fillStyle = '#C8655C'; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(400 + i * 56, 380, 13, 0, 7); c.fill(); }
  c.textAlign = 'center'; const font = (w, z) => { c.font = w + ' ' + z + 'px "Abhaya HD","Noto HD","Noto Sans Sinhala","Iskoola Pota",serif'; }, fit = (tx, z, max) => { font(600, z); while (c.measureText(tx).width > max && z > 34) { z -= 3; font(600, z); } };
  c.fillStyle = '#F4DDAE'; fit('සුබ උපන්දිනයක්', 92, 860); c.fillText('සුබ උපන්දිනයක්', 540, 628);
  c.fillStyle = '#FFFFFF'; fit(n + '!', 132, 840); c.fillText(n + '!', 540, 790); c.fillStyle = '#D6B77A'; c.fillRect(480, 880, 120, 2); font(600, 40); c.fillText('හෙට දැක්ම පදනම', 540, 944);
}
async function bqShare(cv, n) {
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png')), f = new File([blob], 'subha-upandinayak.png', { type: 'image/png' });
  try { if (navigator.canShare && navigator.canShare({ files: [f] }) && !isPC()) return await navigator.share({ files: [f] }); } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = h('a', { href: URL.createObjectURL(blob), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function viewBirthdays() {
  const c = bqAll(), l = bqList(), wait = !c; if (wait) bqLoad(); let mo = '';
  const when = (d) => { const n = bqDays(d); return n === 0 ? t('f_today') : n === 1 ? t('bd2_tom') : n < 31 ? t('days_left', n) : ''; }, row = (x) => { const n = bqDays(x.d), m = x.d.slice(0, 7), hd = m !== mo ? h('h2', { class: 'sec' }, monthName(m)) : null; mo = m;
    return [hd, h('button', { type: 'button', class: 'item bq-r' + (n === 0 ? ' now' : ''), onclick: () => bqOpen(x, c) }, h('span', { class: 'bq-d' }, Number(x.d.slice(8))), h('span', null, x.n, h('small', null, when(x.d))), I('chev'))]; };
  return h('div', { style: 'max-width:760px' }, h('div', { class: 'pagehead' }, h('h1', null, t('bd2_t'))), wait ? h('div', { class: 'skel' }) : l.length ? l.map(row) : emptyBox(t('bd2_none')),
    c && c.miss && c.miss.length ? h('div', { class: 'block', style: 'margin-top:26px' }, h('h4', null, t('bd2_miss', c.miss.length)), c.miss.map((n) => h('div', { class: 'rv-p' }, h('span', null, n), h('button', { type: 'button', class: 'mchip', onclick: () => bqDay(n) }, t('bd2_set'))))) : null,
    c && c.hid && c.hid.length ? h('div', { class: 'block' }, h('h4', null, t('bd2_hid')), c.hid.map((n) => h('div', { class: 'rv-p' }, h('span', null, n), h('button', { type: 'button', class: 'mchip', onclick: () => bqLoad({ o: 'show', n }) }, t('bd2_show'))))) : null, h('p', { class: 'meta', style: 'margin-top:20px' }, t('bd2_note')));
}
function bqOpen(x, c) {
  const may = c && c.may; if (!may) return bqWish(x);
  openSheet([h('h3', null, x.n), h('p', { class: 'meta' }, shortDate(x.d)), dkBtn(t('bd2_wish'), 'share', () => { closeSheet(); setTimeout(() => bqWish(x), 60); }, 'primary wide'), h('button', { type: 'button', class: 'btn', style: 'width:100%;margin-top:10px', onclick: () => { closeSheet(); bqLoad({ o: 'hide', n: x.n }); } }, I('eyeoff'), t('bd2_hide')), h('button', { type: 'button', class: 'btn', style: 'width:100%;margin-top:10px', onclick: () => bqDay(x.n, x.d) }, I('edit'), t('bd2_fix'))]);
}
/** only the day and the month: enough for a wish, and the year stays with the person */
function bqDay(n, d) {
  const m = exSel('bq_m', [['', '—']].concat(MONTHS[lang].map((x, i) => [String(i + 1).padStart(2, '0'), x])), d ? d.slice(5, 7) : ''), y = exSel('bq_y', [['', '—']].concat(Array.from({ length: 31 }, (x, i) => [String(i + 1).padStart(2, '0'), String(i + 1)])), d ? d.slice(8) : '');
  exSheet(t('bd2_set'), [h('p', { class: 'meta' }, n), h('div', { class: 'two' }, dkField(t('bd2_m') + ' *', m), dkField(t('bd2_d') + ' *', y))], 'save', () => (!m.value ? [m, t('bd2_m')] : !y.value || Number(y.value) > new Date(Date.UTC(2024, Number(m.value), 0)).getUTCDate() ? [y, t('bd2_d')] : null), async () => { const r = await api('birthdays', { o: 'day', n, d: m.value + '-' + y.value }); ls.set('hd_bday', JSON.stringify(Object.assign({ day: today() }, r))); closeSheet(); render(); toast(t('saved')); });
}

/* ============================== who comes to a meeting (v2.15): two buttons, one press ============================== */
const rvOf = (m) => (D.Rsvp || []).filter((r) => r.m === m.id), rvA = (m) => (rvOf(m).find((r) => r.n === me()) || {}).a || '', rvN = (m, a) => rvOf(m).filter((r) => r.a === a).length;
let RVB = '';
async function rvSet(m, a, n) {
  const k = m.id + '|' + (n || ''); if (RVB === k) return false; RVB = k;
  try { const l = await api('coming', { m: m.id, a, n }); D.Rsvp = (D.Rsvp || []).filter((r) => r.m !== m.id).concat(l); cache(); if (!n) { buzz(); toast(t(a === 'y' ? 'rv_ok_y' : 'rv_ok_n')); render(); } return true; } catch (e) { toast(errMsg(e)); return false; } finally { RVB = ''; }
}
function rvBox(m, small) {
  const a = rvA(m), b = (v, icon, label) => h('button', { type: 'button', class: 'rv-b ' + v + (a === v ? ' on' : ''), 'aria-pressed': String(a === v), onclick: (e) => { e.stopPropagation(); if (a !== v) { e.currentTarget.parentNode.classList.add('busy'); rvSet(m, v).then((ok) => { if (!ok) render(); }); } } }, a === v ? I(icon) : null, t(label));
  return h('div', { class: 'rv' }, h('div', { class: 'two', role: 'group', 'aria-label': t('rv_q') }, b('y', 'check', 'rv_y'), b('n', 'x', 'rv_n')), small && rvN(m, 'y') ? h('div', { class: 'meta' }, t('rv_count', rvN(m, 'y'))) : null);
}
const rvNext = () => D.Meetings.filter((m) => m.date >= today() && m.date <= plusDays(30) && !rvA(m)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
function rvHome() { const m = rvNext(); return m ? h('div', { class: 'rv-card' }, h('button', { type: 'button', onclick: () => go('#/Meetings/' + m.id) }, I('meet'), h('span', null, t('rv_q'), h('small', null, m.title + ' · ' + shortDate(m.date) + (m.time ? ' · ' + clock(m.time) : ''))), I('chev')), rvBox(m)) : null; }
/* On the page of the meeting: who comes, who does not, who has not said. For the office holders by name. */
function rvPage(m) {
  const l = rvOf(m), y = rvN(m, 'y'), n = rvN(m, 'n'), need = 10, big = meetKind(m) === 'sabha', said = new Set(l.map((r) => r.n)), wait = (D.users || []).map((u) => u.name).filter((x) => !said.has(x)), names = (a) => l.filter((r) => r.a === a).map((r) => r.n).filter(Boolean), line = (k, v) => (v.length ? h('div', { class: 'rv-n' }, h('small', null, t(k, v.length)), v.join(', ')) : null);
  return h('div', { class: 'block' }, h('h4', null, t('rv_q')), rvBox(m), h('div', { class: 'rv-sum' }, h('span', null, h('b', null, y), t('rv_y')), h('span', null, h('b', null, n), t('rv_n'))),
    big && !D.basic ? h('div', { class: 'meta' }, y >= need ? t('rv_enough') : t('rv_need', need, need - y)) : null, D.basic ? null : [line('rv_ly', names('y')), line('rv_ln', names('n')), line('rv_lw', wait)],
    dkMay() ? h('button', { type: 'button', class: 'btn', style: 'width:100%;margin-top:12px', onclick: () => rvOthers(m) }, I('phone'), t('rv_others')) : null);
}
function rvOthers(m) {
  const box = h('div'), all = people().filter((n) => n !== me() && (memberOf(n) || {}).status !== 'inactive'), draw = () => box.replaceChildren(...all.map((n) => { const r = rvOf(m).find((x) => x.n === n), own = r && !r.by, b = (v, label) => h('button', { type: 'button', class: 'mchip' + (r && r.a === v ? ' on' : ''), disabled: !!own, 'aria-pressed': String(!!r && r.a === v), 'aria-label': n + ': ' + t(label), onclick: async (e) => { e.currentTarget.disabled = true; await rvSet(m, r && r.a === v ? '' : v, n); draw(); } }, t(label));
    return h('div', { class: 'rv-p' }, h('span', null, n, own ? h('small', null, t('rv_own')) : null), b('y', 'rv_y'), b('n', 'rv_n')); })); draw();
  openSheet([h('h3', null, t('rv_others')), h('p', { class: 'meta' }, t('rv_others_d')), box, h('button', { type: 'button', class: 'btn primary', style: 'width:100%;margin-top:16px', onclick: () => { closeSheet(); render(); } }, t('rv_done'))]);
}

/* ============================== what is to be spent (v2.15): asked for, agreed to, paid ============================== */
const exBoss = () => !!D.me && ['chair', 'vicechair'].includes(D.me.role), exCan = (x) => x.status === 'new' && exBoss() && x.createdBy !== me(), exPay = (x) => x.status === 'ok' && canDo('Finance');
const exMine = () => (D.basic ? [] : (D.Spend || []).filter((x) => exCan(x) || (x.status === 'ok' && !!D.me && D.me.role === 'treasurer')).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
const EX_C = { new: 'amber', ok: 'gold', paid: 'green', no: 'red', off: 'gray' }, exBadge = (x) => h('span', { class: 'badge ' + EX_C[x.status] }, t('ex_s_' + x.status));
const exCard = (x) => h('div', { class: 'card', 'data-id': x.id, onclick: () => go('#/Spend/' + x.id) }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't' }, words(x.title)), h('div', { class: 'meta' }, h('span', null, I('user'), x.createdBy), h('span', null, shortDate(x.createdAt)), x.no ? h('span', null, x.no) : null)), h('div', { style: 'text-align:right' }, h('div', { class: 'amt' }, cash(x.amount)), exBadge(x))));
function viewSpend() {
  const l = (D.Spend || []).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))), part = (k, f) => { const r = l.filter(f); return r.length ? h('section', null, h('h2', { class: 'sec' }, t(k), h('span', { class: 'meta' }, r.length)), r.map(exCard)) : null; };
  return h('div', null, h('div', { class: 'pagehead' }, h('h1', null, t('ex_t')), h('div', { class: 'ph-actions' }, h('button', { class: 'pill-btn main', onclick: () => exForm() }, I('plus'), t('add')))),
    l.length ? [part('ex_g_new', (x) => x.status === 'new'), part('ex_g_ok', (x) => x.status === 'ok'), part('ex_g_done', (x) => ['paid', 'no', 'off'].includes(x.status))] : stateBox('', 'file', t('ex_none'), t('ex_none_d'), t('ex_new'), () => exForm()));
}
async function exDo(b, msg) { const r = await api('spend', b); D.Spend = D.Spend || []; upsert('Spend', r.row); if (r.finance) upsert('Finance', r.finance); cache(); closeSheet(); if (b.o === 'add') go('#/Spend/' + r.row.id); else render(); toast(t(msg || 'saved')); }
/** a small form: the fields, what is wrong with them, and what to do */
function exSheet(title, body, label, check, run, cls) {
  const er = h('div', { class: 'err', role: 'alert' }), bt = h('button', { type: 'submit', class: 'btn ' + (cls || 'primary') }, t(label));
  openSheet([h('h3', null, title), h('form', { oninput: () => { er.textContent = ''; }, onsubmit: async (e) => { e.preventDefault(); const bad = check(); if (bad) { er.textContent = t('field_need') + ': ' + bad[1]; bad[0].focus(); return; } bt.disabled = true; try { await run(); } catch (x) { bt.disabled = false; er.textContent = errMsg(x); if (/changed_elsewhere/.test(String(x && x.message))) load(true); } } },
    body, er, h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn ghost', onclick: closeSheet }, t('cancel')), bt))]);
}
const exIn = (id, type, v, more) => h('input', Object.assign({ id, type, value: v == null ? '' : v }, more || {})), exSel = (id, list, v) => { const s = h('select', { id }, list.map(([k, l]) => h('option', { value: k }, l))); s.value = v || list[0][0]; return s; };
function exForm(x) {
  if (x && HIDE) return reveal(() => exForm2(x)); return exForm2(x);
}
function exForm2(x) {
  const w = x || {}, a = exIn('ex_a', 'text', w.title, { maxlength: '160' }), b = exIn('ex_b', 'number', w.amount, { inputmode: 'decimal', step: 'any', min: '0' }), c = exIn('ex_c', 'text', w.payee, { maxlength: '120' }), p = exSel('ex_p', [['', '—']].concat((D.Projects || []).map((q) => [q.id, q.title])), w.projectId), n = dkArea('ex_n', w.note, 3); n.maxLength = 600;
  exSheet(t(x ? 'edit' : 'ex_new'), [dkField(t('ex_what') + ' *', a), dkField(t('ex_amt') + ' *', b), dkField(t('ex_payee'), c), dkField(t('project'), p), dkField(t('ex_why'), n)], x ? 'save' : 'ex_send', () => (!a.value.trim() ? [a, t('ex_what')] : !(Number(b.value) > 0) ? [b, t('ex_amt')] : null),
    () => exDo({ o: x ? 'edit' : 'add', id: w.id, title: a.value, amount: b.value, payee: c.value, projectId: p.value, note: n.value }, x ? 'saved' : 'ex_sent'));
}
const EX_WHERE = ['මාසික මහා සභා රැස්වීම', 'කාරක සභා රැස්වීම', 'කාරක සභාව (WhatsApp / දුරකථනයෙන්)'];
function exOk(x) {
  const w = exSel('ex_w', [['', '— ' + t('wh_pick') + ' —']].concat(EX_WHERE.map((k) => [k, k]))), d = exIn('ex_d', 'date', '', { max: today() });
  exSheet(t('ex_ok'), [h('div', { class: 'block mark' }, h('b', null, x.title), h('div', null, money(x.amount))), h('p', { class: 'meta' }, t('ex_rule')), dkField(t('ex_where') + ' *', w), dkField(t('ex_when') + ' *', d)], 'ex_ok', () => (!w.value ? [w, t('ex_where')] : !d.value || d.value > today() ? [d, t('ex_when')] : null), () => exDo({ o: 'ok', id: x.id, seen: x.amount, where: w.value, whereDate: d.value }, 'ex_ok_done'));
}
function exNo(x, o) { const n = dkArea('ex_y', '', 3); n.maxLength = 400; exSheet(t(o === 'no' ? 'ex_no' : 'ex_off'), [h('p', { class: 'meta' }, words(x.title)), o === 'off' && x.no ? h('p', { class: 'meta' }, t('ex_off_d', x.no)) : null, dkField(t('ex_reason') + ' *', n)], o === 'no' ? 'ex_no' : 'ex_off', () => (n.value.trim() ? null : [n, t('ex_reason')]), () => exDo({ o, id: x.id, why: n.value }), 'danger'); }
function exPaid(x) {
  const d = exIn('ex_d', 'date', today(), { max: today() }), w = exSel('ex_h', [['cash', t('ex_cash')], ['bank', t('ex_bank')]]), c = exSel('ex_k', ['project', 'admin', 'other'].map((k) => [k, L('finCat', k)]), x.projectId ? 'project' : 'admin'), b = exSel('ex_l', [['yes', t('ex_bill_y')], ['no', t('ex_bill_n')]]);
  exSheet(t('ex_pay'), [h('div', { class: 'block mark' }, h('b', null, x.title), h('div', null, money(x.amount))), dkField(t('ex_paid_on') + ' *', d), dkField(t('ex_how'), w), dkField(t('ex_bill'), b), dkField(t('category'), c), h('p', { class: 'meta' }, t('ex_pay_d'))], 'ex_pay_do', () => (!d.value || d.value > today() ? [d, t('ex_paid_on')] : null), () => exDo({ o: 'pay', id: x.id, paidOn: d.value, how: w.value, bill: b.value, category: c.value }, 'ex_paid_done'));
}
function exOne(id) {
  const x = findItem('Spend', id); if (!x) return emptyBox(); const own = x.createdBy === me(), p = x.projectId && findItem('Projects', x.projectId), st = [['ex_1', true], ['ex_2', ['ok', 'paid'].includes(x.status)], ['ex_3', x.status === 'paid']], now = st.findIndex((s) => !s[1]), live = x.status === 'new' || x.status === 'ok', kv = (l) => h('div', { class: 'kv', style: 'margin:0' }, l.filter((k) => k[1]).map(([k, v]) => h('div', null, h('small', null, k), h('b', null, v))));
  const left = h('div', { class: 'stack' }, h('div', { class: 'detail-head', style: 'margin:0' }, h('div', { class: 'row' }, exBadge(x), x.no ? h('span', { class: 'badge' }, x.no) : null), h('h2', null, words(x.title)), h('div', { class: 'ex-amt' }, cash(x.amount)), HIDE ? h('button', { class: 'linkbtn', onclick: toggleHide }, I('eye'), t('show_amounts')) : null,
    kv([[t('ex_by'), x.createdBy], [t('date'), prettyDate(x.createdAt)], [t('ex_payee'), x.payee], [t('project'), p && p.title], [t(x.status === 'no' ? 'ex_no_by' : 'ex_ok_by'), x.okBy], [t('ex_where'), x.where ? x.where + ' · ' + prettyDate(x.whereDate) : ''], [t('ex_paid_on'), x.paidOn ? prettyDate(x.paidOn) + ' · ' + t(x.how === 'bank' ? 'ex_bank' : 'ex_cash') : '']])),
    live || x.status === 'paid' ? h('ol', { class: 'track' }, st.map(([k, ok], i) => h('li', { class: ok ? 'ok' : i === now ? 'now' : null, 'aria-current': i === now ? 'step' : null }, h('i', null, ok ? I('check') : i + 1), t(k)))) : null,
    x.why && !live ? h('div', { class: 'block mark' }, h('h4', null, t('ex_reason')), h('div', { class: 'txt' }, x.why)) : null, x.note ? h('div', { class: 'block' }, h('h4', null, t('ex_why')), h('div', { class: 'txt' }, words(x.note))) : null,
    x.status === 'new' && exBoss() && own ? h('p', { class: 'meta' }, t('ex_own')) : x.status === 'new' && !exBoss() ? h('p', { class: 'meta' }, t('ex_wait')) : null, x.status === 'paid' && x.bill === 'yes' && !filesOf(x.id).length ? h('p', { class: 'meta' }, t('ex_photo')) : null,
    h('div', { class: 'toolbar' }, exCan(x) ? dkBtn(t('ex_ok'), 'check', () => reveal(() => exOk(x)), 'primary wide') : null, exPay(x) ? dkBtn(t('ex_pay'), 'wallet', () => reveal(() => exPaid(x)), 'primary wide') : null, x.no && x.status !== 'off' ? dkBtn(t('ex_voucher') + ' PDF', 'print', () => reveal(() => exPaper(x)), 'gold wide') : null,
      exCan(x) ? dkBtn(t('ex_no'), 'x', () => exNo(x, 'no')) : null, own && x.status === 'new' ? dkBtn(t('edit'), 'edit', () => exForm(x)) : null, live && (own || (exBoss() && x.status === 'ok')) ? dkBtn(t('ex_off'), 'x', () => exNo(x, 'off')) : null, x.financeId && findItem('Finance', x.financeId) ? dkBtn(t('ex_fund'), 'wallet', () => go('#/Finance/' + x.financeId), 'wide') : null));
  return h('div', null, h('div', { class: 'grid' }, left, h('div', { class: 'stack lane' }, filesBlock('Spend', x.id), commentsBlock('Spend', x.id))));
}
/** the voucher: the same as the printed form, already filled in */
function exPaper(x) {
  const p = x.projectId && findItem('Projects', x.projectId), dots = '....................................', box = (on, l) => (on ? '☑ ' : '☐ ') + l, row = (a, b, c, d) => h('tr', null, h('th', null, a), h('td', c ? null : { colspan: '3' }, b || ''), c ? [h('th', null, c), h('td', null, d || '')] : null), paid = x.status === 'paid';
  const sg = (a, b, d) => h('div', null, dots, h('br'), a, h('br'), b, h('br'), 'දිනය: ' + (d || '.......................'));
  paperOf('ගෙවීම් වවුචරය', [h('table', { class: 'ex-v' }, h('tbody', null, row('වවුචර අංකය', x.no, 'දිනය', paid ? prettySi(x.paidOn) : ''), row('ගෙවන්නේ කුමකටද', x.title), row('ව්‍යාපෘතිය', p && p.title), row('මුදල ලබන්නා', x.payee, 'මුදල', tlRs(x.amount)), row('මුදල අකුරින්', ''),
    row('ගෙවූ ආකාරය', box(paid && x.how === 'cash', 'මුදලින්') + '   ' + box(paid && x.how === 'bank', 'බැංකුවෙන්'), 'බිල්පත', box(paid && x.bill === 'yes', 'ඇත') + '   ' + box(paid && x.bill === 'no', 'නැත')), row('අනුමත කළ රැස්වීම', x.where, 'රැස්වීමේ දිනය', prettySi(x.whereDate)), row('ඉල්ලුවේ', x.createdBy, 'App එකේ අනුමත කළේ', x.okBy))),
    h('div', { class: 'ex-sig' }, sg('අනුමත කළේ', 'සභාපති'), sg('ගෙවීම කළේ', 'භාණ්ඩාගාරික'), sg('මුදල ලබාගත්තේ', 'නම: ........................'))], null, true);
}

/* ============================== what the society owns (v2.15): what there is and who keeps it ============================== */
const asLive = () => (D.Assets || []).filter((x) => x.status !== 'off').sort((a, b) => a.no.localeCompare(b.no)), asMine = () => asLive().filter((x) => x.holder === me() && !x.okAt), asMay = () => !D.basic && canDo('Assets');
const asState = (x) => x.status === 'off' ? ['gray', 'as_s_off'] : !x.holder ? ['red', 'as_s_none'] : x.okAt ? ['green', 'as_s_ok'] : ['amber', 'as_s_wait'], asBadge = (x) => h('span', { class: 'badge ' + asState(x)[0] }, t(asState(x)[1]));
const asCard = (x) => h('div', { class: 'card', 'data-id': x.id, onclick: () => go('#/Assets/' + x.id) }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't' }, x.name), h('div', { class: 'meta' }, h('span', null, x.no), x.holder ? h('span', null, I('user'), x.holder) : null)), asBadge(x)));
function viewAssets() {
  const l = asLive(), off = (D.Assets || []).filter((x) => x.status === 'off'), adm = D.me && D.me.admin;
  return h('div', null, h('div', { class: 'pagehead' }, h('h1', null, t('as_t')), h('div', { class: 'ph-actions' }, l.length && !D.basic ? h('button', { class: 'pill-btn ghostish', onclick: asPaper }, I('print'), 'PDF') : null, asMay() ? h('button', { class: 'pill-btn main', onclick: () => asForm() }, I('plus'), t('add')) : null)),
    l.length ? l.map(asCard) : stateBox('', 'inbox', t('as_none'), adm && !off.length ? t('as_first_d') : t('as_none_d'), adm && !off.length ? t('as_first') : null, async (e) => { if (e && e.currentTarget) e.currentTarget.disabled = true; try { await asDo({ o: 'first' }); } catch (x) { toast(errMsg(x)); render(); } }),
    off.length ? h('section', null, h('h2', { class: 'sec' }, t('as_g_off')), off.map(asCard)) : null);
}
async function asDo(b) { const had = new Set((D.Assets || []).map((x) => x.id)); D.Assets = await api('asset', b); cache(); closeSheet(); const n = b.o === 'save' && !b.id && D.Assets.find((x) => !had.has(x.id)); if (n) go('#/Assets/' + n.id); else render(); toast(t('saved')); }
const asWho = (id, v) => h('select', { id }, h('option', { value: '' }, '— ' + t('choose_person') + ' —'), personGroups().map(([label, names]) => h('optgroup', { label }, names.filter((n) => n !== v).map((n) => h('option', { value: n }, n)))));
function asForm(x) {
  const w = x || {}, a = exIn('as_a', 'text', w.name, { maxlength: '120' }), d = exIn('as_d', 'text', w.detail, { maxlength: '300' }), g = exIn('as_g', 'date', w.got, { max: today() }), hs = x ? null : asWho('as_h', ''), m = canDo('Finance'), by = m ? exIn('as_b', 'text', w.gaveBy, { maxlength: '120' }) : null, v = m ? exIn('as_v', 'number', w.value, { inputmode: 'decimal', step: 'any', min: '0' }) : null;
  exSheet(t(x ? 'edit' : 'as_new'), [dkField(t('as_name') + ' *', a), dkField(t('as_detail'), d), hs ? dkField(t('as_holder'), hs) : null, dkField(t('as_got'), g), m ? [dkField(t('as_gave'), by), dkField(t('as_value'), v), h('p', { class: 'meta' }, t('as_priv'))] : null], 'save', () => (a.value.trim() ? null : [a, t('as_name')]), () => asDo(Object.assign({ o: 'save', id: w.id, name: a.value, detail: d.value, got: g.value, holder: hs ? hs.value : undefined }, m ? { gaveBy: by.value, value: v.value } : {})));
}
function asGive(x) { const w = asWho('as_h', x.holder), d = exIn('as_g', 'date', today(), { max: today() }); exSheet(t('as_give'), [h('p', { class: 'meta' }, x.name + (x.holder ? ' · ' + t('as_now', x.holder) : '')), dkField(t('as_to') + ' *', w), dkField(t('date') + ' *', d)], 'as_give', () => (!w.value ? [w, t('as_to')] : !d.value || d.value > today() ? [d, t('date')] : null), () => asDo({ o: 'give', id: x.id, to: w.value, d: d.value })); }
function asOff(x) { const n = dkArea('as_y', '', 3); n.maxLength = 300; exSheet(t('as_off'), [h('p', { class: 'meta' }, x.name + ' · ' + t('as_off_d')), dkField(t('ex_reason') + ' *', n)], 'as_off', () => (n.value.trim() ? null : [n, t('ex_reason')]), () => asDo({ o: 'off', id: x.id, why: n.value }), 'danger'); }
function asOne(id) {
  const x = findItem('Assets', id); if (!x) return emptyBox(); const live = x.status !== 'off', me0 = live && x.holder === me() && !x.okAt, kv = (l) => h('div', { class: 'kv', style: 'margin:0' }, l.filter((k) => k[1]).map(([k, v]) => h('div', null, h('small', null, k), h('b', null, v))));
  return h('div', null, h('div', { class: 'grid' }, h('div', { class: 'stack' }, h('div', { class: 'detail-head', style: 'margin:0' }, h('div', { class: 'row' }, asBadge(x), h('span', { class: 'badge' }, x.no)), h('h2', null, x.name), x.detail ? h('div', { class: 't' }, x.detail) : null, kv([[t('as_holder'), x.holder], [t('as_since'), prettyDate(x.since)], [t('as_got'), prettyDate(x.got)], [t('as_gave'), x.gaveBy], [t('as_value'), x.value ? cash(x.value) : '']])),
    x.why ? h('div', { class: 'block mark' }, h('h4', null, t('ex_reason')), h('div', { class: 'txt' }, x.why)) : null, me0 ? h('div', { class: 'block mark' }, h('h4', null, t('as_q')), h('div', { class: 'meta', style: 'margin-bottom:12px' }, t('as_q_d')), dkBtn(t('as_mine'), 'check', async (e) => { e.currentTarget.disabled = true; try { await asDo({ o: 'mine', id: x.id }); } catch (er) { toast(errMsg(er)); render(); } }, 'primary wide')) : null,
    asMay() && live ? h('div', { class: 'toolbar' }, dkBtn(t('as_give'), 'send', () => asGive(x), 'wide'), dkBtn(t('edit'), 'edit', () => asForm(x)), dkBtn(t('as_off'), 'x', () => asOff(x))) : null),
    h('div', { class: 'stack lane' }, h('section', null, h('h2', { class: 'sec' }, t('as_log')), (x.log || []).length ? (x.log || []).slice().reverse().map((l) => h('div', { class: 'bar2' }, h('span', null, l.to, h('small', { style: 'display:block;color:var(--sub)' }, prettyDate(l.d))), h('span', { class: 'meta' }, l.ok ? '✓ ' + shortDate(l.ok) : t('as_s_wait')))) : emptyBox()))));
}
function asPaper() {
  const all = canDo('Finance');
  paperOf('වත්කම් ලේඛනය', [h('div', { class: 'period' }, prettySi(today()) + ' දිනට'), table(['අංකය', 'වත්කම'].concat(all ? ['පරිත්‍යාග කළේ'] : [], ['භාරය', 'තහවුරු කළේ']), asLive().map((x) => [x.no, x.name + (x.detail ? ' (' + x.detail + ')' : '')].concat(all ? [x.gaveBy || ''] : [], [x.holder || '', x.okAt ? prettySi(x.okAt) : '']))), h('p', { style: 'margin-top:16px' }, 'හෙට දැක්ම පදනමේ කටයුතු සඳහා ලැබී ඇති වත්කම් මෙම ලේඛනයේ නිවැරදිව ඇතුළත් කර ඇති බව සහතික කරමු.')],
    ['ලේකම්', 'භාණ්ඩාගාරික', 'සභාපති'], true);
}

/* ------------------------------------------------------------------ PWA: service worker, updates, install, push */
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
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
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; render(); });
window.addEventListener('appinstalled', () => { installEvt = null; instDone = true; if (ls.get(KEY.code)) toast(t('in_done'), 7000); else renderInstall(); });
async function doInstall() { if (!installEvt) return; installEvt.prompt(); const c = await installEvt.userChoice.catch(() => null); installEvt = null; if (c && c.outcome === 'accepted') instDone = true; render(); }
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.append(s); }); }

/* ------------------------------------------------------------------ boot */
window.addEventListener('online', () => { render(); load(true); });
window.addEventListener('offline', render);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ls.get(KEY.code) && Date.now() - lastLoad > 60000) load(true); });
try { const c = ls.get(KEY.data); if (c && ls.get(KEY.code)) D = JSON.parse(c); } catch (e) {}
render();
if (ls.get(KEY.code)) load(!!D);
registerSW();
if (ls.get(KEY.code) && pushOn()) pushSub(false).catch(() => {});   // a phone can change its address by itself
window.__app = { render, go };
})();
