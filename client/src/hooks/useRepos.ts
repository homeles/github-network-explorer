import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState, useEffect } from 'react';
import { api } from '../lib/api.js';
import type { UserRepo, ReposPage, ReposSearchPage } from '../lib/api.js';

/** @deprecated Use useOrgRepos instead */
export function useRepos(enabled = true) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['repos'],
    queryFn: () => api.repos.list(),
    staleTime: 2 * 60 * 1000,
    enabled,
  });

  return {
    repos: (data as UserRepo[] | undefined) ?? [],
    isLoading,
    error,
    refetch,
  };
}

export function useOrgs(enabled = true) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['orgs'],
    queryFn: () => api.orgs.list(),
    staleTime: 5 * 60 * 1000,
    enabled,
  });

  return {
    orgs: data ?? [],
    isLoading,
    error,
  };
}

export function useOrgRepos(owner: string | null, userLogin: string | null, enabled = true) {
  const [page, setPage] = useState(1);
  const [accumulatedRepos, setAccumulatedRepos] = useState<UserRepo[]>([]);
  const [hasNextPage, setHasNextPage] = useState(false);

  const isPersonal = owner === null || owner === userLogin;

  // Stable key for the "effective owner" so we only reset when the actual
  // data source changes, not when flipping between null and userLogin
  // (both of which resolve to the same "personal" repos endpoint).
  const effectiveOwner = isPersonal ? '__personal__' : owner;

  // Reset when the effective owner changes
  useEffect(() => {
    setPage(1);
    setAccumulatedRepos([]);
    setHasNextPage(false);
  }, [effectiveOwner]);

  const { data, isLoading, error } = useQuery<ReposPage>({
    queryKey: isPersonal ? ['repos-paged', page] : ['org-repos', owner, page],
    queryFn: () =>
      isPersonal
        ? api.repos.listPaged(page, 30)
        : api.orgs.repos(owner!, page, 30),
    staleTime: 2 * 60 * 1000,
    enabled: enabled && (isPersonal || owner !== null),
  });

  useEffect(() => {
    if (!data) return;
    if (page === 1) {
      setAccumulatedRepos(data.repos);
    } else {
      setAccumulatedRepos((prev) => [...prev, ...data.repos]);
    }
    setHasNextPage(data.has_next_page);
  }, [data, page]);

  function loadMore() {
    if (hasNextPage) {
      setPage((p) => p + 1);
    }
  }

  return {
    repos: accumulatedRepos,
    isLoading,
    error,
    hasNextPage,
    loadMore,
    page,
  };
}

/** Returns `value` after it has stopped changing for `delayMs`. */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

/**
 * Server-side search of one owner's repositories by name. Used when the owner
 * has more repos than we want to page through in the browser (orgs can have
 * tens of thousands). `query` should already be debounced by the caller.
 */
export function useRepoSearch(owner: string | null, query: string, enabled = true) {
  const term = query.trim();
  const active = enabled && !!owner && term.length > 0;

  const result = useInfiniteQuery<ReposSearchPage>({
    queryKey: ['repo-search', owner?.toLowerCase(), term.toLowerCase()],
    queryFn: ({ pageParam, signal }) => api.repos.search(owner!, term, pageParam as number, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.has_next_page ? last.page + 1 : undefined),
    enabled: active,
    staleTime: 60 * 1000,
    retry: false,
  });

  const repos: UserRepo[] = [];
  const seen = new Set<string>();
  for (const p of result.data?.pages ?? []) {
    for (const r of p.repos) {
      const key = r.full_name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        repos.push(r);
      }
    }
  }
  const first = result.data?.pages[0];

  return {
    active,
    repos,
    totalCount: first?.total_count ?? 0,
    incomplete: first?.incomplete_results ?? false,
    isLoading: active && result.isLoading,
    isFetchingNextPage: result.isFetchingNextPage,
    hasNextPage: result.hasNextPage,
    fetchNextPage: () => void result.fetchNextPage(),
    error: result.error as Error | null,
  };
}
