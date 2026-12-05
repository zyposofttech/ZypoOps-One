'use client';

import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface DataTableProps {
  headers: readonly string[];
  caption: string;
  children: ReactNode;
}

export function DataTable({ headers, caption, children }: DataTableProps) {
  return (
    <div
      className="table-scroll"
      role="region"
      aria-label={caption}
      tabIndex={0}
    >
      <table>
        <caption className="sr">{caption}</caption>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export interface PaginationProps {
  page: number;
  pageSize: number;
  pageCount: number;
  total: number;
  itemLabel: string;
  onPageChange: (nextPage: number) => void;
}

export function Pagination({
  page,
  pageSize,
  pageCount,
  total,
  itemLabel,
  onPageChange,
}: PaginationProps) {
  const start = total ? page * pageSize + 1 : 0;
  const end = Math.min((page + 1) * pageSize, total);

  return (
    <footer className="table-footer">
      <span aria-live="polite">
        {start}–{end} of {total} {itemLabel}
      </span>
      <div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Previous page"
          disabled={page <= 0}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        <span>
          {page + 1} / {Math.max(1, pageCount)}
        </span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Next page"
          disabled={page + 1 >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </footer>
  );
}
