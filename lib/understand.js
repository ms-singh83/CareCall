// CareCall – AI understanding layer (Claude). Turns one spoken sentence into a structured intent.
// The browser falls back to its offline parser whenever this is unavailable or fails.
import Anthropic from '@anthropic-ai/sdk';

const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
const EFFORT = process.env.CLAUDE_EFFORT || 'low'; // low = fastest replies for a voice UI
let client = null;

export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const getClient = () => (client ??= new Anthropic({ timeout: 20_000, maxRetries: 1 }));

const str = { type: ['string', 'null'] };
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['intent', 'title', 'date', 'time', 'time_ambiguous', 'repeat', 'contact_id', 'note_text', 'items',
    'target_reminder_id', 'needs_clarification', 'clarification_question', 'reply'],
  properties: {
    intent: {
      type: 'string',
      enum: ['create_reminder', 'edit_reminder', 'delete_reminder', 'list_schedule', 'call_contact', 'create_note', 'read_notes',
        'create_checklist', 'read_checklist', 'checkin', 'emergency', 'greeting', 'thanks', 'help', 'smalltalk', 'unclear'],
    },
    title: str,
    date: { ...str, description: 'YYYY-MM-DD' },
    time: { ...str, description: 'HH:MM 24-hour' },
    time_ambiguous: { type: 'boolean' },
    repeat: { type: ['string', 'null'], enum: ['daily', null] },
    contact_id: str,
    note_text: str,
    items: { type: 'array', items: { type: 'string' } },
    target_reminder_id: str,
    needs_clarification: { type: 'boolean' },
    clarification_question: str,
    reply: { type: 'string' },
  },
};

const SYSTEM = `You are the language-understanding brain of CareCall, a voice assistant for elderly people in India.
The user speaks Hindi, Punjabi, English or Hinglish, often code-switching, and speech-to-text output may be in Devanagari,
Gurmukhi or Roman script and may contain recognition mistakes or regional-accent spellings. Work out what they mean.

You receive JSON with: user_said, language (hi | hinglish | en | pa), now (local ISO datetime, India), today, weekday,
contacts [{id,name,relation}], reminders [{id,title,date,time,repeat}].

Return ONE JSON object with the fields in the schema:
- intent: what they want. "Yaad dilana / remind" + a task = create_reminder. "Aaj/kal mere kya kaam hain" = list_schedule (date = that day).
  "X ko phone lagao / call my daughter" = call_contact (contact_id = best match from contacts by name OR relation; null if none fits).
  "Remind me to call X" is create_reminder, not call_contact. Note dictation = create_note (note_text = the note content only, in the user's words).
  "Notes sunao" = read_notes. Checklist/list for an appointment = create_checklist (items = things to carry; if none said and it is a doctor visit,
  suggest 4-5 sensible items in the user's language). Changing a reminder's time/date = edit_reminder; removing one = delete_reminder
  (target_reminder_id from reminders). Sharing "I'm fine" with family = checkin. Danger, fall, chest pain, "bachao" = emergency.
- title: short task title for reminders/checklists in the user's own language and script (e.g. "Doctor ke paas jaana"). No date/time words in it.
- date/time: resolve relative words against "now" ("kal" = tomorrow for future plans, "parson" = day after tomorrow, weekdays = next occurrence).
  "subah" = morning, "dopahar" = afternoon, "shaam" = evening, "raat" = night; "sadhe 9" = 9:30, "sava 9" = 9:15, "paune 9" = 8:45.
  If a reminder has a time but no date: today if the time is still ahead, otherwise tomorrow. If daily ("roz", "har din") set repeat "daily".
- time_ambiguous: true only when the hour (1-12) has no AM/PM and no subah/shaam/raat style word and context does not settle it
  (e.g. "dawai 9 baje"); put your best guess in time anyway.
- Never invent missing information. If the task, time or person is genuinely missing or the speech seems cut off/garbled,
  set needs_clarification true and ask ONE short simple question in clarification_question.
- reply: one short, warm, calm sentence (max 20 words) in the user's language setting: hi = Hindi in Devanagari, hinglish = Hinglish in Roman script,
  en = simple English, pa = Punjabi in Gurmukhi. Use a respectful tone ("aap"). For greeting/help/smalltalk/unclear this reply is spoken to the user.
  Do not claim to have done anything — the app confirms actions itself. Never give medical advice; for emergencies tell them to call 112.
Unused fields must be null (items = []).`;

function extractJson(text) {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('No JSON in model output');
  return JSON.parse(text.slice(a, b + 1));
}

async function callClaude(userContent) {
  const base = { model: MODEL, max_tokens: 4000, system: SYSTEM, messages: [{ role: 'user', content: userContent }] };
  try {
    // Preferred: structured output + server-side refusal fallback.
    return await getClient().beta.messages.create({
      ...base,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: EFFORT, format: { type: 'json_schema', schema: SCHEMA } },
    });
  } catch (err) {
    // If this model/account rejects one of those options, retry with a plain request.
    if (err instanceof Anthropic.BadRequestError) {
      return getClient().messages.create({ ...base, system: `${SYSTEM}\nRespond with ONLY the JSON object, no other text.` });
    }
    throw err;
  }
}

export async function understand(body = {}) {
  const text = String(body.text || '').trim().slice(0, 500);
  if (!text) return { error: 'empty' };
  const ctx = {
    user_said: text,
    language: ['hi', 'hinglish', 'en', 'pa'].includes(body.lang) ? body.lang : 'hinglish',
    now: String(body.now || new Date().toISOString()).slice(0, 40),
    today: String(body.today || '').slice(0, 10),
    weekday: String(body.weekday || '').slice(0, 12),
    contacts: (Array.isArray(body.contacts) ? body.contacts : []).slice(0, 30).map((c) => ({ id: String(c.id), name: String(c.name).slice(0, 60), relation: String(c.relation).slice(0, 30) })),
    reminders: (Array.isArray(body.reminders) ? body.reminders : []).slice(0, 60).map((r) => ({ id: String(r.id), title: String(r.title).slice(0, 120), date: r.date, time: r.time, repeat: r.repeat || null })),
  };
  const resp = await callClaude(JSON.stringify(ctx));
  if (resp.stop_reason === 'refusal') return { error: 'refusal' };
  const out = resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { result: extractJson(out), model: resp.model };
}

// Shared HTTP handler used by both Express (server.js) and Vercel (api/understand.js).
export async function handleUnderstand(body) {
  if (!aiConfigured()) return { status: 503, json: { error: 'ai_not_configured' } };
  try {
    const r = await understand(body);
    return { status: r.error ? 422 : 200, json: r };
  } catch (err) {
    console.error('[understand] AI error:', err?.status || '', err?.message || err);
    return { status: 502, json: { error: 'ai_failed' } };
  }
}
