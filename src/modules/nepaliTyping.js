// Nepali Typing — Romanized → Devanagari Unicode transliteration engine.
// Pure logic (no browser APIs) so it can be tested in Node too.
//
// Scheme quick reference:
//   Vowels:  a=अ  aa/A=आ  i=इ  ii/ee/I=ई  u=उ  uu/oo/U=ऊ  R=ऋ  e=ए  ai=ऐ  o=ओ  au=औ
//   Signs:   M=ं  H=ः  ~=ँ  +=् (explicit halant)
//   Consonants: k kh g gh ng | ch chh j jh NY | T Th D Dh N | t th d dh n |
//               p ph b bh m | y r l v/w | sh Sh/S s h | ksh gy/dny
//   Rule: a consonant followed by another consonant becomes half (्), followed by
//   a vowel it takes that matra, and a lone consonant keeps its inherent अ sound.
//   Examples: नमस्ते = namaste · रामको = raamako · विद्यालय = vidyaalaya
//             क्षेत्र = kshetra · ज्ञान = gyaan · कर्म = karma

const CONSONANTS = {
  ksh: 'क्ष',
  gy: 'ज्ञ',
  dny: 'ज्ञ',
  chh: 'छ',
  Chh: 'छ',
  kh: 'ख',
  gh: 'घ',
  ng: 'ङ',
  ch: 'च',
  jh: 'झ',
  NY: 'ञ',
  Th: 'ठ',
  Dh: 'ढ',
  th: 'थ',
  dh: 'ध',
  ph: 'फ',
  bh: 'भ',
  sh: 'श',
  Sh: 'ष',
  S: 'ष',
  k: 'क',
  g: 'ग',
  j: 'ज',
  T: 'ट',
  D: 'ड',
  N: 'ण',
  t: 'त',
  d: 'द',
  n: 'न',
  p: 'प',
  b: 'ब',
  m: 'म',
  y: 'य',
  r: 'र',
  l: 'ल',
  v: 'व',
  w: 'व',
  s: 'स',
  h: 'ह',
  f: 'फ',
};

// Vowel tokens that attach to the previous consonant as a matra.
// 'a' is inherent (no visible matra).
const MATRAS = {
  aa: 'ा', A: 'ा',
  ee: 'ी', ii: 'ी', I: 'ी',
  oo: 'ू', uu: 'ू', U: 'ू',
  ai: 'ै',
  au: 'ौ',
  a: '',
  i: 'ि',
  u: 'ु',
  R: 'ृ',
  e: 'े',
  o: 'ो',
};

const INDEPENDENT = {
  aa: 'आ', A: 'आ',
  ee: 'ई', ii: 'ई', I: 'ई',
  oo: 'ऊ', uu: 'ऊ', U: 'ऊ',
  ai: 'ऐ',
  au: 'औ',
  a: 'अ',
  i: 'इ',
  u: 'उ',
  R: 'ऋ',
  e: 'ए',
  o: 'ओ',
};

const SIGNS = {
  M: 'ं',
  H: 'ः',
  '~': 'ँ',
  '+': '\u094D',
};

const DIGITS = {
  0: '०', 1: '१', 2: '२', 3: '३', 4: '४',
  5: '५', 6: '६', 7: '७', 8: '८', 9: '९',
};

const PUNCT = {
  '.': '।',
};

const CONSONANT_TOKENS = Object.keys(CONSONANTS).sort((a, b) => b.length - a.length);
const VOWEL_TOKENS = Object.keys(MATRAS).sort((a, b) => b.length - a.length);
const SIGN_TOKENS = Object.keys(SIGNS).sort((a, b) => b.length - a.length);

function matchAt(input, i, tokens) {
  for (const tok of tokens) {
    if (input.startsWith(tok, i)) return tok;
  }
  return null;
}

// Tokenize into typed units so lookahead / attachment rules stay simple.
function tokenize(input) {
  const out = [];
  let i = 0;
  while (i < input.length) {
    const c = matchAt(input, i, CONSONANT_TOKENS);
    if (c) { out.push({ type: 'cons', value: c, raw: c }); i += c.length; continue; }
    const v = matchAt(input, i, VOWEL_TOKENS);
    if (v) { out.push({ type: 'vowel', value: v, raw: v }); i += v.length; continue; }
    const s = matchAt(input, i, SIGN_TOKENS);
    if (s) { out.push({ type: 'sign', value: s, raw: s }); i += s.length; continue; }
    const ch = input[i];
    out.push({ type: 'other', value: ch, raw: ch });
    i += 1;
  }
  return out;
}

export function transliterate(input) {
  const src = String(input ?? '');
  const tokens = tokenize(src);
  let out = '';
  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (tk.type === 'cons') {
      const base = CONSONANTS[tk.value];
      const next = tokens[i + 1];
      if (next && next.type === 'vowel') {
        out += base + MATRAS[next.value];
        i += 1;
      } else if (next && next.type === 'cons') {
        out += base + '\u094D';
      } else {
        out += base;
      }
    } else if (tk.type === 'vowel') {
      out += INDEPENDENT[tk.value] ?? tk.value;
    } else if (tk.type === 'sign') {
      out += SIGNS[tk.value];
    } else if (/[0-9]/.test(tk.value)) {
      out += DIGITS[tk.value];
    } else if (PUNCT[tk.value]) {
      out += PUNCT[tk.value];
    } else {
      out += tk.value;
    }
  }
  return out.normalize('NFC');
}

// Normalize a Devanagari/Arabic string for answer comparison (NFC + trimmed).
export function normalizeAnswer(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');
}

export function isCorrect(typedRoman, targetDevanagari) {
  return normalizeAnswer(transliterate(typedRoman)) === normalizeAnswer(targetDevanagari);
}

// Cheat-sheet tables shared by the Tutorial tab.
export const VOWEL_TABLE = [
  ['अ', 'a', 'a'], ['आ', 'aa', 'ā'], ['इ', 'i', 'i'], ['ई', 'ii / ee', 'ī'],
  ['उ', 'u', 'u'], ['ऊ', 'uu / oo', 'ū'], ['ऋ', 'R', 'ṛ'], ['ए', 'e', 'e'],
  ['ऐ', 'ai', 'ai'], ['ओ', 'o', 'o'], ['औ', 'au', 'au'],
];

export const MATRA_TABLE = [
  ['ा', 'aa', 'का'], ['ि', 'i', 'कि'], ['ी', 'ii / ee', 'की'], ['ु', 'u', 'कु'],
  ['ू', 'uu / oo', 'कू'], ['ृ', 'R', 'कृ'], ['े', 'e', 'के'], ['ै', 'ai', 'कै'],
  ['ो', 'o', 'को'], ['ौ', 'au', 'कौ'], ['ं', 'M', 'कं'], ['ँ', '~', 'कँ'],
  ['ः', 'H', 'कः'], ['्', '+', 'क्'],
];

export const CONSONANT_TABLE = [
  ['क', 'k / ka'], ['ख', 'kh / kha'], ['ग', 'g / ga'], ['घ', 'gh / gha'], ['ङ', 'ng / nga'],
  ['च', 'ch / cha'], ['छ', 'chh / chha'], ['ज', 'j / ja'], ['झ', 'jh / jha'], ['ञ', 'NY / NYa'],
  ['ट', 'T / Ta'], ['ठ', 'Th / Tha'], ['ड', 'D / Da'], ['ढ', 'Dh / Dha'], ['ण', 'N / Na'],
  ['त', 't / ta'], ['थ', 'th / tha'], ['द', 'd / da'], ['ध', 'dh / dha'], ['न', 'n / na'],
  ['प', 'p / pa'], ['फ', 'ph / pha'], ['ब', 'b / ba'], ['भ', 'bh / bha'], ['म', 'm / ma'],
  ['य', 'y / ya'], ['र', 'r / ra'], ['ल', 'l / la'], ['व', 'v / va'], ['श', 'sh / sha'],
  ['ष', 'Sh / Sha'], ['स', 's / sa'], ['ह', 'h / ha'], ['क्ष', 'ksh / ksha'], ['त्र', 'tr / tra'], ['ज्ञ', 'gya / gyaa'],
];
