"use client";

/**
 * Shared accounts listing layout primitives — title/filter/tabs/table structure
 * for all `/accounts/**` listing and report pages.
 */

import React from "react";
import { cn } from "@/lib/utils";

/** White filter card — sits between page title and table card */
export const ACCOUNTS_LISTING_FILTER_CARD_CLASS = "accounts-listing-filter-card";

/** Table container — tabs + scrollable table + footer */
export const ACCOUNTS_LISTING_TABLE_CARD_CLASS =
  "accounts-listing-table-card overflow-hidden flex flex-col flex-1 min-h-0 bg-white border border-[#E5E7EB] rounded-xl shadow-sm";

/** Compact tabs row below filters, above table */
export const ACCOUNTS_LISTING_TABS_ROW_CLASS =
  "accounts-listing-tabs-row flex-shrink-0 bg-white px-3 pt-2.5 pb-1.5";

export interface AccountsListingFilterCardProps {
  children: React.ReactNode;
  /** Right-aligned actions (Export, etc.) */
  actions?: React.ReactNode;
  className?: string;
}

export function AccountsListingFilterCard({
  children,
  actions,
  className,
}: AccountsListingFilterCardProps) {
  return (
    <div className={cn(ACCOUNTS_LISTING_FILTER_CARD_CLASS, className)}>
      <div className="accounts-report-filter-stack">{children}</div>
      {actions ? (
        <div className="accounts-listing-filter-actions">
          <div className="flex items-end gap-1.5">{actions}</div>
        </div>
      ) : null}
    </div>
  );
}

export function AccountsListingTabsRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn(ACCOUNTS_LISTING_TABS_ROW_CLASS, className)}>{children}</div>;
}

export function AccountsListingTableCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn(ACCOUNTS_LISTING_TABLE_CARD_CLASS, className)}>{children}</div>;
}
