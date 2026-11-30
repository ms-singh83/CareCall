import { localUnderstand, yesNo } from '../public/js/nlu.js';
const now = new Date(2026, 10, 30, 10, 0); // Mon 30 Nov 2026, 10:00
const ctx = {
  now,
  contacts: [
    { id: 'c1', name: 'Priya', relation: 'daughter' }, { id: 'c2', name: 'Rahul', relation: 'son' },
    { id: 'c3', name: 'Dr. Sharma', relation: 'doctor' },
  ],
  reminders: [{ id: 'r1', title: 'Doctor ke paas jaana', date: '2026-12-01', time: '09:00' }, { id: 'r2', title: 'BP ki dawai', date: '2026-11-30', time: '08:00' }],
};
const cases = [
  ['Kal subah 9 baje doctor ke paas jaana hai, mujhe yaad dilana.', { intent: 'create_reminder', date: '2026-12-01', time: '09:00', title: 'Doctor ke paas jaana' }],
  ['कल सुबह 9 बजे डॉक्टर के पास जाना है मुझे याद दिलाना', { intent: 'create_reminder', date: '2026-12-01', time: '09:00' }],
  ['Remind me to take medicine at 8 pm tomorrow', { intent: 'create_reminder', time: '20:00', title: 'Take medicine' }],
  ['dawai lene ki yaad dilana 9 baje', { intent: 'create_reminder', clarify: 'askPeriod' }],
  ['dawai lene ki yaad dilana', { intent: 'create_reminder', clarify: 'askTime' }],
  ['roz shaam sadhe 6 baje walk ka reminder', { intent: 'create_reminder', time: '18:30', repeat: 'daily' }],
  ['Aaj mere kya kaam hain?', { intent: 'list_schedule', date: '2026-11-30' }],
  ['आज मेरे क्या काम हैं', { intent: 'list_schedule' }],
  ['Meri beti ko phone lagao', { intent: 'call_contact', contactId: 'c1' }],
  ['मेरी बेटी को फोन लगाओ', { intent: 'call_contact', contactId: 'c1' }],
  ['ਮੇਰੀ ਧੀ ਨੂੰ ਫ਼ੋਨ ਲਾਓ', { intent: 'call_contact', contactId: 'c1' }],
  ['phone lagao', { intent: 'call_contact', clarify: 'askWho' }],
  ['Rahul ko call karna yaad dilana shaam 5 baje', { intent: 'create_reminder', time: '17:00' }],
  ['Note likho ki doodh wale ko 200 rupaye dene hain', { intent: 'create_note', noteText: 'Doodh wale ko 200 rupaye dene hain' }],
  ['mere notes sunao', { intent: 'read_notes' }],
  ['doctor wala reminder hatao', { intent: 'delete_reminder', targetId: 'r1' }],
  ['doctor wala reminder 10 baje kar do, badal do', { intent: 'edit_reminder', targetId: 'r1', time: '10:00' }],
  ['doctor ke liye checklist banao', { intent: 'create_checklist', title: 'Doctor appointment' }],
  ['checklist banao: reports, dawai aur aadhaar card', { intent: 'create_checklist' }],
  ['family ko bata do main theek hoon', { intent: 'checkin' }],
  ['bachao mujhe chest pain ho raha hai', { intent: 'emergency' }],
  ['namaste', { intent: 'greeting' }],
  ['kal ka', { intent: 'unclear' }],
];
let fail = 0;
for (const [text, exp] of cases) {
  const r = localUnderstand(text, ctx);
  const bad = Object.entries(exp).filter(([k, v]) => r[k] !== v);
  if (bad.length) { fail++; console.log('FAIL', text, '\n   got', JSON.stringify(r)); }
  else console.log('ok  ', text, '->', r.intent, r.title || r.noteText || r.time || r.contactId || (r.items||[]).join('|') || '');
}
for (const [t, e] of [['haan', 'yes'], ['हाँ', 'yes'], ['nahi', 'no'], ['theek hai', 'yes'], ['theek nahi', 'no'], ['ji', 'yes']]) if (yesNo(t) !== e) { fail++; console.log('FAIL yesNo', t); }
console.log(fail ? `${fail} failures` : 'all passed');
process.exit(fail ? 1 : 0);
