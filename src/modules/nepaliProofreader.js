// Nepali Proofreader — offline rule-based Unicode / spelling / grammar checker.
// Pure logic (no browser APIs) so it can be tested in Node.
//
// It detects:
//   1. Malformed Unicode / wrong matra & sign order (e.g. िक → कि, कंा → कां)
//   2. Common Nepali spelling mistakes (हरु → हरू, तपाईको → तपाईंको, छन → छन् …)
//   3. Grammar / spacing rules (गर्नु पर्छ → गर्नुपर्छ, हामीसंग → हामीसँग)
//   4. Short/long matra & nasalization slips using the built-in lexicon
//      (पानि → पानी, बहिनि → बहिनी, गाउं → गाउँ …)
//
// Every issue carries non-overlapping [start, end) offsets plus one or more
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
    for (const w of tokenizeWords(item.ne)) LEXICON.add(w.normalize('NFC'));
  }
}
for (const w of EXTRA_WORDS) {
  if (w && w.length >= 2) LEXICON.add(w.normalize('NFC'));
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
  const w = word.normalize('NFC');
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
// Whole-text grammar rules (joined verb forms)
// ---------------------------------------------------------------------------
const JOIN_VERB_RE = /([\u0900-\u0963\u0966-\u097F\u200c\u200d]+नु)[ \t]+(पर्छ|पर्ने|पर्नेछ|पर्नेछन्|पर्‍यो|पर्दैन|पर्थ्यो|परेको|पर्नुपर्छ)/g;

const PRIORITY = { unicode: 0, grammar: 1, spelling: 2, lexicon: 3 };

export function proofreadNepali(text) {
  const src = String(text ?? '');
  const raw = [];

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
    if (!issue.suggestions.length) continue;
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
