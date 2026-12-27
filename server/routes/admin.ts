import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { SqlParam } from '../db.js';
import { AppError, notFound } from '../lib/errors.js';
import type { UserRow } from '../lib/models.js';
import { hashPassword, randomToken, sha256 } from '../lib/security.js';
import {
  adminPasswordResetSchema,
  adminUserCreateSchema,
  adminUserUpdateSchema,
  idParamSchema,
  inviteCreateSchema,
  parseInput,
  passwordIssues,
} from '../lib/validation.js';
import { requireAdmin, type RouteDeps } from './deps.js';

interface AdminUserRow extends UserRow {
  dream_count: number;
}

interface InviteRow {
  id: string;
  role: 'admin' | 'member';
  created_at: string;
  expires_at: string;
  used_at: string | null;
  created_by_name: string | null;
  used_by_name: string | null;
  used_by_username: string | null;
}

function serializeAdminUser(row: AdminUserRow) {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    role: row.role,
    disabled: row.disabled !== 0,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    dreamCount: Number(row.dream_count ?? 0),
  };
}

function inviteStatus(row: InviteRow, nowIso: string): 'active' | 'used' | 'expired' {
  if (row.used_at) return 'used';
  if (row.expires_at <= nowIso) return 'expired';
  return 'active';
}

function serializeInvite(row: InviteRow, nowIso: string) {
  return {
    id: row.id,
    role: row.role,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    usedAt: row.used_at,
    status: inviteStatus(row, nowIso),
    createdBy: row.created_by_name,
    usedBy: row.used_by_name
      ? { displayName: row.used_by_name, username: row.used_by_username ?? '' }
      : null,
  };
}

function checkPasswordForUser(password: string, username: string): void {
  const issues = passwordIssues(password, username);
  const blocking = issues.find((issue) => issue.includes('username'));
  if (blocking) {
    throw new AppError(400, 'VALIDATION_ERROR', blocking, { newPassword: blocking });
  }
}

function activeAdminCountExcluding(db: RouteDeps['db'], userId: string): number {
  const row = db.get<{ count: number }>(
    "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND disabled = 0 AND id != ?",
    userId,
  );
  return Number(row?.count ?? 0);
}

export function registerAdminRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db } = deps;

  app.get('/api/admin/users', async (request) => {
    requireAdmin(request);
    const rows = db.all<AdminUserRow>(
      `SELECT u.*, (SELECT COUNT(*) FROM dreams d WHERE d.user_id = u.id) AS dream_count
       FROM users u
       ORDER BY u.created_at ASC`,
    );
    return { users: rows.map(serializeAdminUser) };
  });

  app.post('/api/admin/users', async (request, reply) => {
    requireAdmin(request);
    const input = parseInput(adminUserCreateSchema, request.body);
    checkPasswordForUser(input.password, input.username);

    const existing = db.get<{ id: string }>('SELECT id FROM users WHERE username = ?', input.username);
    if (existing) {
      throw new AppError(400, 'VALIDATION_ERROR', 'That username is already taken.', {
        username: 'That username is already taken.',
      });
    }

    const passwordHash = await hashPassword(input.password);
    const id = randomUUID();
    const now = new Date().toISOString();

    db.transaction(() => {
      db.run(
        `INSERT INTO users (id, username, display_name, email, password_hash, role, disabled, created_at, updated_at, last_login_at)
         VALUES (?, ?, ?, NULL, ?, ?, 0, ?, ?, NULL)`,
        id,
        input.username,
        input.displayName,
        passwordHash,
        input.role,
        now,
        now,
      );
      db.run(
        `INSERT INTO user_preferences (user_id, theme_mode, accent, default_visibility, default_share_ids, updated_at)
         VALUES (?, 'dark', 'blue', 'private', '[]', ?)`,
        id,
        now,
      );
    });

    const row = db.get<AdminUserRow>(
      `SELECT u.*, 0 AS dream_count FROM users u WHERE u.id = ?`,
      id,
    );
    if (!row) throw notFound('User not found.');
    reply.code(201);
    return { user: serializeAdminUser(row) };
  });

  app.patch('/api/admin/users/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = parseInput(idParamSchema, request.params);
    const input = parseInput(adminUserUpdateSchema, request.body);

    const target = db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
    if (!target) throw notFound('User not found.');

    if (target.id === admin.user.id) {
      if (input.role !== undefined && input.role !== target.role) {
        throw new AppError(400, 'SELF_CHANGE', 'You cannot change your own role.');
      }
      if (input.disabled === true) {
        throw new AppError(400, 'SELF_CHANGE', 'You cannot disable your own account.');
      }
    }

    const nextRole = input.role ?? target.role;
    const nextDisabled = input.disabled === undefined ? target.disabled !== 0 : input.disabled;
    const wasActiveAdmin = target.role === 'admin' && target.disabled === 0;
    const willBeActiveAdmin = nextRole === 'admin' && !nextDisabled;

    if (wasActiveAdmin && !willBeActiveAdmin && activeAdminCountExcluding(db, target.id) === 0) {
      throw new AppError(409, 'LAST_ADMIN', 'Dreal needs at least one active administrator.');
    }

    const fields: string[] = [];
    const params: SqlParam[] = [];
    if (input.displayName !== undefined) {
      fields.push('display_name = ?');
      params.push(input.displayName);
    }
    if (input.role !== undefined) {
      fields.push('role = ?');
      params.push(input.role);
    }
    if (input.disabled !== undefined) {
      fields.push('disabled = ?');
      params.push(input.disabled ? 1 : 0);
    }
    fields.push('updated_at = ?');
    params.push(new Date().toISOString());
    params.push(id);

    db.transaction(() => {
      db.run(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, ...params);
      if (nextDisabled) {
        db.run('DELETE FROM sessions WHERE user_id = ?', id);
      }
    });

    const row = db.get<AdminUserRow>(
      `SELECT u.*, (SELECT COUNT(*) FROM dreams d WHERE d.user_id = u.id) AS dream_count
       FROM users u WHERE u.id = ?`,
      id,
    );
    if (!row) throw notFound('User not found.');
    return { user: serializeAdminUser(row) };
  });

  app.delete('/api/admin/users/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = parseInput(idParamSchema, request.params);
    const target = db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
    if (!target) throw notFound('User not found.');
    if (target.id === admin.user.id) {
      throw new AppError(400, 'SELF_CHANGE', 'Delete your own account from Security settings instead.');
    }
    if (target.role === 'admin' && target.disabled === 0 && activeAdminCountExcluding(db, target.id) === 0) {
      throw new AppError(409, 'LAST_ADMIN', 'Dreal needs at least one active administrator.');
    }
    db.run('DELETE FROM users WHERE id = ?', id);
    return { ok: true };
  });

  app.post('/api/admin/users/:id/reset-password', async (request) => {
    const admin = requireAdmin(request);
    const { id } = parseInput(idParamSchema, request.params);
    const input = parseInput(adminPasswordResetSchema, request.body);
    const target = db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
    if (!target) throw notFound('User not found.');
    if (target.id === admin.user.id) {
      throw new AppError(400, 'SELF_CHANGE', 'Change your own password from Security settings.');
    }
    checkPasswordForUser(input.newPassword, target.username);
    const passwordHash = await hashPassword(input.newPassword);
    const now = new Date().toISOString();
    db.transaction(() => {
      db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', passwordHash, now, id);
      db.run('DELETE FROM sessions WHERE user_id = ?', id);
    });
    return { ok: true };
  });

  app.get('/api/admin/invites', async (request) => {
    requireAdmin(request);
    const nowIso = new Date().toISOString();
    const rows = db.all<InviteRow>(
      `SELECT i.id, i.role, i.created_at, i.expires_at, i.used_at,
              cu.display_name AS created_by_name,
              uu.display_name AS used_by_name,
              uu.username AS used_by_username
       FROM invites i
       LEFT JOIN users cu ON cu.id = i.created_by
       LEFT JOIN users uu ON uu.id = i.used_by
       ORDER BY i.created_at DESC`,
    );
    return { invites: rows.map((row) => serializeInvite(row, nowIso)) };
  });

  app.post('/api/admin/invites', async (request, reply) => {
    const admin = requireAdmin(request);
    const input = parseInput(inviteCreateSchema, request.body ?? {});
    const id = randomUUID();
    const token = randomToken(32);
    const now = new Date();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + input.expiresInDays * 24 * 60 * 60 * 1000).toISOString();

    db.run(
      `INSERT INTO invites (id, token_hash, role, created_by, created_at, expires_at, used_by, used_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)`,
      id,
      sha256(token),
      input.role,
      admin.user.id,
      createdAt,
      expiresAt,
    );

    const row = db.get<InviteRow>(
      `SELECT i.id, i.role, i.created_at, i.expires_at, i.used_at,
              cu.display_name AS created_by_name,
              NULL AS used_by_name, NULL AS used_by_username
       FROM invites i LEFT JOIN users cu ON cu.id = i.created_by
       WHERE i.id = ?`,
      id,
    );
    if (!row) throw notFound('Invitation not found.');
    reply.code(201);
    return {
      invite: serializeInvite(row, createdAt),
      token,
      path: `/join?token=${encodeURIComponent(token)}`,
    };
  });

  app.delete('/api/admin/invites/:id', async (request) => {
    requireAdmin(request);
    const { id } = parseInput(idParamSchema, request.params);
    const invite = db.get<{ id: string; used_at: string | null }>(
      'SELECT id, used_at FROM invites WHERE id = ?',
      id,
    );
    if (!invite) throw notFound('Invitation not found.');
    if (invite.used_at) {
      throw new AppError(400, 'INVITE_USED', 'This invitation has already been used and is kept for your records.');
    }
    db.run('DELETE FROM invites WHERE id = ?', id);
    return { ok: true };
  });
}
