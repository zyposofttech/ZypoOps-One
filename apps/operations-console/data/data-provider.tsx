'use client';

/**
 * Application data layer provider combining AppConfig, OperationsApiClient,
 * and QueryClientProvider.
 *
 * Never silently falls back to synthetic fixtures when running in 'api' mode.
 */

import { createContext, useContext, useMemo } from 'react';
import { getAppConfig, type AppConfig } from '../config/app-config';
import {
  HttpOperationsApiClient,
  type OperationsApiClient,
} from '../contracts';
import { DevFixtureOperationsApiClient } from './fixtures/dev-fleet-fixture';
import { QueryClient, QueryClientProvider } from './query-client';

interface DataLayerContextValue {
  readonly config: AppConfig;
  readonly client: OperationsApiClient;
  readonly isFixtureMode: boolean;
}

const DataLayerContext = createContext<DataLayerContextValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const value = useMemo<DataLayerContextValue>(() => {
    const config = getAppConfig();
    const client: OperationsApiClient =
      config.dataSourceMode === 'dev-fixture'
        ? new DevFixtureOperationsApiClient()
        : new HttpOperationsApiClient(config);

    return {
      config,
      client,
      isFixtureMode: config.dataSourceMode === 'dev-fixture',
    };
  }, []);

  const queryClient = useMemo(
    () => new QueryClient({ defaultStaleTimeMs: 30_000 }),
    [],
  );

  return (
    <DataLayerContext.Provider value={value}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </DataLayerContext.Provider>
  );
}

export function useDataLayer(): DataLayerContextValue {
  const ctx = useContext(DataLayerContext);
  if (!ctx) {
    throw new Error('useDataLayer must be used within DataProvider.');
  }
  return ctx;
}

export function useOperationsApi(): OperationsApiClient {
  return useDataLayer().client;
}
