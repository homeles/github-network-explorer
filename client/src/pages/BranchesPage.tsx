import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import type { BranchInfo, TagInfo } from '../lib/api.js';
import { useUpdateSearchParams } from '../hooks/useUrlParams.js';
import Icon from '../components/Icon.js';
import {
  PageHeader,
  Tabs,
  Segmented,
  LoadingState,
  EmptyState,
  Avatar,
  RelativeTime,
} from '../components/ui.js';

type SortMode = 'updated' | 'name' | 'ahead';
type TabMode = 'branches' | 'tags';

const COLS = {
  name: { flex: '0 1 320px', minWidth: 160 },
  updated: { flex: '0 0 150px' },
  last: { flex: '0 0 200px' },
} as const;

/** Behind (left, red) and ahead (right, green) bars around a centre line, as on GitHub's branches page. */
function AheadBehindBar({ aheadBy, behindBy, max }: { aheadBy: number; behindBy: number; max: number }) {
  if (aheadBy === 0 && behindBy === 0) {
    return (
      <span className="gx-label" data-tone="neutral" style={{ height: 20 }}>
        <Icon name="check" size={12} /> up to date
      </span>
    );
  }
  // Square-root scale keeps small counts visible next to large ones.
  const scale = (n: number) => (n <= 0 ? 0 : Math.max(8, Math.round((Math.sqrt(n) / Math.sqrt(Math.max(max, 1))) * 100)));
  return (
    <div
      style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', width: 180, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}
      title={`${behindBy} behind · ${aheadBy} ahead of the default branch`}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', paddingRight: 3, borderRight: '1px solid var(--border-primary)' }}>
        <span style={{ color: behindBy ? 'var(--text-secondary)' : 'var(--text-muted)', lineHeight: '16px' }}>{behindBy}</span>
        <div style={{ height: 4, width: `${scale(behindBy)}%`, background: '#6e7681', borderRadius: '2px 0 0 2px' }} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', paddingLeft: 3 }}>
        <span style={{ color: aheadBy ? 'var(--text-secondary)' : 'var(--text-muted)', lineHeight: '16px' }}>{aheadBy}</span>
        <div style={{ height: 4, width: `${scale(aheadBy)}%`, background: 'var(--success-fg)', borderRadius: '0 2px 2px 0' }} />
      </div>
    </div>
  );
}

function BranchRow({
  branch,
  maxDiff,
  onNavigate,
}: {
  branch: BranchInfo;
  maxDiff: number;
  onNavigate: (name: string) => void;
}) {
  const author = branch.lastCommitAuthor.login ?? branch.lastCommitAuthor.name ?? '';
  return (
    <div
      className="gx-row"
      data-interactive="true"
      role="link"
      tabIndex={0}
      title={`Open ${branch.name} in the commit graph`}
      onClick={() => onNavigate(branch.name)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onNavigate(branch.name);
      }}
    >
      {/* Branch name + badges */}
      <div style={{ ...COLS.name, display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
        <span className="gx-chip" title={branch.name} style={{ maxWidth: '100%', fontSize: 13 }}>
          {branch.name}
        </span>
        {branch.isDefault && (
          <span className="gx-label" data-tone="accent" style={{ height: 20 }}>default</span>
        )}
        {branch.isProtected && (
          <span className="gx-label" data-tone="neutral" style={{ height: 20 }} title="Protected branch">
            <Icon name="shield-lock" size={12} /> protected
          </span>
        )}
      </div>
      {/* Last commit */}
      <div
        style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-secondary)', fontSize: 13 }}
        title={branch.lastCommitMessage}
      >
        {branch.lastCommitMessage.split('\n')[0]}
      </div>
      {/* Author + age */}
      <div style={{ ...COLS.updated, display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'flex-end', color: 'var(--text-muted)', fontSize: 12 }}>
        {branch.lastCommitAuthor.avatarUrl && (
          <span title={author} style={{ display: 'inline-flex' }}>
            <Avatar src={branch.lastCommitAuthor.avatarUrl} alt={author} size={20} />
          </span>
        )}
        <RelativeTime date={branch.lastCommitDate} />
      </div>
      {/* Ahead/behind */}
      <div style={{ ...COLS.last, display: 'flex', justifyContent: 'flex-end' }}>
        {!branch.isDefault && (
          <AheadBehindBar aheadBy={branch.aheadBy} behindBy={branch.behindBy} max={maxDiff} />
        )}
      </div>
    </div>
  );
}

function TagRow({ tag }: { tag: TagInfo }) {
  const date = tag.taggerDate ?? tag.committedDate;
  const authorLogin = tag.author.login ?? tag.author.name ?? '';
  const message = tag.message?.split('\n')[0] ?? tag.commitMessage.split('\n')[0];
  return (
    <div className="gx-row">
      {/* Tag icon + name */}
      <div style={{ ...COLS.name, display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
        <span style={{ color: 'var(--text-muted)', display: 'inline-flex' }}>
          <Icon name="tag" size={16} />
        </span>
        <span
          title={tag.name}
          style={{ fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {tag.name}
        </span>
      </div>
      {/* Commit message */}
      <div
        style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-secondary)', fontSize: 13 }}
        title={message}
      >
        {message}
      </div>
      {/* Author + age */}
      <div style={{ ...COLS.updated, display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'flex-end', color: 'var(--text-muted)', fontSize: 12 }}>
        {tag.author.avatarUrl && (
          <span title={authorLogin} style={{ display: 'inline-flex' }}>
            <Avatar src={tag.author.avatarUrl} alt={authorLogin} size={20} />
          </span>
        )}
        <RelativeTime date={date} />
      </div>
      {/* Commit SHA */}
      <div style={{ ...COLS.last, display: 'flex', justifyContent: 'flex-end' }}>
        <span className="gx-chip" data-tone="neutral" title={tag.commitOid}>
          <Icon name="git-commit" size={12} />
          {tag.commitAbbreviatedOid}
        </span>
      </div>
    </div>
  );
}

export default function BranchesPage() {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const navigate = useNavigate();

  const [sortMode, setSortMode] = useState<SortMode>(() => {
    const s = new URLSearchParams(window.location.search).get('sort');
    if (s === 'updated' || s === 'name' || s === 'ahead') return s;
    return 'updated';
  });
  const [activeTab, setActiveTab] = useState<TabMode>(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t === 'branches' || t === 'tags') return t;
    return 'branches';
  });
  const [searchQuery, setSearchQuery] = useState(
    () => new URLSearchParams(window.location.search).get('q') ?? '',
  );

  const { updateParams } = useUpdateSearchParams();

  // Sync sort/tab/q to URL on change
  useEffect(() => {
    updateParams({
      sort: sortMode === 'updated' ? null : sortMode,
      tab: activeTab === 'branches' ? null : activeTab,
      q: searchQuery || null,
    });
  }, [sortMode, activeTab, searchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: branches, isLoading: branchesLoading, error: branchesError } = useQuery({
    queryKey: ['branches', owner, repo],
    queryFn: () => api.repos.branches(owner!, repo!),
    enabled: !!owner && !!repo,
  });

  const { data: tags, isLoading: tagsLoading, error: tagsError } = useQuery({
    queryKey: ['tags', owner, repo],
    queryFn: () => api.repos.tags(owner!, repo!),
    enabled: !!owner && !!repo && activeTab === 'tags',
  });

  if (!owner || !repo) {
    return <EmptyState icon="repo" title="Repository not specified" />;
  }

  function handleNavigate(branchName: string) {
    void navigate(`/app/repo/${owner}/${repo}?branch=${encodeURIComponent(branchName)}`);
  }

  const sorted = branches
    ? [...branches].sort((a, b) => {
        if (a.isDefault) return -1;
        if (b.isDefault) return 1;
        switch (sortMode) {
          case 'name':
            return a.name.localeCompare(b.name);
          case 'ahead':
            return b.aheadBy - a.aheadBy;
          default: // 'updated'
            return new Date(b.lastCommitDate).getTime() - new Date(a.lastCommitDate).getTime();
        }
      })
    : [];

  const q = searchQuery.toLowerCase();
  const filteredBranches = q ? sorted.filter((b) => b.name.toLowerCase().includes(q)) : sorted;
  const filteredTags = q && tags ? tags.filter((t) => t.name.toLowerCase().includes(q)) : (tags ?? []);

  const isLoading = activeTab === 'branches' ? branchesLoading : tagsLoading;
  const error = activeTab === 'branches' ? branchesError : tagsError;
  const isEmpty = activeTab === 'branches' ? filteredBranches.length === 0 : filteredTags.length === 0;

  const maxDiff = Math.max(1, ...filteredBranches.filter((b) => !b.isDefault).flatMap((b) => [b.aheadBy, b.behindBy]));
  const noun = activeTab === 'branches' ? 'branch' : 'tag';
  const shownCount = activeTab === 'branches' ? filteredBranches.length : filteredTags.length;

  return (
    <div className="gx-page">
      <PageHeader icon="git-branch" title="Branches & tags" subtitle={`${owner}/${repo}`}>
        <label className="gx-input" title={`Filter ${activeTab} by name`}>
          <Icon name="search" size={16} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${activeTab}…`}
            aria-label={`Search ${activeTab}`}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              title="Clear search"
              style={{ border: 0, background: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
            >
              <Icon name="x" size={16} />
            </button>
          )}
        </label>
        {/* Sort controls (branches only) */}
        {activeTab === 'branches' && (
          <Segmented<SortMode>
            label="Sort branches"
            value={sortMode}
            onChange={setSortMode}
            options={[
              { value: 'updated', label: 'Recent' },
              { value: 'name', label: 'Name' },
              { value: 'ahead', label: 'Ahead' },
            ]}
          />
        )}
      </PageHeader>

      <Tabs<TabMode>
        label="Branches or tags"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'branches', label: 'Branches', icon: 'git-branch', count: branches ? filteredBranches.length : undefined },
          { id: 'tags', label: 'Tags', icon: 'tag', count: tags ? filteredTags.length : undefined },
        ]}
      />

      {/* Content */}
      <div className="gx-scroll">
        {isLoading ? (
          <LoadingState label={`Loading ${activeTab}…`} />
        ) : error ? (
          <EmptyState
            icon="alert"
            tone="danger"
            title={`Couldn't load ${activeTab}`}
            description={error instanceof Error ? error.message : `Failed to load ${activeTab}`}
          />
        ) : isEmpty ? (
          <div className="gx-box">
            <EmptyState
              icon={activeTab === 'branches' ? 'git-branch' : 'tag'}
              title={searchQuery ? `No ${activeTab} matching "${searchQuery}"` : `No ${activeTab} found`}
              description={
                searchQuery
                  ? 'Try a different name, or clear the search.'
                  : activeTab === 'tags'
                    ? 'This repository has no tags yet.'
                    : undefined
              }
            />
          </div>
        ) : (
          <div className="gx-box">
            {/* Column headers */}
            <div className="gx-box-header">
              <div style={COLS.name}>{activeTab === 'branches' ? 'Branch' : 'Tag'}</div>
              <div style={{ flex: 1 }}>{activeTab === 'branches' ? 'Last commit' : 'Message'}</div>
              <div style={{ ...COLS.updated, textAlign: 'right' }}>Updated</div>
              <div style={{ ...COLS.last, textAlign: 'right' }}>
                {activeTab === 'branches' ? 'Behind | Ahead' : 'Commit'}
              </div>
            </div>
            {activeTab === 'branches'
              ? filteredBranches.map((branch) => (
                  <BranchRow key={branch.name} branch={branch} maxDiff={maxDiff} onNavigate={handleNavigate} />
                ))
              : filteredTags.map((tag) => <TagRow key={tag.name} tag={tag} />)}
          </div>
        )}
        {!isLoading && !error && !isEmpty && (
          <p style={{ margin: '0.75rem 0 0', color: 'var(--text-muted)', fontSize: 12 }}>
            {shownCount.toLocaleString()} {noun}
            {shownCount !== 1 ? (noun === 'branch' ? 'es' : 's') : ''}
            {activeTab === 'branches' ? ' · click a branch to open it in the commit graph' : ''}
          </p>
        )}
      </div>
    </div>
  );
}
