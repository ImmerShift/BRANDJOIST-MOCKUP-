import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Search, X } from 'lucide-react';
import type { SortDirection, SortState } from '../../domain/tableFilters';

export function TableSearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  testId,
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  testId?: string;
  className?: string;
}) {
  return (
    <div className={`relative min-w-0 ${className}`}>
      <Search
        className="w-3.5 h-3.5 text-[#7A799B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        aria-hidden="true"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        data-testid={testId}
        className="w-full rounded-lg border border-[#D9D9E7] bg-white pl-8 pr-7 py-1.5 text-xs text-[#17163F] placeholder:text-[#7A799B] focus:outline-none focus:ring-2 focus:ring-[#1B1464]/20 focus:border-[#1B1464]"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#7A799B] hover:text-[#17163F]"
        >
          <X className="w-3 h-3" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function SortableTh<K extends string>({
  columnKey,
  label,
  sort,
  onSort,
  align = 'left',
  defaultDirection = 'desc',
  className = '',
}: {
  columnKey: K;
  label: string;
  sort: SortState<K>;
  onSort: (key: K, defaultDir: SortDirection) => void;
  align?: 'left' | 'right';
  defaultDirection?: SortDirection;
  className?: string;
}) {
  const active = sort.key === columnKey;
  const ariaSort = active
    ? sort.direction === 'asc'
      ? 'ascending'
      : 'descending'
    : 'none';

  return (
    <th
      aria-sort={ariaSort}
      className={`px-4 py-2.5 font-semibold whitespace-nowrap ${
        align === 'right' ? 'text-right' : 'text-left'
      } ${className}`}
    >
      <button
        type="button"
        onClick={() => onSort(columnKey, defaultDirection)}
        className={`inline-flex items-center gap-1 hover:text-[#17163F] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] rounded ${
          active ? 'text-[#17163F]' : 'text-[#55547A]'
        }`}
      >
        <span>{label}</span>
        {active ? (
          sort.direction === 'asc' ? (
            <ArrowUp className="w-3 h-3 text-[#1B1464]" aria-hidden="true" />
          ) : (
            <ArrowDown className="w-3 h-3 text-[#1B1464]" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 text-[#A2A1BC]" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}
