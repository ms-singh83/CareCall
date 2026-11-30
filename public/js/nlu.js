// CareCall – offline natural-language understanding for Hindi, Hinglish, Punjabi and English.
// Works fully in the browser (no network). Used directly when the AI layer is not configured,
// and as a fallback when the AI call fails. Also importable from Node for tests.

// ---------- Script normalisation (Devanagari / Gurmukhi -> Roman keywords) ----------
const MAP = {
  // Hindi (Devanagari)
  'कल': 'kal', 'आज': 'aaj', 'परसों': 'parson', 'परसो': 'parson', 'सुबह': 'subah', 'सुबहा': 'subah', 'सवेरे': 'savere',
  'शाम': 'shaam', 'रात': 'raat', 'दोपहर': 'dopahar', 'बजे': 'baje', 'बजकर': 'bajkar', 'मिनट': 'minute',
  'याद': 'yaad', 'दिलाना': 'dilana', 'दिलाओ': 'dilao', 'दिला': 'dila', 'दिलाइए': 'dilaiye', 'दिलाएं': 'dilaye', 'दिलाना।': 'dilana',
  'रिमाइंडर': 'reminder', 'रिमाइंड': 'remind', 'अलार्म': 'alarm', 'सेट': 'set', 'करो': 'karo', 'कर': 'kar', 'करें': 'karein',
  'करना': 'karna', 'दीजिए': 'dijiye', 'दो': 'do', 'देना': 'dena', 'दे': 'de',
  'फोन': 'phone', 'फ़ोन': 'phone', 'कॉल': 'call', 'काल': 'call', 'लगाओ': 'lagao', 'लगा': 'laga', 'लगाना': 'lagana', 'लगाइए': 'lagaiye',
  'मिलाओ': 'milao', 'बात': 'baat', 'कराओ': 'karao', 'करवाओ': 'karwao',
  'बेटी': 'beti', 'बिटिया': 'beti', 'बेटा': 'beta', 'बेटे': 'bete', 'बहू': 'bahu', 'पोता': 'pota', 'पोती': 'poti',
  'पत्नी': 'patni', 'पति': 'pati', 'भाई': 'bhai', 'बहन': 'behen', 'दीदी': 'didi', 'पड़ोसी': 'padosi', 'पड़ोसन': 'padosan', 'दोस्त': 'dost',
  'डॉक्टर': 'doctor', 'डाक्टर': 'doctor', 'डॉ': 'doctor', 'डॉ.': 'doctor', 'दवाई': 'dawai', 'दवा': 'dawa', 'गोली': 'goli',
  'नोट': 'note', 'लिखो': 'likho', 'लिख': 'likh', 'लिखना': 'likhna', 'लिखिए': 'likhiye', 'लो': 'lo', 'रिकॉर्ड': 'record',
  'सुनाओ': 'sunao', 'सुनाइए': 'sunaiye', 'सुना': 'suna', 'पढ़ो': 'padho', 'पढ़कर': 'padhkar', 'पढ़िए': 'padhiye',
  'बताओ': 'batao', 'बताइए': 'bataiye', 'बता': 'bata', 'क्या': 'kya', 'काम': 'kaam', 'कार्यक्रम': 'karyakram', 'प्लान': 'plan',
  'मेरे': 'mere', 'मेरी': 'meri', 'मेरा': 'mera', 'मुझे': 'mujhe', 'हटाओ': 'hatao', 'हटा': 'hata', 'हटाइए': 'hataiye', 'मिटाओ': 'mitao',
  'डिलीट': 'delete', 'कैंसिल': 'cancel', 'बदलो': 'badlo', 'बदल': 'badal', 'बदलिए': 'badliye',
  'चेकलिस्ट': 'checklist', 'लिस्ट': 'list', 'सूची': 'suchi', 'सामान': 'samaan', 'मदद': 'madad', 'बचाओ': 'bachao', 'इमरजेंसी': 'emergency',
  'हाँ': 'haan', 'हां': 'haan', 'जी': 'ji', 'ठीक': 'theek', 'नहीं': 'nahi', 'नही': 'nahi', 'ना': 'na', 'मत': 'mat', 'रुको': 'ruko', 'सही': 'sahi', 'बिल्कुल': 'bilkul',
  'साढ़े': 'sadhe', 'साढे': 'sadhe', 'सवा': 'sava', 'पौने': 'paune', 'डेढ़': 'dedh', 'ढाई': 'dhai',
  'एक': 'ek', 'तीन': 'teen', 'चार': 'char', 'पांच': 'paanch', 'पाँच': 'paanch', 'छह': 'chhah', 'छः': 'chhah', 'सात': 'saat',
  'आठ': 'aath', 'नौ': 'nau', 'दस': 'das', 'ग्यारह': 'gyarah', 'बारह': 'barah',
  'रोज़': 'roz', 'रोज': 'roz', 'रोजाना': 'rozana', 'हर': 'har', 'दिन': 'din',
  'सोमवार': 'somvar', 'मंगलवार': 'mangalvar', 'बुधवार': 'budhvar', 'गुरुवार': 'guruvar', 'शुक्रवार': 'shukravar', 'शनिवार': 'shanivar', 'रविवार': 'ravivar', 'इतवार': 'itvaar',
  'तारीख': 'tarikh', 'तारीख़': 'tarikh', 'है': 'hai', 'हैं': 'hain', 'को': 'ko', 'का': 'ka', 'की': 'ki', 'के': 'ke', 'में': 'mein', 'और': 'aur',
  'वाला': 'wala', 'वाली': 'wali', 'बनाओ': 'banao', 'बना': 'bana', 'बनाइए': 'banaiye', 'भेजो': 'bhejo', 'भेज': 'bhej', 'परिवार': 'parivar',
  'हालचाल': 'haalchaal', 'मैसेज': 'message', 'संदेश': 'sandesh', 'नमस्ते': 'namaste', 'नमस्कार': 'namaskar', 'धन्यवाद': 'dhanyavaad', 'शुक्रिया': 'shukriya',
  'मैं': 'main', 'हूं': 'hoon', 'हूँ': 'hoon', 'से': 'se', 'आप': 'aap', 'तुम': 'tum', 'सकती': 'sakti', 'सकते': 'sakte', 'ओके': 'ok',
  // Punjabi (Gurmukhi)
  'ਕੱਲ੍ਹ': 'kal', 'ਕੱਲ': 'kal', 'ਅੱਜ': 'aaj', 'ਪਰਸੋਂ': 'parson', 'ਸਵੇਰੇ': 'savere', 'ਸਵੇਰ': 'savere', 'ਸ਼ਾਮ': 'shaam', 'ਸ਼ਾਮੀਂ': 'shaam',
  'ਰਾਤ': 'raat', 'ਦੁਪਹਿਰ': 'dopahar', 'ਵਜੇ': 'baje', 'ਯਾਦ': 'yaad', 'ਕਰਾਉਣਾ': 'dilana', 'ਕਰਵਾਉਣਾ': 'dilana', 'ਕਰਾਇਓ': 'dilana', 'ਦਿਵਾਉਣਾ': 'dilana',
  'ਧੀ': 'beti', 'ਕੁੜੀ': 'beti', 'ਪੁੱਤ': 'beta', 'ਪੁੱਤਰ': 'beta', 'ਮੁੰਡਾ': 'beta', 'ਫ਼ੋਨ': 'phone', 'ਫੋਨ': 'phone', 'ਕਾਲ': 'call', 'ਲਾਓ': 'lagao', 'ਲਾ': 'laga', 'ਮਿਲਾਓ': 'milao',
  'ਕਰੋ': 'karo', 'ਕਰ': 'kar', 'ਦਿਓ': 'do', 'ਹਾਂ': 'haan', 'ਹਾਂਜੀ': 'haan', 'ਜੀ': 'ji', 'ਨਹੀਂ': 'nahi', 'ਨਾ': 'na', 'ਠੀਕ': 'theek',
  'ਨੋਟ': 'note', 'ਲਿਖੋ': 'likho', 'ਲਿਖ': 'likh', 'ਸੁਣਾਓ': 'sunao', 'ਦੱਸੋ': 'batao', 'ਪੜ੍ਹੋ': 'padho',
  'ਦਵਾਈ': 'dawai', 'ਡਾਕਟਰ': 'doctor', 'ਕੀ': 'kya', 'ਕੰਮ': 'kaam', 'ਮੇਰੀ': 'meri', 'ਮੇਰੇ': 'mere', 'ਮੇਰਾ': 'mera', 'ਮੈਨੂੰ': 'mujhe',
  'ਮਦਦ': 'madad', 'ਬਚਾਓ': 'bachao', 'ਹਟਾਓ': 'hatao', 'ਬਦਲੋ': 'badlo', 'ਸੂਚੀ': 'suchi', 'ਲਿਸਟ': 'list', 'ਬਣਾਓ': 'banao',
  'ਹੈ': 'hai', 'ਹਨ': 'hain', 'ਨੂੰ': 'ko', 'ਦਾ': 'ka', 'ਦੀ': 'ki', 'ਦੇ': 'ke', 'ਤੇ': 'aur', 'ਅਤੇ': 'aur', 'ਰੋਜ਼': 'roz', 'ਹਰ': 'har', 'ਦਿਨ': 'din',
  'ਸਤਿ': 'sat', 'ਸ੍ਰੀ': 'sri', 'ਅਕਾਲ': 'akal', 'ਪਰਿਵਾਰ': 'parivar', 'ਭੇਜੋ': 'bhejo', 'ਸਾਢੇ': 'sadhe', 'ਸਵਾ': 'sava', 'ਪੌਣੇ': 'paune',
  // Roman spelling variants
  'bje': 'baje', 'baj': 'baje', 'vaje': 'baje', 'wajje': 'baje', 'baje.': 'baje', 'sham': 'shaam', 'subha': 'subah', 'subeh': 'subah', 'sawere': 'savere',
  'yad': 'yaad', 'dilaana': 'dilana', 'dilado': 'dila', 'fon': 'phone', 'fone': 'phone', 'dr': 'doctor', 'daktar': 'doctor',
  'nahin': 'nahi', 'nai': 'nahi', 'haa': 'haan', 'han': 'haan', 'haanji': 'haan', 'hanji': 'haan', 'thik': 'theek', 'okay': 'ok',
  'rozana': 'rozana', 'kaal': 'kal', 'kall': 'kal', 'aj': 'aaj', 'tomorow': 'tomorrow', 'tommorow': 'tomorrow', 'remainder': 'reminder',
  'saade': 'sadhe', 'saadhe': 'sadhe', 'sade': 'sadhe', 'savaa': 'sava', 'pone': 'paune', 'dhaai': 'dhai', 'dedh': 'dedh', 'derh': 'dedh',
};

const NUM_WORDS = {
  ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, chaar: 4, four: 4, paanch: 5, panch: 5, five: 5,
  chhah: 6, chhe: 6, cheh: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9, das: 10, ten: 10,
  gyarah: 11, gyara: 11, eleven: 11, barah: 12, baarah: 12, bara: 12, twelve: 12,
};
const NUM = `(\\d{1,2}|${Object.keys(NUM_WORDS).join('|')})`;
const num = (x) => (/^\d+$/.test(x) ? +x : NUM_WORDS[x]);

const WEEKDAYS = {
  ravivar: 0, itvaar: 0, itwar: 0, sunday: 0, somvar: 1, monday: 1, mangalvar: 2, tuesday: 2, budhvar: 3, wednesday: 3,
  guruvar: 4, veervar: 4, brihaspativar: 4, thursday: 4, shukravar: 5, friday: 5, shanivar: 6, saturday: 6,
};
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const monthIdx = (m) => MONTHS.findIndex((x) => x.startsWith(m.slice(0, 3)));

export const RELATIONS = {
  daughter: ['beti', 'bitiya', 'daughter', 'ladki', 'dhee', 'dhi', 'kudi'],
  son: ['beta', 'bete', 'son', 'ladka', 'putt', 'puttar', 'munda'],
  doctor: ['doctor', 'daktar', 'vaidya'],
  neighbour: ['padosi', 'padosan', 'neighbour', 'neighbor', 'gwandi'],
  wife: ['patni', 'wife', 'biwi', 'gharwali'],
  husband: ['pati', 'husband', 'gharwala'],
  brother: ['bhai', 'brother', 'veer', 'bhaiya'],
  sister: ['behen', 'bahan', 'sister', 'didi', 'bhain'],
  grandson: ['pota', 'grandson', 'dohta', 'nati'],
  granddaughter: ['poti', 'granddaughter', 'dohti', 'natin'],
  daughter_in_law: ['bahu', 'daughter-in-law'],
  friend: ['dost', 'friend', 'mitra', 'saheli'],
  other: [],
};

const FILLER = new Set(`hai hain ka ki ke ko mujhe muje mujhko mere mera meri me mein main to at on for please plz pls ji the a an set
 karo kar karna kardo kariye karein karen karde do dena de dijiye dijie diya reminder reminders remind yaad dila dilana dilao dilaiye dilaye
 about that i have has need my wala wali ek alarm lagao laga lagana rakho rakh bhi ok zara jara baje bajkar also bata batana batao
 kijiye hoga hogi tha kuch apna apni is ye yeh woh wo vo please. , aur and or se par pe bhai na ki. hain. hai. me. note notes likho likh likhna
 likhiye lo le likhlo record save karlo banao bana banaiye checklist list suchi tayyar create make add new naya nayi please remember
 voice lena wale nu nun ji. sab`.split(/\s+/).filter(Boolean));

// ---------- Date helpers ----------
export const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d, n) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + n); return x; };
export const fromIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const nowHM = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// ---------- Tokenising with index tracking ----------
export function prep(raw) {
  let s = String(raw || '').normalize('NFC');
  s = s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/[੦-੯]/g, (d) => String(d.charCodeAt(0) - 0xa66));
  s = s.replace(/\ba\.\s?m\.?/gi, 'am').replace(/\bp\.\s?m\.?/gi, 'pm').replace(/o['’]?\s?clock/gi, 'oclock');
  s = s.replace(/(\d)\s*(am|pm)\b/gi, '$1 $2');
  s = s.replace(/:(?!\d)/g, ' , ').replace(/[,;،]/g, ' , ').replace(/[।॥]/g, ' , ').replace(/[!?"“”‘’()]/g, ' ').replace(/['`]/g, '');
  s = s.replace(/\.(?!\d)/g, ' ').replace(/-/g, ' ');
  const rawToks = s.split(/\s+/).filter(Boolean);
  const toks = rawToks.map((w) => { const l = w.toLowerCase(); return MAP[l] || MAP[w] || l; });
  const P = { rawToks, toks, t: toks.join(' '), used: new Set(), starts: [] };
  let p = 0;
  for (const w of toks) { P.starts.push(p); p += w.length + 1; }
  return P;
}
export const normalize = (raw) => prep(raw).t;

function markSpan(P, start, len) {
  const end = start + len;
  P.toks.forEach((w, i) => { const s = P.starts[i]; const e = s + w.length; if (s < end && e > start) P.used.add(i); });
}
function find(P, re, mark = true) {
  const m = re.exec(P.t);
  if (m && mark) markSpan(P, m.index, m[0].length);
  return m;
}
function markAll(P, re) {
  const g = new RegExp(re.source, 'g');
  let m;
  while ((m = g.exec(P.t))) { markSpan(P, m.index, m[0].length); if (!m[0].length) g.lastIndex++; }
}

function remainder(P, fillers = FILLER, leadingOnly = false) {
  const idx = P.toks.map((_, i) => i).filter((i) => !P.used.has(i) && P.toks[i] !== ',');
  let a = 0; let b = idx.length - 1;
  while (a <= b && fillers.has(P.toks[idx[a]])) a++;
  while (!leadingOnly && b >= a && fillers.has(P.toks[idx[b]])) b--;
  return idx.slice(a, b + 1).map((i) => P.rawToks[i]).join(' ').trim();
}
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// ---------- Time ----------
export function parseTime(P) {
  let h = null; let m = 0; let ampm = null; let mt;
  if ((mt = find(P, /\b(\d{1,2})[:.](\d{2})\b/))) { h = +mt[1]; m = +mt[2]; }
  else if ((mt = find(P, new RegExp(`\\b(sadhe|sava|paune)\\s+${NUM}\\b`)))) {
    const n = num(mt[2]);
    if (mt[1] === 'sadhe') { h = n; m = 30; } else if (mt[1] === 'sava') { h = n; m = 15; } else { h = n - 1 || 12; m = 45; }
  } else if ((mt = find(P, /\b(dedh|dhai)\s*(baje)?\b/))) { h = mt[1] === 'dedh' ? 1 : 2; m = 30; }
  else if ((mt = find(P, new RegExp(`\\b${NUM}\\s*(baje|bajkar|oclock|am|pm|hours|hrs)\\b`)))) {
    h = num(mt[1]);
    if (mt[2] === 'am' || mt[2] === 'pm') ampm = mt[2];
    const mm = find(P, /\b(?:baje|bajkar)\s+(\d{1,2})\s*(minute|minutes|min|mint)\b/);
    if (mm) m = +mm[1];
  } else if ((mt = find(P, /\b(?:at|by)\s+(\d{1,2})\b/))) { h = +mt[1]; }
  if ((mt = find(P, /\b(am|pm)\b/))) ampm = ampm || mt[1];
  if (h == null || h > 23 || m > 59) return { time: null, hour: null, ambiguous: false };

  let period = ampm;
  const pm = find(P, /\b(subah|savere|savera|morning|dopahar|afternoon|noon|shaam|evening|raat|night|tonight)\b/);
  if (!period && pm) {
    const w = pm[1];
    period = /subah|savere|savera|morning/.test(w) ? 'am' : /dopahar|afternoon|noon/.test(w) ? 'noon' : /shaam|evening/.test(w) ? 'pm' : 'night';
  }
  markAll(P, /\b(subah|savere|savera|morning|dopahar|afternoon|noon|shaam|evening|raat|night|tonight)\b/);
  let ambiguous = false;
  if (h <= 12) {
    if (period === 'am') { if (h === 12) h = 0; }
    else if (period === 'pm') { if (h < 12) h += 12; }
    else if (period === 'noon') { if (h <= 5) h += 12; }
    else if (period === 'night') { if (h === 12) h = 0; else if (h >= 6) h += 12; }
    else ambiguous = h !== 0;
  }
  return { time: `${pad(h)}:${pad(m)}`, hour: h, minute: m, ambiguous };
}

// ---------- Date ----------
export function parseDate(P, now = new Date()) {
  const today = addDays(now, 0);
  let mt;
  if (find(P, /\b(parson|day after tomorrow)\b/)) return isoDate(addDays(today, 2));
  if (find(P, /\b(kal|tomorrow)\b/)) return isoDate(addDays(today, 1));
  if (find(P, /\b(aaj|today|tonight)\b/)) return isoDate(today);
  if ((mt = find(P, new RegExp(`\\b(next\\s+|agle\\s+|is\\s+|this\\s+)?(${Object.keys(WEEKDAYS).join('|')})\\b`)))) {
    const wd = WEEKDAYS[mt[2]];
    const diff = (wd - today.getDay() + 7) % 7 || 7;
    return isoDate(addDays(today, diff));
  }
  if ((mt = find(P, new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_RE}\\b`))) || (mt = find(P, new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`)))) {
    const day = /^\d/.test(mt[1]) ? +mt[1] : +mt[2];
    const mon = monthIdx(/^\d/.test(mt[1]) ? mt[2] : mt[1]);
    let d = new Date(today.getFullYear(), mon, day);
    if (d < today) d = new Date(today.getFullYear() + 1, mon, day);
    return isoDate(d);
  }
  if ((mt = find(P, /\b(\d{1,2})(?:st|nd|rd|th)?\s+(tarikh|date)\b/)) || (mt = find(P, /\b(\d{1,2})(st|nd|rd|th)\b/))) {
    const day = +mt[1];
    let d = new Date(today.getFullYear(), today.getMonth(), day);
    if (d < today) d = new Date(today.getFullYear(), today.getMonth() + 1, day);
    return isoDate(d);
  }
  return null;
}

// ---------- Matching helpers ----------
export function findContact(P, contacts = []) {
  const t = ` ${P.t} `;
  let best = null; let bestScore = 0;
  for (const c of contacts) {
    let score = 0;
    const nameParts = c.name.toLowerCase().replace(/[^a-zऀ-੿ ]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && w !== 'dr');
    for (const w of nameParts) if (t.includes(` ${w} `) || t.includes(` ${MAP[w] || w} `)) score += 3;
    for (const a of RELATIONS[c.relation] || []) if (t.includes(` ${a} `)) score += 2;
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return best;
}

export function findReminder(P, reminders = []) {
  const t = ` ${P.t} `;
  let best = null; let bestScore = 0;
  for (const r of reminders) {
    const words = prep(r.title).toks.filter((w) => w.length > 2 && !FILLER.has(w));
    let score = 0;
    for (const w of words) if (t.includes(` ${w} `)) score += 1;
    if (score > bestScore) { best = r; bestScore = score; }
  }
  return best;
}

export function yesNo(raw) {
  const t = ` ${normalize(raw)} `;
  if (/\b(nahi|na|no|mat|cancel|ruko|rehne do|nope|galat|wrong|stop)\b/.test(t)) return 'no';
  if (/\b(haan|ha|yes|theek|ok|sahi|kar do|kardo|bilkul|zaroor|yeah|yep|confirm|correct|right|lagao|done|sure|chalo)\b/.test(t) || t.trim() === 'ji') return 'yes';
  return null;
}

const DEFAULT_APPOINTMENT_ITEMS = ['Purani reports aur parchi', 'Dawaiyon ki list', 'Aadhaar / health card', 'Doctor se poochne wale sawaal', 'Paani ki bottle'];

// ---------- Main intent parser ----------
export function localUnderstand(raw, ctx = {}) {
  const now = ctx.now ? new Date(ctx.now) : new Date();
  const P = prep(raw);
  const t = P.t;
  const words = t.split(' ').filter((w) => w && w !== ',');
  const has = (re) => re.test(t);
  const out = { intent: 'unclear', source: 'local', words: words.length };
  if (!words.length) return out;

  // 1. Emergency – always first
  if (has(/\b(bachao|emergency|ambulance|gir gay[ai]|gir gaya|seene mein dard|seene me dard|chest pain|heart attack|saans nahi|help me|madad karo|madad chahiye|urgent|accident)\b/)) {
    return { ...out, intent: 'emergency' };
  }

  const remindWord = has(/\b(yaad|remind|reminder|alarm|dilana|dilao|dila|dilaiye|dilaye)\b/);
  const callWord = has(/\b(phone|call|ring|dial|milao|lagao|lagaiye|lagana|karao|karwao|baat karni|baat karna|baat karwa)\b/);
  const noteWord = has(/\b(note|notes|likh|likho|likhna|likhiye|likhlo)\b/);
  const listWord = has(/\b(checklist|list|suchi|samaan|saman)\b/);
  const readWord = has(/\b(sunao|sunaiye|suna|padho|padhiye|padhkar|batao|bataiye|bata|read|play|tell|kya|what|show|dikhao|kaun|which)\b/);
  const delWord = has(/\b(hatao|hata|hataiye|mitao|mita|delete|remove|cancel|nikalo|band)\b/);
  const editWord = has(/\b(badlo|badal|badliye|change|shift|reschedule|move|postpone|aage)\b/);
  const createWord = has(/\b(banao|bana|banaiye|make|create|tayyar|new|naya|nayi|add|save)\b/);

  // 2. Family check-in
  if (has(/\b(checkin|check in|haalchaal|hal chal|haal chaal)\b/) ||
      (has(/\b(family|parivar|ghar|gharwalon|sabko|bachchon|bachon)\b/) && has(/\b(bata|batao|bhej|bhejo|update|message|khabar|send)\b/)) ||
      has(/\b(main theek hoon|i am fine|im fine|i am okay|main thik hoon)\b/)) {
    return { ...out, intent: 'checkin' };
  }

  // 3. Call a trusted contact (but "remind me to call X" is a reminder)
  if (callWord && !remindWord) {
    const c = findContact(P, ctx.contacts);
    return { ...out, intent: 'call_contact', contactId: c ? c.id : null, clarify: c ? null : 'askWho' };
  }

  // 4. Delete reminder
  if (delWord && (remindWord || findReminder(P, ctx.reminders)) && !noteWord) {
    const r = findReminder(P, ctx.reminders);
    return { ...out, intent: 'delete_reminder', targetId: r ? r.id : null, clarify: r ? null : 'askWhich' };
  }

  // 5. Notes
  if (noteWord) {
    const writing = has(/\b(likh|likho|likhna|likhiye|likhlo|record|save|banao|bana|karo|kar|lo|take|make|add)\b/);
    if (readWord && !has(/\b(likh|likho|likhna|likhiye|likhlo)\b/) && !(writing && words.length > 4)) return { ...out, intent: 'read_notes' };
    markAll(P, /\b(voice note|note|notes)\b/);
    const text = remainder(P, new Set([...FILLER, 'ki', 'ke', 'that', 'ek']), true);
    return { ...out, intent: 'create_note', noteText: text.split(/\s+/).length >= 2 ? cap(text) : null };
  }

  // 6. Checklists
  if (listWord) {
    if (readWord && !createWord) return { ...out, intent: 'read_checklist' };
    const isDoctor = has(/\b(doctor|hospital|appointment|checkup|clinic)\b/);
    markAll(P, /\b(checklist|list|suchi|samaan|saman|ke liye|liye|for|doctor|hospital|appointment|checkup|clinic|kal|aaj|tomorrow|today)\b/);
    const groups = []; let cur = [];
    P.toks.forEach((w, i) => {
      if (w === ',' || w === 'aur' || w === 'and') { groups.push(cur); cur = []; return; }
      if (!P.used.has(i)) cur.push(i);
    });
    groups.push(cur);
    const items = groups.map((g) => {
      let a = 0; let b = g.length - 1;
      while (a <= b && FILLER.has(P.toks[g[a]])) a++;
      while (b >= a && FILLER.has(P.toks[g[b]])) b--;
      return cap(g.slice(a, b + 1).map((i) => P.rawToks[i]).join(' '));
    }).filter((x) => x && x.length > 1);
    return {
      ...out, intent: 'create_checklist',
      title: isDoctor ? 'Doctor appointment' : 'Meri list',
      items: items.length ? items : (isDoctor ? DEFAULT_APPOINTMENT_ITEMS : []),
      clarify: !items.length && !isDoctor ? 'askItems' : null,
    };
  }

  // Time/date are needed by schedule, edit and create
  const Pt = prep(raw);
  const tm = parseTime(Pt);
  const date = parseDate(Pt, now);
  const repeat = /\b(roz|rozana|daily|har din|every day|everyday|har roz|roj)\b/.test(t) ? 'daily' : null;
  markAll(Pt, /\b(roz|rozana|daily|har din|every day|everyday|har roz|roj)\b/);

  // 7. Schedule query
  const schedWord = has(/\b(kaam|plan|planned|schedule|program|karyakram|agenda|routine)\b/) || has(/\b(kya hai|kya karna|what do i have|whats on)\b/);
  if ((schedWord || (readWord && has(/\b(reminder|reminders)\b/))) && !tm.time && !(remindWord && !readWord)) {
    return { ...out, intent: 'list_schedule', date: date || isoDate(now) };
  }

  // 8. Edit reminder
  if (editWord && (tm.time || date)) {
    const r = findReminder(P, ctx.reminders);
    return {
      ...out, intent: 'edit_reminder', targetId: r ? r.id : null, date, time: tm.time,
      timeAmbiguous: tm.ambiguous, hour: tm.hour, clarify: r ? null : 'askWhich',
    };
  }

  // 9. Create reminder
  if (remindWord || (tm.time && words.length >= 3)) {
    const title = cap(remainder(Pt));
    let d = date;
    let clarify = null;
    if (!title || title.length < 2) clarify = 'askTitle';
    else if (!tm.time) clarify = 'askTime';
    else if (tm.ambiguous) clarify = 'askPeriod';
    if (!d && tm.time) d = repeat || tm.time > nowHM(now) ? isoDate(now) : isoDate(addDays(now, 1));
    return { ...out, intent: 'create_reminder', title, date: d, time: tm.time, timeAmbiguous: tm.ambiguous, hour: tm.hour, repeat, clarify };
  }

  // 10. Small talk
  if (has(/\b(namaste|namaskar|hello|hi|hey|sat sri akal|good morning|pranam|ram ram)\b/)) return { ...out, intent: 'greeting' };
  if (has(/\b(dhanyavaad|shukriya|thank|thanks|thank you|bahut accha)\b/)) return { ...out, intent: 'thanks' };
  if (has(/\b(help|kya kar sakti|kya kar sakte|what can you do|kaise use|madad)\b/)) return { ...out, intent: 'help' };
  if (readWord && has(/\b(aaj|kal|today|tomorrow)\b/)) return { ...out, intent: 'list_schedule', date: date || isoDate(now) };
  if (has(/\b(note|notes)\b/)) return { ...out, intent: 'read_notes' };

  return { ...out, intent: 'unclear', partial: words.length <= 2 };
}
