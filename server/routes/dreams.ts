import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { APP_NAME, APP_VERSION } from '../lib/constants.js';
import { todayIsoUtc } from '../lib/dates.js';
import {
  commentSchema,
  dreamInputSchema,
  dreamListQuerySchema,
  dreamSharesSchema,
  exportQuerySchema,
  idParamSchema,
  insightsQuerySchema,
  parseInput,
  reactionSchema,
  sharedListQuerySchema,
  tagQuerySchema,
} from '../lib/validation.js';
import {
  createDream,
  deleteDream,
  getDreamDetail,
  listDreams,
  listUserTags,
  parseDreamTypesParam,
  setDreamFavorite,
  updateDream,
  updateDreamShares,
} from '../services/dreams.js';
import { getInsights } from '../services/insights.js';
import {
  addComment,
  deleteComment,
  listComments,
  setReaction,
} from '../services/social.js';
import { getAuth, type RouteDeps } from './deps.js';

const favoriteSchema = z.object({ favorite: z.boolean().optional() });

function sortValue(value: 'new' | 'old'): 'new' | 'old' {
  return value === 'old' ? 'old' : 'new';
}

export function registerDreamRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db } = deps;

  app.get('/api/dreams', async (request) => {
    const auth = getAuth(request);
    const query = parseInput(dreamListQuerySchema, request.query);
    return listDreams(db, auth.user.id, 'own', {
      q: query.q,
      types: parseDreamTypesParam(query.types),
      tag: query.tag,
      favorite: query.favorite === 'true' ? true : undefined,
      from: query.from,
      to: query.to,
      sort: query.sort,
      page: query.page,
      pageSize: query.pageSize,
    });
  });

  app.post('/api/dreams', async (request, reply) => {
    const auth = getAuth(request);
    const input = parseInput(dreamInputSchema, request.body);
    const dream = createDream(db, auth.user.id, input);
    reply.code(201);
    return { dream };
  });

  app.get('/api/dreams/:id', async (request) => {
    const auth = getAuth(request);
    const { id } = parseInput(idParamSchema, request.params);
    return { dream: getDreamDetail(db, id, auth.user.id) };
  });

  app.put('/api/dreams/:id', async (request) => {
    const auth = getAuth(request);
    const { id } = parseInput(idParamSchema, request.params);
    const input = parseInput(dreamInputSchema, request.body);
    return { dream: updateDream(db, auth.user.id, id, input) };
  });

  app.delete('/api/dreams/:id', async (request) => {
    const auth = getAuth(request);
    const { id } = parseInput(idParamSchema, request.params);
    deleteDream(db, auth.user.id, id);
    return { ok: true };
  });

  app.patch('/api/dreams/:id/favorite', async (request) => {
    const auth = getAuth(request);
    const { id } = parseInput(idParamSchema, request.params);
    const input = parseInput(favoriteSchema, request.body ?? {});
    return setDreamFavorite(db, auth.user.id, id, input.favorite);
  });

  app.put('/api/dreams/:id/shares', async (request) => {
    const auth = getAuth(request);
    const { id } = parseInput(idParamSchema, request.params);
    const input = parseInput(dreamSharesSchema, request.body);
    return { dream: updateDreamShares(db, auth.user.id, id, input) };
  });

  app.get('/api/shared', async (request) => {
    const auth = getAuth(request);
    const query = parseInput(sharedListQuerySchema, request.query);
    return listDreams(db, auth.user.id, 'shared', {
      q: query.q,
      types: query.type ? [query.type] : undefined,
      sort: sortValue(query.sort),
      page: query.page,
      pageSize: query.pageSize,
    });
  });

  app.get('/api/dreams/:id/comments', async (request) => {
    const auth = getAuth(request);
    const { id } = parseInput(idParamSchema, request.params);
    return { comments: listComments(db, id, auth.user.id) };
  });

  app.post('/api/dreams/:id/comments', async (request, reply) => {
    const auth = getAuth(request);
    const { id } = parseInput(idParamSchema, request.params);
    const input = parseInput(commentSchema, request.body);
    const comment = addComment(db, id, auth.user.id, input.body);
    reply.code(201);
    return { comment };
  });

  app.delete('/api/comments/:id', async (request) => {
    const auth = getAuth(request);
    const { id } = parseInput(idParamSchema, request.params);
    deleteComment(db, id, auth.user.id);
    return { ok: true };
  });

  app.put('/api/dreams/:id/reaction', async (request) => {
    const auth = getAuth(request);
    const { id } = parseInput(idParamSchema, request.params);
    const input = parseInput(reactionSchema, request.body);
    return { social: setReaction(db, id, auth.user.id, input.reaction) };
  });

  app.get('/api/tags', async (request) => {
    const auth = getAuth(request);
    const query = parseInput(tagQuerySchema, request.query);
    return { tags: listUserTags(db, auth.user.id, query.q, query.limit) };
  });

  app.get('/api/insights', async (request) => {
    const auth = getAuth(request);
    const query = parseInput(insightsQuerySchema, request.query);
    const insights = getInsights(db, auth.user.id, query.range);
    return { insights };
  });

  app.get('/api/export', async (request, reply) => {
    const auth = getAuth(request);
    const query = parseInput(exportQuerySchema, request.query);
    const date = todayIsoUtc();

    const rows = db.all<{ id: string }>(
      "SELECT id FROM dreams WHERE user_id = ? ORDER BY dream_date DESC, COALESCE(dream_time, '00:00') DESC, created_at DESC",
      auth.user.id,
    );
    const dreams = rows.map((row) => getDreamDetail(db, row.id, auth.user.id));
    const tags = listUserTags(db, auth.user.id, undefined, 100);

    if (query.format === 'markdown') {
      const lines: string[] = [
        `# ${auth.user.display_name}'s dream journal`,
        '',
        `Exported from ${APP_NAME} ${APP_VERSION} on ${date}. ${dreams.length} dream${dreams.length === 1 ? '' : 's'}.`,
        '',
      ];
      for (const dream of dreams) {
        lines.push('---', '');
        lines.push(`## ${dream.title}`, '');
        lines.push(`**Date:** ${dream.dreamDate}${dream.dreamTime ? ` at ${dream.dreamTime}` : ''}  `);
        lines.push(`**Types:** ${dream.types.join(', ')}  `);
        lines.push(`**Mood:** ${dream.mood}/5 · **Sleep quality:** ${dream.sleepQuality}/5 · **Clarity:** ${dream.clarity}/5  `);
        lines.push(
          `**Realism:** ${dream.realism}/5 · **Dream awareness:** ${dream.awareness}/5 · **Recall:** ${dream.recall}/5  `,
        );
        if (dream.sleepHours !== null) lines.push(`**Hours slept:** ${dream.sleepHours}  `);
        if (dream.lucidity !== null) {
          lines.push(
            `**Lucidity:** ${dream.lucidity}/5 · **Control:** ${dream.control ?? '—'}/5${dream.realityCheck ? ` · **Reality check:** ${dream.realityCheck}` : ''}  `,
          );
        }
        if (dream.tags.length > 0) lines.push(`**Tags:** ${dream.tags.map((tag) => tag.name).join(', ')}  `);
        lines.push(`**Visibility:** ${dream.visibility}  `);
        lines.push('', dream.content.trim() || '_No description._', '');
      }
      const body = lines.join('\n');
      reply
        .header('Content-Type', 'text/markdown; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="dreal-journal-${date}.md"`);
      return body;
    }

    const payload = {
      app: APP_NAME,
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      user: {
        username: auth.user.username,
        displayName: auth.user.display_name,
        email: auth.user.email,
        role: auth.user.role,
      },
      tags,
      dreams,
    };
    reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="dreal-export-${date}.json"`);
    return JSON.stringify(payload, null, 2);
  });
}
