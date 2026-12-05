"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AccountsTable,
  AccountsTableBody,
  AccountsTableCell,
  AccountsTableHead,
  AccountsTableHeadCell,
  AccountsTableHeadRow,
  AccountsTableRow,
  AccountsTableScroll,
} from "@/components/accounts/AccountsTable";
import {
  AccountsTablePagination,
  ACCOUNTS_DEFAULT_PAGE_SIZE,
} from "@/components/accounts/AccountsTableListing";
import { AllocatedReceiptsSection } from "@/components/accounts/outstanding/AllocatedReceiptsSection";
import { formatDisplayDate } from "@/lib/accounts/date-display";
import { formatMoney } from "@/lib/accounts/money-format";
import { cn } from "@/lib/utils";
import { BillWiseOutstandingService } from "@/services/bill-wise-outstanding.service";
import type { OnAccountReceiptRowApi } from "@/types/bill-wise-outstanding.types";

/** Wider action column without sticky-right (avoids expand-row gaps). */
const ACTION_COL_CLASS = "min-w-[7.5rem] w-[7.5rem]";

function statusPillClass(status: string): string {
  const s = status.toUpperCase();
  if (s.includes("PARTIAL")) return "bg-amber-50 text-amber-700";
  if (s.includes("UNALLOCATED")) return "bg-navy-50 text-navy-700";
  if (s.includes("FULL")) return "bg-emerald-50 text-emerald-700";
  return "bg-slate-100 text-slate-600";
}

function statusLabel(status: string): string {
  return status
    .toLowerCase()
    .split("_")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

export function OnAccountReceiptsSection({
  partyLedgerId,
  allocateHrefForReceipt,
  refreshKey,
  enabled = true,
  onChanged,
  variant = "page",
  defaultTab = "available",
}: {
  partyLedgerId?: string | null;
  /** Build the dedicated allocation page href for a receipt row. */
  allocateHrefForReceipt: (receipt: OnAccountReceiptRowApi) => string;
  refreshKey?: number | string;
  enabled?: boolean;
  /** Called after unsettle so parent can refresh sibling sections. */
  onChanged?: () => void;
  /** `page` = dedicated screen; `embedded` keeps a local section header. */
  variant?: "page" | "embedded";
  defaultTab?: "available" | "allocated";
}) {
  const isPage = variant === "page";
  const [tab, setTab] = useState<"available" | "allocated">(defaultTab);
  const [receipts, setReceipts] = useState<OnAccountReceiptRowApi[]>([]);
  const [totalAvailable, setTotalAvailable] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(ACCOUNTS_DEFAULT_PAGE_SIZE);

  useEffect(() => {
    if (!enabled || !partyLedgerId) {
      setReceipts([]);
      setTotalAvailable(0);
      setError(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data =
          await BillWiseOutstandingService.listOnAccountReceipts(partyLedgerId);
        if (cancelled) return;
        setReceipts(data.receipts);
        setTotalAvailable(data.totalAvailable);
        setPage(1);
      } catch (e) {
        if (cancelled) return;
        setReceipts([]);
        setTotalAvailable(0);
        setError(
          e instanceof Error ? e.message : "Failed to load on-account receipts.",
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [partyLedgerId, refreshKey, enabled]);

  const pagedReceipts = useMemo(() => {
    const start = (page - 1) * pageSize;
    return receipts.slice(start, start + pageSize);
  }, [receipts, page, pageSize]);

  return (
    <div
      className={cn(
        "bg-white",
        isPage
          ? "flex h-full min-h-0 flex-col"
          : "flex-shrink-0 border-t border-border",
      )}
    >
      {!isPage ? (
        <div className="px-4 py-3 border-b border-border/60 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              On-Account / Advance Receipts
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Allocate available credit against open invoices, or review and
              unsettle existing receipt–invoice links without reversing the
              voucher.
            </p>
          </div>
          <div className="text-xs tabular-nums text-muted-foreground">
            Total available:{" "}
            <span className="font-semibold text-brand-700">
              {formatMoney(totalAvailable)}
            </span>
          </div>
        </div>
      ) : null}

      <Tabs
        value={tab}
        onValueChange={(value) =>
          setTab(value === "allocated" ? "allocated" : "available")
        }
        className={cn("w-full", isPage && "flex min-h-0 flex-1 flex-col")}
      >
        <div className="shrink-0 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 px-4 pt-2 border-b border-border/60">
          <TabsList className="bg-transparent p-0 h-auto border-0 gap-1">
            <TabsTrigger value="available" className="text-xs sm:text-sm">
              Available to Allocate
            </TabsTrigger>
            <TabsTrigger value="allocated" className="text-xs sm:text-sm">
              Allocated Receipts
            </TabsTrigger>
          </TabsList>
          <div className="pb-2.5 text-xs tabular-nums text-muted-foreground">
            Total available:{" "}
            <span className="font-semibold text-brand-700">
              {formatMoney(totalAvailable)}
            </span>
          </div>
        </div>

        <TabsContent
          value="available"
          className={cn(
            "mt-0 focus-visible:ring-0 data-[state=inactive]:hidden",
            isPage && "flex min-h-0 flex-1 flex-col",
          )}
        >
          <AccountsTableScroll
            className={cn(
              "!flex-none",
              isPage ? "min-h-0 flex-1 !flex" : "max-h-[280px]",
            )}
          >
            <AccountsTable minWidth={900} className="text-xs">
              <AccountsTableHead>
                <AccountsTableHeadRow>
                  <AccountsTableHeadCell>Receipt</AccountsTableHeadCell>
                  <AccountsTableHeadCell>Date</AccountsTableHeadCell>
                  <AccountsTableHeadCell align="right">
                    Original Amount
                  </AccountsTableHeadCell>
                  <AccountsTableHeadCell align="right">
                    Allocated
                  </AccountsTableHeadCell>
                  <AccountsTableHeadCell align="right">
                    Available
                  </AccountsTableHeadCell>
                  <AccountsTableHeadCell>Status</AccountsTableHeadCell>
                  <AccountsTableHeadCell
                    align="right"
                    className={ACTION_COL_CLASS}
                  >
                    Action
                  </AccountsTableHeadCell>
                </AccountsTableHeadRow>
              </AccountsTableHead>
              <AccountsTableBody>
                {loading ? (
                  <AccountsTableRow>
                    <AccountsTableCell
                      colSpan={7}
                      className="accounts-table-empty"
                    >
                      Loading on-account receipts…
                    </AccountsTableCell>
                  </AccountsTableRow>
                ) : error ? (
                  <AccountsTableRow>
                    <AccountsTableCell
                      colSpan={7}
                      className="accounts-table-empty text-red-600"
                    >
                      {error}
                    </AccountsTableCell>
                  </AccountsTableRow>
                ) : receipts.length === 0 ? (
                  <AccountsTableRow>
                    <AccountsTableCell
                      colSpan={7}
                      className="accounts-table-empty"
                    >
                      No eligible posted on-account receipts with unallocated
                      balance.
                    </AccountsTableCell>
                  </AccountsTableRow>
                ) : (
                  pagedReceipts.map((receipt) => (
                    <AccountsTableRow key={receipt.openItemId}>
                      <AccountsTableCell mono>
                        <span className="font-semibold">
                          {receipt.receiptNumber}
                        </span>
                      </AccountsTableCell>
                      <AccountsTableCell>
                        {formatDisplayDate(receipt.receiptDate)}
                      </AccountsTableCell>
                      <AccountsTableCell align="right" money>
                        {formatMoney(receipt.originalAmount)}
                      </AccountsTableCell>
                      <AccountsTableCell align="right" money>
                        {formatMoney(receipt.allocatedAmount)}
                      </AccountsTableCell>
                      <AccountsTableCell align="right" money>
                        <span className="font-semibold text-brand-700">
                          {formatMoney(receipt.availableAmount)}
                        </span>
                      </AccountsTableCell>
                      <AccountsTableCell>
                        <span
                          className={cn(
                            "inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium",
                            statusPillClass(receipt.allocationStatus),
                          )}
                        >
                          {statusLabel(receipt.allocationStatus)}
                        </span>
                      </AccountsTableCell>
                      <AccountsTableCell
                        align="right"
                        className={ACTION_COL_CLASS}
                      >
                        <div className="flex justify-end">
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                          >
                            <Link href={allocateHrefForReceipt(receipt)}>
                              Select
                            </Link>
                          </Button>
                        </div>
                      </AccountsTableCell>
                    </AccountsTableRow>
                  ))
                )}
              </AccountsTableBody>
            </AccountsTable>
          </AccountsTableScroll>
          {!loading && !error && receipts.length > 0 ? (
            <div className="shrink-0 border-t border-border/60">
              <AccountsTablePagination
                page={page}
                pageSize={pageSize}
                totalRecords={receipts.length}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
                recordLabel="receipts"
              />
            </div>
          ) : null}
        </TabsContent>

        <TabsContent
          value="allocated"
          className={cn(
            "mt-0 focus-visible:ring-0 data-[state=inactive]:hidden",
            isPage && "flex min-h-0 flex-1 flex-col",
          )}
        >
          <AllocatedReceiptsSection
            partyLedgerId={partyLedgerId}
            refreshKey={refreshKey}
            enabled={enabled}
            variant={isPage ? "page" : "tab"}
            paginate
            onUnsettled={onChanged}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
