import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';

interface QueryState<T> {
  data: T | null;
  error: string | null;
  /** True only for the very first load — used to show skeletons. */
  loading: boolean;
  /** True while any fetch (including a background refresh) is in flight. */
  fetching: boolean;
}

/**
 * Minimal data-fetching hook: aborts superseded requests, keeps the previous
 * data visible while refreshing, and exposes a manual `refetch`.
 *
 * `deps` controls when the query re-runs — treat it like useEffect deps.
 */
export function useApiQuery<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: unknown[],
  options: { enabled?: boolean } = {},
) {
  const enabled = options.enabled ?? true;
  const [state, setState] = useState<QueryState<T>>({
    data: null,
    error: null,
    loading: enabled,
    fetching: false,
  });

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  const run = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setState((prev) => ({ ...prev, fetching: true, error: null, loading: prev.data === null }));

    try {
      const data = await fetcherRef.current(controller.signal);
      if (controller.signal.aborted || !mountedRef.current) return;
      setState({ data, error: null, loading: false, fetching: false });
    } catch (error) {
      if (controller.signal.aborted || !mountedRef.current) return;
      if ((error as Error)?.name === 'AbortError') return;
      const message =
        error instanceof ApiError ? error.message : ((error as Error)?.message ?? 'Something went wrong');
      setState((prev) => ({ ...prev, error: message, loading: false, fetching: false }));
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setState((prev) => ({ ...prev, loading: false }));
      return;
    }
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled, run]);

  /** Optimistically replace the cached data without refetching. */
  const setData = useCallback((updater: T | ((prev: T | null) => T)) => {
    setState((prev) => ({
      ...prev,
      data: typeof updater === 'function' ? (updater as (p: T | null) => T)(prev.data) : updater,
    }));
  }, []);

  return { ...state, refetch: run, setData };
}
