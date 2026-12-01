"use client";

import { useCallback, useMemo, useState } from "react";
import { Check, ChevronsUpDown, Search, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ReportMultiSelectOption } from "@/lib/accounts/report-multi-filter-utils";
import {
  ACCOUNTS_FILTER_CONTROL_CLASS,
  ACCOUNTS_FILTER_LABEL_CLASS,
} from "@/lib/accounts/accounts-typography";

export function ReportSingleSelect({
  label,
  value,
  onChange,
  options,
  placeholder = "Select…",
  allLabel = "All",
  allowClear = true,
  className,
  minWidthClass = "min-w-[180px]",
  disabled,
  loading,
  grouped = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReportMultiSelectOption[];
  placeholder?: string;
  allLabel?: string;
  allowClear?: boolean;
  className?: string;
  minWidthClass?: string;
  disabled?: boolean;
  loading?: boolean;
  grouped?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const selectedOption = useMemo(() => {
    if (!value || value === "all") return null;
    return options.find((o) => o.value === value) ?? null;
  }, [options, value]);

  const displayLabel = selectedOption?.label ?? allLabel ?? placeholder;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = `${o.label} ${o.searchText ?? ""} ${o.value}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, search]);

  const groupedOptions = useMemo(() => {
    if (!grouped) return null;
    const map = new Map<string, ReportMultiSelectOption[]>();
    for (const opt of filtered) {
      const g = opt.group ?? "Other";
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(opt);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filtered, grouped]);

  const handleSelect = useCallback(
    (selectedValue: string) => {
      onChange(selectedValue);
      setOpen(false);
      setSearch("");
    },
    [onChange]
  );

  const handleClear = useCallback(() => {
    onChange("");
    setSearch("");
  }, [onChange]);

  const isAllSelected = !value || value === "all";

  return (
    <div className={cn("space-y-0.5 flex-shrink-0", minWidthClass, className)}>
      <span className={ACCOUNTS_FILTER_LABEL_CLASS}>{label}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled || loading}
            className={cn(
              ACCOUNTS_FILTER_CONTROL_CLASS,
              "mt-0 w-full px-2.5 text-left inline-flex items-center justify-between gap-1.5",
              "border rounded-md bg-background transition-colors",
              !isAllSelected
                ? "border-brand-300 bg-brand-50/50 hover:bg-brand-50"
                : "border-border hover:bg-muted/30",
              "disabled:opacity-50 disabled:pointer-events-none",
            )}
          >
            <span className={cn("truncate text-xs", isAllSelected && "text-muted-foreground font-normal")}>
              {loading ? "Loading…" : displayLabel}
            </span>
            <span className="flex items-center gap-0.5 flex-shrink-0">
              {!isAllSelected && allowClear && !disabled && (
                <span
                  role="button"
                  tabIndex={0}
                  className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleClear();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      handleClear();
                    }
                  }}
                  aria-label={`Clear ${label}`}
                >
                  <X className="w-3 h-3" />
                </span>
              )}
              <ChevronsUpDown className="w-3.5 h-3.5 text-muted-foreground" />
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="p-0 w-fit min-w-[var(--radix-popover-trigger-width)] max-w-[min(100vw-1.5rem,24rem)]"
        >
          <div className="p-2 border-b border-border">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-[7px] text-muted-foreground pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search…"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-border bg-background focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </div>
          </div>
          <div className="max-h-[280px] overflow-y-auto py-1">
            {/* All option */}
            {allLabel && !search && (
              <button
                type="button"
                onClick={() => handleSelect("")}
                className={cn(
                  "flex w-full items-start justify-between gap-2 px-3 py-1.5 text-xs text-left rounded-sm transition-colors",
                  isAllSelected ? "bg-brand-50 text-brand-800 font-medium" : "hover:bg-muted/60 text-foreground",
                )}
              >
                <span className="whitespace-nowrap leading-snug">{allLabel}</span>
                {isAllSelected && <Check className="w-3.5 h-3.5 text-brand-600 mt-0.5 flex-shrink-0" />}
              </button>
            )}

            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-xs text-muted-foreground text-center">No options found</p>
            ) : grouped && groupedOptions ? (
              groupedOptions.map(([group, items]) => (
                <div key={group}>
                  <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    {group}
                  </p>
                  {items.map((opt) => {
                    const isSelected = value === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        title={opt.label}
                        onClick={() => handleSelect(opt.value)}
                        className={cn(
                          "flex w-full items-start justify-between gap-2 px-3 py-1.5 text-xs text-left rounded-sm transition-colors",
                          isSelected ? "bg-brand-50 text-brand-800 font-medium" : "hover:bg-muted/60 text-foreground",
                        )}
                      >
                        <span className="whitespace-nowrap leading-snug pr-1">{opt.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-brand-600 mt-0.5 flex-shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              ))
            ) : (
              filtered.map((opt) => {
                const isSelected = value === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    title={opt.label}
                    onClick={() => handleSelect(opt.value)}
                    className={cn(
                      "flex w-full items-start justify-between gap-2 px-3 py-1.5 text-xs text-left rounded-sm transition-colors",
                      isSelected ? "bg-brand-50 text-brand-800 font-medium" : "hover:bg-muted/60 text-foreground",
                    )}
                  >
                    <span className="whitespace-nowrap leading-snug pr-1">{opt.label}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-brand-600 mt-0.5 flex-shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
