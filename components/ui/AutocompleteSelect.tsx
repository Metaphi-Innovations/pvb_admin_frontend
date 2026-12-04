"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { Check, ChevronsUpDown, X, Search } from "lucide-react";

function handleScrollableWheel(event: React.WheelEvent<HTMLElement>) {
  const current = event.currentTarget;
  if (current.scrollHeight <= current.clientHeight) return;

  const atTop = current.scrollTop <= 0;
  const atBottom = current.scrollTop + current.clientHeight >= current.scrollHeight - 1;
  const scrollingUp = event.deltaY < 0;
  const scrollingDown = event.deltaY > 0;

  if ((scrollingUp && atTop) || (scrollingDown && atBottom)) return;

  event.preventDefault();
  event.stopPropagation();
  current.scrollTop += event.deltaY;
}

// Option item configuration interface
export interface AutocompleteOption {
  value: string;
  label: string;
  sublabel?: string;
  searchText?: string;
  icon?: React.ReactNode;
  trailing?: React.ReactNode;
  disabled?: boolean;
}

interface AutocompleteSelectProps {
  options: AutocompleteOption[];
  value: string | string[];
  onChange: (value: any) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  /** When false, hides the search input (useful for short hardcoded option lists). Default true. */
  searchable?: boolean;
  disabled?: boolean;
  error?: boolean;
  multiple?: boolean;
  /**
   * When true, selection is held as a draft and only committed via the Done button.
   * Closing the popover without Done discards draft changes.
   */
  confirmOnDone?: boolean;
  className?: string;
  /** Extra classes on the dropdown panel (e.g. min-w for narrow table cells). */
  popoverClassName?: string;
  /**
   * When true, shows the full option/selected label on hover (native title tooltip).
   * Useful for long names that may still truncate in the list or trigger.
   */
  showLabelTooltip?: boolean;
  /** When true, option labels wrap instead of truncating to one line. */
  wrapLabels?: boolean;
  renderTriggerLabel?: (selectedOptions: AutocompleteOption | AutocompleteOption[]) => React.ReactNode;
  onBlur?: () => void;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "data-pr-field"?: string;
}

const ROW_HEIGHT_PX = 40;
const LIST_VIEWPORT_PX = 288; // ~max-h 18rem
const VIRTUALIZE_THRESHOLD = 40;
const OVERSCAN = 8;

export function AutocompleteSelect({
  options,
  value,
  onChange,
  placeholder = "Select...",
  searchPlaceholder = "Search...",
  searchable = true,
  disabled = false,
  error = false,
  multiple = false,
  confirmOnDone = false,
  className,
  popoverClassName,
  showLabelTooltip = false,
  wrapLabels = false,
  renderTriggerLabel,
  onBlur,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  "data-pr-field": dataPrField,
}: AutocompleteSelectProps) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<string | string[]>(value);
  const [scrollTop, setScrollTop] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const activeValue = confirmOnDone && open ? draft : value;

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((opt) => {
      const haystack =
        `${opt.label} ${opt.sublabel ?? ""} ${opt.searchText ?? ""}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [options, q]);

  const selectedSet = useMemo(() => {
    if (multiple) {
      return new Set(Array.isArray(activeValue) ? activeValue : []);
    }
    return new Set(
      typeof activeValue === "string" && activeValue ? [activeValue] : [],
    );
  }, [activeValue, multiple]);

  const useVirtual = filtered.length > VIRTUALIZE_THRESHOLD;

  const { startIndex, endIndex, padTop, padBottom } = useMemo(() => {
    if (!useVirtual) {
      return {
        startIndex: 0,
        endIndex: filtered.length,
        padTop: 0,
        padBottom: 0,
      };
    }
    const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT_PX) - OVERSCAN);
    const visibleCount = Math.ceil(LIST_VIEWPORT_PX / ROW_HEIGHT_PX) + OVERSCAN * 2;
    const end = Math.min(filtered.length, start + visibleCount);
    return {
      startIndex: start,
      endIndex: end,
      padTop: start * ROW_HEIGHT_PX,
      padBottom: Math.max(0, (filtered.length - end) * ROW_HEIGHT_PX),
    };
  }, [filtered.length, scrollTop, useVirtual]);

  const visibleOptions = useVirtual
    ? filtered.slice(startIndex, endIndex)
    : filtered;

  useEffect(() => {
    if (!open) return;
    setScrollTop(0);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [open, q]);

  const handleOpenChange = (next: boolean) => {
    if (disabled) return;
    if (next) {
      setDraft(value);
      setScrollTop(0);
      setOpen(true);
      return;
    }
    setQ("");
    setDraft(value);
    setOpen(false);
    onBlur?.();
  };

  const handleSelect = (val: string) => {
    if (multiple) {
      const currentValues = Array.isArray(activeValue) ? activeValue : [];
      const next = currentValues.includes(val)
        ? currentValues.filter((v) => v !== val)
        : [...currentValues, val];
      if (confirmOnDone) {
        setDraft(next);
      } else {
        onChange(next);
      }
      return;
    }

    if (confirmOnDone) {
      setDraft(val);
      return;
    }

    onChange(val);
    setOpen(false);
    setQ("");
  };

  const handleDone = () => {
    if (confirmOnDone) {
      onChange(draft);
    }
    setQ("");
    setOpen(false);
    onBlur?.();
  };

  const isSelected = (val: string) => selectedSet.has(val);

  // Get selected labels for display (always from committed value)
  const getSelectedLabel = () => {
    if (multiple) {
      const currentValues = Array.isArray(value) ? value : [];
      if (renderTriggerLabel) {
        const selectedOpts = options.filter((o) => currentValues.includes(o.value));
        return renderTriggerLabel(selectedOpts);
      }
      return currentValues.length > 0
        ? `${currentValues.length} selected`
        : placeholder;
    } else {
      const selectedOpt =
        options.find((o) => o.value === value) ||
        options.find(
          (o) =>
            typeof value === "string" &&
            o.value.toLowerCase() === value.trim().toLowerCase(),
        );
      if (selectedOpt) {
        if (renderTriggerLabel) return renderTriggerLabel(selectedOpt);
        return (
          <span className="flex items-center gap-2">
            {selectedOpt.icon && <span className="flex-shrink-0 text-muted-foreground">{selectedOpt.icon}</span>}
            <span className="truncate">{selectedOpt.label}</span>
          </span>
        );
      }
      if (typeof value === "string" && value.trim()) {
        return <span className="truncate">{value}</span>;
      }
      return placeholder;
    }
  };

  const isDense = Boolean(className?.includes("h-6") || className?.includes("h-7"));
  const isFormSized = Boolean(
    className?.includes("h-8") || className?.includes("h-9") || className?.includes("h-10"),
  );
  const showDoneFooter = multiple || confirmOnDone;
  const draftCount = Array.isArray(activeValue)
    ? activeValue.length
    : activeValue
      ? 1
      : 0;

  const triggerTooltip = useMemo(() => {
    if (!showLabelTooltip) return undefined;
    if (multiple) {
      const currentValues = Array.isArray(value) ? value : [];
      if (currentValues.length === 0) return undefined;
      return options
        .filter((o) => currentValues.includes(o.value))
        .map((o) => o.label)
        .join(", ");
    }
    const selectedOpt =
      options.find((o) => o.value === value) ||
      options.find(
        (o) =>
          typeof value === "string" &&
          o.value.toLowerCase() === value.trim().toLowerCase(),
      );
    return selectedOpt?.label || (typeof value === "string" && value.trim() ? value : undefined);
  }, [showLabelTooltip, multiple, value, options]);

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          title={triggerTooltip}
          aria-invalid={ariaInvalid ?? (error ? true : undefined)}
          aria-describedby={ariaDescribedBy}
          data-pr-field={dataPrField}
          className={cn(
            "flex w-full min-w-0 cursor-pointer items-center justify-between text-left",
            "transition-colors select-none focus:outline-none",
            "focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-200",
            isFormSized
              ? "border border-input bg-background"
              : "border border-border bg-white",
            isDense
              ? "px-1.5 py-0"
              : isFormSized
                ? "px-3 py-0"
                : "px-3 py-2 shadow-sm",
            !className?.includes("h-") && "h-9",
            !className?.includes("text-") && "text-xs",
            !className?.includes("rounded-") && (isFormSized ? "rounded-input" : "rounded-lg"),
            open && !error ? "border-brand-500 ring-2 ring-brand-200" : "",
            error
              ? "border-red-400 ring-1 ring-red-200"
              : !open
                ? "hover:bg-muted/20 hover:border-brand-300"
                : "",
            disabled ? "opacity-50 cursor-not-allowed bg-muted/30" : "",
            className
          )}
        >
          <span className={cn("truncate flex-1 min-w-0", (multiple ? (Array.isArray(value) && value.length > 0) : value) ? "text-foreground" : "text-muted-foreground")}>
            {getSelectedLabel()}
          </span>
          <ChevronsUpDown
            className={cn(
              "text-muted-foreground flex-shrink-0 opacity-50",
              isDense ? "w-3 h-3 ml-0.5" : "w-4 h-4 ml-2",
            )}
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className={cn(
          "rounded-xl border border-border bg-white p-0 shadow-lg",
          popoverClassName ?? "w-[var(--radix-popover-trigger-width)] min-w-[var(--radix-popover-trigger-width)] max-w-[var(--radix-popover-trigger-width)]",
        )}
        align="start"
        sideOffset={4}
      >
        {/* Search Input — omit for short hardcoded lists */}
        {searchable ? (
          <div className="border-b border-border p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-[9px] h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={searchPlaceholder}
                autoFocus
                className="h-8 w-full rounded-lg border border-border bg-muted/10 pl-8 pr-8 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-brand-200"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ("")}
                  className="absolute right-2 top-[7px] rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ) : null}

        {/* Options List — virtualized for large location/district lists */}
        <div
          ref={listRef}
          className="max-h-[min(18rem,var(--radix-popover-content-available-height))] overflow-y-auto overscroll-contain p-1.5"
          onWheelCapture={handleScrollableWheel}
          onScroll={(e) => {
            if (useVirtual) setScrollTop(e.currentTarget.scrollTop);
          }}
        >
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center py-4 gap-1">
              <Search className="w-4 h-4 text-muted-foreground" />
              <p className="text-[11px] text-muted-foreground">
                {q ? `No results for "${q}"` : "No options available"}
              </p>
            </div>
          ) : (
            <>
              {!q.trim() && filtered.length > VIRTUALIZE_THRESHOLD && (
                <p className="px-2 py-1 text-[10px] text-muted-foreground">
                  {filtered.length.toLocaleString()} options — type to filter, or scroll
                </p>
              )}
              {multiple && filtered.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const filteredValues = filtered.map((o) => o.value);
                      const current = Array.isArray(activeValue) ? activeValue : [];
                      const allFilteredSelected =
                        filteredValues.length > 0 &&
                        filteredValues.every((v) => current.includes(v));
                      const next = allFilteredSelected
                        ? current.filter((v) => !filteredValues.includes(v))
                        : [...new Set([...current, ...filteredValues])];
                      if (confirmOnDone) {
                        setDraft(next);
                      } else {
                        onChange(next);
                      }
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1 text-[11px] font-semibold text-brand-600 hover:bg-muted/60 rounded-md"
                  >
                    <Checkbox
                      checked={
                        Array.isArray(activeValue) &&
                        filtered.length > 0 &&
                        filtered.every((o) => activeValue.includes(o.value))
                      }
                      className="w-3.5 h-3.5"
                    />
                    {q.trim()
                      ? `Select All Filtered (${filtered.length})`
                      : "Select All"}
                  </button>
                  <div className="border-t border-border my-1" />
                </>
              )}
              <div
                style={
                  useVirtual
                    ? { paddingTop: padTop, paddingBottom: padBottom }
                    : undefined
                }
              >
                {visibleOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={opt.disabled}
                    title={
                      showLabelTooltip
                        ? [opt.label, opt.sublabel].filter(Boolean).join(" — ")
                        : undefined
                    }
                    onClick={() => handleSelect(opt.value)}
                    style={
                      useVirtual
                        ? { height: ROW_HEIGHT_PX, boxSizing: "border-box" }
                        : undefined
                    }
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium transition-colors",
                      useVirtual ? "py-0" : "py-2",
                      "hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-40",
                      isSelected(opt.value) && "bg-brand-50",
                    )}
                  >
                    {multiple && (
                      <Checkbox
                        checked={isSelected(opt.value)}
                        className="w-3.5 h-3.5 flex-shrink-0"
                      />
                    )}
                    {opt.icon && (
                      <span className="flex-shrink-0 text-muted-foreground">
                        {opt.icon}
                      </span>
                    )}
                    <span className="flex-1 text-foreground min-w-0">
                      <span
                        className={cn(
                          "block",
                          wrapLabels
                            ? "whitespace-normal break-words"
                            : "truncate",
                        )}
                      >
                        {opt.label}
                      </span>
                      {opt.sublabel && (
                        <span
                          className={cn(
                            "block text-[10px] text-muted-foreground",
                            wrapLabels
                              ? "whitespace-normal break-words"
                              : "truncate",
                          )}
                        >
                          {opt.sublabel}
                        </span>
                      )}
                    </span>
                    {opt.trailing && (
                      <span className="flex-shrink-0">{opt.trailing}</span>
                    )}
                    {!multiple && isSelected(opt.value) && (
                      <Check className="w-3 h-3 text-brand-600 flex-shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {showDoneFooter && (
          <div className="flex items-center justify-between border-t border-border px-2.5 py-2">
            <span className="text-[10px] text-muted-foreground">
              {multiple
                ? `${draftCount} of ${options.length} selected`
                : draftCount
                  ? "1 selected"
                  : "None selected"}
            </span>
            <button
              type="button"
              onClick={handleDone}
              className="text-[11px] font-medium text-brand-600 hover:text-brand-700"
            >
              Done
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
