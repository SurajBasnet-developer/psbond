// Answer Sheets — Analytics, Settings and modal templates.
import { esc, icon } from '../ui/dom.js';
import { t } from '../i18n.js';
import {
  computeStats, summarizeBy, assessmentHistory, filteredSheets, fmtNum, formatDate, gradeFor,
  activeGradingSystem, str, uid, normalizeSheet, todayISO, round2,
} from '../modules/answerSheets.js';
import { ai, ui, statusMeta, initialsOf, avatarVars } from './asShared.js';

const num = v => fmtNum(v);
function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
function chartEmpty(title, sub) {
  return `<div class="as-chart-empty">${ai('chart')}<b>${esc(title)}</b><span>${esc(sub)}</span></div>`;
}

// ============================ Analytics ============================
export function analyticsPanelHTML(sheets, meta, filters) {
  const uniq = key => [...new Set(sheets.map(s => str(s[key]).trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  const classes = uniq('className'), subjects = uniq('subject'), exams = uniq('examName');
  const opt = (val, label, cur) => `<option value="${esc(val)}" ${cur === val ? 'selected' : ''}>${esc(label)}</option>`;
  return `
    <div class="as-analytics" id="as-analytics">
      <section class="as-card as-an-filters" aria-label="${esc(t('Analytics filters'))}">
        <div class="as-an-filter-grid">
          <label class="as-field as-an-search"><span>${esc(t('Search'))}</span>
            <input id="as-an-search" type="search" data-an-filter="q" value="${esc(filters.q || '')}" placeholder="${esc(t('Student, roll no, exam…'))}" autocomplete="off"></label>
          <label class="as-field"><span>${esc(t('Class'))}</span>
            <select data-an-filter="klass">${opt('', t('All classes'), filters.klass)}${classes.map(c => opt(c, c, filters.klass)).join('')}</select></label>
          <label class="as-field"><span>${esc(t('Subject'))}</span>
            <select data-an-filter="subject">${opt('', t('All subjects'), filters.subject)}${subjects.map(c => opt(c, c, filters.subject)).join('')}</select></label>
          <label class="as-field"><span>${esc(t('Exam'))}</span>
            <select data-an-filter="exam">${opt('', t('All exams'), filters.exam)}${exams.map(c => opt(c, c, filters.exam)).join('')}</select></label>
          <label class="as-field"><span>${esc(t('Result'))}</span>
            <select data-an-filter="status">
              ${opt('', t('All results'), filters.status)}${opt('evaluated', t('Evaluated'), filters.status)}
              ${opt('pass', t('Passed'), filters.status)}${opt('fail', t('Failed'), filters.status)}${opt('pending', t('Pending'), filters.status)}
            </select></label>
          <div class="as-an-filter-actions">
            <button class="as-btn sm ghost" type="button" data-as-act="reset-an-filters">${ui('refresh')}<span>${esc(t('Reset'))}</span></button>
            <button class="as-btn sm soft" type="button" data-as-act="export-workbook">${ai('download')}<span>${esc(t('Excel report'))}</span></button>
          </div>
        </div>
      </section>
      <div id="as-analytics-body">${analyticsBodyHTML(sheets, meta, filters)}</div>
    </div>`;
}

export function analyticsBodyHTML(sheets, meta, filters) {
  if (!sheets.length) {
    return `<div class="as-card"><div class="as-empty"><div class="as-empty-ico">${ai('chart')}</div><h2>${esc(t('No analytics yet'))}</h2><p>${esc(t('Create an answer sheet and enter marks to unlock class averages, pass rates and history charts.'))}</p><button class="as-btn primary" type="button" data-as-act="new-sheet">${ui('plus')}<span>${esc(t('New Sheet'))}</span></button></div></div>`;
  }
  const list = filteredSheets(sheets, meta, filters);
  const stats = computeStats(list, meta);
  const system = activeGradingSystem(meta);
  const evaluated = stats.pass + stats.fail;
  const pending = stats.pending;
  const pctOf = (v, d) => (d ? `${fmtNum((v / d) * 100)}%` : '—');
  const hi = stats.highest, lo = stats.lowest;
  const kpis = [
    { icon: 'sheet', cls: 'indigo', label: t('Sheets in View'), value: String(stats.total), sub: t('{0} in total', sheets.length) },
    { icon: 'check', cls: 'green', label: t('Evaluated'), value: String(evaluated), sub: pending ? t('{0} pending marks', pending) : t('All marks entered') },
    { icon: 'chart', cls: 'sky', label: t('Class Average'), value: evaluated ? `${fmtNum(stats.average)}%` : '—', sub: evaluated ? t('Across {0} evaluated sheets', evaluated) : t('No marks yet') },
    { icon: 'award', cls: 'violet', label: t('Pass Percentage'), value: evaluated ? `${fmtNum(stats.passPercentage)}%` : '—', sub: t('{0} passed · {1} failed', stats.pass, stats.fail) },
    { icon: 'trend', cls: 'coral', label: t('Highest'), value: hi ? `${fmtNum(hi.result.percentage)}%` : '—', sub: hi ? `${str(hi.sheet.studentName) || t('Untitled')}${hi.sheet.className ? ' · ' + hi.sheet.className : ''}` : t('No marks yet') },
    { icon: 'trend', cls: 'amber', label: t('Lowest'), value: lo ? `${fmtNum(lo.result.percentage)}%` : '—', sub: lo ? `${str(lo.sheet.studentName) || t('Untitled')}${lo.sheet.className ? ' · ' + lo.sheet.className : ''}` : t('No marks yet') },
  ];
  const kpiHTML = `<div class="as-an-kpis">${kpis.map(k => `
    <div class="as-an-kpi">
      <span class="as-kpi-ico ${k.cls}">${ai(k.icon)}</span>
      <div><em>${esc(k.label)}</em><b>${esc(k.value)}</b><small>${esc(k.sub)}</small></div>
    </div>`).join('')}</div>`;

  const banner = list.length ? '' : `<div class="as-an-banner">${ai('warn')}<span>${esc(t('No answer sheets match these filters. Try resetting or widening them.'))}</span><button class="as-btn sm soft" type="button" data-as-act="reset-an-filters">${esc(t('Reset filters'))}</button></div>`;

  // Trend chart
  const history = assessmentHistory(list, meta);
  let delta = '';
  if (history.length >= 2) {
    const d = round2(history.at(-1).average - history.at(-2).average);
    delta = `<span class="as-delta ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${fmtNum(Math.abs(d))} pp</span>`;
  }
  const trendCard = `
    <section class="as-card as-chart as-trend" aria-labelledby="as-trend-title">
      <div class="as-card-head"><div><h3 id="as-trend-title">${esc(t('Marks History'))}</h3><p>${esc(t('Average percentage for each exam & date.'))}</p></div>
        ${history.length ? `<div class="as-chart-head-chips"><span class="as-mini-stat">${esc(t('Latest'))} <b>${fmtNum(history.at(-1).average)}%</b></span>${delta}</div>` : ''}</div>
      ${trendChart(history)}
    </section>`;

  // Donut
  const passPct = evaluated ? (stats.pass / evaluated) * 100 : 0;
  const ringStyle = evaluated ? `background: conic-gradient(var(--as-good) 0 ${passPct.toFixed(1)}%, var(--as-bad) ${passPct.toFixed(1)}% 100%)` : 'background: var(--as-soft)';
  const donutCard = `
    <section class="as-card as-chart as-donut-card" aria-labelledby="as-donut-title">
      <div class="as-card-head"><div><h3 id="as-donut-title">${esc(t('Pass / Fail Split'))}</h3><p>${esc(t('Based on each sheet\'s pass marks.'))}</p></div></div>
      <div class="as-donut-wrap">
        <div class="as-donut" style="${ringStyle}"><div class="as-donut-center"><b>${evaluated ? `${fmtNum(stats.passPercentage)}%` : '—'}</b><span>${esc(t('pass rate'))}</span></div></div>
        <div class="as-legend">
          <div class="as-legend-row"><i style="background:var(--as-good)"></i><span>${esc(t('Passed'))}</span><b>${stats.pass}</b><small>${evaluated ? pctOf(stats.pass, evaluated) : '—'}</small></div>
          <div class="as-legend-row"><i style="background:var(--as-bad)"></i><span>${esc(t('Failed'))}</span><b>${stats.fail}</b><small>${evaluated ? pctOf(stats.fail, evaluated) : '—'}</small></div>
          <div class="as-legend-row"><i style="background:var(--as-warn)"></i><span>${esc(t('Pending'))}</span><b>${pending}</b><small>${esc(t('no marks yet'))}</small></div>
          <div class="as-legend-row"><i style="background:var(--border)"></i><span>${esc(t('Total sheets'))}</span><b>${stats.total}</b><small>${esc(t('in view'))}</small></div>
        </div>
      </div>
      ${pending ? `<p class="as-chart-note">${esc(t('Pass rate is calculated from evaluated sheets only; {0} pending sheet(s) are excluded.', pending))}</p>` : ''}
    </section>`;

  // Grade distribution
  const evaluatedEntries = stats.entries.filter(e => !e.result.pending);
  const bands = [...system.bands].sort((a, b) => b.min - a.min);
  const gradeCounts = bands.map(b => ({ ...b, count: evaluatedEntries.filter(e => gradeFor(e.result.percentage, system).label === b.label).length }));
  const gMax = Math.max(1, ...gradeCounts.map(b => b.count));
  const gradeRows = gradeCounts.map(b => `
    <div class="as-hbar-row">
      <span class="as-hbar-label"><i style="background:${esc(b.color)}"></i>${esc(b.label)}</span>
      <span class="as-hbar-track"><i style="width:${b.count ? Math.max(3, (b.count / gMax) * 100) : 0}%;background:${esc(b.color)}"></i></span>
      <b>${b.count}</b>
    </div>`).join('');
  const gradeCard = `
    <section class="as-card as-chart" aria-labelledby="as-grade-title">
      <div class="as-card-head"><div><h3 id="as-grade-title">${esc(t('Grade Distribution'))}</h3><p>${esc(t('{0} · each evaluated sheet mapped to its band.', system.name))}</p></div></div>
      ${evaluatedEntries.length ? `<div class="as-hbars">${gradeRows}</div>` : chartEmpty(t('No grades yet'), t('Enter marks to see how students spread across grade bands.'))}
    </section>`;

  // Score buckets
  const bucketLabels = ['0–9', '10–19', '20–29', '30–39', '40–49', '50–59', '60–69', '70–79', '80–89', '90–100'];
  const buckets = new Array(10).fill(0);
  evaluatedEntries.forEach(e => { buckets[Math.min(9, Math.max(0, Math.floor(e.result.percentage / 10)))]++; });
  const bMax = Math.max(1, ...buckets);
  const histCols = buckets.map((c, i) => {
    const h = c ? Math.max(6, Math.round((c / bMax) * 86)) : 2;
    return `<div class="as-hist-col" title="${esc(`${bucketLabels[i]}% — ${c} sheet${c === 1 ? '' : 's'}`)}">
      <span class="as-hist-count ${c ? '' : 'zero'}">${c}</span>
      <i class="as-hist-bar ${c ? '' : 'zero'}" style="height:${h}px"></i>
      <span class="as-hist-label">${esc(bucketLabels[i].split('–')[0])}</span>
    </div>`;
  }).join('');
  const bucketCard = `
    <section class="as-card as-chart" aria-labelledby="as-hist-title">
      <div class="as-card-head"><div><h3 id="as-hist-title">${esc(t('Score Buckets'))}</h3><p>${esc(t('Number of evaluated sheets in each 10% band.'))}</p></div></div>
      ${evaluatedEntries.length ? `<div class="as-hist" role="img" aria-label="${esc(t('Score distribution histogram'))}">${histCols}</div><div class="as-hist-axis"><span>0%</span><span>${esc(t('Score percentage'))}</span><span>100%</span></div>` : chartEmpty(t('No scores yet'), t('Enter marks to see the score distribution.'))}
    </section>`;

  // Summary tables
  const classRows = summarizeBy(list, meta, 'className');
  const subjectRows = summarizeBy(list, meta, 'subject');
  const summaryTable = (title, sub, rows, iconName) => `
    <section class="as-card as-chart" aria-labelledby="as-sum-${esc(iconName)}">
      <div class="as-card-head"><div><h3 id="as-sum-${esc(iconName)}">${esc(title)}</h3><p>${esc(sub)}</p></div></div>
      ${rows.length ? `<div class="as-table-wrap"><table class="as-table">
        <thead><tr><th>${esc(t('Class'))}</th><th class="num">${esc(t('Students'))}</th><th class="num">${esc(t('Passed'))}</th><th class="num">${esc(t('Failed'))}</th><th class="num">${esc(t('Pass %'))}</th><th class="num">${esc(t('Average %'))}</th><th class="num">${esc(t('Highest %'))}</th><th class="num">${esc(t('Lowest %'))}</th></tr></thead>
        <tbody>${rows.map(r => `<tr>
          <td><b>${esc(r.name)}</b></td><td class="num">${r.count}</td><td class="num as-txt-good">${r.pass}</td><td class="num as-txt-bad">${r.fail}</td>
          <td class="num">${fmtNum(r.passPercentage)}%</td><td class="num"><b>${fmtNum(r.average)}%</b></td><td class="num">${fmtNum(r.highest)}%</td><td class="num">${fmtNum(r.lowest)}%</td>
        </tr>`).join('')}</tbody></table></div>`
        : chartEmpty(t('No evaluated sheets'), t('Marks entered on sheets will roll up here.'))}
    </section>`;
  const classTable = summaryTable(t('Class-wise Summary'), t('How each class is performing across evaluated sheets.'), classRows, 'class');
  // Subject table header's first column should read Subject, not Class; patch the header label.
  const subjectTable = summaryTable(t('Subject-wise Summary'), t('Compare averages and pass rates across subjects.'), subjectRows, 'subject')
    .replace(`<th>${esc(t('Class'))}</th>`, `<th>${esc(t('Subject'))}</th>`);

  // Top performers
  const top = [...evaluatedEntries].sort((a, b) => b.result.percentage - a.result.percentage || str(a.sheet.studentName).localeCompare(str(b.sheet.studentName))).slice(0, 5);
  const topCard = `
    <section class="as-card as-chart as-top" aria-labelledby="as-top-title">
      <div class="as-card-head"><div><h3 id="as-top-title">${esc(t('Top Performers'))}</h3><p>${esc(t('Highest percentages in the current view.'))}</p></div><span class="as-card-tag">${ai('award')} ${esc(t('Top 5'))}</span></div>
      ${top.length ? `<div class="as-top-list">${top.map((e, i) => {
        const name = str(e.sheet.studentName).trim() || t('Untitled');
        const metaBits = [[e.sheet.className, e.sheet.section].filter(Boolean).join(' / '), e.sheet.subject, e.sheet.examName].filter(Boolean).join(' · ') || t('Details not set');
        const color = e.result.gradeColor || '#6366f1';
        return `<div class="as-top-row">
          <span class="as-rank r${i + 1}">${i + 1}</span>
          <span class="as-avatar sm" style="${avatarVars(name)}">${esc(initialsOf(name, 'S'))}</span>
          <span class="as-top-info"><b>${esc(name)}</b><small>${esc(metaBits)}</small></span>
          <span class="as-top-score"><b>${fmtNum(e.result.percentage)}%</b><small>${fmtNum(e.result.obtained)}/${fmtNum(e.result.fullMarks)}</small></span>
          <span class="as-grade-pill" style="color:${esc(color)};background:color-mix(in srgb, ${esc(color)} 14%, transparent);border-color:color-mix(in srgb, ${esc(color)} 32%, transparent)">${esc(e.result.gradeLabel)}</span>
        </div>`;
      }).join('')}</div>` : chartEmpty(t('No performers yet'), t('Evaluated sheets will be ranked here.'))}
    </section>`;

  // All sheets table (capped for performance)
  const shown = stats.entries.slice(0, 100);
  const sheetRows = shown.map(e => {
    const s = e.sheet, r = e.result;
    const name = str(s.studentName).trim() || t('Untitled');
    return `<tr>
      <td><button class="as-linkbtn" type="button" data-as-act="open-sheet" data-id="${esc(s.id)}">${esc(name)}</button></td>
      <td>${esc([s.className, s.section].filter(Boolean).join(' / ') || '—')}</td>
      <td>${esc(s.subject || '—')}</td>
      <td>${esc(s.examName || '—')}</td>
      <td class="num">${r.pending ? '—' : `${fmtNum(r.obtained)}/${fmtNum(r.fullMarks)}`}</td>
      <td class="num"><b>${r.pending ? '—' : fmtNum(r.percentage) + '%'}</b></td>
      <td>${esc(r.gradeLabel)}</td>
      <td><span class="as-badge ${statusMeta(r.status).tone}">${statusMeta(r.status).label}</span></td>
    </tr>`;
  }).join('');
  const allSheetsCard = `
    <section class="as-card as-chart" aria-labelledby="as-all-title">
      <div class="as-card-head"><div><h3 id="as-all-title">${esc(t('All Sheets in View'))}</h3><p>${esc(t('{0} sheet(s) match the current filters.', list.length))}${list.length > 100 ? ` ${esc(t('Showing the first 100 — refine filters to narrow down.'))}` : ''}</p></div></div>
      ${list.length ? `<div class="as-table-wrap"><table class="as-table">
        <thead><tr><th>${esc(t('Student'))}</th><th>${esc(t('Class'))}</th><th>${esc(t('Subject'))}</th><th>${esc(t('Exam'))}</th><th class="num">${esc(t('Marks'))}</th><th class="num">${esc(t('Percent'))}</th><th>${esc(t('Grade'))}</th><th>${esc(t('Result'))}</th></tr></thead>
        <tbody>${sheetRows}</tbody></table></div>` : chartEmpty(t('No sheets match'), t('Adjust or reset the filters above.'))}
    </section>`;

  return `${kpiHTML}${banner}
    <div class="as-an-charts">
      ${trendCard}${donutCard}${gradeCard}${bucketCard}
    </div>
    <div class="as-an-summary-grid">${classTable}${subjectTable}</div>
    <div class="as-an-bottom-grid">${topCard}
      <section class="as-card as-chart as-highlights" aria-labelledby="as-hl-title">
        <div class="as-card-head"><div><h3 id="as-hl-title">${esc(t('Insights'))}</h3><p>${esc(t('Quick takeaways from this view.'))}</p></div></div>
        <div class="as-insights">
          <div class="as-insight"><span class="as-kpi-ico green">${ai('award')}</span><div><b>${hi ? `${esc(str(hi.sheet.studentName) || t('Untitled'))} leads with ${fmtNum(hi.result.percentage)}%` : esc(t('No leader yet'))}</b><small>${hi ? `${esc(hi.result.gradeLabel)} in ${esc(hi.sheet.subject || hi.sheet.examName || t('current view'))}` : esc(t('Evaluate a sheet to see the top score.'))}</small></div></div>
          <div class="as-insight"><span class="as-kpi-ico sky">${ai('chart')}</span><div><b>${evaluated ? esc(t('Class average is {0}%', fmtNum(stats.average))) : esc(t('Average awaiting marks'))}</b><small>${evaluated ? esc(t('{0} of {1} sheets evaluated', evaluated, stats.total)) : esc(t('Enter obtained marks to calculate.'))}</small></div></div>
          <div class="as-insight"><span class="as-kpi-ico amber">${ai('warn')}</span><div><b>${lo ? esc(t('Lowest score: {0}%', fmtNum(lo.result.percentage))) : esc(t('No low scores yet'))}</b><small>${lo ? esc(`${str(lo.sheet.studentName) || t('Untitled')} — consider a focused revision plan.`) : esc(t('Scores will appear here once evaluated.'))}</small></div></div>
        </div>
      </section>
    </div>
    ${allSheetsCard}`;
}

function trendChart(history) {
  if (!history.length) return chartEmpty(t('No evaluated marks yet'), t('Enter marks on a sheet to start the assessment trend.'));
  const W = 640, H = 236, L = 38, R = 18, T = 22, B = 48;
  const pw = W - L - R, ph = H - T - B, base = T + ph;
  const n = history.length;
  const px = i => (n === 1 ? L + pw / 2 : L + (i / (n - 1)) * pw);
  const py = v => T + (1 - Math.max(0, Math.min(100, v)) / 100) * ph;
  let grid = '';
  [0, 25, 50, 75, 100].forEach(v => {
    const y = py(v);
    grid += `<line x1="${L}" y1="${y}" x2="${W - R}" y2="${y}" stroke="var(--border)" stroke-dasharray="${v === 0 ? '' : '3 5'}" stroke-width="1"/>`;
    grid += `<text x="${L - 8}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="var(--as-muted)">${v}</text>`;
  });
  const pts = history.map((h, i) => `${px(i).toFixed(1)},${py(h.average).toFixed(1)}`);
  const area = n > 1 ? `M ${px(0).toFixed(1)} ${base} L ${pts.join(' L ')} L ${px(n - 1).toFixed(1)} ${base} Z` : '';
  let dots = '', labels = '';
  const step = n > 8 ? Math.ceil(n / 8) : 1;
  history.forEach((h, i) => {
    const x = px(i), y = py(h.average);
    const tip = `${h.label}${h.date ? ' · ' + formatDate(h.date) : ''} — ${fmtNum(h.average)}% avg (${h.count} sheet${h.count === 1 ? '' : 's'})`;
    dots += `<g><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="var(--as-card-bg)" stroke="#818cf8" stroke-width="2.5"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12" fill="transparent"><title>${esc(tip)}</title></circle>${n <= 8 ? `<text x="${x.toFixed(1)}" y="${(y - 11).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="var(--text)">${fmtNum(h.average)}%</text>` : ''}</g>`;
    if (i % step === 0 || i === n - 1) {
      const short = h.label.length > 12 ? h.label.slice(0, 11) + '…' : h.label;
      labels += `<text x="${x.toFixed(1)}" y="${base + 18}" text-anchor="middle" font-size="10" fill="var(--as-muted)">${esc(short)}</text>`;
      if (h.date) labels += `<text x="${x.toFixed(1)}" y="${base + 32}" text-anchor="middle" font-size="9" fill="var(--as-muted)">${esc(formatDate(h.date))}</text>`;
    }
  });
  return `<svg class="as-trend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('Assessment average trend'))}" preserveAspectRatio="xMidYMid meet">
    <defs><linearGradient id="asTrendFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#818cf8" stop-opacity=".38"/><stop offset="100%" stop-color="#818cf8" stop-opacity="0"/></linearGradient></defs>
    ${grid}
    ${area ? `<path d="${area}" fill="url(#asTrendFill)"/>` : ''}
    ${n > 1 ? `<polyline points="${pts.join(' ')}" fill="none" stroke="#818cf8" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` : `<line x1="${L}" y1="${py(history[0].average)}" x2="${W - R}" y2="${py(history[0].average)}" stroke="#818cf8" stroke-width="2" stroke-dasharray="4 5" opacity=".5"/>`}
    ${dots}${labels}
  </svg>`;
}

// ============================ Settings ============================
export function settingsHTML(sheets, meta) {
  const profile = meta.profile || {};
  const school = str(profile.schoolName).trim();
  const teacher = str(profile.teacherName).trim();
  const logo = str(profile.logo);
  const systems = meta.grading.systems;
  const activeId = meta.grading.activeId;
  const active = systems.find(s => s.id === activeId) || systems[0];
  const qCount = sheets.reduce((a, s) => a + (s.questions?.length || 0), 0);
  const size = fmtBytes((JSON.stringify(sheets).length + JSON.stringify(meta).length) * 2);
  const sysRows = systems.map(sys => `
    <div class="as-gsys ${sys.id === active?.id ? 'on' : ''}">
      <div class="as-gsys-head">
        <div class="as-gsys-title"><b>${esc(sys.name)}</b>${sys.id === active?.id ? `<span class="as-on-tag">${esc(t('ACTIVE'))}</span>` : ''}<small>${esc(t('{0} bands', sys.bands.length))}</small></div>
        <div class="as-gsys-acts">
          <button class="as-iconbtn" type="button" data-as-act="select-system" data-id="${esc(sys.id)}" title="${esc(t('Set active'))}" aria-label="${esc(t('Set active'))}" ${sys.id === active?.id ? 'disabled' : ''}>${ui('check')}</button>
          <button class="as-iconbtn" type="button" data-as-act="edit-system" data-id="${esc(sys.id)}" title="${esc(t('Edit system'))}" aria-label="${esc(t('Edit system'))}">${ai('edit')}</button>
          <button class="as-iconbtn" type="button" data-as-act="dup-system" data-id="${esc(sys.id)}" title="${esc(t('Duplicate system'))}" aria-label="${esc(t('Duplicate system'))}">${ai('copy')}</button>
          ${systems.length > 1 ? `<button class="as-iconbtn danger" type="button" data-as-act="del-system" data-id="${esc(sys.id)}" title="${esc(t('Delete system'))}" aria-label="${esc(t('Delete system'))}">${ai('trash')}</button>` : ''}
        </div>
      </div>
      <div class="as-bandchips">${sys.bands.map(b => `<span class="as-bandchip"><i style="background:${esc(b.color)}"></i>${esc(b.label)}<em>${fmtNum(b.min)}%+</em>${b.gpa ? `<small>${esc(b.gpa)}</small>` : ''}</span>`).join('')}</div>
    </div>`).join('');

  return `
    <div class="as-settings">
      <section class="as-card" aria-labelledby="as-set-profile">
        <div class="as-card-head"><div><h3 id="as-set-profile">${esc(t('School & Teacher Profile'))}</h3><p>${esc(t('Appears on printed sheets, PDFs and exports.'))}</p></div><span class="as-card-tag">${ai('edit')} ${esc(t('Profile'))}</span></div>
        <div class="as-prof">
          <div class="as-prof-logo" id="as-prof-logo">${logo ? `<img src="${esc(logo)}" alt="${esc(t('School logo'))}">` : esc(initialsOf(school, 'SC'))}</div>
          <div class="as-prof-txt"><b id="as-prof-school">${esc(school || t('Your School Name'))}</b><span id="as-prof-teacher">${esc(teacher || t('Teacher name'))}</span><small>${esc(t('Student Answer Sheet · header preview'))}</small></div>
        </div>
        <div class="as-field-grid2">
          <label class="as-field"><span>${esc(t('School Name'))}</span><input id="as-meta-school" data-meta-field="profile.schoolName" type="text" value="${esc(profile.schoolName || '')}" placeholder="${esc(t('e.g. Shree Saraswati Secondary School'))}" maxlength="160" autocomplete="off"></label>
          <label class="as-field"><span>${esc(t('Teacher Name'))}</span><input id="as-meta-teacher" data-meta-field="profile.teacherName" type="text" value="${esc(profile.teacherName || '')}" placeholder="${esc(t('e.g. Mrs. Sita Karki'))}" maxlength="100" autocomplete="off"></label>
        </div>
        <div class="as-btnrow">
          <input type="file" id="as-logo-file" accept="image/png,image/jpeg,image/webp,image/gif,image/*" hidden>
          <button class="as-btn sm" type="button" data-as-act="pick-logo">${ai('upload')}<span>${logo ? t('Replace logo') : t('Upload logo')}</span></button>
          ${logo ? `<button class="as-btn sm ghost danger-text" type="button" data-as-act="remove-logo">${ai('trash')}<span>${esc(t('Remove logo'))}</span></button>` : ''}
          <span class="as-small-note">${esc(t('PNG / JPG · auto-resized to 256px · stays on this device'))}</span>
        </div>
      </section>

      <section class="as-card" aria-labelledby="as-set-grading">
        <div class="as-card-head"><div><h3 id="as-set-grading">${esc(t('Grading Systems'))}</h3><p>${esc(t('Choose the active scale. Every sheet updates instantly.'))}</p></div><span class="as-card-tag">${ai('award')} ${esc(t('Grades'))}</span></div>
        <div class="as-gsys-list">
          <label class="as-field"><span>${esc(t('Active grading system'))}</span>
            <select data-as-act="grading-active" id="as-grading-active">${systems.map(s => `<option value="${esc(s.id)}" ${s.id === activeId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
          ${sysRows}
        </div>
        <div class="as-btnrow mt-12">
          <button class="as-btn sm soft" type="button" data-as-act="new-system">${ui('plus')}<span>${esc(t('New Grading System'))}</span></button>
          <span class="as-small-note">${esc(t('Bands are matched from highest minimum percentage down.'))}</span>
        </div>
      </section>

      <section class="as-card" aria-labelledby="as-set-backup">
        <div class="as-card-head"><div><h3 id="as-set-backup">${esc(t('Backup & Restore'))}</h3><p>${esc(t('Move every sheet, grade setting and the school profile between devices.'))}</p></div><span class="as-card-tag">${ai('shield')} ${esc(t('Portable'))}</span></div>
        <div class="as-backup-grid">
          <button class="as-btn" type="button" data-as-act="export-json">${ai('download')}<span><b>${esc(t('JSON Backup'))}</b><small>${esc(t('Everything (sheets + settings)'))}</small></span></button>
          <button class="as-btn" type="button" data-as-act="export-all-xlsx">${ai('download')}<span><b>${esc(t('Excel Workbook'))}</b><small>${esc(t('.xlsx with summaries'))}</small></span></button>
          <button class="as-btn" type="button" data-as-act="export-all-csv">${ai('csv')}<span><b>${esc(t('CSV Spreadsheet'))}</b><small>${esc(t('Flat table of all sheets'))}</small></span></button>
        </div>
        <div class="as-restore-box">
          <div><b>${esc(t('Restore from a backup'))}</b><p>${esc(t('Open a JSON backup or CSV export — you will preview it before anything changes.'))}</p></div>
          <input type="file" id="as-restore-file" accept=".json,.csv,application/json,text/csv" hidden>
          <button class="as-btn sm" type="button" data-as-act="pick-restore">${ai('upload')}<span>${esc(t('Choose file'))}</span></button>
        </div>
      </section>

      <section class="as-card" aria-labelledby="as-set-data">
        <div class="as-card-head"><div><h3 id="as-set-data">${esc(t('Storage & Data'))}</h3><p>${esc(t('Everything lives on this device — no account, no cloud, works offline.'))}</p></div><span class="as-card-tag">${ai('shield')} ${esc(t('Private'))}</span></div>
        <div class="as-data-stats">
          <span class="as-dstat"><b>${sheets.length}</b><small>${esc(t('answer sheets'))}</small></span>
          <span class="as-dstat"><b>${qCount}</b><small>${esc(t('question rows'))}</small></span>
          <span class="as-dstat"><b>${size}</b><small>${esc(t('stored data'))}</small></span>
          <span class="as-dstat"><b>${esc(t('Local'))}</b><small>IndexedDB + localStorage journal</small></span>
        </div>
        <div class="as-btnrow">
          <button class="as-btn sm soft" type="button" data-as-act="load-sample">${ai('spark')}<span>${esc(t('Add sample sheets'))}</span></button>
          <button class="as-btn sm ghost" type="button" data-as-act="reset-grading">${ai('refresh')}<span>${esc(t('Reset grading to defaults'))}</span></button>
        </div>
        <p class="as-small-note mt-8">${esc(t('“Add sample sheets” appends demo students so you can explore analytics — your own sheets stay untouched.'))}</p>
        <div class="as-danger-box">
          <div><b>${esc(t('Delete all answer sheets'))}</b><p>${esc(t('Removes every sheet on this device. Download a JSON backup first if you may need them again.'))}</p></div>
          <button class="as-btn sm danger" type="button" data-as-act="delete-all">${ai('trash')}<span>${esc(t('Delete all'))}</span></button>
        </div>
      </section>

      <section class="as-card as-about" aria-labelledby="as-set-about">
        <div class="as-card-head"><div><h3 id="as-set-about">${esc(t('Built for offline classrooms'))}</h3><p>${esc(t('No internet, no libraries, no accounts — just fast local tools.'))}</p></div><span class="as-card-tag">${ai('shield')} ${esc(t('100% offline'))}</span></div>
        <ul class="as-about-list">
          <li>${ui('check')}<span>${esc(t('Marks, totals, percentage, grade and pass/fail recalculate as you type.'))}</span></li>
          <li>${ui('check')}<span>${esc(t('Autosave to IndexedDB with a synchronous recovery journal — a reload never loses your place.'))}</span></li>
          <li>${ui('check')}<span>${esc(t('PDF, Excel (.xlsx) and print layouts are generated entirely on this device.'))}</span></li>
          <li>${ui('check')}<span>${esc(t('Undo / redo, duplicate sheets, keyboard-first entry and full backup / restore.'))}</span></li>
        </ul>
        <button class="as-btn sm ghost" type="button" data-as-act="shortcuts">${ai('keyboard')}<span>${esc(t('View keyboard shortcuts'))}</span></button>
      </section>
    </div>`;
}

// ============================ Modals ============================
export function modalShellHTML({ title, sub = '', body = '', actions = '', wide = false, iconName = 'sheet' }) {
  return `
    <div class="as-modal-back" data-modal-back>
      <div class="as-modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="as-modal-head">
          <span class="as-modal-ico">${ai(iconName)}</span>
          <div class="as-modal-titles"><h3>${esc(title)}</h3>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
          <button class="as-iconbtn as-modal-x" type="button" data-as-modal-act="cancel" aria-label="${esc(t('Close'))}">${ui('close')}</button>
        </div>
        <div class="as-modal-body">${body}</div>
        ${actions ? `<div class="as-modal-actions">${actions}</div>` : ''}
      </div>
    </div>`;
}

export function shortcutsModalHTML() {
  const rows = [
    [['Enter'], t('In question fields: move to the next mark field or add a fresh question row')],
    [['Ctrl', 'Enter'], t('Add a new question row from anywhere in the editor')],
    [['Ctrl', 'Z'], t('Undo the last change on this sheet')],
    [['Ctrl', 'Shift', 'Z'], t('Redo (Ctrl + Y also works)')],
    [['Ctrl', 'S'], t('Save right now — changes also autosave as you type')],
    [['Ctrl', 'P'], t('Print the active answer sheet (A4, print-ready layout)')],
    [['Alt', 'N'], t('New sheet for the next student (reuses this exam setup)')],
    [['Alt', 'D'], t('Duplicate the current sheet')],
    [['/'], t('Focus the sheet search box (when not typing in a field)')],
    [['?'], t('Open this shortcut list')],
  ];
  return modalShellHTML({
    title: t('Keyboard Shortcuts'), sub: t('Work faster with the keyboard — everything is optional.'),
    iconName: 'keyboard', wide: true,
    body: `<div class="as-kbd-list">${rows.map(([keys, desc]) => `<div class="as-kbd-row"><span>${esc(desc)}</span><span class="as-kbd-keys">${keys.map(k => `<kbd>${esc(k)}</kbd>`).join('')}</span></div>`).join('')}</div>
      <p class="as-small-note mt-8">${esc(t('On macOS use ⌘ instead of Ctrl. Shortcuts are ignored while a text field needs normal typing, except Enter / undo inside the sheet editor.'))}</p>`,
    actions: `<button class="as-btn primary" type="button" data-as-modal-act="cancel">${esc(t('Got it'))}</button>`,
  });
}

export function confirmModalHTML({ title, message, confirmText = 'Confirm', cancelText = 'Cancel', tone = 'primary', iconName = 'warn' }) {
  return modalShellHTML({
    title, iconName, body: `<p class="as-modal-text">${esc(message)}</p>`,
    actions: `<button class="as-btn ghost" type="button" data-as-modal-act="cancel">${esc(cancelText)}</button>
      <button class="as-btn ${tone === 'danger' ? 'danger' : 'primary'}" type="button" data-as-modal-act="confirm">${esc(confirmText)}</button>`,
  });
}

export function restoreModalHTML(parsed, fileName) {
  const n = parsed.sheets.length;
  const metaNote = parsed.metaWasPresent ? t('The backup also includes school profile and grading settings.') : t('No settings in this file — your current profile and grading systems are kept.');
  return modalShellHTML({
    title: t('Restore Backup'), sub: fileName ? t('File: {0}', fileName) : '', iconName: 'upload', wide: true,
    body: `
      <div class="as-restore-summary">
        <span class="as-kpi-ico indigo">${ai('sheet')}</span>
        <div><b>${esc(t('{0} answer sheet(s) found', n))}</b><small>${esc(metaNote)}</small></div>
      </div>
      <div class="as-radio-list">
        <label class="as-radio-card"><input type="radio" name="as-restore-mode" value="merge" checked>
          <span><b>${esc(t('Merge with my sheets'))}</b><small>${esc(t('Imported sheets are added; sheets with the same ID are updated. Your other sheets and profile stay as they are. Grading systems from the backup are added only when missing.'))}</small></span></label>
        <label class="as-radio-card"><input type="radio" name="as-restore-mode" value="replace">
          <span><b>${esc(t('Replace everything'))}</b><small>${esc(t('Every current sheet is replaced by this backup. Settings are restored too when present in the file. This cannot be undone.'))}</small></span></label>
      </div>`,
    actions: `<button class="as-btn ghost" type="button" data-as-modal-act="cancel">${esc(t('Cancel'))}</button>
      <button class="as-btn primary" type="button" data-as-modal-act="restore">${esc(t('Restore'))}</button>`,
  });
}

export function bandRowHTML(band = {}) {
  const b = { label: band.label || '', min: band.min ?? 0, gpa: band.gpa || '', color: band.color || '#6366f1' };
  return `
    <div class="as-bandrow" data-bandrow>
      <input type="color" class="as-band-color" value="${esc(/^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#6366f1')}" aria-label="${esc(t('Band colour'))}">
      <input type="text" class="as-input as-band-label" value="${esc(b.label)}" placeholder="${esc(t('Label (e.g. A+)'))}" maxlength="32" aria-label="${esc(t('Band label'))}">
      <label class="as-band-minwrap"><span>${esc(t('Min %'))}</span><input type="text" inputmode="decimal" class="as-input as-band-min" value="${esc(b.min)}" aria-label="${esc(t('Minimum percentage'))}"></label>
      <label class="as-band-minwrap"><span>${esc(t('GPA / remark'))}</span><input type="text" class="as-input as-band-gpa" value="${esc(b.gpa)}" placeholder="${esc(t('optional'))}" maxlength="10" aria-label="${esc(t('GPA or remark'))}"></label>
      <button class="as-iconbtn danger as-band-del" type="button" data-as-modal-act="remove-band" title="${esc(t('Remove band'))}" aria-label="${esc(t('Remove band'))}">${ai('trash')}</button>
    </div>`;
}

export function gradingModalHTML(system) {
  const isNew = !system?.id;
  const title = isNew ? t('New Grading System') : t('Edit Grading System');
  const bands = (system?.bands || [{ label: 'A', min: 80, gpa: '4.0', color: '#16a34a' }, { label: 'B', min: 60, gpa: '3.0', color: '#0ea5e9' }, { label: 'C', min: 40, gpa: '2.0', color: '#f59e0b' }, { label: 'F', min: 0, gpa: '0.0', color: '#ef4444' }]);
  return modalShellHTML({
    title, sub: t('Bands apply from the highest minimum percentage downwards.'), iconName: 'award', wide: true,
    body: `
      <label class="as-field"><span>${esc(t('System name'))}</span><input class="as-input" id="as-gsys-name" type="text" value="${esc(system?.name || '')}" placeholder="${esc(t('e.g. School Grade Scale'))}" maxlength="60" autocomplete="off"></label>
      <div class="as-band-head"><span>${esc(t('Bands'))}</span><button class="as-btn sm soft" type="button" data-as-modal-act="add-band">${ui('plus')}<span>${esc(t('Add band'))}</span></button></div>
      <div class="as-bandrows" id="as-band-rows">${bands.map(bandRowHTML).join('')}</div>
      <p class="as-small-note">${esc(t('The lowest band should usually have a minimum of 0 so every score maps to a grade. Empty labels are auto-named.'))}</p>`,
    actions: `<button class="as-btn ghost" type="button" data-as-modal-act="cancel">${esc(t('Cancel'))}</button>
      <button class="as-btn primary" type="button" data-as-modal-act="save-system">${esc(t('Save system'))}</button>`,
  });
}

// ============================ Sample data ============================
export function buildSampleSheets(meta) {
  const now = Date.now();
  const teacher = str(meta?.profile?.teacherName).trim() || 'Mrs. Sita Karki';
  const dateAgo = days => { const d = new Date(); d.setDate(d.getDate() - days); return todayISO(d); };
  const students = [
    ['Aarav Sharma', '01', '10', 'A'], ['Sita Gurung', '02', '10', 'A'], ['Bibek Thapa', '03', '10', 'A'], ['Kiran Rai', '04', '10', 'A'],
    ['Anisha Karki', '05', '9', 'B'], ['Roshan Adhikari', '06', '9', 'B'], ['Puja Shrestha', '07', '9', 'B'], ['Manisha Tamang', '08', '9', 'B'],
  ];
  const remarks = [
    'Excellent grasp of concepts — keep it up!', 'Consistent effort. Practise word problems a little more.',
    'Good progress. Revise formulas before the next test.', 'Outstanding performance. A pleasure to teach!',
    'Strong improvement this term — well done!', 'Needs regular practice at home. Let us work together.',
    'Steady and reliable work. Keep asking questions.', 'Building confidence step by step. More practice will help.',
  ];
  const exams = [
    { name: 'Unit Test', subject: 'Mathematics', days: 28, max: [10, 15, 25], pass: '20', marks: [[9, 13.5, 22], [8, 12, 20], [6, 10, 15], [9.5, 14, 24], [9, 14, 23], [4, 7, 11], [7, 11, 18], [6, 10, 16]] },
    { name: 'First Term', subject: 'Science', days: 14, max: [20, 30, 50], pass: '35', marks: [[18, 27, 46], [15, 24, 38], [12, 19, 30], [18.5, 28, 47], [19, 28, 48], [8, 13, 22], [14, 22, 35], [11, 18, 29]] },
    { name: 'Second Term', subject: 'Mathematics', days: 4, max: [20, 30, 50], pass: '35', marks: [[19, 28, 47], [16, 25, 41], [13, 20, 33], [17, 26, 42], [18, 27, 45], [9, 15, 25], [15, 23, 37], [null, null, null]] },
  ];
  const out = [];
  let step = 0;
  for (const ex of exams) {
    const date = dateAgo(ex.days);
    students.forEach(([studentName, rollNo, className, section], i) => {
      const got = ex.marks[i] || [];
      const questions = ex.max.map((mx, qi) => ({
        id: uid('q'), maxMarks: String(mx),
        obtained: got[qi] === null || got[qi] === undefined ? '' : String(got[qi]),
      }));
      const stamp = now - (exams.length * 8 - step) * 3600000;
      step++;
      out.push(normalizeSheet({
        id: uid('s'), studentName, rollNo, className, section, subject: ex.subject,
        examName: ex.name, date, passMarks: ex.pass, remarks: remarks[i], teacherName: teacher,
        questions, createdAt: stamp, updatedAt: stamp,
      }));
    });
  }
  return out;
}
