import { useState } from 'react';
import {
  CircleAlert,
  Download,
  FileJson,
  FileText,
  HardDrive,
  LoaderCircle,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { downloadExport, errorMessage } from '../../lib/api';

type ExportFormat = 'json' | 'markdown';

const EXPORTS: Array<{
  format: ExportFormat;
  title: string;
  extension: string;
  icon: typeof FileJson;
  description: string;
  includes: string[];
}> = [
  {
    format: 'json',
    title: 'Complete JSON archive',
    extension: '.json',
    icon: FileJson,
    description:
      'A structured backup of everything you’ve written, including ratings, tags, lucid details, comments and sharing settings.',
    includes: ['Every dream and its Markdown text', 'All ratings, tags and dates', 'Sharing and comment metadata'],
  },
  {
    format: 'markdown',
    title: 'Readable Markdown journal',
    extension: '.md',
    icon: FileText,
    description:
      'A clean, human-readable document of your dreams — ideal for printing, archiving or moving into another notes app.',
    includes: ['Chronological dream entries', 'Ratings and lucid notes as front-matter', 'Works in Obsidian, Bear or any editor'],
  },
];

export function DataTab() {
  const { user, meta } = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  async function handleExport(format: ExportFormat) {
    if (busy) return;
    setBusy(format);
    setError(null);
    try {
      const filename = await downloadExport(format);
      toast({
        tone: 'success',
        title: 'Export downloaded',
        description: `${filename} is on its way to your downloads folder.`,
      });
    } catch (caught) {
      const message = errorMessage(caught, 'Could not prepare your export. Please try again.');
      setError(message);
      toast({ tone: 'error', title: 'Export failed', description: message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-5">
      <section className="panel p-5 sm:p-6" aria-labelledby="data-export-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <p className="eyebrow">Your data, your copy</p>
            <h2 id="data-export-title" className="settings-section-title mt-1">
              Export your journal
            </h2>
            <p className="mt-1.5 text-[0.83rem] leading-relaxed text-ink-3">
              Download every dream you own — including private ones — as a file you control. Exports
              are generated on your Dreal server and never leave it except to your browser.
            </p>
          </div>
          <span className="badge">
            <Download size={12} aria-hidden="true" />
            Account {user.username}
          </span>
        </div>

        {error ? (
          <div className="callout callout-danger mt-4" role="alert">
            <CircleAlert size={16} className="shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {EXPORTS.map((option) => {
            const Icon = option.icon;
            const isBusy = busy === option.format;
            return (
              <article
                key={option.format}
                className="flex flex-col rounded-2xl border border-line bg-field p-4.5 sm:p-5"
              >
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="display text-[1.28rem] leading-tight text-ink">{option.title}</h3>
                    <span className="mt-1 inline-block rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[0.67rem] font-semibold text-ink-3">
                      {option.extension}
                    </span>
                  </div>
                </div>

                <p className="mt-3 text-[0.81rem] leading-relaxed text-ink-3">{option.description}</p>

                <ul className="mt-3.5 grid gap-1.5">
                  {option.includes.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[0.77rem] text-ink-2">
                      <span
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                        aria-hidden="true"
                      />
                      {item}
                    </li>
                  ))}
                </ul>

                <div className="mt-5 flex flex-1 items-end">
                  <button
                    type="button"
                    className="btn btn-primary w-full"
                    onClick={() => handleExport(option.format)}
                    disabled={busy !== null}
                  >
                    {isBusy ? (
                      <LoaderCircle size={15} className="spin" aria-hidden="true" />
                    ) : (
                      <Download size={15} aria-hidden="true" />
                    )}
                    {isBusy
                      ? 'Preparing export…'
                      : `Download ${option.format === 'json' ? 'JSON' : 'Markdown'}`}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel p-5" aria-labelledby="data-backup-title">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-ink-2">
              <HardDrive size={16} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="data-backup-title" className="text-[0.9rem] font-bold text-ink">
                Backing up the whole server
              </h2>
              <p className="mt-1.5 text-[0.8rem] leading-relaxed text-ink-3">
                Dreal stores every account and dream in a single SQLite database inside the{' '}
                <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.72rem] text-ink-2">
                  /data
                </code>{' '}
                volume. If you self-host, copy that volume on a schedule to keep a full instance
                backup. Account exports only include dreams you own.
              </p>
            </div>
          </div>
        </section>

        <section className="panel p-5" aria-labelledby="data-account-title">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-ink-2">
              <ShieldCheck size={16} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="data-account-title" className="text-[0.9rem] font-bold text-ink">
                Account snapshot
              </h2>
              <dl className="mt-2.5 grid gap-1.5 text-[0.78rem]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-3">Username</dt>
                  <dd className="font-semibold text-ink-2">{user.username}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-3">Role</dt>
                  <dd className="font-semibold text-ink-2">
                    {user.role === 'admin' ? 'Administrator' : 'Member'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-3">Dreal version</dt>
                  <dd className="font-semibold tabular-nums text-ink-2">{meta?.version ?? '—'}</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
