// Answer Sheets — pure offline logic: grading, calculations, validation, backups.
// No network, no external libraries, no browser-only APIs in this file (Node-testable).

export const AS_VERSION = 1;
export const MAX_MARKS = 10000;

export const uid = (prefix = 's') => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;

export const clone = obj => {
  if (typeof structuredClone === 'function') return structuredClone(obj);
  return JSON.parse(JSON.stringify(obj));
};

export const str = v => (v === null || v === undefined ? '' : String(v));

export function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function normalizeDate(v) {
  const s = str(v).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return '';
  const y = +m[1], mo = +m[2], d = +m[3];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return '';
  return `${m[1]}-${m[2]}-${m[3]}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function formatDate(v) {
  const iso = normalizeDate(v);
  if (!iso) return str(v) || '—';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function toNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = str(v).replace(/,/g, '').trim();
  if (!s) return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function round2(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.round((x + Number.EPSILON) * 100) / 100;
}

export function fmtNum(n, decimals = 2) {
  const x = Number(n);
  if (!Number.isFinite(x)) return '0';
  return x.toFixed(decimals).replace(/\.?0+$/, '') || '0';
}

// Keeps partially typed decimals ("8.", ".5") intact while blocking letters and negatives.
export function sanitizeDecimalInput(raw, { maxDecimals = 2, integerDigits = 5 } = {}) {
  let s = str(raw).replace(/,/g, '');
  // A leading minus is simply ignored (never negative), everything else non-numeric is stripped.
  s = s.replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) {
    let int = s.slice(0, dot).replace(/\./g, '');
    const dec = s.slice(dot + 1).replace(/\./g, '').slice(0, maxDecimals);
    if (int.length > integerDigits) int = int.slice(0, integerDigits);
    if (int === '') int = '0';
    return `${int}.${dec}`;
  }
  s = s.slice(0, integerDigits);
  if (s.length > 1 && s[0] === '0') s = String(parseInt(s, 10) || 0);
  return s;
}

// Round-trip safe numeric string for storage/import (keeps "0" when it was explicitly entered).
export function numStr(v, { max = MAX_MARKS, allowZero = true } = {}) {
  if (v === null || v === undefined) return '';
  const raw = str(v).replace(/,/g, '').trim();
  if (raw === '') return '';
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return '';
  if (!allowZero && n === 0) return '';
  return String(round2(Math.min(n, max)));
}

// ---------- Grading systems ----------
const BAND_COLORS = ['#16a34a', '#22c55e', '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#f59e0b', '#f97316', '#ef4444'];

export const DEFAULT_GRADING_SYSTEMS = [
  {
    id: 'letter', name: 'Letter Grades (A+ to F)',
    bands: [
      { label: 'A+', min: 90, gpa: '4.0', color: '#16a34a' },
      { label: 'A', min: 80, gpa: '3.6', color: '#22c55e' },
      { label: 'B+', min: 70, gpa: '3.2', color: '#0ea5e9' },
      { label: 'B', min: 60, gpa: '2.8', color: '#3b82f6' },
      { label: 'C+', min: 50, gpa: '2.4', color: '#6366f1' },
      { label: 'C', min: 40, gpa: '2.0', color: '#8b5cf6' },
      { label: 'D', min: 35, gpa: '1.6', color: '#f59e0b' },
      { label: 'F', min: 0, gpa: '0.0', color: '#ef4444' },
    ],
  },
  {
    id: 'gpa', name: 'GPA 4.0 Scale',
    bands: [
      { label: 'A+', min: 90, gpa: '4.00', color: '#16a34a' },
      { label: 'A', min: 80, gpa: '3.60', color: '#22c55e' },
      { label: 'B+', min: 70, gpa: '3.20', color: '#0ea5e9' },
      { label: 'B', min: 60, gpa: '2.80', color: '#3b82f6' },
      { label: 'C+', min: 50, gpa: '2.40', color: '#6366f1' },
      { label: 'C', min: 40, gpa: '2.00', color: '#8b5cf6' },
      { label: 'D', min: 35, gpa: '1.60', color: '#f59e0b' },
      { label: 'F', min: 0, gpa: '0.00', color: '#ef4444' },
    ],
  },
  {
    id: 'descriptive', name: 'Descriptive Grades',
    bands: [
      { label: 'Outstanding', min: 90, color: '#16a34a' },
      { label: 'Excellent', min: 80, color: '#22c55e' },
      { label: 'Very Good', min: 70, color: '#0ea5e9' },
      { label: 'Good', min: 60, color: '#3b82f6' },
      { label: 'Satisfactory', min: 50, color: '#6366f1' },
      { label: 'Developing', min: 35, color: '#f59e0b' },
      { label: 'Needs Improvement', min: 0, color: '#ef4444' },
    ],
  },
  {
    id: 'divisions', name: 'Division System',
    bands: [
      { label: 'Distinction', min: 80, color: '#16a34a' },
      { label: 'First Division', min: 60, color: '#0ea5e9' },
      { label: 'Second Division', min: 45, color: '#6366f1' },
      { label: 'Pass', min: 35, color: '#f59e0b' },
      { label: 'Fail', min: 0, color: '#ef4444' },
    ],
  },
];

const cloneSystems = () => clone(DEFAULT_GRADING_SYSTEMS);

export function normalizeBand(b, i = 0) {
  return {
    label: str(b?.label).trim().slice(0, 32) || `Band ${i + 1}`,
    min: round2(clamp(toNum(b?.min), 0, 100)),
    gpa: str(b?.gpa).trim().slice(0, 10),
    color: /^#[0-9a-f]{6}$/i.test(str(b?.color)) ? str(b.color) : BAND_COLORS[i % BAND_COLORS.length],
  };
}

export function normalizeGradingSystem(sys, i = 0) {
  const bands = (Array.isArray(sys?.bands) ? sys.bands : []).map(normalizeBand).sort((a, b) => b.min - a.min);
  return {
    id: str(sys?.id).trim() || uid('g'),
    name: str(sys?.name).trim().slice(0, 60) || `Grading system ${i + 1}`,
    bands: bands.length ? bands : [{ ...DEFAULT_GRADING_SYSTEMS[0].bands.at(-1) }],
  };
}

export function defaultMeta() {
  return {
    version: AS_VERSION,
    activeSheetId: null,
    profile: { schoolName: '', teacherName: '', logo: '' },
    grading: { activeId: 'letter', systems: cloneSystems() },
  };
}

export function normalizeMeta(raw) {
  const base = defaultMeta();
  if (!raw || typeof raw !== 'object') return base;
  const rawSystems = Array.isArray(raw?.grading?.systems) && raw.grading.systems.length
    ? raw.grading.systems : base.grading.systems;
  const systems = rawSystems.map(normalizeGradingSystem);
  // Guarantee unique ids
  const seen = new Set();
  systems.forEach((s, i) => { while (seen.has(s.id)) s.id = `${s.id}-${i + 1}`; seen.add(s.id); });
  let activeId = str(raw?.grading?.activeId);
  if (!systems.some(s => s.id === activeId)) activeId = systems[0].id;
  return {
    version: AS_VERSION,
    activeSheetId: raw.activeSheetId ? str(raw.activeSheetId) : null,
    profile: {
      schoolName: str(raw?.profile?.schoolName).slice(0, 160),
      teacherName: str(raw?.profile?.teacherName).slice(0, 100),
      logo: /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(str(raw?.profile?.logo)) ? str(raw.profile.logo) : '',
    },
    grading: { activeId, systems },
  };
}

// Accepts either meta { grading: {...} } or grading { activeId, systems } or a system itself.
export function activeGradingSystem(metaOrGrading) {
  const src = metaOrGrading?.grading && typeof metaOrGrading.grading === 'object' ? metaOrGrading.grading : metaOrGrading;
  const systems = Array.isArray(src?.systems) && src.systems.length ? src.systems : DEFAULT_GRADING_SYSTEMS;
  return systems.find(s => s.id === src?.activeId) || systems[0];
}

export function gradeFor(percentage, system) {
  const bands = [...(system?.bands || [])].sort((a, b) => toNum(b.min) - toNum(a.min));
  const pct = Number(percentage) || 0;
  for (const b of bands) {
    if (pct + 1e-9 >= toNum(b.min)) return { label: str(b.label) || '—', gpa: str(b.gpa), color: str(b.color) || '#6366f1' };
  }
  const last = bands.at(-1);
  return { label: str(last?.label) || '—', gpa: str(last?.gpa), color: str(last?.color) || '#6366f1' };
}

// ---------- Sheets & questions ----------
export function createBlankQuestion() {
  return { id: uid('q'), maxMarks: '', obtained: '' };
}

export function normalizeQuestion(q, i = 0) {
  const maxMarks = numStr(q?.maxMarks ?? q?.max ?? '', { max: MAX_MARKS });
  let obtained = numStr(q?.obtained ?? q?.obtainedMarks ?? q?.marks ?? '', { max: MAX_MARKS });
  const max = toNum(maxMarks);
  if (max <= 0) {
    // An obtained mark without an allocated max is invalid — clear it.
    if (toNum(obtained) > 0) obtained = '';
  } else if (toNum(obtained) > max) {
    obtained = maxMarks;
  }
  return { id: str(q?.id).trim() || uid('q'), maxMarks, obtained };
}

export function normalizeSheet(raw = {}, { newIds = false, now = Date.now() } = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  let questions = Array.isArray(r.questions) ? r.questions.map(normalizeQuestion) : [];
  if (!questions.length) questions = [createBlankQuestion()];
  // keep question ids unique within a sheet
  const seenQ = new Set();
  questions.forEach(q => { while (seenQ.has(q.id)) q.id = uid('q'); seenQ.add(q.id); });
  const created = Number(r.createdAt);
  const updated = Number(r.updatedAt);
  return {
    id: newIds ? uid('s') : (str(r.id).trim() || uid('s')),
    studentName: str(r.studentName).trim().slice(0, 120),
    rollNo: str(r.rollNo).trim().slice(0, 40),
    className: str(r.className ?? r.class).trim().slice(0, 40),
    section: str(r.section).trim().slice(0, 20),
    subject: str(r.subject).trim().slice(0, 80),
    examName: str(r.examName).trim().slice(0, 120),
    date: normalizeDate(r.date),
    fullMarks: numStr(r.fullMarks, { max: MAX_MARKS }),
    passMarks: numStr(r.passMarks, { max: MAX_MARKS }),
    remarks: str(r.remarks).slice(0, 1200),
    teacherName: str(r.teacherName).trim().slice(0, 100),
    questions,
    createdAt: Number.isFinite(created) && created > 0 ? created : now,
    updatedAt: Number.isFinite(updated) && updated > 0 ? updated : now,
  };
}

export function createBlankSheet(overrides = {}, { now = Date.now() } = {}) {
  const base = normalizeSheet({
    studentName: '', rollNo: '', className: '', section: '', subject: '', examName: '',
    date: todayISO(), fullMarks: '', passMarks: '', remarks: '', teacherName: '', questions: [],
    createdAt: now, updatedAt: now, ...overrides,
  }, { newIds: true, now });
  return base;
}

export function duplicateSheet(sheet, { now = Date.now() } = {}) {
  const copy = normalizeSheet(clone(sheet), { newIds: true, now });
  copy.questions.forEach(q => { q.id = uid('q'); });
  copy.createdAt = now;
  copy.updatedAt = now;
  return copy;
}

export function baseFullMarks(sheet) {
  return Math.max(0, round2(toNum(sheet?.fullMarks)));
}

// Sum of allocated question max marks. Zero means "no allocations yet".
export function allocatedTotal(sheet) {
  let total = 0;
  for (const q of sheet?.questions || []) {
    const n = round2(toNum(q.maxMarks));
    if (n > 0) total += n;
  }
  return round2(total);
}

export function effectiveFullMarks(sheet) {
  const allocated = allocatedTotal(sheet);
  return allocated > 0 ? allocated : baseFullMarks(sheet);
}

export function questionResult(q, idx = 0) {
  const maxMarks = Math.max(0, round2(toNum(q?.maxMarks)));
  const rawEntered = str(q?.obtained).trim() !== '';
  const enteredValue = Math.max(0, round2(toNum(q?.obtained)));
  const over = rawEntered && (maxMarks <= 0 || enteredValue > maxMarks + 1e-9);
  const obtained = maxMarks > 0 ? Math.min(enteredValue, maxMarks) : 0;
  return {
    index: idx + 1, id: q?.id, entered: rawEntered, invalid: over,
    maxMarks, obtained, overBy: over ? round2(Math.max(0, enteredValue - maxMarks)) : 0,
    percentage: maxMarks > 0 ? round2((obtained / maxMarks) * 100) : 0,
  };
}

export function validateSheet(sheet) {
  const issues = [];
  const full = effectiveFullMarks(sheet);
  const pass = Math.max(0, round2(toNum(sheet?.passMarks)));
  if (full > 0 && pass > full + 1e-9) {
    issues.push({ field: 'passMarks', message: `Pass marks cannot be more than full marks (${fmtNum(full)}).` });
  }
  (sheet?.questions || []).forEach((q, i) => {
    const r = questionResult(q, i);
    if (r.invalid) {
      issues.push({ field: 'question', qid: q.id, message: `Q${i + 1}: marks cannot be more than the allocated ${fmtNum(r.maxMarks)}.` });
    }
  });
  return issues;
}

export function computeResult(sheet, metaOrGrading) {
  const system = activeGradingSystem(metaOrGrading);
  const rows = (sheet?.questions || []).map((q, i) => questionResult(q, i));
  const allocated = allocatedTotal(sheet);
  const baseFull = baseFullMarks(sheet);
  const fullMarks = allocated > 0 ? allocated : baseFull;
  let obtained = 0;
  let hasMarks = false;
  for (const r of rows) {
    obtained += r.obtained;
    if (r.entered) hasMarks = true;
  }
  obtained = round2(obtained);
  const passMarks = Math.max(0, round2(toNum(sheet?.passMarks)));
  const pending = !hasMarks;
  const percentage = fullMarks > 0 ? round2((obtained / fullMarks) * 100) : 0;
  const remaining = round2(Math.max(0, fullMarks - obtained));
  let status = 'pending';
  if (!pending) status = passMarks <= fullMarks + 1e-9 && obtained + 1e-9 >= passMarks ? 'pass' : 'fail';
  const grade = !pending && fullMarks > 0 ? gradeFor(percentage, system) : null;
  const issues = validateSheet(sheet);
  return {
    rows, fullMarks, baseFullMarks: baseFull, allocatedTotal: allocated, obtained, passMarks, remaining,
    percentage, hasMarks, pending, status,
    gradeLabel: grade?.label ?? '—', gpa: grade?.gpa ?? '', gradeColor: grade?.color ?? '',
    issues, warnings: issues.filter(x => x.field === 'passMarks'),
    systemId: system.id, systemName: system.name,
  };
}

export function sheetTitle(sheet) {
  return str(sheet?.studentName).trim() || 'Untitled sheet';
}

export function computeStats(sheets, metaOrGrading, { passMark = 0 } = {}) {
  const list = Array.isArray(sheets) ? sheets : [];
  let pass = 0, fail = 0, pending = 0, sumPct = 0, answered = 0;
  let highest = null, lowest = null;
  const entries = [];
  for (const sheet of list) {
    const r = computeResult(sheet, metaOrGrading);
    const item = { sheet, result: r };
    entries.push(item);
    if (r.pending) { pending++; continue; }
    answered++;
    sumPct += r.percentage;
    if (r.status === 'pass') pass++; else fail++;
    if (!highest || r.percentage > highest.result.percentage) highest = item;
    if (!lowest || r.percentage < lowest.result.percentage) lowest = item;
  }
  return {
    total: list.length, evaluated: answered, pending, pass, fail,
    average: answered ? round2(sumPct / answered) : 0,
    passPercentage: answered ? round2((pass / answered) * 100) : 0,
    highest, lowest, entries,
  };
}

// Group evaluated sheets by a field (className / subject / examName). Empty groups are skipped.
export function summarizeBy(sheets, metaOrGrading, key, filterFn = null) {
  const map = new Map();
  for (const sheet of sheets || []) {
    if (filterFn && !filterFn(sheet)) continue;
    const r = computeResult(sheet, metaOrGrading);
    if (r.pending) continue;
    const name = str(sheet?.[key]).trim() || 'Unspecified';
    let g = map.get(name);
    if (!g) {
      g = { name, count: 0, pass: 0, fail: 0, sumPct: 0, highest: -Infinity, lowest: Infinity, highestStudent: '', lowestStudent: '' };
      map.set(name, g);
    }
    g.count++;
    if (r.status === 'pass') g.pass++; else g.fail++;
    g.sumPct += r.percentage;
    if (r.percentage > g.highest) { g.highest = r.percentage; g.highestStudent = sheetTitle(sheet); }
    if (r.percentage < g.lowest) { g.lowest = r.percentage; g.lowestStudent = sheetTitle(sheet); }
  }
  return [...map.values()]
    .map(g => ({
      name: g.name, count: g.count, pass: g.pass, fail: g.fail,
      average: round2(g.sumPct / g.count),
      passPercentage: round2((g.pass / g.count) * 100),
      highest: g.highest, lowest: g.lowest,
      highestStudent: g.highestStudent, lowestStudent: g.lowestStudent,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}

// Assessment history: average % per exam (same exam name + date grouped), chronological.
export function assessmentHistory(sheets, metaOrGrading, filterFn = null) {
  const map = new Map();
  for (const sheet of sheets || []) {
    if (filterFn && !filterFn(sheet)) continue;
    const r = computeResult(sheet, metaOrGrading);
    if (r.pending) continue;
    const exam = str(sheet?.examName).trim() || 'Untitled exam';
    const key = `${exam.toLowerCase()}|${normalizeDate(sheet?.date) || 'undated'}`;
    let g = map.get(key);
    if (!g) {
      g = { key, label: exam, date: normalizeDate(sheet?.date) || '', count: 0, sumPct: 0, firstAt: Number(sheet?.createdAt) || 0 };
      map.set(key, g);
    }
    g.count++;
    g.sumPct += r.percentage;
    g.firstAt = Math.min(g.firstAt || Infinity, Number(sheet?.createdAt) || Infinity);
  }
  return [...map.values()]
    .map(g => ({ key: g.key, label: g.label, date: g.date, count: g.count, average: round2(g.sumPct / g.count), at: Number.isFinite(g.firstAt) ? g.firstAt : 0 }))
    .sort((a, b) => {
      if (a.date && b.date && a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.at !== b.at) return a.at - b.at;
      return a.label.localeCompare(b.label);
    });
}

export function filteredSheets(sheets, metaOrGrading, filters = {}) {
  const q = str(filters.q).trim().toLowerCase();
  const klass = str(filters.klass);
  const subject = str(filters.subject);
  const exam = str(filters.exam);
  const status = str(filters.status);
  return (sheets || []).filter(sheet => {
    if (klass && str(sheet.className) !== klass) return false;
    if (subject && str(sheet.subject) !== subject) return false;
    if (exam && str(sheet.examName) !== exam) return false;
    if (q) {
      const hay = [sheet.studentName, sheet.rollNo, sheet.examName, sheet.className, sheet.section, sheet.subject, sheet.teacherName]
        .join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (status) {
      const r = computeResult(sheet, metaOrGrading);
      if (status === 'evaluated' ? r.pending : r.status !== status) return false;
    }
    return true;
  });
}

// ---------- CSV (Excel-friendly, also restorable) ----------
export function csvCell(v) {
  const s = str(v);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function sheetsToCSV(sheets, metaOrGrading) {
  const list = Array.isArray(sheets) ? sheets : [];
  const maxQ = Math.max(1, ...list.map(s => Array.isArray(s.questions) ? s.questions.length : 0));
  const headers = [
    'ID', 'Student Name', 'Roll No', 'Class', 'Section', 'Subject', 'Exam Name', 'Date',
    'Full Marks', 'Pass Marks', 'Obtained Marks', 'Percentage', 'Grade', 'GPA', 'Status',
    'Remarks', 'Teacher',
  ];
  for (let i = 1; i <= maxQ; i++) headers.push(`Q${i} Max`, `Q${i} Obtained`);
  const rows = list.map(sheet => {
    const r = computeResult(sheet, metaOrGrading);
    const row = [
      sheet.id, sheet.studentName, sheet.rollNo, sheet.className, sheet.section, sheet.subject, sheet.examName, sheet.date,
      fmtNum(r.fullMarks), str(sheet.passMarks), fmtNum(r.obtained), fmtNum(r.percentage), r.gradeLabel, r.gpa, r.status,
      sheet.remarks, sheet.teacherName,
    ];
    for (let i = 0; i < maxQ; i++) {
      const q = sheet.questions?.[i];
      row.push(q ? str(q.maxMarks) : '', q ? str(q.obtained) : '');
    }
    return row;
  });
  return '\uFEFF' + [headers, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function parseCSVGrid(text) {
  let s = str(text);
  if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false;
      } else cell += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(cell); cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  // drop fully empty trailing rows
  while (rows.length && rows[rows.length - 1].every(c => c === '')) rows.pop();
  return rows;
}

const headerKey = h => str(h).toLowerCase().replace(/[^a-z0-9]/g, '');

export function parseSheetsCSV(text) {
  const grid = parseCSVGrid(text);
  if (grid.length < 2) throw new Error('The CSV file has no data rows.');
  const headers = grid[0];
  const keys = headers.map(headerKey);
  const col = name => keys.indexOf(name);
  const idx = {
    id: col('id'), studentName: col('studentname') >= 0 ? col('studentname') : col('name'),
    rollNo: col('rollno') >= 0 ? col('rollno') : col('roll'),
    className: col('class') >= 0 ? col('class') : col('classname'),
    section: col('section'), subject: col('subject'),
    examName: col('examname') >= 0 ? col('examname') : col('exam'),
    date: col('date'), fullMarks: col('fullmarks'), passMarks: col('passmarks'),
    remarks: col('remarks'), teacherName: col('teacher') >= 0 ? col('teacher') : col('teachername'),
  };
  const qMax = new Map(), qObt = new Map();
  let qCols = 0;
  keys.forEach((k, i) => {
    let m = /^q(\d+)(max|maxmarks|allocated|total)$/.exec(k);
    if (m) { qMax.set(+m[1], i); qCols++; return; }
    m = /^q(\d+)(obtained|obtainedmarks|obt|marks|score)$/.exec(k);
    if (m) { qObt.set(+m[1], i); qCols++; }
  });
  const hasCore = ['studentname', 'rollno', 'fullmarks', 'examname', 'class', 'subject'].some(k => keys.includes(k));
  if (!hasCore && !qCols) throw new Error('This CSV does not look like an answer-sheet export.');
  const qNums = [...new Set([...qMax.keys(), ...qObt.keys()])].sort((a, b) => a - b);
  const out = [];
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    if (!row.length || row.every(c => str(c).trim() === '')) continue;
    const val = i => (i >= 0 && i < row.length ? str(row[i]).trim() : '');
    const questions = qNums.length
      ? qNums.map(n => ({ maxMarks: val(qMax.get(n)), obtained: val(qObt.get(n)) }))
      : [];
    const raw = {
      id: val(idx.id), studentName: val(idx.studentName), rollNo: val(idx.rollNo),
      className: val(idx.className), section: val(idx.section), subject: val(idx.subject),
      examName: val(idx.examName), date: val(idx.date),
      fullMarks: val(idx.fullMarks), passMarks: val(idx.passMarks),
      remarks: val(idx.remarks), teacherName: val(idx.teacherName), questions,
    };
    out.push(normalizeSheet(raw, { newIds: !val(idx.id) }));
  }
  if (!out.length) throw new Error('No valid student rows were found in this CSV.');
  return out;
}

// ---------- JSON backup ----------
export function serializeBackup(sheets, meta) {
  return JSON.stringify({
    app: 'BiggerBody', section: 'answer-sheets', version: AS_VERSION,
    exportedAt: new Date().toISOString(), meta: normalizeMeta(meta), sheets: (sheets || []).map(s => normalizeSheet(clone(s))),
  }, null, 2);
}

export function parseBackupJSON(text) {
  let data;
  try { data = JSON.parse(str(text)); }
  catch { throw new Error('This file is not valid JSON.'); }
  let rawSheets, rawMeta = null;
  if (Array.isArray(data)) rawSheets = data;
  else if (data && typeof data === 'object' && Array.isArray(data.sheets)) {
    rawSheets = data.sheets;
    rawMeta = data.meta || null;
  } else if (data && typeof data === 'object' && str(data.section) === 'answer-sheets' && Array.isArray(data.sheets)) {
    rawSheets = data.sheets; rawMeta = data.meta || null;
  } else {
    throw new Error('This JSON file does not contain answer-sheet backup data.');
  }
  const seen = new Set();
  const sheets = rawSheets.map(raw => {
    const s = normalizeSheet(raw, { newIds: !raw?.id });
    while (seen.has(s.id)) s.id = uid('s');
    seen.add(s.id);
    return s;
  });
  const meta = rawMeta ? normalizeMeta(rawMeta) : null;
  return { sheets, meta, metaWasPresent: !!rawMeta };
}

// Merge imported sheets into existing ones by id (incoming replaces matching ids).
export function mergeSheets(existing, incoming) {
  const map = new Map((existing || []).map(s => [s.id, s]));
  for (const s of incoming || []) map.set(s.id, s);
  return [...map.values()];
}

// Merge grading systems from a backup without overwriting matching current systems.
export function mergeGradingSystems(currentSystems, incomingSystems) {
  const out = clone(currentSystems || []);
  const ids = new Set(out.map(s => s.id));
  const names = new Set(out.map(s => s.name.toLowerCase()));
  for (const sys of incomingSystems || []) {
    let s = normalizeGradingSystem(sys);
    while (ids.has(s.id)) s.id = uid('g');
    if (names.has(s.name.toLowerCase())) s.name = `${s.name} (imported)`.slice(0, 60);
    ids.add(s.id); names.add(s.name.toLowerCase()); out.push(s);
  }
  return out;
}
