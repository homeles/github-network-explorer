import { useState } from 'react';
import Icon from './Icon.js';

interface TopFile {
  path: string;
  additions: number;
  deletions: number;
  changes: number;
  commitCount: number;
}

interface Props {
  files: TopFile[];
  pathFilter: string;
  onPathSelect: (path: string) => void;
  owner: string;
  repo: string;
}

type SortKey = 'changes' | 'additions' | 'deletions' | 'commitCount';

export default function TopFilesTable({ files, pathFilter, onPathSelect, owner, repo }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('changes');
  const [sortAsc, setSortAsc] = useState(false);

  const filtered = pathFilter
    ? files.filter((f) => f.path.startsWith(pathFilter))
    : files;

  const sorted = [...filtered].sort((a, b) => {
    const diff = a[sortKey] - b[sortKey];
    return sortAsc ? diff : -diff;
  });

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
  }

  function ariaSort(col: SortKey): 'ascending' | 'descending' | undefined {
    if (col !== sortKey) return undefined;
    return sortAsc ? 'ascending' : 'descending';
  }

  function SortHeader({ col, label }: { col: SortKey; label: string }) {
    const active = col === sortKey;
    return (
      <th style={{ textAlign: 'right' }} aria-sort={ariaSort(col)}>
        <button type="button" onClick={() => handleSort(col)} title={`Sort by ${label.toLowerCase()}`}>
          {label}
          <Icon
            name={active ? (sortAsc ? 'arrow-up' : 'arrow-down') : 'arrow-down'}
            size={12}
            style={{ opacity: active ? 1 : 0.35, color: active ? 'var(--color-primary)' : undefined }}
          />
        </button>
      </th>
    );
  }

  const num: React.CSSProperties = { textAlign: 'right', whiteSpace: 'nowrap' };

  return (
    <div style={{ overflowX: 'auto' }}>
      {sorted.length === 0 ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          No files found{pathFilter ? ` under ${pathFilter}` : ''}
        </div>
      ) : (
        <table className="gx-table">
          <thead>
            <tr>
              <th style={{ width: '50%' }}>File path</th>
              <SortHeader col="additions" label="Additions" />
              <SortHeader col="deletions" label="Deletions" />
              <SortHeader col="changes" label="Net change" />
              <SortHeader col="commitCount" label="Commits" />
              <th style={{ width: 140 }}>Ratio</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((f) => {
              const displayPath = pathFilter ? f.path.slice(pathFilter.length) : f.path;
              const total = f.additions + f.deletions;
              const addPct = total > 0 ? (f.additions / total) * 100 : 50;
              const net = f.additions - f.deletions;
              const parentDir = f.path.includes('/')
                ? f.path.substring(0, f.path.lastIndexOf('/') + 1)
                : '';
              const shown = displayPath || f.path;
              const slash = shown.lastIndexOf('/');

              return (
                <tr key={f.path}>
                  <td style={{ maxWidth: 0, width: '50%' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                      <span style={{ color: 'var(--text-muted)', display: 'inline-flex' }}>
                        <Icon name="file" size={16} />
                      </span>
                      <button
                        type="button"
                        className="gx-link"
                        onClick={() => onPathSelect(parentDir)}
                        title={`Filter to ${parentDir || 'root'}`}
                        style={{
                          background: 'none',
                          border: 0,
                          padding: 0,
                          cursor: 'pointer',
                          fontFamily: 'var(--font-mono)',
                          fontSize: 12.5,
                          textAlign: 'left',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          minWidth: 0,
                        }}
                      >
                        {slash >= 0 && <span style={{ color: 'var(--text-muted)' }}>{shown.slice(0, slash + 1)}</span>}
                        <span style={{ color: 'var(--text-link)' }}>{shown.slice(slash + 1)}</span>
                      </button>
                      <a
                        href={`https://github.com/${owner}/${repo}/blob/HEAD/${f.path}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="View on GitHub"
                        aria-label={`View ${f.path} on GitHub`}
                        onClick={(e) => e.stopPropagation()}
                        className="gx-link"
                        style={{ color: 'var(--text-muted)', display: 'inline-flex', flexShrink: 0 }}
                      >
                        <Icon name="link-external" size={12} />
                      </a>
                    </span>
                  </td>
                  <td style={{ ...num, color: 'var(--success-fg)' }}>+{f.additions.toLocaleString()}</td>
                  <td style={{ ...num, color: 'var(--danger-fg)' }}>-{f.deletions.toLocaleString()}</td>
                  <td style={{ ...num, color: net > 0 ? 'var(--success-fg)' : net < 0 ? 'var(--danger-fg)' : 'var(--text-muted)' }}>
                    {net > 0 ? '+' : ''}
                    {net.toLocaleString()}
                  </td>
                  <td style={{ ...num, color: 'var(--text-secondary)' }}>{f.commitCount.toLocaleString()}</td>
                  <td>
                    <div
                      title={`${Math.round(addPct)}% additions`}
                      style={{ display: 'flex', gap: 2, height: 8, borderRadius: 4, overflow: 'hidden' }}
                    >
                      {addPct > 0 && <div style={{ width: `${addPct}%`, background: 'var(--success-fg)' }} />}
                      {addPct < 100 && <div style={{ width: `${100 - addPct}%`, background: 'var(--danger-fg)' }} />}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
