import { useState, useEffect } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useMultiBranchCommits, useCommitDetail } from '../hooks/useCommits.js';
import { useUpdateSearchParams, useDateRangeParams } from '../hooks/useUrlParams.js';
import { api } from '../lib/api.js';
import GraphVisualization from '../components/GraphVisualization.js';
import CommitDetail from '../components/CommitDetail.js';
import BranchSelector from '../components/BranchSelector.js';
import { useDateRange } from '../contexts/DateRangeContext.js';
import DateRangePicker from '../components/DateRangePicker.js';
import Icon from '../components/Icon.js';

export default function GraphPage() {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const [selectedBranches, setSelectedBranches] = useState<string[]>(() => {
    const params = new URLSearchParams(window.location.search);
    const param = params.get('branches');
    if (!param) return [];
    return param.split(',').map(decodeURIComponent).filter(Boolean);
  });
  const [selectedOid, setSelectedOid] = useState<string | null>(null);

  const { updateParams } = useUpdateSearchParams();
  useDateRangeParams();

  const { since, until } = useDateRange();

  const { data: overview, isLoading: overviewLoading } = useQuery({
    queryKey: ['overview', owner, repo],
    queryFn: () => api.repos.overview(owner!, repo!),
    enabled: !!owner && !!repo,
  });

  const defaultBranch = overview?.defaultBranchRef?.name ?? 'main';

  // Reset branches + selection when repo changes; clear URL branches param
  useEffect(() => {
    setSelectedBranches([]);
    setSelectedOid(null);
    updateParams({ branches: null });
  }, [owner, repo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Once overview loads, seed selectedBranches with just the default branch
  useEffect(() => {
    if (overview && selectedBranches.length === 0) {
      setSelectedBranches([defaultBranch]);
    }
  }, [overview, defaultBranch]); // eslint-disable-line react-hooks/exhaustive-deps

  const effectiveBranches =
    selectedBranches.length > 0
      ? selectedBranches
      : overview
      ? [defaultBranch]
      : [];

  const {
    commits,
    branchMap,
    isLoading: commitsLoading,
    error,
    isFetchingNextPage,
  } = useMultiBranchCommits(
    owner!,
    repo!,
    effectiveBranches,
    !!owner && !!repo && effectiveBranches.length > 0,
    true, // auto-fetch all pages within the date range
    since,
    until
  );

  const { commit: commitDetail, isLoading: detailLoading } = useCommitDetail(
    owner!,
    repo!,
    selectedOid
  );

  if (!owner || !repo) {
    return (
      <div
        style={{
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#8b949e',
        }}
      >
        Repository not specified
      </div>
    );
  }

  const allBranchNames = overview?.branches.map((b) => b.name) ?? [];

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Toolbar */}
      <div
        style={{
          padding: '0.625rem 1rem',
          borderBottom: '1px solid #21262d',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          background: '#10141a',
          flexShrink: 0,
          flexWrap: 'wrap',
        }}
      >
        {/* Repo name */}
        <span
          style={{
            color: '#dfe2eb',
            fontWeight: 600,
            fontSize: '0.9375rem',
          }}
        >
          {owner}/{repo}
        </span>

        {/* Branch selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ color: '#8b949e', fontSize: '0.875rem' }}>Branches:</span>
          <BranchSelector
            branches={allBranchNames}
            selected={effectiveBranches}
            onChange={(next) => {
              setSelectedBranches(next);
              setSelectedOid(null);
              const isDefaultOnly = next.length === 1 && next[0] === defaultBranch;
              updateParams({
                branches: (isDefaultOnly || next.length === 0) ? null : next.map(encodeURIComponent).join(','),
              });
            }}
            disabled={overviewLoading}
          />
        </div>

        {/* Date range picker */}
        <DateRangePicker />

        {/* Stats */}
        {overview && (
          <div
            style={{
              display: 'flex',
              gap: '1rem',
              marginLeft: 'auto',
              color: '#8b949e',
              fontSize: '0.8125rem',
            }}
          >
            <span title="Stars" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="star" size={16} /> {overview.stargazerCount.toLocaleString()}</span>
            <span title="Forks" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="repo-forked" size={16} /> {overview.forkCount.toLocaleString()}</span>
            <span title="Watchers" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="eye" size={16} /> {overview.watcherCount.toLocaleString()}</span>
            {overview.isPrivate && (
              <span
                style={{
                  background: 'rgba(188,140,255,0.15)',
                  color: '#bc8cff',
                  border: '1px solid rgba(188,140,255,0.3)',
                  borderRadius: 12,
                  padding: '0.1rem 0.5rem',
                  fontSize: '0.75rem',
                }}
              >
                Private
              </span>
            )}
          </div>
        )}
      </div>

      {/* Main area */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* Graph area */}
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
          {/* Loading overlay */}
          {(overviewLoading || commitsLoading) && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(13,17,23,0.8)',
                zIndex: 10,
                gap: '0.75rem',
              }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  border: '3px solid #21262d',
                  borderTopColor: '#58a6ff',
                  borderRadius: '50%',
                  animation: 'spin 0.8s linear infinite',
                }}
              />
              <span style={{ color: '#8b949e', fontSize: '0.875rem' }}>
                Loading commits...
              </span>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          )}

          {/* Error state */}
          {error && !commitsLoading && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'column',
                gap: '0.75rem',
                color: '#f85149',
              }}
            >
              <Icon name="alert" size={24} />
              <span style={{ fontSize: '0.875rem' }}>
                Failed to load commits: {(error as Error).message}
              </span>
            </div>
          )}

          {/* Graph visualization */}
          {!overviewLoading && !commitsLoading && commits.length > 0 && (
            <GraphVisualization
              commits={commits}
              selectedOid={selectedOid}
              onSelectCommit={setSelectedOid}
              branchMap={branchMap}
              defaultBranch={defaultBranch}
            />
          )}

          {/* Empty state */}
          {!commitsLoading && !error && commits.length === 0 && (
            <div
              style={{
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#8b949e',
                fontSize: '0.875rem',
              }}
            >
              No commits found for the selected branch(es)
            </div>
          )}

          {/* Loading more indicator */}
          {isFetchingNextPage && commits.length > 0 && (
            <div
              style={{
                position: 'absolute',
                bottom: 16,
                left: '50%',
                transform: 'translateX(-50%)',
                color: '#8b949e',
                fontSize: '0.8125rem',
                background: '#161b22',
                border: '1px solid #30363d',
                borderRadius: 8,
                padding: '0.4rem 1rem',
              }}
            >
              Loading commits… {commits.length} loaded
            </div>
          )}
        </div>

        {/* Commit detail sidebar */}
        {selectedOid && (
          <div style={{ height: '100%', display: 'flex' }}>
            {detailLoading ? (
              <div
                style={{
                  width: 340,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#161b22',
                  borderLeft: '1px solid #21262d',
                  color: '#8b949e',
                  fontSize: '0.875rem',
                }}
              >
                Loading...
              </div>
            ) : commitDetail ? (
              <CommitDetail
                commit={commitDetail}
                onClose={() => setSelectedOid(null)}
                owner={owner}
                repo={repo}
                branches={selectedOid ? branchMap.get(selectedOid) : undefined}
              />
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
