// Answer Sheets — offline exports: print HTML, real PDF (canvas + hand-built PDF),
// real Excel (.xlsx via xlsxLite) and download helpers. No external libraries or CDNs.
import {
  computeResult, fmtNum, formatDate, round2, toNum, str, todayISO,
  summarizeBy, assessmentHistory, normalizeMeta, computeStats,
} from './answerSheets.js';
import { buildXLSXBlob, XS } from './xlsxLite.js';

export function fileSafe(s, fallback = 'answer-sheet') {
  return str(s).normalize('NFKD').replace(/[^\w\s.-]+/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || fallback;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(text, filename, mime = 'text/plain;charset=utf-8') {
  downloadBlob(new Blob([text], { type: mime }), filename);
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function generatedStamp(d = new Date()) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

function initials(name, fallback = 'AS') {
  const parts = str(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return fallback;
  return parts.slice(0, 2).map(p => p[0]).join('').toUpperCase();
}

function logoOf(meta) {
  const logo = str(meta?.profile?.logo);
  return /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(logo) ? logo : '';
}

// Blank trailing question rows are for typing only — leave them out of printed/exported documents.
function outputRows(result) {
  return result.rows.filter(row => row.entered || row.maxMarks > 0);
}

function statusMeta(result) {
  if (result.status === 'pass') return { label: 'PASS', tone: 'pass', icon: '✓' };
  if (result.status === 'fail') return { label: 'FAIL', tone: 'fail', icon: '✕' };
  return { label: 'PENDING', tone: 'pending', icon: '…' };
}

// ============================================================
// PRINT (rendered inside the page; @media print shows only this)
// ============================================================
export function buildPrintHTML(sheet, meta) {
  const m = normalizeMeta(meta);
  const r = computeResult(sheet, m);
  const sm = statusMeta(r);
  const school = str(m.profile.schoolName).trim() || 'Your School Name';
  const teacher = str(sheet.teacherName).trim() || str(m.profile.teacherName).trim();
  const logo = logoOf(m);
  const cls = [sheet.className, sheet.section].filter(Boolean).join(' / ') || '—';
  const grade = r.gradeLabel !== '—' && r.gpa ? `${r.gradeLabel} (${r.gpa})` : r.gradeLabel;
  const details = [
    ['Student Name', sheet.studentName || '—'], ['Roll No', sheet.rollNo || '—'],
    ['Class / Section', cls], ['Subject', sheet.subject || '—'],
    ['Examination', sheet.examName || '—'], ['Date', sheet.date ? formatDate(sheet.date) : '—'],
    ['Teacher', teacher || '—'], ['Grading', r.systemName],
  ];
  const rows = outputRows(r).map(row => `
    <tr>
      <td class="ps-q">Q${row.index}</td>
      <td>${row.entered ? fmtNum(row.maxMarks) : fmtNum(row.maxMarks)}</td>
      <td class="ps-strong">${row.entered ? fmtNum(row.obtained) : '—'}</td>
      <td>${row.entered && row.maxMarks > 0 ? fmtNum(row.percentage) + '%' : '—'}</td>
    </tr>`).join('');
  return `
  <div class="ps-sheet">
    <div class="ps-topline"></div>
    <header class="ps-header">
      <div class="ps-school">
        <div class="ps-logo">${logo ? `<img src="${esc(logo)}" alt="">` : `<span>${esc(initials(school))}</span>`}</div>
        <div>
          <h1>${esc(school)}</h1>
          <p>Academic Answer Sheet · Student Marks Statement</p>
        </div>
      </div>
      <div class="ps-doc">
        <span class="ps-doc-eyebrow">ANSWER SHEET</span>
        <b>${esc(sheet.examName || 'Examination')}</b>
        <small>${esc(sheet.date ? formatDate(sheet.date) : 'Date not set')}</small>
      </div>
    </header>

    <div class="ps-band"><span>STUDENT MARKS STATEMENT</span><span>${esc(sheet.subject || 'Subject not set')}</span></div>

    <section class="ps-details">
      ${details.map(([k, v]) => `<div class="ps-detail"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
    </section>

    <h2 class="ps-h2">Question-wise Marks</h2>
    <table class="ps-table">
      <thead><tr><th>Q. No.</th><th>Allocated Max Marks</th><th>Marks Obtained</th><th>Score</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4">No questions added</td></tr>'}</tbody>
    </table>

    <section class="ps-summary">
      <div class="ps-stat"><span>Marks Obtained</span><b>${fmtNum(r.obtained)}</b><small>out of ${fmtNum(r.fullMarks)}</small></div>
      <div class="ps-stat"><span>Full Marks</span><b>${fmtNum(r.fullMarks)}</b><small>Pass marks ${sheet.passMarks !== '' ? fmtNum(r.passMarks) : '—'}</small></div>
      <div class="ps-stat"><span>Percentage</span><b>${fmtNum(r.percentage)}%</b><small>${r.pending ? 'Awaiting marks' : 'Calculated in real time'}</small></div>
      <div class="ps-stat"><span>Grade</span><b>${esc(grade)}</b><small>${esc(r.systemName)}</small></div>
      <div class="ps-stat"><span>Remaining</span><b>${fmtNum(r.remaining)}</b><small>marks to full</small></div>
      <div class="ps-stat ps-result ps-${sm.tone}"><span>Result</span><b>${sm.label}</b><small>${r.issues.length ? 'Please check pass marks' : 'Pass mark ' + fmtNum(r.passMarks)}</small></div>
    </section>

    <section class="ps-remarks">
      <h2 class="ps-h2">Remarks</h2>
      <div class="ps-remarks-box">${esc(sheet.remarks || 'No remarks added.')}</div>
      ${r.issues.length ? `<div class="ps-note">Note: ${esc(r.issues.map(i => i.message).join(' '))}</div>` : ''}
    </section>

    <section class="ps-sign">
      <div><b>${esc(sheet.date ? formatDate(sheet.date) : '—')}</b><span>Date</span></div>
      <div><b>${esc(teacher || ' ') || '&nbsp;'}</b><span>Teacher's Signature</span></div>
    </section>

    <footer class="ps-footer">
      <span>Generated offline by BiggerBody · Answer Sheets</span>
      <span>${esc(generatedStamp())}</span>
    </footer>
  </div>`;
}

// ============================================================
// EXCEL (.xlsx)
// ============================================================
const C = (v, s = XS.DEFAULT) => ({ v, s });
const numCell = (v, style = XS.NUMBER) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? C('—', XS.CENTER) : C(Number(v), style));
const statusStyle = status => status === 'pass' ? XS.PASS : status === 'fail' ? XS.FAIL : XS.PENDING;
const resultLabel = status => status === 'pass' ? 'PASS' : status === 'fail' ? 'FAIL' : 'PENDING';

export function buildSheetWorkbook(sheet, meta) {
  const m = normalizeMeta(meta);
  const r = computeResult(sheet, m);
  const school = str(m.profile.schoolName).trim() || 'Your School Name';
  const teacher = str(sheet.teacherName).trim() || str(m.profile.teacherName).trim() || '—';
  const cls = [sheet.className, sheet.section].filter(Boolean).join(' / ') || '—';
  const grade = r.gradeLabel !== '—' && r.gpa ? `${r.gradeLabel} (${r.gpa})` : r.gradeLabel;
  const rows = [
    [C(`${school} — Student Answer Sheet`, XS.TITLE), '', '', '', '', ''],
    [C(`Generated offline by BiggerBody · ${generatedStamp()}`, XS.MUTED), '', '', '', '', ''],
    [],
    [C('STUDENT DETAILS', XS.SECTION), '', '', '', '', ''],
    [C('Student Name', XS.LABEL), C(sheet.studentName || '—', XS.TEXT), C('Roll No', XS.LABEL), C(sheet.rollNo || '—', XS.TEXT), C('Class / Section', XS.LABEL), C(cls, XS.TEXT)],
    [C('Subject', XS.LABEL), C(sheet.subject || '—', XS.TEXT), C('Exam Name', XS.LABEL), C(sheet.examName || '—', XS.TEXT), C('Date', XS.LABEL), C(sheet.date ? formatDate(sheet.date) : '—', XS.TEXT)],
    [C('Teacher', XS.LABEL), C(teacher, XS.TEXT), C('Pass Marks', XS.LABEL), numCell(sheet.passMarks === '' ? '' : r.passMarks), C('Full Marks', XS.LABEL), numCell(r.fullMarks)],
    [],
    [C('QUESTION-WISE MARKS', XS.SECTION), '', '', '', '', ''],
    [C('Q. No.', XS.HEADER), C('Allocated Max Marks', XS.HEADER), C('Marks Obtained', XS.HEADER), C('Score %', XS.HEADER), C('Status', XS.HEADER), C('Remarks', XS.HEADER)],
    ...outputRows(r).map(row => [
      C(`Q${row.index}`, XS.CENTER), numCell(row.maxMarks),
      row.entered ? numCell(row.obtained) : C('—', XS.CENTER),
      row.entered && row.maxMarks > 0 ? numCell(row.percentage, XS.PERCENT) : C('—', XS.CENTER),
      C(row.entered ? 'Recorded' : 'Not entered', XS.CENTER), C('', XS.TEXT),
    ]),
    [],
    [C('RESULT SUMMARY', XS.SECTION), '', '', '', '', ''],
    [C('Total Obtained', XS.LABEL), numCell(r.obtained), C('Full Marks', XS.LABEL), numCell(r.fullMarks), C('Percentage', XS.LABEL), numCell(r.percentage, XS.PERCENT)],
    [C('Grade', XS.LABEL), C(grade, XS.LABEL_CENTER), C('Remaining Marks', XS.LABEL), numCell(r.remaining), C('Result', XS.LABEL), C(resultLabel(r.status), statusStyle(r.status))],
    [C('Pass Marks', XS.LABEL), sheet.passMarks === '' ? C('—', XS.CENTER) : numCell(r.passMarks), C('Grading System', XS.LABEL), C(r.systemName, XS.TEXT), C('Questions', XS.LABEL), C(r.rows.length, XS.CENTER)],
    [],
    [C('Remarks', XS.LABEL), C(sheet.remarks || 'No remarks added.', XS.TEXT), '', '', '', ''],
    [],
    [C(`Generated offline by BiggerBody Answer Sheets · ${generatedStamp()}`, XS.MUTED), '', '', '', '', ''],
  ];
  const qN = outputRows(r).length;
  const remarkRow = 17 + qN;
  const footerRow = 19 + qN;
  return {
    name: 'Answer Sheet',
    columns: [24, 24, 24, 22, 20, 24],
    rows,
    merges: ['A1:F1', 'A2:F2', 'A4:F4', 'A9:F9', `B${remarkRow}:F${remarkRow}`, `A${footerRow}:F${footerRow}`],
    rowHeights: { [remarkRow - 1]: 42 },
  };
}

export function buildAllSheetsWorkbook(sheets, meta, { title = 'Answer Sheets — Results Workbook', subtitle = '' } = {}) {
  const m = normalizeMeta(meta);
  const list = Array.isArray(sheets) ? sheets : [];
  const stats = computeStats(list, m);
  const systems = m.grading.systems;
  const active = systems.find(s => s.id === m.grading.activeId) || systems[0];
  const stamp = generatedStamp();
  const sub = `Generated offline by BiggerBody · ${stamp}${subtitle ? ' · ' + subtitle : ''}`;

  const overviewRows = [
    [C(title, XS.TITLE), '', '', ''],
    [C(sub, XS.MUTED), '', '', ''],
    [],
    [C('OVERVIEW', XS.SECTION), '', '', ''],
    [C('Total answer sheets', XS.LABEL), C(stats.total, XS.CENTER), '', ''],
    [C('Evaluated', XS.LABEL), C(stats.evaluated, XS.CENTER), '', ''],
    [C('Pending marks', XS.LABEL), C(stats.pending, XS.PENDING), '', ''],
    [C('Passed', XS.LABEL), C(stats.pass, XS.PASS), '', ''],
    [C('Failed', XS.LABEL), C(stats.fail, XS.FAIL), '', ''],
    [C('Class average', XS.LABEL), C(stats.average, XS.PERCENT), '', ''],
    [C('Pass percentage', XS.LABEL), C(stats.passPercentage, XS.PERCENT), '', ''],
    [C('Highest marks', XS.LABEL), stats.highest ? C(`${stats.highest.sheet.studentName || 'Untitled'} — ${fmtNum(stats.highest.result.percentage)}% (${fmtNum(stats.highest.result.obtained)}/${fmtNum(stats.highest.result.fullMarks)})`, XS.PASS) : C('—', XS.CENTER), '', ''],
    [C('Lowest marks', XS.LABEL), stats.lowest ? C(`${stats.lowest.sheet.studentName || 'Untitled'} — ${fmtNum(stats.lowest.result.percentage)}% (${fmtNum(stats.lowest.result.obtained)}/${fmtNum(stats.lowest.result.fullMarks)})`, XS.FAIL) : C('—', XS.CENTER), '', ''],
    [C('Grading system', XS.LABEL), C(active?.name || '—', XS.TEXT), '', ''],
    [],
    [C(`Generated ${stamp}`, XS.MUTED), '', '', ''],
  ];

  const groupDef = (name, key) => {
    const groups = summarizeBy(list, m, key);
    const rows = [
      [C(`${name} Summary`, XS.TITLE), '', '', '', '', '', '', ''],
      [C(sub, XS.MUTED), '', '', '', '', '', '', ''],
      [C(name, XS.HEADER), C('Students', XS.HEADER), C('Passed', XS.HEADER), C('Failed', XS.HEADER), C('Pass %', XS.HEADER), C('Average %', XS.HEADER), C('Highest %', XS.HEADER), C('Lowest %', XS.HEADER)],
      ...groups.map(g => [
        C(g.name, XS.TEXT), C(g.count, XS.CENTER), C(g.pass, XS.PASS), C(g.fail, XS.FAIL),
        C(g.passPercentage, XS.PERCENT), C(g.average, XS.PERCENT), C(g.highest, XS.PERCENT), C(g.lowest, XS.PERCENT),
      ]),
    ];
    if (!groups.length) rows.push([C('No evaluated sheets yet.', XS.MUTED), '', '', '', '', '', '', '']);
    return {
      name, columns: [26, 12, 11, 11, 12, 13, 12, 12], rows,
      merges: ['A1:H1', 'A2:H2'], freeze: 3,
    };
  };

  const allRows = [
    [C('All Answer Sheets', XS.TITLE), '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    [C(sub, XS.MUTED), '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    [C('Student Name', XS.HEADER), C('Roll No', XS.HEADER), C('Class', XS.HEADER), C('Section', XS.HEADER), C('Subject', XS.HEADER), C('Exam Name', XS.HEADER), C('Date', XS.HEADER), C('Full Marks', XS.HEADER), C('Pass Marks', XS.HEADER), C('Obtained', XS.HEADER), C('Percentage', XS.HEADER), C('Grade', XS.HEADER), C('GPA', XS.HEADER), C('Result', XS.HEADER), C('Remarks', XS.HEADER)],
    ...list.map(sheet => {
      const r = computeResult(sheet, m);
      return [
        C(sheet.studentName || 'Untitled', XS.TEXT), C(sheet.rollNo || '—', XS.CENTER), C(sheet.className || '—', XS.CENTER), C(sheet.section || '—', XS.CENTER),
        C(sheet.subject || '—', XS.TEXT), C(sheet.examName || '—', XS.TEXT), C(sheet.date ? formatDate(sheet.date) : '—', XS.CENTER),
        numCell(r.fullMarks), sheet.passMarks === '' ? C('—', XS.CENTER) : numCell(r.passMarks), numCell(r.obtained),
        numCell(r.percentage, XS.PERCENT), C(r.gradeLabel, XS.CENTER), C(r.gpa || '—', XS.CENTER),
        C(resultLabel(r.status), statusStyle(r.status)), C(sheet.remarks || '', XS.TEXT),
      ];
    }),
  ];
  return [
    { name: 'Overview', columns: [28, 54, 14, 14], rows: overviewRows, merges: ['A1:D1', 'A2:D2', 'A4:D4'] },
    groupDef('Class', 'className'),
    groupDef('Subject', 'subject'),
    { name: 'All Sheets', columns: [24, 11, 10, 9, 18, 24, 14, 11, 11, 11, 12, 12, 8, 11, 30], rows: allRows, merges: ['A1:O1', 'A2:O2'], freeze: 3 },
  ];
}

export function exportSheetXLSX(sheet, meta) {
  const def = buildSheetWorkbook(sheet, meta);
  downloadBlob(buildXLSXBlob([def]), `answer-sheet-${fileSafe(sheet.studentName || 'student')}-${sheet.date || todayISO()}.xlsx`);
}

export function exportSheetsXLSX(sheets, meta, { title, subtitle } = {}) {
  const defs = buildAllSheetsWorkbook(sheets, meta, { title, subtitle });
  downloadBlob(buildXLSXBlob(defs), `answer-sheets-results-${todayISO()}.xlsx`);
}

// ============================================================
// PDF — A4 pages drawn on canvas, embedded as JPEG in a hand-built PDF 1.4
// ============================================================
const PDF = {
  W: 595.28, H: 841.89,
  LW: 794, LH: 1123, SCALE: 2, MARGIN: 48,
  INK: '#172033', MUTED: '#667085', LINE: '#D7DEE9', SOFT: '#F5F7FB', SOFT2: '#EEF2FF',
  INDIGO: '#4338ca', ACCENT: '#e8596e', GREEN: '#15803d', GREEN_BG: '#DCFCE7', RED: '#b91c1c', RED_BG: '#FEE2E2', AMBER: '#b45309', AMBER_BG: '#FEF3C7',
  FONT: '"Segoe UI", "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", system-ui, -apple-system, Arial, sans-serif',
};
const { W: PW, H: PH, LW, LH, MARGIN: PM, INK, MUTED, LINE, SOFT, SOFT2, INDIGO, ACCENT, GREEN, GREEN_BG, RED, RED_BG, AMBER, AMBER_BG, FONT } = PDF;

function setFont(ctx, size, weight = '500') { ctx.font = `${weight} ${size}px ${FONT}`; }
function txt(ctx, s, x, y, { size = 12, weight = '500', color = INK, align = 'left', baseline = 'alphabetic' } = {}) {
  setFont(ctx, size, weight); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = baseline;
  ctx.fillText(String(s ?? ''), x, y);
}
function fitText(ctx, s, maxWidth) {
  let t = String(s ?? '');
  if (ctx.measureText(t).width <= maxWidth) return t;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}
function fitTxt(ctx, s, x, y, maxWidth, opts = {}) {
  setFont(ctx, opts.size ?? 12, opts.weight ?? '500');
  txt(ctx, fitText(ctx, s, maxWidth), x, y, opts);
}
function wrapLines(ctx, s, maxWidth) {
  const out = [];
  for (const para of String(s ?? '').split(/\r?\n/)) {
    if (para === '') { out.push(''); continue; }
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width <= maxWidth) line = next;
      else {
        if (line) out.push(line);
        if (ctx.measureText(w).width > maxWidth) {
          // hard-split very long tokens
          let chunk = '';
          for (const ch of w) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) { out.push(chunk); chunk = ch; }
            else chunk += ch;
          }
          line = chunk;
        } else line = w;
      }
    }
    if (line !== '' || !out.length) out.push(line);
  }
  return out.length ? out : [''];
}
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
function fillRound(ctx, x, y, w, h, r, fill, stroke = null, lw = 1) {
  roundRect(ctx, x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
function hLine(ctx, x1, y, x2, color = LINE, lw = 1, dash = []) {
  ctx.save(); ctx.beginPath(); ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = lw;
  ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); ctx.restore();
}
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('logo failed'));
    img.src = src;
  });
}

async function drawLogo(ctx, meta, x, y, size) {
  const logo = logoOf(meta);
  if (logo) {
    try {
      const img = await loadImage(logo);
      ctx.save(); roundRect(ctx, x, y, size, size, 12); ctx.clip();
      // contain inside the rounded square
      const ratio = Math.min(size / img.width, size / img.height);
      const w = img.width * ratio, h = img.height * ratio;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, size, size);
      ctx.drawImage(img, x + (size - w) / 2, y + (size - h) / 2, w, h);
      ctx.restore();
      fillRound(ctx, x, y, size, size, 12, null, LINE, 1);
      return;
    } catch { /* fall through to monogram */ }
  }
  const school = str(meta?.profile?.schoolName).trim() || 'School';
  const g = ctx.createLinearGradient(x, y, x + size, y + size);
  g.addColorStop(0, '#312e81'); g.addColorStop(1, '#6d28d9');
  fillRound(ctx, x, y, size, size, 12, g);
  txt(ctx, initials(school), x + size / 2, y + size / 2 + 1, { size: size * 0.36, weight: '800', color: '#ffffff', align: 'center', baseline: 'middle' });
}

function summaryTone(r) {
  if (r.status === 'pass') return { label: 'PASS', fg: GREEN, bg: GREEN_BG };
  if (r.status === 'fail') return { label: 'FAIL', fg: RED, bg: RED_BG };
  return { label: 'PENDING', fg: AMBER, bg: AMBER_BG };
}

async function renderSheetPages(sheet, meta) {
  const m = normalizeMeta(meta);
  const r = computeResult(sheet, m);
  const school = str(m.profile.schoolName).trim() || 'Your School Name';
  const teacher = str(sheet.teacherName).trim() || str(m.profile.teacherName).trim();
  const sm = summaryTone(r);
  const grade = r.gradeLabel !== '—' && r.gpa ? `${r.gradeLabel} (${r.gpa})` : r.gradeLabel;
  const pages = [];
  let ctx, y = 0;

  const newPage = async () => {
    const c = document.createElement('canvas');
    c.width = LW * PDF.SCALE; c.height = LH * PDF.SCALE;
    const x = c.getContext('2d');
    x.scale(PDF.SCALE, PDF.SCALE);
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, LW, LH);
    pages.push(c); ctx = x;
    if (pages.length === 1) {
      // top accent
      const g = x.createLinearGradient(0, 0, LW, 0);
      g.addColorStop(0, '#4338ca'); g.addColorStop(0.55, '#7c3aed'); g.addColorStop(1, ACCENT);
      x.fillStyle = g; x.fillRect(0, 0, LW, 8);
      await drawLogo(x, m, PM, 38, 56);
      setFont(x, 24, '800');
      let nameLines = wrapLines(x, school, LW - PM * 2 - 190 - 72);
      nameLines = nameLines.slice(0, 2);
      let sy = 62;
      nameLines.forEach((ln, i) => txt(x, fitText(x, ln, LW - PM * 2 - 190 - 72), PM + 72, sy + i * 27, { size: 24, weight: '800', color: INK }));
      const subY = sy + (nameLines.length - 1) * 27 + 20;
      txt(x, 'Academic Answer Sheet · Student Marks Statement', PM + 72, subY, { size: 11.5, weight: '500', color: MUTED });
      // right document badge
      const bw = 178, bx = LW - PM - bw, by = 38;
      fillRound(x, bx, by, bw, 64, 12, SOFT, LINE, 1);
      txt(x, 'ANSWER SHEET', bx + 13, by + 18, { size: 8.5, weight: '800', color: INDIGO });
      fitTxt(x, sheet.examName || 'Examination', bx + 13, by + 36, bw - 26, { size: 12, weight: '800', color: INK });
      txt(x, sheet.date ? formatDate(sheet.date) : 'Date not set', bx + 13, by + 52, { size: 10, weight: '500', color: MUTED });
      y = Math.max(116, subY + 24);
      hLine(x, PM, y, LW - PM, LINE, 1.2);
      y += 20;
    } else {
      x.fillStyle = INDIGO; x.fillRect(0, 0, LW, 6);
      txt(x, fitText(x, school + ' — Student Answer Sheet', 470), PM, 44, { size: 11, weight: '700', color: MUTED });
      const who = [sheet.studentName, sheet.rollNo ? `Roll ${sheet.rollNo}` : ''].filter(Boolean).join(' · ') || 'Untitled sheet';
      fitTxt(x, who, LW - PM, 44, 300, { size: 11, weight: '700', color: INK, align: 'right' });
      hLine(x, PM, 56, LW - PM, LINE, 1);
      y = 78;
    }
    return x;
  };

  await newPage();

  // ---------- Student details ----------
  const drawDetails = async () => {
    fillRound(ctx, PM, y, LW - PM * 2, 30, 8, SOFT);
    txt(ctx, 'STUDENT DETAILS', PM + 12, y + 19.5, { size: 9.5, weight: '800', color: INDIGO });
    y += 38;
    const cls = [sheet.className, sheet.section].filter(Boolean).join(' / ') || '—';
    const items = [
      ['Student Name', sheet.studentName || '—'], ['Roll No', sheet.rollNo || '—'],
      ['Class / Section', cls], ['Subject', sheet.subject || '—'],
      ['Examination', sheet.examName || '—'], ['Date', sheet.date ? formatDate(sheet.date) : '—'],
      ['Teacher', teacher || '—'], ['Grading', r.systemName],
    ];
    const cw = (LW - PM * 2) / 4;
    items.forEach(([k, v], i) => {
      const col = i % 4, row = Math.floor(i / 4);
      const cx = PM + col * cw, cy = y + row * 48;
      txt(ctx, k.toUpperCase(), cx, cy, { size: 8.5, weight: '700', color: MUTED });
      fitTxt(ctx, v, cx, cy + 20, cw - 12, { size: 12.5, weight: '700', color: INK });
      if (col > 0) {
        ctx.save(); ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath();
        ctx.moveTo(cx - 10, cy - 2); ctx.lineTo(cx - 10, cy + 24); ctx.stroke(); ctx.restore();
      }
    });
    y += 2 * 48 + 2;
  };
  await drawDetails();

  // ---------- Questions table ----------
  const colW = [78, 190, 190, 240];
  const tableX = PM, tableW = LW - PM * 2;
  const colX = [0, colW[0], colW[0] + colW[1], colW[0] + colW[1] + colW[2]];
  const heads = ['Q. No.', 'Allocated Max Marks', 'Marks Obtained', 'Score'];
  const drawTableHead = () => {
    ctx.fillStyle = INK;
    roundRect(ctx, tableX, y, tableW, 32, 7); ctx.fill();
    ctx.fillRect(tableX, y + 20, tableW, 12);
    heads.forEach((h, i) => {
      const align = i === 0 ? 'left' : i === 3 ? 'right' : 'center';
      const px = align === 'left' ? tableX + colX[i] + 12 : align === 'right' ? tableX + colX[i] + colW[i] - 12 : tableX + colX[i] + colW[i] / 2;
      txt(ctx, h, px, y + 20.5, { size: 10.5, weight: '700', color: '#ffffff', align });
    });
    y += 32;
  };
  const drawSectionLabel = label => {
    ctx.fillStyle = INDIGO; ctx.fillRect(PM, y + 1, 3, 15);
    txt(ctx, label, PM + 10, y + 13, { size: 12.5, weight: '800', color: INK });
  };

  drawSectionLabel('Question-wise Marks');
  y += 24;
  drawTableHead();
  const rowH = 30;
  const contentBottom = LH - 70;
  const ensure = async space => {
    if (y + space > contentBottom) {
      await newPage();
      return true;
    }
    return false;
  };
  const outRows = outputRows(r);
  if (!outRows.length) {
    if (await ensure(rowH)) drawTableHead();
    txt(ctx, 'No questions added', tableX + tableW / 2, y + rowH / 2 + 0.5, { size: 11, weight: '500', color: MUTED, align: 'center', baseline: 'middle' });
    hLine(ctx, tableX, y + rowH, tableX + tableW, LINE, 0.8);
    y += rowH;
  }
  for (const row of outRows) {
    if (await ensure(rowH)) drawTableHead();
    if (row.index % 2 === 0) { ctx.fillStyle = '#FAFBFD'; ctx.fillRect(tableX, y, tableW, rowH); }
    const cy = y + rowH / 2 + 0.5;
    txt(ctx, `Q${row.index}`, tableX + 12, cy, { size: 11.5, weight: '800', color: INK, baseline: 'middle' });
    txt(ctx, fmtNum(row.maxMarks), tableX + colX[1] + colW[1] / 2, cy, { size: 11.5, weight: '500', color: INK, align: 'center', baseline: 'middle' });
    txt(ctx, row.entered ? fmtNum(row.obtained) : '—', tableX + colX[2] + colW[2] / 2, cy, { size: 11.5, weight: '700', color: row.entered ? INK : MUTED, align: 'center', baseline: 'middle' });
    txt(ctx, row.entered && row.maxMarks > 0 ? `${fmtNum(row.percentage)}%` : '—', tableX + colX[3] + colW[3] - 12, cy, { size: 11.5, weight: '500', color: row.entered ? INDIGO : MUTED, align: 'right', baseline: 'middle' });
    hLine(ctx, tableX, y + rowH, tableX + tableW, LINE, 0.8);
    y += rowH;
  }

  // ---------- Result summary ----------
  if (await ensure(250)) { /* fresh page */ }
  y += 14;
  drawSectionLabel('Result Summary');
  y += 24;
  const gap = 10, cw = (tableW - gap * 2) / 3, ch = 62;
  const cards = [
    { label: 'Marks Obtained', value: fmtNum(r.obtained), sub: `out of ${fmtNum(r.fullMarks)}`, color: INK },
    { label: 'Full Marks', value: fmtNum(r.fullMarks), sub: sheet.passMarks !== '' ? `Pass marks ${fmtNum(r.passMarks)}` : 'Pass marks not set', color: INK },
    { label: 'Percentage', value: `${fmtNum(r.percentage)}%`, sub: r.pending ? 'Awaiting marks' : 'Real-time calculation', color: INDIGO },
    { label: 'Grade', value: grade, sub: r.systemName, color: r.gradeColor || INK, smallValue: grade.length > 12 },
    { label: 'Remaining Marks', value: fmtNum(r.remaining), sub: 'marks to full', color: INK },
    { label: 'Result', value: sm.label, sub: r.issues.length ? 'Please check pass marks' : `Pass mark ${fmtNum(r.passMarks)}`, color: sm.fg, bg: sm.bg },
  ];
  cards.forEach((c, i) => {
    const col = i % 3, rowI = Math.floor(i / 3);
    const cx = PM + col * (cw + gap), cy = y + rowI * (ch + gap);
    fillRound(ctx, cx, cy, cw, ch, 10, c.bg || SOFT, c.bg ? null : LINE, 1);
    txt(ctx, c.label.toUpperCase(), cx + 13, cy + 18, { size: 8.5, weight: '700', color: MUTED });
    const vSize = c.smallValue ? 15 : (String(c.value).length > 9 ? 17 : 21);
    fitTxt(ctx, c.value, cx + 13, cy + 40, cw - 26, { size: vSize, weight: '800', color: c.color });
    fitTxt(ctx, c.sub, cx + 13, cy + 54, cw - 26, { size: 8.8, weight: '500', color: MUTED });
  });
  y += 2 * ch + gap + 18;

  // ---------- Remarks ----------
  setFont(ctx, 11, '500');
  const remarkLines = wrapLines(ctx, sheet.remarks || 'No remarks added.', tableW - 28);
  const remarkH = Math.max(44, 24 + remarkLines.length * 16);
  if (y + remarkH + 110 > contentBottom) await newPage();
  drawSectionLabel('Remarks');
  y += 22;
  fillRound(ctx, PM, y, tableW, remarkH, 8, SOFT, LINE, 1);
  let ry = y + 24;
  remarkLines.forEach(ln => { txt(ctx, ln, PM + 14, ry, { size: 11, weight: '500', color: sheet.remarks ? INK : MUTED }); ry += 16; });
  y += remarkH + 28;

  // ---------- Signatures ----------
  if (y + 58 > contentBottom) await newPage();
  const sigW = 230;
  // Date (left)
  txt(ctx, sheet.date ? formatDate(sheet.date) : '—', PM, y + 22, { size: 11.5, weight: '700', color: INK });
  hLine(ctx, PM, y + 30, PM + sigW, INK, 1);
  txt(ctx, 'Date', PM, y + 45, { size: 9, weight: '700', color: MUTED });
  // Teacher (right)
  const tx = LW - PM - sigW;
  txt(ctx, teacher || ' ', tx, y + 22, { size: 11.5, weight: '700', color: INK });
  hLine(ctx, tx, y + 30, LW - PM, INK, 1);
  txt(ctx, "Teacher's Signature", tx, y + 45, { size: 9, weight: '700', color: MUTED });

  // ---------- Footers ----------
  pages.forEach((canvas, i) => {
    const c = canvas.getContext('2d');
    // The per-page context is already scaled to logical A4 pixels by newPage().
    c.save();
    const fy = LH - 34;
    hLine(c, PM, fy - 13, LW - PM, LINE, 0.8);
    txt(c, 'Generated offline by BiggerBody · Answer Sheets', PM, fy + 2, { size: 8.5, weight: '500', color: MUTED });
    txt(c, `Page ${i + 1} of ${pages.length}`, LW - PM, fy + 2, { size: 8.5, weight: '600', color: MUTED, align: 'right' });
    c.restore();
  });

  return { pages, result: r };
}

function concatBytes(parts) {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}
const ascii = s => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 0xFF; return a; };

function buildPdfFromJpegs(jpegs, pxW, pxH) {
  const enc = new TextEncoder();
  const objects = [];
  objects[1] = ascii('<< /Type /Catalog /Pages 2 0 R >>');
  objects[2] = ascii(`<< /Type /Pages /Count ${jpegs.length} /Kids [${jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  jpegs.forEach((jpeg, i) => {
    const pageObj = 3 + i * 3, contentObj = 4 + i * 3, imgObj = 5 + i * 3;
    objects[pageObj] = ascii(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im${i} ${imgObj} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${contentObj} 0 R >>`);
    const stream = `q ${PW} 0 0 ${PH} 0 0 cm /Im${i} Do Q`;
    objects[contentObj] = ascii(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    objects[imgObj] = concatBytes([
      ascii(`<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),
      jpeg,
      ascii('\nendstream'),
    ]);
  });
  const parts = [];
  let pos = 0;
  const push = part => { parts.push(part); pos += part.length; };
  push(concatBytes([enc.encode('%PDF-1.4\n'), new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A])]));
  const offsets = [];
  for (let n = 1; n < objects.length; n++) {
    offsets[n] = pos;
    push(enc.encode(`${n} 0 obj\n`));
    push(objects[n]);
    push(enc.encode('\nendobj\n'));
  }
  const xrefPos = pos;
  let xref = `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let n = 1; n < objects.length; n++) xref += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  push(enc.encode(xref));
  return new Blob(parts, { type: 'application/pdf' });
}

function canvasToJpeg(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async blob => {
      if (!blob) return reject(new Error('Could not render PDF page'));
      try { resolve(new Uint8Array(await blob.arrayBuffer())); } catch (e) { reject(e); }
    }, 'image/jpeg', 0.92);
  });
}

export async function buildSheetPDF(sheet, meta) {
  const { pages, result } = await renderSheetPages(sheet, meta);
  const jpegs = [];
  for (const canvas of pages) jpegs.push(await canvasToJpeg(canvas));
  const blob = buildPdfFromJpegs(jpegs, LW * PDF.SCALE, LH * PDF.SCALE);
  const filename = `answer-sheet-${fileSafe(sheet.studentName || 'student')}-${sheet.date || todayISO()}.pdf`;
  return { blob, filename, pages: pages.length, result };
}

export async function exportSheetPDF(sheet, meta) {
  const { blob, filename, pages } = await buildSheetPDF(sheet, meta);
  downloadBlob(blob, filename);
  return { filename, pages };
}

// Expose helpers useful for dashboards / tests
export { assessmentHistory, round2, toNum };
