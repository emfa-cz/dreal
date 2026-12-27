export type DreamType =
  | 'ordinary'
  | 'vivid'
  | 'lucid'
  | 'recurring'
  | 'nightmare'
  | 'sleep_paralysis'
  | 'false_awakening'
  | 'surreal'
  | 'premonition';

export type Reaction = 'heart' | 'moon' | 'star' | 'hug' | 'eyes';
export type ThemeMode = 'dark' | 'light' | 'system';
export type Accent = 'blue' | 'indigo' | 'violet' | 'teal' | 'rose' | 'amber';
export type Visibility = 'private' | 'members' | 'users';
export type Role = 'admin' | 'member';
export type DreamSort = 'new' | 'old' | 'title' | 'mood' | 'clarity';
export type InsightRange = '30' | '90' | '180' | '365' | 'all';
export type CorrelationMetric =
  | 'mood'
  | 'sleepQuality'
  | 'clarity'
  | 'realism'
  | 'awareness'
  | 'recall'
  | 'sleepHours'
  | 'control';

export interface Preferences {
  themeMode: ThemeMode;
  accent: Accent;
  defaultVisibility: Visibility;
  defaultShareIds: string[];
}

export interface User {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  role: Role;
  createdAt: string;
  preferences: Preferences;
}

export interface AuthResponse {
  user: User;
  csrfToken: string;
}

export interface DirectoryUser {
  id: string;
  username: string;
  displayName: string;
}

export interface Tag {
  id?: string;
  name: string;
  count?: number;
}

export interface Social {
  reactionCounts: Partial<Record<Reaction, number>>;
  reactionTotal: number;
  myReaction: Reaction | null;
  commentCount: number;
}

export interface DreamPermissions {
  canEdit: boolean;
  canDelete: boolean;
  canComment: boolean;
  canReact: boolean;
}

export interface DreamBase {
  id: string;
  title: string;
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
  tags: Tag[];
  createdAt: string;
  updatedAt: string;
  owner: DirectoryUser;
  isOwner: boolean;
  commentCount: number;
  reactionCount: number;
}

export interface DreamListItem extends DreamBase {
  excerpt: string;
}

export interface DreamDetail extends DreamBase {
  content: string;
  shares: DirectoryUser[];
  social: Social;
  permissions: DreamPermissions;
}

export interface DreamListResponse {
  items: DreamListItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export type SharedListResponse = DreamListResponse;

export interface DreamPayload {
  title: string;
  content: string;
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
  tags: string[];
  favorite?: boolean;
  visibility: Visibility;
  sharedWithUserIds: string[];
  allowComments: boolean;
}

export interface DreamSharesPayload {
  visibility: Visibility;
  sharedWithUserIds: string[];
  allowComments: boolean;
}

export interface Comment {
  id: string;
  body: string;
  createdAt: string;
  author: DirectoryUser;
  canDelete: boolean;
}

export interface TrendPoint {
  key: string;
  start: string;
  count: number;
  lucidCount: number;
  avgMood: number | null;
  avgSleepQuality: number | null;
  avgClarity: number | null;
  avgRecall: number | null;
  avgSleepHours: number | null;
}

export interface CorrelationCell {
  r: number | null;
  n: number;
}

export interface CorrelationHighlight {
  a: CorrelationMetric;
  b: CorrelationMetric;
  r: number;
  n: number;
  strength: 'strong' | 'moderate' | 'weak';
  direction: 'positive' | 'negative';
}

export interface ScatterPoint {
  date: string;
  mood: number;
  sleepQuality: number;
  clarity: number;
  realism: number;
  awareness: number;
  recall: number;
  sleepHours: number | null;
  control: number | null;
}

export interface Insights {
  range: InsightRange;
  from: string | null;
  to: string;
  summary: {
    count: number;
    allTimeCount: number;
    lucidCount: number;
    lucidRate: number;
    activeDays: number;
    favoriteCount: number;
    totalWords: number;
    avgWordsPerDream: number;
    currentStreak: number;
    longestStreak: number;
  };
  averages: {
    mood: number | null;
    sleepQuality: number | null;
    clarity: number | null;
    realism: number | null;
    awareness: number | null;
    recall: number | null;
    sleepHours: number | null;
    lucidity: number | null;
    control: number | null;
  };
  trend: TrendPoint[];
  typeDistribution: Array<{ type: DreamType; count: number }>;
  moodDistribution: number[];
  sleepQualityDistribution: number[];
  recallDistribution: number[];
  weekdayDistribution: Array<{
    weekday: number;
    count: number;
    lucidCount: number;
    avgMood: number | null;
  }>;
  topTags: Array<{ name: string; count: number; avgMood: number }>;
  heatmap: Array<{ date: string; count: number }>;
  lucid: {
    count: number;
    rate: number;
    avgLucidity: number | null;
    avgControl: number | null;
    avgAwareness: number | null;
    topRealityChecks: Array<{ name: string; count: number }>;
  };
  realityChecks: Array<{ name: string; count: number }>;
  correlations: {
    metrics: CorrelationMetric[];
    matrix: Record<string, Record<string, CorrelationCell>>;
    highlights: CorrelationHighlight[];
  };
  scatter: ScatterPoint[];
}

export interface SessionInfo {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
  current: boolean;
}

export interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  role: Role;
  disabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  dreamCount: number;
}

export interface Invite {
  id: string;
  role: Role;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  status: 'active' | 'used' | 'expired';
  createdBy: string | null;
  usedBy: { displayName: string; username: string } | null;
}

export interface Meta {
  name: string;
  version: string;
  initialized: boolean;
  registration: string;
}
