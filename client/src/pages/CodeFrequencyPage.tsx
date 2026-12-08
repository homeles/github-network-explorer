import { useState, useCallback, useEffect, useRef } from 'react';
import { useParams } from 'react-router';
import { api, type CodeFrequencyData, type CodeFrequencyStreamEvent } from '../lib/api.js';
import CodeFrequencyChart from '../components/CodeFrequencyChart.js';
import DirectoryTreemap from '../components/DirectoryTreemap.js';
import TopFilesTable from '../components/TopFilesTable.js';
import ContributorsChart from '../components/ContributorsChart.js';
import { useDateRange } from '../contexts/DateRangeContext.js';
import DateRangePicker from '../components/DateRangePicker.js';
import { useUpdateSearchParams, useDateRangeParams } from '../hooks/useUrlParams.js';
import Icon from '../components/Icon.js';
import type { IconName } from '../lib/octicons.js';
import { PageHeader, Tabs, type TabItem, LoadingState, EmptyState, Spinner } from '../components/ui.js';

type Tab = 'timeseries' | 'treemap' | 'topfiles' | 'contributors';

interface StreamState {
  phase: 'idle' | 'listing' | 'analyzing' | 'complete' | 'stopped' | 'error';
  loaded: number;
  total: number | null;
  data: CodeFrequencyData | null;
  error: string | null;
}

export default function CodeFrequencyPage() {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const [tab, setTab] = useState<Tab>(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t === 'timeseries' || t === 'treemap' || t === 'topfiles' || t === 'contributors') return t;
    return 'timeseries';
  });
  const [pathFilter, setPathFilter] = useState(
    () => new URLSearchParams(window.location.search).get('path') ?? '',
  );
  const [loadKey, setLoadKey] = useState(0);

  const { updateParams } = useUpdateSearchParams();
  useDateRangeParams();

  // Sync tab/path to URL
  useEffect(() => {
    updateParams({
      tab: tab === 'timeseries' ? null : tab,
      path: pathFilter || null,
    });
  }, [tab, pathFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const { since, until } = useDateRange();

  const [streamState, setStreamState] = useState<StreamState>({
    phase: 'idle', loaded: 0, total: null, data: null, error: null,
  });
  const esRef = useRef<EventSource | null>(null);

  // Start/restart the SSE stream whenever query params or loadKey change
  useEffect(() => {
    if (!owner || !repo) return;

    esRef.current?.close();
    setStreamState({ phase: 'listing', loaded: 0, total: null, data: null, error: null });

    const es = api.repos.codeFrequencyStream(owner, repo, {
      since, until,
      path: pathFilter || undefined,
    });
    esRef.current = es;

    let completed = false;

    es.onmessage = (event: MessageEvent) => {
      const msg = JSON.parse(event.data as string) as CodeFrequencyStreamEvent;
      if (msg.phase === 'complete') {
        completed = true;
        es.close();
        setStreamState({
          phase: 'complete',
          loaded: msg.data!.totalCommitsAnalyzed,
          total: msg.data!.totalCommitsAnalyzed,
          data: msg.data!,
          error: null,
        });
      } else if (msg.phase === 'error') {
        completed = true;
        es.close();
        setStreamState((prev) => ({ ...prev, phase: 'error', error: msg.error ?? 'Unknown error' }));
      } else if (msg.phase === 'listing') {
        setStreamState((prev) => ({ ...prev, phase: 'listing', loaded: msg.loaded ?? 0, total: null }));
      } else if (msg.phase === 'analyzing') {
        setStreamState((prev) => ({
          ...prev,
          phase: 'analyzing',
          loaded: msg.loaded ?? prev.loaded,
          total: msg.total ?? prev.total,
          data: msg.partialData ?? prev.data,
        }));
      }
    };

    es.onerror = () => {
      if (!completed) {
        es.close();
        setStreamState((prev) => ({ ...prev, phase: 'error', error: 'Connection lost' }));
      }
    };

    return () => { es.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, repo, since, until, pathFilter, loadKey]);

  const stopLoading = useCallback(() => {
    esRef.current?.close();
    setStreamState((prev) => ({ ...prev, phase: 'stopped' }));
  }, []);

  const retry = useCallback(() => {
    setLoadKey((k) => k + 1);
  }, []);

  const { data, phase, loaded, total, error } = {
    data: streamState.data,
    phase: streamState.phase,
    loaded: streamState.loaded,
    total: streamState.total,
    error: streamState.error,
  };

  const isLoading = phase === 'listing' || phase === 'analyzing';

  const handlePathSelect = useCallback((path: string) => {
    setPathFilter(path);
  }, []);

  const breadcrumbParts = pathFilter
    ? pathFilter.replace(/\/$/, '').split('/')
    : [];

  const tabs: TabItem<Tab>[] = [
    { id: 'timeseries', label: 'Time series', icon: 'graph' },
    { id: 'treemap', label: 'Directory treemap', icon: 'file-directory' },
    { id: 'topfiles', label: 'Top files', icon: 'file-code' },
    { id: 'contributors', label: 'Contributors', icon: 'people' },
  ];

  const totals = data
    ? data.contributors.reduce(
        (acc, c) => ({ additions: acc.additions + c.additions, deletions: acc.deletions + c.deletions }),
        { additions: 0, deletions: 0 },
      )
    : null;
  const stats: Array<{ icon: IconName; label: string; value: string; color?: string }> =
    data && totals
      ? [
          { icon: 'git-commit', label: 'Commits analyzed', value: data.totalCommitsAnalyzed.toLocaleString() },
          { icon: 'diff', label: 'Lines added', value: `+${totals.additions.toLocaleString()}`, color: 'var(--success-fg)' },
          { icon: 'diff', label: 'Lines deleted', value: `-${totals.deletions.toLocaleString()}`, color: 'var(--danger-fg)' },
          { icon: 'people', label: 'Contributors', value: data.contributors.length.toLocaleString() },
        ]
      : [];

  return (
    <div className="gx-page">
      <PageHeader icon="pulse" title="Code frequency" subtitle={`${owner}/${repo}`}>
        {/* Breadcrumb path filter */}
        <nav className="gx-crumbs" aria-label="Path filter">
          <Icon name="file-directory" size={16} />
          <button
            type="button"
            className="gx-crumb"
            aria-current={pathFilter === '' ? 'true' : undefined}
            onClick={() => setPathFilter('')}
          >
            root
          </button>
          {breadcrumbParts.map((part, i) => {
            const partPath =
              breadcrumbParts.slice(0, i + 1).join('/') +
              (i < breadcrumbParts.length - 1 ? '/' : '');
            const isLast = i === breadcrumbParts.length - 1;
            return (
              <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.125rem' }}>
                <span style={{ color: 'var(--border-primary)' }}>/</span>
                <button
                  type="button"
                  className="gx-crumb"
                  aria-current={isLast ? 'true' : undefined}
                  onClick={() => setPathFilter(partPath + (isLast ? '' : '/'))}
                >
                  {part}
                </button>
              </span>
            );
          })}
          {pathFilter && (
            <button
              type="button"
              className="gx-crumb"
              onClick={() => setPathFilter('')}
              title="Clear path filter"
              style={{ color: 'var(--text-muted)', display: 'inline-flex' }}
            >
              <Icon name="x" size={14} />
            </button>
          )}
        </nav>

        <DateRangePicker />

        {/* Stop control */}
        {isLoading && (
          <button type="button" className="gx-btn" data-tone="danger" onClick={stopLoading}>
            <Icon name="stop" size={16} />
            Stop
          </button>
        )}
      </PageHeader>

      {/* Progress indicator */}
      {isLoading && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            padding: '0.5rem 1.25rem',
            background: 'var(--bg-secondary)',
            borderBottom: '1px solid var(--border-secondary)',
            fontSize: 13,
            color: 'var(--text-muted)',
            flexShrink: 0,
          }}
        >
          <Spinner size={14} />
          <span style={{ whiteSpace: 'nowrap' }}>
            {phase === 'listing' ? 'Loading commits… ' : 'Analyzing commits… '}
            <strong style={{ color: 'var(--text-primary)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
              {loaded.toLocaleString()}
            </strong>
            {phase === 'analyzing' && total != null ? (
              <span style={{ fontVariantNumeric: 'tabular-nums' }}> / {total.toLocaleString()}</span>
            ) : (
              ' loaded'
            )}
          </span>
          {phase === 'analyzing' && total != null && total > 0 && (
            <div style={{ flex: 1, maxWidth: 320, height: 6, background: 'var(--border-secondary)', borderRadius: 3, overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  background: 'var(--color-primary)',
                  borderRadius: 3,
                  width: `${Math.min(100, (loaded / total) * 100).toFixed(1)}%`,
                  transition: 'width 0.3s ease',
                }}
              />
            </div>
          )}
        </div>
      )}

      <Tabs
        label="Code frequency view"
        items={tabs}
        value={tab}
        onChange={setTab}
        aside={
          data && !isLoading ? (
            <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              {data.totalCommitsAnalyzed.toLocaleString()} commits analyzed
            </span>
          ) : null
        }
      />

      {/* Content */}
      <div className="gx-scroll">
        {phase === 'error' ? (
          <EmptyState
            icon="alert"
            tone="danger"
            title="Couldn't analyze commits"
            description={error}
            action={
              <button type="button" className="gx-btn" onClick={retry} style={{ marginTop: '0.5rem' }}>
                <Icon name="sync" size={16} />
                Retry
              </button>
            }
          />
        ) : isLoading && !data ? (
          <LoadingState label="Loading commits…" />
        ) : !data ? null : (
          <>
            <div className="gx-stats">
              {stats.map((s) => (
                <div key={s.label} className="gx-stat">
                  <div className="gx-stat-label">
                    <Icon name={s.icon} size={14} />
                    {s.label}
                  </div>
                  <div className="gx-stat-value" style={s.color ? { color: s.color } : undefined}>
                    {s.value}
                  </div>
                </div>
              ))}
            </div>

            {tab === 'timeseries' && (
              <div className="gx-panel">
                <div className="gx-legend" style={{ marginBottom: '0.75rem' }}>
                  <span><i className="gx-swatch" style={{ background: 'var(--success-fg)' }} />Additions</span>
                  <span><i className="gx-swatch" style={{ background: 'var(--danger-fg)' }} />Deletions</span>
                  <span style={{ marginLeft: 'auto' }}>Lines changed per day · hover for details</span>
                </div>
                <CodeFrequencyChart data={data.timeSeries} />
              </div>
            )}

            {tab === 'treemap' && (
              <div className="gx-panel">
                <div className="gx-legend" style={{ marginBottom: '0.75rem' }}>
                  <span><i className="gx-swatch" style={{ background: '#238636' }} />Mostly additions</span>
                  <span><i className="gx-swatch" style={{ background: '#da3633' }} />Mostly deletions</span>
                  <span><i className="gx-swatch" style={{ background: '#6e7681' }} />Balanced</span>
                  <span style={{ marginLeft: 'auto' }}>Box size = total changes · click to drill down · right-click opens GitHub</span>
                </div>
                <DirectoryTreemap
                  data={data.directoryBreakdown}
                  onPathSelect={handlePathSelect}
                  currentPath={pathFilter}
                  owner={owner!}
                  repo={repo!}
                />
              </div>
            )}

            {tab === 'topfiles' && (
              <div className="gx-box">
                <TopFilesTable
                  files={data.topFiles}
                  pathFilter={pathFilter}
                  onPathSelect={handlePathSelect}
                  owner={owner!}
                  repo={repo!}
                />
              </div>
            )}

            {tab === 'contributors' && (
              <div className="gx-panel">
                <ContributorsChart contributors={data.contributors} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
