import { randomUUID } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config.js';
import type { DrealDb } from '../db.js';
import { SESSION_COOKIE, SESSION_TTL_DAYS } from '../lib/constants.js';
import {
  getPreferences,
  serializeUser,
  type AuthContext,
  type PreferencesRow,
  type UserDto,
  type UserRow,
} from '../lib/models.js';
import { randomToken, safeEqual, sha256 } from '../lib/security.js';

const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
const ROLLING_THRESHOLD_MS = 15 * 24 * 60 * 60 * 1000;
const LAST_SEEN_UPDATE_MS = 60 * 60 * 1000;

export interface SessionMeta {
  ip: string;
  userAgent: string;
}

export interface CreatedSession {
  id: string;
  token: string;
  csrfToken: string;
  expiresAt: string;
}

export function sessionMetaFromRequest(request: FastifyRequest): SessionMeta {
  const forwarded = request.headers['x-forwarded-for'];
  const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0];
  const ip =
    (request.ip || forwardedIp || request.socket.remoteAddress || 'unknown')
      .toString()
      .trim()
      .slice(0, 64) || 'unknown';
  const userAgent = (request.headers['user-agent'] ?? 'unknown').toString().slice(0, 255);
  return { ip, userAgent };
}

export function createSession(db: DrealDb, userId: string, meta: SessionMeta, now = new Date()): CreatedSession {
  const id = randomUUID();
  const token = randomToken(32);
  const csrfToken = randomToken(32);
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.run('DELETE FROM sessions WHERE expires_at <= ?', createdAt);
  db.run(
    `INSERT INTO sessions (id, user_id, token_hash, csrf_token, created_at, expires_at, last_seen_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    userId,
    sha256(token),
    csrfToken,
    createdAt,
    expiresAt,
    createdAt,
    meta.ip,
    meta.userAgent,
  );

  return { id, token, csrfToken, expiresAt };
}

export function cookieIsSecure(request: FastifyRequest, config: AppConfig): boolean {
  if (config.cookieSecure === 'always') return true;
  if (config.cookieSecure === 'never') return false;
  return request.protocol === 'https';
}

export function setSessionCookie(
  reply: FastifyReply,
  request: FastifyRequest,
  config: AppConfig,
  token: string,
): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieIsSecure(request, config),
    path: '/',
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  });
}

export function clearSessionCookie(reply: FastifyReply, request: FastifyRequest, config: AppConfig): void {
  reply.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieIsSecure(request, config),
    path: '/',
  });
}

interface SessionUserRow extends UserRow {
  session_id: string;
  csrf_token: string;
  session_expires_at: string;
  session_last_seen_at: string;
}

export function authenticate(
  db: DrealDb,
  config: AppConfig,
  request: FastifyRequest,
  reply: FastifyReply,
): AuthContext | null {
  const token = request.cookies[SESSION_COOKIE];
  if (!token || token.length < 20 || token.length > 200) return null;

  const now = new Date();
  const nowIso = now.toISOString();
  const row = db.get<SessionUserRow>(
    `SELECT u.*, s.id AS session_id, s.csrf_token AS csrf_token,
            s.expires_at AS session_expires_at, s.last_seen_at AS session_last_seen_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0`,
    sha256(token),
    nowIso,
  );
  if (!row) {
    clearSessionCookie(reply, request, config);
    return null;
  }

  const expiresMs = new Date(row.session_expires_at).getTime();
  const lastSeenMs = new Date(row.session_last_seen_at).getTime();
  if (expiresMs - now.getTime() < ROLLING_THRESHOLD_MS) {
    const newExpiry = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
    db.run(
      'UPDATE sessions SET expires_at = ?, last_seen_at = ? WHERE id = ?',
      newExpiry,
      nowIso,
      row.session_id,
    );
    setSessionCookie(reply, request, config, token);
  } else if (now.getTime() - lastSeenMs > LAST_SEEN_UPDATE_MS) {
    db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', nowIso, row.session_id);
  }

  const { session_id, csrf_token, session_expires_at: _expires, session_last_seen_at: _seen, ...user } = row;
  void _expires;
  void _seen;

  const preferences: PreferencesRow = getPreferences(db, user.id);
  return {
    user,
    preferences,
    sessionId: session_id,
    csrfToken: csrf_token,
  };
}

export function sessionResponse(user: UserRow, preferences: PreferencesRow, csrfToken: string): {
  user: UserDto;
  csrfToken: string;
} {
  return { user: serializeUser(user, preferences), csrfToken };
}

export function verifyCsrf(request: FastifyRequest, auth: AuthContext): boolean {
  const header = request.headers['x-csrf-token'];
  if (typeof header !== 'string' || header.length === 0 || header.length > 256) return false;
  return safeEqual(header, auth.csrfToken);
}

export function originAllowed(request: FastifyRequest, config: AppConfig): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  if (origin === 'null') return false;
  if (config.appOrigin) return origin === config.appOrigin;
  const host = request.headers.host;
  if (!host) return false;
  return origin === `${request.protocol}://${host}`;
}
