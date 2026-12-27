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

/** Mirrors the server-side password policy so people get instant feedback. */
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

export interface PasswordRule {
  id: 'length' | 'mix' | 'common' | 'username';
  label: string;
  ok: boolean;
}

export function passwordRules(value: string, username?: string): PasswordRule[] {
  const longEnough = value.length >= 10 && value.length <= 128;
  const classes = [
    /[a-z]/.test(value),
    /[A-Z]/.test(value),
    /\d/.test(value),
    /[^A-Za-z0-9]/.test(value),
  ].filter(Boolean).length;
  const mixOk = longEnough && (value.length >= 16 || classes >= 3);
  const notRepeated = value.length >= 10 && !/^(.)\1+$/.test(value);
  const commonOk =
    value.length >= 10 && !COMMON_PASSWORDS.has(value.toLowerCase()) && notRepeated;
  const usernameOk =
    value.length >= 10 &&
    !(username && username.length >= 3 && value.toLowerCase().includes(username.toLowerCase()));
  return [
    { id: 'length', label: '10–128 characters', ok: longEnough },
    { id: 'mix', label: '3 character types, or 16+ characters', ok: mixOk },
    { id: 'common', label: 'Not common or repetitive', ok: commonOk },
    { id: 'username', label: 'Doesn’t contain your username', ok: usernameOk },
  ];
}

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{2,23}$/;

export function validateUsername(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return 'Choose a username.';
  if (!USERNAME_PATTERN.test(trimmed)) {
    return 'Username must be 3–24 characters using lowercase letters, numbers, dots, dashes or underscores.';
  }
  return null;
}

export function validateDisplayName(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'Enter a display name.';
  if (trimmed.length > 50) return 'Display names can be up to 50 characters.';
  return null;
}

export function validateEmail(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 254) return 'Email is too long.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'Enter a valid email address.';
  return null;
}
