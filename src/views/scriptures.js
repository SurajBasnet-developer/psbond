// 🕉️ Hindu Books — free scripture reader. Everything bundled & offline.
import { icon, esc, toast, openModal, haptic } from '../ui/dom.js';
import { SCRIPTURES, SCRIPTURE_CATS, DAILY_WISDOM } from '../data/scriptures.js';
import { get, set, dayKey } from '../modules/storage.js';
import {
  createSpeaker, speechSupported, voiceLabel,
} from '../modules/recitation.js';
import { t } from '../i18n.js';

let category = 'All';
let query = '';
let savedOnly = false;

const savedIds = () => get('scripSaved', []);
const readMap = () => get('scripRead', {});
const nLines = b => b.sections.reduce((a, s) => a + s.lines.length, 0);
const nRead = (b, map) => (map[b.id] || []).length;
const nSec = b => b.sections.length;

// deterministic pick for “shloka of the day”
function dailyPick() {
  const key = dayKey();
  const h = [...key].reduce((a, c) => a + c.charCodeAt(0) * 31, 0);
  return DAILY_WISDOM[h % DAILY_WISDOM.length];
}

export function render(view) {
  const saved = savedIds();

  view.innerHTML = `
    <div class="header"><div class="brand">${icon('lotus')} ${esc(t('Hindu Books'))}</div></div>
    <div class="hero" style="padding:18px">
      <h1 style="font-size:21px">🕉️ Read the shastras, free</h1>
      <p>${esc(t('Gita, Hanuman Chalisa, stotras, Vedas, Upanishads & purana stories — bundled inside the app, no cost, works offline, forever.'))}</p>
      <div class="row mt-14" style="gap:8px;flex-wrap:wrap">
        <span class="book-pill">${SCRIPTURES.reduce((a, b) => a + nSec(b), 0)} sections</span>
        <span class="book-pill">${SCRIPTURES.reduce((a, b) => a + nLines(b), 0)} verses & readings</span>
        <span class="book-pill">🔊 listen aloud · offline</span>
        <span class="book-pill">offline · free</span>
      </div>
    </div>

    <div class="card tap mt-14" id="daily-shloka" style="border-color:rgba(250,200,80,.45)">
      <div class="row between">
        <div class="card-title">${esc(t('Shloka of the day'))}</div>
        <div style="font-size:22px">🪔</div>
      </div>
      ${shlokaOfDayHTML()}
      <div class="row between mt-8" style="gap:10px">
        <div class="small muted">${esc(t('A new verse is picked for today — tap to open its source book.'))}</div>
        <button class="book-listen" id="daily-listen" type="button">${icon('play')} <span>${esc(t('Listen'))}</span></button>
      </div>
    </div>

    <div class="field mt-14" style="margin-bottom:0">
      <input id="scrip-search" type="search" placeholder="${esc(t('Search mantras, chapters, ideas…'))}" autocomplete="off" value="${esc(query)}">
    </div>
    <div class="chips mt-8" id="scrip-cats">
      ${SCRIPTURE_CATS.map(c => `<button class="chip ${c === category ? 'on' : ''}" data-cat="${c}">${c === 'Mantra' ? 'Mantra' : esc(c)}</button>`).join('')}
      <button class="chip ${savedOnly ? 'on' : ''}" id="scrip-saved-filter">🔖 ${esc(t('Saved'))} (${saved.length})</button>
    </div>
    <div class="row between mt-8">
      <div class="small muted" id="scrip-count"></div>
      <div class="small muted">${esc(t('tap a book to open its reader'))}</div>
    </div>
    <div class="stack mt-8" id="scrip-list"></div>

    <div class="card mt-16" style="border-color:rgba(123,60,255,.35)">
      <div class="card-title">${esc(t('Read more, still free'))}</div>
      <div class="small muted">${esc(t('Full public-domain texts online (these open out of the app):'))}</div>
      <div class="chips mt-8" style="flex-wrap:wrap">
        <a class="chip" href="https://en.wikisource.org/wiki/Bhagavad_Gita" target="_blank" rel="noopener">Gita · Wikisource ↗</a>
        <a class="chip" href="https://www.sacred-texts.com/hin/" target="_blank" rel="noopener">sacred-texts ↗</a>
        <a class="chip" href="https://archive.org/search?query=hindu+scriptures" target="_blank" rel="noopener">archive.org ↗</a>
      </div>
    </div>
  `;

  const list = view.querySelector('#scrip-list');
  const count = view.querySelector('#scrip-count');
  const search = view.querySelector('#scrip-search');

  const draw = () => {
    const ss = savedIds(), rd = readMap();
    const savedBtn = view.querySelector('#scrip-saved-filter');
    if (savedBtn) savedBtn.innerHTML = `🔖 ${esc(t('Saved'))} (${ss.length})`;
    const q = query.trim().toLowerCase();
    let items = SCRIPTURES.filter(b => {
      if (savedOnly && !ss.includes(b.id)) return false;
      if (category !== 'All' && b.cat !== category) return false;
      if (!q) return true;
      return [b.title, b.sub, b.author, b.tagline, b.cat, ...b.sections.map(s => s.title), ...b.sections.flatMap(s => s.lines.flatMap(l => [l.sa, l.en]))]
        .join(' ').toLowerCase().includes(q);
    });
    count.textContent = `${items.length} ${items.length === 1 ? 'book' : 'books'}${q ? ` — “${query.trim()}”` : ''}`;
    list.innerHTML = items.length ? items.map(b => {
      const r = nRead(b, rd), tot = nSec(b), pct = tot ? Math.round(r * 100 / tot) : 0;
      return `
      <div class="book-card card tap" data-book="${b.id}">
        <div class="book-cover" style="background:${b.gradient}">
          <span>${b.emoji}</span>
          <small>${esc(b.cat)}</small>
        </div>
        <div class="book-info">
          <div class="row between" style="align-items:flex-start;gap:8px">
            <h3>${esc(b.title)}</h3>
            ${ss.includes(b.id) ? '<span class="book-saved">🔖</span>' : ''}
          </div>
          <div class="small muted">${esc(b.sub)} · ${tot} sections</div>
          <div class="book-tagline">${esc(b.tagline)}</div>
          <div class="row between mt-8" style="gap:8px">
            ${r ? `<div class="small" style="color:var(--accent,#f9d77e)">📖 ${r}/${tot} ${esc(t('sections read'))} · ${pct}%</div>` : '<span></span>'}
            <button class="book-listen" type="button" data-listen="${b.id}" aria-label="${esc(t('Listen aloud'))}">${icon('play')} <span>${esc(t('Listen'))}</span></button>
          </div>
        </div>
      </div>`;
    }).join('') : `<div class="empty"><div class="e">🔍</div>${esc(t('Nothing found.'))}<br><span class="small">${esc(t('Try another search or category.'))}</span></div>`;

    list.querySelectorAll('[data-book]').forEach(c =>
      c.addEventListener('click', () => openReader(c.dataset.book)));
    list.querySelectorAll('[data-listen]').forEach(btn =>
      btn.addEventListener('click', e => {
        e.stopPropagation();
        openReader(btn.dataset.listen, { autoplay: true });
      }));
  };

  search.addEventListener('input', e => { query = e.target.value; draw(); });
  view.querySelectorAll('[data-cat]').forEach(ch => ch.addEventListener('click', () => {
    category = ch.dataset.cat;
    view.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('on', x.dataset.cat === category));
    draw();
  }));
  view.querySelector('#scrip-saved-filter').addEventListener('click', () => {
    savedOnly = !savedOnly;
    view.querySelector('#scrip-saved-filter').classList.toggle('on', savedOnly);
    draw();
  });
  view.querySelector('#daily-shloka').addEventListener('click', () =>
    openReader(dailyPick().book));
  view.querySelector('#daily-listen').addEventListener('click', e => {
    e.stopPropagation();
    openReader(dailyPick().book, { autoplay: true });
  });

  draw();
}

function shlokaOfDayHTML() {
  const d = dailyPick();
  return `
    ${d.sa ? `<div class="scrip-sa" style="font-size:15.5px;margin-top:4px">${esc(d.sa)}</div>` : ''}
    <div class="scrip-en" style="margin-top:8px">${esc(d.en)}</div>
    <div class="small muted mt-8">${d.emoji} ${esc(SCRIPTURES.find(b => b.id === d.book)?.title || '')}</div>
  `;
}

// ---------- reader ----------
const SPEEDS = [0.7, 0.85, 1, 1.15];
const REPEAT_CYCLE = [1, 3, 0]; // 0 = endless loop
const fmtSpeed = v => `${String(v)}×`;

function openReader(bookId, opts = {}) {
  const b = SCRIPTURES.find(x => x.id === bookId);
  if (!b) return;
  haptic(14);

  const hasSa = b.sections.some(s => s.lines.some(l => l.sa));
  const defaultMode = ['Mantra', 'Chaupai', 'Stotra'].includes(b.cat) ? 'sa' : 'both';
  let mode = hasSa ? (get('scripListenMode', defaultMode) === 'sa' ? 'sa' : 'both') : 'both';
  let speed = Number(get('scripListenSpeed', 0.85));
  if (!SPEEDS.includes(speed)) speed = 0.85;
  let repeatVal = Number(get('scripListenRepeat', 1));
  if (!REPEAT_CYCLE.includes(repeatVal)) repeatVal = 1;

  let state = { playing: false, paused: false, done: false, index: -1, total: 0 };
  let lastLine = 0;
  let lineEls = [];
  let lineData = [];
  let activeLineEl = null;
  let io = null;
  let cleanup = () => {};

  const modal = openModal(`
    <div class="book-modal-head" style="background:${b.gradient}">
      <div class="book-modal-emoji">${b.emoji}</div>
      <div class="book-modal-cat">${esc(b.cat)} · ${nSec(b)} ${esc(t('sections'))} · free</div>
    </div>
    <h2 class="book-modal-title">${esc(b.title)}</h2>
    <div class="small muted">${esc(b.author)}</div>
    ${b.intro ? `<p class="small mt-8" style="line-height:1.6">${esc(b.intro)}</p>` : ''}
    <div class="row mt-14" id="scrip-tools" style="gap:8px">
      <button class="btn" id="scrip-f-minus" type="button">A−</button>
      <button class="btn" id="scrip-f-plus" type="button">A+</button>
      <button class="btn" id="scrip-save" type="button"></button>
      <button class="btn" id="scrip-share" type="button">${icon('share')} ${esc(t('Share'))}</button>
    </div>
    <div class="small muted mt-8" id="scrip-progress"></div>

    <div class="scrip-audio mt-14" id="scrip-audio">
      <div class="scrip-audio-main">
        <button class="scrip-audio-play" id="scrip-play" type="button" aria-label="${esc(t('Listen'))}">${icon('play')}</button>
        <div class="scrip-audio-copy">
          <b id="scrip-audio-title"></b>
          <small id="scrip-audio-sub">${esc(t('Built-in device voice · works offline'))}</small>
        </div>
        <button class="scrip-audio-stop" id="scrip-stop" type="button" aria-label="${esc(t('Stop'))}" hidden>■</button>
      </div>
      <div class="scrip-audio-opts">
        ${hasSa ? `<button class="chip" id="scrip-mode" type="button"></button>` : ''}
        <button class="chip" id="scrip-speed" type="button"></button>
        <button class="chip" id="scrip-repeat" type="button"></button>
      </div>
      <div class="small muted mt-8" id="scrip-voice"></div>
    </div>

    <div class="scrip-body mt-14" id="scrip-body"></div>
    <div class="small muted mt-8">🕉 ${esc(t('Traditional text · our own free rendering · public domain.'))}</div>
    <button class="btn wide mt-14" data-close type="button">${esc(t('Close reader'))}</button>
  `, { onClose: () => cleanup() });

  const body = modal.el.querySelector('#scrip-body');
  const progressEl = modal.el.querySelector('#scrip-progress');
  const playBtn = modal.el.querySelector('#scrip-play');
  const stopBtn = modal.el.querySelector('#scrip-stop');
  const titleEl = modal.el.querySelector('#scrip-audio-title');
  const voiceEl = modal.el.querySelector('#scrip-voice');
  const modeBtn = modal.el.querySelector('#scrip-mode');
  const speedBtn = modal.el.querySelector('#scrip-speed');
  const repeatBtn = modal.el.querySelector('#scrip-repeat');

  const paintFont = () => { body.style.fontSize = `${(get('scripFont', 100) / 100 * 16).toFixed(1)}px`; };
  const applyFont = d => {
    const next = Math.max(85, Math.min(140, get('scripFont', 100) + d));
    set('scripFont', next); paintFont();
  };
  paintFont();
  modal.el.querySelector('#scrip-f-minus').addEventListener('click', () => applyFont(-10));
  modal.el.querySelector('#scrip-f-plus').addEventListener('click', () => applyFont(10));

  const paintSave = () => {
    const ss = savedIds();
    modal.el.querySelector('#scrip-save').innerHTML =
      ss.includes(b.id) ? `🔖 ${esc(t('Saved'))}` : `🔖 ${esc(t('Save offline'))}`;
  };
  const rd = () => readMap();
  const markReadOne = (id, i) => {
    const m = rd();
    const arr = m[id] || [];
    if (!arr.includes(i)) { arr.push(i); m[id] = arr; set('scripRead', m); }
    paintProgress();
  };
  const paintProgress = () => {
    const r = nRead(b, rd()), tot = nSec(b);
    progressEl.innerHTML = `📖 ${r}/${tot} ${esc(t('sections read'))} · ${tot ? Math.round(r * 100 / tot) : 0}% ${r >= tot ? '· 🙏 ' + esc(t('fully read')) : ''}`;
  };
  paintProgress();

  modal.el.addEventListener('click', e => {
    if (e.target.closest('#scrip-share') || e.target.closest('#scrip-save') ||
        e.target.closest('#scrip-f-minus') || e.target.closest('#scrip-f-plus') ||
        e.target.closest('#scrip-audio')) haptic(10);
  });
  modal.el.querySelector('#scrip-save').addEventListener('click', () => {
    const ss = savedIds();
    const on = !ss.includes(b.id);
    set('scripSaved', on ? [...ss, b.id] : ss.filter(x => x !== b.id));
    toast(on ? t('Saved to your shelf 🔖') : t('Removed from shelf'));
    paintSave();
  });
  modal.el.querySelector('#scrip-share').addEventListener('click', async () => {
    const first = b.sections[0]?.lines[0];
    const text = `${b.emoji} ${b.title}\n${b.tagline}\n\n${first?.sa || first?.en || ''}\n${first?.sa ? first.en + '\n\n' : ''}— shared from BiggerBody`;
    try { await navigator.share({ title: b.title, text }); }
    catch { toast(t('Copy works better in some browsers')); try { await navigator.clipboard.writeText(text); toast(t('Copied ✅')); } catch { /* noop */ } }
  });
  paintSave();

  // whole book, continuously readable — each line is also a tap-to-listen button
  let lineNo = 0;
  body.innerHTML = b.sections.map((s, i) => `
    <div class="scrip-sec" data-i="${i}">
      <div class="scrip-sec-title">${esc(s.title)}</div>
      ${s.lines.map(l => {
        const idx = lineNo++;
        lineData[idx] = l;
        return `<div class="scrip-line" data-line="${idx}" title="${esc(t('Tap to listen from here'))}">
          ${l.sa ? `<div class="scrip-sa">${esc(l.sa)}</div>` : ''}
          ${l.en ? `<div class="scrip-en">${esc(l.en)}</div>` : ''}
        </div>`;
      }).join('')}
    </div>`).join('');
  lineEls = [...body.querySelectorAll('.scrip-line')];

  // ---------- audio / recitation ----------
  const makeItems = () => {
    const items = [];
    lineEls.forEach((el, i) => {
      const l = lineData[i];
      if (l.sa) {
        items.push({ text: l.sa, lineEl: el, lineIndex: i });
        if (mode === 'both' && l.en) items.push({ text: l.en, lineEl: el, lineIndex: i });
      } else if (l.en) {
        items.push({ text: l.en, lineEl: el, lineIndex: i });
      }
    });
    return items;
  };

  const revealLine = el => {
    try {
      const br = body.getBoundingClientRect(), er = el.getBoundingClientRect();
      if (er.top < br.top + 14 || er.bottom > br.bottom - 14) {
        const top = body.scrollTop + (er.top - br.top) - br.height * 0.32;
        if (body.scrollTo) body.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        else body.scrollTop = Math.max(0, top);
      }
    } catch { /* noop */ }
  };

  const highlight = el => {
    if (activeLineEl === el) return;
    activeLineEl?.classList.remove('scrip-speaking');
    activeLineEl = el;
    if (el) {
      el.classList.add('scrip-speaking');
      revealLine(el);
    }
  };

  const speaker = createSpeaker({
    onItem(it) {
      lastLine = it.lineIndex;
      highlight(it.lineEl);
      paintAudio();
    },
    onState(s) {
      state = s;
      if (!s.playing) highlight(null);
      paintAudio();
    },
    onDone() {
      highlight(null);
      paintAudio();
      toast(`🙏 ${t('Recitation complete')}`);
    },
    onError(kind) {
      highlight(null);
      paintAudio();
      toast(kind === 'unsupported'
        ? t('This browser has no speech voice.')
        : t('Voice not available — install a Hindi/Nepali text-to-speech voice in device settings.'));
    },
  });

  const paintVoice = () => {
    if (!speechSupported()) {
      voiceEl.textContent = `⚠️ ${t('Speech is not supported on this browser.')}`;
      return;
    }
    const label = voiceLabel();
    voiceEl.textContent = /^No Indic/.test(label)
      ? `⚠️ ${t('No Hindi/Nepali voice found — add one in device text-to-speech settings.')}`
      : `🗣 ${t('Voice')}: ${label}`;
  };

  const paintControls = () => {
    if (modeBtn) modeBtn.textContent = mode === 'sa' ? `🕉 ${t('Mantra only')}` : `📖 ${t('Mantra + meaning')}`;
    speedBtn.textContent = `⚡ ${fmtSpeed(speed)}`;
    repeatBtn.textContent = `🔁 ${repeatVal === 0 ? '∞' : `${repeatVal}×`}`;
  };

  const paintAudio = () => {
    const active = state.playing && !state.paused;
    playBtn.innerHTML = active ? icon('pause') : icon('play');
    playBtn.classList.toggle('on', active);
    playBtn.setAttribute('aria-label', active ? t('Pause') : t('Listen'));
    stopBtn.hidden = !state.playing;
    const total = lineEls.length;
    const at = `${Math.min(total, lastLine + 1)}/${total}`;
    if (active) titleEl.textContent = `🔊 ${t('Playing')} · ${at}`;
    else if (state.playing && state.paused) titleEl.textContent = `⏸ ${t('Paused')} · ${at}`;
    else if (state.done) titleEl.textContent = `🙏 ${t('Recitation complete')}`;
    else titleEl.textContent = `🔊 ${t('Listen aloud')}`;
  };

  const startFromLine = lineIndex => {
    if (!speechSupported()) {
      toast(t('This browser has no speech voice.'));
      return;
    }
    const items = makeItems();
    if (!items.length) { toast(t('Nothing to read here')); return; }
    let start = items.findIndex(it => it.lineIndex >= lineIndex);
    if (start < 0) start = 0;
    speaker.play(items, {
      startAt: start,
      rate: speed,
      repeat: repeatVal === 0 ? Infinity : repeatVal,
    });
  };

  playBtn.addEventListener('click', () => {
    if (!speechSupported()) {
      toast(t('This browser has no speech voice.'));
      return;
    }
    if (state.playing) {
      if (state.paused) speaker.resume();
      else speaker.pause();
    } else {
      startFromLine(0);
    }
    paintAudio();
  });

  stopBtn.addEventListener('click', () => speaker.stop());

  body.addEventListener('click', e => {
    const line = e.target.closest('.scrip-line');
    if (!line) return;
    haptic(8);
    startFromLine(Number(line.dataset.line));
  });

  modeBtn?.addEventListener('click', () => {
    const wasPlaying = state.playing;
    mode = mode === 'sa' ? 'both' : 'sa';
    set('scripListenMode', mode);
    paintControls();
    if (wasPlaying) {
      speaker.stop();
      startFromLine(lastLine);
    }
  });

  speedBtn.addEventListener('click', () => {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    set('scripListenSpeed', speed);
    speaker.setRate(speed);
    paintControls();
  });

  repeatBtn.addEventListener('click', () => {
    repeatVal = REPEAT_CYCLE[(REPEAT_CYCLE.indexOf(repeatVal) + 1) % REPEAT_CYCLE.length];
    set('scripListenRepeat', repeatVal);
    speaker.setRepeat(repeatVal === 0 ? Infinity : repeatVal);
    paintControls();
  });

  paintControls();
  paintAudio();
  paintVoice();
  setTimeout(paintVoice, 350);
  try { window.speechSynthesis?.addEventListener?.('voiceschanged', paintVoice); } catch { /* noop */ }

  // mark sections read progressively as they scroll through
  io = new IntersectionObserver(es => {
    es.forEach(e => {
      if (e.isIntersecting) markReadOne(b.id, Number(e.target.dataset.i));
    });
  }, { root: body, threshold: 0.3 });
  body.querySelectorAll('.scrip-sec').forEach(s => io.observe(s));

  const onNav = () => cleanup();
  window.addEventListener('hashchange', onNav);
  cleanup = () => {
    try { speaker.stop(); } catch { /* noop */ }
    try { io?.disconnect(); } catch { /* noop */ }
    try { window.speechSynthesis?.removeEventListener?.('voiceschanged', paintVoice); } catch { /* noop */ }
    window.removeEventListener('hashchange', onNav);
  };

  if (opts.autoplay) startFromLine(0);
}
