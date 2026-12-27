import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Brand } from './Logo';
import { ConstellationArt } from './ConstellationArt';

interface AuthLayoutProps {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

const FEATURES: Array<{ index: string; title: string; text: string }> = [
  {
    index: '01',
    title: 'Private by design',
    text: 'Every dream belongs to you alone until you decide to open it up.',
  },
  {
    index: '02',
    title: 'Patterns, not platitudes',
    text: 'Mood, sleep, clarity and lucidity turned into calm charts you can actually read.',
  },
  {
    index: '03',
    title: 'Share on your terms',
    text: 'Open a dream to all members or only the people you trust. Comments are opt-in.',
  },
];

export function AuthLayout({ eyebrow, title, description, children, footer }: AuthLayoutProps) {
  const { meta } = useAuth();

  return (
    <div className="auth-shell">
      <aside className="auth-stage" aria-hidden="true">
        <ConstellationArt />
        <Link to="/" className="relative z-[2] w-fit" tabIndex={-1}>
          <Brand />
        </Link>

        <div className="auth-stage-content">
          <p className="eyebrow mb-4 !text-[#8fb6ff]">A quiet place for loud dreams</p>
          <h1 className="auth-stage-quote">
            Keep the worlds you visit <em>after midnight.</em>
          </h1>
          <p className="auth-stage-sub">
            Dreal is a self-hosted dream journal — a calm, private space to record your nights, notice
            what shifts over time, and share only what you choose with the people you trust.
          </p>

          <div className="auth-features">
            {FEATURES.map((feature) => (
              <div key={feature.index} className="auth-feature">
                <span className="auth-feature-index">{feature.index}</span>
                <div>
                  <strong>{feature.title}</strong>
                  <span>{feature.text}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="auth-stage-foot">
          <span>Self-hosted · Your dreams stay on your server</span>
          <span>v{meta?.version ?? '1.0.0'}</span>
        </div>
      </aside>

      <main className="auth-form-side">
        <div className="auth-card">
          <Link to="/" className="auth-mobile-brand w-fit">
            <Brand />
          </Link>
          <p className="eyebrow eyebrow-dot mb-3">{eyebrow}</p>
          <h1 className="display text-[2rem] sm:text-[2.2rem]">{title}</h1>
          {description ? <p className="lede mt-2.5">{description}</p> : null}
          <div className="mt-7">{children}</div>
          {footer ? <div className="auth-tabs-note">{footer}</div> : null}
        </div>
      </main>
    </div>
  );
}
