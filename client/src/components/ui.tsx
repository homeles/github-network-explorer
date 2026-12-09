import { useEffect, useRef, useState, type ReactNode } from 'react';
import Icon from './Icon.js';
import type { IconName } from '../lib/octicons.js';

/** Page header: icon tile, title, repo subtitle, and right-aligned actions. */
export function PageHeader({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: IconName;
  title: string;
  subtitle?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="gx-header">
      <div className="gx-header-title">
        <span className="gx-header-icon">
          <Icon name={icon} size={16} />
        </span>
        <div className="gx-header-text">
          <h1>{title}</h1>
          {subtitle && <span>{subtitle}</span>}
        </div>
      </div>
      {children && <div className="gx-header-actions">{children}</div>}
    </div>
  );
}

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: IconName;
  count?: number;
}

/** Underline tab bar (GitHub UnderlineNav style). */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  aside,
  label,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  aside?: ReactNode;
  label: string;
}) {
  return (
    <div className="gx-tabs" role="tablist" aria-label={label}>
      {items.map((t) => (
        <button
          key={t.id}
          role="tab"
          type="button"
          className="gx-tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
        >
          {t.icon && <Icon name={t.icon} size={16} />}
          {t.label}
          {t.count != null && <span className="gx-counter">{t.count.toLocaleString()}</span>}
        </button>
      ))}
      {aside && <div className="gx-tabs-aside">{aside}</div>}
    </div>
  );
}

/** Segmented control for mutually exclusive options. */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="gx-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Button that opens a floating menu; closes on outside click or Escape. */
export function MenuButton({
  label,
  icon,
  active,
  title,
  children,
  minWidth,
}: {
  label: ReactNode;
  icon?: IconName;
  active?: boolean;
  title?: string;
  minWidth?: number;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        className="gx-btn"
        data-active={active ? 'true' : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        title={title}
        onClick={() => setOpen((o) => !o)}
      >
        {icon && <Icon name={icon} size={16} color={active ? undefined : 'var(--text-muted)'} />}
        {label}
        <Icon name="triangle-down" size={16} className="gx-btn-caret" />
      </button>
      {open && (
        <div className="gx-menu" role="menu" style={minWidth ? { minWidth } : undefined}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  selected,
  onSelect,
  children,
}: {
  selected?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" role="menuitemradio" aria-checked={!!selected} className="gx-menu-item" onClick={onSelect}>
      <span className="gx-menu-check">{selected && <Icon name="check" size={16} />}</span>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{children}</span>
    </button>
  );
}

export function Spinner({ size = 20 }: { size?: number }) {
  return <span className="gx-spinner" style={{ width: size, height: size }} aria-hidden="true" />;
}

export function LoadingState({ label }: { label: string }) {
  return (
    <div className="gx-empty" role="status">
      <Spinner size={24} />
      <p>{label}</p>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  tone,
  action,
}: {
  icon: IconName;
  title: string;
  description?: ReactNode;
  tone?: 'danger';
  action?: ReactNode;
}) {
  return (
    <div className="gx-empty" data-tone={tone}>
      <span className="gx-empty-icon">
        <Icon name={icon} size={24} />
      </span>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function Avatar({ src, alt, size = 20, ring }: { src: string; alt: string; size?: number; ring?: string }) {
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      className="gx-avatar"
      style={ring ? { boxShadow: `0 0 0 2px var(--bg-primary), 0 0 0 3.5px ${ring}` } : undefined}
    />
  );
}

/** Relative time ("3d ago") with the absolute timestamp as a hover title. */
export function RelativeTime({ date }: { date: string }) {
  if (!date) return null;
  return <time dateTime={date} title={new Date(date).toLocaleString()}>{timeAgo(date)}</time>;
}

export function timeAgo(dateStr: string): string {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}
