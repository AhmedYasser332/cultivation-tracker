'use client';

import { useEffect, useId, type ReactNode } from 'react';
import { IconX } from '@/client/components/icons';

interface AppDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: number;
  footer?: ReactNode;
  children: ReactNode;
}

export function AppDialog({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 560,
  footer,
  children,
}: AppDialogProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="ct-dialog-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="ct-dialog-panel"
        style={{ maxWidth }}
      >
        <div
          className="flex items-start justify-between gap-3 px-5 py-4"
          style={{ borderBottom: '1px solid var(--hairline)' }}
        >
          <div className="min-w-0">
            <h2 id={titleId} className="m-0 text-xl font-bold" style={{ color: 'var(--ink)' }}>
              {title}
            </h2>
            {subtitle ? (
              <p className="m-0 mt-1 text-sm" style={{ color: 'var(--ink-muted)' }}>
                {subtitle}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="tap-target inline-flex shrink-0 items-center justify-center rounded-lg border transition-colors"
            style={{
              borderColor: 'var(--hairline)',
              background: 'var(--surface)',
              color: 'var(--ink-soft)',
            }}
          >
            <IconX size={18} />
          </button>
        </div>

        <div className="ct-dialog-body">{children}</div>

        {footer ? <div className="ct-dialog-foot">{footer}</div> : null}
      </div>
    </div>
  );
}
