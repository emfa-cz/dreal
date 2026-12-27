import { Check, Minus } from 'lucide-react';
import { passwordRules } from '../lib/password';
import { cn } from '../lib/format';

export function PasswordChecklist({
  password,
  username,
  className = '',
}: {
  password: string;
  username?: string;
  className?: string;
}) {
  const rules = passwordRules(password, username);
  const started = password.length > 0;

  return (
    <ul className={cn('grid gap-1.5 sm:grid-cols-2', className)} aria-label="Password requirements">
      {rules.map((rule) => (
        <li
          key={rule.id}
          className={cn(
            'flex items-center gap-1.5 text-[0.74rem] leading-snug transition-colors',
            !started ? 'text-ink-4' : rule.ok ? 'text-success' : 'text-ink-3',
          )}
        >
          <span
            className={cn(
              'grid h-4 w-4 shrink-0 place-items-center rounded-full border',
              started && rule.ok
                ? 'border-success/40 bg-success/10 text-success'
                : 'border-line-strong bg-field text-ink-4',
            )}
            aria-hidden="true"
          >
            {started && rule.ok ? <Check size={10} strokeWidth={3} /> : <Minus size={9} strokeWidth={2.5} />}
          </span>
          {rule.label}
        </li>
      ))}
    </ul>
  );
}
