import type { DreamType, Reaction } from './constants.js';
import { DREAM_TYPES, ACCENTS, THEME_MODES, VISIBILITIES } from './constants.js';
import type { DrealDb } from '../db.js';

export type { DreamType, Reaction };

export type Role = 'admin' | 'member';
export type ThemeMode = (typeof THEME_MODES)[number];
export type Accent = (typeof ACCENTS)[number];
export type Visibility = (typeof VISIBILITIES)[number];

export interface UserRow {
  id: string;
  username: string;
  display_name: string;
  email: string | null;
  password_hash: string;
  role: Role;
  disabled: number;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

export interface PreferencesRow {
  user_id: string;
  theme_mode: ThemeMode;
  accent: Accent;
  default_visibility: Visibility;
  default_share_ids: string;
  updated_at: string;
}

export interface PreferencesDto {
  themeMode: ThemeMode;
  accent: Accent;
  defaultVisibility: Visibility;
  defaultShareIds: string[];
}

export interface UserDto {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  role: Role;
  createdAt: string;
  preferences: PreferencesDto;
}

export interface AuthContext {
  user: UserRow;
  preferences: PreferencesRow;
  sessionId: string;
  csrfToken: string;
}

export interface DreamRow {
  id: string;
  user_id: string;
  title: string;
  content: string;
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
}

export interface DreamRowWithPreview extends DreamRow {
  owner_id: string;
  owner_username: string;
  owner_display_name: string;
  comment_count?: number;
  reaction_count?: number;
}

export interface OwnerDto {
  id: string;
  username: string;
  displayName: string;
}

export interface TagDto {
  id?: string;
  name: string;
  count?: number;
}

export interface SocialDto {
  reactionCounts: Partial<Record<Reaction, number>>;
  reactionTotal: number;
  myReaction: Reaction | null;
  commentCount: number;
}

export interface DreamListItemDto {
  id: string;
  title: string;
  excerpt: string;
  wordCount: number;
  dreamDate: string;
  dreamTime: string | null;
  types: DreamType[];
  mood: number;
  sleepQuality: number;
  clarity: number;
  realism: number;
  awareness: number;
  recall: number;
  sleepHours: number | null;
  lucidity: number | null;
  control: number | null;
  realityCheck: string | null;
  favorite: boolean;
  visibility: Visibility;
  allowComments: boolean;
  tags: TagDto[];
  createdAt: string;
  updatedAt: string;
  owner: OwnerDto;
  isOwner: boolean;
  commentCount: number;
  reactionCount: number;
}

export interface DreamDetailDto extends Omit<DreamListItemDto, 'excerpt'> {
  content: string;
  shares: OwnerDto[];
  social: SocialDto;
  permissions: {
    canEdit: boolean;
    canDelete: boolean;
    canComment: boolean;
    canReact: boolean;
  };
}

export function parseJsonStringArray(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

export function serializePreferences(row: PreferencesRow): PreferencesDto {
  return {
    themeMode: row.theme_mode,
    accent: row.accent,
    defaultVisibility: row.default_visibility,
    defaultShareIds: parseJsonStringArray(row.default_share_ids),
  };
}

export function serializeUser(row: UserRow, prefs: PreferencesRow): UserDto {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
    preferences: serializePreferences(prefs),
  };
}

const DEFAULT_PREFERENCES: Omit<PreferencesRow, 'user_id' | 'updated_at'> = {
  theme_mode: 'dark',
  accent: 'blue',
  default_visibility: 'private',
  default_share_ids: '[]',
};

export function getPreferences(db: DrealDb, userId: string): PreferencesRow {
  const existing = db.get<PreferencesRow>('SELECT * FROM user_preferences WHERE user_id = ?', userId);
  if (existing) return existing;
  const now = new Date().toISOString();
  db.run(
    `INSERT INTO user_preferences (user_id, theme_mode, accent, default_visibility, default_share_ids, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO NOTHING`,
    userId,
    DEFAULT_PREFERENCES.theme_mode,
    DEFAULT_PREFERENCES.accent,
    DEFAULT_PREFERENCES.default_visibility,
    DEFAULT_PREFERENCES.default_share_ids,
    now,
  );
  return {
    user_id: userId,
    ...DEFAULT_PREFERENCES,
    updated_at: now,
  };
}

export function canonicalTypes(types: Iterable<string>): DreamType[] {
  const set = new Set(types);
  return DREAM_TYPES.filter((type) => set.has(type));
}

export function stripMarkdown(markdown: string): string {
  let text = markdown;
  text = text.replace(/```[\s\S]*?```/g, ' ');
  text = text.replace(/~~~[\s\S]*?~~~/g, ' ');
  text = text.replace(/`([^`]*)`/g, '$1');
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '');
  text = text.replace(/^\s{0,3}>\s?/gm, '');
  text = text.replace(/^\s*([-*+]|\d+[.)])\s+/gm, '');
  text = text.replace(/^\s*([-*_]\s*){3,}$/gm, ' ');
  text = text.replace(/(\*\*|__|~~|\*|_)/g, '');
  return text.replace(/\s+/g, ' ').trim();
}

export function makeExcerpt(markdown: string, maxLength = 220): string {
  const text = stripMarkdown(markdown);
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

export function countWords(content: string): number {
  const trimmed = content.trim();
  if (!trimmed) return 0;
  const words = trimmed.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu);
  return words ? words.length : 0;
}
