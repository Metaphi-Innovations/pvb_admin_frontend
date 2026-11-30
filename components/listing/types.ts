import React from "react";

export type FilterType = "text" | "dropdown" | "date" | "audit";

export interface ColumnConfig<T = any> {
  key: string;
  header: string;
  sortable?: boolean;
  filterable?: boolean;
  filterType?: FilterType;
  filterOptions?: { label: string; value: string }[]; // For dropdown filters
  /**
   * Dropdown multi-select. Default: true for filterType "dropdown".
   * Set false to force single-select.
   */
  filterMultiple?: boolean;
  /** Optional width/class for the filter popover (e.g. long warehouse names). */
  filterPopoverClassName?: string;
  /** When true, filter option labels wrap so full text is visible. */
  filterWrapOptions?: boolean;
  auditUserOptions?: { label: string; value: string }[]; // For audit user picker
  sticky?: boolean; // e.g. for actions
  width?: string;
  align?: "left" | "center" | "right";
  /**
   * When true, overflowing cell text is truncated and the full value is shown
   * in a tooltip. Defaults to true for left/center text columns; defaults to
   * false for right-aligned columns (amounts/qty) and status/actions/audit.
   */
  truncate?: boolean;
  /** When true, cell text wraps instead of staying on one line (implies no truncate). */
  wrap?: boolean;
  /** Optional explicit tooltip text; defaults to the cell's text content. */
  tooltipText?: (value: any, row: T, index: number) => string | null | undefined;
  render?: (value: any, row: T, index: number) => React.ReactNode;
}

export interface DateRange {
  fromDate: string;
  toDate: string;
}

/** Created/Updated column filter: user and/or date range (combinable). */
export interface AuditFilterValue {
  user?: string;
  fromDate?: string;
  toDate?: string;
}

export type FilterValue = string | string[] | DateRange | AuditFilterValue;

export interface FilterState {
  [key: string]: FilterValue;
}

export interface SortState {
  key: string;
  direction: "asc" | "desc" | "none";
}

/** Open master lists with newest records first; no column is pre-selected. */
export const DEFAULT_MASTER_LIST_SORT: SortState = { key: "", direction: "none" };

export interface ActionItemConfig<T = any> {
  label: string;
  action: string;
  icon?: React.ComponentType<any>;
  onClick?: (row: T) => void;
  variant?: "default" | "destructive";
  disabled?: (row: T) => boolean;
  hide?: (row: T) => boolean;
  /** Nested submenu items (e.g. Download Challan → With/Without Goods Value). */
  children?: Omit<ActionItemConfig<T>, "children">[];
}

export interface MasterListingProps<T = any> {
  columns: ColumnConfig<T>[];
  data: T[];
  loading?: boolean;
  totalRecords: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  onSortChange: (sort: SortState) => void;
  onFilterChange: (filters: FilterState) => void;
  actions?: ActionItemConfig<T>[];
  rowKey?: (row: T) => string;
  emptyMessage?: string;
  onAdd?: () => void;
  addLabel?: string;
  onExport?: () => void;
  /**
   * When set, shows an Export dropdown with these actions
   * (takes precedence over onExport / onExportExcel+Pdf).
   */
  exportMenuItems?: Array<{
    label: string;
    onClick: () => void | Promise<void>;
  }>;
  /** When set with onExportPdf, shows Excel/PDF export menu instead of a single Export button. */
  onExportExcel?: () => void;
  onExportPdf?: () => void;
  searchPlaceholder?: string;
  hideSearch?: boolean;
  // State from parent to keep track of current filters/sorting if controlled
  currentFilters?: FilterState;
  currentSort?: SortState;
  onOpenFilter?: (columnKey: string) => void;
  onPageJumpError?: (message: string) => void;
}
