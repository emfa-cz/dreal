export type CookieSecureMode = 'auto' | 'always' | 'never';

export interface AppConfig {
  port: number;
  host: string;
  dbPath: string;
  nodeEnv: string;
  trustProxy: boolean;
  cookieSecure: CookieSecureMode;
  appOrigin: string | null;
  clientDir: string | null;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function parseCookieSecure(value: string | undefined): CookieSecureMode {
  if (!value) return 'auto';
  const normalized = value.toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return 'always';
  if (['0', 'false', 'no', 'off'].includes(normalized)) return 'never';
  return 'auto';
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const port = Number(env.PORT ?? 3000);
  const appOrigin = env.APP_ORIGIN?.trim().replace(/\/+$/, '') || null;

  return {
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : 3000,
    host: env.HOST?.trim() || '0.0.0.0',
    dbPath: env.DB_PATH?.trim() || 'data/dreal.db',
    nodeEnv: env.NODE_ENV?.trim() || 'development',
    trustProxy: parseBoolean(env.TRUST_PROXY, false),
    cookieSecure: parseCookieSecure(env.COOKIE_SECURE),
    appOrigin,
    clientDir: env.CLIENT_DIR?.trim() || null,
  };
}
