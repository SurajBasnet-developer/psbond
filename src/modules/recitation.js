// 🎙️ Recitation engine — reads shlokas, mantras & their meanings aloud with the
// device's own text-to-speech voices. Zero downloads, works offline.
// One speaker per reader UI: play / pause / resume / stop, adjustable speed,
// repeat (1×, 3× or endless japa loop), and automatic Hindi/Nepali voice pick.

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

const DEVANAGARI = /[\u0900-\u097F]/;

let voices = [];
function refreshVoices() {
  try { voices = synth?.getVoices?.() || []; } catch { voices = []; }
  return voices;
}
if (synth) {
  refreshVoices();
  try { synth.addEventListener?.('voiceschanged', refreshVoices); } catch { /* noop */ }
}

export function speechSupported() {
  return !!synth && typeof window !== 'undefined' && typeof window.SpeechSynthesisUtterance === 'function';
}

export function isDevanagari(text) { return DEVANAGARI.test(String(text || '')); }

/** Pick the most natural voice for the script: Hindi/Nepali/Sanskrit for Devanagari, English otherwise. */
export function pickVoice(text) {
  const vs = refreshVoices();
  if (!vs.length) return null;
  const dev = isDevanagari(text);
  if (dev) {
    return vs.find(v => /^hi[-_]IN/i.test(v.lang))
      || vs.find(v => /^ne[-_]NP/i.test(v.lang))
      || vs.find(v => /^(hi|ne|sa)([-_]|$)/i.test(v.lang))
      || vs.find(v => /hindi|nepali|sanskrit|devanagari/i.test(`${v.lang} ${v.name}`))
      || vs.find(v => /^en[-_]IN/i.test(v.lang))
      || null;
  }
  return vs.find(v => /^en[-_]IN/i.test(v.lang))
    || vs.find(v => /^en[-_]GB/i.test(v.lang))
    || vs.find(v => /^en[-_]US/i.test(v.lang))
    || vs.find(v => /^en([-_]|$)/i.test(v.lang))
    || null;
}

/** Human-readable label of the voice that will read a Sanskrit line. */
export function voiceLabel() {
  const v = pickVoice('क');
  if (v) return `${v.name} · ${v.lang}`;
  return refreshVoices().length ? 'Default device voice' : 'No Indic voice found';
}

export function indicVoiceAvailable() { return !!pickVoice('क'); }

/** Break long lines into speakable sentences so Android TTS never cuts off mid-verse. */
export function splitForSpeech(text, max = 180) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= max) return [clean];

  const raw = clean.match(/[^।॥.!?;:|]+[।॥.!?;:|]*/g) || [clean];
  const parts = [];
  for (const s of raw) {
    const piece = s.trim();
    if (!piece) continue;
    if (piece.length <= max) { parts.push(piece); continue; }
    // still too long — break on commas, dashes or spaces
    let buf = '';
    for (const bit of piece.split(/(?<=[,;—–])\s+|(?<=\s)/)) {
      if (!bit) continue;
      if ((buf + bit).length > max && buf.trim()) { parts.push(buf.trim()); buf = ''; }
      buf += bit;
    }
    if (buf.trim()) parts.push(buf.trim());
  }
  return parts.length ? parts : [clean];
}

/**
 * Create a speech player.
 * items: [{ text, ...anything }] — the extra fields are handed back via onItem.
 */
export function createSpeaker({ onItem, onState, onDone, onError } = {}) {
  let session = 0;
  let gapTimer = null;
  let watchdog = null;
  let pos = 0;
  let pass = 1;
  let chunks = [];
  let rate = 0.85;
  let repeat = 1;
  let state = { playing: false, paused: false, done: false, index: -1, total: 0 };

  const emit = patch => {
    state = { ...state, ...patch };
    try { onState?.({ ...state, rate, repeat }); } catch { /* noop */ }
  };

  const clearTimers = () => {
    if (gapTimer) { clearTimeout(gapTimer); gapTimer = null; }
    if (watchdog) { clearTimeout(watchdog); watchdog = null; }
  };

  const cancelSynth = () => {
    try { synth?.cancel(); } catch { /* noop */ }
  };

  const buildChunks = items => {
    const out = [];
    items.forEach((item, itemIndex) => {
      const pieces = splitForSpeech(item.text);
      pieces.forEach((text, j) => out.push({
        text, itemIndex, item, lastOfItem: j === pieces.length - 1,
      }));
    });
    return out;
  };

  function nextPass(my) {
    if (my !== session) return;
    if (repeat === Infinity || pass < repeat) {
      pass++;
      pos = 0;
      gapTimer = setTimeout(() => { gapTimer = null; if (my === session) speakNext(my); }, 850);
    } else {
      finish(my);
    }
  }

  function finish(my) {
    if (my !== session) return;
    clearTimers();
    session++;
    emit({ playing: false, paused: false, done: true, index: -1 });
    try { onDone?.(); } catch { /* noop */ }
  }

  function speakNext(my) {
    if (my !== session) return;
    if (!state.playing) return;
    if (state.paused) return;
    if (pos >= chunks.length) { nextPass(my); return; }

    const c = chunks[pos];
    if (state.index !== c.itemIndex) {
      emit({ index: c.itemIndex });
      try { onItem?.(c.item, c.itemIndex); } catch { /* noop */ }
    }

    let u;
    try {
      u = new window.SpeechSynthesisUtterance(c.text);
    } catch {
      fail(); return;
    }
    const voice = pickVoice(c.text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || (isDevanagari(c.text) ? 'hi-IN' : 'en-US');
    u.rate = rate;
    u.pitch = 0.98;
    u.volume = 0.95;

    let started = false;
    let finished = false;
    const advance = () => {
      if (finished || my !== session) return;
      finished = true;
      clearWatchdog();
      pos++;
      const gap = c.lastOfItem ? 420 : 170;
      gapTimer = setTimeout(() => { gapTimer = null; if (my === session) speakNext(my); }, gap);
    };
    const clearWatchdog = () => { if (watchdog) { clearTimeout(watchdog); watchdog = null; } };

    u.onstart = () => { started = true; clearWatchdog(); };
    u.onend = () => { advance(); };
    u.onerror = e => {
      if (finished || my !== session) return;
      const err = e?.error || '';
      if (err === 'interrupted' || err === 'canceled') return;
      if (err === 'not-allowed' || err === 'synthesis-unavailable' ||
          err === 'voice-unavailable' || err === 'language-unavailable') {
        finished = true;
        fail();
        return;
      }
      // skip a bad utterance and carry on
      advance();
    };

    try {
      synth.speak(u);
    } catch {
      finished = true;
      fail(); return;
    }

    // Some browsers silently drop the utterance when no voice is installed.
    clearWatchdog();
    const checkSilent = () => {
      watchdog = null;
      if (my !== session || started || finished) return;
      // engine may still be warming up
      if (synth.speaking || synth.pending) {
        watchdog = setTimeout(checkSilent, 2500);
        return;
      }
      finished = true;
      fail();
    };
    watchdog = setTimeout(checkSilent, 4000);

    function fail() {
      if (my !== session) return;
      clearTimers();
      session++;
      emit({ playing: false, paused: false, done: false, index: -1 });
      try { onError?.('voice-unavailable'); } catch { /* noop */ }
    }
  }

  function start(my, delay = 80) {
    clearTimers();
    if (!delay) { speakNext(my); return; }
    gapTimer = setTimeout(() => { gapTimer = null; if (my === session) speakNext(my); }, delay);
  }

  function play(items = [], { startAt = 0, rate: newRate, repeat: newRepeat } = {}) {
    if (!speechSupported()) { onError?.('unsupported'); return false; }
    let busy = false;
    try { busy = !!(synth.speaking || synth.pending); } catch { /* noop */ }
    // stop anything in flight without surfacing a done event
    session++;
    clearTimers();
    cancelSynth();
    if (newRate) rate = newRate;
    if (newRepeat !== undefined) repeat = newRepeat;
    chunks = buildChunks(items);
    if (!chunks.length) { emit({ playing: false, paused: false, done: false, index: -1, total: 0 }); return false; }
    pass = 1;
    pos = Math.max(0, chunks.findIndex(c => c.itemIndex >= startAt));
    if (pos < 0) pos = 0;
    const my = ++session;
    emit({ playing: true, paused: false, done: false, index: -1, total: items.length });
    // first play / single tap: speak right inside the user gesture (needed on iOS)
    start(my, busy ? 80 : 0);
    return true;
  }

  // Pause/resume by cancelling and replaying the current sentence — native
  // speechSynthesis.pause() is unreliable on Android Chrome & iOS Safari.
  function pause() {
    if (!state.playing || state.paused) return;
    session++;
    clearTimers();
    cancelSynth();
    emit({ paused: true });
  }

  function resume() {
    if (!state.playing || !state.paused) return;
    const my = ++session;
    emit({ paused: false });
    start(my, 0);
  }

  function stop() {
    session++;
    clearTimers();
    cancelSynth();
    emit({ playing: false, paused: false, done: false, index: -1 });
  }

  function setRate(next) {
    const r = Math.max(0.5, Math.min(1.6, Number(next) || 0.85));
    if (r === rate) return;
    rate = r;
    if (!state.playing) { emit({}); return; }
    if (state.paused) { emit({}); return; } // picked up on resume
    // restart the current line at the new speed
    const currentItem = chunks[Math.min(pos, chunks.length - 1)]?.itemIndex ?? 0;
    session++;
    clearTimers();
    cancelSynth();
    pos = Math.max(0, chunks.findIndex(c => c.itemIndex >= currentItem));
    if (pos < 0) pos = 0;
    const my = ++session;
    emit({});
    start(my, 70);
  }

  function setRepeat(next) {
    repeat = next === Infinity ? Infinity : Math.max(1, Math.round(Number(next) || 1));
    emit({});
  }

  return { play, pause, resume, stop, setRate, setRepeat, getState: () => ({ ...state, rate, repeat }) };
}
