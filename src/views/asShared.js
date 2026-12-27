// Answer Sheets — shared template atoms (icons, badges, list cards, question rows).
import { icon, esc } from '../ui/dom.js';
import {
  computeResult, questionResult, fmtNum, str, sheetTitle,
} from '../modules/answerSheets.js';

// Extra stroke icons used only by this feature (kept in the lazy chunk).
const LICO = {
  undo: '<path d="M9 7 4 12l5 5"/><path d="M4 12h10a5 5 0 0 1 5 5v1"/>',
  redo: '<path d="m15 7 5 5-5 5"/><path d="M20 12H10a5 5 0 0 0-5 5v1"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l.8 12.5h9.4L17.5 7"/><path d="M10 11v5M14 11v5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/>',
  printer: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v6H7z"/>',
  sheet: '<path d="M7 3.5h7l4 4V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z"/><path d="M14 3.5v4h4M9 12h6M9 15.5h6"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4 4 3 3-2 4 3"/>',
  upload: '<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5"/><path d="M4 19h16"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 13.5h.01M11 13.5h.01M15 13.5h.01M8 16h8"/>',
  spark: '<path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  warn: '<path d="M12 4 3 20h18z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  download: '<path d="M12 3v11M7 10l5 5 5-5"/><path d="M4 19h16"/>',
  edit: '<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 6.5l3 3"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  shield: '<path d="M12 3 5 6v5.5c0 4.3 2.8 7.6 7 9.5 4.2-1.9 7-5.2 7-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
  csv: '<path d="M7 3.5h7l4 4V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z"/><path d="M14 3.5v4h4"/><path d="M9 12.5h1.5M9 16h3"/>',
  trend: '<path d="m3 17 5.5-5.5 3.5 3.5L21 6"/><path d="M15.5 6H21v5.5"/>',
  award: '<circle cx="12" cy="9" r="5"/><path d="m8.5 13.2-1.5 7.3 5-2.6 5 2.6-1.5-7.3"/>',
};

export const ai = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LICO[name] || ''}</svg>`;
export const ui = (name, cls = '') => icon(name, cls);

export function initialsOf(value, fallback = 'AS') {
  const parts = str(value).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return fallback;
  return parts.slice(0, 2).map(p => [...p][0] || '').join('').toUpperCase() || fallback;
}

const AVATARS = [
  ['#6366f1', '#8b5cf6'], ['#0ea5e9', '#6366f1'], ['#f97316', '#ec4899'],
  ['#10b981', '#0ea5e9'], ['#8b5cf6', '#ec4899'], ['#f59e0b', '#ef4444'],
];
export function avatarVars(name) {
  const s = str(name) || '?';
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const [a, b] = AVATARS[h % AVATARS.length];
  return `--a1:${a};--a2:${b}`;
}

export function statusMeta(status) {
  if (status === 'pass') return { label: 'PASS', tone: 'pass', dot: '✓' };
  if (status === 'fail') return { label: 'FAIL', tone: 'fail', dot: '✕' };
  return { label: 'PENDING', tone: 'pending', dot: '…' };
}

export const badgeHTML = (result, cls = '') =>
  `<span class="as-badge ${statusMeta(result.status).tone} ${cls}">${statusMeta(result.status).label}</span>`;

export function scoreTone(pct) {
  if (pct >= 75) return 'great';
  if (pct >= 50) return 'good';
  if (pct >= 30) return 'fair';
  return 'low';
}

export function questionScoreHTML(q, idx) {
  const r = questionResult(q, idx);
  if (r.maxMarks <= 0 || !r.entered) return `<span class="as-qscore muted" data-qscore="${esc(q.id)}">—</span>`;
  return `<span class="as-qscore ${scoreTone(r.percentage)}" data-qscore="${esc(q.id)}">${fmtNum(r.percentage)}%</span>`;
}

export function questionRowHTML(q, idx, canDelete = true) {
  const id = esc(q.id), n = idx + 1;
  return `
    <div class="as-qrow" data-qid="${id}">
      <span class="as-qno">Q${n}</span>
      <input class="as-qinput" type="text" inputmode="decimal" data-qfield="maxMarks" data-qid="${id}" value="${esc(q.maxMarks)}" placeholder="Max" autocomplete="off" aria-label="Q${n} maximum marks">
      <input class="as-qinput" type="text" inputmode="decimal" data-qfield="obtained" data-qid="${id}" value="${esc(q.obtained)}" placeholder="Marks" autocomplete="off" aria-label="Q${n} obtained marks">
      <span class="as-qscore-wrap">${questionScoreHTML(q, idx)}</span>
      <button class="as-qdel" type="button" data-as-act="del-question" data-qid="${id}" title="Delete question ${n}" aria-label="Delete question ${n}" ${canDelete ? '' : 'disabled'}>${ui('close')}</button>
    </div>`;
}

// ============ List panel cards ============
export function filterSortList(sheets, meta, { q = '', sort = 'recent' } = {}) {
  const needle = str(q).trim().toLowerCase();
  let list = (sheets || []).filter(s => {
    if (!needle) return true;
    return [s.studentName, s.rollNo, s.className, s.section, s.subject, s.examName, s.teacherName]
      .join(' ').toLowerCase().includes(needle);
  });
  const pctOf = s => computeResult(s, meta).percentage;
  const pendingLast = (a, b) => {
    const pa = computeResult(a, meta).pending, pb = computeResult(b, meta).pending;
    return Number(pa) - Number(pb);
  };
  list = [...list];
  if (sort === 'name') list.sort((a, b) => sheetTitle(a).localeCompare(sheetTitle(b), undefined, { numeric: true, sensitivity: 'base' }));
  else if (sort === 'high') list.sort((a, b) => pendingLast(a, b) || pctOf(b) - pctOf(a));
  else if (sort === 'low') list.sort((a, b) => pendingLast(a, b) || pctOf(a) - pctOf(b));
  else if (sort === 'class') list.sort((a, b) => str(a.className).localeCompare(str(b.className), undefined, { numeric: true }) || sheetTitle(a).localeCompare(sheetTitle(b)));
  else list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return list;
}

export function listCardHTML(sheet, meta, activeId) {
  const r = computeResult(sheet, meta);
  const sm = statusMeta(r.status);
  const title = sheetTitle(sheet);
  const bits = [sheet.className, sheet.section].filter(Boolean).join(' · ');
  const metaBits = [bits ? `Class ${bits}` : '', sheet.subject].filter(Boolean).join(' · ') || 'Details not set yet';
  const examBits = [sheet.examName, sheet.date ? sheet.date : ''].filter(Boolean).join(' · ');
  const width = r.fullMarks > 0 && !r.pending ? Math.max(0, Math.min(100, r.percentage)) : 0;
  return `
    <button class="as-scard ${sheet.id === activeId ? 'on' : ''}" type="button" data-sheet-id="${esc(sheet.id)}" ${sheet.id === activeId ? 'aria-current="true"' : ''}>
      <span class="as-avatar" style="${avatarVars(title)}">${esc(initialsOf(title, 'S'))}</span>
      <span class="as-scard-main">
        <span class="as-scard-top"><b>${esc(title)}</b><em class="as-badge ${sm.tone}">${sm.label}</em></span>
        <span class="as-scard-meta">${esc(metaBits)}</span>
        <span class="as-scard-sub">${esc(examBits || 'No exam name / date')}</span>
        <span class="as-scard-foot">
          <span class="as-mini-bar"><i style="width:${width}%"></i></span>
          <b>${r.fullMarks > 0 ? fmtNum(r.percentage) + '%' : '—'}</b>
          <small>${r.pending ? 'no marks yet' : `${fmtNum(r.obtained)}/${fmtNum(r.fullMarks)}`}</small>
        </span>
      </span>
    </button>`;
}

export function listCardsHTML(sheets, meta, activeId, listState) {
  const list = filterSortList(sheets, meta, listState);
  if (!sheets.length) {
    return `<div class="as-list-empty"><span>${ui('sheet')}</span><b>No sheets yet</b><p>Create your first answer sheet to start entering marks.</p></div>`;
  }
  if (!list.length) {
    return `<div class="as-list-empty"><span>${ui('search')}</span><b>No sheets found</b><p>Try another name, roll number, class or subject.</p><button class="as-btn sm soft" type="button" data-as-act="clear-list-search">Clear search</button></div>`;
  }
  return list.map(s => listCardHTML(s, meta, activeId)).join('');
}

