import { aiConfigured } from '../lib/understand.js';

export default function handler(_req, res) {
  res.status(200).json({ ok: true, ai: aiConfigured() });
}
