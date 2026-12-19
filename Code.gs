/**
 * Heta Dakma Foundation – Officials App · Backend API
 * ----------------------------------------------------
 * Google Apps Script bound to the society's Google Sheet.
 * Data: Google Sheets · Files: Google Drive · Meetings/Tasks: Google Calendar
 * E-mail: Gmail · Phone notifications: Firebase Cloud Messaging (optional)
 * Everything runs on the society's free Google account.
 *
 * Deploy as Web app → Execute as: Me · Who has access: Anyone
 * (Every request must carry a valid personal access code – see the "Users" sheet.)
 */

/* The app's Google Sheet. Leave empty when this script was opened from the Sheet (Extensions → Apps Script).
   If the script is a separate project, paste the Sheet's ID here (the long part of its link between /d/ and /edit). */
const SHEET_ID = '';
let SS_ = null;
function ss_() { return SS_ || (SS_ = SpreadsheetApp.getActive() || SpreadsheetApp.openById(SHEET_ID || PropertiesService.getScriptProperties().getProperty('SHEET_ID'))); }

const APP = { si: 'හෙට දැක්ම පදනම', en: 'Heta Dakma Foundation' };

const SCHEMA = {
  Users:    ['name', 'role', 'code', 'email', 'phone', 'lang', 'pushTokens', 'lastSeen'],
  Topics:   ['id', 'title', 'details', 'raisedBy', 'date', 'status', 'decision', 'decisionDate', 'meetingId', 'createdBy', 'createdAt', 'updatedBy', 'updatedAt'],
  Tasks:    ['id', 'title', 'details', 'owner', 'dueDate', 'status', 'priority', 'topicId', 'meetingId', 'createdBy', 'createdAt', 'completedAt', 'eventId'],
  Meetings: ['id', 'title', 'date', 'time', 'place', 'agenda', 'minutes', 'attendance', 'eventId', 'createdBy', 'updatedAt', 'minutesStatus', 'approvedOn'],
  Members:  ['id', 'name', 'role', 'phone', 'email', 'joinedDate', 'status', 'notes', 'nameEn', 'whatsapp'],
  Finance:  ['id', 'date', 'type', 'category', 'description', 'amount', 'member', 'receipt', 'recordedBy', 'recordedAt', 'forMonth'],
  Polls:    ['id', 'question', 'options', 'votes', 'status', 'topicId', 'createdBy', 'createdAt', 'closesOn'],
  Comments: ['id', 'parentType', 'parentId', 'author', 'text', 'at'],
  Files:    ['id', 'parentType', 'parentId', 'name', 'mime', 'driveId', 'url', 'size', 'uploadedBy', 'at'],
  Activity: ['id', 'at', 'who', 'action', 'type', 'refId', 'summary'],
  // ---- society history & knowledge (v1.4)
  Projects: ['id', 'title', 'category', 'status', 'budget', 'owner', 'startDate', 'targetDate', 'description', 'why', 'notes', 'createdBy', 'updatedAt'],
  Registration: ['id', 'date', 'title', 'org', 'status', 'details', 'why', 'nextAction', 'updatedAt'],
  Officers: ['id', 'name', 'position', 'fromDate', 'toDate', 'meetingRef', 'notes'],
  Contacts: ['id', 'name', 'org', 'role', 'phone', 'email', 'stance', 'notes', 'lastContact'],
  Ideas:    ['id', 'title', 'category', 'details', 'proposedBy', 'date', 'status', 'estCost'],
  Pages:    ['id', 'key', 'title', 'body', 'updatedBy', 'updatedAt'],
  Journey:  ['id', 'date', 'title', 'body', 'why', 'result', 'category', 'public', 'updatedBy', 'updatedAt'],
  // ---- confidential member register: NOT sent with getAll, only to privacy-cleared roles
  Private:  ['memberId', 'name', 'nic', 'dob', 'address', 'policeDate', 'policeStation', 'policeRef', 'gnDate', 'gnDivision', 'notes', 'updatedBy', 'updatedAt'],
};
const EDITABLE = ['Topics', 'Tasks', 'Meetings', 'Members', 'Finance', 'Polls', 'Projects', 'Registration', 'Officers', 'Contacts', 'Ideas', 'Journey'];
const PRIVATE_DEFAULT = 'chair,vicechair,secretary';
function canPrivate_(u) { return String(getSetting_('privateAccess') || PRIVATE_DEFAULT).split(',').map(function (x) { return x.trim(); }).indexOf(u.role) >= 0; }
const POLICE_VALID_MONTHS = 6;

const OFFICIALS = [
  ['ප්‍රසන්න මධුසංක', 'chair'],
  ['මානව උයන්ගොඩ', 'vicechair'],
  ['ශ්‍රීමාලි වික්‍රමාරච්චි', 'secretary'],
  ['අනූෂා රත්නායක', 'deputysecretary'],
  ['තරිඳු නුවන් දිසානායක', 'treasurer'],
];

const DEFAULT_SETTINGS = [
  ['calendarId', '', 'සමිතියේ Gmail ලිපිනය / Society Gmail (Google Calendar). හිස් = Calendar නැත'],
  ['reminderDays', '3', 'කාර්යයක අවසන් දිනයට දින කීයකට පෙර මතක් කරන්නද / Days before due date to remind'],
  ['openingBalance', '0', 'ආරම්භක ශේෂය (රු.) / Opening balance (Rs.)'],
  ['emailNotifications', 'yes', 'Email දැනුම්දීම් / Email notifications (yes/no)'],
  ['appUrl', '', 'App එකේ link එක / App URL (for notification links)'],
  ['driveFolderId', '', 'ගොනු ගබඩා කරන Drive folder (setup මගින්) / Drive folder for files'],
  ['privateAccess', PRIVATE_DEFAULT, 'රහසිගත නාම ලේඛනය බැලිය හැකි තනතුරු / Roles that can open the confidential register'],
  ['policeValidMonths', '6', 'පොලිස් වාර්තාවක වලංගු කාලය (මාස) / Police report validity (months)'],
  ['monthlyFee', '500', 'මාසික සාමාජික ගාස්තුව / දායකත්වය (රු.) / Monthly fee (Rs.)'],
  ['feeStartMonth', '2026-07', 'ගාස්තු ගණනය ආරම්භ මාසය (YYYY-MM) / First month of fees'],
  ['geminiModel', 'gemini-2.5-flash', 'AI වාර්තා සඳහා Gemini model එක / Gemini model for AI reports'],
];

/* ============================== SETUP ============================== */

/** Run once from the Apps Script editor (▶ Run → setup). */
function setup() {
  const ss = ss_();
  Object.keys(SCHEMA).forEach(function (name) {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, SCHEMA[name].length).setValues([SCHEMA[name]]).setFontWeight('bold').setBackground('#E8EEF6');
      sh.setFrozenRows(1);
    } else {
      // add any new columns from a newer app version (safe to re-run)
      sh.getRange(1, 1, 1, SCHEMA[name].length).setValues([SCHEMA[name]]).setFontWeight('bold').setBackground('#E8EEF6');
    }
    sh.getRange('A:Z').setNumberFormat('@');
  });
  // keep the confidential register out of casual view in the spreadsheet too
  try { const pv = ss.getSheetByName('Private'); pv.setTabColor('#B8322A'); pv.hideSheet(); } catch (e) {}
  let st = ss.getSheetByName('Settings');
  if (!st) {
    st = ss.insertSheet('Settings');
    st.getRange(1, 1, 1, 3).setValues([['key', 'value', 'note']]).setFontWeight('bold').setBackground('#E8EEF6');
    st.getRange(2, 1, DEFAULT_SETTINGS.length, 3).setValues(DEFAULT_SETTINGS);
    st.getRange('A:C').setNumberFormat('@');
    st.setColumnWidth(2, 360); st.setColumnWidth(3, 460);
  } else {
    const have = settingsMap_();
    DEFAULT_SETTINGS.forEach(function (r) { if (!(r[0] in have)) st.appendRow(r); });
  }
  const me = Session.getEffectiveUser().getEmail();
  if (!getSetting_('calendarId')) setSetting_('calendarId', me);
  if (!getSetting_('driveFolderId')) {
    const folder = DriveApp.createFolder('හෙට දැක්ම App – ගොනු (Files)');
    setSetting_('driveFolderId', folder.getId());
  }
  // Officials + personal access codes
  const us = ss.getSheetByName('Users');
  if (us.getLastRow() < 2) {
    us.getRange(2, 1, OFFICIALS.length, 2).setValues(OFFICIALS);
  }
  generateCodes();
  // Daily reminders at 7 AM
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyReminders') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyReminders').timeBased().everyDays(1).atHour(7).create();
  ['Sheet1', 'පත්‍රය1'].forEach(function (n) { const s = ss.getSheetByName(n); if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s); });
  return 'Setup complete ✓';
}

/** Gives every user without a code a new 6-character personal access code. Re-run after adding users. */
function generateCodes() {
  const sh = ss_().getSheetByName('Users');
  const n = sh.getLastRow() - 1;
  if (n < 1) return;
  const rng = sh.getRange(2, 1, n, 3), vals = rng.getDisplayValues();
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  vals.forEach(function (r) {
    if (r[0] && !r[2]) {
      let c = ''; for (let i = 0; i < 6; i++) c += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
      r[2] = c;
    }
  });
  rng.setValues(vals);
}

/** Change one person's code (e.g. if a phone is lost): set the cell empty in "Users" and run generateCodes(). */

/* ============================== SETTINGS ============================== */

function settingsMap_() {
  const st = ss_().getSheetByName('Settings');
  const out = {};
  if (!st || st.getLastRow() < 2) return out;
  st.getRange(2, 1, st.getLastRow() - 1, 2).getDisplayValues().forEach(function (r) { out[r[0]] = r[1]; });
  return out;
}
function getSetting_(k) { return settingsMap_()[k] || ''; }
function setSetting_(k, v) {
  const st = ss_().getSheetByName('Settings');
  const n = Math.max(st.getLastRow() - 1, 1);
  const keys = st.getRange(2, 1, n, 1).getDisplayValues();
  for (let i = 0; i < keys.length; i++) if (keys[i][0] === k) { st.getRange(i + 2, 2).setValue(v); return; }
  st.appendRow([k, v, '']);
}

/* ============================== HTTP ============================== */

function doGet(e) {
  // Public, read-only: the society's journey for members (journey.html). Only rows marked public; no login needed.
  if (e && e.parameter && e.parameter.journey) {
    const cols = ['date', 'title', 'body', 'why', 'result', 'category'];
    const items = readAll_('Journey').filter(function (r) { return r.public !== 'no' && r.title; })
      .map(function (r) { const o = {}; cols.forEach(function (k) { o[k] = r[k]; }); return o; })
      
      .sort(function (a, b) { const k = function (d) { d = String(d || ''); return d.length === 7 ? d + '-15' : d; }; return k(a.date).localeCompare(k(b.date)); });
    return json_({ ok: true, app: APP, items: items, updated: now_() });
  }
  return json_({ ok: true, app: APP.en, message: 'API is running. Open the app link, not this one.' });
}

function doPost(e) {
  let body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ ok: false, error: 'bad_request' }); }
  try {
    const user = auth_(body.code);
    const fn = API[body.action];
    if (!fn) throw new Error('unknown_action');
    return json_({ ok: true, data: fn(user, body) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ============================== AUTH ============================== */

function users_() { return readAll_('Users').filter(function (u) { return u.name; }); }

function auth_(code) {
  code = String(code || '').trim().toUpperCase();
  if (!code) throw new Error('auth_required');
  const u = users_().filter(function (x) { return String(x.code).toUpperCase() === code; })[0];
  if (!u) throw new Error('auth_invalid');
  return u;
}

function publicUser_(u) { return { name: u.name, role: u.role, email: u.email, phone: u.phone, lang: u.lang || 'si', lastSeen: u.lastSeen }; }

/* ============================== DATA HELPERS ============================== */

function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('missing_sheet:' + name + ' (run setup)');
  return sh;
}
function readAll_(name) {
  const sh = sheet_(name), cols = SCHEMA[name], n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, cols.length).getDisplayValues()
    .filter(function (r) { return r[0]; })
    .map(function (r) { const o = {}; cols.forEach(function (c, i) { o[c] = r[i]; }); return o; });
}
function rowIndex_(sh, key, col) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return -1;
  const vals = sh.getRange(2, (col || 0) + 1, n, 1).getDisplayValues();
  for (let i = 0; i < vals.length; i++) if (vals[i][0] === key) return i + 2;
  return -1;
}
function rowObj_(sh, row, cols) {
  const r = sh.getRange(row, 1, 1, cols.length).getDisplayValues()[0];
  const o = {}; cols.forEach(function (c, i) { o[c] = r[i]; }); return o;
}
function writeRow_(name, obj) {
  const sh = sheet_(name), cols = SCHEMA[name];
  const keyCol = name === 'Users' ? 'name' : 'id';
  const row = rowIndex_(sh, obj[keyCol], cols.indexOf(keyCol));
  const vals = [cols.map(function (c) { return obj[c] == null ? '' : (typeof obj[c] === 'object' ? JSON.stringify(obj[c]) : String(obj[c])); })];
  if (row > 0) sh.getRange(row, 1, 1, cols.length).setValues(vals);
  else sh.getRange(sh.getLastRow() + 1, 1, 1, cols.length).setValues(vals);
}
function newId_(prefix) { return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function tz_() { return Session.getScriptTimeZone(); }
function now_() { return Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd'T'HH:mm"); }
function today_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
/* Upsert by an arbitrary key column (the Private sheet is keyed by memberId). */
function writeRowKey_(name, obj, key) {
  const sh = sheet_(name), cols = SCHEMA[name], idx = cols.indexOf(key);
  const vals = sh.getLastRow() > 1 ? sh.getRange(2, idx + 1, sh.getLastRow() - 1, 1).getValues() : [];
  let row = -1; for (let i = 0; i < vals.length; i++) if (String(vals[i][0]) === String(obj[key])) { row = i + 2; break; }
  const line = cols.map(function (c) { const v = obj[c]; return v === undefined || v === null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v)); });
  if (row > 0) sh.getRange(row, 1, 1, cols.length).setValues([line]); else sh.appendRow(line);
}
function addMonths_(ymd, n) { const d = parseDate_(ymd); if (!d) return null; const r = new Date(d.getTime()); r.setMonth(r.getMonth() + n); return r; }
/* Police reports are valid ~6 months: warn the privacy-cleared officials 30 days before expiry (names and dates only). */
function policeReminders_() {
  const months = Number(getSetting_('policeValidMonths') || POLICE_VALID_MONTHS), today = parseDate_(today_()), soon = new Date(today.getTime() + 30 * 86400000);
  const due = readAll_('Private').filter(function (p) { const e = addMonths_(p.policeDate, months); return e && e <= soon; })
    .map(function (p) { const e = addMonths_(p.policeDate, months); return p.name + ' (' + Utilities.formatDate(e, tz_(), 'yyyy-MM-dd') + (e < today ? ' ⚠' : '') + ')'; });
  if (!due.length) return;
  const roles = String(getSetting_('privateAccess') || PRIVATE_DEFAULT).split(',').map(function (x) { return x.trim(); });
  users_().filter(function (x) { return roles.indexOf(x.role) >= 0; }).forEach(function (x) {
    const en = x.lang === 'en';
    sendPush_(x, en ? 'Police reports expiring' : 'පොලිස් වාර්තා කල් ඉකුත් වෙමින්', (en ? 'Renew: ' : 'අලුත් කරන්න: ') + due.join(', '), getSetting_('appUrl') + '#/Register');
  });
}
function withLock_(fn) {
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function log_(who, action, type, refId, summary) {
  writeRow_('Activity', { id: newId_('A'), at: now_(), who: who, action: action, type: type, refId: refId, summary: String(summary || '').slice(0, 140) });
}
function emailFor_(name) {
  if (!name) return '';
  const u = users_().filter(function (x) { return x.name === name; })[0];
  if (u && u.email) return u.email.trim();
  const m = readAll_('Members').filter(function (x) { return x.name === name; })[0];
  return m && m.email ? m.email.trim() : '';
}

/* ============================== API ============================== */

const API = {
  login: function (u) {
    touch_(u);
    return publicUser_(u);
  },

  getAll: function (u) {
    touch_(u);
    const s = settingsMap_();
    const act = readAll_('Activity'); act.reverse();
    return {
      me: publicUser_(u),
      today: today_(),
      settings: { openingBalance: Number(s.openingBalance || 0), calendarOn: !!s.calendarId, reminderDays: Number(s.reminderDays || 3), aiOn: !!geminiKey_(), monthlyFee: Number(s.monthlyFee || 500), feeStart: s.feeStartMonth || '' },
      users: users_().map(publicUser_),
      Topics: readAll_('Topics'), Tasks: readAll_('Tasks'), Meetings: readAll_('Meetings'),
      Members: readAll_('Members'), Finance: readAll_('Finance'),
      Polls: readAll_('Polls').map(function (p) { p.options = parseJson_(p.options, []); p.votes = parseJson_(p.votes, {}); return p; }),
      Comments: readAll_('Comments'), Files: readAll_('Files'),
      Projects: readAll_('Projects'), Registration: readAll_('Registration'), Officers: readAll_('Officers'),
      Contacts: readAll_('Contacts'), Ideas: readAll_('Ideas'), Journey: readAll_('Journey'),
      Pages: readAll_('Pages').map(function (p) { return { id: p.id, key: p.key, title: p.title, updatedAt: p.updatedAt, size: String(p.body || '').length }; }),
      canPrivate: canPrivate_(u),
      Activity: act.slice(0, 120),
    };
  },

  save: function (u, b) {
    const name = b.sheet, item = b.item || {};
    if (EDITABLE.indexOf(name) < 0) throw new Error('not_allowed');
    return withLock_(function () {
      const sh = sheet_(name), cols = SCHEMA[name];
      const isNew = !item.id;
      if (isNew) item.id = newId_(name.charAt(0));
      const row = rowIndex_(sh, item.id, 0);
      const old = row > 0 ? rowObj_(sh, row, cols) : {};
      const m = Object.assign({}, old, item);
      let notifyTo = [], note = null;

      if (name === 'Tasks') {
        if (isNew) { m.createdBy = u.name; m.createdAt = now_(); }
        if (m.status === 'done' && !m.completedAt) m.completedAt = now_();
        if (m.status !== 'done') m.completedAt = '';
        m.eventId = syncTaskEvent_(m) || '';
        if (m.owner && m.owner !== u.name && (isNew || old.owner !== m.owner)) {
          notifyTo = [m.owner]; note = { k: 'taskAssigned', p: [u.name, m.title, m.dueDate || '-'], type: 'Tasks', id: m.id };
        }
        if (!isNew && m.status === 'done' && old.status !== 'done' && m.createdBy && m.createdBy !== u.name) {
          notifyTo = [m.createdBy]; note = { k: 'taskDone', p: [u.name, m.title], type: 'Tasks', id: m.id };
        }
      } else if (name === 'Meetings') {
        if (isNew) m.createdBy = u.name;
        m.updatedAt = now_();
        m.eventId = syncMeetingEvent_(m) || '';
        if (isNew) { notifyTo = 'all'; note = { k: 'meetingNew', p: [m.title, m.date, m.time || ''], type: 'Meetings', id: m.id }; }
      } else if (name === 'Topics') {
        if (isNew) { m.createdBy = u.name; m.createdAt = now_(); if (!m.date) m.date = today_(); }
        m.updatedBy = u.name; m.updatedAt = now_();
        if (m.decision && !m.decisionDate) m.decisionDate = today_();
        if (m.decision && m.decision !== old.decision) { notifyTo = 'all'; note = { k: 'decision', p: [m.title, m.decision], type: 'Topics', id: m.id }; }
        else if (isNew) { notifyTo = 'all'; note = { k: 'topicNew', p: [u.name, m.title], type: 'Topics', id: m.id }; }
      } else if (name === 'Finance') {
        if (isNew) { m.recordedBy = u.name; m.recordedAt = now_(); }
        m.amount = String(Number(String(m.amount).replace(/,/g, '')) || 0);
      } else if (name === 'Projects') {
        if (isNew) m.createdBy = u.name;
        m.updatedAt = now_();
      } else if (name === 'Registration') {
        m.updatedAt = now_();
      } else if (name === 'Journey') {
        m.updatedBy = u.name; m.updatedAt = now_();
        if (m.public !== 'no') m.public = 'yes';
      } else if (name === 'Polls') {
        if (isNew) { m.createdBy = u.name; m.createdAt = now_(); m.votes = {}; m.status = 'open'; notifyTo = 'all'; note = { k: 'pollNew', p: [u.name, m.question], type: 'Polls', id: m.id }; }
        else { m.votes = parseJson_(old.votes, {}); }
        if (typeof m.options === 'string') m.options = parseJson_(m.options, []);
      }
      writeRow_(name, m);
      log_(u.name, isNew ? 'created' : 'updated', name, m.id, m.title || m.question || m.name || m.description || '');
      if (note) notify_(notifyTo, note, u.name);
      if (name === 'Polls') { m.votes = typeof m.votes === 'string' ? parseJson_(m.votes, {}) : m.votes; }
      return m;
    });
  },

  remove: function (u, b) {
    if (EDITABLE.indexOf(b.sheet) < 0) throw new Error('not_allowed');
    return withLock_(function () {
      const sh = sheet_(b.sheet), row = rowIndex_(sh, b.id, 0);
      if (row < 0) return false;
      const obj = rowObj_(sh, row, SCHEMA[b.sheet]);
      if (obj.eventId) deleteEvent_(obj.eventId);
      sh.deleteRow(row);
      log_(u.name, 'deleted', b.sheet, b.id, obj.title || obj.question || obj.name || obj.description || '');
      return true;
    });
  },

  comment: function (u, b) {
    const text = String(b.text || '').trim().slice(0, 2000);
    if (!text) throw new Error('empty');
    return withLock_(function () {
      const c = { id: newId_('C'), parentType: b.parentType, parentId: b.parentId, author: u.name, text: text, at: now_() };
      writeRow_('Comments', c);
      log_(u.name, 'commented', b.parentType, b.parentId, text);
      // notify everyone who is involved with this item
      const involved = {};
      readAll_('Comments').forEach(function (x) { if (x.parentId === b.parentId) involved[x.author] = 1; });
      const item = findItem_(b.parentType, b.parentId);
      if (item) ['owner', 'createdBy', 'raisedBy'].forEach(function (k) { if (item[k]) involved[item[k]] = 1; });
      delete involved[u.name];
      notify_(Object.keys(involved), { k: 'comment', p: [u.name, (item && (item.title || item.question)) || '', text], type: b.parentType, id: b.parentId }, u.name);
      return c;
    });
  },

  /* Long pages (e.g. "Our story") are loaded only when opened, to keep start-up fast. */
  getPage: function (u, b) {
    const p = readAll_('Pages').filter(function (x) { return x.key === b.key || x.id === b.id; })[0];
    return p || null;
  },
  savePage: function (u, b) {
    return withLock_(function () {
      const all = readAll_('Pages'); let p = all.filter(function (x) { return x.key === b.key; })[0];
      p = Object.assign(p || { id: newId_('P'), key: b.key }, { title: b.title || (p && p.title) || b.key, body: String(b.body || ''), updatedBy: u.name, updatedAt: now_() });
      writeRow_('Pages', p); log_(u.name, 'updated', 'Pages', p.id, p.title);
      return { id: p.id, key: p.key, title: p.title, updatedAt: p.updatedAt, size: p.body.length };
    });
  },

  /* ---- Confidential register (NIC, date of birth, address, police / GN reports). Never cached; every open is logged. */
  getPrivate: function (u) {
    if (!canPrivate_(u)) throw new Error('not_allowed');
    log_(u.name, 'viewed', 'Private', '', 'රහසිගත නාම ලේඛනය විවෘත කළා');
    return readAll_('Private');
  },
  savePrivate: function (u, b) {
    if (!canPrivate_(u)) throw new Error('not_allowed');
    const it = b.item || {};
    if (!it.memberId) throw new Error('empty');
    return withLock_(function () {
      const sh = sheet_('Private'), row = rowIndex_(sh, it.memberId, 0);
      const old = row > 0 ? rowObj_(sh, row, SCHEMA.Private) : {};
      const m = Object.assign({}, old, it, { updatedBy: u.name, updatedAt: now_() });
      writeRowKey_('Private', m, 'memberId');
      log_(u.name, 'updated', 'Private', '', 'රහසිගත තොරතුරු යාවත්කාලීන කළා: ' + (m.name || ''));
      return m;
    });
  },

  deleteComment: function (u, b) {
    return withLock_(function () {
      const sh = sheet_('Comments'), row = rowIndex_(sh, b.id, 0);
      if (row < 0) return false;
      const c = rowObj_(sh, row, SCHEMA.Comments);
      if (c.author !== u.name) throw new Error('not_allowed');
      sh.deleteRow(row); return true;
    });
  },

  vote: function (u, b) {
    return withLock_(function () {
      const sh = sheet_('Polls'), row = rowIndex_(sh, b.pollId, 0);
      if (row < 0) throw new Error('not_found');
      const p = rowObj_(sh, row, SCHEMA.Polls);
      if (p.status !== 'open') throw new Error('poll_closed');
      const votes = parseJson_(p.votes, {});
      if (b.option === null || b.option === undefined || b.option === '') delete votes[u.name]; else votes[u.name] = Number(b.option);
      p.votes = votes; writeRow_('Polls', p);
      log_(u.name, 'voted', 'Polls', p.id, p.question);
      p.options = parseJson_(p.options, []);
      return p;
    });
  },

  closePoll: function (u, b) {
    return withLock_(function () {
      const sh = sheet_('Polls'), row = rowIndex_(sh, b.pollId, 0);
      if (row < 0) throw new Error('not_found');
      const p = rowObj_(sh, row, SCHEMA.Polls);
      p.status = b.reopen ? 'open' : 'closed'; writeRow_('Polls', p);
      log_(u.name, b.reopen ? 'reopened' : 'closed', 'Polls', p.id, p.question);
      if (!b.reopen) notify_('all', { k: 'pollClosed', p: [p.question], type: 'Polls', id: p.id }, u.name);
      p.options = parseJson_(p.options, []); p.votes = parseJson_(p.votes, {});
      return p;
    });
  },

  upload: function (u, b) {
    const bytes = Utilities.base64Decode(String(b.base64 || '').replace(/^data:[^,]+,/, ''));
    if (bytes.length > 15 * 1024 * 1024) throw new Error('file_too_large');
    const folder = DriveApp.getFolderById(getSetting_('driveFolderId'));
    const blob = Utilities.newBlob(bytes, b.mime || 'application/octet-stream', String(b.name || 'file').slice(0, 120));
    const f = folder.createFile(blob);
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const rec = { id: newId_('F'), parentType: b.parentType, parentId: b.parentId, name: f.getName(), mime: blob.getContentType(), driveId: f.getId(), url: f.getUrl(), size: String(bytes.length), uploadedBy: u.name, at: now_() };
    withLock_(function () { writeRow_('Files', rec); log_(u.name, 'uploaded', b.parentType, b.parentId, rec.name); });
    return rec;
  },

  removeFile: function (u, b) {
    return withLock_(function () {
      const sh = sheet_('Files'), row = rowIndex_(sh, b.id, 0);
      if (row < 0) return false;
      const rec = rowObj_(sh, row, SCHEMA.Files);
      try { DriveApp.getFileById(rec.driveId).setTrashed(true); } catch (e) {}
      sh.deleteRow(row); log_(u.name, 'deleted', 'Files', rec.parentId, rec.name);
      return true;
    });
  },

  registerPush: function (u, b) {
    return withLock_(function () {
      const all = users_(); const me = all.filter(function (x) { return x.name === u.name; })[0];
      const tokens = parseJson_(me.pushTokens, []);
      if (b.token && tokens.indexOf(b.token) < 0) tokens.push(b.token);
      me.pushTokens = JSON.stringify(tokens.slice(-5)); writeRow_('Users', me);
      return true;
    });
  },

  setProfile: function (u, b) {
    return withLock_(function () {
      const me = users_().filter(function (x) { return x.name === u.name; })[0];
      if (b.lang) me.lang = b.lang === 'en' ? 'en' : 'si';
      if (b.email !== undefined) me.email = String(b.email).trim();
      if (b.phone !== undefined) me.phone = String(b.phone).trim();
      writeRow_('Users', me); return publicUser_(me);
    });
  },

  /* Record one member's fee/contribution for one or more months in one go. */
  savePayments: function (u, b) {
    const months = (b.months || []).filter(function (m) { return /^\d{4}-\d{2}$/.test(m); });
    if (!b.member || !months.length) throw new Error('empty');
    return withLock_(function () {
      const out = [];
      months.forEach(function (mo) {
        const r = { id: newId_('F'), date: b.date || today_(), type: 'income', category: b.category || 'contributions', description: (b.description || 'දායකත්වය') + ' – ' + mo, amount: String(Number(b.amount) || 0), member: b.member, receipt: b.receipt || '', recordedBy: u.name, recordedAt: now_(), forMonth: mo };
        writeRow_('Finance', r); out.push(r);
      });
      log_(u.name, 'created', 'Finance', out[0].id, b.member + ' · ' + months.join(', '));
      return out;
    });
  },

  aiAudioStart: function (u, b) { return aiAudioStart_(b); },
  aiAudioChunk: function (u, b) { return aiAudioChunk_(b); },
  aiMinutes: function (u, b) { return aiMinutes_(u, b); },
  aiVoice: function (u, b) { return aiVoice_(u, b); },
  aiApply: function (u, b) { return aiApply_(u, b); },

  testPush: function (u) { notify_([u.name], { k: 'test', p: [], type: '', id: '' }, null, true); return true; },
};

function touch_(u) {
  try { const me = users_().filter(function (x) { return x.name === u.name; })[0]; me.lastSeen = now_(); writeRow_('Users', me); } catch (e) {}
}
function parseJson_(s, d) { try { return s ? (typeof s === 'string' ? JSON.parse(s) : s) : d; } catch (e) { return d; } }
function findItem_(type, id) {
  if (!SCHEMA[type]) return null;
  return readAll_(type).filter(function (x) { return x.id === id; })[0] || null;
}

/* ============================== CALENDAR ============================== */

function calendar_() {
  const id = getSetting_('calendarId'); if (!id) return null;
  try { return CalendarApp.getCalendarById(id); } catch (e) { return null; }
}
function parseDate_(ymd, hm) {
  const p = String(ymd || '').split('-').map(Number);
  if (p.length !== 3 || !p[0]) return null;
  const t = String(hm || '').match(/(\d{1,2})[.:](\d{2})/);
  return new Date(p[0], p[1] - 1, p[2], t ? Number(t[1]) : 0, t ? Number(t[2]) : 0);
}
function syncTaskEvent_(t) {
  const cal = calendar_(); if (!cal) return t.eventId;
  try {
    if (t.eventId) deleteEvent_(t.eventId);
    const d = parseDate_(t.dueDate);
    if (!d || t.status === 'done') return '';
    const opts = { description: (t.details || '') + '\n\n' + APP.si + ' · ' + (t.owner || '') };
    const em = emailFor_(t.owner); if (em) { opts.guests = em; opts.sendInvites = true; }
    const ev = cal.createAllDayEvent('☑ ' + t.title, d, opts);
    ev.addPopupReminder(24 * 60);
    return ev.getId();
  } catch (e) { return t.eventId; }
}
function syncMeetingEvent_(m) {
  const cal = calendar_(); if (!cal) return m.eventId;
  try {
    if (m.eventId) deleteEvent_(m.eventId);
    const start = parseDate_(m.date, m.time || '20:00'); if (!start) return '';
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const guests = users_().map(function (x) { return x.email; }).filter(String).join(',');
    const ev = cal.createEvent(m.title || 'Meeting', start, end, {
      location: m.place || '', description: (m.agenda || '') + '\n\n' + APP.si, guests: guests, sendInvites: !!guests,
    });
    ev.addPopupReminder(60); ev.addEmailReminder(24 * 60);
    return ev.getId();
  } catch (e) { return m.eventId; }
}
function deleteEvent_(id) {
  const cal = calendar_(); if (!cal || !id) return;
  try { const ev = cal.getEventById(id); if (ev) ev.deleteEvent(); } catch (e) {}
}

/* ============================== NOTIFICATIONS ============================== */

const MSG = {
  taskAssigned: { si: ['නව කාර්යයක්', '{0} ඔබට කාර්යයක් භාර දුන්නා: {1} (අවසන් දිනය {2})'], en: ['New task', '{0} assigned you: {1} (due {2})'] },
  taskDone:     { si: ['කාර්යය අවසන්', '{0} "{1}" අවසන් කළා ✓'], en: ['Task completed', '{0} completed "{1}" ✓'] },
  meetingNew:   { si: ['නව රැස්වීමක්', '{0} – {1} {2}'], en: ['New meeting', '{0} – {1} {2}'] },
  topicNew:     { si: ['නව සාකච්ඡා කරුණක්', '{0}: {1}'], en: ['New discussion topic', '{0}: {1}'] },
  decision:     { si: ['තීරණයක් ගත්තා', '{0}: {1}'], en: ['Decision made', '{0}: {1}'] },
  pollNew:      { si: ['නව ඡන්ද විමසීමක්', '{0} අහනවා: {1}'], en: ['New poll', '{0} asks: {1}'] },
  pollClosed:   { si: ['ඡන්ද විමසීම අවසන්', '{0} – ප්‍රතිඵල බලන්න'], en: ['Poll closed', '{0} – see the results'] },
  comment:      { si: ['නව අදහසක්', '{0} ({1}): {2}'], en: ['New comment', '{0} on {1}: {2}'] },
  dueSoon:      { si: ['කාර්ය මතක් කිරීම', '{0}'], en: ['Task reminder', '{0}'] },
  meetingSoon:  { si: ['හෙට රැස්වීමක්', '{0} – {1} {2}'], en: ['Meeting tomorrow', '{0} – {1} {2}'] },
  test:         { si: ['පරීක්ෂණ දැනුම්දීම', 'දැනුම්දීම් හරියට වැඩ කරනවා ✓'], en: ['Test notification', 'Notifications are working ✓'] },
};
function fill_(s, p) { return String(s).replace(/\{(\d)\}/g, function (_, i) { return p[i] == null ? '' : String(p[i]).slice(0, 120); }); }

/** to: array of names, or 'all'. exclude: name to skip (the actor). */
function notify_(to, note, exclude, force) {
  try {
    const all = users_();
    const targets = all.filter(function (x) { return (to === 'all' || to.indexOf(x.name) >= 0) && x.name !== exclude; });
    const link = (getSetting_('appUrl') || '') + (note.type ? '#/' + note.type + '/' + note.id : '');
    const emailOn = getSetting_('emailNotifications') !== 'no';
    targets.forEach(function (x) {
      const lang = x.lang === 'en' ? 'en' : 'si';
      const t = MSG[note.k][lang], title = t[0], body = fill_(t[1], note.p);
      const sent = sendPush_(x, title, body, link);
      if (emailOn && x.email && !sent && !force && note.k !== 'comment') {
        try { MailApp.sendEmail({ to: x.email, subject: APP[lang] + ' – ' + title, body: body + '\n\n' + link + '\n\n' + APP[lang] }); } catch (e) {}
      }
    });
  } catch (e) { console.error(e); }
}

/* --- Firebase Cloud Messaging (HTTP v1). Script property FCM_SERVICE_ACCOUNT = service-account JSON --- */
function fcmCreds_() {
  const raw = PropertiesService.getScriptProperties().getProperty('FCM_SERVICE_ACCOUNT');
  return raw ? parseJson_(raw, null) : null;
}
function fcmToken_(sa) {
  const cache = CacheService.getScriptCache(), hit = cache.get('fcm_token');
  if (hit) return hit;
  const now = Math.floor(Date.now() / 1000);
  const enc = function (o) { return Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, ''); };
  const input = enc({ alg: 'RS256', typ: 'JWT' }) + '.' + enc({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(input, sa.private_key)).replace(/=+$/, '');
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: input + '.' + sig }, muteHttpExceptions: true });
  const tok = JSON.parse(res.getContentText()).access_token;
  if (tok) cache.put('fcm_token', tok, 3000);
  return tok;
}
function sendPush_(user, title, body, link) {
  const sa = fcmCreds_(); if (!sa) return false;
  const tokens = parseJson_(user.pushTokens, []); if (!tokens.length) return false;
  let ok = false; const keep = [];
  const access = fcmToken_(sa);
  tokens.forEach(function (tk) {
    const res = UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + sa.project_id + '/messages:send', {
      method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + access }, muteHttpExceptions: true,
      payload: JSON.stringify({ message: { token: tk, data: { title: title, body: body, link: link || '' }, webpush: { headers: { Urgency: 'high' } } } }),
    });
    const code = res.getResponseCode();
    if (code === 200) { ok = true; keep.push(tk); }
    else if (code !== 404 && code !== 400) keep.push(tk); // drop dead tokens only
  });
  if (keep.length !== tokens.length) {
    try { user.pushTokens = JSON.stringify(keep); writeRow_('Users', user); } catch (e) {}
  }
  return ok;
}

/* ============================== DAILY REMINDERS (7 AM trigger) ============================== */

function dailyReminders() {
  const days = Number(getSetting_('reminderDays') || 3);
  const today = parseDate_(today_()), limit = new Date(today.getTime() + days * 86400000);
  const byOwner = {};
  readAll_('Tasks').forEach(function (t) {
    if (t.status === 'done' || !t.owner) return;
    const d = parseDate_(t.dueDate); if (!d || d > limit) return;
    (byOwner[t.owner] = byOwner[t.owner] || []).push({ t: t, late: d < today });
  });
  const all = users_();
  Object.keys(byOwner).forEach(function (owner) {
    const u = all.filter(function (x) { return x.name === owner; })[0];
    const list = byOwner[owner];
    if (u) {
      const lang = u.lang === 'en' ? 'en' : 'si';
      const lines = list.map(function (o) { return (o.late ? '⚠ ' : '• ') + o.t.title + ' (' + o.t.dueDate + ')'; });
      const body = (lang === 'en' ? list.length + ' task(s) due soon: ' : 'ඉක්මනින් අවසන් කළ යුතු කාර්ය ' + list.length + ': ') + list.map(function (o) { return o.t.title; }).join(', ');
      const sent = sendPush_(u, MSG.dueSoon[lang][0], body, getSetting_('appUrl') + '#/Tasks');
      if (u.email && getSetting_('emailNotifications') !== 'no') {
        try { MailApp.sendEmail({ to: u.email, subject: APP[lang] + ' – ' + MSG.dueSoon[lang][0], body: lines.join('\n') + '\n\n' + getSetting_('appUrl') }); } catch (e) {}
      }
    } else {
      const em = emailFor_(owner);
      if (em) try { MailApp.sendEmail({ to: em, subject: APP.si + ' – කාර්ය මතක් කිරීම', body: list.map(function (o) { return '• ' + o.t.title + ' (' + o.t.dueDate + ')'; }).join('\n') }); } catch (e) {}
    }
  });
  // Meetings tomorrow
  const tomorrow = Utilities.formatDate(new Date(today.getTime() + 86400000), tz_(), 'yyyy-MM-dd');
  readAll_('Meetings').filter(function (m) { return m.date === tomorrow; }).forEach(function (m) {
    notify_('all', { k: 'meetingSoon', p: [m.title, m.date, m.time || ''], type: 'Meetings', id: m.id }, null);
  });
  // Police report expiry – check once a week (Mondays) to avoid daily nagging
  if (new Date().getDay() === 1) try { policeReminders_(); } catch (e) {}
}


/* ============================== AI MEETING REPORTS (Google Gemini) ==============================
 * Script property GEMINI_API_KEY = key from aistudio.google.com (society Gmail).
 * Settings → geminiModel (default gemini-2.5-flash) – change here if Google renames models.
 * Output is always Sinhala. Free-tier inputs may be used by Google to improve its products.
 */
const GEM = 'https://generativelanguage.googleapis.com';
function geminiKey_() { return PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY') || ''; }
function needKey_() { const k = geminiKey_(); if (!k) throw new Error('ai_not_configured'); return k; }

/* Audio is sent from the phone in 4 MB pieces and streamed straight to Gemini's Files API (resumable upload). */
function aiAudioStart_(b) {
  const key = needKey_();
  const size = Number(b.size || 0);
  if (!size || size > 50 * 1024 * 1024) throw new Error('audio_too_large');
  const res = UrlFetchApp.fetch(GEM + '/upload/v1beta/files?key=' + key, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start', 'X-Goog-Upload-Header-Content-Length': String(size), 'X-Goog-Upload-Header-Content-Type': b.mime || 'audio/mpeg' },
    payload: JSON.stringify({ file: { display_name: String(b.name || 'meeting-audio').slice(0, 100) } }),
  });
  const hdr = res.getAllHeaders(); let url = '';
  Object.keys(hdr).forEach(function (k) { if (k.toLowerCase() === 'x-goog-upload-url') url = hdr[k]; });
  if (!url) throw new Error('ai_upload_failed: ' + res.getContentText().slice(0, 200));
  const id = Utilities.getUuid();
  CacheService.getScriptCache().put('aiup_' + id, url, 21600);
  return { sessionId: id };
}
function aiAudioChunk_(b) {
  const url = CacheService.getScriptCache().get('aiup_' + b.sessionId);
  if (!url) throw new Error('ai_upload_expired');
  const bytes = Utilities.base64Decode(String(b.base64 || ''));
  const res = UrlFetchApp.fetch(url, {
    method: 'post', muteHttpExceptions: true, contentType: 'application/octet-stream',
    headers: { 'X-Goog-Upload-Offset': String(b.offset || 0), 'X-Goog-Upload-Command': b.last ? 'upload, finalize' : 'upload' },
    payload: bytes,
  });
  if (res.getResponseCode() >= 300) throw new Error('ai_upload_failed: ' + res.getContentText().slice(0, 200));
  if (!b.last) return { ok: true };
  const f = JSON.parse(res.getContentText()).file || {};
  return { fileName: f.name, fileUri: f.uri, mime: f.mimeType };
}
function waitActive_(name, key) {
  for (let i = 0; i < 40; i++) {
    const r = JSON.parse(UrlFetchApp.fetch(GEM + '/v1beta/' + name + '?key=' + key, { muteHttpExceptions: true }).getContentText());
    if (r.state === 'ACTIVE') return;
    if (r.state === 'FAILED') throw new Error('ai_audio_failed');
    Utilities.sleep(3000);
  }
  throw new Error('ai_timeout');
}

const MINUTES_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    attendance: { type: 'INTEGER' },
    attendees: { type: 'ARRAY', items: { type: 'STRING' } },
    minutes: { type: 'STRING' },
    decisions: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: { type: 'STRING' }, decision: { type: 'STRING' } }, required: ['title', 'decision'] } },
    tasks: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: { type: 'STRING' }, owner: { type: 'STRING' }, dueDate: { type: 'STRING' } }, required: ['title'] } },
    openQuestions: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['summary', 'minutes', 'decisions', 'tasks'],
};

function aiMinutes_(u, b) {
  const key = needKey_();
  const m = findItem_('Meetings', b.meetingId) || {};
  const users = users_().map(function (x) { return x.name + ' (' + x.role + ')'; });
  const members = readAll_('Members').map(function (x) { return x.name; });
  const system = [
    'ඔබ "හෙට දැක්ම පදනම" (Heta Dakma Foundation) නම් ප්‍රජා සේවා සමිතියේ ලේකම්වරයාට සහාය දෙන සහායකයෙකි.',
    'ලබා දී ඇති රැස්වීම් transcript, audio සහ photos/screenshots පමණක් පදනම් කරගෙන නිල රැස්වීම් වාර්තාවක් සකස් කරන්න.',
    'නීති:',
    '1. සියලු ප්‍රතිදානය විධිමත් ලිඛිත සිංහලෙන් (audio/transcript ඉංග්‍රීසි වුවද). Singlish භාවිත නොකරන්න.',
    '2. කිසිවක් නිර්මාණය නොකරන්න. ලබා දී ඇති දේ තුළ නොමැති කරුණු එකතු නොකරන්න. අපැහැදිලි නම, අංකය හෝ කරුණක් ඇත්නම් එය [?] ලෙස සලකුණු කර openQuestions හි සඳහන් කරන්න.',
    '3. පුද්ගලයන්ගේ නම් හැකි සෑම විටම පහත නිලධාරී/සාමාජික ලැයිස්තුවේ ඇති අක්ෂර වින්‍යාසයෙන්ම ලියන්න.',
    '4. minutes: නිල වාර්තාව, අංකිත කොටස් සහිතව (උදා: "1. රැස්වීම ආරම්භ කිරීම සහ සහභාගීත්වය", "2. පසුගිය රැස්වීම් වාර්තාව", ... "අවසාන කොටස: රැස්වීම අවසන් කිරීම"). එක් එක් කොටසේ සාකච්ඡා වූ දේ, ඉදිරිපත් කළ අය, යෝජනා කළ/ස්ථිර කළ අය (සඳහන් වී ඇත්නම්) සහ තීරණ තෙවන පුරුෂයෙන්, අතීත කාලයෙන් ලියන්න (උදා: "ලේකම්තුමිය විසින් ... දැනුම් දෙන ලදී").',
    '5. decisions: රැස්වීමේදී ගත් පැහැදිලි තීරණ පමණි. title = කරුණ (කෙටියෙන්), decision = තීරණය.',
    '6. tasks: කාට හෝ භාර දුන් ඉදිරි කාර්ය පමණි. owner = ලැයිස්තුවේ ඇති නම (නොදන්නේ නම් හිස්). dueDate = YYYY-MM-DD (සඳහන් නොවූයේ නම් හිස්).',
    '7. attendance = සහභාගී වූ ගණන (සොයාගත නොහැකි නම් 0). attendees = සහභාගී වූ අයගේ නම්.',
    '8. summary = වාක්‍ය 3–5ක කෙටි සාරාංශයක්.',
  ].join('\n');
  const context = [
    'රැස්වීම: ' + (m.title || '') + ' | දිනය: ' + (m.date || '') + ' | වේලාව: ' + (m.time || '') + ' | ස්ථානය: ' + (m.place || ''),
    m.agenda ? 'න්‍යාය පත්‍රය:\n' + m.agenda : '',
    'නිලධාරීන්: ' + users.join(', '),
    members.length ? 'සාමාජිකයින්: ' + members.join(', ') : '',
    b.notes ? 'ලේකම්ගේ අමතර සටහන්: ' + b.notes : '',
  ].filter(String).join('\n\n');

  const parts = [{ text: context }];
  if (b.transcript) parts.push({ text: 'රැස්වීම් transcript:\n' + String(b.transcript).slice(0, 600000) });
  (b.images || []).slice(0, 12).forEach(function (im) { parts.push({ inline_data: { mime_type: im.mime || 'image/jpeg', data: im.base64 } }); });
  if (b.audio && b.audio.fileUri) {
    waitActive_(b.audio.fileName, key);
    parts.push({ file_data: { mime_type: b.audio.mime || 'audio/mpeg', file_uri: b.audio.fileUri } });
  }
  if (parts.length < 2) throw new Error('ai_no_input');
  parts.push({ text: 'ඉහත තොරතුරු අනුව JSON ආකෘතියෙන් රැස්වීම් වාර්තාව සකස් කරන්න.' });

  const model = getSetting_('geminiModel') || 'gemini-2.5-flash';
  const res = UrlFetchApp.fetch(GEM + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + key, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: parts }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: MINUTES_SCHEMA, maxOutputTokens: 16384 },
    }),
  });
  const code = res.getResponseCode(), body = res.getContentText();
  if (code === 429) throw new Error('ai_rate_limit');
  if (code >= 300) throw new Error('ai_error ' + code + ': ' + body.slice(0, 300));
  const j = JSON.parse(body);
  const txt = (((j.candidates || [])[0] || {}).content || {}).parts;
  const out = txt && txt.map(function (p) { return p.text || ''; }).join('');
  if (!out) throw new Error('ai_empty');
  let draft; try { draft = JSON.parse(out); } catch (e) { throw new Error('ai_bad_output'); }
  log_(u.name, 'created', 'Meetings', b.meetingId, 'AI වාර්තා කෙටුම්පත');
  return draft;
}


/* ---------- Voice notes: record in the app, get a clean summary / decisions / transcript ---------- */
const VOICE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    summary: { type: 'STRING' },
    points: { type: 'ARRAY', items: { type: 'STRING' } },
    decisions: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: { type: 'STRING' }, decision: { type: 'STRING' } }, required: ['decision'] } },
    tasks: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: { type: 'STRING' }, owner: { type: 'STRING' }, dueDate: { type: 'STRING' } }, required: ['title'] } },
    transcript: { type: 'STRING' },
    unclear: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['title', 'summary', 'points', 'decisions', 'tasks', 'transcript'],
};
function aiVoice_(u, b) {
  const key = needKey_();
  if (!b.audio || !b.audio.fileUri) throw new Error('ai_no_input');
  const en = b.outLang === 'en';
  const spoken = { si: 'සිංහල', en: 'English', mix: 'සිංහල සහ English මිශ්‍ර' }[b.speechLang] || 'සිංහල, English හෝ දෙකම මිශ්‍ර';
  const focus = { decisions: 'ගත් තීරණ සහ ඉදිරි කාර්ය කෙරෙහි විශේෂ අවධානය යොමු කරන්න.', summary: 'පැහැදිලි, කෙටි සාරාංශයක් කෙරෙහි අවධානය යොමු කරන්න.', transcript: 'කියූ දේ වචනයෙන් වචනය transcript එකේ නිවැරදිව ලිවීම කෙරෙහි අවධානය යොමු කරන්න.' }[b.mode] || '';
  const users = users_().map(function (x) { return x.name; });
  const members = readAll_('Members').map(function (x) { return x.name; });
  const system = [
    'ඔබ "හෙට දැක්ම පදනම" ප්‍රජා සේවා සමිතියේ නිලධාරීන්ට සහාය දෙන සහායකයෙකි. නිලධාරියෙක් app එකේ mic එකෙන් පටිගත කළ හඬ සටහනක් ඔබට ලැබේ.',
    'කතා කරන භාෂාව: ' + spoken + '.',
    'ප්‍රතිදාන භාෂාව: ' + (en ? 'clear, formal English (translate Sinhala speech into English).' : 'විධිමත් ලිඛිත සිංහල (ඉංග්‍රීසියෙන් කීවත් සිංහලට පරිවර්තනය කරන්න). Singlish භාවිත නොකරන්න.'),
    focus,
    'නීති:',
    '1. කිසිවක් නිර්මාණය නොකරන්න. කියූ දේ පමණක්. අපැහැදිලි කොටස් [?] ලෙස සලකුණු කර unclear හි සඳහන් කරන්න.',
    '2. title = වචන 3–8ක මාතෘකාවක්. summary = වාක්‍ය 2–4ක සාරාංශය. points = ප්‍රධාන කරුණු (කෙටි, එක පේළියක් බැගින්).',
    '3. decisions = කියූ තීරණ පමණි (title = කරුණ, decision = තීරණය). tasks = කාට හෝ භාර දුන් කාර්ය (owner = පහත ලැයිස්තුවේ නම, නොදන්නේ නම් හිස්; dueDate = YYYY-MM-DD හෝ හිස්). අද දිනය: ' + today_() + '.',
    '4. transcript = කියූ දේ, කතා කළ භාෂාවෙන්ම, "අ..ම්" වැනි පිරවුම් වචන ඉවත් කර, විරාම ලකුණු සහිතව.',
    '5. නම් හැකි සෑම විටම මෙම ලැයිස්තුවේ අක්ෂර වින්‍යාසයෙන් ලියන්න: ' + users.concat(members).join(', '),
  ].join('\n');
  waitActive_(b.audio.fileName, key);
  const parts = [{ file_data: { mime_type: b.audio.mime || 'audio/wav', file_uri: b.audio.fileUri } }, { text: en ? 'Process this voice note and reply in JSON.' : 'මෙම හඬ සටහන සකසා JSON ආකෘතියෙන් පිළිතුරු දෙන්න.' }];
  const model = getSetting_('geminiModel') || 'gemini-2.5-flash';
  const res = UrlFetchApp.fetch(GEM + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + key, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: parts }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: VOICE_SCHEMA, maxOutputTokens: 8192 } }),
  });
  const code = res.getResponseCode(), body = res.getContentText();
  if (code === 429) throw new Error('ai_rate_limit');
  if (code >= 300) throw new Error('ai_error ' + code + ': ' + body.slice(0, 300));
  const j = JSON.parse(body), p = (((j.candidates || [])[0] || {}).content || {}).parts;
  const out = p && p.map(function (x) { return x.text || ''; }).join('');
  if (!out) throw new Error('ai_empty');
  try { return JSON.parse(out); } catch (e) { throw new Error('ai_bad_output'); }
}

function aiApply_(u, b) {
  const m = findItem_('Meetings', b.meetingId);
  if (!m) throw new Error('not_found');
  m.minutes = b.minutes || m.minutes;
  if (b.attendance) m.attendance = String(b.attendance);
  if (m.minutesStatus !== 'approved') m.minutesStatus = 'draft';
  const saved = API.save(u, { sheet: 'Meetings', item: m });
  const created = { Topics: [], Tasks: [] };
  (b.decisions || []).forEach(function (d) {
    if (!d.title) return;
    created.Topics.push(API.save(u, { sheet: 'Topics', item: { title: d.title, decision: d.decision || '', status: 'decided', meetingId: m.id, date: m.date, decisionDate: m.date, raisedBy: '' } }));
  });
  (b.tasks || []).forEach(function (t) {
    if (!t.title) return;
    created.Tasks.push(API.save(u, { sheet: 'Tasks', item: { title: t.title, owner: t.owner || '', dueDate: t.dueDate || '', status: 'todo', priority: 'normal', meetingId: m.id } }));
  });
  return { meeting: saved, Topics: created.Topics, Tasks: created.Tasks };
}

/* ============================== ONE-TIME HISTORY IMPORT (v1.4) ==============================
 * Needs the HistorySeed.gs file (HISTORY_SEED). Run once: ▶ Run → importHistory.
 * Safe to re-run: rows whose id already exists are skipped, nothing is overwritten.
 */
function historySeed_() {
  if (typeof HISTORY_SEED !== 'undefined') return HISTORY_SEED;
  const it = DriveApp.getFilesByName('HistorySeed.json');
  if (!it.hasNext()) throw new Error('HistorySeed.gs file or HistorySeed.json in Drive is missing');
  return JSON.parse(it.next().getBlob().getDataAsString('UTF-8'));
}
function importHistory() {
  const HISTORY_SEED = historySeed_();
  const out = {};
  ['Projects', 'Registration', 'Officers', 'Contacts', 'Ideas', 'Topics', 'Meetings', 'Tasks', 'Files', 'Journey'].forEach(function (name) {
    const have = {}; readAll_(name).forEach(function (r) { have[r.id] = 1; });
    const rows = (HISTORY_SEED[name] || []).filter(function (r) { return !have[r.id]; });
    if (name === 'Meetings') {   // don't duplicate a meeting already entered by hand on the same date
      const dates = {}; readAll_('Meetings').forEach(function (m) { dates[m.date] = 1; });
      rows.splice(0, rows.length, ...rows.filter(function (m) { return !dates[m.date]; }));
    }
    if (rows.length) {
      const sh = sheet_(name), cols = SCHEMA[name];
      sh.getRange(sh.getLastRow() + 1, 1, rows.length, cols.length).setValues(rows.map(function (r) { return cols.map(function (c) { return r[c] == null ? '' : String(r[c]); }); }));
    }
    out[name] = rows.length;
  });
  linkArchiveFiles_();
  const pages = readAll_('Pages');
  (HISTORY_SEED.Pages || []).forEach(function (p) { if (!pages.some(function (x) { return x.key === p.key; })) { writeRow_('Pages', p); out.Pages = (out.Pages || 0) + 1; } });
  log_('Archive', 'imported', 'History', '', JSON.stringify(out));
  Logger.log(out);
  return out;
}

/* Official meeting PDFs: upload them anywhere in the society's Google Drive (same file names as in 4_Official_Documents),
   then importHistory() (or this function alone) links each one to its meeting and makes it viewable by link. */
function linkArchiveFiles_() {
  const sh = sheet_('Files'), cols = SCHEMA.Files, rows = readAll_('Files');
  rows.filter(function (f) { return f.uploadedBy === 'Archive' && !f.url; }).forEach(function (f) {
    const it = DriveApp.getFilesByName(f.name);
    if (!it.hasNext()) return;
    const file = it.next();
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    f.driveId = file.getId(); f.url = file.getUrl(); f.size = String(file.getSize());
    writeRow_('Files', f);
  });
}
function linkArchiveFiles() { linkArchiveFiles_(); }

/* One-time import from files uploaded to the society's Google Drive:
   3_Members_import.csv → Members, Private_import_CONFIDENTIAL.csv → Private (then moved to Drive trash), HistorySeed.json → history.
   Run once after setup(): ▶ Run → importAll. Safe to run again (existing rows are not duplicated). */
function csvFromDrive_(name) {
  const it = DriveApp.getFilesByName(name);
  if (!it.hasNext()) return null;
  const f = it.next();
  const rows = Utilities.parseCsv(f.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, ''));
  const head = rows.shift().map(function (h) { return String(h).trim(); });
  return { file: f, rows: rows.filter(function (r) { return r.join('').trim(); }).map(function (r) { const o = {}; head.forEach(function (h, i) { o[h] = r[i] || ''; }); return o; }) };
}
function importAll() {
  const out = {};
  const mem = csvFromDrive_('3_Members_import.csv');
  if (mem) {
    const have = {}; readAll_('Members').forEach(function (m) { have[m.id] = 1; });
    const add = mem.rows.filter(function (m) { return m.id && !have[m.id]; });
    if (add.length) { const sh = sheet_('Members'), cols = SCHEMA.Members; sh.getRange(sh.getLastRow() + 1, 1, add.length, cols.length).setValues(add.map(function (r) { return cols.map(function (c) { return r[c] == null ? '' : String(r[c]); }); })); }
    out.Members = add.length;
  }
  const prv = csvFromDrive_('Private_import_CONFIDENTIAL.csv');
  if (prv) {
    prv.rows.forEach(function (r) { if (r.memberId) writeRowKey_('Private', r, 'memberId'); });
    out.Private = prv.rows.length;
    try { prv.file.setTrashed(true); } catch (e) {}
  }
  out.History = importHistory();
  Logger.log(out);
  return out;
}
