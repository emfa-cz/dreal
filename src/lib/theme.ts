import type { Accent, ThemeMode } from './types';

export interface AccentOption {
  id: Accent;
  label: string;
  swatch: string;
  blurb: string;
}

export const ACCENT_OPTIONS: AccentOption[] = [
  { id: 'blue', label: 'Midnight blue', swatch: '#6aa5ff', blurb: 'The signature Dreal night sky.' },
  { id: 'indigo', label: 'Indigo', swatch: '#8f97ff', blurb: 'Deeper, inkier blue with a violet edge.' },
  { id: 'violet', label: 'Violet', swatch: '#bb96ff', blurb: 'A softer twilight glow.' },
  { id: 'teal', label: 'Teal', swatch: '#4fdaca', blurb: 'Cool, lucid and clear.' },
  { id: 'rose', label: 'Rose', swatch: '#ff8fa8', blurb: 'Warm light against the dark.' },
  { id: 'amber', label: 'Amber', swatch: '#f6c56f', blurb: 'Lamplight for late-night writing.' },
];

export const THEME_MODE_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  blurb: string;
}> = [
  { id: 'dark', label: 'Night', blurb: 'Calm, neutral dark surfaces for late-night writing.' },
  { id: 'light', label: 'Daylight', blurb: 'Bright paper-and-ink surfaces.' },
  { id: 'system', label: 'Follow system', blurb: 'Switch automatically with your device.' },
];

const LIGHT_QUERY = '(prefers-color-scheme: light)';

export function systemPrefersLight(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia(LIGHT_QUERY).matches;
}

export function resolveTheme(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'system') return systemPrefersLight() ? 'light' : 'dark';
  return mode;
}

export function applyAppearance(mode: ThemeMode, accent: Accent): 'dark' | 'light' {
  const resolved = resolveTheme(mode);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.accent = accent;
  root.style.colorScheme = resolved;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', resolved === 'light' ? '#f6f7f9' : '#0f1115');
  }
  return resolved;
}

export function watchSystemTheme(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
  const media = window.matchMedia(LIGHT_QUERY);
  const listener = () => onChange();
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}
