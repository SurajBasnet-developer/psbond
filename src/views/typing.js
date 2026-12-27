// Nepali Typing — 76-lesson trainer, romanized → Unicode converter, timed speed test & tutorials.
import '../typing.css';
import { icon, esc, toast, haptic } from '../ui/dom.js';
import { t } from '../i18n.js';
import { get, set, addXP } from '../modules/storage.js';
import {
  transliterate, normalizeAnswer, isCorrect,
  VOWEL_TABLE, MATRA_TABLE, CONSONANT_TABLE,
} from '../modules/nepaliTyping.js';
import { TYPING_MODULES, TYPING_LESSONS, TYPING_TUTORIALS } from '../data/typingLessons.js';
import {
  proofreadNepali, applyCorrections,
  loadNepaliLexicon, isNepaliLexiconReady, getNepaliLexiconState,
} from '../modules/nepaliProofreader.js';

const PROGRESS_KEY = 'typingProgress';
const CANVAS_DRAFT_KEY = 'typingCanvasDraft';
const CANVAS_USER_WORDS_KEY = 'typingCanvasUserWords';
const CANVAS_SAMPLE = 'नमस्ते, मेरो नाम राम हो। म तपाईको साथी हुँ। हामी सबै मिलेर काम गर्नु पर्छ। हामीसंग धेरै किताब हरु छन। आज मौसम राम्रो छ।';

function loadCanvasDraft() {
  const v = get(CANVAS_DRAFT_KEY, '');
  return typeof v === 'string' ? v : '';
}

function loadCanvasUserWords() {
  const v = get(CANVAS_USER_WORDS_KEY, []);
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter(w => typeof w === 'string' && w.trim()).map(w => w.trim()))];
}

function buildMarkedHTML(text, issues) {
  let html = '';
  let pos = 0;
  for (let i = 0; i < issues.length; i++) {
    const iss = issues[i];
    if (iss.start > pos) html += esc(text.slice(pos, iss.start));
    const label = iss.suggestions.length
      ? `${iss.word} → ${iss.suggestions.join(', ')}`
      : iss.word;
    html += `<span class="np-mark" data-issue="${i}" role="button" aria-label="${esc(label)}">${esc(text.slice(iss.start, iss.end))}</span>`;
    pos = iss.end;
  }
  if (pos < text.length) html += esc(text.slice(pos));
  // A trailing newline needs a trailing <br> so the caret can sit on the next line.
  if (text.endsWith('\n')) html += '<br>';
  return html;
}

function getSelectionOffsets(root) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const preStart = range.cloneRange();
  preStart.selectNodeContents(root);
  preStart.setEnd(range.startContainer, range.startOffset);
  const start = preStart.toString().length;
  const preEnd = range.cloneRange();
  preEnd.selectNodeContents(root);
  preEnd.setEnd(range.endContainer, range.endOffset);
  const end = preEnd.toString().length;
  return { start, end };
}

function setCaretOffset(root, offset) {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  let remaining = Math.max(0, offset);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  let placed = false;
  while ((node = walker.nextNode())) {
    const len = node.nodeValue.length;
    if (remaining <= len) {
      range.setStart(node, remaining);
      range.collapse(true);
      placed = true;
      break;
    }
    remaining -= len;
  }
  if (!placed) {
    range.selectNodeContents(root);
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

function loadProgress() {
  const raw = get(PROGRESS_KEY, {});
  return {
    lessons: raw && typeof raw.lessons === 'object' && raw.lessons ? raw.lessons : {},
    sessions: Number(raw?.sessions) || 0,
    bestWpm: Number(raw?.bestWpm) || 0,
    bestAccuracy: Number(raw?.bestAccuracy) || 0,
    totalCorrect: Number(raw?.totalCorrect) || 0,
    totalWrong: Number(raw?.totalWrong) || 0,
  };
}

const MODULE_BY_ID = Object.fromEntries(TYPING_MODULES.map(m => [m.id, m]));
const LESSON_INDEX = new Map(TYPING_LESSONS.map((l, i) => [l.id, i]));
const ALL_ITEMS = TYPING_LESSONS.flatMap(l => l.items);
const fmtPct = v => `${Math.round(v)}%`;
const fmtWpm = v => String(Math.round(v || 0));
const fmtClock = ms => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
};
const fmtSecs = sec => sec < 60 ? `${Math.round(sec)}s` : `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s`;
const escAttr = s => esc(s).replace(/`/g, '&#96;');

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function copyText(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
  }
  return Promise.resolve(legacyCopy(text));
}
function legacyCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch { /* noop */ }
  ta.remove();
}

export function render(view) {
  const progress = loadProgress();

  const state = {
    tab: 'lessons',
    module: 'all',
    query: '',
    practice: null,      // active lesson session
    speed: null,         // active / finished speed test
    speedDuration: 60,
    canvas: { text: loadCanvasDraft() },
  };

  let lessonTick = null;
  let advanceTimer = null;
  let speedTick = null;
  let canvasCleanup = null;

  view.innerHTML = `
    <div class="nt-wrap">
      <div class="header">
        <div class="brand">${icon('keyboard')} ${esc(t('Nepali Typing'))}</div>
        <span class="nt-roman-pill">${esc(t('Romanized → Unicode'))}</span>
      </div>

      <section class="nt-hero">
        <div class="nt-hero-deco">क</div>
        <div class="nt-hero-title">नेपाली टाइपिङ अभ्यास</div>
        <div class="nt-hero-sub">${esc(t('Type romanized Nepali and watch it turn into Unicode — {0} guided lessons from letters to sentences.', TYPING_LESSONS.length))}</div>
        <div class="nt-hero-stats">
          <div><b id="nt-stat-lessons">0/${TYPING_LESSONS.length}</b><span>${esc(t('Lessons done'))}</span></div>
          <div><b id="nt-stat-sessions">0</b><span>${esc(t('Sessions'))}</span></div>
          <div><b id="nt-stat-wpm">—</b><span>${esc(t('Best WPM'))}</span></div>
        </div>
      </section>

      <div class="nt-tabs" id="nt-tabs" role="tablist">
        <button type="button" data-tab="lessons" class="nt-tab">${esc(t('Lessons'))}</button>
        <button type="button" data-tab="canvas" class="nt-tab">${esc(t('Writing Canvas'))}</button>
        <button type="button" data-tab="convert" class="nt-tab">${esc(t('Type & Convert'))}</button>
        <button type="button" data-tab="speed" class="nt-tab">${esc(t('Speed Test'))}</button>
        <button type="button" data-tab="tutorial" class="nt-tab">${esc(t('Tutorial'))}</button>
      </div>

      <div id="nt-body"></div>
    </div>
  `;

  const $ = sel => view.querySelector(sel);
  const body = $('#nt-body');

  function saveProgress() { set(PROGRESS_KEY, progress); }

  function paintHeroStats() {
    const done = Object.values(progress.lessons).filter(r => r?.done).length;
    const l = $('#nt-stat-lessons');
    if (l) l.textContent = `${done}/${TYPING_LESSONS.length}`;
    const s = $('#nt-stat-sessions');
    if (s) s.textContent = String(progress.sessions || 0);
    const w = $('#nt-stat-wpm');
    if (w) w.textContent = progress.bestWpm ? String(progress.bestWpm) : '—';
  }

  function paintTabs() {
    view.querySelectorAll('.nt-tab').forEach(b => {
      const on = b.dataset.tab === state.tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function teardown() {
    clearInterval(lessonTick); lessonTick = null;
    clearTimeout(advanceTimer); advanceTimer = null;
    clearInterval(speedTick); speedTick = null;
    if (state.speed) state.speed.running = false;
    if (canvasCleanup) { canvasCleanup(); canvasCleanup = null; }
  }

  function switchTab(tab) {
    if (tab === state.tab && !state.practice) { /* still re-render */ }
    teardown();
    state.tab = tab;
    state.practice = null;
    if (tab !== 'speed') state.speed = null;
    paintTabs();
    paintBody();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  $('#nt-tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    switchTab(b.dataset.tab);
  });

  // =====================================================================
  // LESSONS LIST
  // =====================================================================
  function lessonCardHTML(l) {
    const mod = MODULE_BY_ID[l.module];
    const rec = progress.lessons[l.id];
    const done = !!rec?.done;
    return `
      <button type="button" class="nt-lesson-card ${done ? 'done' : ''}" data-lesson="${escAttr(l.id)}">
        <span class="nt-lesson-emoji" style="background:${mod.color}22;border-color:${mod.color}55">${mod.emoji}</span>
        <span class="nt-lesson-info">
          <span class="nt-lesson-top">
            <span class="nt-lesson-mod" style="color:${mod.color}">${esc(mod.name)} · ${esc(mod.nameNe)}</span>
            ${done ? `<span class="nt-done-pill">✓ ${esc(t('Done'))}${rec.bestAccuracy ? ` · ${fmtPct(rec.bestAccuracy)}` : ''}</span>` : ''}
          </span>
          <b class="nt-lesson-title">${esc(l.title)} <span>${esc(l.titleNe)}</span></b>
          <small class="nt-lesson-meta">${esc(t('{0} items', l.items.length))}</small>
          <span class="nt-lesson-desc">${esc(l.desc)}</span>
        </span>
        <span class="nt-lesson-go">${icon('chev')}</span>
      </button>`;
  }

  function paintLessonCards() {
    const host = $('#nt-lesson-list');
    if (!host) return;
    const q = state.query.trim().toLowerCase();
    const list = TYPING_LESSONS.filter(l => {
      if (state.module !== 'all' && l.module !== state.module) return false;
      if (!q) return true;
      const mod = MODULE_BY_ID[l.module];
      return `${l.title} ${l.titleNe} ${l.desc} ${mod?.name || ''} ${mod?.nameNe || ''}`.toLowerCase().includes(q);
    });
    if (!list.length) {
      host.innerHTML = `<div class="nt-empty"><div class="nt-empty-ico">🔍</div><b>${esc(t('No lessons match'))}</b><small>${esc(t('Try another word or pick a different module.'))}</small></div>`;
      return;
    }
    host.innerHTML = list.map(lessonCardHTML).join('');
  }

  function renderLessonList() {
    paintTabs();
    const mods = [{ id: 'all', emoji: '✨', name: t('All'), nameNe: t('All'), color: '#ff9a6b' }, ...TYPING_MODULES];
    body.innerHTML = `
      <div class="nt-toolbar">
        <div class="nt-mod-chips" id="nt-mod-chips">
          ${mods.map(m => {
            const count = m.id === 'all' ? TYPING_LESSONS.length : TYPING_LESSONS.filter(l => l.module === m.id).length;
            return `<button type="button" class="nt-mod-chip ${state.module === m.id ? 'on' : ''}" data-mod="${escAttr(m.id)}">${m.emoji} ${esc(m.name)}${m.id !== 'all' ? ` <small>${count}</small>` : ''}</button>`;
          }).join('')}
        </div>
        <div class="nt-search">
          ${icon('search')}
          <input id="nt-search" type="search" placeholder="${escAttr(t('Search lessons…'))}" value="${escAttr(state.query)}" autocomplete="off">
        </div>
      </div>
      <div class="nt-lesson-list" id="nt-lesson-list"></div>
    `;
    paintLessonCards();

    $('#nt-mod-chips').addEventListener('click', e => {
      const b = e.target.closest('[data-mod]');
      if (!b) return;
      state.module = b.dataset.mod;
      renderLessonList();
    });
    const search = $('#nt-search');
    search.addEventListener('input', () => {
      state.query = search.value;
      paintLessonCards();
    });
    $('#nt-lesson-list').addEventListener('click', e => {
      const card = e.target.closest('[data-lesson]');
      if (!card) return;
      startLesson(card.dataset.lesson);
    });
  }

  // =====================================================================
  // LESSON PRACTICE
  // =====================================================================
  function startLesson(id) {
    teardown();
    const lesson = TYPING_LESSONS.find(l => l.id === id);
    if (!lesson) return;
    state.tab = 'lessons';
    state.practice = {
      lesson,
      index: 0,
      correct: 0,
      wrong: 0,
      chars: 0,
      startedAt: Date.now(),
      locked: false,
      done: false,
      hint: true,
      result: null,
    };
    paintTabs();
    renderPractice();
    lessonTick = setInterval(paintPracticeLive, 500);
  }

  function practiceLiveNumbers(session) {
    const elapsed = Math.max(1, (Date.now() - session.startedAt) / 1000);
    const attempts = session.correct + session.wrong;
    const accuracy = attempts ? (session.correct / attempts) * 100 : 100;
    const wpm = session.chars ? (session.chars / 5) / (elapsed / 60) : 0;
    return { elapsed, accuracy, wpm };
  }

  function paintPracticeLive() {
    const s = state.practice;
    if (!s || s.done) return;
    const { elapsed, accuracy, wpm } = practiceLiveNumbers(s);
    const acc = $('#nt-acc'); if (acc) acc.textContent = fmtPct(accuracy);
    const w = $('#nt-wpm'); if (w) w.textContent = fmtWpm(wpm);
    const tm = $('#nt-time'); if (tm) tm.textContent = fmtSecs(elapsed);
  }

  function setPracticeFeedback(kind, html) {
    const fb = $('#nt-feedback');
    if (!fb) return;
    fb.className = `nt-feedback ${kind || ''}`;
    fb.innerHTML = html || '';
  }

  function paintPracticeItem() {
    const s = state.practice;
    if (!s || s.done) return;
    const item = s.lesson.items[s.index];
    const total = s.lesson.items.length;
    const target = $('#nt-target');
    if (target) {
      target.textContent = item.ne;
      target.classList.toggle('long', item.ne.length > 18);
      target.classList.remove('pop');
      void target.offsetWidth;
      target.classList.add('pop');
    }
    const hint = $('#nt-hint');
    if (hint) hint.textContent = item.roman;
    const hintRow = $('#nt-hint-row');
    if (hintRow) hintRow.hidden = !s.hint;
    const hintBtn = $('#nt-hint-toggle');
    if (hintBtn) hintBtn.textContent = s.hint ? t('Hide hint') : t('Show hint');
    const count = $('#nt-item-count');
    if (count) count.textContent = t('{0} / {1}', s.index + 1, total);
    const bar = $('#nt-progress-bar');
    if (bar) bar.style.width = `${(s.index / total) * 100}%`;
    const input = $('#nt-input');
    if (input) { input.value = ''; input.classList.remove('bad'); }
    const prev = $('#nt-preview');
    if (prev) prev.textContent = '';
    setPracticeFeedback('', '');
    paintPracticeLive();
  }

  function renderPractice() {
    const s = state.practice;
    if (!s) { renderLessonList(); return; }
    paintTabs();
    if (s.result) { renderLessonResult(); return; }
    const lesson = s.lesson;
    const mod = MODULE_BY_ID[lesson.module];
    const total = lesson.items.length;
    body.innerHTML = `
      <div class="nt-practice">
        <div class="nt-practice-top">
          <button type="button" class="btn ghost nt-back" id="nt-back">← ${esc(t('All lessons'))}</button>
          <span class="nt-practice-count" id="nt-item-count">${esc(t('{0} / {1}', s.index + 1, total))}</span>
        </div>
        <div class="nt-practice-head">
          <span class="nt-mod-line" style="color:${mod.color}">${mod.emoji} ${esc(mod.name)} · ${esc(mod.nameNe)}</span>
          <h2>${esc(lesson.title)} <span>${esc(lesson.titleNe)}</span></h2>
          <p>${esc(lesson.desc)}</p>
        </div>
        <div class="nt-progress"><i id="nt-progress-bar" style="width:${(s.index / total) * 100}%"></i></div>

        <div class="nt-stage">
          <div class="nt-target-label">${esc(t('Type this in romanized Nepali'))}</div>
          <div class="nt-target" id="nt-target" aria-live="polite"></div>

          <div class="nt-hint-row" id="nt-hint-row">
            <span class="nt-hint-label">${esc(t('Hint'))}</span>
            <code id="nt-hint"></code>
            <button type="button" class="nt-hint-toggle" id="nt-hint-toggle">${esc(t('Hide hint'))}</button>
          </div>

          <input id="nt-input" class="nt-input" type="text" inputmode="text" enterkeyhint="done"
            autocomplete="off" autocapitalize="off" spellcheck="false"
            placeholder="${escAttr(t('Type romanized Nepali here…'))}" aria-label="${escAttr(t('Type romanized Nepali'))}">

          <div class="nt-preview"><span>${esc(t('Unicode preview'))}</span><b id="nt-preview"></b></div>
          <div class="nt-feedback" id="nt-feedback" aria-live="polite"></div>

          <div class="nt-actions">
            <button type="button" class="btn primary" id="nt-check">${esc(t('Check'))} ⏎</button>
            <button type="button" class="btn ghost" id="nt-restart">${esc(t('Restart'))}</button>
          </div>
        </div>

        <div class="nt-live-stats">
          <span>${esc(t('Accuracy'))} <b id="nt-acc">100%</b></span>
          <span>${esc(t('WPM'))} <b id="nt-wpm">0</b></span>
          <span>${esc(t('Time'))} <b id="nt-time">0s</b></span>
        </div>
      </div>
    `;

    paintPracticeItem();
    const input = $('#nt-input');
    input.addEventListener('input', () => {
      const prev = $('#nt-preview');
      if (prev) prev.textContent = transliterate(input.value);
      input.classList.remove('bad');
      setPracticeFeedback('', '');
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); checkPractice(); }
    });
    $('#nt-check').addEventListener('click', checkPractice);
    $('#nt-restart').addEventListener('click', () => startLesson(lesson.id));
    $('#nt-back').addEventListener('click', () => { teardown(); state.practice = null; renderLessonList(); });
    $('#nt-hint-toggle').addEventListener('click', () => {
      s.hint = !s.hint;
      const row = $('#nt-hint-row');
      if (row) row.hidden = !s.hint;
      $('#nt-hint-toggle').textContent = s.hint ? t('Hide hint') : t('Show hint');
      $('#nt-input')?.focus();
    });
    requestAnimationFrame(() => input.focus());
  }

  function checkPractice() {
    const s = state.practice;
    if (!s || s.done || s.locked) return;
    const input = $('#nt-input');
    if (!input) return;
    const raw = input.value;
    if (!raw.trim()) {
      input.focus();
      return;
    }
    const item = s.lesson.items[s.index];
    const got = transliterate(raw);
    if (isCorrect(raw, item.ne)) {
      s.correct += 1;
      s.chars += item.ne.length;
      haptic(10);
      setPracticeFeedback('ok', `✓ ${esc(t('Correct!'))}`);
      input.value = '';
      const prev = $('#nt-preview');
      if (prev) prev.textContent = '';
      paintPracticeLive();
      const next = s.index + 1;
      const total = s.lesson.items.length;
      const bar = $('#nt-progress-bar');
      if (bar) bar.style.width = `${(next / total) * 100}%`;
      if (next >= total) {
        s.index = next;
        finishLesson();
        return;
      }
      s.locked = true;
      clearTimeout(advanceTimer);
      advanceTimer = setTimeout(() => {
        if (!state.practice || state.practice !== s || s.done) return;
        s.index = next;
        s.locked = false;
        paintPracticeItem();
        $('#nt-input')?.focus();
      }, 240);
    } else {
      s.wrong += 1;
      haptic(22);
      input.classList.add('bad');
      setPracticeFeedback('bad', `✕ ${esc(t('Not yet'))} — ${esc(t('you typed'))}: <b>${esc(got || '—')}</b>`);
      input.select();
      paintPracticeLive();
    }
  }

  function finishLesson() {
    const s = state.practice;
    if (!s || s.done) return;
    s.done = true;
    clearInterval(lessonTick); lessonTick = null;
    clearTimeout(advanceTimer); advanceTimer = null;

    const total = s.lesson.items.length;
    const elapsed = Math.max(1, (Date.now() - s.startedAt) / 1000);
    const attempts = s.correct + s.wrong;
    const accuracy = attempts ? Math.round((s.correct / attempts) * 100) : 100;
    const wpm = Math.round((s.chars / 5) / (elapsed / 60));

    const prev = progress.lessons[s.lesson.id] || {};
    const firstTime = !prev.done;
    progress.lessons[s.lesson.id] = {
      done: true,
      attempts: (prev.attempts || 0) + 1,
      bestAccuracy: Math.max(prev.bestAccuracy || 0, accuracy),
      bestWpm: Math.max(prev.bestWpm || 0, wpm),
      bestTime: prev.bestTime ? Math.min(prev.bestTime, elapsed) : Math.round(elapsed),
      lastAt: Date.now(),
    };
    progress.sessions = (progress.sessions || 0) + 1;
    progress.totalCorrect = (progress.totalCorrect || 0) + s.correct;
    progress.totalWrong = (progress.totalWrong || 0) + s.wrong;
    if (wpm > (progress.bestWpm || 0)) progress.bestWpm = wpm;
    if (accuracy > (progress.bestAccuracy || 0)) progress.bestAccuracy = accuracy;
    saveProgress();
    let xp = 0;
    if (firstTime) { xp = 8; addXP(xp); }

    const prevBestWpm = prev.bestWpm || 0;
    s.result = {
      total,
      accuracy,
      wpm,
      timeSec: elapsed,
      wrong: s.wrong,
      xp,
      newBest: wpm > prevBestWpm && prevBestWpm > 0,
    };
    paintHeroStats();
    renderLessonResult();
    if (xp) toast(esc(t('Lesson complete! +{0} XP', xp)));
  }

  function renderLessonResult() {
    const s = state.practice;
    if (!s?.result) return;
    const r = s.result;
    const lesson = s.lesson;
    const idx = LESSON_INDEX.get(lesson.id);
    const nextLesson = idx >= 0 && idx < TYPING_LESSONS.length - 1 ? TYPING_LESSONS[idx + 1] : null;
    const rec = progress.lessons[lesson.id];
    body.innerHTML = `
      <div class="nt-result-card card">
        <div class="nt-result-emoji">🎉</div>
        <h2>${esc(t('Lesson complete!'))}</h2>
        <p class="nt-result-sub">${esc(lesson.title)} · ${esc(lesson.titleNe)}</p>
        <div class="nt-result-grid">
          <div><span>${esc(t('Accuracy'))}</span><b>${r.accuracy}%</b></div>
          <div><span>${esc(t('WPM'))}</span><b>${r.wpm}</b></div>
          <div><span>${esc(t('Time'))}</span><b>${fmtSecs(r.timeSec)}</b></div>
          <div><span>${esc(t('Mistakes'))}</span><b>${r.wrong}</b></div>
        </div>
        ${r.newBest ? `<div class="nt-new-best">🚀 ${esc(t('New best speed for this lesson!'))}</div>` : ''}
        ${r.xp ? `<div class="nt-xp-gain">+${r.xp} XP</div>` : ''}
        ${rec ? `<div class="nt-result-best">${esc(t('Best: {0}% accuracy · {1} WPM', Math.round(rec.bestAccuracy || 0), Math.round(rec.bestWpm || 0)))}</div>` : ''}
        <div class="nt-result-actions">
          ${nextLesson ? `<button type="button" class="btn primary" id="nt-next">${esc(t('Next lesson'))} →</button>` : ''}
          <button type="button" class="btn ${nextLesson ? 'ghost' : 'primary'}" id="nt-again">${esc(t('Practice again'))}</button>
          <button type="button" class="btn ghost" id="nt-all">${esc(t('All lessons'))}</button>
        </div>
      </div>
    `;
    $('#nt-again')?.addEventListener('click', () => startLesson(lesson.id));
    $('#nt-all')?.addEventListener('click', () => { teardown(); state.practice = null; renderLessonList(); });
    $('#nt-next')?.addEventListener('click', () => startLesson(nextLesson.id));
    $('#nt-all')?.focus();
  }

  // =====================================================================
  // TYPE & CONVERT SANDBOX
  // =====================================================================
  function renderConvert() {
    paintTabs();
    const samples = [
      ['नमस्ते', 'namaste'], ['नेपाल', 'nepaal'], ['धन्यवाद', 'dhanyavaad'],
      ['मेरो नाम राम हो।', 'mero naam raam ho.'], ['तपाईंलाई कस्तो छ?', 'tapaaiiMlaaii kasto chha?'],
    ];
    body.innerHTML = `
      <div class="card nt-convert-card">
        <div class="nt-convert-head">
          <div>
            <h3>${esc(t('Type & Convert'))}</h3>
            <p>${esc(t('Type in romanized Nepali and copy the Unicode output. Works offline.'))}</p>
          </div>
        </div>
        <label class="nt-field-label" for="nt-conv-in">${esc(t('Romanized input'))}</label>
        <textarea id="nt-conv-in" class="nt-conv-in" rows="4" spellcheck="false" autocomplete="off"
          placeholder="${escAttr(t('e.g. namaste nepaal'))}"></textarea>
        <div class="nt-conv-out-head">
          <span>${esc(t('Unicode output'))}</span>
          <div class="nt-conv-actions">
            <button type="button" class="btn ghost nt-mini-btn" id="nt-conv-copy">${esc(t('Copy'))}</button>
            <button type="button" class="btn ghost nt-mini-btn" id="nt-conv-clear">${esc(t('Clear'))}</button>
          </div>
        </div>
        <div class="nt-conv-out" id="nt-conv-out" aria-live="polite"></div>
        <div class="nt-samples">
          <span class="small muted">${esc(t('Try a sample'))}</span>
          <div class="nt-sample-row">
            ${samples.map(([ne, ro]) => `<button type="button" class="nt-sample" data-sample="${escAttr(ro)}">${esc(ne)} <small>${esc(ro)}</small></button>`).join('')}
          </div>
        </div>
        <div class="nt-conv-note">${esc(t('Rules: aa=आ/ा · ii=ई/ी · uu=ऊ/ू · M=ं · ~=ँ · H=ः · +=् · digits 0–9 become ०–९ · . becomes ।'))}</div>
      </div>
    `;
    const input = $('#nt-conv-in');
    const out = $('#nt-conv-out');
    const paint = () => {
      const val = transliterate(input.value);
      out.textContent = val;
      out.classList.toggle('empty', !val);
      if (!val) out.textContent = t('Unicode output appears here…');
    };
    paint();
    input.addEventListener('input', paint);
    $('#nt-conv-clear').addEventListener('click', () => { input.value = ''; paint(); input.focus(); });
    $('#nt-conv-copy').addEventListener('click', () => {
      const val = transliterate(input.value);
      if (!val) return;
      copyText(val).then(() => toast(esc(t('Copied to clipboard ✨'))));
    });
    body.querySelectorAll('[data-sample]').forEach(b => b.addEventListener('click', () => {
      input.value = b.dataset.sample;
      paint();
      input.focus();
    }));
  }

  // =====================================================================
  // SPEED TEST
  // =====================================================================
  function ensurePool(pool) {
    if (!pool || !pool.length) return shuffle(ALL_ITEMS);
    return pool;
  }

  function startSpeedTest(duration) {
    teardown();
    state.tab = 'speed';
    state.speedDuration = duration;
    state.speed = {
      duration,
      pool: shuffle(ALL_ITEMS),
      index: 0,
      correct: 0,
      wrong: 0,
      chars: 0,
      startedAt: Date.now(),
      endsAt: Date.now() + duration * 1000,
      running: true,
      finished: false,
      hint: false,
      result: null,
    };
    paintTabs();
    renderSpeed();
    speedTick = setInterval(() => {
      const sp = state.speed;
      if (!sp || !sp.running) return;
      if (Date.now() >= sp.endsAt) { finishSpeedTest(); return; }
      paintSpeedLive();
    }, 200);
    requestAnimationFrame(() => $('#nt-speed-input')?.focus());
  }

  function speedLiveNumbers(sp) {
    const now = Math.min(Date.now(), sp.endsAt);
    const elapsed = Math.max(1, (now - sp.startedAt) / 1000);
    const attempts = sp.correct + sp.wrong;
    const accuracy = attempts ? (sp.correct / attempts) * 100 : 100;
    const wpm = sp.chars ? (sp.chars / 5) / (elapsed / 60) : 0;
    return { elapsed, accuracy, wpm };
  }

  function paintSpeedLive() {
    const sp = state.speed;
    if (!sp || !sp.running) return;
    const left = $('#nt-speed-left');
    if (left) left.textContent = fmtClock(sp.endsAt - Date.now());
    const { elapsed, accuracy, wpm } = speedLiveNumbers(sp);
    const acc = $('#nt-speed-acc'); if (acc) acc.textContent = fmtPct(accuracy);
    const w = $('#nt-speed-wpm'); if (w) w.textContent = fmtWpm(wpm);
    const c = $('#nt-speed-correct'); if (c) c.textContent = String(sp.correct);
    const bar = $('#nt-speed-bar');
    if (bar) bar.style.width = `${Math.min(100, (elapsed / sp.duration) * 100)}%`;
  }

  function paintSpeedItem() {
    const sp = state.speed;
    if (!sp || !sp.running) return;
    const item = sp.pool[sp.index % sp.pool.length];
    const target = $('#nt-speed-target');
    if (target) {
      target.textContent = item.ne;
      target.classList.toggle('long', item.ne.length > 18);
      target.classList.remove('pop');
      void target.offsetWidth;
      target.classList.add('pop');
    }
    const hint = $('#nt-speed-hint');
    if (hint) hint.textContent = item.roman;
    const hintRow = $('#nt-speed-hint-row');
    if (hintRow) hintRow.hidden = !sp.hint;
    const hintBtn = $('#nt-speed-hint-toggle');
    if (hintBtn) hintBtn.textContent = sp.hint ? t('Hide hint') : t('Show hint');
    const input = $('#nt-speed-input');
    if (input) { input.value = ''; input.classList.remove('bad'); }
    const prev = $('#nt-speed-preview');
    if (prev) prev.textContent = '';
    const fb = $('#nt-speed-feedback');
    if (fb) { fb.className = 'nt-feedback'; fb.innerHTML = ''; }
    paintSpeedLive();
  }

  function renderSpeed() {
    paintTabs();
    const sp = state.speed;

    if (sp && sp.running) {
      body.innerHTML = `
        <div class="nt-speed-active">
          <div class="nt-speed-top">
            <div class="nt-speed-timer"><span>${esc(t('Time left'))}</span><b id="nt-speed-left">${fmtClock(sp.endsAt - Date.now())}</b></div>
            <button type="button" class="btn ghost nt-mini-btn" id="nt-speed-stop">${esc(t('End test'))}</button>
          </div>
          <div class="nt-progress"><i id="nt-speed-bar" style="width:0%"></i></div>
          <div class="nt-stage">
            <div class="nt-target-label">${esc(t('Type this in romanized Nepali — Enter checks & advances'))}</div>
            <div class="nt-target nt-target-sm" id="nt-speed-target" aria-live="polite"></div>
            <div class="nt-hint-row" id="nt-speed-hint-row" hidden>
              <span class="nt-hint-label">${esc(t('Hint'))}</span>
              <code id="nt-speed-hint"></code>
            </div>
            <button type="button" class="nt-hint-toggle nt-hint-solo" id="nt-speed-hint-toggle">${esc(t('Show hint'))}</button>
            <input id="nt-speed-input" class="nt-input" type="text" enterkeyhint="done"
              autocomplete="off" autocapitalize="off" spellcheck="false"
              placeholder="${escAttr(t('Type romanized Nepali here…'))}" aria-label="${escAttr(t('Type romanized Nepali'))}">
            <div class="nt-preview"><span>${esc(t('Unicode preview'))}</span><b id="nt-speed-preview"></b></div>
            <div class="nt-feedback" id="nt-speed-feedback" aria-live="polite"></div>
          </div>
          <div class="nt-live-stats">
            <span>${esc(t('Correct'))} <b id="nt-speed-correct">0</b></span>
            <span>${esc(t('Accuracy'))} <b id="nt-speed-acc">100%</b></span>
            <span>${esc(t('WPM'))} <b id="nt-speed-wpm">0</b></span>
          </div>
        </div>
      `;
      paintSpeedItem();
      const input = $('#nt-speed-input');
      input.addEventListener('input', () => {
        const prev = $('#nt-speed-preview');
        if (prev) prev.textContent = transliterate(input.value);
        input.classList.remove('bad');
        const fb = $('#nt-speed-feedback');
        if (fb) { fb.className = 'nt-feedback'; fb.innerHTML = ''; }
      });
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); submitSpeed(); }
      });
      $('#nt-speed-hint-toggle').addEventListener('click', () => {
        sp.hint = !sp.hint;
        const row = $('#nt-speed-hint-row');
        if (row) row.hidden = !sp.hint;
        $('#nt-speed-hint-toggle').textContent = sp.hint ? t('Hide hint') : t('Show hint');
        $('#nt-speed-input')?.focus();
      });
      $('#nt-speed-stop').addEventListener('click', () => finishSpeedTest());
      requestAnimationFrame(() => input.focus());
      return;
    }

    if (sp && sp.finished && sp.result) {
      const r = sp.result;
      body.innerHTML = `
        <div class="nt-result-card card">
          <div class="nt-result-emoji">⚡</div>
          <h2>${esc(t("Time's up!"))}</h2>
          <p class="nt-result-sub">${esc(t('{0}-second speed test', r.duration))}</p>
          <div class="nt-result-grid">
            <div><span>${esc(t('WPM'))}</span><b>${r.wpm}</b></div>
            <div><span>${esc(t('Accuracy'))}</span><b>${r.accuracy}%</b></div>
            <div><span>${esc(t('Correct'))}</span><b>${r.correct}</b></div>
            <div><span>${esc(t('Mistakes'))}</span><b>${r.wrong}</b></div>
          </div>
          ${r.isBest ? `<div class="nt-new-best">🏆 ${esc(t('New best WPM!'))}</div>` : (r.prevBest ? `<div class="nt-result-best">${esc(t('Best WPM: {0}', r.prevBest))}</div>` : '')}
          <div class="nt-result-actions">
            <button type="button" class="btn primary" id="nt-speed-again">${esc(t('Try again'))}</button>
            <button type="button" class="btn ghost" id="nt-speed-back">${esc(t('Back to speed test'))}</button>
          </div>
        </div>
      `;
      $('#nt-speed-again').addEventListener('click', () => startSpeedTest(sp.duration));
      $('#nt-speed-back').addEventListener('click', () => { teardown(); state.speed = null; renderSpeed(); });
      return;
    }

    // start screen
    const durations = [30, 60, 120];
    body.innerHTML = `
      <div class="card nt-speed-start">
        <div class="nt-speed-emoji">⚡</div>
        <h3>${esc(t('Timed Speed Test'))}</h3>
        <p>${esc(t('Type as many Nepali letters, words and sentences as you can before the timer runs out. Enter checks and moves to the next item.'))}</p>
        <div class="nt-duration-row">
          ${durations.map(d => `<button type="button" class="nt-duration ${state.speedDuration === d ? 'on' : ''}" data-sec="${d}">${d}s</button>`).join('')}
        </div>
        <div class="nt-speed-best">
          <div><span>${esc(t('Best WPM'))}</span><b>${progress.bestWpm || '—'}</b></div>
          <div><span>${esc(t('Best accuracy'))}</span><b>${progress.bestAccuracy ? fmtPct(progress.bestAccuracy) : '—'}</b></div>
        </div>
        <button type="button" class="btn primary wide" id="nt-speed-start">${esc(t('Start {0}-second test', state.speedDuration))}</button>
      </div>
    `;
    body.querySelectorAll('[data-sec]').forEach(b => b.addEventListener('click', () => {
      state.speedDuration = Number(b.dataset.sec);
      renderSpeed();
    }));
    $('#nt-speed-start').addEventListener('click', () => startSpeedTest(state.speedDuration));
  }

  function submitSpeed() {
    const sp = state.speed;
    if (!sp || !sp.running) return;
    const input = $('#nt-speed-input');
    if (!input) return;
    const raw = input.value;
    if (!raw.trim()) { input.focus(); return; }
    const item = sp.pool[sp.index % sp.pool.length];
    const got = transliterate(raw);
    const fb = $('#nt-speed-feedback');
    if (isCorrect(raw, item.ne)) {
      sp.correct += 1;
      sp.chars += item.ne.length;
      sp.index += 1;
      haptic(8);
      if (sp.index >= sp.pool.length) sp.pool = shuffle(ALL_ITEMS);
      paintSpeedItem();
      requestAnimationFrame(() => $('#nt-speed-input')?.focus());
    } else {
      sp.wrong += 1;
      haptic(18);
      input.classList.add('bad');
      if (fb) {
        fb.className = 'nt-feedback bad';
        fb.innerHTML = `✕ ${esc(t('Not yet'))} — ${esc(t('you typed'))}: <b>${esc(got || '—')}</b>`;
      }
      input.select();
      paintSpeedLive();
    }
  }

  function finishSpeedTest() {
    const sp = state.speed;
    if (!sp || sp.finished) return;
    clearInterval(speedTick); speedTick = null;
    sp.running = false;
    sp.finished = true;
    const elapsed = Math.max(1, (Math.min(Date.now(), sp.endsAt) - sp.startedAt) / 1000);
    const attempts = sp.correct + sp.wrong;
    const accuracy = attempts ? Math.round((sp.correct / attempts) * 100) : 100;
    const wpm = Math.round((sp.chars / 5) / (elapsed / 60));
    const prevBest = progress.bestWpm || 0;
    const isBest = wpm > prevBest;
    progress.sessions = (progress.sessions || 0) + 1;
    progress.totalCorrect = (progress.totalCorrect || 0) + sp.correct;
    progress.totalWrong = (progress.totalWrong || 0) + sp.wrong;
    if (isBest) progress.bestWpm = wpm;
    if (accuracy > (progress.bestAccuracy || 0)) progress.bestAccuracy = accuracy;
    saveProgress();
    if (sp.correct > 0) addXP(5);
    sp.result = {
      duration: sp.duration,
      wpm,
      accuracy,
      correct: sp.correct,
      wrong: sp.wrong,
      elapsed: Math.round(elapsed),
      isBest,
      prevBest,
    };
    paintHeroStats();
    renderSpeed();
  }

  // =====================================================================
  // TUTORIAL
  // =====================================================================
  function tableHTML(headers, rows) {
    return `
      <div class="nt-table-wrap">
        <table class="nt-table">
          <thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>`;
  }

  function renderTutorial() {
    paintTabs();
    body.innerHTML = `
      <div class="nt-tutorial">
        <div class="nt-tutorial-intro">
          <div class="nt-tutorial-badge">📖 ${esc(t('Best tutorials'))}</div>
          <h3>${esc(t('Learn the system in 2 minutes'))}</h3>
          <p>${esc(t('Every lesson uses the same simple romanization. Read the cards below once, then jump into practice.'))}</p>
          <div class="nt-tutorial-actions">
            <button type="button" class="btn primary" id="nt-tut-start">${esc(t('Start Lesson 1'))} →</button>
            <button type="button" class="btn ghost" id="nt-tut-convert">${esc(t('Open converter'))}</button>
          </div>
        </div>
        ${TYPING_TUTORIALS.map(tut => `
          <div class="card nt-tut-card">
            <div class="nt-tut-head">
              <span class="nt-tut-num">${esc(tut.icon)}</span>
              <h3>${esc(tut.title)}</h3>
            </div>
            ${tut.points?.length ? `<ul class="nt-tut-points">${tut.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
            ${tut.vowelTable ? tableHTML(['Nepali', 'Type', 'Sound'], VOWEL_TABLE) : ''}
            ${tut.matraTable ? tableHTML(['Matra', 'Type', 'Example'], MATRA_TABLE) : ''}
            ${tut.consonantTable ? tableHTML(['Letter', 'Type'], CONSONANT_TABLE) : ''}
          </div>`).join('')}
        <div class="nt-tutorial-foot">
          <button type="button" class="btn primary" id="nt-tut-start2">${esc(t('Start Lesson 1'))} →</button>
          <button type="button" class="btn ghost" id="nt-tut-convert2">${esc(t('Open converter'))}</button>
        </div>
      </div>
    `;
    $('#nt-tut-start')?.addEventListener('click', () => startLesson(TYPING_LESSONS[0].id));
    $('#nt-tut-start2')?.addEventListener('click', () => startLesson(TYPING_LESSONS[0].id));
    $('#nt-tut-convert')?.addEventListener('click', () => switchTab('convert'));
    $('#nt-tut-convert2')?.addEventListener('click', () => switchTab('convert'));
  }

  // =====================================================================
  // WRITING CANVAS — paste Nepali text, red underline + hover fixes
  // =====================================================================
  function renderCanvas() {
    paintTabs();
    if (canvasCleanup) { canvasCleanup(); canvasCleanup = null; }

    body.innerHTML = `
      <div class="np-wrap">
        <div class="np-head">
          <div class="np-head-text">
            <h3>${esc(t('Writing Canvas'))}</h3>
            <p>${esc(t('Paste or type Nepali text. Mistakes get a red wavy line — hover or tap one to see the correct word.'))}</p>
          </div>
          <div class="np-head-actions">
            <button type="button" class="btn ghost np-mini" id="np-sample">${esc(t('Try example'))}</button>
            <button type="button" class="btn ghost np-mini" id="np-clear">${esc(t('Clear'))}</button>
          </div>
        </div>

        <div class="np-canvas-shell">
          <div id="np-canvas" class="np-canvas is-empty" contenteditable="true" role="textbox"
            aria-multiline="true" aria-label="${escAttr(t('Nepali text canvas'))}"
            spellcheck="false" autocapitalize="off" data-placeholder="${escAttr(t('Paste or type Nepali text here…'))}"></div>
        </div>

        <div class="np-toolbar">
          <button type="button" class="btn primary np-action" id="np-fix-all">${esc(t('Fix all'))}</button>
          <button type="button" class="btn ghost np-action" id="np-copy-corrected">${esc(t('Copy corrected'))}</button>
          <button type="button" class="btn ghost np-action" id="np-copy-text">${esc(t('Copy text'))}</button>
        </div>

        <div class="np-summary" id="np-summary"></div>
        <div class="np-issues" id="np-issues"></div>
        <div class="np-tip" id="np-tip" role="tooltip" hidden></div>
      </div>
    `;

    const canvas = $('#np-canvas');
    const tip = $('#np-tip');
    const issueBox = $('#np-issues');
    const summaryBox = $('#np-summary');

    let text = typeof state.canvas?.text === 'string' ? state.canvas.text : '';
    let issues = [];
    let userWords = loadCanvasUserWords();
    let activeIdx = -1;
    let composing = false;
    let alive = true;
    let hideTimer = null;
    let saveTimer = null;

    function scheduleSave() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveTimer = null;
        set(CANVAS_DRAFT_KEY, text.slice(0, 50000));
      }, 350);
    }

    function proofreadCurrent() {
      return proofreadNepali(text, { userWords }).issues;
    }

    function refreshProofing() {
      const focused = document.activeElement === canvas;
      const sel = focused ? getSelectionOffsets(canvas) : null;
      issues = proofreadCurrent();
      hideTip();
      canvas.classList.toggle('is-empty', !text);
      canvas.innerHTML = buildMarkedHTML(text, issues);
      paintPanel();
      if (focused) {
        canvas.focus({ preventScroll: true });
        if (sel) setCaretOffset(canvas, sel.start);
      }
    }

    function addWordToDictionary(issue) {
      if (!issue || issue.type !== 'vocabulary') return;
      const word = issue.word.trim();
      if (!word) return;
      if (!userWords.includes(word)) {
        userWords = [...userWords, word];
        set(CANVAS_USER_WORDS_KEY, userWords.slice(0, 1000));
      }
      refreshProofing();
      toast(esc(t('Added to dictionary')));
      haptic(10);
    }

    function hideTip() {
      clearTimeout(hideTimer);
      hideTimer = null;
      activeIdx = -1;
      if (tip) tip.hidden = true;
      canvas.querySelectorAll('.np-mark.np-active').forEach(el => el.classList.remove('np-active'));
    }

    function scheduleHideTip() {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        if (tip && tip.matches(':hover')) return;
        hideTip();
      }, 220);
    }

    function showTip(span, idx) {
      const issue = issues[idx];
      if (!issue || !tip) return;
      clearTimeout(hideTimer);
      canvas.querySelectorAll('.np-mark.np-active').forEach(el => el.classList.remove('np-active'));
      span.classList.add('np-active');
      activeIdx = idx;
      const typeLabels = {
        unicode: t('Unicode'), spelling: t('Spelling'),
        grammar: t('Grammar'), vocabulary: t('Vocabulary'),
      };
      const typeLabel = typeLabels[issue.type] || t('Spelling');
      const hasSugg = issue.suggestions.length > 0;
      tip.innerHTML = `
        <div class="np-tip-top">
          <span class="np-tip-badge ${issue.type}">${esc(typeLabel)}</span>
          <button type="button" class="np-tip-close" aria-label="${escAttr(t('Close'))}">×</button>
        </div>
        <div class="np-tip-row">
          <span class="np-tip-label">${esc(t('Wrong'))}</span>
          <span class="np-tip-wrong">${esc(issue.word)}</span>
        </div>
        <div class="np-tip-row">
          <span class="np-tip-label">${esc(t('Correct'))}</span>
          <span class="np-tip-sugg">
            ${issue.suggestions.map((s, i) => `<button type="button" class="np-fix-btn" data-tip-fix="${i}">${esc(s)}</button>`).join('')}
            ${hasSugg ? '' : `<span class="np-tip-none">${esc(t('No suggestions'))}</span>`}
          </span>
        </div>
        <div class="np-tip-reason">${esc(t(issue.reason))}</div>
        ${issue.type === 'vocabulary'
          ? `<button type="button" class="np-add-btn np-tip-add" data-tip-add="1">${esc(t('Add to dictionary'))}</button>`
          : ''}
        <div class="np-tip-hint">${esc(t(hasSugg ? 'Tap a correct word to replace.' : 'Add this word to your personal dictionary if it is correct.'))}</div>
      `;
      tip.hidden = false;
      const r = span.getBoundingClientRect();
      const tw = tip.offsetWidth;
      const th = tip.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = r.left + r.width / 2 - tw / 2;
      left = Math.max(8, Math.min(vw - tw - 8, left));
      let top = r.top - th - 10;
      if (top < 8) top = r.bottom + 10;
      if (top + th > vh - 8) top = Math.max(8, vh - th - 8);
      tip.style.left = `${Math.round(left)}px`;
      tip.style.top = `${Math.round(top)}px`;
    }

    function paintPanel() {
      const hasText = !!text.trim();
      const count = issues.length;
      const fixable = issues.filter(issue => issue.suggestions.length > 0).length;
      const words = (text.match(/[\u0900-\u0963\u0966-\u097F]+/g) || [])
        .filter(w => /[\u0904-\u0914\u0915-\u0939\u0958-\u0961\u0978-\u097F]/.test(w)).length;
      const lexState = getNepaliLexiconState();
      const fixAll = $('#np-fix-all');
      if (fixAll) fixAll.disabled = !fixable;
      if (!hasText) {
        summaryBox.innerHTML = '';
        issueBox.innerHTML = `<div class="np-clean-hint">${esc(t('Paste Nepali text above — mistakes will be underlined in red.'))}</div>`;
        return;
      }
      const metaWords = `<span class="np-meta">${esc(t('{0} words', words))}</span>`;
      if (count) {
        summaryBox.innerHTML = `<span class="np-pill bad">${esc(t('{0} issues found', count))}</span>${metaWords}`
          + (lexState === 'loading' ? `<span class="np-meta">${esc(t('Loading vocabulary…'))}</span>` : '')
          + (lexState === 'error' ? `<span class="np-meta">${esc(t('Vocabulary check unavailable'))}</span>` : '');
      } else if (lexState === 'loading') {
        summaryBox.innerHTML = `<span class="np-pill loading">${esc(t('Checking vocabulary…'))}</span>${metaWords}`;
      } else if (lexState === 'error') {
        summaryBox.innerHTML = `<span class="np-pill loading">${esc(t('Vocabulary check unavailable'))}</span>${metaWords}`;
      } else {
        summaryBox.innerHTML = `<span class="np-pill ok">✓ ${esc(t('No issues found'))}</span>${metaWords}`;
      }
      if (!count) {
        if (lexState === 'loading') {
          issueBox.innerHTML = `<div class="np-clean-hint">${esc(t('Loading vocabulary…'))}</div>`;
        } else if (lexState === 'error') {
          issueBox.innerHTML = `<div class="np-clean-hint">${esc(t('Vocabulary check unavailable'))}</div>`;
        } else {
          issueBox.innerHTML = `<div class="np-clean-hint ok">✓ ${esc(t('Your Nepali text looks clean.'))}</div>`;
        }
        return;
      }
      issueBox.innerHTML = issues.map((issue, i) => {
        const hasSugg = issue.suggestions.length > 0;
        const suggestionsHTML = hasSugg
          ? issue.suggestions.map((s, j) => `<button type="button" class="np-fix-btn ${j === 0 ? 'primary' : ''}" data-issue="${i}" data-fix="${j}">${esc(s)}</button>`).join('')
          : `<span class="np-no-sugg">${esc(t('No suggestions'))}</span>`;
        return `
        <div class="np-issue-row ${issue.type}">
          <div class="np-issue-main">
            <span class="np-issue-wrong">${esc(issue.word)}</span>
            <span class="np-issue-arrow">→</span>
            <span class="np-issue-sugg">${suggestionsHTML}</span>
            ${issue.type === 'vocabulary' ? `<button type="button" class="np-add-btn" data-add-issue="${i}">${esc(t('Add to dictionary'))}</button>` : ''}
          </div>
          <div class="np-issue-reason">${esc(t(issue.reason))}</div>
        </div>`;
      }).join('');
    }

    function update(next) {
      text = next.text;
      state.canvas = { text };
      issues = proofreadCurrent();
      hideTip();
      canvas.classList.toggle('is-empty', !text);
      canvas.innerHTML = buildMarkedHTML(text, issues);
      paintPanel();
      scheduleSave();
      if (next.focus) {
        canvas.focus({ preventScroll: true });
        if (next.caret != null) setCaretOffset(canvas, next.caret);
      } else if (next.caret != null && document.activeElement === canvas) {
        setCaretOffset(canvas, next.caret);
      }
    }

    function readDomText() {
      return canvas.textContent.replace(/\u00A0/g, ' ');
    }

    function insertAtSelection(str) {
      let sel = getSelectionOffsets(canvas);
      if (!sel) sel = { start: text.length, end: text.length };
      const nextText = text.slice(0, sel.start) + str + text.slice(sel.end);
      update({ text: nextText, caret: sel.start + str.length, focus: true });
    }

    function handleDomInput() {
      if (composing) return;
      const sel = getSelectionOffsets(canvas);
      const nextText = readDomText();
      update({ text: nextText, caret: sel ? sel.end : nextText.length });
    }

    function applySuggestion(issue, suggestion) {
      if (!issue || suggestion == null) return;
      const nextText = text.slice(0, issue.start) + suggestion + text.slice(issue.end);
      const caret = issue.start + suggestion.length;
      hideTip();
      update({ text: nextText, caret, focus: true });
      haptic(10);
    }

    canvas.addEventListener('input', handleDomInput);
    canvas.addEventListener('compositionstart', () => { composing = true; });
    canvas.addEventListener('compositionend', () => { composing = false; handleDomInput(); });

    canvas.addEventListener('beforeinput', e => {
      if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
        e.preventDefault();
        insertAtSelection('\n');
      }
    });

    canvas.addEventListener('keydown', e => {
      if (e.isComposing) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        insertAtSelection('\n');
      } else if (e.key === 'Escape') {
        hideTip();
      }
    });

    canvas.addEventListener('paste', e => {
      e.preventDefault();
      const raw = e.clipboardData?.getData('text/plain') ?? '';
      const clean = raw.replace(/\r\n?/g, '\n').replace(/\u00A0/g, ' ');
      if (!clean) return;
      insertAtSelection(clean);
      haptic(8);
    });

    canvas.addEventListener('mouseover', e => {
      const mark = e.target.closest?.('.np-mark');
      if (mark && canvas.contains(mark)) showTip(mark, Number(mark.dataset.issue));
    });
    canvas.addEventListener('mouseout', e => {
      const mark = e.target.closest?.('.np-mark');
      if (mark) scheduleHideTip();
    });
    canvas.addEventListener('click', e => {
      const mark = e.target.closest?.('.np-mark');
      if (mark && canvas.contains(mark)) showTip(mark, Number(mark.dataset.issue));
      else hideTip();
    });

    tip.addEventListener('mouseenter', () => clearTimeout(hideTimer));
    tip.addEventListener('mouseleave', scheduleHideTip);
    tip.addEventListener('click', e => {
      if (e.target.closest('.np-tip-close')) { hideTip(); return; }
      if (e.target.closest('[data-tip-add]')) {
        const issue = issues[activeIdx];
        if (issue) addWordToDictionary(issue);
        return;
      }
      const btn = e.target.closest('[data-tip-fix]');
      if (!btn) return;
      const issue = issues[activeIdx];
      const suggestion = issue?.suggestions[Number(btn.dataset.tipFix)];
      if (issue && suggestion != null) applySuggestion(issue, suggestion);
    });

    issueBox.addEventListener('click', e => {
      const addBtn = e.target.closest('[data-add-issue]');
      if (addBtn) {
        const issue = issues[Number(addBtn.dataset.addIssue)];
        if (issue) addWordToDictionary(issue);
        return;
      }
      const btn = e.target.closest('[data-issue][data-fix]');
      if (!btn) return;
      const issue = issues[Number(btn.dataset.issue)];
      const suggestion = issue?.suggestions[Number(btn.dataset.fix)];
      if (issue && suggestion != null) applySuggestion(issue, suggestion);
    });

    $('#np-fix-all').addEventListener('click', () => {
      const fixable = issues.filter(issue => issue.suggestions.length > 0);
      if (!fixable.length) return;
      const fixed = applyCorrections(text, issues);
      if (fixed === text) return;
      update({ text: fixed, caret: fixed.length, focus: true });
      toast(esc(t('{0} corrections applied', fixable.length)));
      haptic(14);
    });

    $('#np-copy-corrected').addEventListener('click', () => {
      if (!text.trim()) return;
      const fixed = applyCorrections(text, issues);
      copyText(fixed).then(() => toast(esc(t('Copied to clipboard ✨'))));
    });

    $('#np-copy-text').addEventListener('click', () => {
      if (!text.trim()) return;
      copyText(text).then(() => toast(esc(t('Copied to clipboard ✨'))));
    });

    $('#np-clear').addEventListener('click', () => {
      if (!text) return;
      update({ text: '', caret: 0, focus: true });
    });

    $('#np-sample').addEventListener('click', () => {
      update({ text: CANVAS_SAMPLE, caret: CANVAS_SAMPLE.length, focus: true });
      haptic(8);
    });

    function onDocPointerDown(e) {
      if (e.target.closest?.('.np-mark') || tip.contains(e.target)) return;
      hideTip();
    }
    document.addEventListener('pointerdown', onDocPointerDown);

    const onResize = () => hideTip();
    const onScroll = () => hideTip();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);

    canvasCleanup = () => {
      alive = false;
      clearTimeout(hideTimer);
      clearTimeout(saveTimer);
      document.removeEventListener('pointerdown', onDocPointerDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
      set(CANVAS_DRAFT_KEY, text.slice(0, 50000));
    };

    const loadPromise = isNepaliLexiconReady() ? null : loadNepaliLexicon();
    update({ text, caret: null, focus: false });
    if (loadPromise) {
      loadPromise
        .then(() => {
          if (!alive) return;
          refreshProofing();
        })
        .catch(() => {
          if (!alive) return;
          paintPanel();
        });
    }
  }

  // =====================================================================
  // BODY ROUTER
  // =====================================================================
  function paintBody() {
    if (state.tab === 'lessons') {
      if (state.practice) renderPractice(); else renderLessonList();
    } else if (state.tab === 'canvas') {
      renderCanvas();
    } else if (state.tab === 'convert') {
      renderConvert();
    } else if (state.tab === 'speed') {
      renderSpeed();
    } else {
      renderTutorial();
    }
  }

  paintTabs();
  paintHeroStats();
  paintBody();

  return () => {
    teardown();
  };
}
