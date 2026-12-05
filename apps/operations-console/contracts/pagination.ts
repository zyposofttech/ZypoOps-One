/**
 * Canonical pagination, filtering, and sorting contracts for Operations Console queries.
 * Mirrors backend cursor bounds (1-100) while supporting deterministic table paging.
 */

export type SortDirection = 'asc' | 'desc';

export interface PageQuery {
  readonly page?: number;
  readonly pageSize?: number;
  readonly cursor?: string;
  readonly search?: string;
  readonly filter?: string;
  readonly sortBy?: 'id' | 'name' | 'status';
  readonly sortDirection?: SortDirection;
}

export interface PaginatedResult<T> {
  readonly items: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly pageCount: number;
  readonly nextCursor: string | null;
  readonly source: 'api' | 'dev-fixture';
}
