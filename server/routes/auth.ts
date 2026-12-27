import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  LOGIN_MAX_FAILURES_PER_IP,
  LOGIN_MAX_FAILURES_PER_USER,
  LOGIN_WINDOW_MINUTES,
  ROLES,
} from '../lib/constants.js';
import { AppError, notFound } from '../lib/errors.js';
import {
  getPreferences,
  parseJsonStringArray,
  serializeUser,
  type UserRow,
} from '../lib/models.js';
import { hashPassword, randomToken, sha256, verifyPassword } from '../lib/security.js';
import {
  changePasswordSchema,
  deleteAccountSchema,
  idParamSchema,
  loginSchema,
  parseInput,
  passwordIssues,
  preferencesUpdateSchema,
  profileUpdateSchema,
  registerSchema,
  setupSchema,
} from '../lib/validation.js';
import {
  clearSessionCookie,
  createSession,
  sessionMetaFromRequest,
  sessionResponse,
  setSessionCookie,
} from '../services/auth.js';
import { validateShareRecipients } from '../services/dreams.js';
import { getAuth, type RouteDeps } from './deps.js';

function assertPasswordAllowedForUsername(password: string, username: string): void {
  const issues = passwordIssues(password, username);
  const blocking = issues.find((issue) => issue.includes('username'));
  if (blocking) {
    throw new AppError(400, 'VALIDATION_ERROR', blocking, { password: blocking, newPassword: blocking });
  }
}

export function registerAuthRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config, dummyHash } = deps;

  // ---------------------------------------------------------------------------
  // Public: first-run setup, invite registration, login
  // ---------------------------------------------------------------------------

  app.post('/api/auth/setup', async (request, reply) => {
    const existing = db.get<{ count: number }>('SELECT COUNT(*) AS count FROM users');
    if (Number(existing?.count ?? 0) > 0) {
      throw new AppError(409, 'ALREADY_INITIALIZED', 'Dreal is already set up. Sign in instead.');
    }

    const input = parseInput(setupSchema, request.body);
    assertPasswordAllowedForUsername(input.password, input.username);
    const passwordHash = await hashPassword(input.password);
    const now = new Date().toISOString();
    const userId = randomUUID();
    const meta = sessionMetaFromRequest(request);

    const session = db.transaction(() => {
      const countRow = db.get<{ count: number }>('SELECT COUNT(*) AS count FROM users');
      if (Number(countRow?.count ?? 0) > 0) {
        throw new AppError(409, 'ALREADY_INITIALIZED', 'Dreal is already set up. Sign in instead.');
      }
      db.run(
        `INSERT INTO users (id, username, display_name, email, password_hash, role, disabled, created_at, updated_at, last_login_at)
         VALUES (?, ?, ?, NULL, ?, 'admin', 0, ?, ?, ?)`,
        userId,
        input.username,
        input.displayName,
        passwordHash,
        now,
        now,
        now,
      );
      db.run(
        `INSERT INTO user_preferences (user_id, theme_mode, accent, default_visibility, default_share_ids, updated_at)
         VALUES (?, 'dark', 'blue', 'private', '[]', ?)`,
        userId,
        now,
      );
      return createSession(db, userId, meta);
    });

    setSessionCookie(reply, request, config, session.token);
    const user = db.get<UserRow>('SELECT * FROM users WHERE id = ?', userId);
    const prefs = getPreferences(db, userId);
    if (!user) throw new Error('Setup failed to create the admin account.');
    reply.code(201);
    return sessionResponse(user, prefs, session.csrfToken);
  });

  app.post('/api/auth/register', async (request, reply) => {
    const input = parseInput(registerSchema, request.body);
    assertPasswordAllowedForUsername(input.password, input.username);
    const tokenHash = sha256(input.token);
    const nowIso = new Date().toISOString();

    const invite = db.get<{ id: string; role: string; expires_at: string; used_at: string | null }>(
      'SELECT id, role, expires_at, used_at FROM invites WHERE token_hash = ?',
      tokenHash,
    );
    if (!invite || invite.used_at || invite.expires_at <= nowIso) {
      throw new AppError(400, 'INVITE_INVALID', 'This invitation is invalid, already used, or has expired.');
    }

    const passwordHash = await hashPassword(input.password);
    const userId = randomUUID();
    const role = ROLES.includes(invite.role as (typeof ROLES)[number]) ? (invite.role as 'admin' | 'member') : 'member';
    const meta = sessionMetaFromRequest(request);

    const session = db.transaction(() => {
      const freshInvite = db.get<{ id: string; role: string; expires_at: string; used_at: string | null }>(
        'SELECT id, role, expires_at, used_at FROM invites WHERE id = ? AND token_hash = ?',
        invite.id,
        tokenHash,
      );
      const nowInside = new Date().toISOString();
      if (!freshInvite || freshInvite.used_at || freshInvite.expires_at <= nowInside) {
        throw new AppError(400, 'INVITE_INVALID', 'This invitation is invalid, already used, or has expired.');
      }

      const taken = db.get<{ id: string }>('SELECT id FROM users WHERE username = ?', input.username);
      if (taken) {
        throw new AppError(400, 'VALIDATION_ERROR', 'That username is already taken.', {
          username: 'That username is already taken.',
        });
      }

      db.run(
        `INSERT INTO users (id, username, display_name, email, password_hash, role, disabled, created_at, updated_at, last_login_at)
         VALUES (?, ?, ?, NULL, ?, ?, 0, ?, ?, ?)`,
        userId,
        input.username,
        input.displayName,
        passwordHash,
        role,
        nowInside,
        nowInside,
        nowInside,
      );
      db.run(
        `INSERT INTO user_preferences (user_id, theme_mode, accent, default_visibility, default_share_ids, updated_at)
         VALUES (?, 'dark', 'blue', 'private', '[]', ?)`,
        userId,
        nowInside,
      );
      db.run('UPDATE invites SET used_by = ?, used_at = ? WHERE id = ?', userId, nowInside, invite.id);
      return createSession(db, userId, meta);
    });

    setSessionCookie(reply, request, config, session.token);
    const user = db.get<UserRow>('SELECT * FROM users WHERE id = ?', userId);
    const prefs = getPreferences(db, userId);
    if (!user) throw new Error('Registration failed to create the account.');
    reply.code(201);
    return sessionResponse(user, prefs, session.csrfToken);
  });

  app.post('/api/auth/login', async (request, reply) => {
    const input = parseInput(loginSchema, request.body);
    const now = new Date();
    const nowIso = now.toISOString();
    const windowStart = new Date(now.getTime() - LOGIN_WINDOW_MINUTES * 60 * 1000).toISOString();
    const meta = sessionMetaFromRequest(request);

    const usernameFailures = db.get<{ count: number }>(
      'SELECT COUNT(*) AS count FROM login_failures WHERE username = ? AND created_at > ?',
      input.username,
      windowStart,
    );
    const ipFailures = db.get<{ count: number }>(
      'SELECT COUNT(*) AS count FROM login_failures WHERE ip = ? AND created_at > ?',
      meta.ip,
      windowStart,
    );

    if (
      Number(usernameFailures?.count ?? 0) >= LOGIN_MAX_FAILURES_PER_USER ||
      Number(ipFailures?.count ?? 0) >= LOGIN_MAX_FAILURES_PER_IP
    ) {
      reply.header('Retry-After', String(LOGIN_WINDOW_MINUTES * 60));
      throw new AppError(
        429,
        'TOO_MANY_ATTEMPTS',
        `Too many sign-in attempts. Please wait ${LOGIN_WINDOW_MINUTES} minutes and try again.`,
      );
    }

    const recordFailure = (): void => {
      db.run('INSERT INTO login_failures (username, ip, created_at) VALUES (?, ?, ?)', input.username, meta.ip, nowIso);
      db.run(
        'DELETE FROM login_failures WHERE created_at < ?',
        new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
      );
    };

    const user = db.get<UserRow>('SELECT * FROM users WHERE username = ?', input.username);
    const hashToCheck = user?.password_hash ?? dummyHash;
    const result = await verifyPassword(input.password, hashToCheck);

    if (!user || !result.valid || user.disabled !== 0) {
      recordFailure();
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password.');
    }

    if (result.needsRehash) {
      const rehashed = await hashPassword(input.password);
      db.run('UPDATE users SET password_hash = ? WHERE id = ?', rehashed, user.id);
    }

    db.run('DELETE FROM login_failures WHERE username = ?', input.username);
    db.run('UPDATE users SET last_login_at = ? WHERE id = ?', nowIso, user.id);
    const session = createSession(db, user.id, meta, now);
    setSessionCookie(reply, request, config, session.token);
    const prefs = getPreferences(db, user.id);
    const freshUser = db.get<UserRow>('SELECT * FROM users WHERE id = ?', user.id) ?? user;
    return sessionResponse(freshUser, prefs, session.csrfToken);
  });
}

/**
 * Routes that require an authenticated session. Registered inside the protected
 * Fastify plugin, where the authentication and CSRF hooks run before handlers.
 */
export function registerSessionRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps;

  app.post('/api/auth/logout', async (request, reply) => {
    const auth = getAuth(request);
    db.run('DELETE FROM sessions WHERE id = ?', auth.sessionId);
    clearSessionCookie(reply, request, config);
    return { ok: true };
  });

  app.get('/api/auth/me', async (request) => {
    const auth = getAuth(request);
    const user = db.get<UserRow>('SELECT * FROM users WHERE id = ?', auth.user.id) ?? auth.user;
    const prefs = getPreferences(db, user.id);
    return sessionResponse(user, prefs, auth.csrfToken);
  });

  app.patch('/api/auth/profile', async (request) => {
    const auth = getAuth(request);
    const input = parseInput(profileUpdateSchema, request.body);
    const now = new Date().toISOString();
    const displayName = input.displayName ?? auth.user.display_name;
    const email = input.email === undefined ? auth.user.email : input.email;

    db.run(
      'UPDATE users SET display_name = ?, email = ?, updated_at = ? WHERE id = ?',
      displayName,
      email,
      now,
      auth.user.id,
    );
    const user = db.get<UserRow>('SELECT * FROM users WHERE id = ?', auth.user.id);
    if (!user) throw notFound('Account not found.');
    return { user: serializeUser(user, getPreferences(db, user.id)) };
  });

  app.post('/api/auth/password', async (request, reply) => {
    const auth = getAuth(request);
    const input = parseInput(changePasswordSchema, request.body);
    assertPasswordAllowedForUsername(input.newPassword, auth.user.username);

    if (input.currentPassword === input.newPassword) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose a password you have not used here before.', {
        newPassword: 'Choose a password you have not used here before.',
      });
    }

    const current = db.get<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = ?',
      auth.user.id,
    );
    if (!current) throw notFound('Account not found.');
    const verification = await verifyPassword(input.currentPassword, current.password_hash);
    if (!verification.valid) {
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.', {
        currentPassword: 'Your current password is incorrect.',
      });
    }

    const newHash = await hashPassword(input.newPassword);
    const newToken = randomToken(32);
    const newCsrf = randomToken(32);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const nowIso = now.toISOString();

    db.transaction(() => {
      db.run(
        'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
        newHash,
        nowIso,
        auth.user.id,
      );
      db.run(
        `UPDATE sessions SET token_hash = ?, csrf_token = ?, expires_at = ?, last_seen_at = ?
         WHERE id = ? AND user_id = ?`,
        sha256(newToken),
        newCsrf,
        expiresAt,
        nowIso,
        auth.sessionId,
        auth.user.id,
      );
      db.run('DELETE FROM sessions WHERE user_id = ? AND id != ?', auth.user.id, auth.sessionId);
    });

    setSessionCookie(reply, request, config, newToken);
    const user = db.get<UserRow>('SELECT * FROM users WHERE id = ?', auth.user.id);
    if (!user) throw notFound('Account not found.');
    return sessionResponse(user, getPreferences(db, user.id), newCsrf);
  });

  app.get('/api/auth/sessions', async (request) => {
    const auth = getAuth(request);
    const rows = db.all<{
      id: string;
      created_at: string;
      last_seen_at: string;
      expires_at: string;
      ip: string | null;
      user_agent: string | null;
    }>(
      `SELECT id, created_at, last_seen_at, expires_at, ip, user_agent
       FROM sessions WHERE user_id = ? AND expires_at > ?
       ORDER BY last_seen_at DESC`,
      auth.user.id,
      new Date().toISOString(),
    );
    return {
      sessions: rows.map((row) => ({
        id: row.id,
        createdAt: row.created_at,
        lastSeenAt: row.last_seen_at,
        expiresAt: row.expires_at,
        ip: row.ip,
        userAgent: row.user_agent,
        current: row.id === auth.sessionId,
      })),
    };
  });

  app.delete('/api/auth/sessions/:id', async (request, reply) => {
    const auth = getAuth(request);
    const { id } = parseInput(idParamSchema, request.params);
    const row = db.get<{ id: string; user_id: string }>('SELECT id, user_id FROM sessions WHERE id = ?', id);
    if (!row || row.user_id !== auth.user.id) {
      throw notFound('Session not found.');
    }
    db.run('DELETE FROM sessions WHERE id = ? AND user_id = ?', id, auth.user.id);
    if (id === auth.sessionId) {
      clearSessionCookie(reply, request, config);
    }
    return { ok: true, current: id === auth.sessionId };
  });

  app.delete('/api/auth/sessions', async (request) => {
    const auth = getAuth(request);
    const result = db.run('DELETE FROM sessions WHERE user_id = ? AND id != ?', auth.user.id, auth.sessionId);
    return { revoked: Number(result.changes) };
  });

  app.delete('/api/auth/account', async (request, reply) => {
    const auth = getAuth(request);
    const input = parseInput(deleteAccountSchema, request.body);
    const verification = await verifyPassword(input.password, auth.user.password_hash);
    if (!verification.valid) {
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Your password is incorrect.', {
        password: 'Your password is incorrect.',
      });
    }
    if (auth.user.role === 'admin') {
      const otherAdmins = db.get<{ count: number }>(
        "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND disabled = 0 AND id != ?",
        auth.user.id,
      );
      if (Number(otherAdmins?.count ?? 0) === 0) {
        throw new AppError(
          409,
          'LAST_ADMIN',
          'You are the only active admin. Promote another member before deleting your account.',
        );
      }
    }
    db.run('DELETE FROM users WHERE id = ?', auth.user.id);
    clearSessionCookie(reply, request, config);
    return { ok: true };
  });

  app.patch('/api/me/preferences', async (request) => {
    const auth = getAuth(request);
    const input = parseInput(preferencesUpdateSchema, request.body);
    const current = getPreferences(db, auth.user.id);

    const nextTheme = input.themeMode ?? current.theme_mode;
    const nextAccent = input.accent ?? current.accent;
    let nextVisibility = input.defaultVisibility ?? current.default_visibility;
    let nextShareIds = parseJsonStringArray(current.default_share_ids);

    if (input.defaultShareIds !== undefined) {
      nextShareIds = input.defaultShareIds;
    }

    if (input.defaultVisibility !== undefined || input.defaultShareIds !== undefined) {
      if (nextVisibility === 'users') {
        nextShareIds = validateShareRecipients(db, auth.user.id, 'users', nextShareIds);
      } else {
        nextShareIds = [];
      }
    }

    db.run(
      `UPDATE user_preferences
       SET theme_mode = ?, accent = ?, default_visibility = ?, default_share_ids = ?, updated_at = ?
       WHERE user_id = ?`,
      nextTheme,
      nextAccent,
      nextVisibility,
      JSON.stringify(nextShareIds),
      new Date().toISOString(),
      auth.user.id,
    );

    const prefs = getPreferences(db, auth.user.id);
    const user = db.get<UserRow>('SELECT * FROM users WHERE id = ?', auth.user.id) ?? auth.user;
    return { user: serializeUser(user, prefs) };
  });

  app.get('/api/users/directory', async (request) => {
    const auth = getAuth(request);
    const users = db.all<{ id: string; username: string; display_name: string }>(
      `SELECT id, username, display_name FROM users
       WHERE disabled = 0 AND id != ?
       ORDER BY display_name COLLATE NOCASE ASC`,
      auth.user.id,
    );
    return {
      users: users.map((user) => ({ id: user.id, username: user.username, displayName: user.display_name })),
    };
  });
}

