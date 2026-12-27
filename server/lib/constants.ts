export const APP_NAME = 'Dreal';
export const APP_VERSION = '1.1.0';

export const DREAM_TYPES = [
  'ordinary',
  'vivid',
  'lucid',
  'false_lucid',
  'recurring',
  'nightmare',
  'sleep_paralysis',
  'false_awakening',
  'surreal',
  'premonition',
] as const;

export type DreamType = (typeof DREAM_TYPES)[number];

export const REACTIONS = ['heart', 'moon', 'star', 'hug', 'eyes'] as const;
export type Reaction = (typeof REACTIONS)[number];

export const ACCENTS = ['blue', 'indigo', 'violet', 'teal', 'rose', 'amber'] as const;
export const THEME_MODES = ['dark', 'light', 'system'] as const;
export const VISIBILITIES = ['private', 'members', 'users'] as const;
export const ROLES = ['admin', 'member'] as const;

export const SESSION_COOKIE = 'dreal_session';
export const SESSION_TTL_DAYS = 30;
export const LOGIN_WINDOW_MINUTES = 15;
export const LOGIN_MAX_FAILURES_PER_USER = 8;
export const LOGIN_MAX_FAILURES_PER_IP = 40;

export const LIMITS = {
  title: 160,
  content: 50_000,
  tagsPerDream: 12,
  tagLength: 24,
  commentLength: 2_000,
  realityCheckLength: 80,
} as const;
