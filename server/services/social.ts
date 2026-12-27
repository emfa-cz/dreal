import { randomUUID } from 'node:crypto';
import type { DrealDb } from '../db.js';
import { DREAM_TYPES, type DreamType, type Reaction } from '../lib/constants.js';
import { AppError, forbidden, notFound } from '../lib/errors.js';
import type { DreamRow, OwnerDto, SocialDto } from '../lib/models.js';
import { getDreamAccess, requireDreamAccess } from './access.js';

export interface CommentDto {
  id: string;
  body: string;
  createdAt: string;
  author: OwnerDto;
  canDelete: boolean;
}

interface CommentRow {
  id: string;
  body: string;
  created_at: string;
  author_id: string;
  author_username: string;
  author_display_name: string;
}

export function getSocial(db: DrealDb, dreamId: string, viewerId: string): SocialDto {
  const rows = db.all<{ reaction: Reaction; count: number }>(
    'SELECT reaction, COUNT(*) AS count FROM reactions WHERE dream_id = ? GROUP BY reaction',
    dreamId,
  );
  const reactionCounts: Partial<Record<Reaction, number>> = {};
  let total = 0;
  for (const row of rows) {
    if (row.count > 0) {
      reactionCounts[row.reaction] = Number(row.count);
      total += Number(row.count);
    }
  }
  const mine = db.get<{ reaction: Reaction }>(
    'SELECT reaction FROM reactions WHERE dream_id = ? AND user_id = ?',
    dreamId,
    viewerId,
  );
  const commentRow = db.get<{ count: number }>(
    'SELECT COUNT(*) AS count FROM comments WHERE dream_id = ?',
    dreamId,
  );
  return {
    reactionCounts,
    reactionTotal: total,
    myReaction: mine?.reaction ?? null,
    commentCount: Number(commentRow?.count ?? 0),
  };
}

export function listComments(db: DrealDb, dreamId: string, viewerId: string): CommentDto[] {
  const access = requireDreamAccess(db, dreamId, viewerId);
  const rows = db.all<CommentRow>(
    `SELECT c.id, c.body, c.created_at,
            u.id AS author_id, u.username AS author_username, u.display_name AS author_display_name
     FROM comments c
     JOIN users u ON u.id = c.user_id
     WHERE c.dream_id = ?
     ORDER BY c.created_at ASC, c.id ASC`,
    dreamId,
  );
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    author: {
      id: row.author_id,
      username: row.author_username,
      displayName: row.author_display_name,
    },
    canDelete: access.isOwner || row.author_id === viewerId,
  }));
}

export function addComment(
  db: DrealDb,
  dreamId: string,
  viewerId: string,
  body: string,
  now = new Date().toISOString(),
): CommentDto {
  const access = requireDreamAccess(db, dreamId, viewerId);
  if (!access.isOwner) {
    if (access.dream.visibility === 'private') {
      throw notFound('Dream not found.');
    }
    if (access.dream.allow_comments === 0) {
      throw forbidden('Comments are turned off for this dream.');
    }
  }

  const user = db.get<{ id: string; username: string; display_name: string }>(
    'SELECT id, username, display_name FROM users WHERE id = ?',
    viewerId,
  );
  if (!user) throw notFound('Account not found.');

  const id = randomUUID();
  db.run(
    'INSERT INTO comments (id, dream_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)',
    id,
    dreamId,
    viewerId,
    body,
    now,
  );

  return {
    id,
    body,
    createdAt: now,
    author: { id: user.id, username: user.username, displayName: user.display_name },
    canDelete: true,
  };
}

export function deleteComment(db: DrealDb, commentId: string, viewerId: string): void {
  const row = db.get<{
    id: string;
    user_id: string;
    dream_id: string;
    owner_id: string;
  }>(
    `SELECT c.id, c.user_id, c.dream_id, d.user_id AS owner_id
     FROM comments c
     JOIN dreams d ON d.id = c.dream_id
     WHERE c.id = ?`,
    commentId,
  );
  if (!row) throw notFound('Comment not found.');

  const access = getDreamAccess(db, row.dream_id, viewerId);
  if (!access || !access.canView) {
    throw notFound('Comment not found.');
  }

  const isAuthor = row.user_id === viewerId;
  if (!isAuthor && !access.isOwner) {
    throw forbidden('You can only delete your own comments.');
  }
  db.run('DELETE FROM comments WHERE id = ?', commentId);
}

export function setReaction(
  db: DrealDb,
  dreamId: string,
  viewerId: string,
  reaction: Reaction | null,
  now = new Date().toISOString(),
): SocialDto {
  const access = requireDreamAccess(db, dreamId, viewerId);
  if (access.isOwner) {
    throw new AppError(400, 'CANNOT_REACT', 'Favorites are your way to react to your own dreams.');
  }
  if (access.dream.visibility === 'private') {
    throw notFound('Dream not found.');
  }

  if (reaction === null) {
    db.run('DELETE FROM reactions WHERE dream_id = ? AND user_id = ?', dreamId, viewerId);
  } else {
    db.run(
      `INSERT INTO reactions (dream_id, user_id, reaction, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(dream_id, user_id) DO UPDATE SET reaction = excluded.reaction, created_at = excluded.created_at`,
      dreamId,
      viewerId,
      reaction,
      now,
    );
  }
  return getSocial(db, dreamId, viewerId);
}

export function validDreamTypes(values: readonly string[]): DreamType[] {
  const set = new Set(values);
  return DREAM_TYPES.filter((type) => set.has(type));
}

export function getDreamForExport(
  db: DrealDb,
  dreamId: string,
  ownerId: string,
): { dream: DreamRow; types: DreamType[]; tags: string[] } | null {
  const dream = db.get<DreamRow>('SELECT * FROM dreams WHERE id = ? AND user_id = ?', dreamId, ownerId);
  if (!dream) return null;
  const types = db
    .all<{ type: string }>('SELECT type FROM dream_types WHERE dream_id = ?', dreamId)
    .map((row) => row.type);
  const tags = db
    .all<{ name: string }>(
      `SELECT t.name FROM dream_tags dt JOIN tags t ON t.id = dt.tag_id
       WHERE dt.dream_id = ? ORDER BY t.name COLLATE NOCASE`,
      dreamId,
    )
    .map((row) => row.name);
  return { dream, types: validDreamTypes(types), tags };
}
