import { afterEach, describe, expect, it } from 'vitest';
import {
  ADMIN_PASSWORD,
  Agent,
  USER_PASSWORD,
  dreamPayload,
  inviteAndRegister,
  loginAgent,
  makeApp,
  makeTempDb,
  openDbForInspection,
  setupAdmin,
} from './helpers.js';

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    if (cleanup) await cleanup();
  }
});

async function appWithCleanup(dbPath = ':memory:', options: { cookieSecure?: 'never' | 'always' | 'auto' } = {}) {
  const app = await makeApp(dbPath, options);
  cleanups.push(() => app.close());
  return app;
}

describe('first-run setup', () => {
  it('creates the first admin securely and locks setup afterwards', async () => {
    const db = makeTempDb();
    cleanups.push(db.cleanup);
    const app = await appWithCleanup(db.path);

    const metaBefore = await app.inject({ method: 'GET', url: '/api/meta' });
    expect(metaBefore.statusCode).toBe(200);
    expect(metaBefore.json()).toMatchObject({
      name: 'Dreal',
      initialized: false,
      multiUser: false,
      registration: 'invite-only',
    });

    const unauth = await app.inject({ method: 'GET', url: '/api/dreams' });
    expect(unauth.statusCode).toBe(401);

    const weak = await new Agent(app).post('/api/auth/setup', {
      username: 'alice',
      displayName: 'Alice',
      password: 'short',
    });
    expect(weak.statusCode).toBe(400);
    expect(weak.json.error.fieldErrors.password).toBeTruthy();

    const weakClasses = await new Agent(app).post('/api/auth/setup', {
      username: 'alice',
      displayName: 'Alice',
      password: 'alllowercase',
    });
    expect(weakClasses.statusCode).toBe(400);

    const agent = new Agent(app);
    const setup = await agent.post('/api/auth/setup', {
      username: 'Alice',
      displayName: 'Alice',
      password: ADMIN_PASSWORD,
    });
    expect(setup.statusCode).toBe(201);
    expect(setup.json.user).toMatchObject({
      username: 'alice',
      displayName: 'Alice',
      role: 'admin',
      preferences: { themeMode: 'dark', accent: 'blue', defaultVisibility: 'private', defaultShareIds: [] },
    });
    expect(setup.json.csrfToken).toMatch(/^[A-Za-z0-9_-]{30,}$/);
    const cookieHeader = setup.setCookies.join('; ');
    expect(cookieHeader).toContain('dreal_session=');
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('SameSite=Lax');
    expect(cookieHeader).toContain('Path=/');
    expect(cookieHeader).toContain('Max-Age=2592000');
    expect(cookieHeader).not.toContain('Secure');
    expect(JSON.stringify(setup.json)).not.toContain(ADMIN_PASSWORD);
    expect(JSON.stringify(setup.json)).not.toContain('password_hash');

    const metaAfter = await app.inject({ method: 'GET', url: '/api/meta' });
    expect(metaAfter.json()).toMatchObject({ initialized: true, multiUser: false });

    const second = await new Agent(app).post('/api/auth/setup', {
      username: 'mallory',
      displayName: 'Mallory',
      password: ADMIN_PASSWORD,
    });
    expect(second.statusCode).toBe(409);
    expect(second.json.error.code).toBe('ALREADY_INITIALIZED');

    const inspector = openDbForInspection(db.path);
    try {
      const user = inspector.get<{ password_hash: string; role: string }>(
        'SELECT password_hash, role FROM users WHERE username = ?',
        'alice',
      );
      expect(user?.role).toBe('admin');
      expect(user?.password_hash.startsWith('scrypt$65536$8$1$')).toBe(true);
      expect(user?.password_hash).not.toContain(ADMIN_PASSWORD);
      expect(user?.password_hash.split('$')).toHaveLength(6);

      const session = inspector.get<{ token_hash: string }>('SELECT token_hash FROM sessions');
      const token = /dreal_session=([^;]+)/.exec(cookieHeader)?.[1] ?? '';
      expect(session?.token_hash).toBeTruthy();
      expect(session?.token_hash).not.toBe(token);
      expect(session?.token_hash).toMatch(/^[a-f0-9]{64}$/);

      const prefs = inspector.get<{ theme_mode: string; accent: string }>(
        'SELECT theme_mode, accent FROM user_preferences',
      );
      expect(prefs).toMatchObject({ theme_mode: 'dark', accent: 'blue' });
    } finally {
      inspector.close();
    }
  });

  it('marks cookies Secure when TLS is enforced', async () => {
    const app = await appWithCleanup(':memory:', { cookieSecure: 'always' });
    const setup = await new Agent(app).post('/api/auth/setup', {
      username: 'alice',
      displayName: 'Alice',
      password: ADMIN_PASSWORD,
    });
    expect(setup.statusCode).toBe(201);
    expect(setup.setCookies.join('; ')).toContain('Secure');
  });
});

describe('login protection', () => {
  it('returns generic errors and throttles brute-force attempts', async () => {
    const app = await appWithCleanup();
    await setupAdmin(app);

    const attacker = new Agent(app);
    const unknown = await attacker.post('/api/auth/login', {
      username: 'nobody',
      password: 'Wrong-Pass-99!',
    });
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json.error).toEqual({ code: 'INVALID_CREDENTIALS', message: 'Invalid username or password.' });

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const failed = await attacker.post('/api/auth/login', { username: 'alice', password: 'Wrong-Pass-99!' });
      expect(failed.statusCode).toBe(401);
      expect(failed.json.error.message).toBe('Invalid username or password.');
      expect(failed.setCookies.join('; ')).not.toContain('dreal_session=');
    }

    const blocked = await new Agent(app).post('/api/auth/login', {
      username: 'alice',
      password: ADMIN_PASSWORD,
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(String(blocked.headers['retry-after'])).toBe('900');
    expect(blocked.setCookies.join('; ')).not.toContain('dreal_session=');
  });

  it('logs in with valid credentials and returns a fresh CSRF token', async () => {
    const app = await appWithCleanup();
    await setupAdmin(app);

    const agent = await loginAgent(app, 'alice', ADMIN_PASSWORD);
    expect(agent.cookie).toContain('dreal_session=');
    expect(agent.csrf.length).toBeGreaterThan(20);

    const me = await agent.get('/api/auth/me');
    expect(me.statusCode).toBe(200);
    expect(me.json.user.username).toBe('alice');
    expect(me.json.csrfToken).toBe(agent.csrf);

    const bad = await new Agent(app).post('/api/auth/login', { username: 'alice', password: 'Not-The-Password-1!' });
    expect(bad.statusCode).toBe(401);
    expect(bad.json.error.message).toBe('Invalid username or password.');
  });
});

describe('CSRF and origin protection', () => {
  it('rejects authenticated mutations without a matching CSRF token or from another origin', async () => {
    const app = await appWithCleanup();
    const { agent } = await setupAdmin(app);

    const noToken = await agent.request('POST', '/api/dreams', dreamPayload(), { csrf: false });
    expect(noToken.statusCode).toBe(403);
    expect(noToken.json.error.code).toBe('CSRF_FAILED');

    const wrongToken = await agent.request('POST', '/api/dreams', dreamPayload(), {
      csrf: false,
      headers: { 'x-csrf-token': 'definitely-not-the-token' },
    });
    expect(wrongToken.statusCode).toBe(403);

    const wrongOrigin = await agent.request('POST', '/api/dreams', dreamPayload(), {
      headers: { origin: 'https://evil.example' },
    });
    expect(wrongOrigin.statusCode).toBe(403);
    expect(wrongOrigin.json.error.code).toBe('ORIGIN_NOT_ALLOWED');

    // Valid token + matching origin (host header matches) is accepted.
    const valid = await agent.request('POST', '/api/dreams', dreamPayload(), {
      headers: { host: 'dreal.local', origin: 'http://dreal.local' },
    });
    expect(valid.statusCode).toBe(201);

    // Safe methods do not require a CSRF token.
    const get = await agent.request('GET', '/api/dreams', undefined, { csrf: false });
    expect(get.statusCode).toBe(200);

    // Invalid JSON is rejected cleanly.
    const invalidJson = await agent.request('POST', '/api/dreams', undefined, {
      csrf: true,
      rawBody: '{"title":',
    });
    expect(invalidJson.statusCode).toBe(400);
    expect(invalidJson.json.error.message).toContain('JSON');
  });
});

describe('sessions and password changes', () => {
  it('revokes other sessions and rotates the current token on password change', async () => {
    const app = await appWithCleanup();
    const { agent: first } = await setupAdmin(app);
    const second = await loginAgent(app, 'alice', ADMIN_PASSWORD);
    const oldToken = first.cookie;

    const wrongCurrent = await first.post('/api/auth/password', {
      currentPassword: 'Wrong-Password-1!',
      newPassword: 'New-Cedar-Moon-99!',
    });
    expect(wrongCurrent.statusCode).toBe(400);
    expect(wrongCurrent.json.error.code).toBe('INVALID_CURRENT_PASSWORD');

    const same = await first.post('/api/auth/password', {
      currentPassword: ADMIN_PASSWORD,
      newPassword: ADMIN_PASSWORD,
    });
    expect(same.statusCode).toBe(400);

    const weak = await first.post('/api/auth/password', {
      currentPassword: ADMIN_PASSWORD,
      newPassword: 'alice-is-my-password',
    });
    expect(weak.statusCode).toBe(400);

    const oldCsrf = first.csrf;
    const changed = await first.post('/api/auth/password', {
      currentPassword: ADMIN_PASSWORD,
      newPassword: 'New-Cedar-Moon-99!',
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json.csrfToken).not.toBe(oldCsrf);
    expect(first.cookie).not.toBe(oldToken);

    const secondMe = await second.get('/api/auth/me');
    expect(secondMe.statusCode).toBe(401);

    const firstMe = await first.get('/api/auth/me');
    expect(firstMe.statusCode).toBe(200);
    expect(firstMe.json.csrfToken).toBe(first.csrf);

    const oldLogin = await new Agent(app).post('/api/auth/login', {
      username: 'alice',
      password: ADMIN_PASSWORD,
    });
    expect(oldLogin.statusCode).toBe(401);

    const newLogin = await loginAgent(app, 'alice', 'New-Cedar-Moon-99!');
    const sessions = await newLogin.get('/api/auth/sessions');
    expect(sessions.statusCode).toBe(200);
    expect(sessions.json.sessions.length).toBe(2);
    expect(sessions.json.sessions.filter((session: any) => session.current).length).toBe(1);
    expect(sessions.json.sessions[0].current).toBe(true);

    // Revoke the other session (the original one) from the new login.
    const other = sessions.json.sessions.find((session: any) => !session.current);
    const revoke = await newLogin.delete(`/api/auth/sessions/${other.id}`);
    expect(revoke.statusCode).toBe(200);
    expect((await first.get('/api/auth/me')).statusCode).toBe(401);

    const revokeOthers = await newLogin.delete('/api/auth/sessions');
    expect(revokeOthers.statusCode).toBe(200);
    expect((await newLogin.get('/api/auth/me')).statusCode).toBe(200);
  });

  it('logs out by deleting the session and clearing the cookie', async () => {
    const app = await appWithCleanup();
    const { agent } = await setupAdmin(app);
    const savedCookie = agent.cookie;
    const logout = await agent.post('/api/auth/logout');
    expect(logout.statusCode).toBe(200);
    expect(agent.cookie).toBe('');

    const reused = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: savedCookie } });
    expect(reused.statusCode).toBe(401);
  });
});

describe('invitations', () => {
  it('allows single-use invite registration and rejects expired invites', async () => {
    const db = makeTempDb();
    cleanups.push(db.cleanup);
    const app = await appWithCleanup(db.path);
    const { agent: admin, user: adminUser } = await setupAdmin(app);

    const inviteRes = await admin.post('/api/admin/invites', { role: 'member', expiresInDays: 7 });
    expect(inviteRes.statusCode).toBe(201);
    expect(inviteRes.json.token.length).toBeGreaterThan(30);
    expect(inviteRes.json.path).toBe(`/join?token=${inviteRes.json.token}`);
    expect(inviteRes.json.invite).toMatchObject({ role: 'member', status: 'active', usedBy: null });
    const token = inviteRes.json.token;

    // The raw invite token must not be stored in the database.
    const inspector = openDbForInspection(db.path);
    try {
      const row = inspector.get<{ token_hash: string }>('SELECT token_hash FROM invites');
      expect(row?.token_hash).not.toBe(token);
      expect(row?.token_hash).toMatch(/^[a-f0-9]{64}$/);
    } finally {
      inspector.close();
    }

    await inviteAndRegisterPlaceholder();

    async function inviteAndRegisterPlaceholder() {
      // First consume the invite generated above.
      const bob = new Agent(app);
      const weak = await bob.post('/api/auth/register', {
        token,
        username: 'bob',
        displayName: 'Bob',
        password: 'weak',
      });
      expect(weak.statusCode).toBe(400);
      // A failed validation must not burn the invitation.
      const registered = await bob.post('/api/auth/register', {
        token,
        username: 'bob',
        displayName: 'Bob',
        password: USER_PASSWORD,
      });
      expect(registered.statusCode).toBe(201);
      expect(registered.json.user).toMatchObject({ username: 'bob', role: 'member' });
      expect(bob.cookie).toContain('dreal_session=');

      // Reusing the same invite fails.
      const replay = await new Agent(app).post('/api/auth/register', {
        token,
        username: 'bob2',
        displayName: 'Bob Two',
        password: USER_PASSWORD,
      });
      expect(replay.statusCode).toBe(400);
      expect(replay.json.error.code).toBe('INVITE_INVALID');

      // Members cannot create invitations.
      const forbiddenInvite = await bob.post('/api/admin/invites', { role: 'member', expiresInDays: 7 });
      expect(forbiddenInvite.statusCode).toBe(403);

      // Duplicate usernames are rejected with a valid invite, without consuming it.
      const secondInvite = await admin.post('/api/admin/invites', { role: 'member', expiresInDays: 7 });
      const duplicate = await new Agent(app).post('/api/auth/register', {
        token: secondInvite.json.token,
        username: 'bob',
        displayName: 'Bobby',
        password: USER_PASSWORD,
      });
      expect(duplicate.statusCode).toBe(400);
      expect(duplicate.json.error.fieldErrors.username).toContain('taken');
    }

    // Expire an invitation directly in the database and try to use it.
    const expiring = await admin.post('/api/admin/invites', { role: 'member', expiresInDays: 1 });
    const inspector2 = openDbForInspection(db.path);
    try {
      inspector2.run(
        'UPDATE invites SET expires_at = ? WHERE id = ?',
        '2000-01-01T00:00:00.000Z',
        expiring.json.invite.id,
      );
    } finally {
      inspector2.close();
    }
    const expired = await new Agent(app).post('/api/auth/register', {
      token: expiring.json.token,
      username: 'carol',
      displayName: 'Carol',
      password: USER_PASSWORD,
    });
    expect(expired.statusCode).toBe(400);
    expect(expired.json.error.code).toBe('INVITE_INVALID');

    const invites = await admin.get('/api/admin/invites');
    expect(invites.statusCode).toBe(200);
    const statusById = Object.fromEntries(invites.json.invites.map((i: any) => [i.id, i.status]));
    expect(statusById[inviteRes.json.invite.id]).toBe('used');
    expect(statusById[expiring.json.invite.id]).toBe('expired');

    // Revoke an unused active invitation.
    const third = await admin.post('/api/admin/invites', { role: 'admin', expiresInDays: 7 });
    const revoke = await admin.delete(`/api/admin/invites/${third.json.invite.id}`);
    expect(revoke.statusCode).toBe(200);
    expect((await admin.delete(`/api/admin/invites/${inviteRes.json.invite.id}`)).statusCode).toBe(400);

    // Admin-role invitation grants admin access.
    const fourth = await admin.post('/api/admin/invites', { role: 'admin', expiresInDays: 7 });
    const carolAgent = new Agent(app);
    const carolRes = await carolAgent.post('/api/auth/register', {
      token: fourth.json.token,
      username: 'carol',
      displayName: 'Carol',
      password: USER_PASSWORD,
    });
    expect(carolRes.statusCode).toBe(201);
    expect(carolRes.json.user.role).toBe('admin');
    expect((await carolAgent.get('/api/admin/users')).statusCode).toBe(200);
    expect(adminUser.id).toBeTruthy();
  });
});

describe('profile, preferences and account', () => {
  it('updates profile and preferences with validation', async () => {
    const app = await appWithCleanup();
    const { agent: admin } = await setupAdmin(app);
    const { user: bob } = await inviteAndRegister(app, admin, 'bob', 'Bob');

    const profile = await admin.patch('/api/auth/profile', { displayName: 'Alice Liddell', email: 'Alice@Example.com' });
    expect(profile.statusCode).toBe(200);
    expect(profile.json.user).toMatchObject({ displayName: 'Alice Liddell', email: 'alice@example.com' });

    const badEmail = await admin.patch('/api/auth/profile', { email: 'not-an-email' });
    expect(badEmail.statusCode).toBe(400);

    const emptyProfile = await admin.patch('/api/auth/profile', {});
    expect(emptyProfile.statusCode).toBe(400);

    const prefs = await admin.patch('/api/me/preferences', {
      themeMode: 'light',
      accent: 'violet',
      defaultVisibility: 'users',
      defaultShareIds: [bob.id],
    });
    expect(prefs.statusCode).toBe(200);
    expect(prefs.json.user.preferences).toEqual({
      themeMode: 'light',
      accent: 'violet',
      defaultVisibility: 'users',
      defaultShareIds: [bob.id],
    });

    const invalidPrefs = await admin.patch('/api/me/preferences', {
      defaultVisibility: 'users',
      defaultShareIds: ['00000000-0000-0000-0000-000000000000'],
    });
    expect(invalidPrefs.statusCode).toBe(400);

    const invalidAccent = await admin.patch('/api/me/preferences', { accent: 'neon' });
    expect(invalidAccent.statusCode).toBe(400);

    const clear = await admin.patch('/api/me/preferences', { defaultVisibility: 'private' });
    expect(clear.statusCode).toBe(200);
    expect(clear.json.user.preferences.defaultVisibility).toBe('private');
    expect(clear.json.user.preferences.defaultShareIds).toEqual([]);

    const me = await admin.get('/api/auth/me');
    expect(me.json.user.preferences).toMatchObject({ themeMode: 'light', accent: 'violet' });

    const directory = await admin.get('/api/users/directory');
    expect(directory.statusCode).toBe(200);
    expect(directory.json.users).toEqual([{ id: bob.id, username: 'bob', displayName: 'Bob' }]);
  });

  it('protects the last admin and lets other accounts delete themselves', async () => {
    const app = await appWithCleanup();
    const { agent: alice } = await setupAdmin(app);

    const wrong = await alice.delete('/api/auth/account', { password: 'Wrong-Password-1!' });
    expect(wrong.statusCode).toBe(400);
    const lastAdmin = await alice.delete('/api/auth/account', { password: ADMIN_PASSWORD });
    expect(lastAdmin.statusCode).toBe(409);
    expect(lastAdmin.json.error.code).toBe('LAST_ADMIN');

    const { agent: bob } = await inviteAndRegister(app, alice, 'bob', 'Bob');
    const bobDelete = await bob.delete('/api/auth/account', { password: USER_PASSWORD });
    expect(bobDelete.statusCode).toBe(200);
    expect(bob.cookie).toBe('');
    expect((await bob.get('/api/auth/me')).statusCode).toBe(401);

    await inviteAndRegister(app, alice, 'carol', 'Carol', USER_PASSWORD, 'admin');
    const aliceDelete = await alice.delete('/api/auth/account', { password: ADMIN_PASSWORD });
    expect(aliceDelete.statusCode).toBe(200);
    expect((await alice.get('/api/auth/me')).statusCode).toBe(401);
  });
});

describe('security headers', () => {
  it('sets a strict CSP, nosniff and no-store on API responses', async () => {
    const app = await appWithCleanup();
    const { agent } = await setupAdmin(app);

    const health = await app.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
    expect(health.headers['x-powered-by']).toBeUndefined();
    expect(String(health.headers['content-security-policy'])).toContain("default-src 'self'");
    expect(String(health.headers['content-security-policy'])).toContain("object-src 'none'");
    expect(String(health.headers['content-security-policy'])).toContain("frame-ancestors 'none'");
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['cache-control']).toBe('no-store');

    const authed = await agent.get('/api/dreams');
    expect(authed.headers['cache-control']).toBe('no-store');
    expect(authed.headers['referrer-policy']).toBeTruthy();
  });
});
