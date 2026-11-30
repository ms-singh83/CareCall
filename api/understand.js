// Vercel serverless function – same logic as the Express route.
import { handleUnderstand } from '../lib/understand.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { status, json } = await handleUnderstand(body);
  res.status(status).json(json);
}
