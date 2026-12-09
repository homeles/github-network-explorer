import { useState, useEffect } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import type { PullRequest } from '../lib/api.js';
import { useDateRange } from '../contexts/DateRangeContext.js';
import DateRangePicker from '../components/DateRangePicker.js';
import { useUpdateSearchParams, useDateRangeParams } from '../hooks/useUrlParams.js';
import Icon from '../components/Icon.js';
import type { IconName } from '../lib/octicons.js';
import {
  PageHeader,
  Tabs,
  type TabItem,
  MenuButton,
  MenuItem,
  LoadingState,
  EmptyState,
  Avatar,
  RelativeTime,
} from '../components/ui.js';

type PRState = 'ALL' | 'OPEN' | 'CLOSED' | 'MERGED';
type SortMode = 'newest' | 'oldest' | 'most-comments' | 'most-reviews';

const STATE_STYLE: Record<string, { icon: IconName; color: string; tone: string; label: string }> = {
  OPEN: { icon: 'git-pull-request', color: 'var(--success-fg)', tone: 'success', label: 'Open' },
  MERGED: { icon: 'git-merge', color: 'var(--done-fg)', tone: 'done', label: 'Merged' },
  CLOSED: { icon: 'git-pull-request-closed', color: 'var(--danger-fg)', tone: 'danger', label: 'Closed' },
};

function stateStyle(state: string) {
  return STATE_STYLE[state] ?? STATE_STYLE.CLOSED!;
}

function StateBadge({ state }: { state: string }) {
  const st = stateStyle(state);
  return (
    <span className="gx-label" data-tone={st.tone}>
      <Icon name={st.icon} size={12} />
      {st.label}
    </span>
  );
}

type CheckNode =
  | { name: string; conclusion: string | null; status: string; detailsUrl: string | null }
  | { context: string; state: string; targetUrl: string | null };

function checkTone(st: string): { icon: IconName; color: string } {
  const s = st.toUpperCase();
  if (s === 'SUCCESS') return { icon: 'check-circle-fill', color: 'var(--success-fg)' };
  if (s === 'FAILURE' || s === 'ERROR' || s === 'TIMED_OUT' || s === 'STARTUP_FAILURE' || s === 'ACTION_REQUIRED')
    return { icon: 'x-circle-fill', color: 'var(--danger-fg)' };
  if (s === 'SKIPPED' || s === 'NEUTRAL' || s === 'CANCELLED' || s === 'STALE')
    return { icon: 'skip-fill', color: 'var(--text-muted)' };
  return { icon: 'dot-fill', color: 'var(--attention-fg)' };
}

function CIStatusIcon({ rollup }: { pr: PullRequest; rollup: PullRequest['statusCheckRollup'] }) {
  const [showTooltip, setShowTooltip] = useState(false);

  if (!rollup) {
    return (
      <span title="No CI status" style={{ display: 'inline-flex', width: 16, justifyContent: 'center', color: 'var(--border-primary)' }}>
        <Icon name="circle" size={14} />
      </span>
    );
  }

  const summary =
    rollup.state === 'SUCCESS'
      ? { icon: 'check' as IconName, color: 'var(--success-fg)', label: 'All checks passed' }
      : rollup.state === 'FAILURE' || rollup.state === 'ERROR'
        ? { icon: 'x' as IconName, color: 'var(--danger-fg)', label: 'Some checks failed' }
        : rollup.state === 'PENDING'
          ? { icon: 'dot-fill' as IconName, color: 'var(--attention-fg)', label: 'Checks in progress' }
          : { icon: 'circle' as IconName, color: 'var(--text-muted)', label: 'Checks' };

  const checks = rollup.contexts.nodes;

  function getCheckName(c: CheckNode): string {
    return 'name' in c ? c.name : c.context;
  }
  function getCheckState(c: CheckNode): string {
    if ('conclusion' in c) return c.conclusion ?? c.status;
    return c.state;
  }
  function getCheckUrl(c: CheckNode): string | null {
    return 'detailsUrl' in c ? c.detailsUrl : c.targetUrl;
  }

  return (
    <div
      style={{ position: 'relative', display: 'inline-flex' }}
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <span title={summary.label} style={{ display: 'inline-flex', cursor: 'default', color: summary.color }}>
        <Icon name={summary.icon} size={16} />
      </span>
      {showTooltip && checks.length > 0 && (
        <div className="gx-menu" style={{ top: 'calc(100% + 6px)', minWidth: 260, maxWidth: 380, zIndex: 200, cursor: 'default' }}>
          <div className="gx-menu-title" style={{ color: summary.color }}>{summary.label}</div>
          {checks.map((c, i) => {
            const name = getCheckName(c);
            const st = getCheckState(c);
            const url = getCheckUrl(c);
            const tone = checkTone(st);
            return (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 8px',
                  borderTop: i > 0 ? '1px solid var(--border-secondary)' : 'none',
                  fontSize: 13,
                }}
              >
                <span style={{ color: tone.color, display: 'inline-flex' }}>
                  <Icon name={tone.icon} size={14} />
                </span>
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gx-link"
                    onClick={(e) => e.stopPropagation()}
                    style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {name}
                  </a>
                ) : (
                  <span style={{ color: 'var(--text-primary)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                )}
                <span style={{ color: 'var(--text-muted)', flexShrink: 0, fontSize: 12, textTransform: 'lowercase' }}>{st}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const REVIEW_RING: Record<string, string> = {
  APPROVED: 'var(--success-fg)',
  CHANGES_REQUESTED: 'var(--danger-fg)',
  COMMENTED: 'var(--attention-fg)',
};

function ReviewerAvatars({ pr }: { pr: PullRequest }) {
  // Build a merged list: requested reviewers + people who reviewed
  const reviewed = new Map<string, { login: string; avatarUrl: string; state: string }>();

  for (const r of pr.reviewList) {
    if (r.author) {
      const existing = reviewed.get(r.author.login);
      // Prefer APPROVED / CHANGES_REQUESTED over COMMENTED
      if (!existing || existing.state === 'COMMENTED') {
        reviewed.set(r.author.login, { ...r.author, state: r.state });
      }
    }
  }

  const allReviewers: Array<{ login: string; avatarUrl: string; state: string }> = [];
  for (const req of pr.reviewRequests) {
    if (!reviewed.has(req.login)) {
      allReviewers.push({ ...req, state: 'PENDING' });
    }
  }
  for (const [, r] of reviewed) {
    allReviewers.push(r);
  }

  if (allReviewers.length === 0) return null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
      {allReviewers.slice(0, 5).map((r) => (
        <span key={r.login} title={`${r.login}: ${r.state.replace(/_/g, ' ').toLowerCase()}`} style={{ display: 'inline-flex' }}>
          <Avatar src={r.avatarUrl} alt={r.login} size={20} ring={REVIEW_RING[r.state] ?? '#6e7681'} />
        </span>
      ))}
    </div>
  );
}

const SORT_LABELS: Record<SortMode, string> = {
  newest: 'Newest',
  oldest: 'Oldest',
  'most-comments': 'Most reviews',
  'most-reviews': 'Most commits',
};

function SortDropdown({ sortMode, setSortMode }: { sortMode: SortMode; setSortMode: (m: SortMode) => void }) {
  const modes: SortMode[] = ['newest', 'oldest', 'most-comments', 'most-reviews'];
  return (
    <MenuButton icon="sort-desc" label={<>Sort: {SORT_LABELS[sortMode]}</>} minWidth={180}>
      {(close) => (
        <>
          <div className="gx-menu-title">Sort by</div>
          {modes.map((m) => (
            <MenuItem key={m} selected={sortMode === m} onSelect={() => { setSortMode(m); close(); }}>
              {SORT_LABELS[m]}
            </MenuItem>
          ))}
        </>
      )}
    </MenuButton>
  );
}

function FilterDropdown({
  label,
  icon,
  options,
  value,
  onChange,
}: {
  label: string;
  icon: IconName;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  if (options.length === 0) return null;
  return (
    <MenuButton icon={icon} active={!!value} label={<>{label}{value ? `: ${value}` : ''}</>} minWidth={200}>
      {(close) => (
        <>
          <div className="gx-menu-title">Filter by {label.toLowerCase()}</div>
          <MenuItem selected={!value} onSelect={() => { onChange(''); close(); }}>
            All
          </MenuItem>
          {options.map((opt) => (
            <MenuItem key={opt} selected={value === opt} onSelect={() => { onChange(opt); close(); }}>
              {opt}
            </MenuItem>
          ))}
        </>
      )}
    </MenuButton>
  );
}

function PRRow({ pr }: { pr: PullRequest }) {
  const st = stateStyle(pr.state);
  return (
    <a
      href={pr.url}
      target="_blank"
      rel="noopener noreferrer"
      className="gx-row"
      data-interactive="true"
      style={{ alignItems: 'flex-start', padding: '0.75rem 1rem' }}
    >
      {/* State icon */}
      <span style={{ color: st.color, display: 'inline-flex', marginTop: 2 }} title={st.label}>
        <Icon name={st.icon} size={16} />
      </span>

      {/* Main content */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
          <span className="gx-row-title" data-link="true" style={{ minWidth: 0 }}>
            {pr.title}
          </span>
          <StateBadge state={pr.state} />
        </div>

        <div className="gx-meta" style={{ marginTop: '0.375rem' }}>
          <span>#{pr.number}</span>
          {pr.author && (
            <span>
              <Avatar src={pr.author.avatarUrl} alt={pr.author.login} size={16} />
              <span style={{ color: 'var(--text-secondary)' }}>{pr.author.login}</span>
            </span>
          )}
          <span>
            opened <RelativeTime date={pr.createdAt} />
          </span>
          <span style={{ minWidth: 0 }}>
            <span className="gx-chip" title={pr.headRefName}>{pr.headRefName}</span>
            <Icon name="arrow-right" size={12} />
            <span className="gx-chip" data-tone="neutral" title={pr.baseRefName}>{pr.baseRefName}</span>
          </span>
        </div>
      </div>

      {/* Right side: counts, reviewers, CI */}
      <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: '1rem', marginTop: 1 }}>
        <div className="gx-meta" style={{ flexWrap: 'nowrap' }}>
          {pr.commits.totalCount > 0 && (
            <span title={`${pr.commits.totalCount} commit${pr.commits.totalCount !== 1 ? 's' : ''}`}>
              <Icon name="git-commit" size={16} /> {pr.commits.totalCount}
            </span>
          )}
          {pr.reviews.totalCount > 0 && (
            <span title={`${pr.reviews.totalCount} review${pr.reviews.totalCount !== 1 ? 's' : ''}`}>
              <Icon name="code-review" size={16} /> {pr.reviews.totalCount}
            </span>
          )}
        </div>
        <ReviewerAvatars pr={pr} />
        <CIStatusIcon pr={pr} rollup={pr.statusCheckRollup} />
      </div>
    </a>
  );
}

export default function PullRequestsPage() {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();

  const [activeState, setActiveState] = useState<PRState>(() => {
    const s = new URLSearchParams(window.location.search).get('state');
    if (s === 'ALL' || s === 'OPEN' || s === 'CLOSED' || s === 'MERGED') return s;
    return 'OPEN';
  });
  const [sortMode, setSortMode] = useState<SortMode>(() => {
    const s = new URLSearchParams(window.location.search).get('sort');
    if (s === 'newest' || s === 'oldest' || s === 'most-comments' || s === 'most-reviews') return s;
    return 'newest';
  });
  const [authorFilter, setAuthorFilter] = useState(
    () => new URLSearchParams(window.location.search).get('author') ?? '',
  );
  const [reviewerFilter, setReviewerFilter] = useState(
    () => new URLSearchParams(window.location.search).get('reviewer') ?? '',
  );

  const { updateParams } = useUpdateSearchParams();
  useDateRangeParams();

  // Sync state/sort/author/reviewer to URL on change
  useEffect(() => {
    updateParams({
      state: activeState === 'OPEN' ? null : activeState,
      sort: sortMode === 'newest' ? null : sortMode,
      author: authorFilter || null,
      reviewer: reviewerFilter || null,
    });
  }, [activeState, sortMode, authorFilter, reviewerFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const { since, until } = useDateRange();

  const { data: prs, isLoading, error } = useQuery({
    queryKey: ['pulls', owner, repo, activeState],
    queryFn: () => api.repos.pullRequests(owner!, repo!, activeState),
    enabled: !!owner && !!repo,
  });

  if (!owner || !repo) {
    return <EmptyState icon="repo" title="Repository not specified" />;
  }

  const tabs: TabItem<PRState>[] = [
    { id: 'ALL', label: 'All', icon: 'git-pull-request' },
    { id: 'OPEN', label: 'Open', icon: 'git-pull-request' },
    { id: 'CLOSED', label: 'Closed', icon: 'git-pull-request-closed' },
    { id: 'MERGED', label: 'Merged', icon: 'git-merge' },
  ];

  // Compute unique authors and reviewers for filter dropdowns
  const uniqueAuthors = prs
    ? [...new Set(prs.map((p) => p.author?.login).filter((l): l is string => !!l))].sort()
    : [];

  const uniqueReviewers = prs
    ? [
        ...new Set([
          ...prs.flatMap((p) => p.reviewRequests.map((r) => r.login)),
          ...prs.flatMap((p) => p.reviewList.map((r) => r.author?.login ?? '')).filter(Boolean),
        ]),
      ].sort()
    : [];

  const sortedPrs = prs
    ? [...prs].sort((a, b) => {
        switch (sortMode) {
          case 'oldest':
            return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
          case 'most-comments':
            return b.reviews.totalCount - a.reviews.totalCount;
          case 'most-reviews':
            return b.commits.totalCount - a.commits.totalCount;
          default: // newest
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
      })
    : [];

  // Client-side date filtering on createdAt
  const filteredPrs = sortedPrs.filter((pr) => {
    const created = new Date(pr.createdAt).getTime();
    if (since && created < new Date(since).getTime()) return false;
    if (until && created > new Date(until).getTime()) return false;
    if (authorFilter && pr.author?.login !== authorFilter) return false;
    if (reviewerFilter) {
      const hasReviewer =
        pr.reviewRequests.some((r) => r.login === reviewerFilter) ||
        pr.reviewList.some((r) => r.author?.login === reviewerFilter);
      if (!hasReviewer) return false;
    }
    return true;
  });

  const isFiltered = !!(since || until || authorFilter || reviewerFilter);
  const totalCount = sortedPrs.length;
  const filteredCount = filteredPrs.length;

  const stateLabel = activeState === 'ALL' ? '' : activeState.toLowerCase() + ' ';

  return (
    <div className="gx-page">
      <PageHeader icon="git-pull-request" title="Pull requests" subtitle={`${owner}/${repo}`}>
        <DateRangePicker />
        <FilterDropdown label="Author" icon="person" options={uniqueAuthors} value={authorFilter} onChange={setAuthorFilter} />
        <FilterDropdown label="Reviewer" icon="eye" options={uniqueReviewers} value={reviewerFilter} onChange={setReviewerFilter} />
        <SortDropdown sortMode={sortMode} setSortMode={setSortMode} />
      </PageHeader>

      <Tabs
        label="Pull request state"
        items={tabs}
        value={activeState}
        onChange={setActiveState}
        aside={
          isFiltered && !isLoading && prs && filteredCount < totalCount ? (
            <span className="gx-label" data-tone="neutral">
              <Icon name="filter" size={12} />
              Showing {filteredCount} of {totalCount} PRs
            </span>
          ) : !isLoading && prs ? (
            <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              {filteredCount.toLocaleString()} {stateLabel}pull request{filteredCount !== 1 ? 's' : ''}
            </span>
          ) : null
        }
      />

      {/* Content */}
      <div className="gx-scroll">
        {isLoading ? (
          <LoadingState label="Loading pull requests…" />
        ) : error ? (
          <EmptyState
            icon="alert"
            tone="danger"
            title="Couldn't load pull requests"
            description={error instanceof Error ? error.message : 'Failed to load pull requests'}
          />
        ) : !prs || prs.length === 0 ? (
          <div className="gx-box">
            <EmptyState icon="git-pull-request" title={`No ${stateLabel}pull requests`} />
          </div>
        ) : filteredPrs.length === 0 ? (
          <div className="gx-box">
            <EmptyState
              icon="filter"
              title="No pull requests match the current filters"
              description="Try a wider date range or clear the author and reviewer filters."
            />
          </div>
        ) : (
          <div className="gx-box" data-overflow="visible">
            {filteredPrs.map((pr) => (
              <PRRow key={pr.number} pr={pr} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
