"use client";

import React, { useState, useEffect, useMemo } from "react";
import { ChevronDown, ChevronUp, ChevronsUpDown, Search, SlidersHorizontal, Plus, Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { AccountsExportMenu } from "@/components/accounts/AccountsExportMenu";
import { ColumnConfig, FilterState, SortState, MasterListingProps } from "./types";
import { FilterPopover } from "./FilterPopover";
import { DateRangeFilter } from "./DateRangeFilter";
import { AuditFilterPopover } from "./AuditFilterPopover";
import { ActionMenu } from "./ActionMenu";
import { Pagination } from "./Pagination";
import { EmptyState } from "./EmptyState";
import { LoadingState } from "./LoadingState";
import { ListingTruncateCell } from "./ListingTruncateCell";
import {
  listingBodyCellStyle,
  listingHeaderCellStyle,
  listingShouldTruncate,
} from "./headerColumnStyle";
import {
  isWarehouseColumnKey,
  WAREHOUSE_COLUMN_WIDTH,
} from "./long-name-column";

function resolveListingColumnWidth(col: { key: string; width?: string }): string | undefined {
  if (isWarehouseColumnKey(col.key)) return WAREHOUSE_COLUMN_WIDTH;
  return col.width;
}

export function MasterListing<T = any>({
  columns,
  data,
  loading = false,
  totalRecords,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onSortChange,
  onFilterChange,
  actions,
  rowKey = (row: any) => row.id || JSON.stringify(row),
  emptyMessage = "records",
  onAdd,
  addLabel = "Add New",
  onExport,
  exportMenuItems,
  onExportExcel,
  onExportPdf,
  searchPlaceholder = "Search...",
  hideSearch = false,
  currentFilters,
  currentSort,
  onOpenFilter,
  onPageJumpError,
}: MasterListingProps<T>) {
  // Sort State
  const [sortState, setSortState] = useState<SortState>({
    key: "",
    direction: "none",
  });

  // Filter State (draft in UI; parent applies to API on explicit actions)
  const [filters, setFilters] = useState<FilterState>({});
  const [searchDraft, setSearchDraft] = useState("");

  // Sync with currentProps if provided
  useEffect(() => {
    if (currentSort) setSortState(currentSort);
  }, [currentSort]);

  useEffect(() => {
    if (currentFilters) {
      setFilters(currentFilters);
      setSearchDraft(String(currentFilters.search ?? ""));
    }
  }, [currentFilters]);

  const applySearch = React.useCallback(() => {
    const trimmed = searchDraft.trim();
    const current = String(filters.search ?? "").trim();
    if (trimmed === current) return;

    const nextFilters = { ...filters };
    if (trimmed) {
      nextFilters.search = trimmed;
    } else {
      delete nextFilters.search;
    }
    setFilters(nextFilters);
    onFilterChange(nextFilters);
  }, [searchDraft, filters, onFilterChange]);

  // Debounced search — list API fires after user stops typing
  useEffect(() => {
    const timer = window.setTimeout(() => {
      applySearch();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [searchDraft, applySearch]);

  // Handle Sort Click
  const handleSort = (key: string) => {
    let nextDirection: "asc" | "desc" | "none" = "asc";
    if (sortState.key === key) {
      if (sortState.direction === "asc") nextDirection = "desc";
      else if (sortState.direction === "desc") nextDirection = "none";
    }
    
    const nextState: SortState = {
      key: nextDirection === "none" ? "" : key,
      direction: nextDirection,
    };
    
    setSortState(nextState);
    onSortChange(nextState);
  };

  // Handle Individual Filter Change
  const handleFilterItemChange = (key: string, value: any) => {
    const nextFilters = { ...filters };
    if (value === undefined || (Array.isArray(value) && value.length === 0)) {
      delete nextFilters[key];
    } else {
      nextFilters[key] = value;
    }
    setFilters(nextFilters);
    onFilterChange(nextFilters);
  };

  // Clear All Filters
  const handleClearAllFilters = () => {
    setFilters({});
    setSearchDraft("");
    onFilterChange({});
  };

  // Check if any filter is active
  const isFiltered = Object.keys(filters).length > 0;

  // Filterable columns
  const filterableColumns = useMemo(() => {
    return columns.filter((col) => col.filterable);
  }, [columns]);

  return (
    <div className="space-y-4">
      {/* Top Action Bar / Tool Bar */}
      <div className="flex items-center gap-2 flex-wrap">
        {!hideSearch && (
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-[9px] text-muted-foreground pointer-events-none" />
            <Input
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") applySearch();
              }}
              placeholder={searchPlaceholder}
              className="pl-8 h-8 text-xs rounded-lg"
            />
          </div>
        )}

        {/* Clear Filters Button */}
        {isFiltered && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleClearAllFilters}
            className="h-8 text-xs text-brand-600 hover:text-brand-700 hover:bg-brand-50 gap-1.5 font-medium rounded-lg"
          >
            <X className="w-3.5 h-3.5" /> Clear All Filters
          </Button>
        )}

        {/* Right aligned actions (Add, Export) */}
        <div className="ml-auto flex items-center gap-2">
          {exportMenuItems && exportMenuItems.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1.5 border-border text-muted-foreground hover:bg-muted font-medium rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" /> Export
                  <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {exportMenuItems.map((item) => (
                  <DropdownMenuItem
                    key={item.label}
                    className="text-xs"
                    onClick={() => {
                      void item.onClick();
                    }}
                  >
                    {item.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : onExportExcel || onExportPdf ? (
            <AccountsExportMenu
              onExcel={onExportExcel}
              onPdf={onExportPdf}
            />
          ) : onExport ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onExport}
              className="h-8 text-xs gap-1.5 border-border text-muted-foreground hover:bg-muted font-medium rounded-lg"
            >
              <Download className="w-3.5 h-3.5" /> Export
            </Button>
          ) : null}
          {onAdd && (
            <Button
              size="sm"
              onClick={onAdd}
              className="h-8 text-xs bg-brand-600 hover:bg-brand-700 text-white gap-1.5 font-medium rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" /> {addLabel}
            </Button>
          )}
        </div>
      </div>

      {/* Table Container */}
      <div className="master-listing-table-shell">
        <div className="overflow-x-auto">
          <table className="w-full min-w-full border-collapse">
            <thead>
              <tr className="master-listing-thead-row">
                {columns.map((col) => {
                  const isSorted = sortState.key === col.key;
                  const isSticky = col.sticky;
                  const columnWidth = resolveListingColumnWidth(col);

                  return (
                    <th
                      key={col.key}
                      onClick={() => col.sortable && handleSort(col.key)}
                      style={listingHeaderCellStyle({
                        width: columnWidth,
                        header: col.header,
                        sortable: col.sortable,
                        filterable: col.filterable,
                      })}
                      title={col.header}
                      className={cn(
                        "px-4 py-2.5 text-xs font-semibold text-foreground select-none whitespace-nowrap master-listing-th",
                        col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : "text-left",
                        col.sortable && "cursor-pointer hover:bg-muted/60 transition-colors",
                        isSorted && "master-listing-th-sorted",
                        isSticky && (isSorted ? "master-listing-th-sticky-sorted" : "master-listing-th-sticky"),
                      )}
                    >
                      <div
                        className={cn(
                          "flex items-center gap-0.5",
                          col.align === "center" && "justify-center",
                          col.align === "right" && "justify-end"
                        )}
                      >
                        <span className={cn(isSorted ? "text-brand-700 font-bold" : "text-foreground")}>
                          {col.header}
                        </span>
                        {col.sortable && (
                          <span className="flex-shrink-0">
                            {isSorted ? (
                              sortState.direction === "asc" ? (
                                <ChevronUp className="w-3 h-3 text-brand-600" />
                              ) : (
                                <ChevronDown className="w-3 h-3 text-brand-600" />
                              )
                            ) : (
                              <ChevronsUpDown className="w-3 h-3 text-muted-foreground/40 group-hover:text-muted-foreground transition-colors" />
                            )}
                          </span>
                        )}
                        {col.filterable && (
                          <span 
                            className="flex-shrink-0" 
                            onClick={(e) => e.stopPropagation()}
                          >
                            {col.filterType === "date" ? (
                              <DateRangeFilter
                                header={col.header}
                                value={filters[col.key] as any}
                                onChange={(val) => handleFilterItemChange(col.key, val)}
                              />
                            ) : col.filterType === "audit" ? (
                              <AuditFilterPopover
                                header={col.header}
                                value={filters[col.key] as any}
                                onChange={(val) => handleFilterItemChange(col.key, val)}
                                userOptions={col.auditUserOptions}
                                onOpen={onOpenFilter ? () => onOpenFilter(col.key) : undefined}
                              />
                            ) : (
                              <FilterPopover
                                column={col}
                                value={filters[col.key]}
                                onChange={(val) => handleFilterItemChange(col.key, val)}
                                onOpen={onOpenFilter ? () => onOpenFilter(col.key) : undefined}
                              />
                            )}
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}
                {actions && actions.length > 0 && (
                  <th
                    aria-label="Actions"
                    className="master-listing-th-sticky w-11 min-w-[2.75rem] max-w-[2.75rem] px-2 py-2.5 text-center text-xs font-semibold text-foreground"
                  >
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <LoadingState cols={columns.length + (actions && actions.length > 0 ? 1 : 0)} />
              ) : data.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length + (actions && actions.length > 0 ? 1 : 0)}
                    className="p-0 border-none"
                  >
                    <EmptyState
                      isSearch={isFiltered}
                      onClearFilters={handleClearAllFilters}
                      emptyMessage={emptyMessage}
                      onAdd={onAdd}
                    />
                  </td>
                </tr>
              ) : (
                data.map((row, index) => {
                  const key = rowKey(row);
                  return (
                    <tr
                      key={key}
                      className="master-listing-row group"
                    >
                      {columns.map((col) => {
                        const cellVal = (row as any)[col.key];
                        const isSticky = col.sticky;
                        const columnWidth = resolveListingColumnWidth(col);
                        const shouldWrap =
                          col.wrap ?? isWarehouseColumnKey(col.key);
                        // Truncate long text by default; keep amounts/dates/status/warehouse fully visible.
                        const shouldTruncate = shouldWrap
                          ? false
                          : listingShouldTruncate({
                              truncate: col.truncate,
                              align: col.align,
                              filterType: col.filterType,
                              key: col.key,
                            });

                        const rawContent = col.render ? (
                          col.render(cellVal, row, index)
                        ) : (
                          <span className={cn(col.key === "code" && "font-mono font-semibold text-brand-700")}>
                            {cellVal !== undefined && cellVal !== null ? String(cellVal) : "—"}
                          </span>
                        );

                        const tooltipFromCol = col.tooltipText?.(cellVal, row, index);
                        const tooltipFallback =
                          !col.render &&
                          cellVal !== undefined &&
                          cellVal !== null &&
                          (typeof cellVal === "string" || typeof cellVal === "number")
                            ? String(cellVal)
                            : undefined;

                        return (
                          <td
                            key={col.key}
                            style={listingBodyCellStyle({
                              width: columnWidth,
                              truncate: shouldTruncate,
                            })}
                            className={cn(
                              "px-4 py-2.5 text-xs text-foreground",
                              shouldWrap
                                ? "whitespace-normal break-words align-top"
                                : "whitespace-nowrap",
                              shouldTruncate && "overflow-hidden",
                              col.align === "center" && "text-center",
                              col.align === "right" && "text-right",
                              isSticky && "master-listing-td-sticky",
                            )}
                          >
                            {shouldTruncate ? (
                              <ListingTruncateCell text={tooltipFromCol ?? tooltipFallback}>
                                {rawContent}
                              </ListingTruncateCell>
                            ) : (
                              rawContent
                            )}
                          </td>
                        );
                      })}
                      {actions && actions.length > 0 && (
                        <td className="master-listing-td-sticky w-11 min-w-[2.75rem] max-w-[2.75rem] px-2 py-2.5 text-center">
                          <ActionMenu actions={actions} row={row} />
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer / Pagination */}
        <Pagination
          page={page}
          pageSize={pageSize}
          totalRecords={totalRecords}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
          onPageJumpError={onPageJumpError}
        />
      </div>
    </div>
  );
}
