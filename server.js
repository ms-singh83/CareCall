import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aiConfigured, handleUnderstand } from './lib/understand.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '50kb' }));

// Tiny per-IP rate limit for the AI endpoint (protects your API key on a public demo).
const hits = new Map();
const LIMIT = Number(process.env.RATE_LIMIT_PER_MIN || 30);
app.use('/api/understand', (req, res, next) => {
  const ip = req.ip || 'x';
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  arr.push(now);
  hits.set(ip, arr);
  if (arr.length > LIMIT) return res.status(429).json({ error: 'rate_limited' });
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true, ai: aiConfigured() }));
app.post('/api/understand', async (req, res) => {
  const { status, json } = await handleUnderstand(req.body || {});
  res.status(status).json(json);
});

app.use(express.static(path.join(here, 'public'), { extensions: ['html'] }));

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => {
  console.log(`CareCall running at http://localhost:${PORT}  (AI: ${aiConfigured() ? 'Claude connected' : 'offline smart mode – set ANTHROPIC_API_KEY to enable'})`);
});
