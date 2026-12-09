import { useState } from 'react';

interface Contributor {
  login: string | null;
  name: string | null;
  avatarUrl: string;
  additions: number;
  deletions: number;
  commitCount: number;
}

interface Props {
  contributors: Contributor[];
}

const MAX_SHOWN = 20;

/**
 * Ranked contributor list: avatar + name, stacked additions/deletions bar
 * (scaled to the top contributor) and exact numbers on the right.
 */
export default function ContributorsChart({ contributors }: Props) {
  const [hover, setHover] = useState<{ c: Contributor; x: number; y: number } | null>(null);

  if (contributors.length === 0) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        No contributor data available
      </div>
    );
  }

  const shown = contributors.slice(0, MAX_SHOWN);
  const others = contributors.length - shown.length;
  const maxTotal = Math.max(1, ...shown.map((d) => d.additions + d.deletions));

  return (
    <div style={{ position: 'relative' }} onMouseLeave={() => setHover(null)}>
      <div className="gx-legend" style={{ marginBottom: '0.75rem' }}>
        <span><i className="gx-swatch" style={{ background: 'var(--success-fg)' }} />Additions</span>
        <span><i className="gx-swatch" style={{ background: 'var(--danger-fg)' }} />Deletions</span>
        <span style={{ marginLeft: 'auto' }}>Top {shown.length} by lines changed</span>
      </div>

      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {shown.map((d, i) => {
          const name = d.login ?? d.name ?? 'unknown';
          const total = d.additions + d.deletions;
          const addW = (d.additions / maxTotal) * 100;
          const delW = (d.deletions / maxTotal) * 100;
          return (
            <li
              key={`${name}-${i}`}
              onMouseMove={(e) => {
                const host = e.currentTarget.parentElement!.parentElement!.getBoundingClientRect();
                setHover({ c: d, x: e.clientX - host.left, y: e.clientY - host.top });
              }}
              style={{
                display: 'grid',
                gridTemplateColumns: '28px minmax(120px, 200px) 1fr auto',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.5rem 0.25rem',
                borderTop: i > 0 ? '1px solid var(--border-secondary)' : 'none',
                fontSize: 13,
              }}
            >
              <span style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums', textAlign: 'right', fontSize: 12 }}>
                {i + 1}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                {d.avatarUrl ? (
                  <img src={d.avatarUrl} alt="" width={24} height={24} className="gx-avatar" />
                ) : (
                  <span className="gx-avatar" style={{ width: 24, height: 24, display: 'inline-block' }} />
                )}
                <span
                  title={name}
                  style={{ color: 'var(--text-primary)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {name}
                </span>
              </span>
              <span
                style={{ display: 'flex', gap: 2, height: 10, borderRadius: 5, overflow: 'hidden', background: 'var(--border-secondary)' }}
                aria-label={`${d.additions} additions, ${d.deletions} deletions`}
              >
                {d.additions > 0 && <span style={{ width: `${addW}%`, background: 'var(--success-fg)' }} />}
                {d.deletions > 0 && <span style={{ width: `${delW}%`, background: 'var(--danger-fg)' }} />}
              </span>
              <span style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', minWidth: 230 }}>
                <span style={{ color: 'var(--success-fg)', minWidth: 70, textAlign: 'right' }}>+{d.additions.toLocaleString()}</span>
                <span style={{ color: 'var(--danger-fg)', minWidth: 70, textAlign: 'right' }}>-{d.deletions.toLocaleString()}</span>
                <span style={{ color: 'var(--text-muted)', minWidth: 70, textAlign: 'right' }} title={`±${total.toLocaleString()} lines`}>
                  {d.commitCount.toLocaleString()} commit{d.commitCount !== 1 ? 's' : ''}
                </span>
              </span>
            </li>
          );
        })}
      </ol>

      {others > 0 && (
        <div style={{ padding: '0.75rem 0 0', color: 'var(--text-muted)', fontSize: 13, textAlign: 'center' }}>
          + {others} other contributor{others !== 1 ? 's' : ''} (not shown)
        </div>
      )}

      {hover && (
        <div className="gx-tooltip" style={{ opacity: 1, left: hover.x + 12, top: hover.y + 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>{hover.c.login ?? hover.c.name ?? 'unknown'}</div>
          <div style={{ color: 'var(--success-fg)' }}>+{hover.c.additions.toLocaleString()} additions</div>
          <div style={{ color: 'var(--danger-fg)' }}>-{hover.c.deletions.toLocaleString()} deletions</div>
          <div style={{ color: 'var(--text-muted)' }}>
            {hover.c.commitCount} commit{hover.c.commitCount !== 1 ? 's' : ''}
          </div>
        </div>
      )}
    </div>
  );
}
