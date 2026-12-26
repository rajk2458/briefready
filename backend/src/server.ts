import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { analyze } from './parser.js';
const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173' }), express.json({ limit: '50kb' }), rateLimit({ windowMs: 60_000, limit: 60 }));
const Body = z.object({ text: z.string().trim().min(10).max(10000) });
app.post('/api/brief/analyze', (req, res) => {
  const body = Body.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Enter between 10 and 10,000 characters.' });
  res.json(analyze(body.data.text));
});
app.listen(Number(process.env.PORT ?? 3001), () => console.log('API ready'));
