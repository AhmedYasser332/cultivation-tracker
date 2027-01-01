'use client';

import { useLayoutEffect, useId, useRef, type ReactNode } from 'react';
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
  const ref = useRef<HTMLDialogElement>(null);
  const backdropDown = useRef(false);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const trigger = document.activeElement;
    if (cinematic) dialog.show();
    else dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open, cinematic]);

  if (!open) return null;

  return (
    <dialog ref={ref}
      aria-labelledby={titleId}
      aria-modal={!cinematic}
      className={cinematic ? 'ct-modal ct-cinematic' : 'ct-modal'}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onPointerDown={event => { backdropDown.current = !cinematic && event.target === event.currentTarget; }}
      onClick={event => {
        const shouldClose = backdropDown.current && !cinematic && event.target === event.currentTarget;
        backdropDown.current = false;
        if (shouldClose) onClose();
      }}
    >
      <div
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
    </dialog>
  );
}
