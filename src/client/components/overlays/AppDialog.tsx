'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { IconX } from '@/client/components/icons';

interface AppDialogProps {
  open: boolean;
  cinematic?: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: number;
  footer?: ReactNode;
  children: ReactNode;
}

export function AppDialog({
  open,
  cinematic,
  onClose,
  title,
  subtitle,
  maxWidth = 560,
  footer,
  children,
}: AppDialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal={!cinematic}
      aria-labelledby={titleId}
      className={`ct-dialog-backdrop fixed inset-0 z-[55] ${cinematic ? 'pointer-events-none items-end' : ''}`}
      style={cinematic ? { background: 'transparent', alignItems: 'flex-end' } : undefined}
      onMouseDown={(e) => {
        if (!cinematic && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="ct-dialog-panel pointer-events-auto outline-none"
        style={{ maxWidth, maxHeight: cinematic ? '40dvh' : undefined }}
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
            className="ct-surface-btn tap-target inline-flex shrink-0 items-center justify-center rounded-lg border"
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
