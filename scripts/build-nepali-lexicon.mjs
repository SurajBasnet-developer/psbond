// Builds public/data/nepali-words.gz — a compact front-coded Nepali surface-form
// lexicon for the Writing Canvas proofreader.
//
// Source: Varnavinyas data/words.txt (MIT / Apache-2.0, derived from the
// Nepal Academy dictionaries via Sabdasakha), filtered to Devanagari word forms.
// Usage: node scripts/build-nepali-lexicon.mjs [path-or-url-to-words.txt]
import fs from 'node:fs';
import zlib from 'node:zlib';

const SOURCE = process.argv[2] || 'https://raw.githubusercontent.com/nepalibhasha/varnavinyas/main/data/words.txt';
const OUT = 'public/data/nepali-words.gz';

let raw;
if (/^https?:/.test(SOURCE)) {
  const res = await fetch(SOURCE);
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  raw = await res.text();
} else {
  raw = fs.readFileSync(SOURCE, 'utf8');
}

const DEVANAGARI_WORD = /^[\u0900-\u097F\u200c\u200d]+$/;
const HAS_LETTER = /[\u0904-\u0914\u0915-\u0939\u0958-\u0961\u0978-\u097F]/;
const words = new Set();

for (const line of raw.split(/\r?\n/)) {
  let w = line.trim();
  if (!w || !DEVANAGARI_WORD.test(w)) continue;
  w = w.normalize('NFC').replace(/[\u200c\u200d]/g, '');
  if (!w || w.length > 48 || !HAS_LETTER.test(w)) continue;
  words.add(w);
}

const sorted = [...words].sort();
const lines = [];
let prev = '';
for (const w of sorted) {
  let n = 0;
  const max = Math.min(prev.length, w.length, 255);
  while (n < max && prev[n] === w[n]) n++;
  lines.push(n.toString(16).padStart(2, '0') + w.slice(n));
  prev = w;
}
const gz = zlib.gzipSync(Buffer.from(lines.join('\n'), 'utf8'), { level: 9 });
fs.mkdirSync('public/data', { recursive: true });
fs.writeFileSync(OUT, gz);
console.log(`Nepali lexicon: ${sorted.length} words, ${lines.join('\n').length} front-coded chars, ${gz.length} gz bytes -> ${OUT}`);
