import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, HTTPMethods } from 'fastify';
import { buildApp } from '../server/app.js';
import type { AppConfig } from '../server/config.js';
import { DrealDb } from '../server/db.js';
import { todayIsoUtc } from '../server/lib/dates.js';

export const ADMIN_PASSWORD = 'Cedar-Moon-42!';
export const USER_PASSWORD = 'Willow-Star-84!';

export interface TestAgentOptions {
  cookieSecure?: AppConfig['cookieSecure'];
}

export async function makeApp(dbPath = ':memory:', options: TestAgentOptions = {}): Promise<FastifyInstance> {
  const config: AppConfig = {
    port: 0,
    host: '127.0.0.1',
    dbPath,
    nodeEnv: 'test',
    trustProxy: false,
    cookieSecure: options.cookieSecure ?? 'never',
    appOrigin: null,
    clientDir: null,
  };
  return buildApp({ config, logger: false });
}

export function makeTempDb(): { path: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'dreal-test-'));
  return {
    path: join(dir, 'dreal.db'),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

export interface AgentResult {
  statusCode: number;
  headers: Record<string, string | string[] | number | undefined>;
  body: string;
  json: any;
  setCookies: string[];
}

export class Agent {
  cookie = '';
  csrf = '';

  constructor(readonly app: FastifyInstance) {}

  async request(
    method: HTTPMethods,
    url: string,
    payload?: unknown,
    options: { csrf?: boolean; headers?: Record<string, string>; rawBody?: string } = {},
  ): Promise<AgentResult> {
    const headers: Record<string, string> = {};
    if (this.cookie) headers.cookie = this.cookie;
    const upper = method.toUpperCase();
    if (options.csrf !== false && this.csrf && upper !== 'GET' && upper !== 'HEAD') {
      headers['x-csrf-token'] = this.csrf;
    }
    Object.assign(headers, options.headers ?? {});

    const response = await this.app.inject({
      method,
      url,
      headers,
      ...(payload !== undefined ? { payload: payload as object } : {}),
      ...(options.rawBody !== undefined ? { payload: options.rawBody, headers: { ...headers, 'content-type': 'application/json' } } : {}),
    });

    const rawSetCookie = response.headers['set-cookie'];
    const setCookies = Array.isArray(rawSetCookie) ? rawSetCookie : rawSetCookie ? [rawSetCookie] : [];
    for (const raw of setCookies) {
      if (raw.startsWith('dreal_session=')) {
        const value = raw.split(';')[0]?.slice('dreal_session='.length) ?? '';
        const cleared = value === '' || /expires=Thu, 01 Jan 1970/i.test(raw);
        this.cookie = cleared ? '' : `dreal_session=${value}`;
        if (cleared) this.csrf = '';
      }
    }

    let json: any = null;
    if ((response.headers['content-type'] ?? '').includes('application/json')) {
      try {
        json = response.json();
      } catch {
        json = null;
      }
    }
    if (json && typeof json.csrfToken === 'string') {
      this.csrf = json.csrfToken;
    }
    if (url === '/api/auth/logout' && response.statusCode === 200) {
      this.csrf = '';
    }

    return {
      statusCode: response.statusCode,
      headers: response.headers,
      body: response.body,
      json,
      setCookies,
    };
  }

  get(url: string) {
    return this.request('GET', url);
  }
  post(url: string, payload?: unknown) {
    return this.request('POST', url, payload ?? {});
  }
  put(url: string, payload?: unknown) {
    return this.request('PUT', url, payload ?? {});
  }
  patch(url: string, payload?: unknown) {
    return this.request('PATCH', url, payload ?? {});
  }
  delete(url: string, payload?: unknown) {
    return this.request('DELETE', url, payload);
  }
}

export async function setupAdmin(
  app: FastifyInstance,
  overrides: Partial<{ username: string; displayName: string; password: string }> = {},
): Promise<{ agent: Agent; user: any }> {
  const agent = new Agent(app);
  const result = await agent.post('/api/auth/setup', {
    username: overrides.username ?? 'alice',
    displayName: overrides.displayName ?? 'Alice',
    password: overrides.password ?? ADMIN_PASSWORD,
  });
  if (result.statusCode !== 201) {
    throw new Error(`Admin setup failed (${result.statusCode}): ${result.body}`);
  }
  return { agent, user: result.json.user };
}

export async function loginAgent(app: FastifyInstance, username: string, password: string): Promise<Agent> {
  const agent = new Agent(app);
  const result = await agent.post('/api/auth/login', { username, password });
  if (result.statusCode !== 200) {
    throw new Error(`Login failed (${result.statusCode}): ${result.body}`);
  }
  return agent;
}

export async function inviteAndRegister(
  app: FastifyInstance,
  admin: Agent,
  username: string,
  displayName: string,
  password = USER_PASSWORD,
  role: 'member' | 'admin' = 'member',
): Promise<{ agent: Agent; user: any; invite: any }> {
  const inviteRes = await admin.post('/api/admin/invites', { role, expiresInDays: 7 });
  if (inviteRes.statusCode !== 201) {
    throw new Error(`Invite failed (${inviteRes.statusCode}): ${inviteRes.body}`);
  }
  const agent = new Agent(app);
  const registerRes = await agent.post('/api/auth/register', {
    token: inviteRes.json.token,
    username,
    displayName,
    password,
  });
  if (registerRes.statusCode !== 201) {
    throw new Error(`Register failed (${registerRes.statusCode}): ${registerRes.body}`);
  }
  return { agent, user: registerRes.json.user, invite: inviteRes.json.invite };
}

export function dreamPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'A quiet harbor',
    content: 'I walked along a quiet harbor as lanterns swayed in the wind.',
    dreamDate: todayIsoUtc(),
    dreamTime: '06:30',
    types: ['ordinary'],
    mood: 3,
    sleepQuality: 3,
    clarity: 3,
    realism: 3,
    awareness: 2,
    recall: 3,
    sleepHours: 7,
    lucidity: null,
    control: null,
    realityCheck: null,
    tags: [],
    favorite: false,
    visibility: 'private',
    sharedWithUserIds: [],
    allowComments: true,
    ...overrides,
  };
}

export async function createDream(agent: Agent, overrides: Record<string, unknown> = {}): Promise<any> {
  const result = await agent.post('/api/dreams', dreamPayload(overrides));
  if (result.statusCode !== 201) {
    throw new Error(`Create dream failed (${result.statusCode}): ${result.body}`);
  }
  return result.json.dream;
}

export function openDbForInspection(path: string): DrealDb {
  return new DrealDb(path);
}
