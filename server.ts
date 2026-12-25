import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Audio transcription (gemini-3.5-transcribe) requires v1beta on @google/genai.
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/flac',
  'audio/amr',
  'audio/3gpp',
  'video/webm',
]);

const MAX_AUDIO_BYTES = 12 * 1024 * 1024; // 12 MB decoded limit
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;
const ipRequests = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const history = (ipRequests.get(ip) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (history.length >= RATE_LIMIT_MAX) {
    ipRequests.set(ip, history);
    return true;
  }
  history.push(now);
  ipRequests.set(ip, history);
  if (ipRequests.size > 500) {
    for (const [k, list] of ipRequests.entries()) {
      const fresh = list.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
      if (fresh.length === 0) ipRequests.delete(k);
      else ipRequests.set(k, fresh);
    }
  }
  return false;
}

function normalizeAudioMime(rawMime: string): string {
  const base = rawMime.split(';')[0].split('|')[0].trim().toLowerCase();
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  if (base === 'video/webm') return 'audio/webm';
  if (base === 'audio/mp3') return 'audio/mpeg';
  if (ALLOWED_AUDIO_MIMES.has(base)) return base;
  return 'audio/webm';
}

function parseAudioDataUrl(
  audioDataUrl: string,
  fallbackMime?: string
): { base64: string; mimeType: string } | null {
  const trimmed = audioDataUrl.trim();
  if (!trimmed) return null;

  const dataUrlMatch = /^data:([^;,]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/.exec(trimmed);
  if (dataUrlMatch) {
    const rawMime = dataUrlMatch[1].trim().toLowerCase();
    if (!rawMime.startsWith('audio/') && rawMime !== 'video/webm' && rawMime !== 'application/octet-stream') {
      return null;
    }
    const base64 = dataUrlMatch[2].replace(/\s+/g, '');
    const effectiveMime = rawMime === 'application/octet-stream' ? fallbackMime || 'audio/webm' : rawMime;
    return { base64, mimeType: normalizeAudioMime(effectiveMime) };
  }

  // Raw base64 payload fallback if caller supplies mimeType explicitly
  if (/^[A-Za-z0-9+/=]+$/.test(trimmed) && fallbackMime) {
    return { base64: trimmed, mimeType: normalizeAudioMime(fallbackMime) };
  }

  return null;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '18mb' }));

  app.post('/api/transcribe', async (req: Request, res: Response) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(ip)) {
      res.status(429).json({ error: 'Too many transcription requests. Please wait a minute and try again.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Transcription service is not configured yet.' });
      return;
    }

    const body = req.body as { audioDataUrl?: unknown; mimeType?: unknown } | undefined;
    const rawAudio = typeof body?.audioDataUrl === 'string' ? body.audioDataUrl : '';
    const rawMime = typeof body?.mimeType === 'string' ? body.mimeType : '';

    const parsed = parseAudioDataUrl(rawAudio, rawMime);
    if (!parsed || !parsed.base64) {
      res.status(400).json({ error: 'Invalid or unsupported audio payload.' });
      return;
    }

    const estimatedBytes = Math.floor((parsed.base64.length * 3) / 4);
    if (estimatedBytes <= 0) {
      res.status(400).json({ error: 'Audio payload is empty.' });
      return;
    }
    if (estimatedBytes > MAX_AUDIO_BYTES) {
      res.status(413).json({ error: 'Audio file is too large to transcribe (max 12 MB).' });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: parsed.base64,
            mime_type: parsed.mimeType,
          },
          {
            type: 'text',
            text: 'Transcribe this voice message verbatim in the exact spoken language or languages. Automatically detect the spoken language (for example Persian, English, Arabic, or mixed speech). Output only the transcribed text with natural punctuation—no translation, no explanation, no quotes, and no speaker labels. If there is no intelligible speech, return an empty string.',
          },
        ],
        store: false,
      });

      const transcript = (interaction.output_text || '').trim().slice(0, 4000);
      res.json({ transcript });
    } catch (err: unknown) {
      const status = (err as { status?: number })?.status;
      const msg = err instanceof Error ? err.message : 'Transcription failed.';
      console.error('Transcription error:', status || '', msg);
      if (status === 429) {
        res.status(429).json({ error: 'Transcription quota reached. Please try again later.' });
        return;
      }
      if (status === 401 || status === 403) {
        res.status(502).json({ error: 'Transcription API key error. Please verify Settings > Secrets.' });
        return;
      }
      res.status(502).json({ error: 'Failed to transcribe voice message.' });
    }
  });

  app.use((err: { status?: number; type?: string; message?: string }, req: Request, res: Response, next: (e?: unknown) => void) => {
    if (req.path.startsWith('/api/')) {
      const status = err?.type === 'entity.too.large' ? 413 : err?.status || 400;
      res.status(status).json({
        error:
          status === 413
            ? 'Audio payload is too large to transcribe (max 12 MB).'
            : 'Invalid request payload.',
      });
      return;
    }
    next(err);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CoolGram server running on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
