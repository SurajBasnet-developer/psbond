// Answer Sheets — offline grading studio view: teacher marks → live totals → print/export.
import '../answer-sheets.css';
import { esc, toast, haptic } from '../ui/dom.js';
import { t } from '../i18n.js';
import {
  clone, uid, todayISO, normalizeDate, normalizeMeta, defaultMeta, normalizeSheet,
  createBlankSheet, duplicateSheet, computeResult, computeStats, allocatedTotal, fmtNum,
  sanitizeDecimalInput, toNum, str, sheetTitle, serializeBackup, parseBackupJSON, parseSheetsCSV,
  mergeSheets, mergeGradingSystems, normalizeGradingSystem, normalizeBand, activeGradingSystem,
  MAX_MARKS, round2, sheetsToCSV, filteredSheets,
} from '../modules/answerSheets.js';
import {
  loadAnswerSheetData, queueSheetSave, flushPendingSaves, deleteSheetById,
  saveMetaNow, replaceAllData, setSaveNotifier,
} from '../modules/answerSheetStore.js';
import {
  buildPrintHTML, exportSheetPDF, exportSheetXLSX, exportSheetsXLSX, downloadText, fileSafe,
} from '../modules/answerSheetExport.js';
import {
  ai, questionRowHTML, questionScoreHTML, listCardHTML, listCardsHTML, filterSortList, statusMeta,
} from './asShared.js';
import { headerHTML, kpisHTML, tabsHTML, sheetsPanelHTML, emptyStateHTML } from './asSheetsUi.js';
import {
  analyticsPanelHTML, analyticsBodyHTML, settingsHTML, shortcutsModalHTML, confirmModalHTML,
  restoreModalHTML, gradingModalHTML, bandRowHTML, buildSampleSheets,
} from './asInsightsUi.js';

const HISTORY_LIMIT = 60;
const EDIT_COALESCE_MS = 900;
const MAX_QUESTIONS = 500;
const BLANK_FILTERS = () => ({ q: '', klass: '', subject: '', exam: '', status: '' });
const BLANK_LIST = () => ({ q: '', sort: 'recent' });

export function render(view) {
  const baseMeta = defaultMeta();
  const baseStats = computeStats([], baseMeta);
  view.innerHTML = `<div class="as-wrap">
    <div id="as-header">${headerHTML(baseMeta, 'saved')}</div>
    <section class="as-kpis" id="as-kpis" aria-label="${esc(t('Overview'))}">${kpisHTML(baseStats)}</section>
    <div id="as-tabs">${tabsHTML('sheets', baseStats)}</div>
    <div id="as-panel"><div class="as-loading"><span class="as-spinner"></span><b>${esc(t('Loading your answer sheets…'))}</b><small>${esc(t('Reading saved data from this device'))}</small></div></div>
    <div id="as-modal-root"></div>
    <div id="as-print-root"></div>
  </div>`;
  const wrap = view.querySelector('.as-wrap');
  if (!wrap) return () => {};
  const $ = sel => wrap.querySelector(sel);
  const $$ = sel => [...wrap.querySelectorAll(sel)];

  const state = {
    ready: false, sheets: [], meta: defaultMeta(), activeId: null, tab: 'sheets',
    list: BLANK_LIST(), anFilter: BLANK_FILTERS(), saveState: 'saved',
  };
  const histories = new Map();
  let lastEdit = { id: null, key: null, at: 0 };
  let modalState = null;
  let metaTimer = null, metaDirty = false, sideTimer = null, anTimer = null;
  let disposed = false;

  const cssEsc = v => (window.CSS && CSS.escape ? CSS.escape(String(v)) : String(v).replace(/["\\]/g, '\\$&'));
  const activeSheet = () => state.sheets.find(s => s.id === state.activeId) || null;

  function ensureActiveSheet() {
    if (!state.sheets.length) { state.activeId = null; state.meta.activeSheetId = null; return null; }
    if (!state.sheets.some(s => s.id === state.activeId)) {
      const pick = [...state.sheets].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
      state.activeId = pick.id; state.meta.activeSheetId = pick.id;
    }
    return activeSheet();
  }
  function stackFor(id) {
    if (!histories.has(id)) histories.set(id, { undo: [], redo: [] });
    return histories.get(id);
  }
  function updateHistoryButtons() {
    const s = activeSheet(); const h = s ? stackFor(s.id) : null;
    const u = $('#as-undo'), r = $('#as-redo');
    if (u) u.disabled = !h || !h.undo.length;
    if (r) r.disabled = !h || !h.redo.length;
  }

  // ---------- save state pill ----------
  setSaveNotifier(status => {
    if (disposed) return;
    const key = status === 'saved' ? 'saved' : status === 'error' ? 'error' : 'saving';
    state.saveState = key;
    const el = $('#as-save-state'); if (!el) return;
    el.dataset.state = key;
    const label = key === 'saved' ? t('Saved offline') : key === 'error' ? t('Not saved') : t('Saving…');
    const sp = el.querySelector('span'); if (sp) sp.textContent = label;
  });

  // ---------- meta persistence (profile / grading) ----------
  function queueMetaSave() {
    metaDirty = true;
    clearTimeout(metaTimer);
    metaTimer = setTimeout(() => { metaTimer = null; persistMeta(); }, 400);
  }
  async function persistMeta() {
    if (!metaDirty) return;
    metaDirty = false;
    try { await saveMetaNow(state.meta); }
    catch (err) { console.warn('[answer-sheets] meta save failed', err); }
  }
  async function flushMetaSave() {
    clearTimeout(metaTimer); metaTimer = null;
    await persistMeta();
  }

  // ---------- rendering ----------
  function renderHeader() {
    const el = $('#as-header');
    if (el) el.innerHTML = headerHTML(state.meta, state.saveState);
  }
  function renderKpis() {
    const el = $('#as-kpis');
    if (el) el.innerHTML = kpisHTML(computeStats(state.sheets, state.meta));
  }
  function renderTabs() {
    const el = $('#as-tabs');
    if (el) el.innerHTML = tabsHTML(state.tab, computeStats(state.sheets, state.meta));
  }
  function renderPanel() {
    const panel = $('#as-panel'); if (!panel || !state.ready) return;
    closeDrawer();
    if (state.tab === 'sheets') {
      const s = ensureActiveSheet();
      if (!s) {
        panel.innerHTML = emptyStateHTML();
        return;
      }
      const h = stackFor(s.id);
      panel.innerHTML = sheetsPanelHTML(state.sheets, state.meta, s.id, state.list, { canUndo: h.undo.length > 0, canRedo: h.redo.length > 0 });
    } else if (state.tab === 'analytics') {
      panel.innerHTML = analyticsPanelHTML(state.sheets, state.meta, state.anFilter);
    } else {
      panel.innerHTML = settingsHTML(state.sheets, state.meta);
    }
  }
  function renderAll() { renderHeader(); renderKpis(); renderTabs(); renderPanel(); }
  function renderSheetsPanel() {
    if (state.tab !== 'sheets' || !state.ready) return;
    const panel = $('#as-panel'); if (!panel) return;
    const s = ensureActiveSheet(); if (!s) { renderPanel(); return; }
    const h = stackFor(s.id);
    panel.innerHTML = sheetsPanelHTML(state.sheets, state.meta, s.id, state.list, { canUndo: h.undo.length > 0, canRedo: h.redo.length > 0 });
  }

  // ---------- init ----------
  async function init() {
    let loaded;
    try { loaded = await loadAnswerSheetData(); }
    catch (err) { console.warn('[answer-sheets] load failed', err); loaded = { sheets: [], meta: defaultMeta() }; }
    if (disposed || !wrap.isConnected) return;
    state.meta = normalizeMeta(loaded.meta);
    state.sheets = (loaded.sheets || []).map(s => normalizeSheet(s)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const wanted = state.sheets.find(s => s.id === state.meta.activeSheetId);
    const active = wanted || state.sheets[0] || null;
    state.activeId = active ? active.id : null;
    state.meta.activeSheetId = state.activeId;
    state.ready = true;
    renderAll();
    saveMetaNow(state.meta).catch(() => {});
  }

  // ---------- history / undo / redo ----------
  function pushHistory(sheet, key = null, coalesce = true) {
    if (!sheet) return;
    const h = stackFor(sheet.id);
    const now = Date.now();
    if (coalesce && key && lastEdit.id === sheet.id && lastEdit.key === key && now - lastEdit.at < EDIT_COALESCE_MS) {
      lastEdit.at = now;
      return;
    }
    h.undo.push(clone(sheet));
    if (h.undo.length > HISTORY_LIMIT) h.undo.shift();
    h.redo.length = 0;
    lastEdit = { id: sheet.id, key: coalesce && key ? key : null, at: now };
    updateHistoryButtons();
  }
  const beginEdit = (sheet, key) => pushHistory(sheet, key, true);
  function recordChange(sheet) {
    sheet.updatedAt = Date.now();
    queueSheetSave(sheet);
  }
  function applySnapshot(snapshot) {
    const cur = activeSheet();
    if (!cur || !snapshot) return;
    const idx = state.sheets.findIndex(s => s.id === cur.id);
    if (idx < 0) return;
    const next = normalizeSheet(clone(snapshot));
    next.id = cur.id;
    next.updatedAt = Date.now();
    state.sheets[idx] = next;
    lastEdit = { id: null, key: null, at: 0 };
    queueSheetSave(next);
    renderSheetsPanel();
    renderKpis();
    renderTabs();
  }
  function undo() {
    if (!state.ready || state.tab !== 'sheets') return;
    const s = activeSheet(); if (!s) return;
    const h = stackFor(s.id);
    if (!h.undo.length) { toast(esc(t('Nothing to undo'))); return; }
    h.redo.push(clone(s));
    applySnapshot(h.undo.pop());
    toast(esc(t('Undone')));
  }
  function redo() {
    if (!state.ready || state.tab !== 'sheets') return;
    const s = activeSheet(); if (!s) return;
    const h = stackFor(s.id);
    if (!h.redo.length) { toast(esc(t('Nothing to redo'))); return; }
    h.undo.push(clone(s));
    applySnapshot(h.redo.pop());
    toast(esc(t('Redone')));
  }
  async function saveNow() {
    await flushMetaSave();
    const ok = await flushPendingSaves();
    toast(esc(ok ? t('Saved on this device') : t('Could not save — check storage space.')));
  }

  // ---------- drawer / tabs / sheet list ----------
  function openDrawer() {
    const p = $('#as-listpanel'), b = $('#as-drawer-back');
    if (p) p.classList.add('open');
    if (b) b.classList.add('on');
    document.body.classList.add('as-drawer-open');
  }
  function closeDrawer() {
    const p = $('#as-listpanel'), b = $('#as-drawer-back');
    if (p) p.classList.remove('open');
    if (b) b.classList.remove('on');
    document.body.classList.remove('as-drawer-open');
  }
  function switchTab(tab) {
    if (!state.ready || !['sheets', 'analytics', 'settings'].includes(tab) || state.tab === tab) return;
    state.tab = tab;
    closeDrawer();
    renderTabs();
    renderPanel();
    window.scrollTo({ top: 0 });
  }
  function refreshListOnly() {
    const listEl = $('#as-list'); if (!listEl) return;
    listEl.innerHTML = listCardsHTML(state.sheets, state.meta, state.activeId, state.list);
    const shown = filterSortList(state.sheets, state.meta, state.list);
    const countEl = $('#as-list-count');
    if (countEl) countEl.textContent = shown.length === state.sheets.length ? String(state.sheets.length) : `${shown.length}/${state.sheets.length}`;
  }
  function selectSheet(id) {
    if (!state.sheets.some(s => s.id === id)) return;
    closeDrawer();
    if (state.activeId === id) return;
    state.activeId = id;
    state.meta.activeSheetId = id;
    lastEdit = { id: null, key: null, at: 0 };
    saveMetaNow(state.meta).catch(() => {});
    renderSheetsPanel();
    if (window.matchMedia('(max-width: 1159px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- live calculations ----------
  function fullHint(sheet) {
    const alloc = allocatedTotal(sheet);
    if (alloc > 0) return { auto: true, text: t('Auto total of question max marks ({0}). Clear all question max marks to type full marks directly.', fmtNum(alloc)) };
    return { auto: false, text: t('No question max marks yet — type full marks here, or set max marks on questions to total them automatically.') };
  }
  function setText(id, text) {
    const el = $('#' + id);
    if (el && el.textContent !== text) el.textContent = text;
  }
  function normalizeDecimalString(v) {
    let x = sanitizeDecimalInput(v).trim();
    if (x.endsWith('.')) x = x.slice(0, -1);
    return x;
  }
  function setInputValue(input, value) {
    if (input && input.value !== value) input.value = value;
  }

  function applyLiveResult() {
    const sheet = activeSheet(); if (!sheet) return;
    const r = computeResult(sheet, state.meta);
    const sm = statusMeta(r.status);
    const passSet = str(sheet.passMarks).trim() !== '';
    setText('as-live-obtained', fmtNum(r.obtained));
    setText('as-live-outof', t('out of {0}', fmtNum(r.fullMarks)));
    setText('as-live-full', fmtNum(r.fullMarks));
    setText('as-live-pass', passSet ? t('Pass marks {0}', fmtNum(r.passMarks)) : t('Pass marks not set'));
    setText('as-live-pct', `${fmtNum(r.percentage)}%`);
    const gradeEl = $('#as-live-grade');
    if (gradeEl) {
      gradeEl.textContent = r.pending ? '—' : r.gradeLabel;
      gradeEl.style.color = r.pending ? 'var(--as-muted)' : (r.gradeColor || 'inherit');
    }
    setText('as-live-grade-sub', r.pending ? t('Awaiting marks') : (r.gpa ? `GPA ${r.gpa}` : r.systemName));
    setText('as-live-remaining', fmtNum(r.remaining));
    const statusSub = r.pending ? t('Enter marks to evaluate') : (r.warnings.length ? t('Please check pass marks') : (passSet ? t('Pass mark {0}', fmtNum(r.passMarks)) : t('Pass mark not set')));
    setText('as-live-status', sm.label);
    setText('as-live-status-sub', statusSub);
    const tile = $('#as-tile-status'); if (tile) tile.className = `as-live ${sm.tone}`;
    const pill = $('#as-result-pill');
    if (pill) { pill.className = `as-result-status ${sm.tone}`; pill.innerHTML = `<i></i>${sm.label}`; }
    setText('as-result-sub', t('Grading system: {0} · updates as you type.', r.systemName));
    const bar = $('#as-progress-fill');
    if (bar) bar.style.width = `${r.fullMarks > 0 && !r.pending ? Math.max(0, Math.min(100, r.percentage)) : 0}%`;
    const issues = $('#as-issues');
    if (issues) {
      const has = r.issues.length > 0;
      issues.hidden = !has;
      if (has) { const sp = issues.querySelector('span'); if (sp) sp.textContent = r.issues.map(i => i.message).join(' '); }
    }
    // Editor heading & pass marks validation
    setText('as-editor-name', sheetTitle(sheet));
    const cls = [sheet.className, sheet.section].filter(Boolean).join(' / ');
    setText('as-editor-sub', [cls, sheet.subject, sheet.examName].filter(Boolean).join(' · ') || t('Add student and exam details below'));
    const eb = $('#as-editor-badge'); if (eb) { eb.className = `as-badge ${sm.tone}`; eb.textContent = sm.label; }
    const passErr = $('#as-pass-err'); const msg = r.warnings[0]?.message || '';
    if (passErr) { passErr.hidden = !msg; passErr.textContent = msg; }
    const pm = $('#as-passmarks-input'); if (pm) pm.classList.toggle('as-input-err', !!msg);
    // Full marks sync (auto vs manual base)
    const alloc = allocatedTotal(sheet);
    const auto = alloc > 0;
    const fi = $('#as-fullmarks-input');
    if (fi) {
      if (auto) {
        fi.readOnly = true; fi.classList.add('auto');
        const v = fmtNum(alloc); if (fi.value !== v) fi.value = v;
      } else {
        fi.readOnly = false; fi.classList.remove('auto');
        if (document.activeElement !== fi && fi.value !== str(sheet.fullMarks)) fi.value = str(sheet.fullMarks);
      }
    }
    const fl = $('#as-fullmarks-label');
    if (fl) fl.innerHTML = `${esc(t('Full Marks'))}${auto ? ` <em class="as-auto-tag">${esc(t('AUTO'))}</em>` : ''}`;
    const hint = fullHint(sheet); const hintEl = $('#as-full-hint');
    if (hintEl) hintEl.innerHTML = `${ai('spark')}<span>${esc(hint.text)}</span>`;
    // Per-question score chips
    r.rows.forEach((qr, i) => {
      const q = sheet.questions[i]; if (!q) return;
      const el = wrap.querySelector(`.as-qrow[data-qid="${cssEsc(q.id)}"] .as-qscore-wrap`);
      if (el) el.innerHTML = questionScoreHTML(q, i);
    });
    const note = $('#as-alloc-note');
    if (note) note.innerHTML = alloc > 0
      ? `${esc(t('Allocated'))}: <b>${fmtNum(alloc)}</b> ${esc(t('marks across'))} ${sheet.questions.length} ${esc(t('question(s)'))}`
      : esc(t('Set a max mark on your first question to begin.'));
    updateHistoryButtons();
    scheduleSideRefresh();
  }

  function scheduleSideRefresh() {
    if (sideTimer) return;
    sideTimer = setTimeout(() => { sideTimer = null; refreshSideLive(); }, 160);
  }
  function refreshSideLive() {
    if (!state.ready || state.tab !== 'sheets') return;
    const sheet = activeSheet(); if (!sheet) return;
    const k = $('#as-kpis');
    if (k) k.innerHTML = kpisHTML(computeStats(state.sheets, state.meta));
    const tabsEl = $('#as-tabs');
    if (tabsEl) tabsEl.innerHTML = tabsHTML('sheets', computeStats(state.sheets, state.meta));
    const card = wrap.querySelector(`.as-scard[data-sheet-id="${cssEsc(sheet.id)}"]`);
    if (card) {
      const tmp = document.createElement('div');
      tmp.innerHTML = listCardHTML(sheet, state.meta, state.activeId);
      const newCard = tmp.firstElementChild;
      if (newCard) card.replaceWith(newCard);
    }
    updateHistoryButtons();
  }

  // ---------- question rows ----------
  const qInput = (id, field) => wrap.querySelector(`[data-qfield="${field}"][data-qid="${cssEsc(id)}"]`);
  function focusQ(id, field) {
    const el = qInput(id, field); if (!el) return;
    el.focus();
    try { const len = el.value.length; el.setSelectionRange(len, len); } catch { /* noop */ }
    el.scrollIntoView?.({ block: 'nearest' });
  }
  function hasQContent(q) {
    return str(q?.maxMarks).trim() !== '' || str(q?.obtained).trim() !== '';
  }
  function updateQMeta(sheet) {
    const n = sheet.questions.length;
    const countEl = $('#as-qcount'); if (countEl) countEl.textContent = String(n);
    $$('#as-qrows .as-qrow').forEach((row, i) => {
      const no = row.querySelector('.as-qno'); if (no) no.textContent = `Q${i + 1}`;
      row.querySelectorAll('[data-qfield]').forEach(inp => {
        inp.setAttribute('aria-label', `Q${i + 1} ${inp.dataset.qfield === 'maxMarks' ? 'maximum marks' : 'obtained marks'}`);
      });
      const del = row.querySelector('.as-qdel');
      if (del) {
        del.disabled = n <= 1;
        del.title = `Delete question ${i + 1}`;
        del.setAttribute('aria-label', `Delete question ${i + 1}`);
      }
    });
  }
  function appendQuestionRow(sheet, q) {
    const rowsEl = $('#as-qrows'); if (!rowsEl) return;
    rowsEl.insertAdjacentHTML('beforeend', questionRowHTML(q, sheet.questions.length - 1, true));
    updateQMeta(sheet);
  }
  function maybeAutoAppend(sheet) {
    if (sheet.questions.length >= MAX_QUESTIONS) return;
    const last = sheet.questions.at(-1); if (!last) return;
    if (str(last.maxMarks).trim() !== '' && toNum(last.maxMarks) > 0 && str(last.obtained).trim() !== '') {
      const q = { id: uid('q'), maxMarks: '', obtained: '' };
      sheet.questions.push(q);
      appendQuestionRow(sheet, q);
    }
  }
  function addQuestion({ focus = true } = {}) {
    const sheet = activeSheet(); if (!sheet) return;
    if (sheet.questions.length >= MAX_QUESTIONS) { toast(esc(t('Maximum 500 questions per sheet.'))); return; }
    pushHistory(sheet, null, false);
    const q = { id: uid('q'), maxMarks: '', obtained: '' };
    sheet.questions.push(q);
    recordChange(sheet);
    appendQuestionRow(sheet, q);
    applyLiveResult();
    if (focus) focusQ(q.id, 'maxMarks');
  }
  function deleteQuestion(qid) {
    const sheet = activeSheet(); if (!sheet) return;
    const idx = sheet.questions.findIndex(q => q.id === qid); if (idx < 0) return;
    if (sheet.questions.length <= 1) { toast(esc(t('At least one question row is needed.'))); return; }
    pushHistory(sheet, null, false);
    sheet.questions.splice(idx, 1);
    const rowEl = wrap.querySelector(`.as-qrow[data-qid="${cssEsc(qid)}"]`);
    rowEl?.remove();
    recordChange(sheet);
    updateQMeta(sheet);
    applyLiveResult();
    toast(esc(t('Question {0} removed', idx + 1)));
    haptic(10);
  }

  function onQuestionInput(input) {
    const sheet = activeSheet(); if (!sheet) return;
    const { qid, qfield: field } = input.dataset;
    const idx = sheet.questions.findIndex(q => q.id === qid); if (idx < 0) return;
    const q = sheet.questions[idx];
    let clean = sanitizeDecimalInput(input.value);
    if (clean !== '' && toNum(clean) > MAX_MARKS) {
      clean = String(MAX_MARKS);
      toast(esc(t('Maximum marks value is {0}.', fmtNum(MAX_MARKS))));
    }
    if (field === 'maxMarks') {
      if (input.value !== clean) input.value = clean;
      beginEdit(sheet, `q:${qid}:maxMarks`);
      q.maxMarks = clean;
      if (str(q.obtained).trim() !== '') {
        const max = toNum(clean);
        if (max <= 0) {
          q.obtained = '';
          setInputValue(qInput(qid, 'obtained'), '');
        } else if (toNum(q.obtained) > max) {
          q.obtained = String(round2(max));
          setInputValue(qInput(qid, 'obtained'), q.obtained);
          toast(esc(t('Q{0}: obtained marks adjusted to {1}.', idx + 1, fmtNum(max))));
        }
      }
    } else {
      const max = toNum(q.maxMarks);
      if (clean !== '' && max <= 0) {
        input.value = '';
        input.classList.add('as-flash');
        setTimeout(() => input.classList.remove('as-flash'), 480);
        toast(esc(t('Set max marks for Q{0} first.', idx + 1)));
        haptic(20);
        return;
      }
      if (clean !== '' && toNum(clean) > max) {
        clean = String(round2(max));
        toast(esc(t('Q{0}: marks cannot be more than {1}.', idx + 1, fmtNum(max))));
        haptic(20);
      }
      if (input.value !== clean) input.value = clean;
      beginEdit(sheet, `q:${qid}:obtained`);
      q.obtained = clean;
    }
    recordChange(sheet);
    maybeAutoAppend(sheet);
    applyLiveResult();
  }

  function normalizeQOnBlur(input) {
    const sheet = activeSheet(); if (!sheet) return;
    const { qid, qfield: field } = input.dataset;
    const q = sheet.questions.find(x => x.id === qid); if (!q) return;
    const norm = normalizeDecimalString(input.value);
    if (norm === str(q[field])) { if (input.value !== norm) input.value = norm; return; }
    q[field] = norm;
    input.value = norm;
    recordChange(sheet);
    applyLiveResult();
  }

  function handleQEnter(input) {
    const sheet = activeSheet(); if (!sheet) return;
    normalizeQOnBlur(input);
    const { qid, qfield: field } = input.dataset;
    const idx = sheet.questions.findIndex(q => q.id === qid); if (idx < 0) return;
    const q = sheet.questions[idx];
    if (field === 'maxMarks' && toNum(q.maxMarks) > 0 && str(q.obtained).trim() === '') {
      focusQ(qid, 'obtained');
      return;
    }
    const next = sheet.questions[idx + 1];
    if (next) {
      if (str(next.maxMarks).trim() === '') { focusQ(next.id, 'maxMarks'); return; }
      if (str(next.obtained).trim() === '') { focusQ(next.id, 'obtained'); return; }
      for (let i = idx + 2; i < sheet.questions.length; i++) {
        const cand = sheet.questions[i];
        if (!hasQContent(cand) || str(cand.obtained).trim() === '') {
          if (str(cand.maxMarks).trim() === '') focusQ(cand.id, 'maxMarks'); else focusQ(cand.id, 'obtained');
          return;
        }
      }
      if (sheet.questions.length < MAX_QUESTIONS) addQuestion({ focus: true });
      else focusQ(next.id, 'maxMarks');
      return;
    }
    if (hasQContent(q) && sheet.questions.length < MAX_QUESTIONS) addQuestion({ focus: true });
  }

  // ---------- details inputs ----------
  function onDetailInput(input) {
    const sheet = activeSheet(); if (!sheet) return;
    const field = input.dataset.field; if (field === 'date') return;
    if (field === 'fullMarks' || field === 'passMarks') {
      if (field === 'fullMarks' && allocatedTotal(sheet) > 0) { applyLiveResult(); return; }
      let clean = sanitizeDecimalInput(input.value);
      if (clean !== '' && toNum(clean) > MAX_MARKS) {
        clean = String(MAX_MARKS);
        toast(esc(t('Maximum marks value is {0}.', fmtNum(MAX_MARKS))));
      }
      if (input.value !== clean) input.value = clean;
      beginEdit(sheet, `d:${field}`);
      sheet[field] = clean;
    } else {
      beginEdit(sheet, `d:${field}`);
      sheet[field] = input.value;
    }
    recordChange(sheet);
    applyLiveResult();
  }
  function normalizeDetailOnBlur(input) {
    const field = input.dataset.field;
    if (!['fullMarks', 'passMarks'].includes(field)) return;
    const sheet = activeSheet(); if (!sheet) return;
    if (field === 'fullMarks' && allocatedTotal(sheet) > 0) { applyLiveResult(); return; }
    const norm = normalizeDecimalString(input.value);
    if (norm === str(sheet[field])) { if (input.value !== norm) input.value = norm; return; }
    sheet[field] = norm;
    input.value = norm;
    recordChange(sheet);
    applyLiveResult();
  }
  function onDateChange(input) {
    const sheet = activeSheet(); if (!sheet) return;
    const val = normalizeDate(input.value);
    if (val === sheet.date) return;
    beginEdit(sheet, 'd:date');
    sheet.date = val;
    input.value = val;
    recordChange(sheet);
    applyLiveResult();
  }
  function onMetaInput(input) {
    const path = input.dataset.metaField;
    const parts = path.split('.');
    let obj = state.meta;
    for (let i = 0; i < parts.length - 1; i++) obj = obj[parts[i]];
    obj[parts[parts.length - 1]] = input.value;
    const school = str(state.meta.profile.schoolName).trim();
    const teacher = str(state.meta.profile.teacherName).trim();
    const ps = $('#as-prof-school'); if (ps) ps.textContent = school || t('Your School Name');
    const pt = $('#as-prof-teacher'); if (pt) pt.textContent = teacher || t('Teacher name');
    const chip = $('#as-chip-school');
    if (chip) chip.textContent = school || (teacher ? t('Teacher: {0}', teacher) : t('Add your school name in Settings'));
    queueMetaSave();
  }

  async function handleLogoFile(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast(esc(t('Please choose an image file (PNG or JPG).'))); return; }
    if (file.size > 8 * 1024 * 1024) { toast(esc(t('That image is too large. Choose one under 8 MB.'))); return; }
    try {
      const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('read')); r.readAsDataURL(file); });
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = dataUrl; });
      const max = 256;
      const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
      const ratio = Math.min(1, max / Math.max(iw, ih));
      const w = Math.max(1, Math.round(iw * ratio)), h = Math.max(1, Math.round(ih * ratio));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      const logo = c.toDataURL('image/jpeg', 0.86);
      if (!/^data:image\/jpeg;base64,/.test(logo)) throw new Error('encode');
      clearTimeout(metaTimer); metaTimer = null; metaDirty = false;
      state.meta.profile.logo = logo;
      await saveMetaNow(state.meta);
      if (state.tab === 'settings') { const panel = $('#as-panel'); if (panel) panel.innerHTML = settingsHTML(state.sheets, state.meta); }
      toast(esc(t('School logo updated')));
    } catch (err) {
      console.warn('[answer-sheets] logo failed', err);
      toast(esc(t('Could not read that image. Try a PNG or JPG file.')));
    }
  }

  // ---------- modal system ----------
  function openModalHTML(html, handlers = {}, opts = {}) {
    const root = $('#as-modal-root');
    if (!root) return;
    modalState = { handlers, kind: opts.kind || 'info', systemId: opts.systemId || null };
    root.innerHTML = html;
    document.body.classList.add('as-modal-open');
    closeDrawer();
    const dlg = root.querySelector('.as-modal');
    setTimeout(() => {
      if (!modalState || !dlg?.isConnected) return;
      const focusEl = dlg.querySelector('#as-gsys-name')
        || dlg.querySelector('[data-as-modal-act="confirm"]')
        || dlg.querySelector('[data-as-modal-act="restore"]')
        || dlg.querySelector('[data-as-modal-act="save-system"]')
        || dlg.querySelector('button:not([disabled]), input:not([type="hidden"]), select, textarea');
      focusEl?.focus?.();
    }, 40);
  }
  function closeModal() {
    const root = $('#as-modal-root');
    if (root) root.innerHTML = '';
    modalState = null;
    document.body.classList.remove('as-modal-open');
  }
  function openConfirmMod(opts, onConfirm) {
    openModalHTML(confirmModalHTML(opts), {
      confirm: () => { closeModal(); onConfirm?.(); },
      cancel: () => closeModal(),
    }, { kind: 'confirm' });
  }
  function openShortcutsModal() {
    openModalHTML(shortcutsModalHTML(), { cancel: () => closeModal() }, { kind: 'info' });
  }
  function openGradingModal(system) {
    const src = system ? { ...system, bands: system.bands.map(b => ({ ...b })) } : null;
    openModalHTML(gradingModalHTML(src), {
      cancel: () => closeModal(),
      'save-system': () => saveGradingModal(),
    }, { kind: 'grading', systemId: system?.id || null });
  }

  function saveGradingModal() {
    const root = $('#as-modal-root');
    if (!root) return;
    const nameInput = root.querySelector('#as-gsys-name');
    const name = str(nameInput?.value).trim();
    if (!name) {
      toast(esc(t('Give this grading system a name.')));
      nameInput?.focus();
      return;
    }
    const rows = [...root.querySelectorAll('#as-band-rows [data-bandrow]')];
    if (!rows.length) {
      toast(esc(t('Add at least one grade band.')));
      return;
    }
    const fallbackLabels = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'E', 'F'];
    let bands = rows.map(row => {
      const color = row.querySelector('.as-band-color')?.value;
      const label = str(row.querySelector('.as-band-label')?.value).trim().slice(0, 32);
      const minRaw = sanitizeDecimalInput(row.querySelector('.as-band-min')?.value || '', { maxDecimals: 2, integerDigits: 3 });
      const min = Math.min(100, Math.max(0, toNum(minRaw)));
      const gpa = str(row.querySelector('.as-band-gpa')?.value).trim().slice(0, 10);
      return { label, min: round2(min), gpa, color };
    }).sort((a, b) => b.min - a.min);
    bands = bands.map((b, i) => normalizeBand({ ...b, label: b.label || fallbackLabels[i] || `Band ${i + 1}` }, i));

    const editedId = modalState?.systemId || null;
    const systems = state.meta.grading.systems;
    if (editedId && systems.some(s => s.id === editedId)) {
      const idx = systems.findIndex(s => s.id === editedId);
      systems[idx] = normalizeGradingSystem({ id: editedId, name, bands }, idx);
    } else {
      const sys = normalizeGradingSystem({ id: uid('g'), name, bands }, systems.length);
      systems.push(sys);
      state.meta.grading.activeId = sys.id;
    }
    state.meta = normalizeMeta({ ...state.meta, activeSheetId: state.activeId });
    closeModal();
    persistMetaNow();
    renderPanel();
    renderTabs();
    toast(esc(t(editedId ? 'Grading system updated' : 'Grading system created')));
  }

  async function persistMetaNow() {
    clearTimeout(metaTimer); metaTimer = null;
    metaDirty = false;
    try { await saveMetaNow(state.meta); }
    catch (err) { console.warn('[answer-sheets] meta save failed', err); }
  }

  // ---------- sheets: create / duplicate / delete / clear ----------
  function resetEditState() { lastEdit = { id: null, key: null, at: 0 }; }

  function makeFreshSheet(carry) {
    const cur = carry ? activeSheet() : null;
    const base = { date: todayISO(), teacherName: state.meta.profile.teacherName || '' };
    if (!cur) return createBlankSheet(base);
    const alloc = allocatedTotal(cur);
    const hasAlloc = alloc > 0 || cur.questions.some(q => toNum(q.maxMarks) > 0);
    const qs = hasAlloc
      ? cur.questions.map(q => ({ maxMarks: str(q.maxMarks), obtained: '' }))
      : [];
    return createBlankSheet({
      className: cur.className, section: cur.section, subject: cur.subject,
      examName: cur.examName, date: cur.date || todayISO(), passMarks: cur.passMarks,
      teacherName: cur.teacherName || base.teacherName,
      fullMarks: hasAlloc ? '' : cur.fullMarks,
      questions: qs,
    });
  }

  function duplicateActive() {
    if (!state.ready) return;
    const cur = activeSheet();
    if (!cur) { toast(esc(t('Create or select an answer sheet first.'))); return; }
    const copy = duplicateSheet(cur);
    state.sheets.unshift(copy);
    state.activeId = copy.id;
    state.meta.activeSheetId = copy.id;
    resetEditState();
    queueSheetSave(copy);
    persistMetaNow();
    state.tab = 'sheets';
    renderAll();
    closeDrawer();
    toast(esc(t('Duplicated “{0}”', sheetTitle(copy))));
  }

  function deleteActive() {
    const cur = activeSheet();
    if (!cur) return;
    openConfirmMod({
      title: t('Delete Answer Sheet?'),
      message: t('“{0}” and all of its marks will be removed from this device. This cannot be undone.', sheetTitle(cur)),
      confirmText: t('Delete sheet'), cancelText: t('Cancel'), tone: 'danger', iconName: 'trash',
    }, async () => {
      const id = cur.id;
      state.sheets = state.sheets.filter(s => s.id !== id);
      histories.delete(id);
      resetEditState();
      try { await deleteSheetById(id); } catch (err) { console.warn('[answer-sheets] delete failed', err); }
      if (state.activeId === id) {
        const next = [...state.sheets].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null;
        state.activeId = next ? next.id : null;
        state.meta.activeSheetId = state.activeId;
        persistMetaNow();
      }
      renderAll();
      toast(esc(t('Answer sheet deleted')));
    });
  }

  function clearActiveSheet() {
    const sheet = activeSheet();
    if (!sheet) return;
    openConfirmMod({
      title: t('Clear This Sheet?'),
      message: t('Reset student details and every question mark on “{0}”? Other sheets are not affected. You can undo right after.', sheetTitle(sheet)),
      confirmText: t('Clear All'), cancelText: t('Cancel'), tone: 'danger', iconName: 'trash',
    }, () => {
      const cur = activeSheet();
      if (!cur) return;
      pushHistory(cur, null, false);
      const blank = normalizeSheet({
        id: cur.id, createdAt: cur.createdAt,
        date: todayISO(), teacherName: state.meta.profile.teacherName || '',
        questions: [],
      }, { now: Date.now() });
      Object.assign(cur, blank);
      recordChange(cur);
      resetEditState();
      renderSheetsPanel();
      renderKpis();
      renderTabs();
      toast(esc(t('Sheet cleared — Undo brings it back')));
    });
  }

  // ---------- exports & print ----------
  let pdfBusy = false;
  let printInitiated = false;
  let printResetTimer = null;

  function nowStamp() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  async function exportPdfActive(btn) {
    const sheet = activeSheet();
    if (!sheet) return;
    if (pdfBusy) return;
    pdfBusy = true;
    if (btn) btn.disabled = true;
    toast(esc(t('Generating PDF…')), 1600);
    try {
      await exportSheetPDF(sheet, state.meta);
      toast(esc(t('PDF downloaded')));
    } catch (err) {
      console.warn('[answer-sheets] PDF export failed', err);
      toast(esc(t('PDF export failed. Please try again.')));
    } finally {
      pdfBusy = false;
      if (btn) btn.disabled = false;
    }
  }
  function exportXlsxActive() {
    const sheet = activeSheet();
    if (!sheet) return;
    try { exportSheetXLSX(sheet, state.meta); toast(esc(t('Excel workbook downloaded'))); }
    catch (err) { console.warn('[answer-sheets] XLSX export failed', err); toast(esc(t('Excel export failed. Please try again.'))); }
  }
  function exportCsvActive() {
    const sheet = activeSheet();
    if (!sheet) return;
    try {
      const csv = sheetsToCSV([sheet], state.meta);
      downloadText(csv, `answer-sheet-${fileSafe(sheet.studentName || 'student')}-${sheet.date || todayISO()}.csv`, 'text/csv;charset=utf-8');
      toast(esc(t('CSV downloaded')));
    } catch (err) { console.warn('[answer-sheets] CSV export failed', err); toast(esc(t('CSV export failed. Please try again.'))); }
  }
  function exportBackupJson() {
    try {
      const json = serializeBackup(state.sheets, state.meta);
      downloadText(json, `biggerbody-answer-sheets-backup-${nowStamp()}.json`, 'application/json');
      toast(esc(t('JSON backup downloaded')));
    } catch (err) { console.warn('[answer-sheets] JSON backup failed', err); toast(esc(t('Could not create the backup file.'))); }
  }
  function exportAllXlsx() {
    if (!state.sheets.length) { toast(esc(t('No answer sheets to export yet.'))); return; }
    try {
      exportSheetsXLSX(state.sheets, state.meta, {
        title: 'Answer Sheets — Results Workbook',
        subtitle: `${state.sheets.length} sheet(s) · ${state.meta.profile.schoolName || 'BiggerBody'}`,
      });
      toast(esc(t('Excel workbook downloaded')));
    } catch (err) { console.warn('[answer-sheets] all XLSX failed', err); toast(esc(t('Excel export failed. Please try again.'))); }
  }
  function exportAllCsv() {
    if (!state.sheets.length) { toast(esc(t('No answer sheets to export yet.'))); return; }
    try {
      downloadText(sheetsToCSV(state.sheets, state.meta), `answer-sheets-all-${nowStamp()}.csv`, 'text/csv;charset=utf-8');
      toast(esc(t('CSV spreadsheet downloaded')));
    } catch (err) { console.warn('[answer-sheets] all CSV failed', err); toast(esc(t('CSV export failed. Please try again.'))); }
  }
  function exportAnalyticsXlsx() {
    const list = filteredSheets(state.sheets, state.meta, state.anFilter);
    if (!list.length) { toast(esc(t('No sheets in the current view to export.'))); return; }
    try {
      exportSheetsXLSX(list, state.meta, {
        title: 'Answer Sheets — Analytics Report',
        subtitle: `${list.length} sheet(s) in current view · ${state.meta.profile.schoolName || 'BiggerBody'}`,
      });
      toast(esc(t('Analytics report downloaded')));
    } catch (err) { console.warn('[answer-sheets] analytics XLSX failed', err); toast(esc(t('Excel export failed. Please try again.'))); }
  }

  function fillPrintRoot() {
    const root = $('#as-print-root');
    if (!root) return null;
    const sheet = activeSheet();
    root.innerHTML = sheet && state.ready ? buildPrintHTML(sheet, state.meta) : '';
    return root;
  }
  function waitForPrintImgs(root) {
    const imgs = root ? [...root.querySelectorAll('img')] : [];
    return Promise.all(imgs.map(img => new Promise(res => {
      if (img.complete) return res();
      const done = () => res();
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      setTimeout(done, 600);
    })));
  }
  async function printActive() {
    if (!state.ready) return;
    const sheet = activeSheet();
    if (!sheet) { toast(esc(t('Create or select an answer sheet to print.'))); return; }
    printInitiated = true;
    const root = fillPrintRoot();
    await waitForPrintImgs(root);
    await new Promise(r => requestAnimationFrame(() => r()));
    try {
      window.print();
    } finally {
      clearTimeout(printResetTimer);
      printResetTimer = setTimeout(() => { printInitiated = false; }, 1200);
    }
  }
  function onBeforePrint() {
    if (!state.ready) return;
    if (!printInitiated) fillPrintRoot();
  }
  function onAfterPrint() {
    clearTimeout(printResetTimer);
    printInitiated = false;
  }

  // ---------- backup / restore ----------
  function doRestore(parsed) {
    const modeInput = wrap.querySelector('input[name="as-restore-mode"]:checked');
    const mode = modeInput?.value === 'replace' ? 'replace' : 'merge';
    closeModal();
    state.list.q = '';
    const count = parsed.sheets.length;
    if (mode === 'merge') {
      state.sheets = mergeSheets(state.sheets, parsed.sheets);
      if (parsed.meta?.grading?.systems) {
        state.meta.grading.systems = mergeGradingSystems(state.meta.grading.systems, parsed.meta.grading.systems);
      }
      const active = state.sheets.some(s => s.id === state.activeId) ? state.activeId : null;
      state.activeId = active || (state.sheets[0]?.id || null);
      state.meta.activeSheetId = state.activeId;
      state.meta = normalizeMeta(state.meta);
      state.meta.activeSheetId = state.activeId;
      histories.clear();
      resetEditState();
      replaceAllData(state.sheets, state.meta).catch(err => console.warn('[answer-sheets] restore save failed', err));
      renderAll();
      toast(esc(t('Restored {0} sheet(s) — merged with your sheets.', count)));
    } else {
      state.sheets = parsed.sheets.map(s => normalizeSheet(clone(s)));
      if (parsed.meta) {
        const wanted = parsed.meta.activeSheetId;
        state.meta = normalizeMeta(parsed.meta);
        state.activeId = state.sheets.some(s => s.id === wanted) ? wanted : (state.sheets[0]?.id || null);
      } else {
        state.activeId = state.sheets[0]?.id || null;
      }
      state.meta.activeSheetId = state.activeId;
      state.meta = normalizeMeta({ ...state.meta, activeSheetId: state.activeId });
      histories.clear();
      resetEditState();
      replaceAllData(state.sheets, state.meta).catch(err => console.warn('[answer-sheets] restore save failed', err));
      renderAll();
      toast(esc(t('Backup restored — replaced your sheets and settings.')));
    }
  }
  async function handleRestoreFile(file) {
    if (!file) return;
    if (file.size > 30 * 1024 * 1024) { toast(esc(t('That backup file is too large (max 30 MB).'))); return; }
    try {
      const text = await file.text();
      const looksJson = /\.json$/i.test(file.name) || /^\s*[\[{]/.test(text);
      let parsed;
      if (looksJson) {
        parsed = parseBackupJSON(text);
      } else {
        parsed = { sheets: parseSheetsCSV(text), meta: null, metaWasPresent: false };
      }
      if (!parsed.sheets.length && !parsed.metaWasPresent) {
        toast(esc(t('No answer sheets were found in that file.')));
        return;
      }
      openModalHTML(restoreModalHTML(parsed, file.name), {
        cancel: () => closeModal(),
        restore: () => doRestore(parsed),
      }, { kind: 'restore' });
    } catch (err) {
      console.warn('[answer-sheets] restore file failed', err);
      toast(esc(t(str(err?.message) || 'Could not read that backup file.')));
    }
  }

  // ---------- grading system actions ----------
  function setActiveGrading(id) {
    const sys = state.meta.grading.systems.find(s => s.id === id);
    if (!sys) return;
    if (state.meta.grading.activeId === id) return;
    state.meta.grading.activeId = id;
    persistMetaNow();
    renderPanel();
    renderTabs();
    toast(esc(t('Grading system: {0}', sys.name)));
  }
  function duplicateSystem(id) {
    const systems = state.meta.grading.systems;
    const src = systems.find(s => s.id === id);
    if (!src) return;
    const copy = normalizeGradingSystem({ ...clone(src), id: uid('g'), name: `${src.name} copy`.slice(0, 60) }, systems.length);
    systems.push(copy);
    state.meta = normalizeMeta({ ...state.meta, activeSheetId: state.activeId });
    persistMetaNow();
    renderPanel();
    toast(esc(t('Grading system duplicated')));
  }
  function deleteSystem(id) {
    if (state.meta.grading.systems.length <= 1) {
      toast(esc(t('Keep at least one grading system.')));
      return;
    }
    const sys = state.meta.grading.systems.find(s => s.id === id);
    if (!sys) return;
    openConfirmMod({
      title: t('Delete Grading System?'),
      message: t('Delete “{0}”? Sheets will use the active grading system instead.', sys.name),
      confirmText: t('Delete system'), cancelText: t('Cancel'), tone: 'danger', iconName: 'award',
    }, () => {
      const systems = state.meta.grading.systems.filter(s => s.id !== id);
      if (state.meta.grading.activeId === id) state.meta.grading.activeId = systems[0].id;
      state.meta.grading.systems = systems;
      state.meta = normalizeMeta({ ...state.meta, activeSheetId: state.activeId });
      persistMetaNow();
      renderPanel();
      toast(esc(t('Grading system deleted')));
    });
  }
  function resetGrading() {
    openConfirmMod({
      title: t('Reset Grading Systems?'),
      message: t('This restores the default Letter, GPA, Descriptive and Division scales. Custom grading systems will be removed.'),
      confirmText: t('Reset grading'), cancelText: t('Cancel'), tone: 'primary', iconName: 'refresh',
    }, () => {
      state.meta.grading = defaultMeta().grading;
      state.meta = normalizeMeta({ ...state.meta, activeSheetId: state.activeId });
      persistMetaNow();
      renderPanel();
      toast(esc(t('Grading systems reset to defaults')));
    });
  }
  function removeLogo() {
    if (!state.meta.profile.logo) return;
    state.meta.profile.logo = '';
    persistMetaNow();
    if (state.tab === 'settings') renderPanel();
    toast(esc(t('School logo removed')));
  }

  // ---------- sample data / delete all ----------
  function loadSamples() {
    if (!state.ready) return;
    const samples = buildSampleSheets(state.meta);
    const existing = new Set(state.sheets.map(s => s.id));
    samples.forEach(s => {
      while (existing.has(s.id)) s.id = uid('s');
      existing.add(s.id);
      queueSheetSave(s);
    });
    state.sheets = [...state.sheets, ...samples];
    if (!state.activeId) {
      state.activeId = samples[0]?.id || null;
      state.meta.activeSheetId = state.activeId;
      persistMetaNow();
    }
    renderKpis();
    renderTabs();
    if (state.tab === 'sheets') renderSheetsPanel();
    else if (state.tab === 'analytics') renderPanel();
    toast(esc(t('{0} sample students across 3 exams added.', samples.length)));
  }
  function deleteAllSheets() {
    if (!state.sheets.length) { toast(esc(t('There are no answer sheets to delete.'))); return; }
    openConfirmMod({
      title: t('Delete All Answer Sheets?'),
      message: t('Delete every answer sheet on this device? This cannot be undone. Download a JSON backup first if you may need them again.'),
      confirmText: t('Delete all'), cancelText: t('Cancel'), tone: 'danger', iconName: 'trash',
    }, async () => {
      state.sheets = [];
      state.activeId = null;
      state.meta.activeSheetId = null;
      histories.clear();
      resetEditState();
      try { await replaceAllData([], state.meta); } catch (err) { console.warn('[answer-sheets] delete all failed', err); }
      renderAll();
      toast(esc(t('All answer sheets deleted')));
    });
  }

  // ---------- analytics refresh ----------
  let listTimer = null, anRefreshTimer = null, logoTimer = null;
  function refreshAnalyticsBody() {
    if (state.tab !== 'analytics') return;
    const body = $('#as-analytics-body');
    if (!body) return;
    body.innerHTML = analyticsBodyHTML(state.sheets, state.meta, state.anFilter);
  }
  function scheduleAnalyticsRefresh(ms = 160) {
    clearTimeout(anRefreshTimer);
    anRefreshTimer = setTimeout(() => { anRefreshTimer = null; refreshAnalyticsBody(); }, ms);
  }
  function scheduleListRefresh() {
    clearTimeout(listTimer);
    listTimer = setTimeout(() => { listTimer = null; refreshListOnly(); }, 90);
  }

  // ---------- action dispatch ----------
  async function handleAction(act, el, ev) {
    if (!state.ready) {
      if (act === 'shortcuts') openShortcutsModal();
      return;
    }
    switch (act) {
      case 'shortcuts': openShortcutsModal(); return;
      case 'new-sheet': {
        const hadCtx = !!activeSheet();
        const fresh = makeFreshSheet(true);
        state.sheets.unshift(fresh);
        state.activeId = fresh.id;
        state.meta.activeSheetId = fresh.id;
        resetEditState();
        queueSheetSave(fresh);
        persistMetaNow();
        state.tab = 'sheets';
        renderAll();
        closeDrawer();
        toast(esc(t(hadCtx ? 'New sheet created — exam setup & question max marks carried over.' : 'Blank sheet created.')));
        setTimeout(() => {
          const si = wrap.querySelector('#as-editor [data-field="studentName"]');
          if (si) { si.focus(); si.select?.(); }
        }, 35);
        return;
      }
      case 'new-blank-sheet': {
        const fresh = makeFreshSheet(false);
        state.sheets.unshift(fresh);
        state.activeId = fresh.id;
        state.meta.activeSheetId = fresh.id;
        resetEditState();
        queueSheetSave(fresh);
        persistMetaNow();
        state.tab = 'sheets';
        renderAll();
        closeDrawer();
        toast(esc(t('Blank sheet created.')));
        setTimeout(() => {
          const si = wrap.querySelector('#as-editor [data-field="studentName"]');
          if (si) { si.focus(); si.select?.(); }
        }, 35);
        return;
      }
      case 'open-drawer': openDrawer(); return;
      case 'close-drawer': closeDrawer(); return;
      case 'clear-list-search': {
        state.list.q = '';
        const s = $('#as-list-search');
        if (s) { s.value = ''; s.focus(); }
        refreshListOnly();
        return;
      }
      case 'undo': undo(); return;
      case 'redo': redo(); return;
      case 'add-question': addQuestion({ focus: true }); return;
      case 'del-question': deleteQuestion(el.dataset.qid); return;
      case 'duplicate-sheet': duplicateActive(); return;
      case 'delete-sheet': deleteActive(); return;
      case 'clear-sheet': clearActiveSheet(); return;
      case 'export-pdf': exportPdfActive(el); return;
      case 'export-xlsx': exportXlsxActive(); return;
      case 'print-sheet': printActive(); return;
      case 'export-csv': exportCsvActive(); return;
      case 'open-sheet': {
        const id = el.dataset.id;
        if (!state.sheets.some(s => s.id === id)) return;
        state.activeId = id;
        state.meta.activeSheetId = id;
        resetEditState();
        state.tab = 'sheets';
        closeDrawer();
        persistMetaNow();
        renderAll();
        window.scrollTo({ top: 0 });
        return;
      }
      case 'reset-an-filters':
        state.anFilter = BLANK_FILTERS();
        renderPanel();
        return;
      case 'export-workbook': exportAnalyticsXlsx(); return;
      case 'export-json': exportBackupJson(); return;
      case 'export-all-xlsx': exportAllXlsx(); return;
      case 'export-all-csv': exportAllCsv(); return;
      case 'pick-logo': $('#as-logo-file')?.click(); return;
      case 'remove-logo': removeLogo(); return;
      case 'pick-restore': $('#as-restore-file')?.click(); return;
      case 'select-system': setActiveGrading(el.dataset.id); return;
      case 'edit-system': {
        const sys = state.meta.grading.systems.find(s => s.id === el.dataset.id);
        if (sys) openGradingModal(sys);
        return;
      }
      case 'dup-system': duplicateSystem(el.dataset.id); return;
      case 'del-system': deleteSystem(el.dataset.id); return;
      case 'new-system': openGradingModal(null); return;
      case 'reset-grading': resetGrading(); return;
      case 'load-sample': loadSamples(); return;
      case 'delete-all': deleteAllSheets(); return;
      default: return;
    }
  }

  // ---------- modal actions ----------
  function handleModalAction(act, el) {
    if (act === 'add-band') {
      const rows = $('#as-band-rows');
      if (rows) {
        rows.insertAdjacentHTML('beforeend', bandRowHTML({}));
        rows.lastElementChild?.querySelector('.as-band-label')?.focus();
      }
      return;
    }
    if (act === 'remove-band') {
      const row = el.closest('[data-bandrow]');
      const rows = $('#as-band-rows');
      if (row && rows && rows.children.length > 1) row.remove();
      else toast(esc(t('At least one band is needed.')));
      return;
    }
    if (act === 'cancel') { closeModal(); return; }
    const fn = modalState?.handlers?.[act];
    if (fn) fn(el);
  }

  // ---------- wrap event handlers ----------
  async function onWrapClick(e) {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    if (target.closest('#as-modal-root')) {
      if (target.classList?.contains('as-modal-back')) { closeModal(); return; }
      const mActEl = target.closest('[data-as-modal-act]');
      if (mActEl) {
        e.preventDefault();
        handleModalAction(mActEl.dataset.asModalAct, mActEl);
        return;
      }
      if (target.closest('.as-modal-x')) closeModal();
      return;
    }
    const tabBtn = target.closest('[data-as-tab]');
    if (tabBtn) { switchTab(tabBtn.dataset.asTab); return; }
    const card = target.closest('.as-scard[data-sheet-id]');
    if (card) { selectSheet(card.dataset.sheetId); return; }
    const actEl = target.closest('[data-as-act]');
    if (actEl) {
      if (actEl.tagName === 'SELECT') return;
      e.preventDefault();
      await handleAction(actEl.dataset.asAct, actEl, e);
    }
  }

  function onWrapInput(e) {
    const tEl = e.target instanceof Element ? e.target : null;
    if (!tEl) return;
    if (tEl.matches('[data-field]')) {
      if (tEl.dataset.field !== 'date') onDetailInput(tEl);
      return;
    }
    if (tEl.matches('[data-qfield]')) { onQuestionInput(tEl); return; }
    if (tEl.matches('[data-meta-field]')) { onMetaInput(tEl); return; }
    if (tEl.id === 'as-list-search') {
      state.list.q = tEl.value;
      scheduleListRefresh();
      return;
    }
    if (tEl.matches('[data-an-filter]')) {
      const key = tEl.dataset.anFilter;
      state.anFilter[key] = tEl.value;
      if (key === 'q') scheduleAnalyticsRefresh(170);
      else refreshAnalyticsBody();
    }
  }

  function onWrapChange(e) {
    const tEl = e.target instanceof Element ? e.target : null;
    if (!tEl) return;
    if (tEl.id === 'as-list-sort') { state.list.sort = tEl.value; refreshListOnly(); return; }
    if (tEl.matches('[data-field="date"]')) { onDateChange(tEl); return; }
    if (tEl.matches('[data-an-filter]')) {
      state.anFilter[tEl.dataset.anFilter] = tEl.value;
      refreshAnalyticsBody();
      return;
    }
    if (tEl.id === 'as-grading-active') { setActiveGrading(tEl.value); return; }
    if (tEl.id === 'as-logo-file') {
      const f = tEl.files?.[0];
      tEl.value = '';
      handleLogoFile(f);
      return;
    }
    if (tEl.id === 'as-restore-file') {
      const f = tEl.files?.[0];
      tEl.value = '';
      handleRestoreFile(f);
      return;
    }
    if (tEl.matches('[data-meta-field]')) {
      onMetaInput(tEl);
      queueMetaSave();
    }
  }

  function onWrapFocusOut(e) {
    const tEl = e.target instanceof Element ? e.target : null;
    if (!tEl || !tEl.isConnected) return;
    if (tEl.matches('[data-qfield]')) normalizeQOnBlur(tEl);
    else if (tEl.matches('[data-field]')) normalizeDetailOnBlur(tEl);
  }

  function onWrapKeyDown(e) {
    if (e.isComposing) return;
    const tEl = e.target instanceof Element ? e.target : null;
    if (!tEl) return;
    // Modal keyboard shortcuts (Enter activates the primary action for simple dialogs)
    if (modalState) {
      if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
        const tag = tEl.tagName;
        if (tag === 'TEXTAREA' || tag === 'BUTTON') return;
        if (modalState.kind === 'info') { e.preventDefault(); closeModal(); return; }
        if (modalState.kind === 'confirm') {
          e.preventDefault();
          wrap.querySelector('#as-modal-root [data-as-modal-act="confirm"]')?.click();
          return;
        }
        if (modalState.kind === 'restore') {
          e.preventDefault();
          wrap.querySelector('#as-modal-root [data-as-modal-act="restore"]')?.click();
          return;
        }
      }
      return;
    }
    if (e.key !== 'Enter') return;
    // Question mark inputs
    if (tEl.matches('[data-qfield]')) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        handleQEnter(tEl); // normalize first
        addQuestion({ focus: true });
        return;
      }
      if (e.shiftKey || e.altKey) return;
      e.preventDefault();
      handleQEnter(tEl);
      return;
    }
    // Detail / notes inputs: move to the next field
    if (tEl.matches('[data-field]') && tEl.tagName !== 'TEXTAREA') {
      if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const fields = $$('#as-editor [data-field]').filter(x => x.tagName !== 'TEXTAREA' && !x.readOnly && !x.disabled);
      const i = fields.indexOf(tEl);
      const next = fields[i + 1];
      if (next) { next.focus(); next.select?.(); }
      else {
        const addBtn = wrap.querySelector('#as-editor [data-as-act="add-question"]');
        if (addBtn) addBtn.focus();
        else tEl.blur();
      }
      return;
    }
    // Profile inputs
    if (tEl.matches('[data-meta-field]') && tEl.tagName === 'INPUT') {
      if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const fields = $$('[data-meta-field]');
      const i = fields.indexOf(tEl);
      const next = fields[i + 1];
      if (next) { next.focus(); next.select?.(); }
      else tEl.blur();
    }
  }

  function isTypingTarget(node) {
    if (!(node instanceof Element)) return false;
    const tag = node.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable;
  }

  function onDocKeyDown(e) {
    if (!wrap.isConnected) return;
    const key = e.key;
    const mod = e.ctrlKey || e.metaKey;
    // Escape closes modal, then drawer
    if (key === 'Escape') {
      if (modalState) { e.preventDefault(); closeModal(); return; }
      const p = $('#as-listpanel');
      if (p?.classList.contains('open')) { e.preventDefault(); closeDrawer(); return; }
      return;
    }
    if (modalState) return;
    if (mod && !e.altKey) {
      const k = key.toLowerCase();
      if (k === 's') { e.preventDefault(); saveNow(); return; }
      if (k === 'p') { e.preventDefault(); printActive(); return; }
      if ((k === 'z' || k === 'y') && state.ready && state.tab === 'sheets' && activeSheet()) {
        const tEl = e.target instanceof Element ? e.target : null;
        if (tEl && tEl.closest('#as-list-search, #as-list-sort')) return; // let native text undo work in search
        e.preventDefault();
        if (k === 'y' || (k === 'z' && e.shiftKey)) redo();
        else undo();
        return;
      }
    }
    if (e.altKey && !mod) {
      const k = key.toLowerCase();
      if (k === 'n') { e.preventDefault(); handleAction('new-sheet', null, e); return; }
      if (k === 'd') { e.preventDefault(); duplicateActive(); return; }
      return;
    }
    if (state.ready && !mod && !e.altKey && !isTypingTarget(e.target)) {
      if (key === '?') { e.preventDefault(); openShortcutsModal(); return; }
      if (key === '/') {
        if (state.tab === 'sheets') {
          const s = $('#as-list-search');
          if (s) { e.preventDefault(); s.focus(); s.select?.(); }
        } else if (state.tab === 'analytics') {
          const s = $('#as-an-search');
          if (s) { e.preventDefault(); s.focus(); s.select?.(); }
        }
      }
    }
  }

  function onPageHide() {
    if (disposed) return;
    // Runs synchronously up to the first await, so the meta journal is written before unload.
    flushMetaSave().catch(() => {});
    flushPendingSaves().catch(() => {});
  }
  function onVisibilityChange() {
    if (document.visibilityState === 'hidden' && !disposed) {
      flushMetaSave().catch(() => {});
    }
  }

  // ---------- wire up & load ----------
  wrap.addEventListener('click', onWrapClick);
  wrap.addEventListener('input', onWrapInput);
  wrap.addEventListener('change', onWrapChange);
  wrap.addEventListener('focusout', onWrapFocusOut);
  wrap.addEventListener('keydown', onWrapKeyDown);
  document.addEventListener('keydown', onDocKeyDown);
  window.addEventListener('beforeprint', onBeforePrint);
  window.addEventListener('afterprint', onAfterPrint);
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibilityChange);

  init();

  return function cleanup() {
    if (disposed) return;
    disposed = true;
    clearTimeout(metaTimer); metaTimer = null;
    clearTimeout(sideTimer); sideTimer = null;
    clearTimeout(anTimer); anTimer = null;
    clearTimeout(listTimer); listTimer = null;
    clearTimeout(anRefreshTimer); anRefreshTimer = null;
    clearTimeout(logoTimer); logoTimer = null;
    clearTimeout(printResetTimer); printResetTimer = null;
    wrap.removeEventListener('click', onWrapClick);
    wrap.removeEventListener('input', onWrapInput);
    wrap.removeEventListener('change', onWrapChange);
    wrap.removeEventListener('focusout', onWrapFocusOut);
    wrap.removeEventListener('keydown', onWrapKeyDown);
    document.removeEventListener('keydown', onDocKeyDown);
    window.removeEventListener('beforeprint', onBeforePrint);
    window.removeEventListener('afterprint', onAfterPrint);
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    setSaveNotifier(null);
    closeDrawer();
    closeModal();
    // Persist anything pending before leaving the view
    if (metaDirty) {
      metaDirty = false;
      try { saveMetaNow(state.meta); } catch { /* noop */ }
    }
    flushPendingSaves().catch(() => {});
  };
}

