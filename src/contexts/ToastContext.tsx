import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastInput {
  tone?: ToastTone;
  title: string;
  description?: string;
}

interface ToastItem extends Required<Pick<ToastInput, 'title'>> {
  id: number;
  tone: ToastTone;
  description?: string;
}

interface ToastContextValue {
  toast: (input: ToastInput | string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (input: ToastInput | string) => {
      counter.current += 1;
      const id = counter.current;
      const item: ToastItem =
        typeof input === 'string'
          ? { id, tone: 'success', title: input }
          : {
              id,
              tone: input.tone ?? 'success',
              title: input.title,
              ...(input.description ? { description: input.description } : {}),
            };
      setToasts((current) => [...current.slice(-3), item]);
      window.setTimeout(() => dismiss(id), item.tone === 'error' ? 6000 : 4200);
    },
    [dismiss],
  );

  const value = useMemo<ToastContextValue>(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-viewport" role="region" aria-label="Notifications" aria-live="polite">
        {toasts.map((item) => {
          const Icon = item.tone === 'success' ? CircleCheck : item.tone === 'error' ? CircleAlert : Info;
          const iconColor =
            item.tone === 'success'
              ? 'text-success'
              : item.tone === 'error'
                ? 'text-danger'
                : 'text-accent';
          return (
            <div key={item.id} className="toast" role="status">
              <Icon size={18} className={`mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="toast-title">{item.title}</div>
                {item.description ? <div className="toast-desc">{item.description}</div> : null}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm -mr-1 -mt-0.5 shrink-0"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside a ToastProvider.');
  return context;
}
