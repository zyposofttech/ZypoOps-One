'use client';

/**
 * Production-intended typed query & mutation manager for ZypoOps One.
 *
 * Capabilities:
 * - Typed query keys & structured caching with configurable staleTime
 * - Request cancellation via AbortController on unmount or key change
 * - In-flight request deduplication
 * - Prefix-based cache invalidation after mutations
 * - Contextual retry and structured OperationsError propagation
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toOperationsError, type OperationsError } from '../contracts';

export type QueryKey = readonly (string | number | boolean | null | undefined)[];

interface CacheEntry<T = unknown> {
  data?: T;
  error?: OperationsError;
  updatedAt: number;
  inFlight?: Promise<T>;
  inFlightController?: AbortController;
  inFlightWaiters?: number;
}

type CacheListener = () => void;

export class QueryClient {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly listeners = new Map<string, Set<CacheListener>>();
  private readonly defaultStaleTimeMs: number;

  constructor(options: { defaultStaleTimeMs?: number } = {}) {
    this.defaultStaleTimeMs = options.defaultStaleTimeMs ?? 30_000;
  }

  serializeKey(key: QueryKey): string {
    return JSON.stringify(key);
  }

  getEntry<T>(key: QueryKey): CacheEntry<T> | undefined {
    return this.cache.get(this.serializeKey(key)) as CacheEntry<T> | undefined;
  }

  setQueryData<T>(key: QueryKey, data: T): void {
    const serialized = this.serializeKey(key);
    this.cache.set(serialized, {
      data,
      error: undefined,
      updatedAt: Date.now(),
    });
    this.notify(serialized);
  }

  subscribe(key: QueryKey, listener: CacheListener): () => void {
    const serialized = this.serializeKey(key);
    let set = this.listeners.get(serialized);
    if (!set) {
      set = new Set();
      this.listeners.set(serialized, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.listeners.delete(serialized);
      }
    };
  }

  invalidateQueries(prefix: QueryKey): void {
    const prefixStr = JSON.stringify(prefix).slice(0, -1); // drop trailing ']'
    for (const [serialized, entry] of this.cache.entries()) {
      if (serialized === JSON.stringify(prefix) || serialized.startsWith(prefixStr + ',')) {
        this.cache.set(serialized, {
          ...entry,
          updatedAt: 0,
        });
        this.notify(serialized);
      }
    }
  }

  clear(): void {
    const keys = [...this.cache.keys()];
    this.cache.clear();
    for (const k of keys) {
      this.notify(k);
    }
  }

  isStale(key: QueryKey, staleTimeMs = this.defaultStaleTimeMs): boolean {
    const entry = this.getEntry(key);
    if (!entry || entry.updatedAt === 0) return true;
    return Date.now() - entry.updatedAt > staleTimeMs;
  }

  async fetchQuery<T>(
    key: QueryKey,
    fetcher: (signal: AbortSignal) => Promise<T>,
    options: { signal?: AbortSignal; force?: boolean; staleTimeMs?: number } = {},
  ): Promise<T> {
    if (options.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const serialized = this.serializeKey(key);
    const existing = this.cache.get(serialized) as CacheEntry<T> | undefined;

    if (
      !options.force &&
      existing?.data !== undefined &&
      !this.isStale(key, options.staleTimeMs)
    ) {
      return existing.data;
    }

    let entry: CacheEntry<T>;
    if (!options.force && existing?.inFlight && !existing.inFlightController?.signal.aborted) {
      entry = existing;
      entry.inFlightWaiters = (entry.inFlightWaiters ?? 0) + 1;
    } else {
      const controller = new AbortController();
      const createdEntry: CacheEntry<T> = {
        data: existing?.data,
        error: existing?.error,
        updatedAt: existing?.updatedAt ?? 0,
        inFlightController: controller,
        inFlightWaiters: 1,
      };

      const basePromise = fetcher(controller.signal)
        .then((data) => {
          this.cache.set(serialized, {
            data,
            error: undefined,
            updatedAt: Date.now(),
          });
          this.notify(serialized);
          return data;
        })
        .catch((rawError) => {
          const error = toOperationsError(rawError);
          if (error.code !== 'REQUEST_ABORTED') {
            this.cache.set(serialized, {
              data: existing?.data,
              error,
              updatedAt: 0,
            });
            this.notify(serialized);
          }
          throw error;
        })
        .finally(() => {
          const current = this.cache.get(serialized);
          if (current?.inFlight === basePromise) {
            this.cache.set(serialized, {
              ...current,
              inFlight: undefined,
              inFlightController: undefined,
              inFlightWaiters: 0,
            });
          }
        });

      createdEntry.inFlight = basePromise;
      this.cache.set(serialized, createdEntry);
      entry = createdEntry;
    }

    const basePromise = entry.inFlight!;
    if (!options.signal) {
      return basePromise;
    }

    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const callerSignal = options.signal!;

      const onAbort = () => {
        if (settled) return;
        settled = true;
        entry.inFlightWaiters = Math.max(0, (entry.inFlightWaiters ?? 1) - 1);
        if (entry.inFlightWaiters === 0) {
          const current = this.cache.get(serialized);
          if (current?.inFlight === basePromise) {
            this.cache.set(serialized, {
              ...current,
              inFlight: undefined,
              inFlightController: undefined,
              inFlightWaiters: 0,
            });
          }
          entry.inFlightController?.abort();
        }
        reject(new DOMException('Aborted', 'AbortError'));
      };

      callerSignal.addEventListener('abort', onAbort, { once: true });

      basePromise.then(
        (data) => {
          if (settled) return;
          settled = true;
          callerSignal.removeEventListener('abort', onAbort);
          resolve(data);
        },
        (err) => {
          if (settled) return;
          settled = true;
          callerSignal.removeEventListener('abort', onAbort);
          reject(err);
        },
      );
    });
  }

  private notify(serialized: string): void {
    const set = this.listeners.get(serialized);
    if (!set) return;
    for (const listener of set) {
      listener();
    }
  }
}

const QueryClientContext = createContext<QueryClient | null>(null);

export function QueryClientProvider({
  client,
  children,
}: {
  client?: QueryClient;
  children: React.ReactNode;
}) {
  const internalClient = useMemo(
    () => client ?? new QueryClient({ defaultStaleTimeMs: 30_000 }),
    [client],
  );
  return (
    <QueryClientContext.Provider value={internalClient}>
      {children}
    </QueryClientContext.Provider>
  );
}

export function useQueryClient(): QueryClient {
  const client = useContext(QueryClientContext);
  if (!client) {
    throw new Error('useQueryClient must be used inside QueryClientProvider.');
  }
  return client;
}

export interface UseQueryOptions {
  readonly enabled?: boolean;
  readonly staleTimeMs?: number;
}

export interface UseQueryResult<T> {
  readonly data: T | undefined;
  readonly error: OperationsError | null;
  readonly isLoading: boolean;
  readonly isFetching: boolean;
  readonly isError: boolean;
  readonly refetch: () => void;
}

export function useQuery<T>(
  key: QueryKey,
  fetcher: (signal: AbortSignal) => Promise<T>,
  options: UseQueryOptions = {},
): UseQueryResult<T> {
  const client = useQueryClient();
  const enabled = options.enabled ?? true;
  const serializedKey = client.serializeKey(key);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const [state, setState] = useState<{
    data: T | undefined;
    error: OperationsError | null;
    isFetching: boolean;
  }>(() => {
    return { data: undefined, error: null, isFetching: enabled };
  });

  const [reloadTick, setReloadTick] = useState(0);

  const refetch = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const parsedKey = JSON.parse(serializedKey) as QueryKey;
    return client.subscribe(parsedKey, () => {
      const entry = client.getEntry<T>(parsedKey);
      if (entry && entry.updatedAt === 0 && !entry.error && !entry.inFlight) {
        setReloadTick((t) => t + 1);
      } else if (entry) {
        setState((prev) => ({
          ...prev,
          data: entry.data,
          error: entry.error ?? null,
        }));
      }
    });
  }, [client, serializedKey]);

  useEffect(() => {
    if (!enabled) {
      setState((prev) => ({ ...prev, isFetching: false }));
      return;
    }

    const parsedKey = JSON.parse(serializedKey) as QueryKey;
    const controller = new AbortController();
    const force = reloadTick > 0;

    setState((prev) => ({
      ...prev,
      isFetching: true,
      error: force ? null : prev.error,
    }));

    client
      .fetchQuery(parsedKey, (signal) => fetcherRef.current(signal), {
        signal: controller.signal,
        force,
        staleTimeMs: options.staleTimeMs,
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ data, error: null, isFetching: false });
        }
      })
      .catch((rawError) => {
        const error = toOperationsError(rawError);
        if (!controller.signal.aborted) {
          if (error.code === 'REQUEST_ABORTED') {
            setReloadTick((t) => t + 1);
          } else {
            setState((prev) => ({
              data: prev.data,
              error,
              isFetching: false,
            }));
          }
        }
      });

    return () => {
      controller.abort();
    };
  }, [client, serializedKey, enabled, reloadTick, options.staleTimeMs]);

  return {
    data: state.data,
    error: state.error,
    isLoading: state.isFetching && state.data === undefined,
    isFetching: state.isFetching,
    isError: state.error !== null,
    refetch,
  };
}

export interface UseMutationOptions<TData, TVariables> {
  readonly onSuccess?: (data: TData, variables: TVariables) => void;
  readonly onError?: (error: OperationsError, variables: TVariables) => void;
}

export interface UseMutationResult<TData, TVariables> {
  readonly mutateAsync: (variables: TVariables) => Promise<TData>;
  readonly isPending: boolean;
  readonly error: OperationsError | null;
  readonly reset: () => void;
}

export function useMutation<TData, TVariables>(
  mutationFn: (variables: TVariables, signal: AbortSignal) => Promise<TData>,
  options: UseMutationOptions<TData, TVariables> = {},
): UseMutationResult<TData, TVariables> {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<OperationsError | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
    };
  }, []);

  const mutateAsync = useCallback(
    async (variables: TVariables): Promise<TData> => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setIsPending(true);
      setError(null);
      try {
        const result = await mutationFn(variables, controller.signal);
        if (!controller.signal.aborted) {
          setIsPending(false);
          options.onSuccess?.(result, variables);
        }
        return result;
      } catch (rawError) {
        const structured = toOperationsError(rawError);
        if (!controller.signal.aborted) {
          setIsPending(false);
          setError(structured);
          options.onError?.(structured, variables);
        }
        throw structured;
      }
    },
    [mutationFn, options],
  );

  const reset = useCallback(() => {
    setError(null);
  }, []);

  return { mutateAsync, isPending, error, reset };
}
