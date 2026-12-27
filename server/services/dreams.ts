import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { DrealDb, SqlParam } from '../db.js';
import { DREAM_TYPES, LIMITS, type DreamType, type Reaction } from '../lib/constants.js';
import { AppError, notFound } from '../lib/errors.js';
import {
  canonicalTypes,
  countWords,
  makeExcerpt,
  type DreamDetailDto,
  type DreamListItemDto,
  type DreamRow,
  type OwnerDto,
  type TagDto,
  type Visibility,
} from '../lib/models.js';
import type { dreamInputSchema, dreamSharesSchema } from '../lib/validation.js';
import { requireDreamAccess, requireDreamOwner } from './access.js';

export type DreamInput = z.infer<typeof dreamInputSchema>;
export type DreamSharesInput = z.infer<typeof dreamSharesSchema>;

export interface DreamListFilters {
  q?: string;
  types?: DreamType[];
  tag?: string;
  favorite?: boolean;
  from?: string;
  to?: string;
  sort: 'new' | 'old' | 'title' | 'mood' | 'clarity';
  page: number;
  pageSize: number;
}

export interface DreamListResult {
  items: DreamListItemDto[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

interface DreamListRow {
  id: string;
  user_id: string;
  title: string;
  content_preview: string;
  word_count: number;
  dream_date: string;
  dream_time: string | null;
  mood: number;
  sleep_quality: number;
  clarity: number;
  realism: number;
  awareness: number;
  recall: number;
  sleep_hours: number | null;
  lucidity: number | null;
  control: number | null;
  reality_check: string | null;
  favorite: number;
  visibility: Visibility;
  allow_comments: number;
  created_at: string;
  updated_at: string;
  owner_id: string;
  owner_username: string;
  owner_display_name: string;
  comment_count: number;
  reaction_count: number;
}

interface NormalizedTag {
  name: string;
  normalized: string;
}

export function normalizeTagName(raw: string): string {
  return raw
    .normalize('NFC')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITS.tagLength)
    .trim();
}

export function normalizeTagList(rawTags: string[]): NormalizedTag[] {
  const map = new Map<string, string>();
  for (const raw of rawTags) {
    const name = normalizeTagName(raw);
    if (!name) continue;
    const key = name.toLowerCase();
    if (!map.has(key)) map.set(key, name);
  }
  if (map.size > LIMITS.tagsPerDream) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Add up to ${LIMITS.tagsPerDream} tags.`,
      { tags: `Add up to ${LIMITS.tagsPerDream} tags.` },
    );
  }
  return [...map.entries()].map(([normalized, name]) => ({ name, normalized }));
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function validateShareRecipients(
  db: DrealDb,
  ownerId: string,
  visibility: Visibility,
  rawIds: string[],
): string[] {
  if (visibility !== 'users') return [];
  const ids = [...new Set(rawIds)].filter((id) => id !== ownerId);
  if (ids.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose at least one person, or change who can see this dream.', {
      sharedWithUserIds: 'Choose at least one person, or change who can see this dream.',
    });
  }
  const placeholders = ids.map(() => '?').join(', ');
  const rows = db.all<{ id: string }>(
    `SELECT id FROM users WHERE disabled = 0 AND id IN (${placeholders})`,
    ...ids,
  );
  const found = new Set(rows.map((row) => row.id));
  if (ids.some((id) => !found.has(id))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'One or more selected people are no longer available.', {
      sharedWithUserIds: 'One or more selected people are no longer available.',
    });
  }
  return ids;
}

function normalizeTypes(types: readonly string[]): DreamType[] {
  return canonicalTypes(types);
}

function insertTypesAndTags(
  db: DrealDb,
  dreamId: string,
  userId: string,
  types: DreamType[],
  tags: NormalizedTag[],
  now: string,
): void {
  for (const type of types) {
    db.run('INSERT OR IGNORE INTO dream_types (dream_id, type) VALUES (?, ?)', dreamId, type);
  }

  for (const tag of tags) {
    db.run(
      `INSERT INTO tags (id, user_id, name, normalized_name, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, normalized_name) DO UPDATE SET name = excluded.name`,
      randomUUID(),
      userId,
      tag.name,
      tag.normalized,
      now,
    );
    const row = db.get<{ id: string }>(
      'SELECT id FROM tags WHERE user_id = ? AND normalized_name = ?',
      userId,
      tag.normalized,
    );
    if (row) {
      db.run('INSERT OR IGNORE INTO dream_tags (dream_id, tag_id) VALUES (?, ?)', dreamId, row.id);
    }
  }
}

function replaceShares(db: DrealDb, dreamId: string, recipientIds: string[], now: string): void {
  db.run('DELETE FROM dream_shares WHERE dream_id = ?', dreamId);
  for (const userId of recipientIds) {
    db.run(
      'INSERT OR IGNORE INTO dream_shares (dream_id, user_id, created_at) VALUES (?, ?, ?)',
      dreamId,
      userId,
      now,
    );
  }
}

export function cleanupUnusedTags(db: DrealDb, userId: string): void {
  db.run(
    `DELETE FROM tags
     WHERE user_id = ?
       AND NOT EXISTS (SELECT 1 FROM dream_tags dt WHERE dt.tag_id = tags.id)`,
    userId,
  );
}

export function createDream(db: DrealDb, userId: string, input: DreamInput): DreamDetailDto {
  const now = new Date().toISOString();
  const id = randomUUID();
  const types = normalizeTypes(input.types);
  const tags = normalizeTagList(input.tags);
  const recipients = validateShareRecipients(db, userId, input.visibility, input.sharedWithUserIds);
  const isLucid = types.includes('lucid');
  const content = input.content.replace(/\r\n/g, '\n');

  db.transaction(() => {
    db.run(
      `INSERT INTO dreams (
         id, user_id, title, content, word_count, dream_date, dream_time,
         mood, sleep_quality, clarity, realism, awareness, recall, sleep_hours,
         lucidity, control, reality_check, favorite, visibility, allow_comments,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      userId,
      input.title,
      content,
      countWords(content),
      input.dreamDate,
      input.dreamTime ?? null,
      input.mood,
      input.sleepQuality,
      input.clarity,
      input.realism,
      input.awareness,
      input.recall,
      input.sleepHours ?? null,
      isLucid ? (input.lucidity ?? 3) : null,
      isLucid ? (input.control ?? 3) : null,
      isLucid ? (input.realityCheck ?? null) : null,
      input.favorite ? 1 : 0,
      input.visibility,
      input.allowComments ? 1 : 0,
      now,
      now,
    );
    insertTypesAndTags(db, id, userId, types, tags, now);
    replaceShares(db, id, recipients, now);
  });

  return getDreamDetail(db, id, userId);
}

export function updateDream(db: DrealDb, userId: string, dreamId: string, input: DreamInput): DreamDetailDto {
  const access = requireDreamOwner(db, dreamId, userId);
  const now = new Date().toISOString();
  const types = normalizeTypes(input.types);
  const tags = normalizeTagList(input.tags);
  const recipients = validateShareRecipients(db, userId, input.visibility, input.sharedWithUserIds);
  const isLucid = types.includes('lucid');
  const content = input.content.replace(/\r\n/g, '\n');

  db.transaction(() => {
    db.run(
      `UPDATE dreams SET
         title = ?, content = ?, word_count = ?, dream_date = ?, dream_time = ?,
         mood = ?, sleep_quality = ?, clarity = ?, realism = ?, awareness = ?, recall = ?, sleep_hours = ?,
         lucidity = ?, control = ?, reality_check = ?, favorite = ?, visibility = ?, allow_comments = ?,
         updated_at = ?
       WHERE id = ? AND user_id = ?`,
      input.title,
      content,
      countWords(content),
      input.dreamDate,
      input.dreamTime ?? null,
      input.mood,
      input.sleepQuality,
      input.clarity,
      input.realism,
      input.awareness,
      input.recall,
      input.sleepHours ?? null,
      isLucid ? (input.lucidity ?? 3) : null,
      isLucid ? (input.control ?? 3) : null,
      isLucid ? (input.realityCheck ?? null) : null,
      input.favorite === undefined ? access.dream.favorite : input.favorite ? 1 : 0,
      input.visibility,
      input.allowComments ? 1 : 0,
      now,
      dreamId,
      userId,
    );
    db.run('DELETE FROM dream_types WHERE dream_id = ?', dreamId);
    db.run('DELETE FROM dream_tags WHERE dream_id = ?', dreamId);
    insertTypesAndTags(db, dreamId, userId, types, tags, now);
    replaceShares(db, dreamId, recipients, now);
    cleanupUnusedTags(db, userId);
  });

  return getDreamDetail(db, dreamId, userId);
}

export function updateDreamShares(
  db: DrealDb,
  userId: string,
  dreamId: string,
  input: DreamSharesInput,
): DreamDetailDto {
  requireDreamOwner(db, dreamId, userId);
  const now = new Date().toISOString();
  const recipients = validateShareRecipients(db, userId, input.visibility, input.sharedWithUserIds);

  db.transaction(() => {
    db.run(
      'UPDATE dreams SET visibility = ?, allow_comments = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      input.visibility,
      input.allowComments ? 1 : 0,
      now,
      dreamId,
      userId,
    );
    replaceShares(db, dreamId, recipients, now);
  });

  return getDreamDetail(db, dreamId, userId);
}

export function setDreamFavorite(
  db: DrealDb,
  userId: string,
  dreamId: string,
  favorite?: boolean,
): { id: string; favorite: boolean } {
  const access = requireDreamOwner(db, dreamId, userId);
  const next = favorite === undefined ? access.dream.favorite === 0 : favorite;
  db.run('UPDATE dreams SET favorite = ? WHERE id = ? AND user_id = ?', next ? 1 : 0, dreamId, userId);
  return { id: dreamId, favorite: next };
}

export function deleteDream(db: DrealDb, userId: string, dreamId: string): void {
  requireDreamOwner(db, dreamId, userId);
  db.transaction(() => {
    db.run('DELETE FROM dreams WHERE id = ? AND user_id = ?', dreamId, userId);
    cleanupUnusedTags(db, userId);
  });
}

function buildListWhere(
  db: DrealDb,
  viewerId: string,
  scope: 'own' | 'shared',
  filters: DreamListFilters,
  params: SqlParam[],
): string {
  const clauses: string[] = [];

  if (scope === 'own') {
    clauses.push('d.user_id = ?');
    params.push(viewerId);
  } else {
    clauses.push('d.user_id != ?');
    params.push(viewerId);
    clauses.push('u.disabled = 0');
    clauses.push(
      `(d.visibility = 'members' OR EXISTS (
         SELECT 1 FROM dream_shares s WHERE s.dream_id = d.id AND s.user_id = ?
       ))`,
    );
    params.push(viewerId);
  }

  if (filters.q) {
    const pattern = `%${escapeLike(filters.q)}%`;
    clauses.push(
      `(d.title LIKE ? ESCAPE '\\' OR d.content LIKE ? ESCAPE '\\' OR EXISTS (
         SELECT 1 FROM dream_tags dt JOIN tags t ON t.id = dt.tag_id
         WHERE dt.dream_id = d.id AND t.name LIKE ? ESCAPE '\\'
       ))`,
    );
    params.push(pattern, pattern, pattern);
  }

  if (filters.types && filters.types.length > 0) {
    const placeholders = filters.types.map(() => '?').join(', ');
    clauses.push(
      `EXISTS (SELECT 1 FROM dream_types dt WHERE dt.dream_id = d.id AND dt.type IN (${placeholders}))`,
    );
    params.push(...filters.types);
  }

  if (filters.tag) {
    clauses.push(
      `EXISTS (
         SELECT 1 FROM dream_tags dt JOIN tags t ON t.id = dt.tag_id
         WHERE dt.dream_id = d.id AND t.user_id = d.user_id AND t.normalized_name = ?
       )`,
    );
    params.push(filters.tag.toLowerCase());
  }

  if (filters.favorite) {
    clauses.push('d.favorite = 1');
  }

  if (filters.from) {
    clauses.push('d.dream_date >= ?');
    params.push(filters.from);
  }

  if (filters.to) {
    clauses.push('d.dream_date <= ?');
    params.push(filters.to);
  }

  return clauses.join(' AND ');
}

const SORT_SQL: Record<DreamListFilters['sort'], string> = {
  new: "d.dream_date DESC, COALESCE(d.dream_time, '00:00') DESC, d.created_at DESC",
  old: "d.dream_date ASC, COALESCE(d.dream_time, '23:59') ASC, d.created_at ASC",
  title: 'd.title COLLATE NOCASE ASC, d.dream_date DESC',
  mood: 'd.mood DESC, d.dream_date DESC, d.created_at DESC',
  clarity: 'd.clarity DESC, d.dream_date DESC, d.created_at DESC',
};

export function listDreams(
  db: DrealDb,
  viewerId: string,
  scope: 'own' | 'shared',
  filters: DreamListFilters,
): DreamListResult {
  const params: SqlParam[] = [];
  const where = buildListWhere(db, viewerId, scope, filters, params);
  const page = Math.max(1, filters.page);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize));

  const totalRow = db.get<{ count: number }>(
    `SELECT COUNT(*) AS count
     FROM dreams d JOIN users u ON u.id = d.user_id
     WHERE ${where}`,
    ...params,
  );
  const total = Number(totalRow?.count ?? 0);

  const sortSql = scope === 'shared' && filters.sort !== 'old' ? SORT_SQL.new : SORT_SQL[filters.sort];
  const rows = db.all<DreamListRow>(
    `SELECT d.id, d.user_id, d.title, substr(d.content, 1, 2400) AS content_preview, d.word_count,
            d.dream_date, d.dream_time, d.mood, d.sleep_quality, d.clarity, d.realism, d.awareness,
            d.recall, d.sleep_hours, d.lucidity, d.control, d.reality_check, d.favorite, d.visibility,
            d.allow_comments, d.created_at, d.updated_at,
            u.id AS owner_id, u.username AS owner_username, u.display_name AS owner_display_name,
            (SELECT COUNT(*) FROM comments c WHERE c.dream_id = d.id) AS comment_count,
            (SELECT COUNT(*) FROM reactions r WHERE r.dream_id = d.id) AS reaction_count
     FROM dreams d
     JOIN users u ON u.id = d.user_id
     WHERE ${where}
     ORDER BY ${sortSql}
     LIMIT ? OFFSET ?`,
    ...params,
    pageSize,
    (page - 1) * pageSize,
  );

  const typesByDream = new Map<string, DreamType[]>();
  const tagsByDream = new Map<string, TagDto[]>();

  if (rows.length > 0) {
    const placeholders = rows.map(() => '?').join(', ');
    const ids = rows.map((row) => row.id);

    const typeRows = db.all<{ dream_id: string; type: string }>(
      `SELECT dream_id, type FROM dream_types WHERE dream_id IN (${placeholders})`,
      ...ids,
    );
    for (const row of typeRows) {
      const list = typesByDream.get(row.dream_id) ?? [];
      list.push(row.type as DreamType);
      typesByDream.set(row.dream_id, list);
    }

    const tagRows = db.all<{ dream_id: string; id: string; name: string }>(
      `SELECT dt.dream_id, t.id, t.name
       FROM dream_tags dt JOIN tags t ON t.id = dt.tag_id
       WHERE dt.dream_id IN (${placeholders})
       ORDER BY t.name COLLATE NOCASE ASC`,
      ...ids,
    );
    for (const row of tagRows) {
      const list = tagsByDream.get(row.dream_id) ?? [];
      list.push({ id: row.id, name: row.name });
      tagsByDream.set(row.dream_id, list);
    }
  }

  const items: DreamListItemDto[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    excerpt: makeExcerpt(row.content_preview),
    wordCount: Number(row.word_count),
    dreamDate: row.dream_date,
    dreamTime: row.dream_time,
    types: canonicalTypes(typesByDream.get(row.id) ?? []),
    mood: Number(row.mood),
    sleepQuality: Number(row.sleep_quality),
    clarity: Number(row.clarity),
    realism: Number(row.realism),
    awareness: Number(row.awareness),
    recall: Number(row.recall),
    sleepHours: row.sleep_hours === null ? null : Number(row.sleep_hours),
    lucidity: row.lucidity === null ? null : Number(row.lucidity),
    control: row.control === null ? null : Number(row.control),
    realityCheck: row.reality_check,
    favorite: row.favorite === 1,
    visibility: row.visibility,
    allowComments: row.allow_comments === 1,
    tags: tagsByDream.get(row.id) ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    owner: {
      id: row.owner_id,
      username: row.owner_username,
      displayName: row.owner_display_name,
    },
    isOwner: row.user_id === viewerId,
    commentCount: Number(row.comment_count),
    reactionCount: Number(row.reaction_count),
  }));

  return {
    items,
    total,
    page,
    pageSize,
    hasMore: page * pageSize < total,
  };
}

export function getDreamDetail(db: DrealDb, dreamId: string, viewerId: string): DreamDetailDto {
  const access = requireDreamAccess(db, dreamId, viewerId);
  const row = access.dream;

  const types = canonicalTypes(
    db
      .all<{ type: string }>('SELECT type FROM dream_types WHERE dream_id = ?', dreamId)
      .map((item) => item.type),
  );

  const tags = db
    .all<{ id: string; name: string }>(
      `SELECT t.id, t.name
       FROM dream_tags dt JOIN tags t ON t.id = dt.tag_id
       WHERE dt.dream_id = ?
       ORDER BY t.name COLLATE NOCASE ASC`,
      dreamId,
    )
    .map((tag) => ({ id: tag.id, name: tag.name }));

  let shares: OwnerDto[] = [];
  if (access.isOwner && row.visibility === 'users') {
    shares = db
      .all<{ id: string; username: string; display_name: string }>(
        `SELECT u.id, u.username, u.display_name
         FROM dream_shares s JOIN users u ON u.id = s.user_id
         WHERE s.dream_id = ?
         ORDER BY u.display_name COLLATE NOCASE ASC`,
        dreamId,
      )
      .map((user) => ({ id: user.id, username: user.username, displayName: user.display_name }));
  }

  const reactionRows = db.all<{ reaction: Reaction; count: number }>(
    'SELECT reaction, COUNT(*) AS count FROM reactions WHERE dream_id = ? GROUP BY reaction',
    dreamId,
  );
  const reactionCounts: Partial<Record<Reaction, number>> = {};
  let reactionTotal = 0;
  for (const item of reactionRows) {
    reactionCounts[item.reaction] = Number(item.count);
    reactionTotal += Number(item.count);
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
    id: row.id,
    title: row.title,
    content: row.content,
    wordCount: Number(row.word_count),
    dreamDate: row.dream_date,
    dreamTime: row.dream_time,
    types,
    mood: Number(row.mood),
    sleepQuality: Number(row.sleep_quality),
    clarity: Number(row.clarity),
    realism: Number(row.realism),
    awareness: Number(row.awareness),
    recall: Number(row.recall),
    sleepHours: row.sleep_hours === null ? null : Number(row.sleep_hours),
    lucidity: row.lucidity === null ? null : Number(row.lucidity),
    control: row.control === null ? null : Number(row.control),
    realityCheck: row.reality_check,
    favorite: row.favorite === 1,
    visibility: row.visibility,
    allowComments: row.allow_comments === 1,
    tags,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    owner: access.owner,
    isOwner: access.isOwner,
    commentCount: Number(commentRow?.count ?? 0),
    reactionCount: reactionTotal,
    shares: shares.map((share) => ({
      id: share.id,
      username: share.username,
      displayName: share.displayName,
    })),
    social: {
      reactionCounts,
      reactionTotal,
      myReaction: access.isOwner ? null : (mine?.reaction ?? null),
      commentCount: Number(commentRow?.count ?? 0),
    },
    permissions: {
      canEdit: access.isOwner,
      canDelete: access.isOwner,
      canComment: access.isOwner || row.allow_comments === 1,
      canReact: !access.isOwner,
    },
  };
}

export function listUserTags(
  db: DrealDb,
  userId: string,
  query?: string,
  limit = 50,
): TagDto[] {
  const params: SqlParam[] = [userId];
  let searchSql = '';
  if (query) {
    searchSql = "AND t.normalized_name LIKE ? ESCAPE '\\'";
    params.push(`%${escapeLike(query.toLowerCase())}%`);
  }
  params.push(limit);
  return db
    .all<{ id: string; name: string; count: number }>(
      `SELECT t.id, t.name, COUNT(dt.dream_id) AS count
       FROM tags t
       JOIN dream_tags dt ON dt.tag_id = t.id
       JOIN dreams d ON d.id = dt.dream_id AND d.user_id = t.user_id
       WHERE t.user_id = ? ${searchSql}
       GROUP BY t.id
       ORDER BY count DESC, t.name COLLATE NOCASE ASC
       LIMIT ?`,
      ...params,
    )
    .map((row) => ({ id: row.id, name: row.name, count: Number(row.count) }));
}

export function parseDreamTypesParam(value: string | undefined): DreamType[] {
  if (!value) return [];
  const parts = value.split(',').map((part) => part.trim());
  const set = new Set(parts);
  return DREAM_TYPES.filter((type) => set.has(type));
}

export { DREAM_TYPES };
