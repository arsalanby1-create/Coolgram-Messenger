import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth, type Auth as AdminAuth } from 'firebase-admin/auth';
import {
  createRateLimiter,
  extractBearerToken,
  hasValidAudioMagicBytes,
  isVerifiedAdminToken,
  MAX_AUDIO_BYTES,
  MAX_TRANSCRIPT_LENGTH,
  parseAudioDataUrl,
  parseTrustProxy,
} from './server/security.ts';

export { isVerifiedAdminToken };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Load Firebase projectId from firebase-applet-config.json so verifyIdToken() works
// without requiring service-account IAM privileges.
function initFirebaseAdminAuth(): AdminAuth | null {
  try {
    const configPath = path.join(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    const projectId = (raw.projectId || '').trim();
    if (!projectId || projectId === 'remixed-project-id') {
      return null;
    }
    const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
    return getAdminAuth(adminApp);
  } catch (err) {
    console.error('Firebase Admin auth init error:', err instanceof Error ? err.message : 'unknown');
    return null;
  }
}

const adminAuth = initFirebaseAdminAuth();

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

const rateLimiter = createRateLimiter({
  redisUrl: process.env.RATE_LIMIT_REDIS_URL,
  redisToken: process.env.RATE_LIMIT_REDIS_TOKEN,
  isProd: IS_PROD,
});

const IP_RATE_LIMIT_MAX = 30;
const USER_RATE_LIMIT_MAX = 12;
const RATE_LIMIT_WINDOW_MS = 60_000;
const TRANSCRIBE_TIMEOUT_MS = 45_000;

function logApiEvent(entry: {
  route: string;
  status: number;
  durationMs: number;
  reason?: string;
}): void {
  // Never log Authorization headers, API keys, user emails, audio bytes, or transcripts.
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      route: entry.route,
      status: entry.status,
      durationMs: entry.durationMs,
      ...(entry.reason ? { reason: entry.reason } : {}),
    })
  );
}

async function verifyAuthenticatedUser(
  req: Request,
  res: Response
): Promise<{ uid: string } | null> {
  if (!adminAuth) {
    res.status(503).json({
      error: 'Authentication verification is unavailable on this server.',
      code: 'auth_unavailable',
    });
    return null;
  }

  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({
      error: 'Authentication required. Please sign in and try again.',
      code: 'auth_required',
    });
    return null;
  }

  try {
    // Note: verifyIdToken(token) needs no IAM role and works on Google-hosted Starter Tier projects.
    // Server-side revocation checks (verifyIdToken(token, true)) require a user-owned project with roles/firebaseauth.viewer.
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid) {
      res.status(401).json({ error: 'Invalid authentication token.', code: 'auth_invalid' });
      return null;
    }
    if (decoded.email_verified !== true) {
      res.status(403).json({
        error: 'Verified email address is required to use voice transcription.',
        code: 'email_unverified',
      });
      return null;
    }
    return { uid: decoded.uid };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const isExpired = code === 'auth/id-token-expired';
    res.status(401).json({
      error: isExpired
        ? 'Your session has expired. Please refresh or sign in again.'
        : 'Invalid authentication token.',
      code: isExpired ? 'auth_expired' : 'auth_invalid',
    });
    return null;
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const timeoutErr = new Error('Transcription request timed out.') as Error & {
            code?: string;
          };
          timeoutErr.code = 'timeout';
          reject(timeoutErr);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY, IS_PROD));

  // Security headers compatible with iframe preview (intentionally omits X-Frame-Options).
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
      authConfigured: Boolean(adminAuth),
      transcriptionConfigured: Boolean(process.env.GEMINI_API_KEY),
      rateLimiter: rateLimiter.backend,
      productionFailClosed: IS_PROD,
    });
  });

  app.post(
    '/api/transcribe',
    (req: Request, res: Response, next: NextFunction) => {
      if (!req.is('application/json')) {
        res.status(415).json({
          error: 'Content-Type must be application/json.',
          code: 'unsupported_media_type',
        });
        return;
      }
      next();
    },
    express.json({ limit: '18mb' }),
    async (req: Request, res: Response) => {
      const startMs = Date.now();
      res.setHeader('Cache-Control', 'no-store');

      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      const ipLimit = await rateLimiter.check(`ip:${ip}`, IP_RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
      if (ipLimit.unavailable) {
        res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
        res.status(503).json({
          error: 'Rate limiting service is temporarily unavailable. Please try again shortly.',
          code: 'rate_limiter_unavailable',
        });
        logApiEvent({
          route: '/api/transcribe',
          status: 503,
          durationMs: Date.now() - startMs,
          reason: 'rate_limiter_unavailable',
        });
        return;
      }
      if (!ipLimit.allowed) {
        res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
        res.status(429).json({
          error: 'Too many requests from this network. Please wait a minute and try again.',
          code: 'rate_limited',
        });
        logApiEvent({
          route: '/api/transcribe',
          status: 429,
          durationMs: Date.now() - startMs,
          reason: 'ip_rate_limit',
        });
        return;
      }

      const authUser = await verifyAuthenticatedUser(req, res);
      if (!authUser) {
        logApiEvent({
          route: '/api/transcribe',
          status: res.statusCode,
          durationMs: Date.now() - startMs,
          reason: 'auth_failed',
        });
        return;
      }

      const userLimit = await rateLimiter.check(
        `uid:${authUser.uid}`,
        USER_RATE_LIMIT_MAX,
        RATE_LIMIT_WINDOW_MS
      );
      if (userLimit.unavailable) {
        res.setHeader('Retry-After', String(userLimit.retryAfterSec));
        res.status(503).json({
          error: 'Rate limiting service is temporarily unavailable. Please try again shortly.',
          code: 'rate_limiter_unavailable',
        });
        logApiEvent({
          route: '/api/transcribe',
          status: 503,
          durationMs: Date.now() - startMs,
          reason: 'rate_limiter_unavailable',
        });
        return;
      }
      if (!userLimit.allowed) {
        res.setHeader('Retry-After', String(userLimit.retryAfterSec));
        res.status(429).json({
          error: 'Too many transcription requests. Please wait a minute and try again.',
          code: 'rate_limited',
        });
        logApiEvent({
          route: '/api/transcribe',
          status: 429,
          durationMs: Date.now() - startMs,
          reason: 'user_rate_limit',
        });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'Transcription service is not configured yet.',
          code: 'service_unconfigured',
        });
        logApiEvent({
          route: '/api/transcribe',
          status: 503,
          durationMs: Date.now() - startMs,
          reason: 'missing_api_key',
        });
        return;
      }

      const body = req.body as { audioDataUrl?: unknown; mimeType?: unknown } | undefined;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({ error: 'Invalid request body.', code: 'invalid_body' });
        return;
      }

      const rawAudio = typeof body.audioDataUrl === 'string' ? body.audioDataUrl : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType : '';

      const parsed = parseAudioDataUrl(rawAudio, rawMime);
      if (!parsed || !parsed.base64) {
        res.status(400).json({
          error: 'Invalid or unsupported audio payload.',
          code: 'invalid_audio',
        });
        return;
      }

      const estimatedBytes = Math.floor((parsed.base64.length * 3) / 4);
      if (estimatedBytes <= 0) {
        res.status(400).json({ error: 'Audio payload is empty.', code: 'empty_audio' });
        return;
      }
      if (estimatedBytes > MAX_AUDIO_BYTES) {
        res.status(413).json({
          error: 'Audio file is too large to transcribe (max 12 MB).',
          code: 'payload_too_large',
        });
        return;
      }

      const decoded = Buffer.from(parsed.base64, 'base64');
      if (decoded.length === 0 || decoded.length > MAX_AUDIO_BYTES) {
        res.status(decoded.length === 0 ? 400 : 413).json({
          error:
            decoded.length === 0
              ? 'Audio payload is empty.'
              : 'Audio file is too large to transcribe (max 12 MB).',
          code: decoded.length === 0 ? 'empty_audio' : 'payload_too_large',
        });
        return;
      }
      if (!hasValidAudioMagicBytes(decoded)) {
        res.status(400).json({
          error: 'Audio content does not match a supported audio format.',
          code: 'invalid_audio_signature',
        });
        logApiEvent({
          route: '/api/transcribe',
          status: 400,
          durationMs: Date.now() - startMs,
          reason: 'invalid_magic_bytes',
        });
        return;
      }

      try {
        const interaction = await withTimeout(
          audioAi.interactions.create({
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
          }),
          TRANSCRIBE_TIMEOUT_MS
        );

        const transcript = (interaction.output_text || '').trim().slice(0, MAX_TRANSCRIPT_LENGTH);
        res.json({ transcript });
        logApiEvent({
          route: '/api/transcribe',
          status: 200,
          durationMs: Date.now() - startMs,
        });
      } catch (err: unknown) {
        const errCode = (err as { code?: string })?.code;
        const status = (err as { status?: number })?.status;
        if (errCode === 'timeout') {
          res.status(504).json({
            error: 'Transcription timed out. Please try again with a shorter voice message.',
            code: 'timeout',
          });
          logApiEvent({
            route: '/api/transcribe',
            status: 504,
            durationMs: Date.now() - startMs,
            reason: 'upstream_timeout',
          });
          return;
        }
        if (status === 429) {
          res.status(429).json({
            error: 'Transcription quota reached. Please try again later.',
            code: 'quota_exceeded',
          });
          logApiEvent({
            route: '/api/transcribe',
            status: 429,
            durationMs: Date.now() - startMs,
            reason: 'upstream_429',
          });
          return;
        }
        if (status === 401 || status === 403) {
          res.status(502).json({
            error: 'Transcription API key error. Please verify server environment secrets.',
            code: 'upstream_auth_error',
          });
          logApiEvent({
            route: '/api/transcribe',
            status: 502,
            durationMs: Date.now() - startMs,
            reason: `upstream_${status}`,
          });
          return;
        }
        res.status(502).json({
          error: 'Failed to transcribe voice message.',
          code: 'upstream_error',
        });
        logApiEvent({
          route: '/api/transcribe',
          status: 502,
          durationMs: Date.now() - startMs,
          reason: status ? `upstream_${status}` : 'upstream_error',
        });
      }
    }
  );

  // Return clean JSON for body-parser and API errors.
  app.use(
    (
      err: { status?: number; type?: string },
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      if (req.path.startsWith('/api/')) {
        const status = err?.type === 'entity.too.large' ? 413 : err?.status || 400;
        res.status(status).json({
          error:
            status === 413
              ? 'Audio payload is too large to transcribe (max 12 MB).'
              : 'Invalid request payload.',
          code: status === 413 ? 'payload_too_large' : 'invalid_payload',
        });
        return;
      }
      next(err);
    }
  );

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
        res.status(404).json({ error: 'Not found', code: 'not_found' });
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
    console.log(
      `CoolGram server running on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'}, rateLimiter=${rateLimiter.backend})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'unknown');
  process.exit(1);
});
