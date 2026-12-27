import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import type { AppConfig } from './config.js';
import { openDatabase } from './db.js';
import { APP_NAME, APP_VERSION } from './lib/constants.js';
import { AppError } from './lib/errors.js';
import { hashPassword, randomToken } from './lib/security.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerAuthRoutes, registerSessionRoutes } from './routes/auth.js';
import type { RouteDeps } from './routes/deps.js';
import { registerDreamRoutes } from './routes/dreams.js';
import {
  authenticate,
  originAllowed,
  verifyCsrf,
} from './services/auth.js';

export interface BuildAppOptions {
  config: AppConfig;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config } = options;
  const db = openDatabase(config.dbPath);

  const app = Fastify({
    logger:
      options.logger === false
        ? false
        : {
            level: process.env.LOG_LEVEL ?? 'info',
            redact: {
              paths: [
                'req.headers.cookie',
                'req.headers.authorization',
                'req.headers["x-csrf-token"]',
                'res.headers["set-cookie"]',
              ],
              censor: '[redacted]',
            },
          },
    trustProxy: config.trustProxy,
    bodyLimit: 512 * 1024,
  });

  app.addHook('onClose', async () => {
    db.close();
  });

  app.decorateRequest('auth', null);

  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        upgradeInsecureRequests: config.cookieSecure === 'always' ? [] : null,
      },
    },
    strictTransportSecurity:
      config.cookieSecure === 'always' ? { maxAge: 15552000, includeSubDomains: true } : false,
    crossOriginEmbedderPolicy: false,
  });

  app.addHook('onSend', async (request, reply, payload) => {
    if (request.url.startsWith('/api/')) {
      reply.header('Cache-Control', 'no-store');
      reply.header('Pragma', 'no-cache');
    }
    return payload;
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
        },
      });
    }

    const statusCode =
      typeof (error as { statusCode?: unknown }).statusCode === 'number'
        ? ((error as { statusCode: number }).statusCode)
        : 500;
    const rawCode = (error as { code?: unknown }).code;
    const errorCode = typeof rawCode === 'string' ? rawCode : 'REQUEST_ERROR';

    if (statusCode >= 400 && statusCode < 500) {
      let message = 'The request could not be processed.';
      if (errorCode === 'FST_ERR_CTP_INVALID_JSON_BODY' || errorCode === 'FST_ERR_CTP_EMPTY_JSON_BODY') {
        message = 'The request body is not valid JSON.';
      } else if (errorCode === 'FST_ERR_CTP_BODY_TOO_LARGE') {
        message = 'The request body is too large.';
      } else if (statusCode === 415) {
        message = 'Unsupported content type. Send JSON requests with Content-Type: application/json.';
      } else if (statusCode === 404) {
        message = 'Not found.';
      }
      return reply.code(statusCode).send({ error: { code: errorCode, message } });
    }

    request.log.error({ err: error }, 'Unhandled request error');
    return reply.code(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong on the server. Please try again.',
      },
    });
  });

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  app.get('/api/health', async () => ({ status: 'ok', version: APP_VERSION }));

  app.get('/api/meta', async () => {
    const row = db.get<{ count: number }>('SELECT COUNT(*) AS count FROM users');
    const userCount = Number(row?.count ?? 0);
    return {
      name: APP_NAME,
      version: APP_VERSION,
      initialized: userCount > 0,
      // When only one account exists, the client hides the sharing surfaces
      // that only make sense with other people around.
      multiUser: userCount > 1,
      registration: 'invite-only',
    };
  });

  const deps: RouteDeps = {
    db,
    config,
    dummyHash: await hashPassword(randomToken(24)),
  };

  registerAuthRoutes(app, deps);

  // ---------------------------------------------------------------------------
  // Authenticated API: every route here requires a valid session and, for
  // state-changing methods, a matching CSRF token and same-origin request.
  // ---------------------------------------------------------------------------

  await app.register(async (protectedApp) => {
    protectedApp.addHook('preHandler', async (request, reply) => {
      const auth = authenticate(db, config, request, reply);
      if (!auth) {
        return reply.code(401).send({
          error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' },
        });
      }
      request.auth = auth;
    });

    protectedApp.addHook('preHandler', async (request, reply) => {
      const method = request.method.toUpperCase();
      if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
      const auth = request.auth;
      if (!auth) {
        return reply.code(401).send({
          error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' },
        });
      }
      if (!verifyCsrf(request, auth)) {
        return reply.code(403).send({
          error: {
            code: 'CSRF_FAILED',
            message: 'Your session security token was missing or invalid. Refresh and try again.',
          },
        });
      }
      if (!originAllowed(request, config)) {
        return reply.code(403).send({
          error: { code: 'ORIGIN_NOT_ALLOWED', message: 'This request origin is not allowed.' },
        });
      }
    });

    registerSessionRoutes(protectedApp, deps);
    registerDreamRoutes(protectedApp, deps);
    registerAdminRoutes(protectedApp, deps);
  });

  // ---------------------------------------------------------------------------
  // Static frontend + SPA fallback
  // ---------------------------------------------------------------------------

  const clientDir = config.clientDir;
  const hasClient = Boolean(clientDir && existsSync(join(clientDir, 'index.html')));

  if (clientDir && hasClient) {
    await app.register(fastifyStatic, {
      root: clientDir,
      prefix: '/',
      // Serve from disk on every request so a fresh `npm run build` is picked up
      // without restarting the server. Missing files fall through to the SPA
      // fallback below via reply.callNotFound().
      wildcard: true,
      cacheControl: false,
      setHeaders: (reply, filePath) => {
        if (filePath.includes(`${sep}assets${sep}`)) {
          reply.header('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          reply.header('Cache-Control', 'no-cache');
        }
      },
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const url = request.url.split('?')[0] ?? '/';
    if (url.startsWith('/api/') || url === '/api') {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } });
    }
    const method = request.method.toUpperCase();
    if ((method === 'GET' || method === 'HEAD') && clientDir && hasClient) {
      reply.header('Cache-Control', 'no-cache');
      return reply.sendFile('index.html');
    }
    return reply.code(404).type('text/plain; charset=utf-8').send(
      'Dreal API is running. The web interface has not been built yet — run "npm run build" and restart.',
    );
  });

  return app;
}
