// Answer Sheets — offline storage.
// Primary store: IndexedDB (handles hundreds of sheets + logo). Safety net:
// a synchronous localStorage journal on every edit + automatic IndexedDB flush,
// so a closed tab or reload never loses what the teacher just typed.
import { clone, normalizeMeta, normalizeSheet, defaultMeta } from './answerSheets.js';

const DB_NAME = 'biggerbody-answer-sheets';
const DB_VERSION = 1;
const LS = {
  pendingSheets: 'bb.as.pending.sheets.v1',
  pendingMeta: 'bb.as.pending.meta.v1',
  fallbackSheets: 'bb.as.fallback.sheets.v1',
};
const SAVE_DELAY = 220;

let dbPromise = null;
let fallbackMode = false;
let saveNotifier = null;
let flushTimer = null;
let activeFlush = null;
let lastFlushOk = true;
const dirty = new Map();

export function setSaveNotifier(fn) { saveNotifier = fn || null; }
function notify(state) { try { saveNotifier?.(state); } catch { /* noop */ } }

// ---------- tiny localStorage helpers (never throw) ----------
function lsGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}
function lsSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
}
function lsDel(key) {
  try { localStorage.removeItem(key); } catch { /* noop */ }
}

function journalSheet(sheet) {
  const map = lsGet(LS.pendingSheets, {});
  map[sheet.id] = sheet;
  if (!lsSet(LS.pendingSheets, map)) { /* quota — IndexedDB flush still saves */ }
}
function unjournalSheet(id) {
  const map = lsGet(LS.pendingSheets, {});
  if (id in map) { delete map[id]; lsSet(LS.pendingSheets, map); }
}
function fallbackEntry(id, value) {
  const map = lsGet(LS.fallbackSheets, {});
  map[id] = value;
  return lsSet(LS.fallbackSheets, map);
}

// ---------- IndexedDB ----------
function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); }
    catch (err) { return reject(err); }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('sheets')) db.createObjectStore('sheets', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { try { db.close(); } catch { /* noop */ } dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error('Could not open storage'));
    req.onblocked = () => reject(new Error('Storage is blocked by another tab'));
  }).catch(err => { dbPromise = null; throw err; });
  return dbPromise;
}

async function idbGetAllSheets() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sheets', 'readonly');
    const req = tx.objectStore('sheets').getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error || new Error('Read failed'));
    tx.onabort = () => reject(tx.error || new Error('Read aborted'));
  });
}

async function idbGetMeta() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readonly');
    const req = tx.objectStore('meta').get('app');
    req.onsuccess = () => resolve(req.result?.value || null);
    req.onerror = () => reject(req.error || new Error('Read failed'));
    tx.onabort = () => reject(tx.error || new Error('Read aborted'));
  });
}

async function idbPutSheet(sheet) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sheets', 'readwrite');
    tx.objectStore('sheets').put(sheet);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Save failed'));
    tx.onabort = () => reject(tx.error || new Error('Save aborted'));
  });
}

async function idbDeleteSheet(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sheets', 'readwrite');
    tx.objectStore('sheets').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Delete failed'));
    tx.onabort = () => reject(tx.error || new Error('Delete aborted'));
  });
}

async function idbPutMeta(meta) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put({ key: 'app', value: meta });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Save failed'));
    tx.onabort = () => reject(tx.error || new Error('Save aborted'));
  });
}

async function idbReplaceAll(sheets, meta) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['sheets', 'meta'], 'readwrite');
    const ss = tx.objectStore('sheets');
    ss.clear();
    sheets.forEach(s => ss.put(s));
    tx.objectStore('meta').put({ key: 'app', value: meta });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Save failed'));
    tx.onabort = () => reject(tx.error || new Error('Save aborted'));
  });
}

// ---------- load with recovery ----------
export async function loadAnswerSheetData() {
  let sheets = [];
  let metaRaw = null;
  let idbOk = true;
  try {
    sheets = await idbGetAllSheets();
    metaRaw = await idbGetMeta();
  } catch (err) {
    console.warn('[answer-sheets] IndexedDB unavailable, using local fallback', err);
    idbOk = false;
    fallbackMode = true;
  }

  const map = new Map();
  for (const raw of sheets) {
    const s = normalizeSheet(raw);
    map.set(s.id, s);
  }

  // 1) Changes written while IndexedDB was unavailable (null = deletion tombstone)
  const fb = lsGet(LS.fallbackSheets, {});
  const fbOps = Object.entries(fb || {});
  for (const [id, value] of fbOps) {
    if (value === null) map.delete(id);
    else {
      const s = normalizeSheet(value);
      const cur = map.get(id);
      if (!cur || (s.updatedAt || 0) >= (cur.updatedAt || 0)) map.set(id, s);
    }
  }

  // 2) Synchronous journal of edits that had not reached IndexedDB yet
  const pendingSheets = lsGet(LS.pendingSheets, {}) || {};
  const pendingRecovered = [];
  for (const [id, value] of Object.entries(pendingSheets)) {
    if (!value || typeof value !== 'object') continue;
    const s = normalizeSheet(value);
    const cur = map.get(s.id);
    if (!cur || (s.updatedAt || 0) >= (cur.updatedAt || 0)) {
      map.set(s.id, s);
      pendingRecovered.push(s);
    }
  }

  // 3) Meta journal
  const pendingMeta = lsGet(LS.pendingMeta, null);
  if (pendingMeta && pendingMeta.value) metaRaw = pendingMeta.value;
  const meta = normalizeMeta(metaRaw || defaultMeta());

  if (idbOk) {
    try {
      // Replay fallback operations & recovered sheets into IndexedDB
      for (const [id, value] of fbOps) {
        if (value === null) await idbDeleteSheet(id);
        else await idbPutSheet(normalizeSheet(value));
      }
      for (const s of pendingRecovered) await idbPutSheet(s);
      if (pendingMeta) await idbPutMeta(meta);
      if (fbOps.length) lsDel(LS.fallbackSheets);
      // Clear only the journal entries we actually replayed
      const stillPending = lsGet(LS.pendingSheets, {}) || {};
      for (const s of pendingRecovered) {
        if (stillPending[s.id] && (stillPending[s.id].updatedAt || 0) <= (s.updatedAt || 0)) delete stillPending[s.id];
      }
      lsSet(LS.pendingSheets, stillPending);
      if (pendingMeta) lsDel(LS.pendingMeta);
    } catch (err) {
      console.warn('[answer-sheets] Could not replay journal into IndexedDB', err);
      fallbackMode = true;
    }
  } else {
    // Make sure fallback map already contains every pending edit
    for (const s of pendingRecovered) fallbackEntry(s.id, s);
  }

  if (!fallbackMode && map.size === 0) {
    // fresh install — nothing to do
  }
  const out = [...map.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return { sheets: out, meta };
}

// ---------- sheet saves ----------
function persistFallbackBatch(batch) {
  let ok = true;
  for (const sheet of batch) {
    if (!fallbackEntry(sheet.id, sheet)) ok = false;
    unjournalSheet(sheet.id);
  }
  return ok;
}

async function persistBatch(batch) {
  if (!fallbackMode) {
    try {
      for (const sheet of batch) await idbPutSheet(sheet);
      for (const sheet of batch) {
        unjournalSheet(sheet.id);
        // A fallback entry for this sheet is superseded by IndexedDB now.
        const fb = lsGet(LS.fallbackSheets, {});
        if (fb && Object.prototype.hasOwnProperty.call(fb, sheet.id)) {
          delete fb[sheet.id];
          if (Object.keys(fb).length) lsSet(LS.fallbackSheets, fb); else lsDel(LS.fallbackSheets);
        }
      }
      return true;
    } catch (err) {
      console.warn('[answer-sheets] IndexedDB write failed, falling back to localStorage', err);
      fallbackMode = true;
    }
  }
  return persistFallbackBatch(batch);
}

export async function flushPendingSaves() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (!activeFlush && !dirty.size) return lastFlushOk;
  if (!activeFlush) {
    activeFlush = (async () => {
      try {
        while (dirty.size) {
          const batch = [...dirty.values()];
          dirty.clear();
          const ok = await persistBatch(batch);
          lastFlushOk = ok;
          notify(ok ? 'saved' : 'error');
        }
      } finally {
        activeFlush = null;
      }
    })();
  }
  await activeFlush;
  if (dirty.size) return flushPendingSaves(); // edits arrived as the write finished
  return lastFlushOk;
}

export function queueSheetSave(sheet) {
  const copy = clone(sheet);
  dirty.set(copy.id, copy);
  journalSheet(copy);
  notify('saving');
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => { flushTimer = null; flushPendingSaves().catch(() => notify('error')); }, SAVE_DELAY);
}

export async function saveSheetImmediately(sheet) {
  queueSheetSave(sheet);
  return flushPendingSaves();
}

export async function deleteSheetById(id) {
  dirty.delete(id);
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  unjournalSheet(id);
  notify('saving');
  // Let any in-flight write for this sheet finish before deleting it.
  if (activeFlush) { try { await activeFlush; } catch { /* noop */ } }
  dirty.delete(id);
  unjournalSheet(id);
  if (!fallbackMode) {
    try {
      await idbDeleteSheet(id);
      // remove any stale fallback entry for this id so it cannot resurrect
      const fb = lsGet(LS.fallbackSheets, {});
      if (fb && id in fb) { delete fb[id]; if (Object.keys(fb).length) lsSet(LS.fallbackSheets, fb); else lsDel(LS.fallbackSheets); }
      notify('saved');
      return true;
    } catch (err) {
      console.warn('[answer-sheets] IndexedDB delete failed, using journal tombstone', err);
      fallbackMode = true;
    }
  }
  fallbackEntry(id, null);
  notify('saved');
  return true;
}

// ---------- meta ----------
export async function saveMetaNow(meta) {
  const copy = clone(normalizeMeta(meta));
  lsSet(LS.pendingMeta, { value: copy, savedAt: Date.now() });
  notify('saving');
  if (!fallbackMode) {
    try {
      await idbPutMeta(copy);
      lsDel(LS.pendingMeta);
      notify('saved');
      return true;
    } catch (err) {
      console.warn('[answer-sheets] IndexedDB meta write failed, kept in journal', err);
      fallbackMode = true;
    }
  }
  // Kept in localStorage journal; will be replayed on next load.
  notify('saved');
  return true;
}

// ---------- bulk replace / restore ----------
export async function replaceAllData(sheets, meta) {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  // Wait for any in-flight write first.
  if (activeFlush) { try { await activeFlush; } catch { /* noop */ } }
  dirty.clear();
  const safeSheets = (sheets || []).map(s => normalizeSheet(clone(s)));
  const safeMeta = normalizeMeta(clone(meta));
  notify('saving');
  if (!fallbackMode) {
    try {
      await idbReplaceAll(safeSheets, safeMeta);
      lsDel(LS.pendingSheets);
      lsDel(LS.pendingMeta);
      lsDel(LS.fallbackSheets);
      notify('saved');
      return true;
    } catch (err) {
      console.warn('[answer-sheets] Bulk IndexedDB save failed, keeping everything in fallback', err);
      fallbackMode = true;
    }
  }
  const map = {};
  safeSheets.forEach(s => { map[s.id] = s; });
  lsSet(LS.fallbackSheets, map);
  lsDel(LS.pendingSheets);
  lsSet(LS.pendingMeta, { value: safeMeta, savedAt: Date.now() });
  notify('saved');
  return true;
}

export function flushOnPageHide() { flushPendingSaves().catch(() => {}); }

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushOnPageHide);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingSaves().catch(() => {});
  });
}
