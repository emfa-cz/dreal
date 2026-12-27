import { afterEach, describe, expect, it } from 'vitest';
import { addDaysIso, todayIsoUtc } from '../server/lib/dates.js';
import {
  ADMIN_PASSWORD,
  Agent,
  USER_PASSWORD,
  createDream,
  inviteAndRegister,
  loginAgent,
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

describe('administration', () => {
  it('enforces admin roles, self-protection and account lifecycle controls', async () => {
    const app = await appWithCleanup();
    const { agent: alice, user: aliceUser } = await setupAdmin(app);
    const { agent: bob, user: bobUser } = await inviteAndRegister(app, alice, 'bob', 'Bob');
    const { agent: carol, user: carolUser } = await inviteAndRegister(app, alice, 'carol', 'Carol', USER_PASSWORD, 'admin');

    // Members are blocked from every admin endpoint.
    expect((await bob.get('/api/admin/users')).statusCode).toBe(403);
    expect((await bob.get('/api/admin/invites')).statusCode).toBe(403);
    expect((await bob.post('/api/admin/invites', { role: 'admin', expiresInDays: 7 })).statusCode).toBe(403);
    expect((await bob.patch(`/api/admin/users/${carolUser.id}`, { disabled: true })).statusCode).toBe(403);
    expect((await bob.delete(`/api/admin/users/${carolUser.id}`)).statusCode).toBe(403);
    expect((await bob.post(`/api/admin/users/${carolUser.id}/reset-password`, { newPassword: USER_PASSWORD })).statusCode).toBe(403);

    const bobDream = await createDream(bob, {
      title: 'Bob shares a dream',
      types: ['ordinary'],
      visibility: 'members',
    });

    const list = await alice.get('/api/admin/users');
    expect(list.statusCode).toBe(200);
    expect(list.json.users).toHaveLength(3);
    expect(list.json.users.map((u: any) => u.username).sort()).toEqual(['alice', 'bob', 'carol']);
    const listedBob = list.json.users.find((u: any) => u.username === 'bob');
    expect(listedBob).toMatchObject({ role: 'member', disabled: false, dreamCount: 1 });
    expect(JSON.stringify(list.json)).not.toContain('password_hash');
    expect(JSON.stringify(list.json)).not.toContain('Bob shares a dream');

    // Admins cannot demote, disable or delete themselves via the admin API.
    expect((await alice.patch(`/api/admin/users/${aliceUser.id}`, { role: 'member' })).statusCode).toBe(400);
    expect((await alice.patch(`/api/admin/users/${aliceUser.id}`, { disabled: true })).statusCode).toBe(400);
    expect((await alice.delete(`/api/admin/users/${aliceUser.id}`)).statusCode).toBe(400);
    expect((await alice.post(`/api/admin/users/${aliceUser.id}/reset-password`, { newPassword: 'Some-New-Pass-77!' })).statusCode).toBe(400);

    // Disabling Bob immediately revokes his session and hides his shared dreams.
    const disabled = await alice.patch(`/api/admin/users/${bobUser.id}`, { disabled: true });
    expect(disabled.statusCode).toBe(200);
    expect(disabled.json.user.disabled).toBe(true);
    expect((await bob.get('/api/auth/me')).statusCode).toBe(401);
    expect((await new Agent(app).post('/api/auth/login', { username: 'bob', password: USER_PASSWORD })).statusCode).toBe(401);
    expect((await carol.get('/api/shared')).json.total).toBe(0);
    expect((await carol.get(`/api/dreams/${bobDream.id}`)).statusCode).toBe(404);
    expect((await carol.get('/api/users/directory')).json.users.map((u: any) => u.username)).toEqual(['alice']);

    // Re-enabling restores access with a fresh login.
    expect((await alice.patch(`/api/admin/users/${bobUser.id}`, { disabled: false })).statusCode).toBe(200);
    const bobAgain = await loginAgent(app, 'bob', USER_PASSWORD);
    expect((await bobAgain.get('/api/auth/me')).statusCode).toBe(200);
    expect((await carol.get(`/api/dreams/${bobDream.id}`)).statusCode).toBe(200);

    // Password reset invalidates sessions and replaces the password.
    const reset = await alice.post(`/api/admin/users/${bobUser.id}/reset-password`, {
      newPassword: 'River-Stone-55!',
    });
    expect(reset.statusCode).toBe(200);
    expect((await bobAgain.get('/api/auth/me')).statusCode).toBe(401);
    expect((await new Agent(app).post('/api/auth/login', { username: 'bob', password: USER_PASSWORD })).statusCode).toBe(401);
    const bobReset = await loginAgent(app, 'bob', 'River-Stone-55!');

    // Bob's comments and reactions live on Carol's dream; deleting Bob cleans them up.
    const carolDream = await createDream(carol, {
      title: 'Carol dream',
      types: ['vivid'],
      visibility: 'members',
    });
    const bobComment = await bobReset.post(`/api/dreams/${carolDream.id}/comments`, { body: 'Nice one.' });
    expect(bobComment.statusCode).toBe(201);
    expect((await bobReset.request('PUT', `/api/dreams/${carolDream.id}/reaction`, { reaction: 'star' })).statusCode).toBe(200);
    const carolDetailBefore = await carol.get(`/api/dreams/${carolDream.id}`);
    expect(carolDetailBefore.json.dream.social).toMatchObject({ reactionTotal: 1, commentCount: 1 });

    // Admin creates a user directly; duplicate usernames and weak passwords are rejected.
    const direct = await alice.post('/api/admin/users', {
      username: 'dave',
      displayName: 'Dave',
      password: 'Maple-Cloud-33!',
      role: 'member',
    });
    expect(direct.statusCode).toBe(201);
    expect(direct.json.user).toMatchObject({ username: 'dave', role: 'member', disabled: false });
    expect(JSON.stringify(direct.json)).not.toContain('Maple-Cloud-33!');
    expect(
      (await alice.post('/api/admin/users', { username: 'dave', displayName: 'Dave 2', password: 'Maple-Cloud-33!' })).statusCode,
    ).toBe(400);
    expect(
      (await alice.post('/api/admin/users', { username: 'eve', displayName: 'Eve', password: 'weak' })).statusCode,
    ).toBe(400);

    // Deleting Bob cascades his dreams, comments and reactions.
    const deleted = await alice.delete(`/api/admin/users/${bobUser.id}`);
    expect(deleted.statusCode).toBe(200);
    expect((await bobReset.get('/api/auth/me')).statusCode).toBe(401);
    expect((await carol.get(`/api/dreams/${bobDream.id}`)).statusCode).toBe(404);
    const carolDetailAfter = await carol.get(`/api/dreams/${carolDream.id}`);
    expect(carolDetailAfter.json.dream.social).toMatchObject({ reactionTotal: 0, commentCount: 0 });
    expect((await carol.get(`/api/dreams/${carolDream.id}/comments`)).json.comments).toEqual([]);

    // Another admin can demote Alice; Alice then loses admin access.
    const demoted = await carol.patch(`/api/admin/users/${aliceUser.id}`, { role: 'member' });
    expect(demoted.statusCode).toBe(200);
    expect((await alice.get('/api/admin/users')).statusCode).toBe(403);
    expect((await carol.get('/api/admin/users')).statusCode).toBe(200);
    expect(aliceUser.id).toBeDefined();
  });
});

describe('statistics and insights', () => {
  it('computes accurate aggregates, trends, streaks and correlations for a range', async () => {
    const app = await appWithCleanup();
    const { agent: alice } = await setupAdmin(app);
    const { agent: bob } = await inviteAndRegister(app, alice, 'bob', 'Bob');
    const today = todayIsoUtc();

    await createDream(alice, {
      title: 'Skies of glass',
      content: 'I flew over a silver ocean with three friendly whales.',
      types: ['lucid'],
      tags: ['Flying', 'Ocean'],
      mood: 5,
      sleepQuality: 5,
      clarity: 5,
      realism: 5,
      awareness: 5,
      recall: 5,
      sleepHours: 8,
      lucidity: 5,
      control: 5,
      realityCheck: 'Hands',
      favorite: true,
      dreamDate: today,
    });
    await createDream(alice, {
      title: 'Moonlit rooftops',
      content: 'Moonlit rooftops and a paper boat.',
      types: ['lucid'],
      tags: ['Flying'],
      mood: 4,
      sleepQuality: 4,
      clarity: 4,
      realism: 4,
      awareness: 4,
      recall: 4,
      sleepHours: 7,
      lucidity: 4,
      control: 4,
      realityCheck: 'Pinch nose',
      dreamDate: addDaysIso(today, -1),
    });
    await createDream(alice, {
      title: 'Narrow halls',
      content: 'A shadow chased me through narrow halls.',
      types: ['nightmare'],
      tags: ['Falling'],
      mood: 2,
      sleepQuality: 2,
      clarity: 2,
      realism: 4,
      awareness: 1,
      recall: 3,
      sleepHours: 5,
      dreamDate: addDaysIso(today, -2),
    });
    await createDream(alice, {
      title: 'Office hours',
      content: 'Ordinary day at the office.',
      types: ['ordinary'],
      tags: ['Work'],
      mood: 3,
      sleepQuality: 3,
      clarity: 3,
      realism: 3,
      awareness: 2,
      recall: 2,
      sleepHours: 6,
      dreamDate: addDaysIso(today, -10),
    });
    await createDream(alice, {
      title: 'Jellyfish lanterns',
      content: 'An underwater city glowing with jellyfish lanterns.',
      types: ['vivid'],
      tags: ['Ocean', 'Flying'],
      mood: 5,
      sleepQuality: 5,
      clarity: 5,
      realism: 4,
      awareness: 3,
      recall: 5,
      sleepHours: 9,
      dreamDate: addDaysIso(today, -40),
    });
    await createDream(alice, {
      title: 'Darkness',
      content: 'Darkness.',
      types: ['lucid'],
      mood: 1,
      sleepQuality: 1,
      clarity: 1,
      realism: 2,
      awareness: 4,
      recall: 1,
      sleepHours: 4,
      lucidity: 2,
      control: 2,
      realityCheck: 'Nose pinch',
      dreamDate: addDaysIso(today, -100),
    });

    // Another user's data must not influence Alice's statistics.
    await createDream(bob, {
      title: 'Bob outlier',
      types: ['lucid'],
      mood: 1,
      sleepQuality: 1,
      clarity: 1,
      realism: 1,
      awareness: 1,
      recall: 1,
      sleepHours: 1,
      lucidity: 1,
      control: 1,
      dreamDate: today,
    });

    const res30 = await alice.get('/api/insights?range=30');
    expect(res30.statusCode).toBe(200);
    const i30 = res30.json.insights;
    expect(i30.range).toBe('30');
    expect(i30.summary).toEqual({
      count: 4,
      allTimeCount: 6,
      lucidCount: 2,
      lucidRate: 50,
      activeDays: 4,
      favoriteCount: 1,
      totalWords: 28,
      avgWordsPerDream: 7,
      currentStreak: 3,
      longestStreak: 3,
    });
    expect(i30.averages).toEqual({
      mood: 3.5,
      sleepQuality: 3.5,
      clarity: 3.5,
      realism: 4,
      awareness: 3,
      recall: 3.5,
      sleepHours: 6.5,
      lucidity: 4.5,
      control: 4.5,
    });

    expect(i30.trend).toHaveLength(30);
    expect(i30.trend[0]).toMatchObject({ key: addDaysIso(today, -29), count: 0, avgMood: null });
    expect(i30.trend[29]).toMatchObject({
      key: today,
      count: 1,
      lucidCount: 1,
      avgMood: 5,
      avgSleepQuality: 5,
      avgClarity: 5,
      avgRecall: 5,
      avgSleepHours: 8,
    });
    expect(i30.trend[28]).toMatchObject({ key: addDaysIso(today, -1), count: 1, avgMood: 4 });
    expect(i30.trend[27]).toMatchObject({ key: addDaysIso(today, -2), count: 1, avgMood: 2 });
    expect(i30.trend[19]).toMatchObject({ key: addDaysIso(today, -10), count: 1, avgMood: 3 });
    expect(i30.trend.reduce((sum: number, b: any) => sum + b.count, 0)).toBe(4);

    expect(i30.moodDistribution).toEqual([0, 1, 1, 1, 1]);
    expect(i30.sleepQualityDistribution.reduce((a: number, b: number) => a + b, 0)).toBe(4);
    expect(i30.recallDistribution.reduce((a: number, b: number) => a + b, 0)).toBe(4);
    const typeMap = Object.fromEntries(i30.typeDistribution.map((t: any) => [t.type, t.count]));
    expect(typeMap).toEqual({ ordinary: 1, lucid: 2, nightmare: 1 });

    expect(i30.weekdayDistribution).toHaveLength(7);
    expect(i30.weekdayDistribution.reduce((sum: number, d: any) => sum + d.count, 0)).toBe(4);
    const todayWeekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    expect(i30.weekdayDistribution[todayWeekday]).toMatchObject({ count: 1, lucidCount: 1, avgMood: 5 });

    expect(i30.topTags[0]).toMatchObject({ name: 'Flying', count: 2, avgMood: 4.5 });
    expect(i30.topTags).toContainEqual({ name: 'Ocean', count: 1, avgMood: 5 });
    expect(i30.topTags).toContainEqual({ name: 'Work', count: 1, avgMood: 3 });

    expect(i30.realityChecks).toEqual([
      { name: 'Hands', count: 1 },
      { name: 'Pinch nose', count: 1 },
    ]);
    expect(i30.lucid).toMatchObject({
      count: 2,
      rate: 50,
      avgLucidity: 4.5,
      avgControl: 4.5,
      avgAwareness: 4.5,
    });
    expect(i30.lucid.topRealityChecks).toEqual([
      { name: 'Hands', count: 1 },
      { name: 'Pinch nose', count: 1 },
    ]);

    expect(i30.heatmap).toHaveLength(365);
    expect(i30.heatmap[0].date).toBe(addDaysIso(today, -364));
    expect(i30.heatmap[364]).toEqual({ date: today, count: 1 });
    expect(i30.heatmap.reduce((sum: number, d: any) => sum + d.count, 0)).toBe(6); // all six dreams fall within the last 365 days

    expect(i30.correlations.metrics).toHaveLength(8);
    expect(i30.correlations.matrix.mood.sleepQuality).toMatchObject({ r: 1, n: 4 });
    expect(i30.correlations.matrix.sleepQuality.mood).toMatchObject({ r: 1, n: 4 });
    expect(i30.correlations.matrix.control.mood).toMatchObject({ r: null, n: 2 });
    expect(i30.correlations.matrix.mood.mood).toMatchObject({ r: 1, n: 4 });
    // Correlations need at least 6 paired observations before they are highlighted.
    expect(i30.correlations.highlights).toEqual([]);

    expect(i30.scatter).toHaveLength(4);
    const lucidPoint = i30.scatter.find((p: any) => p.date === today);
    expect(lucidPoint).toMatchObject({ mood: 5, control: 5, sleepHours: 8 });
    expect(i30.scatter.find((p: any) => p.date === addDaysIso(today, -2)).control).toBeNull();

    const res90 = await alice.get('/api/insights?range=90');
    const i90 = res90.json.insights;
    expect(i90.summary).toMatchObject({ count: 5, lucidCount: 2, lucidRate: 40, allTimeCount: 6 });
    expect(i90.averages.mood).toBe(3.8);
    expect(i90.trend.reduce((sum: number, b: any) => sum + b.count, 0)).toBe(5);
    expect(i90.trend.every((b: any) => /^\d{4}-\d{2}-\d{2}$/.test(b.start))).toBe(true);
    // Weekly buckets (Monday-anchored) for 90 days.
    expect(new Date(`${i90.trend[0].key}T00:00:00Z`).getUTCDay()).toBe(1);

    const res365 = await alice.get('/api/insights?range=365');
    const i365 = res365.json.insights;
    expect(i365.summary).toMatchObject({ count: 6, lucidCount: 3, lucidRate: 50, allTimeCount: 6, longestStreak: 3 });
    expect(i365.averages.mood).toBe(3.33);
    expect(i365.topTags[0]).toMatchObject({ name: 'Flying', count: 3, avgMood: 4.67 });
    expect(i365.trend.reduce((sum: number, b: any) => sum + b.count, 0)).toBe(6);
    expect(i365.trend.length).toBeGreaterThanOrEqual(12);
    expect(i365.correlations.highlights.length).toBeGreaterThan(0);
    expect(i365.correlations.highlights[0]).toMatchObject({ strength: 'strong', direction: 'positive', n: 6 });
    expect(i365.correlations.highlights.every((h: any) => h.n >= 6)).toBe(true);

    const resAll = await alice.get('/api/insights?range=all');
    const iAll = resAll.json.insights;
    expect(iAll.summary.count).toBe(6);
    expect(iAll.trend.reduce((sum: number, b: any) => sum + b.count, 0)).toBe(6);
    expect(iAll.lucid.topRealityChecks.map((c: any) => c.name).sort()).toEqual(['Hands', 'Nose pinch', 'Pinch nose']);

    // Bob's statistics contain only his own dream.
    const bobInsights = (await bob.get('/api/insights?range=30')).json.insights;
    expect(bobInsights.summary).toMatchObject({ count: 1, allTimeCount: 1, lucidCount: 1, lucidRate: 100 });
    expect(bobInsights.averages.mood).toBe(1);
    expect(bobInsights.correlations.highlights).toEqual([]);
    expect(bobInsights.scatter).toHaveLength(1);

    expect((await alice.get('/api/insights?range=7')).statusCode).toBe(400);
    expect((await alice.get('/api/insights')).json.insights.range).toBe('90');
  });
});

describe('export', () => {
  it('exports only the signed-in user’s journal as JSON and Markdown', async () => {
    const app = await appWithCleanup();
    const { agent: alice } = await setupAdmin(app);
    const { agent: bob } = await inviteAndRegister(app, alice, 'bob', 'Bob');

    const first = await createDream(alice, {
      title: 'First light',
      content: 'A **golden** morning over the bay. [A link](https://example.com)',
      types: ['vivid', 'lucid'],
      tags: ['Morning', 'Bay'],
      mood: 5,
      sleepHours: 8,
      lucidity: 5,
      control: 4,
      realityCheck: 'Hands',
      visibility: 'members',
      dreamDate: addDaysIso(todayIsoUtc(), -1),
    });
    await createDream(alice, {
      title: 'Second wind',
      content: 'A quiet walk.',
      types: ['ordinary'],
      tags: ['City'],
      mood: 3,
    });
    await createDream(bob, {
      title: 'Bob private title',
      content: 'Should never appear in Alice’s export.',
      types: ['nightmare'],
      mood: 1,
    });

    const json = await alice.get('/api/export?format=json');
    expect(json.statusCode).toBe(200);
    expect(String(json.headers['content-type'])).toContain('application/json');
    expect(String(json.headers['content-disposition'])).toMatch(/attachment; filename="dreal-export-\d{4}-\d{2}-\d{2}\.json"/);
    expect(json.headers['cache-control']).toBe('no-store');
    const payload = JSON.parse(json.body);
    expect(payload).toMatchObject({ app: 'Dreal', user: { username: 'alice', displayName: 'Alice', role: 'admin' } });
    expect(payload.dreams).toHaveLength(2);
    expect(payload.dreams.map((d: any) => d.title)).toEqual(['Second wind', 'First light']);
    expect(payload.dreams[1]).toMatchObject({
      id: first.id,
      content: 'A **golden** morning over the bay. [A link](https://example.com)',
      types: ['vivid', 'lucid'],
      lucidity: 5,
      control: 4,
      realityCheck: 'Hands',
    });
    expect(payload.tags.map((t: any) => t.name).sort()).toEqual(['Bay', 'City', 'Morning']);
    expect(json.body).not.toContain('Bob private title');
    expect(json.body).not.toContain('Should never appear');

    const markdown = await alice.get('/api/export?format=markdown');
    expect(markdown.statusCode).toBe(200);
    expect(String(markdown.headers['content-type'])).toContain('text/markdown');
    expect(String(markdown.headers['content-disposition'])).toMatch(/attachment; filename="dreal-journal-\d{4}-\d{2}-\d{2}\.md"/);
    expect(markdown.body).toContain("# Alice's dream journal");
    expect(markdown.body).toContain('## First light');
    expect(markdown.body).toContain('## Second wind');
    expect(markdown.body).toContain('A **golden** morning over the bay.');
    expect(markdown.body).toContain('**Mood:** 5/5');
    expect(markdown.body).toContain('**Lucidity:** 5/5');
    expect(markdown.body).toContain('**Tags:** Bay, Morning');
    expect(markdown.body).not.toContain('Bob private title');

    // Bob's export contains only Bob's dream.
    const bobJson = JSON.parse((await bob.get('/api/export?format=json')).body);
    expect(bobJson.dreams.map((d: any) => d.title)).toEqual(['Bob private title']);

    expect((await alice.get('/api/export?format=pdf')).statusCode).toBe(400);
    expect((await new Agent(app).get('/api/export?format=json')).statusCode).toBe(401);
    expect(json.body).not.toContain(USER_PASSWORD);
    expect(json.body).not.toContain(ADMIN_PASSWORD);
  });
});
