// CareCall – main app: state, voice loop, conversation/confirmation flow and all screens.
import * as N from './nlu.js';
import { L, R, LANGS, relLabel, whenText, dayWord, clockText, timeWord } from './i18n.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const todayIso = () => N.isoDate(new Date());

// ---------------- State (saved on this device only) ----------------
const KEY = 'carecall.v1';
function seed() {
  const now = new Date();
  const t = N.isoDate(now);
  return {
    v: 1, lang: 'hinglish', scale: 1, voiceOut: true, alerted: {}, snooze: {},
    reminders: [
      { id: uid(), title: 'BP ki dawai', date: t, time: '08:00', repeat: 'daily', doneDates: [] },
      { id: uid(), title: 'Dopahar ka khana aur sugar ki goli', date: t, time: '13:30', repeat: 'daily', doneDates: [] },
      { id: uid(), title: 'Shaam ki sair (walk)', date: t, time: '17:30', repeat: null, doneDates: [] },
      { id: uid(), title: 'Rahul ka janamdin – call karna', date: N.isoDate(N.addDays(now, 3)), time: '10:00', repeat: null, doneDates: [] },
    ],
    contacts: [
      { id: uid(), name: 'Priya', relation: 'daughter', phone: '+91 98765 00001', primary: true },
      { id: uid(), name: 'Rahul', relation: 'son', phone: '+91 98765 00002', primary: false },
      { id: uid(), name: 'Dr. Sharma', relation: 'doctor', phone: '+91 11 2345 0000', primary: false },
      { id: uid(), name: 'Sunita', relation: 'neighbour', phone: '+91 98765 00003', primary: false },
    ],
    notes: [{ id: uid(), text: 'Pension office ka number diary ke aakhri page par likha hai.', at: Date.now() - 86400000 }],
    checklists: [{
      id: uid(), title: 'Doctor appointment',
      items: ['Purani reports aur parchi', 'Dawaiyon ki list', 'Aadhaar / health card', 'Doctor se poochne wale sawaal'].map((t) => ({ t, d: false })),
    }],
    checkin: { consent: false, contactIds: [], log: [] },
  };
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) return s; } catch { /* ignore */ }
  return seed();
}
let S = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage may be blocked */ } }

const T = () => L[S.lang];
const Rp = () => R[S.lang];

// ---------------- UI state ----------------
let tab = 'home';
const convo = { you: '', interim: '', bot: '', tone: '', actions: [], card: '' };
let pending = null; // {kind:'confirm', action} | {kind:'heard', text} | {kind:'clarify', base} | {kind:'dictation'}
let listening = false; let thinking = false; let showType = false; let typed = '';
let aiAvailable = false; let clarifyCount = 0; let lastSource = 'text';

const occursOn = (rm, iso) => (rm.repeat === 'daily' ? iso >= rm.date : rm.date === iso);
const isDone = (rm, iso) => (rm.doneDates || []).includes(iso);
const remindersOn = (iso) => S.reminders.filter((x) => occursOn(x, iso)).sort((a, b) => a.time.localeCompare(b.time));
const contactById = (id) => S.contacts.find((c) => c.id === id);
const when = (rm) => whenText(S.lang, rm.date, rm.time, rm.repeat);

// ---------------- Speech output (TTS) ----------------
let voices = [];
const loadVoices = () => { try { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; } catch { voices = []; } };
if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }

function speak(text) {
  return new Promise((resolve) => {
    if (!S.voiceOut || !window.speechSynthesis || !text) return resolve();
    const clean = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}✔✖]/gu, '').trim();
    const code = LANGS[S.lang].voice;
    const norm = (l) => l.replace('_', '-').toLowerCase();
    const v = voices.find((x) => norm(x.lang) === code.toLowerCase()) || voices.find((x) => norm(x.lang).startsWith(code.slice(0, 2)));
    if (!v && S.lang === 'pa') return resolve(); // no Punjabi voice on this device – text stays on screen
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = v ? v.lang : code; if (v) u.voice = v;
    u.rate = 0.9; u.pitch = 1;
    const done = () => { clearTimeout(safety); resolve(); };
    const safety = setTimeout(resolve, clean.length * 90 + 2000);
    u.onend = done; u.onerror = done;
    speechSynthesis.speak(u);
  });
}

// ---------------- Speech input (STT) ----------------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null; let recTimer = null;

function showPrivacy(on) {
  $('#privacy-bar').hidden = !on;
  $('#privacy-text').textContent = T().micOn;
  $('#privacy-stop').textContent = T().stop;
}

function startListening() {
  if (listening) return stopListening();
  if (!SR) { showType = true; respond(T().noVoice, { tone: 'warn' }); return; }
  try { window.speechSynthesis && speechSynthesis.cancel(); } catch { /* ignore */ }
  rec = new SR();
  rec.lang = LANGS[S.lang].speech;
  rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 3;
  let finalText = ''; let conf = 0; let errCode = null;
  rec.onstart = () => { listening = true; showPrivacy(true); render(); };
  rec.onresult = (ev) => {
    let interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const res = ev.results[i];
      if (res.isFinal) { finalText += res[0].transcript; conf = res[0].confidence || 0; } else interim += res[0].transcript;
    }
    convo.interim = interim; renderHome();
  };
  rec.onerror = (ev) => { errCode = ev.error; };
  rec.onend = () => {
    listening = false; showPrivacy(false); clearTimeout(recTimer); convo.interim = ''; rec = null;
    if (finalText.trim()) { lastSource = 'voice'; handleText(finalText.trim(), { source: 'voice', confidence: conf }); return; }
    const retry = retryActions();
    if (errCode === 'not-allowed' || errCode === 'service-not-allowed' || errCode === 'audio-capture') { showType = true; reply('micDenied', [], { tone: 'warn' }); }
    else if (errCode === 'network') { showType = true; reply('netError', [], { tone: 'warn' }); }
    else if (errCode === 'language-not-supported') { reply('langNotSupported', [], { tone: 'warn', actions: retry }); }
    else if (errCode === 'aborted') render();
    else reply('noSpeech', [], { tone: 'warn', actions: retry });
  };
  try { rec.start(); } catch { listening = false; render(); return; }
  recTimer = setTimeout(() => { try { rec && rec.stop(); } catch { /* ignore */ } }, 12000); // never keep recording
}
function stopListening() { try { rec && rec.stop(); } catch { /* ignore */ } }

// ---------------- Conversation helpers ----------------
function respond(text, opts = {}) {
  convo.bot = text; convo.tone = opts.tone || ''; convo.actions = opts.actions || []; convo.card = opts.card || '';
  if (tab !== 'home' && !opts.stayOnTab) setTab('home'); else render();
  const p = speak(text);
  if (opts.listenAfter && lastSource === 'voice' && SR) p.then(() => { if (!listening && pending) setTimeout(startListening, 250); });
}
const reply = (key, args = [], opts = {}) => respond(Rp()[key](...args), opts);
const retryActions = () => [
  { label: T().sayAgain, act: 'mic' }, { label: T().typeInstead, act: 'show-type' }, { label: T().changeLang, act: 'lang' },
];
const heardText = { hi: 'क्या आपने यह कहा', hinglish: 'Kya aapne yeh kaha', en: 'Did you say', pa: 'ਕੀ ਤੁਸੀਂ ਇਹ ਕਿਹਾ' };

async function handleText(text, meta = {}) {
  text = text.trim();
  if (!text) return;
  if (meta.source !== 'voice') lastSource = 'text';
  convo.you = text; convo.actions = []; convo.card = '';
  const words = text.split(/\s+/).length;

  if (pending) {
    const p = pending;
    if (p.kind === 'confirm' || p.kind === 'heard') {
      const yn = N.yesNo(text);
      if (yn === 'yes') { pending = null; return p.kind === 'heard' ? processText(p.text) : execute(p.action); }
      if (yn === 'no') {
        pending = null; clarifyCount = 0;
        return p.kind === 'heard' ? reply('unclear', [], { tone: 'warn', actions: retryActions() }) : reply('cancelled');
      }
      if (words <= 2) { convo.card = p.card || ''; return reply('sayYesNo', [], { card: p.card, listenAfter: true }); }
      pending = null; // a brand-new request – drop the old one
    } else if (p.kind === 'dictation') {
      pending = null; return saveNote(text);
    } else if (p.kind === 'clarify') {
      pending = null;
      if (N.yesNo(text) === 'no' && words <= 2) { clarifyCount = 0; return reply('cancelled'); }
      return processText(`${p.base} , ${text}`, { fromClarify: true });
    }
  }
  // Low speech-recognition confidence: check before acting rather than guessing.
  if (meta.source === 'voice' && meta.confidence > 0 && meta.confidence < 0.4) {
    pending = { kind: 'heard', text };
    return respond(`${heardText[S.lang]}: "${text}"?`, { tone: 'warn', listenAfter: true });
  }
  return processText(text);
}

async function processText(text, opts = {}) {
  if (!opts.fromClarify) clarifyCount = 0;
  thinking = true; render();
  let u;
  try { u = await understand(text); } catch { u = N.localUnderstand(text, ctx()); }
  thinking = false;
  dispatch(u, text);
}

const ctx = () => ({ now: new Date(), contacts: S.contacts, reminders: S.reminders });

async function understand(text) {
  const local = N.localUnderstand(text, ctx());
  if (!aiAvailable || local.intent === 'emergency') return local; // safety: emergency never waits on the network
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const now = new Date();
    const res = await fetch('/api/understand', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({
        text, lang: S.lang, now: `${N.isoDate(now)}T${N.nowHM(now)}`, today: N.isoDate(now),
        weekday: now.toLocaleDateString('en-IN', { weekday: 'long' }),
        contacts: S.contacts.map(({ id, name, relation }) => ({ id, name, relation })),
        reminders: S.reminders.map(({ id, title, date, time, repeat }) => ({ id, title, date, time, repeat })),
      }),
    });
    if (!res.ok) throw new Error(`AI ${res.status}`);
    const j = await res.json();
    if (!j.result) throw new Error('no result');
    return fromAI(j.result, local);
  } catch {
    return local;
  } finally { clearTimeout(timer); }
}

function fromAI(a, local) {
  const time = /^\d{2}:\d{2}$/.test(a.time || '') ? a.time : null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? a.date : null;
  const u = {
    intent: a.intent, source: 'ai', title: a.title || null, date, time, timeAmbiguous: !!a.time_ambiguous && !!time,
    hour: time ? +time.slice(0, 2) : null, repeat: a.repeat === 'daily' ? 'daily' : null,
    contactId: contactById(a.contact_id)?.id || null, noteText: a.note_text || null, items: Array.isArray(a.items) ? a.items : [],
    targetId: S.reminders.find((r) => r.id === a.target_reminder_id)?.id || null,
    aiReply: a.reply || '', aiQuestion: a.needs_clarification ? a.clarification_question : null, words: local.words,
  };
  if (u.intent === 'list_schedule' && !u.date) u.date = todayIso();
  if (u.intent === 'create_checklist' && !u.title) u.title = local.title || 'Checklist';
  return u;
}

function askClarify(key, u, base, extra = {}) {
  clarifyCount++;
  if (clarifyCount > 3) {
    clarifyCount = 0;
    if (u.intent === 'create_reminder') { reply('formFallback'); return openReminderForm({ title: u.title || '', date: u.date || todayIso(), time: u.time || '' }); }
    return reply('notUnderstood', [], { tone: 'warn', actions: retryActions() });
  }
  pending = { kind: 'clarify', base };
  let actions = [];
  if (key === 'askPeriod') actions = [{ label: `🌅 ${T().morningShort}`, say: 'subah' }, { label: `🌇 ${T().eveningShort}`, say: 'shaam' }];
  if (key === 'askWho') actions = S.contacts.map((c) => ({ label: `${c.name} (${relLabel(S.lang, c.relation)})`, say: c.name }));
  if (key === 'askWhich') actions = S.reminders.slice(0, 6).map((r) => ({ label: r.title, say: r.title }));
  if (extra.text) return respond(extra.text, { actions, listenAfter: true });
  const args = key === 'askTime' ? [u.title] : key === 'askPeriod' ? [(u.hour % 12) || 12] : [];
  return reply(key, args, { actions, listenAfter: true });
}

function confirmAction(action, text, card) {
  pending = { kind: 'confirm', action, card };
  respond(text, { card, listenAfter: true });
}

// ---------------- Intent dispatch ----------------
function dispatch(u, text) {
  const rp = Rp();
  switch (u.intent) {
    case 'create_reminder': {
      if (u.aiQuestion && !u.title) return askClarify('askTitle', u, text, { text: u.aiQuestion });
      const key = u.clarify || (!u.title ? 'askTitle' : !u.time ? 'askTime' : u.timeAmbiguous ? 'askPeriod' : null);
      if (key) return askClarify(key, u, text);
      const now = new Date();
      const date = u.date || (u.repeat || u.time > N.nowHM(now) ? N.isoDate(now) : N.isoDate(N.addDays(now, 1)));
      const data = { title: u.title, date, time: u.time, repeat: u.repeat || null };
      const w = whenText(S.lang, date, u.time, data.repeat);
      return confirmAction({ type: 'addReminder', data }, rp.confirmReminder(data.title, w), cardHtml('⏰', data.title, w));
    }
    case 'edit_reminder': {
      const rm = S.reminders.find((r) => r.id === u.targetId);
      if (!rm) return askClarify('askWhich', u, text);
      let time = u.time || rm.time;
      if (u.time && u.timeAmbiguous && +rm.time.slice(0, 2) >= 12 && +time.slice(0, 2) < 12) time = `${N.pad(+time.slice(0, 2) + 12)}${time.slice(2)}`;
      const data = { id: rm.id, date: u.date || rm.date, time };
      const w = whenText(S.lang, data.date, data.time, rm.repeat);
      return confirmAction({ type: 'editReminder', data }, rp.confirmEdit(rm.title, w), cardHtml('✏️', rm.title, w));
    }
    case 'delete_reminder': {
      const rm = S.reminders.find((r) => r.id === u.targetId);
      if (!rm) return askClarify('askWhich', u, text);
      return confirmAction({ type: 'deleteReminder', id: rm.id }, rp.confirmDelete(rm.title, when(rm)), cardHtml('🗑️', rm.title, when(rm)));
    }
    case 'list_schedule': {
      const iso = u.date || todayIso();
      const items = remindersOn(iso).map((r) => `${timeWord(S.lang, r.time)} ${r.title}${isDone(r, iso) ? ' ✓' : ''}`);
      const day = dayWord(S.lang, iso);
      const dayCap = day.charAt(0).toUpperCase() + day.slice(1);
      return items.length ? reply('scheduleList', [dayCap, items]) : reply('scheduleNone', [dayCap]);
    }
    case 'call_contact': {
      const c = contactById(u.contactId);
      if (!c) return askClarify('askWho', u, text);
      return startCallConfirm(c);
    }
    case 'create_note':
      if (u.noteText) return saveNote(u.noteText);
      pending = { kind: 'dictation' };
      return reply('noteAsk', [], { listenAfter: true });
    case 'read_notes': {
      const items = S.notes.slice().sort((a, b) => b.at - a.at).slice(0, 3).map((n) => n.text.replace(/[.।\s]+$/, ''));
      return items.length ? reply('notesRead', [items]) : reply('notesNone');
    }
    case 'create_checklist': {
      if (!u.items?.length) return askClarify('askItems', u, text);
      const cl = { id: uid(), title: u.title || 'Checklist', items: u.items.map((t) => ({ t, d: false })) };
      S.checklists.unshift(cl); save();
      return reply('checklistSaved', [cl.title, cl.items.length], { tone: 'ok', actions: [{ label: `📝 ${T().checklists}`, act: 'tab', tab: 'notes' }] });
    }
    case 'read_checklist': {
      const cl = S.checklists[0];
      if (!cl) return reply('checklistNone');
      return reply('checklistRead', [cl.title, cl.items.filter((i) => !i.d).map((i) => i.t)]);
    }
    case 'checkin': return startCheckin();
    case 'emergency': {
      const primary = S.contacts.find((c) => c.primary) || S.contacts[0];
      const actions = [{ label: T().emergencyCall, href: 'tel:112', cls: 'danger' }];
      if (primary) actions.push({ label: `📞 ${primary.name}`, act: 'call-contact', id: primary.id });
      return reply('emergency', [], { tone: 'alert', actions });
    }
    case 'greeting': return u.aiReply ? respond(u.aiReply) : reply('greeting');
    case 'thanks': return u.aiReply ? respond(u.aiReply) : reply('thanks');
    case 'help': return respond(u.aiReply || rp.help(), { actions: T().helpChips.map((c) => ({ label: c, say: c })) });
    case 'smalltalk': return respond(u.aiReply || rp.greeting());
    default:
      if (u.aiQuestion) return askClarify('askTitle', u, text, { text: u.aiQuestion });
      if (u.partial) return reply('partial', [], { tone: 'warn', actions: T().helpChips.map((c) => ({ label: c, say: c })) });
      return reply('notUnderstood', [], { tone: 'warn', actions: retryActions() });
  }
}

function cardHtml(icon, title, sub) {
  return `<div class="confirm-card"><div class="row"><span style="font-size:2rem" aria-hidden="true">${icon}</span><div><div class="big">${esc(title)}</div><div class="muted">${esc(sub)}</div></div></div></div>`;
}

function execute(a) {
  clarifyCount = 0;
  if (a.type === 'addReminder') {
    const rm = { id: uid(), ...a.data, doneDates: [] };
    S.reminders.push(rm); save();
    return reply('reminderSaved', [rm.title, when(rm)], { tone: 'ok' });
  }
  if (a.type === 'editReminder') {
    const rm = S.reminders.find((r) => r.id === a.data.id);
    if (!rm) return reply('cancelled');
    Object.assign(rm, { date: a.data.date, time: a.data.time });
    Object.keys(S.alerted).forEach((k) => k.startsWith(rm.id) && delete S.alerted[k]);
    save();
    return reply('edited', [rm.title, when(rm)], { tone: 'ok' });
  }
  if (a.type === 'deleteReminder') {
    const rm = S.reminders.find((r) => r.id === a.id);
    S.reminders = S.reminders.filter((r) => r.id !== a.id); save();
    return reply('deleted', [rm ? rm.title : ''], { tone: 'ok' });
  }
  if (a.type === 'call') {
    const c = contactById(a.id);
    if (!c) return reply('contactNotFound');
    openCallModal(c);
    return reply('calling', [c.name], { stayOnTab: true });
  }
  if (a.type === 'checkin') return sendCheckin();
  return undefined;
}

function startCallConfirm(c) {
  const rel = relLabel(S.lang, c.relation);
  confirmAction({ type: 'call', id: c.id }, Rp().confirmCall(c.name, rel), cardHtml('📞', `${c.name} · ${rel}`, `${c.phone} (${T().demoNumber})`));
}

function saveNote(text) {
  const n = { id: uid(), text: text.charAt(0).toUpperCase() + text.slice(1), at: Date.now() };
  S.notes.push(n); save();
  reply('noteSaved', [n.text], { tone: 'ok', actions: [{ label: `🔊 ${T().listen.replace('🔊 ', '')}`, act: 'play-note', id: n.id }, { label: `↩ ${T().delete}`, act: 'del-note', id: n.id }] });
}

// ---------------- Family check-in (consent first) ----------------
function startCheckin() {
  if (!S.checkin.consent) { reply('checkinNeedsConsent', [], { tone: 'warn', stayOnTab: true }); setTab('family'); return openConsentModal(); }
  const people = S.checkin.contactIds.map(contactById).filter(Boolean);
  if (!people.length) { reply('checkinNoFamily', [], { stayOnTab: true }); return setTab('family'); }
  const names = people.map((p) => p.name).join(', ');
  confirmAction({ type: 'checkin' }, Rp().confirmCheckin(names), cardHtml('💬', names, checkinMessage()));
}
function checkinMessage() {
  const iso = todayIso(); const list = remindersOn(iso); const done = list.filter((r) => isDone(r, iso)).length;
  return {
    hi: `नमस्ते! आज सब ठीक है। ${list.length} में से ${done} रिमाइंडर पूरे हुए। — CareCall`,
    hinglish: `Namaste! Aaj sab theek hai. ${list.length} mein se ${done} reminders poore hue. — CareCall`,
    en: `Hello! All is well today. ${done} of ${list.length} reminders completed. — CareCall`,
    pa: `ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! ਅੱਜ ਸਭ ਠੀਕ ਹੈ। ${list.length} ਵਿੱਚੋਂ ${done} ਰਿਮਾਈਂਡਰ ਪੂਰੇ ਹੋਏ। — CareCall`,
  }[S.lang];
}
function sendCheckin() {
  const people = S.checkin.contactIds.map(contactById).filter(Boolean);
  const msg = checkinMessage();
  S.checkin.log.unshift({ at: Date.now(), to: people.map((p) => p.name), msg }); save();
  reply('checkinSent', [people.map((p) => p.name).join(', ')], { tone: 'ok', stayOnTab: true });
  openModal(`<h3>💬 ${esc(T().checkin)}</h3>
    <div class="card"><b>${esc(T().checkinPreview)}:</b><br>${esc(msg)}</div>
    <p class="notice">${esc(T().notSent)}</p>
    ${people.map((p) => `<a class="btn block" target="_blank" rel="noopener" href="https://wa.me/${p.phone.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}">${esc(T().shareWhatsApp)} → ${esc(p.name)}</a>`).join('')}
    <button class="btn primary block" data-act="close-modal">${esc(T().done)}</button>`);
}

// ---------------- Modals ----------------
function openModal(html) { $('#modal-card').innerHTML = html; $('#modal').hidden = false; setTimeout(() => $('#modal-card').querySelector('input,button,a')?.focus(), 30); }
function closeModal() { $('#modal').hidden = true; $('#modal-card').innerHTML = ''; }

let modalYes = null;
function modalConfirm(title, body, onYes) {
  modalYes = onYes;
  openModal(`<h3>${esc(title)}</h3><p>${esc(body)}</p><div class="row"><button class="btn yes" data-act="modal-yes">${esc(T().yes)}</button><button class="btn no" data-act="close-modal">${esc(T().no)}</button></div>`);
}

function openConsentModal() {
  modalConfirm(T().consentTitle, T().consentText, () => { S.checkin.consent = true; if (!S.checkin.contactIds.length) { const p = S.contacts.find((c) => c.primary); if (p) S.checkin.contactIds = [p.id]; } save(); render(); });
}

function openCallModal(c) {
  const initial = esc(c.name.replace(/^Dr\.?\s*/i, '').charAt(0));
  openModal(`<div class="call-screen modal-card" style="box-shadow:none;padding:0">
    <span class="muted">${esc(T().demoCall)}</span>
    <div class="avatar ring">${initial}</div>
    <h3>${esc(c.name)}</h3><div class="muted">${esc(relLabel(S.lang, c.relation))} · ${esc(c.phone)}</div>
    <p class="notice">${esc(T().callingDemo)}</p>
    <a class="btn call-green" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">${esc(T().openDialer)}</a>
    <button class="btn call-red" data-act="close-modal">${esc(T().endCall)}</button></div>`);
}

let editingReminderId = null;
function openReminderForm(r = {}) {
  editingReminderId = r.id || null;
  openModal(`<h3>${esc(r.id ? T().edit : T().addReminder)}</h3>
    <form data-form="reminder" class="view">
      <label class="field">${esc(T().title)}<input name="title" required maxlength="120" value="${esc(r.title || '')}"></label>
      <label class="field">${esc(T().date)}<input name="date" type="date" required value="${esc(r.date || todayIso())}"></label>
      <label class="field">${esc(T().time)}<input name="time" type="time" required value="${esc(r.time || '')}"></label>
      <label class="switch"><input type="checkbox" name="repeat" ${r.repeat === 'daily' ? 'checked' : ''}> ${esc(T().repeatDaily)}</label>
      <div class="row"><button class="btn primary" style="flex:1" type="submit">${esc(T().save)}</button><button class="btn" type="button" data-act="close-modal">${esc(T().cancel)}</button></div>
    </form>`);
}

let editingContactId = null;
function openContactForm(c = {}) {
  editingContactId = c.id || null;
  const opts = Object.keys(N.RELATIONS).map((k) => `<option value="${k}" ${c.relation === k ? 'selected' : ''}>${esc(relLabel(S.lang, k))}</option>`).join('');
  openModal(`<h3>${esc(c.id ? T().edit : T().addContact)}</h3>
    <form data-form="contact" class="view">
      <label class="field">${esc(T().name)}<input name="name" required maxlength="60" value="${esc(c.name || '')}"></label>
      <label class="field">${esc(T().relation)}<select name="relation">${opts}</select></label>
      <label class="field">${esc(T().phone)}<input name="phone" type="tel" required maxlength="20" value="${esc(c.phone || '')}"></label>
      <div class="row"><button class="btn primary" style="flex:1" type="submit">${esc(T().save)}</button><button class="btn" type="button" data-act="close-modal">${esc(T().cancel)}</button></div>
    </form>`);
}

function openChecklistForm() {
  openModal(`<h3>${esc(T().newChecklist)}</h3>
    <form data-form="checklist" class="view">
      <label class="field">${esc(T().title)}<input name="title" required maxlength="80" value="Doctor appointment"></label>
      <label class="field">${esc(T().addItem)} (, )<textarea name="items" rows="3">Reports, Dawaiyon ki list, Aadhaar card</textarea></label>
      <div class="row"><button class="btn primary" style="flex:1" type="submit">${esc(T().save)}</button><button class="btn" type="button" data-act="close-modal">${esc(T().cancel)}</button></div>
    </form>`);
}

// ---------------- Due-reminder alerts ----------------
function checkDue() {
  const now = new Date(); const iso = N.isoDate(now); const hm = N.nowHM(now);
  const mins = (a) => +a.slice(0, 2) * 60 + +a.slice(3);
  if (!$('#modal').hidden || listening) return;
  for (const rm of remindersOn(iso)) {
    if (isDone(rm, iso)) continue;
    const key = `${rm.id}|${iso}`;
    const sn = S.snooze[key];
    const late = mins(hm) - mins(rm.time);
    if ((late >= 0 && late <= 60 && !S.alerted[key] && !sn) || (sn && Date.now() >= sn)) {
      S.alerted[key] = true; delete S.snooze[key]; save();
      openModal(`<div class="view due-card card"><div class="muted">${esc(T().reminderDue)} · ${clockText(rm.time)}</div><div class="due-title">${esc(rm.title)}</div>
        <button class="btn yes" data-act="due-done" data-id="${rm.id}">${esc(T().markDone)}</button>
        <button class="btn" data-act="due-snooze" data-id="${rm.id}">⏰ ${esc(T().snooze)}</button></div>`);
      speak(Rp().due(rm.title));
      break;
    }
  }
}

// ---------------- Rendering ----------------
function greeting() { const h = new Date().getHours(); return h < 12 ? T().morning : h < 17 ? T().afternoon : T().evening; }
const LOCALE = { hi: 'hi-IN', hinglish: 'en-IN', en: 'en-IN', pa: 'pa-IN' };
const longDate = () => new Date().toLocaleDateString(LOCALE[S.lang], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function actionBtn(a) {
  if (a.href) return `<a class="btn ${a.cls || ''}" href="${esc(a.href)}">${esc(a.label)}</a>`;
  if (a.say) return `<button class="btn chip" data-act="say" data-text="${esc(a.say)}">${esc(a.label)}</button>`;
  return `<button class="btn ${a.cls || 'chip'}" data-act="${esc(a.act)}" ${a.id ? `data-id="${esc(a.id)}"` : ''} ${a.tab ? `data-tab-go="${esc(a.tab)}"` : ''}>${esc(a.label)}</button>`;
}

function reminderItem(rm, iso, withEdit) {
  const done = isDone(rm, iso);
  const due = !done && iso === todayIso() && rm.time <= N.nowHM();
  return `<li class="item ${done ? 'done' : ''} ${due ? 'due' : ''}">
    <button class="check" data-act="toggle-done" data-id="${rm.id}" data-date="${iso}" aria-pressed="${done}" aria-label="${esc(T().done)}: ${esc(rm.title)}">${done ? '✓' : ''}</button>
    <span class="time">${clockText(rm.time)}</span>
    <span class="what">${esc(rm.title)}${rm.repeat === 'daily' ? `<small>🔁 ${esc(T().daily)}</small>` : ''}</span>
    ${withEdit ? `<button class="icon-btn" data-act="edit-rem" data-id="${rm.id}" aria-label="${esc(T().edit)}">✏️</button><button class="icon-btn" data-act="del-rem" data-id="${rm.id}" aria-label="${esc(T().delete)}">🗑️</button>` : ''}
  </li>`;
}

function renderHome() {
  const el = $('#view-home'); if (tab !== 'home') return;
  const iso = todayIso();
  const today = remindersOn(iso);
  const yesno = pending && (pending.kind === 'confirm' || pending.kind === 'heard');
  const idle = !convo.actions.length && !yesno && !convo.you;
  const micCls = listening ? 'listening' : thinking ? 'thinking' : '';
  el.innerHTML = `
    <div class="card greet"><h1>${esc(greeting())}</h1><div class="clock" id="clock">${clockText(N.nowHM())}</div><div class="date">${esc(longDate())}</div></div>
    <div class="card convo">
      ${convo.you ? `<div class="bubble you"><small>${esc(T().youSaid)}</small>${esc(convo.you)}</div>` : ''}
      ${convo.interim ? `<div class="bubble you interim">${esc(convo.interim)}…</div>` : ''}
      <div class="bubble bot ${convo.tone}" aria-live="polite">${esc(convo.bot || Rp().welcome)}</div>
      ${convo.card}
      ${yesno ? `<div class="row"><button class="btn yes" data-act="yes">${esc(T().yes)}</button><button class="btn no" data-act="no">${esc(T().no)}</button></div>` : ''}
      ${convo.actions.length ? `<div class="actions">${convo.actions.map(actionBtn).join('')}</div>` : ''}
      ${idle ? `<div class="actions">${T().helpChips.map((c) => actionBtn({ label: c, say: c })).join('')}</div>` : ''}
    </div>
    <div class="mic-wrap">
      <button class="mic ${micCls}" data-act="mic" aria-label="${esc(listening ? T().stop : T().tapToSpeak)}">${listening ? '⏹' : thinking ? '…' : '🎙️'}</button>
      <div class="mic-label" aria-live="polite">${listening ? `<div class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>${esc(T().listening)}` : thinking ? esc(T().thinking) : esc(T().tapToSpeak)}</div>
      <div class="muted" style="font-size:.8rem">🔒 ${esc(listening ? T().micOn : T().micOff)}</div>
      ${showType ? `<form class="type-row" data-form="type"><input id="type-input" name="q" autocomplete="off" placeholder="${esc(T().typePlaceholder)}" value="${esc(typed)}" aria-label="${esc(T().typePlaceholder)}"><button class="btn primary" type="submit">${esc(T().send)}</button></form>`
        : `<button class="btn small" data-act="show-type">${esc(T().typeInstead)}</button>`}
    </div>
    <h2>${esc(T().todayReminders)}</h2>
    ${today.length ? `<ul class="list">${today.map((r) => reminderItem(r, iso, false)).join('')}</ul>` : `<p class="empty">${esc(T().noReminders)}</p>`}
    <h2>${esc(T().contacts)}</h2>
    <div class="people">${S.contacts.map((c) => `<button class="person" data-act="call-contact" data-id="${c.id}"><span class="avatar">${esc(c.name.replace(/^Dr\.?\s*/i, '').charAt(0))}</span><b>${esc(c.name)}</b><small>${esc(relLabel(S.lang, c.relation))}</small></button>`).join('')}</div>`;
}

function renderSchedule() {
  const el = $('#view-schedule'); if (tab !== 'schedule') return;
  const now = new Date();
  const days = Array.from({ length: 8 }, (_, i) => N.isoDate(N.addDays(now, i)));
  const section = (iso) => {
    const list = remindersOn(iso);
    if (!list.length && iso !== days[0]) return '';
    const d = dayWord(S.lang, iso);
    return `<h2>${esc(d.charAt(0).toUpperCase() + d.slice(1))} · <span class="muted">${esc(N.fromIso(iso).toLocaleDateString(LOCALE[S.lang], { day: 'numeric', month: 'short' }))}</span></h2>
      ${list.length ? `<ul class="list">${list.map((r) => reminderItem(r, iso, true)).join('')}</ul>` : `<p class="empty">${esc(T().noReminders)}</p>`}`;
  };
  const later = S.reminders.filter((r) => !r.repeat && r.date > days[7]).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  el.innerHTML = `<button class="btn primary block" data-act="add-rem">${esc(T().addReminder)}</button>
    ${days.map(section).join('')}
    ${later.length ? `<h2>${esc(T().upcoming)}</h2><ul class="list">${later.map((r) => reminderItem(r, r.date, true).replace('<span class="time">', `<span class="time">${esc(N.fromIso(r.date).toLocaleDateString(LOCALE[S.lang], { day: 'numeric', month: 'short' }))}<br>`)).join('')}</ul>` : ''}`;
}

function renderNotes() {
  const el = $('#view-notes'); if (tab !== 'notes') return;
  const notes = S.notes.slice().sort((a, b) => b.at - a.at);
  el.innerHTML = `
    <button class="btn primary block" data-act="new-note">${esc(T().newNote)}</button>
    <h2>${esc(T().voiceNotes)}</h2>
    ${notes.length ? `<ul class="list">${notes.map((n) => `<li class="item"><span class="what">${esc(n.text)}<small>${esc(new Date(n.at).toLocaleString(LOCALE[S.lang], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}</small></span>
      <button class="icon-btn" data-act="play-note" data-id="${n.id}" aria-label="${esc(T().listen)}">🔊</button><button class="icon-btn" data-act="del-note" data-id="${n.id}" aria-label="${esc(T().delete)}">🗑️</button></li>`).join('')}</ul>` : `<p class="empty">${esc(T().noNotes)}</p>`}
    <div class="row"><h2 class="spacer">${esc(T().checklists)}</h2><button class="btn small" data-act="add-checklist">${esc(T().newChecklist)}</button></div>
    ${S.checklists.map((cl) => `<div class="card view">
      <div class="row"><b class="spacer" style="font-size:1.1rem">📋 ${esc(cl.title)}</b>
        <button class="icon-btn" data-act="read-checklist" data-id="${cl.id}" aria-label="${esc(T().listen)}">🔊</button>
        <button class="icon-btn" data-act="del-checklist" data-id="${cl.id}" aria-label="${esc(T().delete)}">🗑️</button></div>
      <ul class="list">${cl.items.map((it, i) => `<li class="item ${it.d ? 'done' : ''}"><button class="check" data-act="toggle-item" data-id="${cl.id}" data-i="${i}" aria-pressed="${it.d}" aria-label="${esc(it.t)}">${it.d ? '✓' : ''}</button><span class="what">${esc(it.t)}</span></li>`).join('')}</ul>
      <form class="type-row" data-form="add-item" data-id="${cl.id}"><input name="item" maxlength="80" placeholder="${esc(T().addItem)}" aria-label="${esc(T().addItem)}"><button class="btn" type="submit">+</button></form>
    </div>`).join('')}`;
}

function renderFamily() {
  const el = $('#view-family'); if (tab !== 'family') return;
  const c = S.checkin;
  el.innerHTML = `
    <div class="card view">
      <h2 style="margin:0">💬 ${esc(T().checkin)}</h2>
      <p class="muted" style="margin:0">${esc(T().consentText)}</p>
      <div class="row wrap"><b class="spacer" style="color:${c.consent ? 'var(--ok)' : 'var(--muted)'}">${esc(c.consent ? T().consentOn : T().consentOff)}</b>
        ${c.consent ? `<button class="btn small danger" data-act="consent-revoke">${esc(T().revokeConsent)}</button>` : `<button class="btn primary" data-act="consent-give">${esc(T().giveConsent)}</button>`}</div>
      ${c.consent ? `<b>${esc(T().selectFamily)}</b>
        ${S.contacts.map((p) => `<label class="switch"><input type="checkbox" data-act="toggle-recipient" data-id="${p.id}" ${c.contactIds.includes(p.id) ? 'checked' : ''}> ${esc(p.name)} <span class="muted">(${esc(relLabel(S.lang, p.relation))})</span></label>`).join('')}
        <button class="btn primary block" data-act="send-checkin" ${c.contactIds.length ? '' : 'disabled'}>${esc(T().sendCheckin)}</button>` : ''}
      ${c.log.length ? `<details><summary>${esc(T().checkinLog)} (${c.log.length})</summary><ul class="log">${c.log.slice(0, 10).map((l) => `<li><b>${esc(new Date(l.at).toLocaleString(LOCALE[S.lang], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}</b> → ${esc(l.to.join(', '))}<br>${esc(l.msg)}<br><small class="muted">${esc(T().notSent)}</small></li>`).join('')}</ul></details>` : ''}
    </div>
    <div class="row"><h2 class="spacer">${esc(T().contacts)}</h2><button class="btn small" data-act="add-contact">${esc(T().addContact)}</button></div>
    <ul class="list">${S.contacts.map((p) => `<li class="item"><span class="avatar" style="width:48px;height:48px;font-size:1.2rem">${esc(p.name.replace(/^Dr\.?\s*/i, '').charAt(0))}</span>
      <span class="what"><b>${esc(p.name)}</b><small>${esc(relLabel(S.lang, p.relation))} · ${esc(p.phone)}</small></span>
      <button class="icon-btn" data-act="call-contact" data-id="${p.id}" aria-label="${esc(T().call)} ${esc(p.name)}">📞</button>
      <button class="icon-btn" data-act="edit-contact" data-id="${p.id}" aria-label="${esc(T().edit)}">✏️</button>
      <button class="icon-btn" data-act="del-contact" data-id="${p.id}" aria-label="${esc(T().delete)}">🗑️</button></li>`).join('')}</ul>`;
}

function renderSettings() {
  const el = $('#view-settings'); if (tab !== 'settings') return;
  el.innerHTML = `
    <div class="card view"><b>🌐 ${esc(T().language)}</b>
      <div class="seg">${Object.entries(LANGS).map(([k, v]) => `<button data-act="set-lang" data-lang="${k}" aria-pressed="${S.lang === k}">${esc(v.label)}</button>`).join('')}</div></div>
    <div class="card view"><b>🔠 ${esc(T().textSize)}</b>
      <div class="seg">${[[1, 'A'], [1.15, 'A+'], [1.3, 'A++']].map(([v, l]) => `<button data-act="scale" data-v="${v}" aria-pressed="${S.scale === v}" style="font-size:${v}rem">${l}</button>`).join('')}</div></div>
    <div class="card view"><b>🔊 ${esc(T().voiceOut)}</b>
      <div class="seg"><button data-act="voice" data-v="1" aria-pressed="${S.voiceOut}">${esc(T().on)}</button><button data-act="voice" data-v="0" aria-pressed="${!S.voiceOut}">${esc(T().off)}</button></div></div>
    <div class="card"><b>🔒 Privacy</b><p class="muted">${esc(T().privacy)}</p>
      <p class="muted">🤖 ${esc(aiAvailable ? T().aiOn : T().aiOff)}</p></div>
    <button class="btn danger block" data-act="reset">${esc(T().resetDemo)}</button>`;
}

function render() {
  document.documentElement.lang = { hi: 'hi', hinglish: 'en-IN', en: 'en', pa: 'pa' }[S.lang];
  document.documentElement.style.setProperty('--scale', S.scale);
  $('#lang-btn').textContent = `🌐 ${LANGS[S.lang].label}`;
  $('#ai-badge').textContent = aiAvailable ? `🤖 ${T().aiOn}` : `⚡ ${T().aiOff}`;
  document.querySelectorAll('.tabs button').forEach((b) => {
    b.querySelector('b').textContent = T()[b.dataset.tab];
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== `view-${tab}`; });
  renderHome(); renderSchedule(); renderNotes(); renderFamily(); renderSettings();
  if (showType && tab === 'home' && document.activeElement?.id !== 'type-input' && lastSource === 'text') $('#type-input')?.focus();
}
function setTab(t) { tab = t; render(); window.scrollTo({ top: 0 }); }

// ---------------- Events ----------------
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act], [data-tab]');
  if (!b) { if (e.target.id === 'modal') closeModal(); return; }
  if (b.dataset.tab && !b.dataset.act) return setTab(b.dataset.tab);
  const { act, id } = b.dataset;
  switch (act) {
    case 'mic': lastSource = 'voice'; return startListening();
    case 'show-type': showType = true; lastSource = 'text'; render(); return $('#type-input')?.focus();
    case 'say': return handleText(b.dataset.text, { source: lastSource });
    case 'yes': return handleText(S.lang === 'en' ? 'yes' : 'haan', { source: 'tap' });
    case 'no': return handleText(S.lang === 'en' ? 'no' : 'nahi', { source: 'tap' });
    case 'tab': return setTab(b.dataset.tabGo);
    case 'lang': return openModal(`<h3>🌐 ${esc(T().language)}</h3><div class="seg">${Object.entries(LANGS).map(([k, v]) => `<button data-act="set-lang" data-lang="${k}" aria-pressed="${S.lang === k}">${esc(v.label)}</button>`).join('')}</div><button class="btn block" data-act="close-modal">${esc(T().cancel)}</button>`);
    case 'set-lang': S.lang = b.dataset.lang; save(); closeModal(); convo.bot = ''; convo.actions = []; render(); return speak(Rp().welcome);
    case 'scale': S.scale = +b.dataset.v; save(); return render();
    case 'voice': S.voiceOut = b.dataset.v === '1'; save(); if (!S.voiceOut) window.speechSynthesis?.cancel(); return render();
    case 'reset': return modalConfirm(T().resetDemo, '', () => { const lang = S.lang; S = seed(); S.lang = lang; save(); pending = null; convo.you = ''; convo.bot = ''; convo.actions = []; convo.card = ''; render(); });
    case 'close-modal': return closeModal();
    case 'modal-yes': { const fn = modalYes; modalYes = null; closeModal(); return fn && fn(); }
    case 'toggle-done': {
      const rm = S.reminders.find((r) => r.id === id); const d = b.dataset.date;
      if (!rm) return undefined;
      rm.doneDates = isDone(rm, d) ? rm.doneDates.filter((x) => x !== d) : [...(rm.doneDates || []), d];
      save(); render();
      return isDone(rm, d) ? speak(Rp().ack()) : undefined;
    }
    case 'add-rem': return openReminderForm();
    case 'edit-rem': return openReminderForm(S.reminders.find((r) => r.id === id));
    case 'del-rem': { const rm = S.reminders.find((r) => r.id === id); return modalConfirm(T().delete, Rp().confirmDelete(rm.title, when(rm)), () => { S.reminders = S.reminders.filter((r) => r.id !== id); save(); render(); }); }
    case 'call-contact': { const c = contactById(id); if (!c) return undefined; convo.you = ''; return startCallConfirm(c); }
    case 'add-contact': return openContactForm();
    case 'edit-contact': return openContactForm(contactById(id));
    case 'del-contact': { const c = contactById(id); return modalConfirm(T().delete, c.name, () => { S.contacts = S.contacts.filter((x) => x.id !== id); S.checkin.contactIds = S.checkin.contactIds.filter((x) => x !== id); save(); render(); }); }
    case 'new-note': pending = { kind: 'dictation' }; convo.you = ''; lastSource = 'voice'; reply('noteAsk', [], { listenAfter: true }); return undefined;
    case 'play-note': { const n = S.notes.find((x) => x.id === id); return n && speak(n.text); }
    case 'del-note': { S.notes = S.notes.filter((x) => x.id !== id); save(); if (tab === 'home') { convo.actions = []; reply('cancelled'); } return render(); }
    case 'add-checklist': return openChecklistForm();
    case 'toggle-item': { const cl = S.checklists.find((x) => x.id === id); cl.items[+b.dataset.i].d = !cl.items[+b.dataset.i].d; save(); return render(); }
    case 'del-checklist': { const cl = S.checklists.find((x) => x.id === id); return modalConfirm(T().delete, cl.title, () => { S.checklists = S.checklists.filter((x) => x.id !== id); save(); render(); }); }
    case 'read-checklist': { const cl = S.checklists.find((x) => x.id === id); return speak(Rp().checklistRead(cl.title, cl.items.filter((i) => !i.d).map((i) => i.t))); }
    case 'consent-give': return openConsentModal();
    case 'consent-revoke': S.checkin.consent = false; save(); return render();
    case 'toggle-recipient': {
      const set = new Set(S.checkin.contactIds); if (b.checked) set.add(id); else set.delete(id);
      S.checkin.contactIds = [...set]; save(); return render();
    }
    case 'send-checkin': {
      const names = S.checkin.contactIds.map(contactById).filter(Boolean).map((p) => p.name).join(', ');
      return modalConfirm(T().sendCheckin, `${Rp().confirmCheckin(names)}\n\n${checkinMessage()}`, sendCheckin);
    }
    case 'due-done': { const rm = S.reminders.find((r) => r.id === id); const d = todayIso(); if (rm && !isDone(rm, d)) rm.doneDates.push(d); save(); closeModal(); render(); return speak(Rp().ack()); }
    case 'due-snooze': S.snooze[`${id}|${todayIso()}`] = Date.now() + 10 * 60000; save(); closeModal(); return speak(Rp().snoozed());
    default: return undefined;
  }
});

document.addEventListener('input', (e) => { if (e.target.id === 'type-input') typed = e.target.value; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  const fd = new FormData(f);
  const kind = f.dataset.form;
  if (kind === 'type') { const q = String(fd.get('q') || '').trim(); typed = ''; if (q) { lastSource = 'text'; handleText(q, { source: 'text' }); } return; }
  if (kind === 'reminder') {
    const data = { title: String(fd.get('title')).trim(), date: fd.get('date'), time: fd.get('time'), repeat: fd.get('repeat') ? 'daily' : null };
    if (!data.title || !data.time) return;
    if (editingReminderId) {
      const rm = S.reminders.find((r) => r.id === editingReminderId);
      Object.assign(rm, data);
      Object.keys(S.alerted).forEach((k) => k.startsWith(rm.id) && delete S.alerted[k]);
    } else S.reminders.push({ id: uid(), ...data, doneDates: [] });
    save(); closeModal(); render();
    speak(Rp().reminderSaved(data.title, whenText(S.lang, data.date, data.time, data.repeat)));
    return;
  }
  if (kind === 'contact') {
    const data = { name: String(fd.get('name')).trim(), relation: fd.get('relation'), phone: String(fd.get('phone')).trim() };
    if (editingContactId) Object.assign(contactById(editingContactId), data); else S.contacts.push({ id: uid(), ...data, primary: !S.contacts.length });
    save(); closeModal(); render(); return;
  }
  if (kind === 'checklist') {
    const items = String(fd.get('items') || '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean).map((t) => ({ t, d: false }));
    S.checklists.unshift({ id: uid(), title: String(fd.get('title')).trim() || 'Checklist', items }); save(); closeModal(); render(); return;
  }
  if (kind === 'add-item') {
    const t = String(fd.get('item') || '').trim(); if (!t) return;
    S.checklists.find((x) => x.id === f.dataset.id).items.push({ t, d: false }); save(); render();
  }
});
$('#privacy-stop').addEventListener('click', stopListening);

// ---------------- Boot ----------------
async function boot() {
  render();
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    if (res.ok) { const j = await res.json(); aiAvailable = !!j.ai; }
  } catch { aiAvailable = false; }
  render();
  setInterval(() => { const c = $('#clock'); if (c) c.textContent = clockText(N.nowHM()); checkDue(); }, 20000);
  setTimeout(checkDue, 4000);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
