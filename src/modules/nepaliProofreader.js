// Nepali Proofreader — Unicode / spelling / grammar / vocabulary checker.
// Pure logic (no browser APIs) so it can be tested in Node.
//
// It detects:
//   1. Malformed Unicode / wrong matra & sign order (e.g. िक → कि, कंा → कां)
//   2. Common Nepali dictionary / spelling mistakes (हरु → हरू, तपाईको → तपाईंको, छन → छन् …)
//   3. Grammar / spacing rules (गर्नु पर्छ → गर्नुपर्छ, हामीसंग → हामीसँग)
//   4. Short/long matra & nasalization slips (पानि → पानी, गाउं → गाउँ …)
//   5. Unknown vocabulary using the lazy-loaded Nepali dictionary plus an
//      inflection-aware morphology filter, with ranked word suggestions.
//
// Every issue carries non-overlapping [start, end) offsets plus zero or more
// suggested correct words, ready for inline red underlines + hover fixes.

import { TYPING_LESSONS } from '../data/typingLessons.js';

const ZWJ = '\u200D';
const ZWNJ = '\u200C';
const VIRAMA = '\u094D';
const NUKTA = '\u093C';

const TOKEN_RE = /[\u0900-\u0963\u0966-\u097F\u200c\u200d]+/g;

function code(c) { return c ? c.charCodeAt(0) : 0; }
function isConsonant(c) {
  const n = code(c);
  return (n >= 0x0915 && n <= 0x0939) || (n >= 0x0958 && n <= 0x095F) || (n >= 0x0978 && n <= 0x097F);
}
function isIndependentVowel(c) {
  const n = code(c);
  return (n >= 0x0904 && n <= 0x0914) || n === 0x0960 || n === 0x0961 || (n >= 0x0972 && n <= 0x0977);
}
function isLetter(c) { return isConsonant(c) || isIndependentVowel(c); }
function letterCount(word) {
  let n = 0;
  for (const c of word) if (isLetter(c)) n++;
  return n;
}
function normalizeWord(word) {
  return String(word ?? '').normalize('NFC').replace(/[\u200c\u200d]/g, '');
}
function isMatra(c) {
  const n = code(c);
  return (n >= 0x093E && n <= 0x094C && n !== 0x094D) || n === 0x0962 || n === 0x0963;
}
function isNasalSign(c) {
  const n = code(c);
  return n === 0x0900 || n === 0x0901 || n === 0x0902 || n === 0x0903;
}
function isJoiner(c) { return c === ZWJ || c === ZWNJ; }

// ---------------------------------------------------------------------------
// Orthography (Unicode structure) checks
// ---------------------------------------------------------------------------
function fixLeadingMatra(word) {
  let i = 0;
  while (i < word.length && isMatra(word[i])) i++;
  const prefix = word.slice(0, i);
  if (!prefix || i >= word.length || !isConsonant(word[i])) return null;
  let end = i + 1;
  if (word[end] === NUKTA) end++;
  while (word[end] === VIRAMA && end + 1 < word.length && isConsonant(word[end + 1])) {
    end += 2;
    if (word[end] === NUKTA) end++;
  }
  return word.slice(i, end) + prefix + word.slice(end);
}

function uniq(list) {
  return [...new Set(list.filter(Boolean))];
}

function analyzeOrthography(word) {
  const nfc = word.normalize('NFC');
  if (nfc !== word) {
    return { reason: 'Incorrect matra or sign order', suggestions: [nfc] };
  }

  let prev = '';
  for (let i = 0; i < word.length; i++) {
    const c = word[i];

    if (isJoiner(c)) {
      if (prev !== VIRAMA) {
        return {
          reason: 'Incorrect matra or sign order',
          suggestions: [word.slice(0, i) + word.slice(i + 1)],
        };
      }
      prev = c;
      continue;
    }

    if (isMatra(c)) {
      if (i === 0 || prev === '') {
        const fixed = fixLeadingMatra(word);
        return {
          reason: 'Incorrect matra or sign order',
          suggestions: uniq([fixed, word.slice(i + 1)]),
        };
      }
      if (isMatra(prev)) {
        return {
          reason: 'Incorrect matra or sign order',
          suggestions: uniq([word.slice(0, i) + word.slice(i + 1), word.slice(0, i - 1) + word.slice(i)]),
        };
      }
      if (prev === VIRAMA) {
        return {
          reason: 'Incorrect matra or sign order',
          suggestions: uniq([word.slice(0, i - 1) + word.slice(i), word.slice(0, i) + word.slice(i + 1)]),
        };
      }
      if (isJoiner(prev)) {
        return {
          reason: 'Incorrect matra or sign order',
          suggestions: uniq([word.slice(0, i - 2) + word.slice(i)]),
        };
      }
      if (isNasalSign(prev)) {
        // Sign before the matra — swap to canonical consonant + matra + sign.
        return {
          reason: 'Incorrect matra or sign order',
          suggestions: [word.slice(0, i - 1) + c + prev + word.slice(i + 1)],
        };
      }
      if (isIndependentVowel(prev) || (!isConsonant(prev) && prev !== NUKTA)) {
        return {
          reason: 'Incorrect matra or sign order',
          suggestions: [word.slice(0, i) + word.slice(i + 1)],
        };
      }
      prev = c;
      continue;
    }

    if (isNasalSign(c)) {
      if (prev === c) {
        return {
          reason: 'Incorrect matra or sign order',
          suggestions: [word.slice(0, i) + word.slice(i + 1)],
        };
      }
      if (prev === VIRAMA) {
        return {
          reason: 'Incorrect matra or sign order',
          suggestions: [word.slice(0, i) + word.slice(i + 1)],
        };
      }
      prev = c;
      continue;
    }

    prev = c;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Rule-based spelling & grammar fixes
// ---------------------------------------------------------------------------
const EXACT_FIXES = {
  'पनी': 'पनि',
  'तपाई': 'तपाईं',
  'तपाइ': 'तपाईं',
  'तपाईँ': 'तपाईं',
  'तपाइँ': 'तपाईं',
  'हामि': 'हामी',
  'तिमि': 'तिमी',
  'पछी': 'पछि',
  'अघी': 'अघि',
  'बहिनि': 'बहिनी',
  'दिदि': 'दिदी',
  'दाजू': 'दाजु',
  'छोरि': 'छोरी',
  'बुवा': 'बुबा',
  'धन्यबाद': 'धन्यवाद',
  'हुन्च': 'हुन्छ',
  'गर्च': 'गर्छ',
  'पर्च': 'पर्छ',
  'जान्च': 'जान्छ',
  'दिन्च': 'दिन्छ',
  'लिन्च': 'लिन्छ',
  'भन्च': 'भन्छ',
  'सक्च': 'सक्छ',
  'आउँच': 'आउँछ',
  'खुशी': 'खुसी',
  'संग': 'सँग',
  'महंगो': 'महँगो',
  'रुपया': 'रुपैयाँ',
  'रुपैया': 'रुपैयाँ',
  'नया': 'नयाँ',
  'जाउ': 'जाऊ',
  'आउ': 'आऊ',
  'खाउ': 'खाऊ',
  'पिउ': 'पिऊ',
  'लेउ': 'लेऊ',
  'देउ': 'देऊ',
  'रोउ': 'रोऊ',
  'गरौ': 'गरौं',
  'जाऔ': 'जाऔं',
  'पढौ': 'पढौं',
  'हेरौ': 'हेरौं',
  'खेलौ': 'खेलौं',
  'सिकौ': 'सिकौं',
  'बोलौ': 'बोलौं',
  'सुनौ': 'सुनौं',
  'लेखौ': 'लेखौं',
  'बसौ': 'बसौं',
  'उठौ': 'उठौं',
  'सुतौ': 'सुतौं',
  'दौडौ': 'दौडौं',
  'नाचौ': 'नाचौं',
  'हिँडौ': 'हिँडौं',
};

// Longest prefixes first so specific words win.
const PREFIX_FIXES = [
  ['तपाईँ', 'तपाईं'],
  ['बिद्यालय', 'विद्यालय'],
  ['बिद्यार्थी', 'विद्यार्थी'],
  ['बिकास', 'विकास'],
  ['बिज्ञान', 'विज्ञान'],
  ['बिषय', 'विषय'],
  ['ब्यापार', 'व्यापार'],
  ['ब्यक्ति', 'व्यक्ति'],
  ['बिश्व', 'विश्व'],
  ['बर्ष', 'वर्ष'],
  ['बिबाह', 'विवाह'],
  ['बातावरण', 'वातावरण'],
  ['बिदेश', 'विदेश'],
  ['बिशेष', 'विशेष'],
  ['बिचार', 'विचार'],
  ['बिपत्ति', 'विपत्ति'],
  ['बिस्तार', 'विस्तार'],
  ['बिकल्प', 'विकल्प'],
  ['बितरण', 'वितरण'],
  ['बिनास', 'विनाश'],
  ['बिनाश', 'विनाश'],
  ['सिक्ष', 'शिक्ष'],
  ['परिक्षा', 'परीक्षा'],
  ['भासा', 'भाषा'],
].sort((a, b) => b[0].length - a[0].length);

const PRONOUN_CONNECTORS = '(?:हामी|तिमी|उनी|उहाँ|तपाईं|तपाई|हजुर|ऊ|म|यो|त्यो|यिनी|तिनी)';

function ruleFix(word) {
  if (Object.prototype.hasOwnProperty.call(EXACT_FIXES, word)) {
    return { reason: 'Common spelling mistake', suggestions: [EXACT_FIXES[word]] };
  }

  for (const [from, to] of PREFIX_FIXES) {
    if (from === 'बिस्तार' && word.startsWith('बिस्तारै')) continue;
    if (word.startsWith(from)) {
      return { reason: 'Common spelling mistake', suggestions: [to + word.slice(from.length)] };
    }
  }

  // Plural/respect suffix fixes.
  if (word.endsWith('हरु')) {
    return { reason: 'Common spelling mistake', suggestions: [word.slice(0, -3) + 'हरू'] };
  }
  if (word.endsWith('होस')) {
    return { reason: 'Common spelling mistake', suggestions: [word + VIRAMA] };
  }
  if (word.endsWith('छन')) {
    return { reason: 'Common spelling mistake', suggestions: [word + VIRAMA] };
  }
  if (word.endsWith('छिन')) {
    return { reason: 'Common spelling mistake', suggestions: [word + VIRAMA] };
  }

  // तपाईं always takes an anusvara.
  if (word.startsWith('तपाई') && !word.startsWith('तपाईं')) {
    let rest = word.slice(4); // "तपाई" is 4 code points
    if (rest.startsWith('\u0901')) rest = rest.slice(1);
    return { reason: 'Common spelling mistake', suggestions: ['तपाईं' + rest] };
  }

  // हुँदा / हुँदै / हुँदैन need a chandrabindu after हु.
  if (word.startsWith('हुद')) {
    return { reason: 'Common spelling mistake', suggestions: [`हुँद${word.slice(3)}`] };
  }

  // आउँछ / गाउँछ / पाउँछ — chandrabindu before छ and दा/दै.
  let m = word.match(/^(आउ|गाउ|पाउ|लाउ)छ(.*)$/);
  if (m) {
    return { reason: 'Common spelling mistake', suggestions: [`${m[1]}\u0901छ${m[2]}`] };
  }
  m = word.match(/^(आउ|गाउ|पाउ|लाउ)(दा|दै)(.*)$/);
  if (m) {
    return { reason: 'Common spelling mistake', suggestions: [`${m[1]}\u0901${m[2]}${m[3]}`] };
  }

  // हामीसंग → हामीसँग (pronoun + सँग takes chandrabindu).
  m = word.match(new RegExp(`^(${PRONOUN_CONNECTORS}(?:हरू)?)संग$`));
  if (m) {
    return { reason: 'Common spelling mistake', suggestions: [`${m[1]}सँग`] };
  }

  // ज्ञान / ज्ञाता written with ग्य.
  if (word.includes('ग्यान')) {
    return { reason: 'Common spelling mistake', suggestions: [word.replaceAll('ग्यान', 'ज्ञान')] };
  }
  if (word.includes('ग्याता')) {
    return { reason: 'Common spelling mistake', suggestions: [word.replaceAll('ग्याता', 'ज्ञाता')] };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Lexicon for matra-length / nasalization suggestions
// ---------------------------------------------------------------------------
const EXTRA_WORDS = `
अ आ इ ई उ ऊ ऋ ए ऐ ओ औ अं अः
म मेरो मेरा मेरी हामी हाम्रो हाम्रा हाम्री तिमी तिम्रो तिम्रा तिम्री
तपाईं तपाईंको तपाईंका तपाईंकी तपाईंलाई तपाईंले तपाईंसँग
ऊ उनी उनको उनका उनीहरू यो यी त्यो ती यहाँ त्यहाँ कहाँ जहाँ
सबै सबैले सबैलाई आफ्नो आफ्ना आफ्नी आफैं आफूलाई कोही केही जो जे जुन जसले जसको
मलाई हामीलाई तिमीलाई उसले उनले उनीहरूले यसले त्यसले यसको त्यसको यसमा त्यसमा
छ छन् छु छौ छौं छिन् थियो थिए थिइन् थिएन
हुन्छ हुन्छन् हुन्छु हुन्छौ हुन्छौं हुने हुनेछ हुनेछन् हुनुपर्छ हुनसक्छ
हो हुन् हुन होइन होइनन् भयो भए भई भएको भएका भएकी
गर्छ गर्छन् गर्छु गर्छौ गर्छौं गर्नु गर्न गरे गरेको गरेका गरेकी गर्दै गर्दा गरेर गर गरौं
गरिदिनु गरिदिनुहोस् गरिएको गरिएका गरिएको
जान्छ जान्छन् जान्छु जान्छौ जान्छौं जानु जाँदै जाँदा गए गएको गएका
आउँछ आउँछन् आउँछु आउँछौ आउँछौं आउनु आउँदा आउँदै आए आएको
खान्छ खान्छन् खान्छु खानु खाना खाए खाएको पिउँछ पिउनु पिए
पढ्छ पढ्छन् पढ्छु पढ्नु पढे पढेको पढाउनु पढाउँछ
लेख्छ लेख्छन् लेख्छु लेख्नु लेखे लेखेको
भन्छ भन्छन् भन्छु भन्नु भने भनेको सुन्छ सुन्छन् सुन्नु सुने सुनेको
हेर्छ हेर्छन् हेर्नु हेरे हेरेको देख्छ देख्छन् देख्नु देखे देखेको
दिन्छ दिन्छन् दिन्छु दिनु दिनुहोस् दिए दिएको दिएका लिन्छ लिन्छन् लिनु लिए लिएको
बस्छ बस्छन् बस्नु बसे बसेको उठ्छ उठ्नु उठे सुत्छ सुत्नु सुते
खेल्छ खेल्छन् खेल्नु खेले खेल
लाग्छ लाग्यो लागेको लागे पर्छ पर्छन् पर्नु पर्‍यो परेको
चाहिन्छ चाहिने चाहिएको पाउँछ पाउनु पाए पाएको पाउँदा
बन्छ बन्नु बने बनेको रहन्छ रहनु रहेको राख्छ राख्नु राखे राखेको
थप्छ थप्नु थपे घट्छ घट्नु बढ्छ बढ्नु बढे बढ्ने
छेउ भित्र बाहिर माथि तल अगाडि पछाडि बीच नजिक टाढा सँग सँगै बिना लागि बारे अनुसार मार्फत देखि सम्म साथ सहित पछि अघि
जब तब अब अहिले आज भोलि हिजो दिन रात बिहान बेलुका दिउँसो साँझ बेला समय
वर्ष महिना हप्ता घण्टा मिनेट सेकेन्ड जना वटा थोरै धेरै सबैभन्दा अत्यन्त निकै एकदम
पनि नि त चाहिँ तर तथापि किनभने त्यसैले यसैले अथवा वा र अनि फेरि मात्र मात्रै नै
कहिलेकाहीँ कहिल्यै सधैं प्रायः अवश्य पक्कै शायद होला होलान्
नेपाली नेपालको नेपालमा नेपालबाट नेपालीहरू भाषा संस्कृति इतिहास भूगोल राजनीति अर्थ शिक्षा स्वास्थ्य प्रविधि
इन्टरनेट कम्प्युटर मोबाइल फोन सन्देश इमेल कागज कलम पेन्सिल स्कुल कलेज विश्वविद्यालय
परीक्षा नतिजा प्रश्न उत्तर अध्यापक शिक्षिका विद्यार्थिनी कक्षा पुस्तकालय
खेल खेलाडी फुटबल क्रिकेट भोलिबल गीत संगीत कला चलचित्र समाचार पत्रिका रेडियो टेलिभिजन
यात्रा बाटो सडक गाडी बस टेम्पो मोटरसाइकल साइकल हवाईजहाज
आकाश मौसम घाम पानी वर्षा हावा बादल हिमाल पहाड डाँडा खोला नदी ताल सागर जङ्गल रूख फूल पात घाँस माटो ढुङ्गा
सुन चाँदी फलाम तामा काठ घर कोठा ढोका झ्याल छत आँगन बगैंचा गाउँ शहर बजार पसल दोकान
अस्पताल स्वास्थ्यकर्मी डाक्टर नर्स औषधि रोग ज्वरो रुघा खोकी दुखाइ आराम
परिवार बुबा आमा छोरा छोरी दाजु भाइ दिदी बहिनी हजुरबुबा हजुरआमा मामा मामी काका काकी साथी साथीहरू छिमेकी
मान्छे मानिस मानिसहरू केटा केटी पुरुष महिला बालबालिका बच्चा बूढा बूढी युवा युवती किसान मजदुर कर्मचारी अधिकारी
नेता मन्त्री प्रधानमन्त्री राजा रानी सरकार देश राष्ट्र नागरिक अधिकार कर्तव्य कानुन न्याय शान्ति सुरक्षा
विकास निर्माण योजना कार्यक्रम बैठक निर्णय प्रतिवेदन लेख कविता कथा निबन्ध उपन्यास पत्र सम्झना सपना आशा विश्वास
माया प्रेम मित्रता खुसी दुःख रिस डर आँसु हाँसो मुस्कान जीवन मृत्यु जन्म विवाह चाड पर्व दशैं तिहार छठ ल्होसार ईद क्रिसमस
नयाँ वर्ष शुभकामना बधाई धन्यवाद कृपया माफ गल्ती सही गलत
राम्रो नराम्रो सुन्दर सफा फोहोर ठूलो सानो लामो छोटो मीठो पिरो नुनिलो अमिलो तातो चिसो गर्म रमाइलो
महत्त्वपूर्ण आवश्यक जरुरी सजिलो कठिन छिटो ढिलो बलियो कमजोर बुद्धिमान मेहनती अल्छी इमानदार दयालु नम्र
उदास व्यस्त खाली पूरा आधा सस्तो महँगो पुरानो ताजा सुक्खा भिजेको उज्यालो अँध्यारो गहिरो उथलो फराकिलो साँघुरो
उच्च निम्न भित्री बाहिरी माथिल्लो तल्लो अगाडिको पछाडिको बायाँ दायाँ सिधा घुमाउरो
केहीजना थोरैजना धेरैजसो मूला फुल अनुसार
नाश्ता बगैंचा बगैचा घमण्ड संघर्ष शंका अगस्ट स्टाइल कयौँ हाम्रै तिम्रै मेरै तेरै
उसकै उनकै यसकै त्यसकै समात समात्नु सधैं छैन छैनौ छैनन् छैनस् हैन हैनन् होइनन् होइनौ
थिएन थिएनन् थिएँ थियौ थियौँ थिइनँ थिइन् थिए थियो थिएनौ होलान् होलिन् होलास् होलौँ
`.trim().split(/\s+/);

function tokenizeWords(text) {
  const out = [];
  for (const m of text.matchAll(TOKEN_RE)) {
    let w = m[0];
    while (w && isJoiner(w[w.length - 1])) w = w.slice(0, -1);
    if (w.length >= 2 && [...w].some(isLetter) && !/^[\u0966-\u096F]+$/.test(w)) {
      out.push(w);
    }
  }
  return out;
}

const LEXICON = new Set();
for (const lesson of TYPING_LESSONS) {
  for (const item of lesson.items) {
    for (const w of tokenizeWords(item.ne)) {
      const nw = normalizeWord(w);
      if (nw.length >= 2) LEXICON.add(nw);
    }
  }
}
for (const w of EXTRA_WORDS) {
  if (w && w.length >= 2) LEXICON.add(normalizeWord(w));
}
// Explicitly keep common valid variants out of the suggestion pool.
for (const w of ['मूला', 'फुल', 'हजुर', 'अनुसार']) LEXICON.add(w);

function skeleton(word) {
  let out = '';
  for (const c of word) {
    if (isConsonant(c) || isIndependentVowel(c) || c === VIRAMA || c === NUKTA) out += c;
  }
  return out;
}

const SKELETON_MAP = new Map();
for (const w of LEXICON) {
  const sk = skeleton(w);
  if (!sk) continue;
  if (!SKELETON_MAP.has(sk)) SKELETON_MAP.set(sk, []);
  SKELETON_MAP.get(sk).push(w);
}

const VOWEL_CONFUSIONS = new Set([
  'िी', 'ीि', 'ुू', 'ूु',
]);
const stripNasal = s => s.replace(/[\u0900\u0901\u0902]/g, '');

function similarWord(a, b) {
  if (a === b) return false;
  const ca = stripNasal(a);
  const cb = stripNasal(b);
  // Only nasalization differs (e.g. आखा → आँखा, गाउ → गाउँ).
  if (ca === cb) return true;
  if (ca.length !== cb.length) return false;
  let diffs = 0;
  for (let i = 0; i < ca.length; i++) {
    if (ca[i] !== cb[i]) {
      if (!VOWEL_CONFUSIONS.has(ca[i] + cb[i])) return false;
      diffs++;
      if (diffs > 2) return false;
    }
  }
  return diffs > 0;
}

function editDistance(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function lexiconFix(word) {
  const w = normalizeWord(word);
  if (LEXICON.has(w)) return null;
  if ([...w].filter(isLetter).length < 2) return null;
  const candidates = SKELETON_MAP.get(skeleton(w));
  if (!candidates || !candidates.length) return null;
  const matches = candidates
    .filter(cand => similarWord(w, cand))
    .sort((a, b) => editDistance(w, a) - editDistance(w, b) || a.localeCompare(b, 'ne'))
    .slice(0, 3);
  if (!matches.length) return null;
  return { reason: 'Matra length or nasal sound', suggestions: matches };
}

// ---------------------------------------------------------------------------
// Full vocabulary (lazy-loaded compact dictionary) + inflection-aware lookup
// ---------------------------------------------------------------------------
// The dictionary asset is built by scripts/build-nepali-lexicon.mjs from the
// Varnavinyas word list (MIT / Apache-2.0). It is fetched only when the canvas
// opens, so the rest of the app and typing lessons stay lightweight/offline.
const DICT_WORDS = new Set();
let vocabState = 'idle'; // idle | loading | ready | error
let vocabLoadPromise = null;
let morphologyCache = new Map();
let suggestionIndex = null;
let suggestionCache = new Map();

export function getNepaliLexiconState() { return vocabState; }
export function isNepaliLexiconReady() { return vocabState === 'ready'; }

export function decodeFrontCoded(text) {
  const out = [];
  let prev = '';
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (line.length < 2) continue;
    const n = parseInt(line.slice(0, 2), 16);
    if (!Number.isFinite(n)) continue;
    const word = prev.slice(0, n) + line.slice(2);
    if (word) out.push(word);
    prev = word;
  }
  return out;
}

export function initVocabulary(words) {
  DICT_WORDS.clear();
  for (const rawWord of words || []) {
    const w = normalizeWord(rawWord);
    if (w) DICT_WORDS.add(w);
  }
  vocabState = 'ready';
  morphologyCache = new Map();
  suggestionIndex = null;
  suggestionCache = new Map();
}

export function loadNepaliLexicon(url = '/data/nepali-words.gz') {
  if (vocabState === 'ready') return Promise.resolve();
  if (vocabLoadPromise) return vocabLoadPromise;
  vocabState = 'loading';
  vocabLoadPromise = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Nepali lexicon request failed (${res.status})`);
      const buffer = await res.arrayBuffer();
      if (typeof DecompressionStream !== 'function') {
        throw new Error('gzip decompression is not supported in this browser');
      }
      const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
      const text = await new Response(stream).text();
      initVocabulary(decodeFrontCoded(text));
    } catch (err) {
      vocabState = 'error';
      vocabLoadPromise = null;
      throw err;
    }
  })();
  return vocabLoadPromise;
}

function hasStaticWord(w) {
  return LEXICON.has(w) || DICT_WORDS.has(w);
}

// Common multi-word postpositions / case endings. Stripping one and checking
// the base recursively handles चिठीमा, किताबहरूलाई, घरसम्मको, तिमीबिना, etc.
const POST_SUFFIXES = [
  'लाई', 'बाट', 'देखि', 'सम्म', 'सँग', 'सित', 'तिर', 'जस्तो', 'जस्तै',
  'जस्ता', 'जस्ती', 'भन्दा', 'माथि', 'तल', 'अघि', 'पछि', 'भित्र', 'बाहिर',
  'नजिक', 'टाढा', 'बिना', 'बारे', 'अनुसार', 'मार्फत', 'साथ', 'सहित',
  'द्वारा', 'हरू', 'सँगै', 'प्रति', 'बाहेक', 'मध्ये', 'बीच',
  'ले', 'को', 'का', 'की', 'मा', 'मै',
].sort((a, b) => b.length - a.length);

const PRESENT_SUFFIXES = [
  'दछिन्', 'दछन्', 'दछौँ', 'दछौं', 'दछौ', 'दछस्', 'दछु', 'दछ',
  'छौं', 'छौँ', 'छौ', 'छन्', 'छिन्', 'छस्', 'छु', 'छे', 'छ',
].sort((a, b) => b.length - a.length);

const NEGATIVE_SUFFIXES = [
  'दैनन्', 'दैनौँ', 'दैनौं', 'दैनौ', 'दैन', 'दिनन्', 'दिनौ', 'दिनँ',
  'दिन', 'दिएनन्', 'दिएन', 'दिए', 'दिने', 'दिन्छ',
  'न्नौँ', 'न्नौं', 'न्नन्', 'न्नौ', 'न्नँ', 'न्न',
].sort((a, b) => b.length - a.length);

const PAST_SUFFIXES = [
  'ियोस्', 'िएको', 'िएका', 'िएकी', 'िएर', 'िए', 'ेको', 'ेका', 'ेकी', 'ेकै',
  'ेर', 'ेँ', 'ें', 'े', 'एको', 'एका', 'एकी', 'एर', 'एँ', 'ए',
  '्यौँ', '्यौं', '्यौ', '्यो', 'यौँ', 'यौं', 'यौ', 'यो',
  'ँदै', 'ँदा', '्दै', '्दा', 'दै', 'दा', 'ौँ', 'ौं',
  'ओस्', 'ोस्', 'योस्', 'एनन्', 'एनौ', 'एन', 'ेनन्', 'ेनौ', 'ेन',
  'थेँ', 'थे', 'थ्यो', 'थिन्', 'लान्', 'लिन्', 'लास्',
  'िनँ', 'िनन्', 'िनौ', 'िनौँ', 'िन्',
  'इनँ', 'इनन्', 'इनौ', 'इनौँ', 'इन्', 'ऊ',
].sort((a, b) => b.length - a.length);

const IRREGULAR_VERB_STEMS = new Map(Object.entries({
  'गय': 'जानु', 'गइ': 'जानु', 'गए': 'जानु', 'ग': 'जानु', 'जा': 'जानु',
  'दिए': 'दिनु', 'दिल': 'दिनु', 'दि': 'दिनु', 'दिइ': 'दिनु', 'दे': 'दिनु',
  'लिए': 'लिनु', 'लि': 'लिनु', 'लिइ': 'लिनु', 'ले': 'लिनु',
  'पिए': 'पिउनु', 'पि': 'पिउनु', 'पिइ': 'पिउनु',
  'खाए': 'खानु', 'खा': 'खानु',
  'भए': 'हुनु', 'भइ': 'हुनु', 'भ': 'हुनु', 'हो': 'हुनु', 'छै': 'हुनु',
  'आए': 'आउनु', 'आइ': 'आउनु', 'आ': 'आउनु',
  'गरे': 'गर्नु', 'लागे': 'लाग्नु', 'रहे': 'रहनु',
}));

function verbStemCandidates(stem) {
  const out = new Set();
  const add = s => { if (s && letterCount(s) >= 2) out.add(s); };
  if (!stem) return out;
  if (IRREGULAR_VERB_STEMS.has(stem)) add(IRREGULAR_VERB_STEMS.get(stem));
  add(stem);

  if (stem.endsWith(VIRAMA)) {
    add(stem + 'नु');
    add(stem.slice(0, -1) + 'ु');
    if (stem.endsWith('िन्')) add(stem.slice(0, -3) + '्नु');
  } else if (/[\u0900\u0901\u0902]$/.test(stem)) {
    const base = stem.slice(0, -1);
    add(base + 'नु');
    add(base + '्नु');
    if (IRREGULAR_VERB_STEMS.has(base)) add(IRREGULAR_VERB_STEMS.get(base));
    if (base.endsWith(VIRAMA)) {
      add(base + 'नु');
      add(base.slice(0, -1) + 'ु');
    }
  } else if (stem.endsWith('न')) {
    add(stem + '्नु');
    add(stem + 'नु');
  } else if (/[अआइईउऊएऐओऔ\u093E-\u094C]$/.test(stem)) {
    add(stem + 'नु');
    add(stem + '्नु');
    if (stem.endsWith('ा')) add(stem + 'उनु');
  } else if (isLetter(stem[stem.length - 1])) {
    add(stem + '्नु');
    add(stem + 'नु');
  }
  return out;
}

function stemIsKnown(stem, depth) {
  for (const candidate of verbStemCandidates(stem)) {
    if (hasStaticWord(candidate) || isKnownStatic(candidate, depth + 1)) return true;
  }
  return false;
}

function knownBase(word, depth) {
  if (!word) return false;
  if (hasStaticWord(word)) return true;
  return isKnownStatic(word, depth + 1);
}

function isKnownStatic(word, depth = 0) {
  const w = normalizeWord(word);
  if (!w) return false;
  if (hasStaticWord(w)) return true;
  if (depth > 3 || letterCount(w) < 2) return false;
  if (morphologyCache.has(w)) return morphologyCache.get(w);
  // Guard against recursion while evaluating this word.
  morphologyCache.set(w, false);
  const ok = matchKnownWord(w, depth);
  morphologyCache.set(w, ok);
  return ok;
}

function matchKnownWord(w, depth) {
  // 1. Postposition / plural / case endings.
  for (const suffix of POST_SUFFIXES) {
    if (!w.endsWith(suffix) || w.length <= suffix.length) continue;
    const base = w.slice(0, -suffix.length);
    if (letterCount(base) >= 2 || ['म', 'तँ', 'उ', 'ऊ'].includes(base)) {
      if (knownBase(base, depth)) return true;
    }
    // उसँग / जसँग — overlapping स between pronoun and सँग.
    if (suffix === 'सँग' && w.length > 2) {
      const altBase = w.slice(0, -2);
      if (letterCount(altBase) >= 2 && knownBase(altBase, depth)) return true;
    }
  }

  // Infinitive/gerund without final ु (गर्न, राख्न, गुमाउन).
  if (w.endsWith('न') && hasStaticWord(w + 'ु')) return true;

  // Negative imperative न + verb (नछोड, नबस, नसोध).
  if (w.startsWith('न') && w.length > 2 && knownBase(w.slice(1), depth)) return true;

  // 2. Progressive: <verb-stem> + िरहे/िरह...
  const prog = /^(.+?)िरह(.*)$/.exec(w);
  if (prog) {
    const left = prog[1];
    const right = prog[2];
    if (letterCount(left) >= 1 && stemIsKnown(left, depth)) {
      if (right === '') return true;
      if (/^(?:ेको|ेका|ेकी|ेर|े|न्छ|न्छु|न्छन्|न्छौ|न्छौं|न्छौँ|नु|ने|ँदा|ँदै|्दा|्दै|यो|ए|एको|एका|एकी|एर)$/.test(right)) return true;
    }
  }

  // 3. Joined compound verbs: गर्नुपर्छ, बनाउनुभयो, गर्नुहोस्, गर्नुस्.
  let m = /^(.+?)(पर्छ|पर्छन्|पर्ने|पर्नेछ|पर्नेछन्|पर्‍यो|पर्‍यौ|पर्दैन|पर्दैनन्|पर्थ्यो|परेको|परेका|पर्दा|पर्नुपर्छ|पर्नु)$/.exec(w);
  if (m && m[1].endsWith('नु') && knownBase(m[1], depth)) return true;
  m = /^(.+?)(सक्छ|सक्छन्|सक्छु|सक्छौ|सक्छौं|सक्छौँ|सक्नु|सक्ने|सके|सक्दैन|सक्दैनन्)$/.exec(w);
  if (m && knownBase(m[1], depth)) return true;
  m = /^(.+?नु)(हुन्छ|हुन्छन्|हुन्छु|हुन्छौ|हुन्छौं|हुन्छौँ|हुने|हुनु|होस्|हुन|हुन्|हुदैन|हुँदैन|भयो|भए|भएका|भएको|भएकी|भइन्|भएन)$/.exec(w);
  if (m && knownBase(m[1], depth)) return true;
  if (w.endsWith('होस्') && w.length > 4) {
    const base = w.slice(0, -3);
    if (base.endsWith('नु') && knownBase(base, depth)) return true;
  }
  if (w.endsWith('नुस्') && w.length > 4 && knownBase(w.slice(0, -2), depth)) return true;

  // 4. Negative verb forms.
  for (const suffix of NEGATIVE_SUFFIXES) {
    if (!w.endsWith(suffix) || w.length <= suffix.length) continue;
    const stem = w.slice(0, -suffix.length);
    if (letterCount(stem) >= 1 && stemIsKnown(stem, depth)) return true;
  }

  // 5. Present / future forms: <stem> + छ...
  for (const suffix of PRESENT_SUFFIXES) {
    if (!w.endsWith(suffix) || w.length <= suffix.length) continue;
    const stem = w.slice(0, -suffix.length);
    if (letterCount(stem) >= 2 && stemIsKnown(stem, depth)) return true;
  }

  // 6. Past, participle, hortative and imperative forms.
  for (const suffix of PAST_SUFFIXES) {
    if (!w.endsWith(suffix) || w.length <= suffix.length) continue;
    const stem = w.slice(0, -suffix.length);
    if (letterCount(stem) < 1) continue;
    if (IRREGULAR_VERB_STEMS.has(stem) && knownBase(IRREGULAR_VERB_STEMS.get(stem), depth)) return true;
    if (stemIsKnown(stem, depth)) return true;
  }

  // Irregular past stems followed by endings (गयौँ, दिएन, आएन ...).
  for (const [stemKey, infinitive] of IRREGULAR_VERB_STEMS) {
    if (!w.startsWith(stemKey) || w.length <= stemKey.length) continue;
    const rest = w.slice(stemKey.length);
    if (/^(?:ँ|ं|ौ|ौँ|ौं|न्|यो|यौ|यौँ|यौं|ए|एको|एका|एकी|एर|इन्|इन|िए|ि|े|नु|ने)$/.test(rest)) {
      if (knownBase(infinitive, depth)) return true;
    }
  }

  // Adjective plural / feminine forms from the -ो stem (ठूला, राम्री).
  if (w.endsWith('ा') || w.endsWith('ी')) {
    if (hasStaticWord(w.slice(0, -1) + 'ो')) return true;
  }

  // 7. Compound words built from two known parts (त्यतिबेला, त्यसैगरी ...).
  if (depth < 2 && letterCount(w) >= 5) {
    const chars = [...w];
    for (let i = 2; i <= chars.length - 2; i++) {
      const a = chars.slice(0, i).join('');
      const b = chars.slice(i).join('');
      if (letterCount(a) >= 2 && letterCount(b) >= 2
        && (letterCount(a) >= 3 || letterCount(b) >= 3)
        && !a.endsWith(VIRAMA)
        && knownBase(a, depth) && knownBase(b, depth)) {
        return true;
      }
    }
  }
  return false;
}

function isKnownWord(word, userSet) {
  const w = normalizeWord(word);
  if (!w) return false;
  if (userSet && userSet.has(w)) return true;
  return isKnownStatic(w, 0);
}

// ---------------------------------------------------------------------------
// Vocabulary suggestions — phonetic bucket + edit distance 1 + weighted
// Damerau-Levenshtein ranking tuned for Devanagari matra/nasal confusions.
// ---------------------------------------------------------------------------
const PHON_INDEPENDENT = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ऋ': 'ri', 'ॠ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au' };
const PHON_MATRA = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'ॄ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': '', 'ँ': '', 'ः': '', '्': '', '़': '', 'ॅ': 'a', 'ॉ': 'o' };
const PHON_CONS = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng', 'च': 'c', 'छ': 'ch', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'b', 'श': 's', 'ष': 's', 'स': 's', 'ह': 'h' };

function phoneticKey(word) {
  let out = '';
  for (const c of word) {
    if (PHON_CONS[c] != null) out += PHON_CONS[c];
    else if (PHON_INDEPENDENT[c] != null) out += PHON_INDEPENDENT[c];
    else if (PHON_MATRA[c] != null) out += PHON_MATRA[c];
    else out += c;
  }
  return out.replace(/(.)\1+/g, '$1');
}

const VOWEL_SIGN_CHARS = 'ािीुूृॄेैोौंँः्';
const VOWEL_CONFUSION_PAIRS = new Set(['िी', 'ीि', 'ुू', 'ूु', 'ंँ', 'ँं', 'ेै', 'ैे', 'ोौ', 'ौो']);
const CONSONANT_CONFUSION_PAIRS = new Set([
  'शष', 'षश', 'सश', 'शस', 'षस', 'सष', 'बव', 'वब', 'नण', 'णन',
  'तट', 'टत', 'ठथ', 'थठ', 'डद', 'दड', 'ढध', 'धढ', 'डढ', 'ढड',
]);
const isVowelSignChar = c => VOWEL_SIGN_CHARS.includes(c);

function substitutionCost(a, b) {
  if (a === b) return 0;
  const pair = a + b;
  if (VOWEL_CONFUSION_PAIRS.has(pair)) return 0.35;
  if (CONSONANT_CONFUSION_PAIRS.has(pair)) return 0.45;
  if (a === VIRAMA || b === VIRAMA) return 0.55;
  if (isVowelSignChar(a) && isVowelSignChar(b)) return 0.6;
  if (isVowelSignChar(a) || isVowelSignChar(b)) return 0.65;
  return 1;
}
function insertionCost(c) {
  if (c === VIRAMA) return 0.5;
  if (isVowelSignChar(c)) return 0.45;
  return 1;
}

function weightedDamerau(a, b) {
  const A = [...a];
  const B = [...b];
  const m = A.length;
  const n = B.length;
  if (!m) return B.reduce((sum, c) => sum + insertionCost(c), 0);
  if (!n) return A.reduce((sum, c) => sum + insertionCost(c), 0);
  let prev2 = null;
  let prev = new Array(n + 1).fill(0);
  for (let j = 1; j <= n; j++) prev[j] = prev[j - 1] + insertionCost(B[j - 1]);
  for (let i = 1; i <= m; i++) {
    const cur = new Array(n + 1).fill(0);
    cur[0] = prev[0] + insertionCost(A[i - 1]);
    for (let j = 1; j <= n; j++) {
      let v = Math.min(
        prev[j] + insertionCost(A[i - 1]),
        cur[j - 1] + insertionCost(B[j - 1]),
        prev[j - 1] + substitutionCost(A[i - 1], B[j - 1]),
      );
      if (i > 1 && j > 1 && prev2 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 0.7);
      }
      cur[j] = v;
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

const SUGGEST_ALPHABET = Array.from(
  'अआइईउऊएऐओऔकखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहािीुूृेैोौंँः्'
);

function getSuggestionIndex() {
  if (suggestionIndex) return suggestionIndex;
  const index = new Map();
  const add = w => {
    const key = phoneticKey(w);
    if (!key) return;
    let bucket = index.get(key);
    if (!bucket) { bucket = []; index.set(key, bucket); }
    bucket.push(w);
  };
  for (const w of LEXICON) add(w);
  if (vocabState === 'ready') {
    for (const w of DICT_WORDS) {
      if (!LEXICON.has(w)) add(w);
    }
  }
  suggestionIndex = index;
  return index;
}

export function suggestNepaliWords(word, limit = 5) {
  const w = normalizeWord(word);
  if (!w) return [];
  if (suggestionCache.has(w)) return suggestionCache.get(w).slice(0, limit);

  const maxDistance = Math.max(1.25, Math.min(3.2, [...w].length * 0.5));
  const scored = new Map();
  const consider = candidate => {
    if (!candidate || candidate === w || scored.has(candidate)) return;
    if (!hasStaticWord(candidate)) return;
    const distance = weightedDamerau(w, candidate);
    if (distance <= maxDistance) scored.set(candidate, distance);
  };

  for (const candidate of getSuggestionIndex().get(phoneticKey(w)) || []) consider(candidate);

  const chars = [...w];
  // Edit distance 1: deletion.
  for (let i = 0; i < chars.length; i++) {
    consider(chars.slice(0, i).concat(chars.slice(i + 1)).join(''));
  }
  // Transposition of adjacent characters.
  for (let i = 0; i < chars.length - 1; i++) {
    if (chars[i] === chars[i + 1]) continue;
    const copy = chars.slice();
    [copy[i], copy[i + 1]] = [copy[i + 1], copy[i]];
    consider(copy.join(''));
  }
  // Replacement.
  for (let i = 0; i < chars.length; i++) {
    for (const ch of SUGGEST_ALPHABET) {
      if (ch === chars[i]) continue;
      const copy = chars.slice();
      copy[i] = ch;
      consider(copy.join(''));
    }
  }
  // Insertion.
  for (let i = 0; i <= chars.length; i++) {
    for (const ch of SUGGEST_ALPHABET) {
      consider(chars.slice(0, i).concat([ch], chars.slice(i)).join(''));
    }
  }

  const wlen = chars.length;
  const sorted = [...scored.entries()]
    .sort((a, b) => {
      const scoreA = a[1] - (LEXICON.has(a[0]) ? 0.05 : 0);
      const scoreB = b[1] - (LEXICON.has(b[0]) ? 0.05 : 0);
      return scoreA - scoreB
        || Math.abs([...a[0]].length - wlen) - Math.abs([...b[0]].length - wlen)
        || a[0].localeCompare(b[0], 'ne');
    })
    .slice(0, 5)
    .map(([candidate]) => candidate);

  suggestionCache.set(w, sorted);
  return sorted.slice(0, limit);
}

// ---------------------------------------------------------------------------
// Whole-text grammar rules (joined verb forms)
// ---------------------------------------------------------------------------
const JOIN_VERB_RE = /([\u0900-\u0963\u0966-\u097F\u200c\u200d]+नु)[ \t]+(पर्छ|पर्ने|पर्नेछ|पर्नेछन्|पर्‍यो|पर्दैन|पर्थ्यो|परेको|पर्नुपर्छ)/g;

const PRIORITY = { unicode: 0, grammar: 1, spelling: 2, lexicon: 3, vocabulary: 4 };

export function proofreadNepali(text, options = {}) {
  const src = String(text ?? '');
  const raw = [];
  const userSet = new Set();
  if (options.userWords) {
    for (const u of options.userWords) {
      const nw = normalizeWord(u);
      if (nw) userSet.add(nw);
    }
  }

  for (const m of src.matchAll(TOKEN_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    let word = m[0];
    while (word && isJoiner(word[word.length - 1])) {
      word = word.slice(0, -1);
    }
    const trimmedEnd = start + word.length;
    if (word.length < 1 || ![...word].some(isLetter)) continue;
    if (/^[\u0966-\u096F]+$/.test(word)) continue;

    const ortho = analyzeOrthography(word);
    if (ortho) {
      raw.push({
        start, end: trimmedEnd, word, type: 'unicode',
        reason: ortho.reason,
        suggestions: uniq(ortho.suggestions).filter(s => s && s !== word).slice(0, 3),
        priority: PRIORITY.unicode,
      });
      continue;
    }

    const rule = ruleFix(word);
    if (rule) {
      raw.push({
        start, end: trimmedEnd, word, type: 'spelling',
        reason: rule.reason,
        suggestions: uniq(rule.suggestions).filter(s => s && s !== word).slice(0, 3),
        priority: PRIORITY.spelling,
      });
      continue;
    }

    if (vocabState === 'ready') {
      const nw = normalizeWord(word);
      if (letterCount(nw) < 2) continue;
      if (isKnownWord(nw, userSet)) continue;
      const suggestions = suggestNepaliWords(nw, 5);
      const wordSkeleton = skeleton(nw);
      const matraOrNasal = suggestions.some(s =>
        similarWord(nw, s) || (wordSkeleton && skeleton(s) === wordSkeleton)
      );
      raw.push({
        start, end: trimmedEnd, word,
        type: matraOrNasal ? 'spelling' : 'vocabulary',
        reason: matraOrNasal ? 'Matra length or nasal sound' : 'Word not found in dictionary',
        suggestions,
        priority: matraOrNasal ? PRIORITY.lexicon : PRIORITY.vocabulary,
      });
      continue;
    }

    if (userSet.has(normalizeWord(word))) continue;
    const lex = lexiconFix(word);
    if (lex) {
      raw.push({
        start, end: trimmedEnd, word, type: 'spelling',
        reason: lex.reason,
        suggestions: uniq(lex.suggestions).filter(s => s && s !== word).slice(0, 3),
        priority: PRIORITY.lexicon,
      });
    }
  }

  for (const m of src.matchAll(JOIN_VERB_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    const joined = m[1] + m[2];
    raw.push({
      start, end, word: m[0], type: 'grammar',
      reason: 'These words are written joined',
      suggestions: [joined],
      priority: PRIORITY.grammar,
    });
  }

  raw.sort((a, b) => a.start - b.start || a.priority - b.priority || b.end - a.end);

  const issues = [];
  let lastEnd = -1;
  for (const issue of raw) {
    if (issue.start < lastEnd) continue;
    if (!issue.suggestions.length && issue.type !== 'vocabulary') continue;
    lastEnd = issue.end;
    delete issue.priority;
    issues.push(issue);
  }
  return { issues };
}

// Apply the primary suggestion for every issue (right-to-left so offsets stay valid).
export function applyCorrections(text, issues) {
  let out = String(text ?? '');
  const sorted = [...issues].sort((a, b) => b.start - a.start);
  for (const issue of sorted) {
    const suggestion = issue.suggestions?.[0];
    if (suggestion == null) continue;
    out = out.slice(0, issue.start) + suggestion + out.slice(issue.end);
  }
  return out;
}
