import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { analyzeDeterministic } from './parser.js';
import { analyzeWithLlmAndVerify } from './llm.js';

const BodySchema = z.object({
  text: z.string().trim().min(10, 'Enter at least 10 characters.').max(10000, 'Maximum 10,000 characters allowed.'),
  domain: z.enum(['general', 'web', 'mobile', 'uiux', 'ecommerce']).optional().default('general'),
  followUpReplies: z.array(z.string().trim().max(2000)).max(20).optional().default([]),
});

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const allowedOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return cb(null, true);
        }
        return cb(null, false);
      },
    })
  );

  app.use(express.json({ limit: '50kb' }));

  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: 60,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many requests, please wait a moment and try again.' },
    })
  );

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'briefready-api',
      llmConfigured: Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim()),
    });
  });

  app.post('/api/brief/analyze', async (req, res) => {
    const parsed = BodySchema.safeParse(req.body);
    if (!parsed.success) {
      return void res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Enter between 10 and 10,000 characters.',
      });
    }

    const { text, domain, followUpReplies } = parsed.data;
    const aiResult = await analyzeWithLlmAndVerify(text, { domain, followUpReplies });
    if (aiResult) {
      return void res.json(aiResult);
    }

    return void res.json(analyzeDeterministic(text, { domain, followUpReplies }));
  });

  // Serve built frontend in single-service production deployments when dist/ exists
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/health') return next();
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({ service: 'briefready-api', status: 'ok', docs: '/health' });
    });
  }

  // Malformed JSON error handler
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      return void res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    return next(err);
  });

  return app;
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/').replace(/^\/+/, '')}`;

if (isMain) {
  const port = Number(process.env.PORT ?? 3001);
  createApp().listen(port, () => console.log(`BriefReady API listening on :${port}`));
}
