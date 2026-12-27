import { useState } from 'react';
import { Check, CircleAlert, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { api, errorMessage } from '../../lib/api';
import { ACCENT_OPTIONS, THEME_MODE_OPTIONS } from '../../lib/theme';
import type { Accent, Preferences, ThemeMode, User } from '../../lib/types';

function ThemePreview({ mode, accentSwatch }: { mode: ThemeMode; accentSwatch: string }) {
  const dark = mode === 'dark';
  const light = mode === 'light';
  const background =
    mode === 'system'
      ? 'linear-gradient(105deg, #0b1222 0%, #0b1222 48%, #f2f4f9 52%, #f2f4f9 100%)'
      : dark
        ? 'linear-gradient(160deg, #101a30 0%, #080d19 100%)'
        : 'linear-gradient(160deg, #ffffff 0%, #eef1f8 100%)';
  const border = dark ? '#24304a' : light ? '#d6dcea' : 'transparent';
  const lineA = dark ? '#33405f' : light ? '#c3cde2' : '#9aa6be';

  return (
    <span
      className="theme-preview block w-full"
      style={{ background, borderColor: border }}
      aria-hidden="true"
    >
      <span className="flex items-center gap-1.5">
        <span
          className="block h-3.5 w-3.5 rounded-full"
          style={{ background: accentSwatch, opacity: 0.95 }}
        />
        <span
          className="theme-preview-bar flex-1"
          style={{ background: lineA, maxWidth: '58%' }}
        />
      </span>
      <span className="mt-2.5 grid gap-1.5">
        <span
          className="block h-1.5 rounded-full"
          style={{ background: accentSwatch, width: '46%', opacity: 0.85 }}
        />
        <span className="block h-1.5 rounded-full" style={{ background: lineA, width: '82%' }} />
        <span className="block h-1.5 rounded-full" style={{ background: lineA, width: '64%' }} />
      </span>
      <span className="mt-2.5 flex gap-1.5">
        <span
          className="block h-4 flex-1 rounded-md"
          style={{
            background: dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,25,50,0.06)',
            border: `1px solid ${lineA}`,
          }}
        />
        <span
          className="block h-4 w-8 rounded-md"
          style={{ background: accentSwatch, opacity: 0.9 }}
        />
      </span>
    </span>
  );
}

const THEME_ICON: Record<ThemeMode, typeof Moon> = {
  dark: Moon,
  light: Sun,
  system: Monitor,
};

export function AppearanceTab() {
  const { user, updateUser, setUser } = useAuth();
  const { toast } = useToast();
  const [saving, setSaving] = useState<'themeMode' | 'accent' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  const { preferences } = user;
  const activeAccent =
    ACCENT_OPTIONS.find((option) => option.id === preferences.accent) ?? ACCENT_OPTIONS[0]!;

  async function savePreferences(patch: Partial<Preferences>) {
    if (!user) return;
    const key = patch.themeMode ? 'themeMode' : 'accent';
    if (saving) return;
    const previous = user.preferences;
    const next: Preferences = { ...previous, ...patch };
    setSaving(key);
    setError(null);
    updateUser({ preferences: next });
    try {
      const response = await api<{ user: User }>('/api/me/preferences', {
        method: 'PATCH',
        body: patch,
      });
      setUser(response.user);
      toast({
        tone: 'success',
        title: key === 'themeMode' ? 'Theme updated' : 'Accent updated',
        description: 'Your appearance is saved to your account.',
      });
    } catch (caught) {
      updateUser({ preferences: previous });
      const message = errorMessage(caught, 'Could not save your appearance. Please try again.');
      setError(message);
      toast({ tone: 'error', title: 'Appearance not saved', description: message });
    } finally {
      setSaving(null);
    }
  }

  function selectMode(mode: ThemeMode) {
    if (mode === preferences.themeMode) return;
    void savePreferences({ themeMode: mode });
  }

  function selectAccent(accent: Accent) {
    if (accent === preferences.accent) return;
    void savePreferences({ accent });
  }

  return (
    <div className="grid gap-5">
      {error ? (
        <div className="callout callout-danger" role="alert">
          <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <section className="panel p-5 sm:p-6" aria-labelledby="appearance-mode-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-xl">
            <p className="eyebrow">Light &amp; dark</p>
            <h2 id="appearance-mode-title" className="settings-section-title mt-1">
              Choose your atmosphere
            </h2>
            <p className="mt-1.5 text-[0.83rem] leading-relaxed text-ink-3">
              Dreal opens in a deep midnight navy by default. Pick a lighter paper-like daylight mode
              or let it follow your device’s setting.
            </p>
          </div>
          <span className="badge">
            <Palette size={12} aria-hidden="true" />
            {saving === 'themeMode' ? 'Saving…' : 'Saves instantly'}
          </span>
        </div>

        <div
          className="mt-5 grid gap-3 sm:grid-cols-3"
          role="radiogroup"
          aria-label="Theme mode"
        >
          {THEME_MODE_OPTIONS.map((option) => {
            const Icon = THEME_ICON[option.id];
            const checked = preferences.themeMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={checked}
                disabled={saving !== null}
                className="choice flex-col !items-stretch !gap-3 disabled:cursor-wait"
                onClick={() => selectMode(option.id)}
              >
                <ThemePreview mode={option.id} accentSwatch={activeAccent.swatch} />
                <span className="flex w-full items-start gap-2.5">
                  <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-ink-2">
                    <Icon size={14} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[0.85rem] font-bold text-ink">
                      {option.label}
                      {checked ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-accent/15 px-1.5 py-0.5 text-[0.62rem] font-bold uppercase tracking-[0.08em] text-accent">
                          <Check size={9} strokeWidth={3} aria-hidden="true" />
                          Active
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-[0.75rem] leading-relaxed text-ink-3">
                      {option.blurb}
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="panel p-5 sm:p-6" aria-labelledby="appearance-accent-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-xl">
            <p className="eyebrow">Constellation colour</p>
            <h2 id="appearance-accent-title" className="settings-section-title mt-1">
              Pick your accent
            </h2>
            <p className="mt-1.5 text-[0.83rem] leading-relaxed text-ink-3">
              One accent runs through buttons, charts, links and highlights across your journal.
            </p>
          </div>
          <span className="badge badge-accent">
            {saving === 'accent' ? 'Saving…' : activeAccent.label}
          </span>
        </div>

        <div
          className="mt-5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3"
          role="radiogroup"
          aria-label="Accent colour"
        >
          {ACCENT_OPTIONS.map((option) => {
            const checked = preferences.accent === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={checked}
                disabled={saving !== null}
                className="choice !items-center !gap-3 !px-3 !py-2.5 disabled:cursor-wait"
                onClick={() => selectAccent(option.id)}
              >
                <span
                  className="accent-swatch shrink-0"
                  style={{ background: option.swatch, color: option.swatch }}
                  aria-hidden="true"
                >
                  {checked ? (
                    <Check size={16} strokeWidth={3} className="text-[#0b1222]" />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2 text-[0.84rem] font-bold text-ink">
                    {option.label}
                    {checked ? (
                      <span className="text-[0.65rem] font-bold uppercase tracking-[0.1em] text-accent">
                        Selected
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-[0.74rem] leading-snug text-ink-3">
                    {option.blurb}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="callout">
        <Monitor size={16} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
        <span>
          Appearance is stored on your account, so Dreal feels the same wherever you sign in. With{' '}
          <strong className="font-bold text-ink">Follow system</strong>, it updates live when your
          device switches between light and dark.
        </span>
      </div>
    </div>
  );
}
