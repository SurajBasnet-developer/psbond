// Marks Calculator — fast single-box entry: type a mark, press Enter, box clears
// itself and the running total updates instantly. Works fully offline.
import '../marks.css';
import { icon, esc, toast, haptic } from '../ui/dom.js';
import { t } from '../i18n.js';
import { get, set } from '../modules/storage.js';
import { sanitizeDecimalInput, fmtNum, round2 } from '../modules/answerSheets.js';

const STORE_KEY = 'marksCalc';
const HISTORY_LIMIT = 60;

const GRADES = [
  [90, 'A+'], [80, 'A'], [70, 'B+'], [60, 'B'],
  [50, 'C+'], [40, 'C'], [35, 'D'], [0, 'NG'],
];

function loadState() {
  const raw = get(STORE_KEY, {});
  const marks = Array.isArray(raw?.marks)
    ? raw.marks.map(Number).filter(n => Number.isFinite(n) && n >= 0).map(round2)
    : [];
  return {
    marks,
    fullMarks: sanitizeDecimalInput(raw?.fullMarks ?? ''),
    passMarks: sanitizeDecimalInput(raw?.passMarks ?? ''),
  };
}

function gradeFor(pct) {
  return (GRADES.find(([min]) => pct + 1e-9 >= min) || GRADES.at(-1))[1];
}

export function render(view) {
  const state = loadState();
  const history = [];
  let clearArmed = false;
  let clearTimer = null;

  view.innerHTML = `
    <div class="mc-wrap">
      <div class="header"><div class="brand">${icon('calculator')} ${esc(t('Marks Calculator'))}</div></div>

      <section class="mc-hero" aria-live="polite">
        <div class="mc-hero-top">
          <div>
            <div class="mc-hero-label">${esc(t('Total marks'))}</div>
            <div class="mc-total" id="mc-total">0</div>
            <div class="mc-count" id="mc-count">${esc(t('{0} marks', 0))}</div>
          </div>
          <div class="mc-badge" id="mc-badge" hidden></div>
        </div>
        <div class="mc-progress" id="mc-progress" hidden>
          <div class="mc-progress-track"><i id="mc-bar"></i></div>
          <div class="mc-progress-meta">
            <span id="mc-pct"></span>
            <span id="mc-pass"></span>
          </div>
        </div>
        <div class="mc-mini-stats">
          <div><span>${esc(t('Average'))}</span><b id="mc-avg">—</b></div>
          <div><span>${esc(t('Highest'))}</span><b id="mc-high">—</b></div>
          <div><span>${esc(t('Lowest'))}</span><b id="mc-low">—</b></div>
        </div>
      </section>

      <div class="card mc-entry-card">
        <label class="mc-entry-label" for="mc-input">${esc(t('Enter marks'))}</label>
        <div class="mc-entry-row">
          <input id="mc-input" type="text" inputmode="decimal" enterkeyhint="done"
            placeholder="${esc(t('e.g. 85 or 85, 90, 78'))}" autocomplete="off" autocapitalize="off" spellcheck="false">
          <button class="btn primary mc-add-btn" id="mc-add" type="button">${icon('plus')} ${esc(t('Add'))}</button>
        </div>
        <div class="mc-hint">${esc(t('Type a mark and press Enter — the box clears for the next one.'))}</div>
        <div class="mc-hint muted">${esc(t('Paste or type several marks separated by commas or spaces to add them all at once.'))}</div>
      </div>

      <div class="card mc-settings-card">
        <div class="mc-settings-grid">
          <label class="mc-field" for="mc-full">
            <span>${esc(t('Full marks'))} <em>${esc(t('optional'))}</em></span>
            <input id="mc-full" type="text" inputmode="decimal" placeholder="${esc(t('e.g. 100'))}" autocomplete="off">
          </label>
          <label class="mc-field" for="mc-pass">
            <span>${esc(t('Pass marks'))} <em>${esc(t('optional'))}</em></span>
            <input id="mc-pass" type="text" inputmode="decimal" placeholder="${esc(t('e.g. 35'))}" autocomplete="off">
          </label>
        </div>
        <div class="mc-note" id="mc-note"></div>
      </div>

      <div class="card mc-list-card">
        <div class="mc-list-head">
          <div class="mc-list-title">${esc(t('Added marks'))} <span class="mc-pill" id="mc-list-count">0</span></div>
          <div class="mc-list-actions">
            <button class="btn ghost mc-mini-btn" id="mc-undo" type="button" disabled>${esc(t('Undo'))}</button>
            <button class="btn danger mc-mini-btn" id="mc-clear" type="button" disabled>${esc(t('Clear all'))}</button>
          </div>
        </div>
        <div id="mc-list"></div>
      </div>

      <div class="center small muted mt-20">${esc(t('Quick totals · average · percentage · grade'))}</div>
    </div>
  `;

  const $ = sel => view.querySelector(sel);
  const input = $('#mc-input');
  const fullInput = $('#mc-full');
  const passInput = $('#mc-pass');
  fullInput.value = state.fullMarks;
  passInput.value = state.passMarks;

  function persist() { set(STORE_KEY, state); }
  function snapshot() {
    history.push({ marks: state.marks.slice(), fullMarks: state.fullMarks, passMarks: state.passMarks });
    if (history.length > HISTORY_LIMIT) history.shift();
  }

  function compute() {
    const count = state.marks.length;
    const total = round2(state.marks.reduce((a, b) => a + b, 0));
    const avg = count ? round2(total / count) : 0;
    const hi = count ? Math.max(...state.marks) : null;
    const lo = count ? Math.min(...state.marks) : null;
    const full = Number(state.fullMarks);
    const pass = Number(state.passMarks);
    const hasFull = state.fullMarks !== '' && Number.isFinite(full) && full > 0;
    const hasPass = state.passMarks !== '' && Number.isFinite(pass) && pass > 0;
    const pct = hasFull ? round2((total / full) * 100) : null;
    const passed = hasPass && count ? total + 1e-9 >= pass : null;
    return { count, total, avg, hi, lo, hasFull, hasPass, pct, passed };
  }

  function paintList() {
    const list = $('#mc-list');
    if (!state.marks.length) {
      list.innerHTML = `
        <div class="mc-empty">
          <div class="mc-empty-ico">${icon('calculator')}</div>
          <b>${esc(t('No marks yet'))}</b>
          <span>${esc(t('Type your first mark above — it appears here.'))}</span>
        </div>`;
      return;
    }
    list.innerHTML = `<div class="mc-chips">${state.marks.map((m, i) => `
      <span class="mc-chip">
        <small>#${i + 1}</small>
        <b>${fmtNum(m)}</b>
        <button type="button" data-remove="${i}" aria-label="${esc(t('Remove mark {0}', i + 1))}">${icon('close')}</button>
      </span>`).join('')}</div>`;
  }

  function paint() {
    const s = compute();

    const totalEl = $('#mc-total');
    const totalText = fmtNum(s.total);
    if (totalEl.textContent !== totalText) {
      totalEl.textContent = totalText;
      totalEl.classList.remove('pop');
      void totalEl.offsetWidth;
      totalEl.classList.add('pop');
    }
    $('#mc-count').textContent = t('{0} marks', s.count);
    $('#mc-avg').textContent = s.count ? fmtNum(s.avg) : '—';
    $('#mc-high').textContent = s.count ? fmtNum(s.hi) : '—';
    $('#mc-low').textContent = s.count ? fmtNum(s.lo) : '—';

    const badge = $('#mc-badge');
    if (s.pct !== null) {
      badge.hidden = false;
      badge.innerHTML = `<small>${esc(t('Grade'))}</small><b>${esc(gradeFor(s.pct))}</b>`;
    } else {
      badge.hidden = true;
      badge.innerHTML = '';
    }

    const progress = $('#mc-progress');
    if (s.pct !== null) {
      progress.hidden = false;
      const pct = s.pct;
      $('#mc-bar').style.width = `${Math.max(0, Math.min(100, pct))}%`;
      $('#mc-pct').textContent = t('{0}% of {1}', fmtNum(pct), fmtNum(Number(state.fullMarks)));
      const passEl = $('#mc-pass');
      if (s.passed !== null) {
        passEl.hidden = false;
        passEl.textContent = s.passed
          ? `✓ ${t('Pass')} (${fmtNum(state.passMarks)})`
          : `✕ ${t('Fail')} (${fmtNum(state.passMarks)})`;
        passEl.className = `mc-pass-pill ${s.passed ? 'ok' : 'bad'}`;
      } else {
        passEl.hidden = true;
      }
    } else if (s.hasPass) {
      progress.hidden = false;
      $('#mc-bar').style.width = '0%';
      $('#mc-pct').textContent = t('Pass marks: {0}', fmtNum(state.passMarks));
      const passEl = $('#mc-pass');
      if (s.passed !== null) {
        passEl.hidden = false;
        passEl.textContent = s.passed ? `✓ ${t('Pass')}` : `✕ ${t('Fail')}`;
        passEl.className = `mc-pass-pill ${s.passed ? 'ok' : 'bad'}`;
      } else {
        passEl.hidden = true;
      }
    } else {
      progress.hidden = true;
    }

    const notes = [];
    if (!s.hasFull) notes.push(t('Set full marks to see percentage & grade'));
    if (!s.hasPass) notes.push(t('Set pass marks to check pass/fail'));
    const note = $('#mc-note');
    note.textContent = notes.join(' · ');
    note.hidden = !notes.length;

    $('#mc-list-count').textContent = String(s.count);
    $('#mc-undo').disabled = !history.length;
    $('#mc-clear').disabled = !state.marks.length;
    paintList();
  }

  function resetClearArm() {
    clearArmed = false;
    clearTimeout(clearTimer);
    const btn = $('#mc-clear');
    btn.textContent = t('Clear all');
    btn.classList.remove('armed');
  }

  function focusInput() {
    requestAnimationFrame(() => {
      input.focus({ preventScroll: true });
      const len = input.value.length;
      try { input.setSelectionRange(len, len); } catch { /* noop */ }
    });
  }

  function addFromInput() {
    const raw = input.value.trim();
    if (!raw) {
      toast(esc(t('Type a mark first.')));
      focusInput();
      return;
    }
    const tokens = raw.split(/[\s,;]+/).filter(Boolean);
    const valid = [];
    const invalid = [];
    for (const tok of tokens) {
      if (!/^\d+(?:\.\d+)?$/.test(tok)) { invalid.push(tok); continue; }
      const n = round2(Number(tok));
      if (!Number.isFinite(n) || n < 0) { invalid.push(tok); continue; }
      valid.push(n);
    }
    if (!valid.length) {
      toast(`${esc(t('Ignored invalid value: {0}', invalid.join(', ')))}`);
      input.select();
      return;
    }
    snapshot();
    state.marks.push(...valid);
    persist();
    input.value = '';
    resetClearArm();
    paint();
    haptic(12);
    if (valid.length > 1) toast(esc(t('Added {0} marks', valid.length)));
    if (invalid.length) toast(esc(t('Ignored invalid value: {0}', invalid.join(', '))));
    focusInput();
  }

  function undo() {
    const prev = history.pop();
    if (!prev) return;
    state.marks = prev.marks;
    state.fullMarks = prev.fullMarks;
    state.passMarks = prev.passMarks;
    fullInput.value = state.fullMarks;
    passInput.value = state.passMarks;
    persist();
    resetClearArm();
    paint();
    haptic(10);
    toast(esc(t('Undone')));
  }

  function clearAll() {
    if (!state.marks.length) return;
    if (!clearArmed) {
      clearArmed = true;
      const btn = $('#mc-clear');
      btn.textContent = t('Tap again to clear');
      btn.classList.add('armed');
      clearTimeout(clearTimer);
      clearTimer = setTimeout(resetClearArm, 2600);
      return;
    }
    const n = state.marks.length;
    snapshot();
    state.marks = [];
    persist();
    resetClearArm();
    paint();
    haptic(18);
    toast(esc(t('Cleared {0} marks', n)));
    focusInput();
  }

  // ---------- events ----------
  $('#mc-add').addEventListener('click', addFromInput);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addFromInput();
    }
  });

  fullInput.addEventListener('input', () => {
    const clean = sanitizeDecimalInput(fullInput.value);
    if (clean !== fullInput.value) fullInput.value = clean;
    state.fullMarks = clean;
    persist();
    paint();
  });
  passInput.addEventListener('input', () => {
    const clean = sanitizeDecimalInput(passInput.value);
    if (clean !== passInput.value) passInput.value = clean;
    state.passMarks = clean;
    persist();
    paint();
  });
  [fullInput, passInput].forEach(inp => inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); inp.blur(); focusInput(); }
  }));

  $('#mc-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-remove]');
    if (!btn) return;
    const idx = Number(btn.dataset.remove);
    if (!Number.isInteger(idx) || idx < 0 || idx >= state.marks.length) return;
    snapshot();
    state.marks.splice(idx, 1);
    persist();
    resetClearArm();
    paint();
    haptic(10);
  });

  $('#mc-undo').addEventListener('click', undo);
  $('#mc-clear').addEventListener('click', clearAll);

  // keep clear button state fresh when the view is left
  paint();
  focusInput();

  return () => {
    clearTimeout(clearTimer);
    persist();
  };
}
