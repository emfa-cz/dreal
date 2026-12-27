import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../server/app.js';
import type { AppConfig } from '../server/config.js';

const INDEX_HTML = '<!doctype html><html><body><div id="root"></div></body></html>';

function baseConfig(clientDir: string): AppConfig {
  return {
    port: 0,
    host: '127.0.0.1',
    dbPath: ':memory:',
    nodeEnv: 'test',
    trustProxy: false,
    cookieSecure: 'never',
    appOrigin: null,
    clientDir,
  };
}

describe('static frontend + SPA fallback', () => {
  let dir: string;
  let app: FastifyInstance;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'dreal-static-'));
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), INDEX_HTML);
    writeFileSync(join(dir, 'assets', 'app-abc123.js'), 'export const value = 1;\n');
    app = await buildApp({ config: baseConfig(dir), logger: false });
  });

  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('serves a built asset with a JavaScript content type', async () => {
    const response = await app.inject({ method: 'GET', url: '/assets/app-abc123.js' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('javascript');
    expect(response.body).toContain('export const value = 1;');
  });

  it('picks up assets written after boot without a restart', async () => {
    writeFileSync(join(dir, 'assets', 'app-def456.js'), 'export const value = 2;\n');
    const response = await app.inject({ method: 'GET', url: '/assets/app-def456.js' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('javascript');
  });

  it('serves index.html for client-side routes', async () => {
    const response = await app.inject({ method: 'GET', url: '/journal/8c5e2a6f' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('id="root"');
  });

  it('serves index.html for the root path', async () => {
    const response = await app.inject({ method: 'GET', url: '/' });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('id="root"');
  });

  it('keeps unknown API routes as JSON 404s', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/not-a-real-endpoint' });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json().error.code).toBe('NOT_FOUND');
  });

  it('returns a plain 404 for unknown non-GET routes', async () => {
    const response = await app.inject({ method: 'POST', url: '/whatever' });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('text/plain');
  });
});
