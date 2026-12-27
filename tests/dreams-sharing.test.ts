import { afterEach, describe, expect, it } from 'vitest';
import { addDaysIso, todayIsoUtc } from '../server/lib/dates.js';
import {
  Agent,
  createDream,
  dreamPayload,
  inviteAndRegister,
  makeApp,
  setupAdmin,
} from './helpers.js';

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    if (cleanup) await cleanup();
  }
});

async function appWithCleanup() {
  const app = await makeApp(':memory:');
  cleanups.push(() => app.close());
  return app;
}

describe('dream validation and lifecycle', () => {
  it('validates input, stores rich fields, normalizes tags, and cleans up orphan tags', async () => {
    const app = await appWithCleanup();
    const { agent: alice } = await setupAdmin(app);

    const invalidCases: Array<[Record<string, unknown>, string]> = [
      [{ types: [] }, 'types'],
      [{ types: ['ordinary', 'lucid', 'vivid', 'recurring', 'nightmare', 'surreal'] }, 'types'],
      [{ mood: 6 }, 'mood'],
      [{ clarity: 0 }, 'clarity'],
      [{ title: '   ' }, 'title'],
      [{ dreamDate: '2024-02-30' }, 'dreamDate'],
      [{ dreamDate: addDaysIso(todayIsoUtc(), 5) }, 'dreamDate'],
      [{ visibility: 'users', sharedWithUserIds: [] }, 'sharedWithUserIds'],
      [{ dreamTime: '25:00' }, 'dreamTime'],
      [{ sleepHours: 30 }, 'sleepHours'],
      [{ tags: Array.from({ length: 13 }, (_, i) => `tag${i}`) }, 'tags'],
    ];

    for (const [override, field] of invalidCases) {
      const res = await alice.post('/api/dreams', dreamPayload(override));
      expect(res.statusCode, `expected 400 for ${JSON.stringify(override)}`).toBe(400);
      expect(res.json.error.code).toBe('VALIDATION_ERROR');
      expect(res.json.error.fieldErrors?.[field], `missing field error for ${field}`).toBeTruthy();
    }

    const content = '**Lanterns** swayed over the *harbor*. I counted seven boats.';
    const created = await alice.post(
      '/api/dreams',
      dreamPayload({
        title: '  Lantern harbor  ',
        content,
        dreamDate: addDaysIso(todayIsoUtc(), -1),
        dreamTime: '05:45',
        types: ['recurring', 'lucid'],
        mood: 5,
        sleepQuality: 4,
        clarity: 5,
        realism: 4,
        recall: 4,
        sleepHours: 7.5,
        lucidity: 4,
        control: 5,
        realityCheck: '  Pinch nose  ',
        tags: ['Flying', '#flying', ' Ocean ', 'Ocean', ' # '],
        favorite: false,
        visibility: 'private',
        allowComments: true,
      }),
    );
    expect(created.statusCode).toBe(201);
    const dream = created.json.dream;
    expect(dream).toMatchObject({
      title: 'Lantern harbor',
      content,
      wordCount: 9,
      dreamTime: '05:45',
      types: ['lucid', 'recurring'],
      mood: 5,
      sleepQuality: 4,
      clarity: 5,
      realism: 4,
      recall: 4,
      sleepHours: 7.5,
      lucidity: 4,
      control: 5,
      realityCheck: 'Pinch nose',
      favorite: false,
      visibility: 'private',
      allowComments: true,
      isOwner: true,
      shares: [],
      permissions: { canEdit: true, canDelete: true, canComment: true, canReact: false },
      owner: { username: 'alice', displayName: 'Alice' },
    });
    expect(dream.tags.map((tag: any) => tag.name)).toEqual(['Flying', 'Ocean']);
    expect(dream.social).toEqual({
      reactionCounts: {},
      reactionTotal: 0,
      myReaction: null,
      commentCount: 0,
    });

    const list = await alice.get('/api/dreams');
    expect(list.statusCode).toBe(200);
    expect(list.json.total).toBe(1);
    expect(list.json.items[0]).toMatchObject({
      title: 'Lantern harbor',
      excerpt: 'Lanterns swayed over the harbor. I counted seven boats.',
      types: ['lucid', 'recurring'],
      favorite: false,
    });
    expect(list.json.items[0].content).toBeUndefined();

    // Non-lucid dreams never keep lucid-only fields.
    const plain = await createDream(alice, {
      title: 'Ordinary morning',
      content: '',
      types: ['ordinary'],
      lucidity: 5,
      control: 4,
      realityCheck: 'Hands',
      tags: ['Work'],
      dreamTime: '',
      sleepHours: null,
    });
    expect(plain.lucidity).toBeNull();
    expect(plain.control).toBeNull();
    expect(plain.realityCheck).toBeNull();
    expect(plain.wordCount).toBe(0);
    expect(plain.dreamTime).toBeNull();
    expect(plain.sleepHours).toBeNull();

    // False lucid is a distinct type and never unlocks the lucid-only layer.
    const falseLucid = await createDream(alice, {
      title: 'Almost lucid',
      types: ['false_lucid'],
      lucidity: 2,
      control: 2,
      realityCheck: 'Hands',
    });
    expect(falseLucid.types).toEqual(['false_lucid']);
    expect(falseLucid.lucidity).toBeNull();
    expect(falseLucid.control).toBeNull();
    expect(falseLucid.realityCheck).toBeNull();

    // Lucid defaults for missing control values.
    const lucid = await createDream(alice, {
      title: 'Lucid defaults',
      types: ['lucid'],
      lucidity: undefined,
      control: undefined,
      realityCheck: '   ',
      tags: [],
      dreamDate: addDaysIso(todayIsoUtc(), -2),
    });
    expect(lucid.lucidity).toBe(3);
    expect(lucid.control).toBe(3);
    expect(lucid.realityCheck).toBeNull();

    const tagsBefore = await alice.get('/api/tags');
    expect(tagsBefore.json.tags.map((tag: any) => tag.name).sort()).toEqual(['Flying', 'Ocean', 'Work']);

    // Editing replaces types/tags and removes orphaned tags.
    const updated = await alice.request('PUT', `/api/dreams/${dream.id}`, {
      ...dreamPayload({
        title: 'Lantern harbor revisited',
        content: 'A shorter note about **stars**.',
        dreamDate: dream.dreamDate,
        types: ['ordinary'],
        lucidity: 5,
        control: 2,
        realityCheck: 'Hands',
        tags: ['City', 'Night'],
        visibility: 'private',
      }),
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json.dream).toMatchObject({
      title: 'Lantern harbor revisited',
      types: ['ordinary'],
      lucidity: null,
      control: null,
      realityCheck: null,
      favorite: false,
    });
    expect(updated.json.dream.tags.map((tag: any) => tag.name)).toEqual(['City', 'Night']);

    const tagsAfter = await alice.get('/api/tags');
    expect(tagsAfter.json.tags.map((tag: any) => tag.name).sort()).toEqual(['City', 'Night', 'Work']);

    // Favorite toggling and explicit setting.
    const toggled = await alice.patch(`/api/dreams/${dream.id}/favorite`, {});
    expect(toggled.statusCode).toBe(200);
    expect(toggled.json).toEqual({ id: dream.id, favorite: true });
    const explicit = await alice.patch(`/api/dreams/${dream.id}/favorite`, { favorite: false });
    expect(explicit.json).toEqual({ id: dream.id, favorite: false });
    const badFavorite = await alice.patch(`/api/dreams/${dream.id}/favorite`, { favorite: 'yes' });
    expect(badFavorite.statusCode).toBe(400);

    // Editing keeps favorite when omitted by the client.
    await alice.patch(`/api/dreams/${dream.id}/favorite`, { favorite: true });
    const keepFavoritePayload = dreamPayload({
      title: 'Kept star',
      dreamDate: dream.dreamDate,
      tags: ['City'],
    });
    delete keepFavoritePayload.favorite;
    const kept = await alice.request('PUT', `/api/dreams/${dream.id}`, keepFavoritePayload);
    expect(kept.json.dream.favorite).toBe(true);

    // Delete cascades and removes tags that are no longer used.
    const deleted = await alice.delete(`/api/dreams/${dream.id}`);
    expect(deleted.statusCode).toBe(200);
    expect((await alice.get(`/api/dreams/${dream.id}`)).statusCode).toBe(404);
    const tagsFinal = await alice.get('/api/tags');
    expect(tagsFinal.json.tags.map((tag: any) => tag.name)).toEqual(['Work']);
  });
});

describe('listing, search, filters and isolation', () => {
  it('filters, searches, paginates, sorts and never leaks another user’s dreams', async () => {
    const app = await appWithCleanup();
    const { agent: alice } = await setupAdmin(app);
    const { agent: bob } = await inviteAndRegister(app, alice, 'bob', 'Bob');
    const today = todayIsoUtc();

    const sky = await createDream(alice, {
      title: 'Sky library',
      content: 'I read **lucid** books above the clouds.',
      types: ['lucid'],
      tags: ['Flying', 'Library'],
      mood: 5,
      clarity: 5,
      favorite: true,
      dreamDate: today,
      visibility: 'private',
      lucidity: 4,
      control: 4,
      realityCheck: 'Hands',
    });
    const storm = await createDream(alice, {
      title: 'Ocean storm',
      content: 'Waves swallowed the lighthouse.',
      types: ['nightmare'],
      tags: ['Ocean'],
      mood: 2,
      clarity: 1,
      dreamDate: addDaysIso(today, -2),
    });
    const garden = await createDream(alice, {
      title: 'Quiet garden',
      content: 'Tea with a talking fox in the garden.',
      types: ['ordinary'],
      tags: ['Garden'],
      mood: 4,
      clarity: 4,
      dreamDate: addDaysIso(today, -5),
    });
    const bobDream = await createDream(bob, {
      title: 'Sky library secret',
      content: 'Bob flew above the clouds.',
      types: ['vivid'],
      tags: ['Flying'],
      dreamDate: today,
    });

    const all = await alice.get('/api/dreams');
    expect(all.json.total).toBe(3);
    expect(all.json.items.map((d: any) => d.id)).toEqual([sky.id, storm.id, garden.id]);

    const q1 = await alice.get('/api/dreams?q=library');
    expect(q1.json.items.map((d: any) => d.id)).toEqual([sky.id]);
    const q2 = await alice.get('/api/dreams?q=FOX');
    expect(q2.json.items.map((d: any) => d.id)).toEqual([garden.id]);
    const q3 = await alice.get('/api/dreams?q=flying');
    expect(q3.json.items.map((d: any) => d.id)).toEqual([sky.id]);
    const q4 = await alice.get('/api/dreams?q=100%25'); // literal "100%" must not wildcard-match everything
    expect(q4.json.total).toBe(0);

    const lucidOrNightmare = await alice.get('/api/dreams?types=lucid,nightmare');
    expect(lucidOrNightmare.json.total).toBe(2);
    const invalidType = await alice.get('/api/dreams?types=not-a-type');
    expect(invalidType.json.total).toBe(3);

    const byTag = await alice.get('/api/dreams?tag=ocean');
    expect(byTag.json.items.map((d: any) => d.id)).toEqual([storm.id]);

    const favorites = await alice.get('/api/dreams?favorite=true');
    expect(favorites.json.items.map((d: any) => d.id)).toEqual([sky.id]);

    const from = await alice.get(`/api/dreams?from=${addDaysIso(today, -3)}`);
    expect(from.json.items.map((d: any) => d.id)).toEqual([sky.id, storm.id]);
    const to = await alice.get(`/api/dreams?to=${addDaysIso(today, -3)}`);
    expect(to.json.items.map((d: any) => d.id)).toEqual([garden.id]);
    const future = await alice.get(`/api/dreams?from=${addDaysIso(today, 3)}`);
    expect(future.json.total).toBe(0);

    const oldest = await alice.get('/api/dreams?sort=old');
    expect(oldest.json.items.map((d: any) => d.id)).toEqual([garden.id, storm.id, sky.id]);
    const byTitle = await alice.get('/api/dreams?sort=title');
    expect(byTitle.json.items.map((d: any) => d.title)).toEqual(['Ocean storm', 'Quiet garden', 'Sky library']);
    const byClarity = await alice.get('/api/dreams?sort=clarity');
    expect(byClarity.json.items[0].id).toBe(sky.id);

    const page1 = await alice.get('/api/dreams?pageSize=1&page=1');
    expect(page1.json).toMatchObject({ total: 3, page: 1, pageSize: 1, hasMore: true });
    expect(page1.json.items).toHaveLength(1);
    const page3 = await alice.get('/api/dreams?pageSize=1&page=3');
    expect(page3.json.hasMore).toBe(false);
    expect(page3.json.items[0].id).toBe(garden.id);
    expect((await alice.get('/api/dreams?page=0')).statusCode).toBe(400);
    expect((await alice.get('/api/dreams?sort=weird')).statusCode).toBe(400);

    // Bob only sees his own journal, never Alice's private dreams.
    const bobList = await bob.get('/api/dreams');
    expect(bobList.json.items.map((d: any) => d.id)).toEqual([bobDream.id]);
    expect((await bob.get(`/api/dreams/${sky.id}`)).statusCode).toBe(404);
    expect((await bob.request('PUT', `/api/dreams/${sky.id}`, dreamPayload())).statusCode).toBe(404);
    expect((await bob.delete(`/api/dreams/${sky.id}`)).statusCode).toBe(404);
    expect((await bob.patch(`/api/dreams/${sky.id}/favorite`, {})).statusCode).toBe(404);
    expect(
      (
        await bob.request('PUT', `/api/dreams/${sky.id}/shares`, {
          visibility: 'members',
          sharedWithUserIds: [],
          allowComments: true,
        })
      ).statusCode,
    ).toBe(404);
    expect((await bob.get('/api/dreams/does-not-exist')).statusCode).toBe(404);
    expect((await bob.get('/api/shared')).json.total).toBe(0);

    const bobTags = await bob.get('/api/tags');
    expect(bobTags.json.tags).toMatchObject([{ name: 'Flying', count: 1 }]);

    const unauth = await new Agent(app).get('/api/dreams');
    expect(unauth.statusCode).toBe(401);
  });
});

describe('sharing, comments and reactions', () => {
  it('enforces sharing permissions and supports the social layer', async () => {
    const app = await appWithCleanup();
    const { agent: alice } = await setupAdmin(app);
    const { agent: bob, user: bobUser } = await inviteAndRegister(app, alice, 'bob', 'Bob');
    const { agent: carol, user: carolUser } = await inviteAndRegister(app, alice, 'carol', 'Carol');

    const dream = await createDream(alice, {
      title: 'The glass observatory',
      content: 'Stars wheeled overhead behind a glass dome.',
      types: ['lucid'],
      visibility: 'users',
      sharedWithUserIds: [bobUser.id, bobUser.id],
      lucidity: 5,
      control: 3,
      realityCheck: 'Hands',
    });
    expect(dream.visibility).toBe('users');
    expect(dream.shares).toEqual([{ id: bobUser.id, username: 'bob', displayName: 'Bob' }]);

    // Carol is not a recipient and cannot see or reach the dream.
    const carolDetail = await carol.get(`/api/dreams/${dream.id}`);
    expect(carolDetail.statusCode).toBe(404);
    expect((await carol.get('/api/shared')).json.total).toBe(0);
    expect((await carol.post(`/api/dreams/${dream.id}/comments`, { body: 'Sneaky' })).statusCode).toBe(404);
    expect((await carol.request('PUT', `/api/dreams/${dream.id}/reaction`, { reaction: 'star' })).statusCode).toBe(404);

    // Bob sees it, but as a read-only recipient (recipient list stays private).
    const bobList = await bob.get('/api/shared');
    expect(bobList.json.total).toBe(1);
    expect(bobList.json.items[0]).toMatchObject({
      id: dream.id,
      isOwner: false,
      owner: { username: 'alice', displayName: 'Alice' },
    });

    const bobDetail = await bob.get(`/api/dreams/${dream.id}`);
    expect(bobDetail.statusCode).toBe(200);
    expect(bobDetail.json.dream).toMatchObject({
      isOwner: false,
      shares: [],
      permissions: { canEdit: false, canDelete: false, canComment: true, canReact: true },
    });
    expect((await bob.request('PUT', `/api/dreams/${dream.id}`, dreamPayload())).statusCode).toBe(404);
    expect((await bob.delete(`/api/dreams/${dream.id}`)).statusCode).toBe(404);
    expect(
      (
        await bob.request('PUT', `/api/dreams/${dream.id}/shares`, {
          visibility: 'members',
          sharedWithUserIds: [],
          allowComments: false,
        })
      ).statusCode,
    ).toBe(404);

    // Comments: validation, creation, ownership-aware deletion.
    const emptyComment = await bob.post(`/api/dreams/${dream.id}/comments`, { body: '   ' });
    expect(emptyComment.statusCode).toBe(400);
    const longComment = await bob.post(`/api/dreams/${dream.id}/comments`, { body: 'x'.repeat(2001) });
    expect(longComment.statusCode).toBe(400);

    const bobCommentRes = await bob.post(`/api/dreams/${dream.id}/comments`, {
      body: 'That glass dome sounds unforgettable.',
    });
    expect(bobCommentRes.statusCode).toBe(201);
    const bobComment = bobCommentRes.json.comment;
    expect(bobComment).toMatchObject({
      body: 'That glass dome sounds unforgettable.',
      author: { username: 'bob', displayName: 'Bob' },
      canDelete: true,
    });

    const aliceCommentRes = await alice.post(`/api/dreams/${dream.id}/comments`, {
      body: 'It felt like floating in a planetarium.',
    });
    expect(aliceCommentRes.statusCode).toBe(201);

    const bobComments = await bob.get(`/api/dreams/${dream.id}/comments`);
    expect(bobComments.json.comments).toHaveLength(2);
    expect(bobComments.json.comments.map((c: any) => c.canDelete)).toEqual([true, false]);

    const aliceComments = await alice.get(`/api/dreams/${dream.id}/comments`);
    expect(aliceComments.json.comments.map((c: any) => c.canDelete)).toEqual([true, true]);

    // An outsider cannot delete comments by guessing IDs.
    expect((await carol.delete(`/api/comments/${bobComment.id}`)).statusCode).toBe(404);
    // Bob cannot delete Alice's comment, but Alice (dream owner) can delete Bob's.
    expect((await bob.delete(`/api/comments/${aliceCommentRes.json.comment.id}`)).statusCode).toBe(403);
    expect((await alice.delete(`/api/comments/${bobComment.id}`)).statusCode).toBe(200);

    const bobSecond = await bob.post(`/api/dreams/${dream.id}/comments`, { body: 'Second thought.' });
    expect(bobSecond.statusCode).toBe(201);
    expect((await bob.delete(`/api/comments/${bobSecond.json.comment.id}`)).statusCode).toBe(200);

    // Reactions: one per user, owner cannot react, invalid values rejected.
    const react1 = await bob.request('PUT', `/api/dreams/${dream.id}/reaction`, { reaction: 'moon' });
    expect(react1.statusCode).toBe(200);
    expect(react1.json.social).toMatchObject({
      reactionCounts: { moon: 1 },
      reactionTotal: 1,
      myReaction: 'moon',
    });
    const react2 = await bob.request('PUT', `/api/dreams/${dream.id}/reaction`, { reaction: 'star' });
    expect(react2.json.social).toMatchObject({
      reactionCounts: { star: 1 },
      reactionTotal: 1,
      myReaction: 'star',
    });
    expect((await alice.request('PUT', `/api/dreams/${dream.id}/reaction`, { reaction: 'heart' })).statusCode).toBe(400);
    expect((await bob.request('PUT', `/api/dreams/${dream.id}/reaction`, { reaction: 'thumbsup' })).statusCode).toBe(400);
    const unreact = await bob.request('PUT', `/api/dreams/${dream.id}/reaction`, { reaction: null });
    expect(unreact.json.social).toMatchObject({ reactionCounts: {}, reactionTotal: 0, myReaction: null });
    await bob.request('PUT', `/api/dreams/${dream.id}/reaction`, { reaction: 'heart' });

    // Turning comments off blocks recipients (but not the owner) from commenting; reactions still work.
    const commentsOff = await alice.request('PUT', `/api/dreams/${dream.id}/shares`, {
      visibility: 'users',
      sharedWithUserIds: [bobUser.id],
      allowComments: false,
    });
    expect(commentsOff.statusCode).toBe(200);
    expect(commentsOff.json.dream.allowComments).toBe(false);
    const blockedComment = await bob.post(`/api/dreams/${dream.id}/comments`, { body: 'Hello?' });
    expect(blockedComment.statusCode).toBe(403);
    expect(blockedComment.json.error.code).toBe('FORBIDDEN');
    expect(
      (await bob.request('PUT', `/api/dreams/${dream.id}/reaction`, { reaction: 'hug' })).statusCode,
    ).toBe(200);
    expect((await alice.post(`/api/dreams/${dream.id}/comments`, { body: 'Owner note still works.' })).statusCode).toBe(201);

    // Sharing with all members makes it visible to Carol as well.
    const members = await alice.request('PUT', `/api/dreams/${dream.id}/shares`, {
      visibility: 'members',
      sharedWithUserIds: [],
      allowComments: false,
    });
    expect(members.statusCode).toBe(200);
    expect(members.json.dream.shares).toEqual([]);
    const carolDetail2 = await carol.get(`/api/dreams/${dream.id}`);
    expect(carolDetail2.statusCode).toBe(200);
    expect(carolDetail2.json.dream).toMatchObject({
      isOwner: false,
      allowComments: false,
      shares: [],
      permissions: { canComment: false, canReact: true },
    });
    expect((await carol.get('/api/shared')).json.total).toBe(1);
    const carolFeedFiltered = await carol.get('/api/shared?type=lucid&q=observatory');
    expect(carolFeedFiltered.json.total).toBe(1);
    expect((await carol.get('/api/shared?type=nightmare')).json.total).toBe(0);

    // Making it private again revokes all access instantly.
    const privateAgain = await alice.request('PUT', `/api/dreams/${dream.id}/shares`, {
      visibility: 'private',
      sharedWithUserIds: [bobUser.id],
      allowComments: true,
    });
    expect(privateAgain.statusCode).toBe(200);
    expect(privateAgain.json.dream.shares).toEqual([]);
    expect((await bob.get(`/api/dreams/${dream.id}`)).statusCode).toBe(404);
    expect((await carol.get(`/api/dreams/${dream.id}`)).statusCode).toBe(404);
    expect((await bob.get('/api/shared')).json.total).toBe(0);

    // Invalid recipients are rejected.
    const invalidRecipient = await alice.request('PUT', `/api/dreams/${dream.id}/shares`, {
      visibility: 'users',
      sharedWithUserIds: [carolUser.id, '00000000-0000-0000-0000-000000000000'],
      allowComments: true,
    });
    expect(invalidRecipient.statusCode).toBe(400);
    expect(invalidRecipient.json.error.fieldErrors.sharedWithUserIds).toBeTruthy();

    // A disabled recipient cannot be selected for new shares.
    await alice.patch(`/api/admin/users/${bobUser.id}`, { disabled: true });
    const disabledRecipient = await alice.request('PUT', `/api/dreams/${dream.id}/shares`, {
      visibility: 'users',
      sharedWithUserIds: [bobUser.id],
      allowComments: true,
    });
    expect(disabledRecipient.statusCode).toBe(400);
  });
});
