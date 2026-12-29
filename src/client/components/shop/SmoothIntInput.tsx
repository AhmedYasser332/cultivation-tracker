'use client';

import { useState, type CSSProperties } from 'react';

const DEFAULT_CLS = 'tap-target tabular w-full rounded-xl border px-3 py-2 text-sm';
const DEFAULT_STYLE: CSSProperties = {
  background: 'var(--surface)',
  borderColor: 'var(--hairline-strong)',
  color: 'var(--ink)',
};

interface BaseProps {
  min: number;
  max: number;
  step?: number;
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
}

interface RequiredProps extends BaseProps {
  nullable?: false;
  value: number;
  onCommit: (next: number) => void;
}

interface NullableProps extends BaseProps {
  nullable: true;
  value: number | null;
  onCommit: (next: number | null) => void;
}

export function SmoothIntInput(props: RequiredProps | NullableProps) {
  const { value, min, max, step, placeholder, className, style } = props;
  const [draftText, setDraftText] = useState<string | null>(null);
  const displayed = draftText ?? (value === null ? '' : String(value));

  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      value={displayed}
      onFocus={() => setDraftText(value === null ? '' : String(value))}
      onChange={(e) => {
        const raw = e.target.value;
        setDraftText(raw);
        if (!raw.trim()) {
          if (props.nullable) props.onCommit(null);
          return;
        }
        const n = Math.round(Number(raw));
        if (Number.isFinite(n) && n >= min && n <= max) {
          props.onCommit(n);
        }
      }}
      onBlur={() => {
        const trimmed = (draftText ?? '').trim();
        setDraftText(null);
        if (!trimmed) {
          if (props.nullable) props.onCommit(null);
          else props.onCommit(props.value);
          return;
        }
        const n = Math.round(Number(trimmed));
        if (props.nullable) {
          props.onCommit(Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : props.value);
        } else {
          props.onCommit(Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : props.value);
        }
      }}
      className={className ?? DEFAULT_CLS}
      style={style ?? DEFAULT_STYLE}
    />
  );
}
