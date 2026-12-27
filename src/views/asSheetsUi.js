// Answer Sheets — Sheets tab templates: header, KPIs, tabs, list panel, editor & live result.
import { esc, icon } from '../ui/dom.js';
import { t } from '../i18n.js';
import {
  computeResult, computeStats, allocatedTotal, fmtNum, str, sheetTitle, normalizeMeta,
} from '../modules/answerSheets.js';
import {
  ai, ui, badgeHTML, questionRowHTML, listCardsHTML, initialsOf, avatarVars, statusMeta,
} from './asShared.js';

export function headerHTML(meta, saveState = 'saved') {
  const school = str(meta?.profile?.schoolName).trim();
  const teacher = str(meta?.profile?.teacherName).trim();
  const stateLabel = saveState === 'saving' ? t('Saving…') : saveState === 'error' ? t('Not saved') : t('Saved offline');
  return `
    <header class="as-head">
      <div class="as-head-main">
        <div class="as-eyebrow">${ai('spark')} ${esc(t('OFFLINE GRADING STUDIO'))}</div>
        <h1>${esc(t('Answer Sheets'))}</h1>
        <p>${esc(t('Enter marks, see totals & grades instantly, and print or export polished student sheets — all offline.'))}</p>
        <div class="as-head-chips">
          <span class="as-chip">${ai('shield')} ${esc(t('Works without internet'))}</span>
          <span class="as-chip">${ai('sheet')} ${esc(t('PDF · Excel · Print'))}</span>
          <span class="as-chip as-chip-school" id="as-chip-school">${school ? esc(school) : esc(teacher ? `Teacher: ${teacher}` : t('Add your school name in Settings'))}</span>
        </div>
      </div>
      <div class="as-head-side">
        <div class="as-save" id="as-save-state" data-state="${esc(saveState)}" role="status" aria-live="polite"><i></i><span>${esc(stateLabel)}</span></div>
        <div class="as-head-actions">
          <button class="as-btn ghost" type="button" data-as-act="shortcuts" title="${esc(t('Keyboard shortcuts'))}">${ai('keyboard')}<span>${esc(t('Shortcuts'))}</span></button>
          <button class="as-btn primary" type="button" data-as-act="new-sheet">${ui('plus')}<span>${esc(t('New Sheet'))}</span></button>
        </div>
      </div>
    </header>`;
}

export function kpisHTML(stats) {
  const avg = stats.evaluated ? `${fmtNum(stats.average)}%` : '—';
  const pass = stats.evaluated ? `${fmtNum(stats.passPercentage)}%` : '—';
  const hi = stats.highest ? `${fmtNum(stats.highest.result.percentage)}%` : '—';
  const lo = stats.lowest ? `${fmtNum(stats.lowest.result.percentage)}%` : '—';
  const items = [
    { icon: 'sheet', cls: 'indigo', label: t('Answer Sheets'), value: String(stats.total), sub: t('{0} students tracked', stats.total) },
    { icon: 'check', cls: 'green', label: t('Evaluated'), value: String(stats.evaluated), sub: stats.pending ? t('{0} pending marks', stats.pending) : t('All marks entered') },
    { icon: 'chart', cls: 'sky', label: t('Class Average'), value: avg, sub: stats.highest ? t('Highest {0}', hi) : t('No marks yet') },
    { icon: 'award', cls: 'violet', label: t('Pass Rate'), value: pass, sub: t('{0} passed · {1} failed', stats.pass, stats.fail) },
    { icon: 'trend', cls: 'coral', label: t('Highest / Lowest'), value: hi, sub: stats.lowest ? t('Lowest {0}', lo) : t('No marks yet') },
  ];
  return items.map(it => `
    <div class="as-kpi">
      <span class="as-kpi-ico ${it.cls}">${ai(it.icon)}</span>
      <span class="as-kpi-txt">
        <em>${esc(it.label)}</em>
        <b>${esc(it.value)}</b>
        <small>${esc(it.sub)}</small>
      </span>
    </div>`).join('');
}

export function tabsHTML(tab, stats) {
  const items = [
    { id: 'sheets', label: t('Sheets'), icon: 'sheet', badge: String(stats.total) },
    { id: 'analytics', label: t('Analytics'), icon: 'chart', badge: stats.evaluated ? String(stats.evaluated) : '' },
    { id: 'settings', label: t('Settings'), icon: 'settings', badge: '' },
  ];
  return `<div class="as-tabs" role="tablist" aria-label="${esc(t('Answer Sheets sections'))}">${items.map(it => `
    <button class="as-tab ${tab === it.id ? 'on' : ''}" type="button" role="tab" aria-selected="${tab === it.id}" data-as-tab="${it.id}">
      ${it.icon === 'settings' ? icon('settings') : ai(it.icon)}<span>${esc(it.label)}</span>${it.badge ? `<i>${esc(it.badge)}</i>` : ''}
    </button>`).join('')}</div>`;
}

// ============================ Sheets tab ============================
export function listPanelHTML(sheets, meta, activeId, listState) {
  return `
    <aside class="as-listpanel" id="as-listpanel" aria-label="${esc(t('All answer sheets'))}">
      <div class="as-list-head">
        <div class="as-list-title"><b>${esc(t('All Sheets'))}</b><span class="as-count" id="as-list-count">${sheets.length}</span>
          <button class="as-iconbtn as-list-close" type="button" data-as-act="close-drawer" aria-label="${esc(t('Close list'))}">${ui('close')}</button>
        </div>
        <button class="as-btn primary wide" type="button" data-as-act="new-sheet">${ui('plus')}<span>${esc(t('New Sheet'))}</span></button>
        <label class="as-search">
          ${ui('search')}
          <input id="as-list-search" type="search" placeholder="${esc(t('Search student, roll no, class, exam…'))}" value="${esc(listState.q)}" autocomplete="off" aria-label="${esc(t('Search answer sheets'))}">
        </label>
        <div class="as-list-tools">
          <select id="as-list-sort" aria-label="${esc(t('Sort sheets'))}">
            <option value="recent" ${listState.sort === 'recent' ? 'selected' : ''}>${esc(t('Recently edited'))}</option>
            <option value="name" ${listState.sort === 'name' ? 'selected' : ''}>${esc(t('Name (A–Z)'))}</option>
            <option value="high" ${listState.sort === 'high' ? 'selected' : ''}>${esc(t('Highest %'))}</option>
            <option value="low" ${listState.sort === 'low' ? 'selected' : ''}>${esc(t('Lowest %'))}</option>
            <option value="class" ${listState.sort === 'class' ? 'selected' : ''}>${esc(t('Class'))}</option>
          </select>
          <button class="as-iconbtn" type="button" data-as-act="new-blank-sheet" title="${esc(t('New blank sheet (no copied details)'))}" aria-label="${esc(t('New blank sheet'))}">${ui('plus')}</button>
        </div>
      </div>
      <div class="as-list" id="as-list">${listCardsHTML(sheets, meta, activeId, listState)}</div>
      <div class="as-list-foot">${ai('shield')}<span>${esc(t('Saved on this device automatically'))}</span></div>
    </aside>`;
}

function fullHint(sheet) {
  const alloc = allocatedTotal(sheet);
  if (alloc > 0) return { auto: true, text: t('Auto total of question max marks ({0}). Clear all question max marks to type full marks directly.', fmtNum(alloc)) };
  return { auto: false, text: t('No question max marks yet — type full marks here, or set max marks on questions to total them automatically.') };
}

export function detailsCardHTML(sheet, meta) {
  const alloc = allocatedTotal(sheet);
  const auto = alloc > 0;
  const hint = fullHint(sheet);
  const fullVal = auto ? fmtNum(alloc) : str(sheet.fullMarks);
  const r = computeResult(sheet, meta);
  const passErr = r.warnings[0]?.message || '';
  return `
    <section class="as-card as-details" aria-labelledby="as-details-title">
      <div class="as-card-head">
        <div><h3 id="as-details-title">${esc(t('Student & Exam Details'))}</h3><p>${esc(t('These details appear on the printed answer sheet and exports.'))}</p></div>
        <span class="as-card-tag">${ai('edit')} ${esc(t('Required for print'))}</span>
      </div>
      <div class="as-detail-grid">
        <label class="as-field span-2"><span>${esc(t('Student Name'))}</span>
          <input data-field="studentName" type="text" value="${esc(sheet.studentName)}" placeholder="${esc(t('e.g. Sita Sharma'))}" maxlength="120" autocomplete="off" spellcheck="false"></label>
        <label class="as-field"><span>${esc(t('Roll No'))}</span>
          <input data-field="rollNo" type="text" value="${esc(sheet.rollNo)}" placeholder="${esc(t('e.g. 12'))}" maxlength="40" autocomplete="off"></label>
        <label class="as-field"><span>${esc(t('Class'))}</span>
          <input data-field="className" type="text" value="${esc(sheet.className)}" placeholder="${esc(t('e.g. 10'))}" maxlength="40" autocomplete="off"></label>
        <label class="as-field"><span>${esc(t('Section'))}</span>
          <input data-field="section" type="text" value="${esc(sheet.section)}" placeholder="${esc(t('e.g. A'))}" maxlength="20" autocomplete="off"></label>
        <label class="as-field"><span>${esc(t('Subject'))}</span>
          <input data-field="subject" type="text" value="${esc(sheet.subject)}" placeholder="${esc(t('e.g. Mathematics'))}" maxlength="80" autocomplete="off"></label>
        <label class="as-field span-2"><span>${esc(t('Exam Name'))}</span>
          <input data-field="examName" type="text" value="${esc(sheet.examName)}" placeholder="${esc(t('e.g. First Term Examination'))}" maxlength="120" autocomplete="off"></label>
        <label class="as-field"><span>${esc(t('Date'))}</span>
          <input data-field="date" type="date" value="${esc(sheet.date)}"></label>
        <label class="as-field"><span id="as-fullmarks-label">${esc(t('Full Marks'))} ${auto ? `<em class="as-auto-tag">${esc(t('AUTO'))}</em>` : ''}</span>
          <input data-field="fullMarks" id="as-fullmarks-input" type="text" inputmode="decimal" value="${esc(fullVal)}" placeholder="${esc(t('e.g. 100'))}" ${auto ? 'readonly' : ''} class="${auto ? 'auto' : ''}" autocomplete="off"></label>
        <label class="as-field"><span>${esc(t('Pass Marks'))}</span>
          <input data-field="passMarks" id="as-passmarks-input" type="text" inputmode="decimal" value="${esc(sheet.passMarks)}" placeholder="${esc(t('e.g. 35'))}" autocomplete="off">
          <small class="as-err" id="as-pass-err" ${passErr ? '' : 'hidden'}>${esc(passErr)}</small></label>
      </div>
      <div class="as-hint" id="as-full-hint">${ai('spark')}<span>${esc(hint.text)}</span></div>
    </section>`;
}

export function questionsCardHTML(sheet) {
  const alloc = allocatedTotal(sheet);
  const count = sheet.questions.length;
  return `
    <section class="as-card as-questions" aria-labelledby="as-q-title">
      <div class="as-card-head">
        <div><h3 id="as-q-title">${esc(t('Question-wise Marks'))} <span class="as-qcount" id="as-qcount">${count}</span></h3>
          <p>${esc(t('Type max marks, enter the marks obtained, then press Enter — a fresh question row appears automatically.'))}</p></div>
        <div class="as-card-actions">
          <button class="as-btn ghost sm danger-text" type="button" data-as-act="clear-sheet">${ai('trash')}<span>${esc(t('Clear All'))}</span></button>
          <button class="as-btn soft sm" type="button" data-as-act="add-question">${ui('plus')}<span>${esc(t('Add Question'))}</span></button>
        </div>
      </div>
      <div class="as-qtable">
        <div class="as-qhead"><span>${esc(t('Q.'))}</span><span>${esc(t('Max Marks'))}</span><span>${esc(t('Marks Obtained'))}</span><span>${esc(t('Score'))}</span><span></span></div>
        <div class="as-qrows" id="as-qrows">${sheet.questions.map((q, i) => questionRowHTML(q, i, count > 1)).join('')}</div>
      </div>
      <div class="as-qfoot">
        <span class="as-alloc-note" id="as-alloc-note">${alloc > 0 ? `${esc(t('Allocated'))}: <b>${fmtNum(alloc)}</b> ${esc(t('marks across'))} ${count} ${esc(t('question(s)'))}` : esc(t('Set a max mark on your first question to begin.'))}</span>
        <span class="as-kbd-hint"><kbd>Enter</kbd> ${esc(t('next / new row'))} <kbd>Ctrl</kbd>+<kbd>Enter</kbd> ${esc(t('add row'))}</span>
      </div>
    </section>`;
}

export function resultCardHTML(sheet, meta) {
  const r = computeResult(sheet, meta);
  const sm = statusMeta(r.status);
  const passSet = str(sheet.passMarks).trim() !== '';
  const gradeSub = r.pending ? t('Awaiting marks') : (r.gpa ? `GPA ${r.gpa}` : r.systemName);
  const statusSub = r.pending ? t('Enter marks to evaluate') : (r.warnings.length ? t('Please check pass marks') : (passSet ? t('Pass mark {0}', fmtNum(r.passMarks)) : t('Pass mark not set')));
  const progress = r.fullMarks > 0 && !r.pending ? Math.max(0, Math.min(100, r.percentage)) : 0;
  return `
    <section class="as-card as-result" aria-labelledby="as-result-title">
      <div class="as-card-head">
        <div><h3 id="as-result-title">${esc(t('Live Result'))}</h3><p id="as-result-sub">${esc(t('Grading system: {0} · updates as you type.', r.systemName))}</p></div>
        <span class="as-result-status ${sm.tone}" id="as-result-pill"><i></i>${sm.label}</span>
      </div>
      <div class="as-live-grid">
        <div class="as-live"><span>${esc(t('Marks Obtained'))}</span><b id="as-live-obtained">${fmtNum(r.obtained)}</b><small id="as-live-outof">${esc(t('out of {0}', fmtNum(r.fullMarks)))}</small></div>
        <div class="as-live"><span>${esc(t('Full Marks'))}</span><b id="as-live-full">${fmtNum(r.fullMarks)}</b><small id="as-live-pass">${passSet ? esc(t('Pass marks {0}', fmtNum(r.passMarks))) : esc(t('Pass marks not set'))}</small></div>
        <div class="as-live accent"><span>${esc(t('Percentage'))}</span><b id="as-live-pct">${fmtNum(r.percentage)}%</b><small id="as-live-pct-sub">${esc(t('of full marks'))}</small></div>
        <div class="as-live"><span>${esc(t('Grade'))}</span><b id="as-live-grade" style="color:${r.pending ? 'var(--as-muted)' : (r.gradeColor || 'inherit')}">${r.pending ? '—' : esc(r.gradeLabel)}</b><small id="as-live-grade-sub">${esc(gradeSub)}</small></div>
        <div class="as-live"><span>${esc(t('Remaining'))}</span><b id="as-live-remaining">${fmtNum(r.remaining)}</b><small>${esc(t('marks to full'))}</small></div>
        <div class="as-live ${sm.tone}" id="as-tile-status"><span>${esc(t('Result'))}</span><b id="as-live-status">${sm.label}</b><small id="as-live-status-sub">${esc(statusSub)}</small></div>
      </div>
      <div class="as-progress" aria-hidden="true"><i id="as-progress-fill" style="width:${progress}%"></i></div>
      <div class="as-issues" id="as-issues" ${r.issues.length ? '' : 'hidden'}>${ai('warn')}<span>${esc(r.issues.map(i => i.message).join(' '))}</span></div>
    </section>`;
}

export function notesCardHTML(sheet, meta) {
  return `
    <section class="as-card as-notes" aria-labelledby="as-notes-title">
      <div class="as-card-head"><div><h3 id="as-notes-title">${esc(t("Teacher's Remarks"))}</h3><p>${esc(t('A short note of encouragement or feedback for the student.'))}</p></div></div>
      <label class="as-field"><span>${esc(t('Remarks'))}</span>
        <textarea data-field="remarks" rows="3" maxlength="1200" placeholder="${esc(t('e.g. Excellent improvement in algebra. Keep practising word problems.'))}">${esc(sheet.remarks)}</textarea></label>
      <label class="as-field"><span>${esc(t('Teacher Name (on sheet)'))}</span>
        <input data-field="teacherName" type="text" value="${esc(sheet.teacherName)}" placeholder="${esc(meta?.profile?.teacherName ? meta.profile.teacherName : t('e.g. Mrs. Sita Karki'))}" maxlength="100" autocomplete="off"></label>
    </section>`;
}

export function exportCardHTML() {
  const items = [
    { act: 'export-pdf', cls: 'primary', icon: 'sheet', title: t('PDF'), sub: t('Print-ready A4') },
    { act: 'export-xlsx', cls: '', icon: 'download', title: t('Excel'), sub: t('.xlsx workbook') },
    { act: 'print-sheet', cls: '', icon: 'printer', title: t('Print'), sub: t('Paper / Save as PDF') },
    { act: 'export-csv', cls: '', icon: 'csv', title: t('CSV'), sub: t('This sheet row') },
  ];
  return `
    <section class="as-card as-export" aria-labelledby="as-export-title">
      <div class="as-card-head"><div><h3 id="as-export-title">${esc(t('Print & Export'))}</h3><p>${esc(t('A polished answer sheet with school name, logo, marks table, result and signature.'))}</p></div></div>
      <div class="as-export-grid">
        ${items.map(it => `
          <button class="as-export-btn ${it.cls}" type="button" data-as-act="${it.act}">
            <span class="as-export-ico">${ai(it.icon)}</span>
            <span><b>${esc(it.title)}</b><small>${esc(it.sub)}</small></span>
          </button>`).join('')}
      </div>
      <p class="as-export-note">${ai('shield')}<span>${esc(t('No internet needed — PDF, Excel and print layouts are generated right on this device.'))}</span></p>
    </section>`;
}

export function editorHTML(sheet, meta, { canUndo = false, canRedo = false } = {}) {
  if (!sheet) {
    return `<div class="as-empty"><div class="as-empty-ico">${ai('sheet')}</div><h2>${esc(t('No sheet selected'))}</h2><p>${esc(t('Create a new answer sheet or pick one from the list.'))}</p><button class="as-btn primary" type="button" data-as-act="new-sheet">${ui('plus')}<span>${esc(t('New Sheet'))}</span></button></div>`;
  }
  const r = computeResult(sheet, meta);
  const sm = statusMeta(r.status);
  const title = sheetTitle(sheet);
  const cls = [sheet.className, sheet.section].filter(Boolean).join(' / ');
  const sub = [cls, sheet.subject, sheet.examName].filter(Boolean).join(' · ') || t('Add student and exam details below');
  return `
    <div class="as-editor" id="as-editor" data-active-id="${esc(sheet.id)}">
      <div class="as-editor-top">
        <div class="as-editor-title">
          <button class="as-btn sm soft as-sheets-open" type="button" data-as-act="open-drawer">${ai('menu')}<span>${esc(t('Sheets'))}</span></button>
          <span class="as-editor-avatar" style="${avatarVars(title)}">${esc(initialsOf(title, 'S'))}</span>
          <div class="as-editor-namewrap">
            <div class="as-overline">${esc(t('EDITING ANSWER SHEET'))}</div>
            <h2><span id="as-editor-name">${esc(title)}</span> <span class="as-badge ${sm.tone}" id="as-editor-badge">${sm.label}</span></h2>
            <div class="as-editor-sub" id="as-editor-sub">${esc(sub)}</div>
          </div>
        </div>
        <div class="as-editor-actions">
          <button class="as-iconbtn" type="button" id="as-undo" data-as-act="undo" title="${esc(t('Undo (Ctrl+Z)'))}" aria-label="${esc(t('Undo'))}" ${canUndo ? '' : 'disabled'}>${ai('undo')}</button>
          <button class="as-iconbtn" type="button" id="as-redo" data-as-act="redo" title="${esc(t('Redo (Ctrl+Shift+Z)'))}" aria-label="${esc(t('Redo'))}" ${canRedo ? '' : 'disabled'}>${ai('redo')}</button>
          <button class="as-btn sm" type="button" data-as-act="duplicate-sheet" title="${esc(t('Duplicate this sheet'))}">${ai('copy')}<span>${esc(t('Duplicate'))}</span></button>
          <button class="as-iconbtn danger" type="button" data-as-act="delete-sheet" title="${esc(t('Delete this sheet'))}" aria-label="${esc(t('Delete sheet'))}">${ai('trash')}</button>
        </div>
      </div>
      ${detailsCardHTML(sheet, meta)}
      ${questionsCardHTML(sheet)}
      ${resultCardHTML(sheet, meta)}
      <div class="as-two">
        ${notesCardHTML(sheet, meta)}
        ${exportCardHTML()}
      </div>
    </div>`;
}

export function sheetsPanelHTML(sheets, meta, activeId, listState, editorOpts) {
  const active = sheets.find(s => s.id === activeId) || sheets[0] || null;
  return `
    <div class="as-sheets">
      <div class="as-drawer-back" id="as-drawer-back" data-as-act="close-drawer"></div>
      ${listPanelHTML(sheets, meta, active?.id, listState)}
      <div class="as-editor-wrap">${editorHTML(active, meta, editorOpts)}</div>
    </div>`;
}

export function kpiStats(sheets, meta) {
  const m = normalizeMeta(meta);
  return computeStats(sheets, m);
}

export function emptyStateHTML() {
  return `<div class="as-empty"><div class="as-empty-ico">${ai('sheet')}</div><h2>${esc(t('Start your first answer sheet'))}</h2><p>${esc(t('Add question max marks, enter obtained marks and watch totals, percentage and grade update live.'))}</p><div class="as-btnrow"><button class="as-btn primary" type="button" data-as-act="new-sheet">${ui('plus')}<span>${esc(t('New Sheet'))}</span></button><button class="as-btn soft" type="button" data-as-act="load-sample">${ai('spark')}<span>${esc(t('Add sample sheets'))}</span></button></div></div>`;
}

export { badgeHTML };
