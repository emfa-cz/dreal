import { z } from 'zod';
import {
  ACCENTS,
  DREAM_TYPES,
  LIMITS,
  REACTIONS,
  ROLES,
  THEME_MODES,
  VISIBILITIES,
} from './constants.js';
import { addDaysIso, isValidDateString, todayIsoUtc } from './dates.js';
import { AppError, type FieldErrors } from './errors.js';

export function parseInput<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;

  const fieldErrors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : '_form';
    if (!(key in fieldErrors)) {
      fieldErrors[key] = issue.message;
    }
  }
  const firstKey = Object.keys(fieldErrors)[0] ?? '_form';
  const message =
    firstKey === '_form'
      ? fieldErrors[firstKey] ?? 'Invalid request.'
      : result.error.issues[0]?.message ?? 'Please check the highlighted fields.';
  throw new AppError(400, 'VALIDATION_ERROR', message, fieldErrors);
}

const COMMON_PASSWORDS = new Set([
  'password123',
  'password1234',
  '1234567890',
  'qwertyuiop',
  'qwerty12345',
  'letmein1234',
  'iloveyou123',
  'welcome1234',
  'changeme123',
  'admin12345',
  'dreamjournal',
  'dreampassword',
  'drealpassword',
  'dreal123456',
  'sleepdreams',
  'lucid12345',
]);

export function passwordIssues(value: string, username?: string): string[] {
  const issues: string[] = [];
  if (value.length < 10) issues.push('Use at least 10 characters.');
  if (value.length > 128) issues.push('Use no more than 128 characters.');
  if (value.length >= 10) {
    const classes = [
      /[a-z]/.test(value),
      /[A-Z]/.test(value),
      /\d/.test(value),
      /[^A-Za-z0-9]/.test(value),
    ].filter(Boolean).length;
    if (value.length < 16 && classes < 3) {
      issues.push('Mix at least 3 of: lowercase, uppercase, numbers, symbols (or use 16+ characters).');
    }
    if (COMMON_PASSWORDS.has(value.toLowerCase())) {
      issues.push('That password is too common. Pick something less predictable.');
    }
    if (username && username.length >= 3 && value.toLowerCase().includes(username.toLowerCase())) {
      issues.push('Do not include your username in your password.');
    }
    if (/^(.)\1+$/.test(value)) {
      issues.push('Avoid repeating a single character.');
    }
  }
  return issues;
}

const usernameSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
  z
    .string()
    .regex(
      /^[a-z0-9][a-z0-9_.-]{2,23}$/,
      'Username must be 3–24 characters using lowercase letters, numbers, dots, dashes or underscores.',
    ),
);

const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a display name.')
  .max(50, 'Display names can be up to 50 characters.');

const emailSchema = z.preprocess(
  (value) => {
    if (typeof value !== 'string') return value ?? null;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed.toLowerCase();
  },
  z.string().email('Enter a valid email address.').max(254, 'Email is too long.').nullable(),
);

const newPasswordSchema = z
  .string()
  .min(10, 'Use at least 10 characters.')
  .max(128, 'Use no more than 128 characters.')
  .superRefine((value, ctx) => {
    const issues = passwordIssues(value);
    if (issues.length > 0) {
      ctx.addIssue({ code: 'custom', message: issues[0] ?? 'Choose a stronger password.' });
    }
  });

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Enter your username.').max(64, 'Username is too long.').toLowerCase(),
  password: z.string().min(1, 'Enter your password.').max(256, 'Password is too long.'),
});

export const setupSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  password: newPasswordSchema,
});

export const registerSchema = z.object({
  token: z.string().trim().min(20, 'This invitation link is incomplete.').max(200, 'Invalid invitation.'),
  username: usernameSchema,
  displayName: displayNameSchema,
  password: newPasswordSchema,
});

export const profileUpdateSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    email: emailSchema.optional(),
  })
  .refine((value) => value.displayName !== undefined || value.email !== undefined, {
    message: 'Nothing to update.',
  });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(256),
  newPassword: newPasswordSchema,
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Enter your password to confirm.').max(256),
});

export const preferencesUpdateSchema = z
  .object({
    themeMode: z.enum(THEME_MODES).optional(),
    accent: z.enum(ACCENTS).optional(),
    defaultVisibility: z.enum(VISIBILITIES).optional(),
    defaultShareIds: z.array(z.string().min(1).max(64)).max(100).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update.' });

const dreamDateSchema = z
  .string()
  .refine(isValidDateString, 'Enter a valid date.')
  .refine((value) => value <= addDaysIso(todayIsoUtc(), 1), 'Dream date cannot be in the future.');

const scaleSchema = (label: string) =>
  z
    .number({ error: `${label} must be a number from 1 to 5.` })
    .int(`${label} must be a whole number.`)
    .min(1, `${label} must be between 1 and 5.`)
    .max(5, `${label} must be between 1 and 5.`);

const nullableScale = (label: string) => scaleSchema(label).nullable().optional();

const nullableRealityCheck = z.preprocess(
  (value) => {
    if (typeof value !== 'string') return value ?? null;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  },
  z.string().max(LIMITS.realityCheckLength, 'Keep reality checks under 80 characters.').nullable(),
);

const dreamBaseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Give your dream a title.')
    .max(LIMITS.title, `Titles can be up to ${LIMITS.title} characters.`),
  content: z.string().max(LIMITS.content, 'This dream is too long to save (50,000 characters max).'),
  dreamDate: dreamDateSchema,
  dreamTime: z.preprocess(
    (value) => (value === '' ? null : value),
    z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a valid time (HH:MM).')
      .nullable()
      .optional(),
  ).transform((value) => value ?? null),
  types: z
    .array(z.enum(DREAM_TYPES))
    .min(1, 'Choose at least one dream type.')
    .max(5, 'Choose up to 5 dream types.')
    .refine((types) => new Set(types).size === types.length, 'Dream types must be unique.'),
  mood: scaleSchema('Mood'),
  sleepQuality: scaleSchema('Sleep quality'),
  clarity: scaleSchema('Dream clarity'),
  realism: scaleSchema('Realism'),
  awareness: scaleSchema('Dream awareness'),
  recall: scaleSchema('Recall'),
  sleepHours: z
    .number({ error: 'Hours slept must be a number.' })
    .min(0, 'Hours slept cannot be negative.')
    .max(24, 'Hours slept cannot exceed 24.')
    .nullable()
    .optional(),
  lucidity: nullableScale('Lucidity'),
  control: nullableScale('Dream control'),
  realityCheck: nullableRealityCheck.optional(),
  tags: z
    .array(
      z
        .string()
        .trim()
        .min(1, 'Tags cannot be empty.')
        .max(LIMITS.tagLength + 2, `Tags can be up to ${LIMITS.tagLength} characters.`),
    )
    .max(LIMITS.tagsPerDream + 2, `Add up to ${LIMITS.tagsPerDream} tags.`),
  favorite: z.boolean().optional(),
  visibility: z.enum(VISIBILITIES),
  sharedWithUserIds: z.array(z.string().min(1).max(64)).max(100),
  allowComments: z.boolean(),
});

export const dreamInputSchema = dreamBaseSchema.superRefine((value, ctx) => {
  if (value.visibility === 'users' && new Set(value.sharedWithUserIds).size === 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['sharedWithUserIds'],
      message: 'Choose at least one person, or change who can see this dream.',
    });
  }
});

export const dreamSharesSchema = z
  .object({
    visibility: z.enum(VISIBILITIES),
    sharedWithUserIds: z.array(z.string().min(1).max(64)).max(100),
    allowComments: z.boolean(),
  })
  .superRefine((value, ctx) => {
    if (value.visibility === 'users' && new Set(value.sharedWithUserIds).size === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['sharedWithUserIds'],
        message: 'Choose at least one person, or change who can see this dream.',
      });
    }
  });

export const commentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Write a comment first.')
    .max(LIMITS.commentLength, `Comments can be up to ${LIMITS.commentLength} characters.`),
});

export const reactionSchema = z.object({
  reaction: z.enum(REACTIONS).nullable(),
});

const optionalDateFilter = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().refine(isValidDateString, 'Enter a valid date filter.').optional(),
);

export const dreamListQuerySchema = z.object({
  q: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(100).optional()),
  types: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().max(200).optional(),
  ),
  tag: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(40).optional()),
  favorite: z.enum(['true', 'false']).optional(),
  from: optionalDateFilter,
  to: optionalDateFilter,
  sort: z.enum(['new', 'old', 'title', 'mood', 'clarity']).default('new'),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});

export const sharedListQuerySchema = z.object({
  q: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(100).optional()),
  type: z.enum(DREAM_TYPES).optional(),
  sort: z.enum(['new', 'old']).default('new'),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});

export const tagQuerySchema = z.object({
  q: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(40).optional()),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const insightsQuerySchema = z.object({
  range: z.enum(['30', '90', '180', '365', 'all']).default('90'),
});

export const idParamSchema = z.object({
  id: z.string().min(1).max(64),
});

export const inviteCreateSchema = z.object({
  role: z.enum(ROLES).default('member'),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

export const adminUserUpdateSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    role: z.enum(ROLES).optional(),
    disabled: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update.' });

export const adminPasswordResetSchema = z.object({
  newPassword: newPasswordSchema,
});

export const adminUserCreateSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  password: newPasswordSchema,
  role: z.enum(ROLES).default('member'),
});

export const exportQuerySchema = z.object({
  format: z.enum(['json', 'markdown']).default('json'),
});
