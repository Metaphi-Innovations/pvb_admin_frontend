"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { formatDisplayDate } from "@/lib/accounts/date-display";
import { formatMoney } from "@/lib/accounts/money-format";
import { cn } from "@/lib/utils";
import { BillWiseOutstandingService } from "@/services/bill-wise-outstanding.service";
import type {
  AllocatedReceiptAllocationApi,
  AllocatedReceiptRowApi,
  AllocatedReceiptsQuery,
} from "@/types/bill-wise-outstanding.types";

function statusPillClass(status: string): string {
  const s = status.toUpperCase();
  if (s.includes("PARTIAL")) return "bg-amber-50 text-amber-700";
  if (s.includes("UNALLOCATED")) return "bg-navy-50 text-navy-700";
  if (s.includes("FULL") || s === "ALLOCATED")
    return "bg-emerald-50 text-emerald-700";
  return "bg-slate-100 text-slate-600";
}

function statusLabel(status: string): string {
  const s = status.toUpperCase();
  if (s === "UNALLOCATED") return "On Account";
  return status
    .toLowerCase()
    .split("_")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

type UnsettleTarget = {
  receipt: AllocatedReceiptRowApi;
  allocation: AllocatedReceiptAllocationApi;
};

const RECEIPT_COL_SPAN = 7;
/** Wider action column without sticky-right (keeps expand rows full-width). */
const ACTION_COL_CLASS = "min-w-[7.5rem] w-[7.5rem]";

export function AllocatedReceiptsSection({
  partyLedgerId,
  filters,
  refreshKey,
  enabled = true,
  onUnsettled,
  variant = "embedded",
  paginate = false,
}: {
  partyLedgerId?: string | null;
  filters?: AllocatedReceiptsQuery;
  refreshKey?: number | string;
  enabled?: boolean;
  /** Called after a successful unsettle so parent can refresh sibling sections. */
  onUnsettled?: () => void;
  /** `page` = dedicated page; `tab` = On-Account tab; `embedded` = compact strip. */
  variant?: "page" | "tab" | "embedded";
  /** Client-side pagination of receipt rows. */
  paginate?: boolean;
}) {
  const isPage = variant === "page";
  const isTab = variant === "tab";
  const showHeader = variant === "embedded";
  const [receipts, setReceipts] = useState<AllocatedReceiptRowApi[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(ACCOUNTS_DEFAULT_PAGE_SIZE);
  const [unsettleTarget, setUnsettleTarget] = useState<UnsettleTarget | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [unsettleError, setUnsettleError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!enabled || !partyLedgerId) {
      setReceipts([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await BillWiseOutstandingService.listAllocatedReceipts(
        partyLedgerId,
        filters ?? {},
      );
      setReceipts(data.receipts);
      setPage(1);
      setExpandedIds((prev) => {
        const next = new Set<string>();
        for (const id of prev) {
          if (data.receipts.some((r) => r.receiptVoucherId === id)) {
            next.add(id);
          }
        }
        return next;
      });
    } catch (e) {
      setReceipts([]);
      setError(
        e instanceof Error ? e.message : "Failed to load allocated receipts.",
      );
    } finally {
      setLoading(false);
    }
  }, [enabled, partyLedgerId, filters, refreshKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const pagedReceipts = useMemo(() => {
    if (!paginate) return receipts;
    const start = (page - 1) * pageSize;
    return receipts.slice(start, start + pageSize);
  }, [paginate, receipts, page, pageSize]);

  const toggleExpanded = (receiptVoucherId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(receiptVoucherId)) next.delete(receiptVoucherId);
      else next.add(receiptVoucherId);
      return next;
    });
  };

  const confirmUnsettle = async () => {
    if (!partyLedgerId || !unsettleTarget) return;
    setBusy(true);
    setUnsettleError(null);
    try {
      const { receipt, allocation } = unsettleTarget;
      await BillWiseOutstandingService.unsettleAllocation(partyLedgerId, {
        receiptVoucherId: receipt.receiptVoucherId,
        invoiceOpenItemId: allocation.invoiceOpenItemId,
        origin: allocation.origin,
        invoiceSettlementId: allocation.invoiceSettlementId,
        ...(allocation.advanceSettlementId
          ? { advanceSettlementId: allocation.advanceSettlementId }
          : {}),
      });
      setUnsettleTarget(null);
      onUnsettled?.();
      await load();
    } catch (e) {
      setUnsettleError(
        e instanceof Error ? e.message : "Failed to unsettle allocation.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn(
        "bg-white",
        isPage
          ? "flex h-full min-h-0 flex-col"
          : isTab
            ? "flex min-h-0 flex-1 flex-col"
            : "flex-shrink-0 border-t border-border",
      )}
    >
      {showHeader ? (
        <div className="px-4 py-3 border-b border-border/60">
          <h3 className="text-sm font-semibold text-foreground">
            Allocated Receipts
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            View receipt allocations against invoices and unsettle individual
            links without reversing the receipt voucher.
          </p>
        </div>
      ) : null}

      <AccountsTableScroll
        className={cn(
          "!flex-none",
          isPage || isTab ? "min-h-0 flex-1 !flex" : "max-h-[360px]",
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
              <AccountsTableHeadCell align="right" className={ACTION_COL_CLASS}>
                Action
              </AccountsTableHeadCell>
            </AccountsTableHeadRow>
          </AccountsTableHead>
          <AccountsTableBody>
            {loading ? (
              <AccountsTableRow>
                <AccountsTableCell
                  colSpan={RECEIPT_COL_SPAN}
                  className="accounts-table-empty"
                >
                  Loading allocated receipts…
                </AccountsTableCell>
              </AccountsTableRow>
            ) : error ? (
              <AccountsTableRow>
                <AccountsTableCell
                  colSpan={RECEIPT_COL_SPAN}
                  className="accounts-table-empty text-red-600"
                >
                  {error}
                </AccountsTableCell>
              </AccountsTableRow>
            ) : receipts.length === 0 ? (
              <AccountsTableRow>
                <AccountsTableCell
                  colSpan={RECEIPT_COL_SPAN}
                  className="accounts-table-empty"
                >
                  No receipts with active invoice allocations.
                </AccountsTableCell>
              </AccountsTableRow>
            ) : (
              pagedReceipts.map((receipt) => {
                const expanded = expandedIds.has(receipt.receiptVoucherId);
                const allocationCount = receipt.allocations.length;
                return (
                  <Fragment key={receipt.receiptVoucherId}>
                    <AccountsTableRow>
                      <AccountsTableCell mono wrap>
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="font-semibold">
                            {receipt.receiptNumber}
                          </span>
                          <span className="text-[10px] text-muted-foreground font-sans">
                            {allocationCount} allocation
                            {allocationCount === 1 ? "" : "s"}
                          </span>
                        </div>
                      </AccountsTableCell>
                      <AccountsTableCell>
                        {formatDisplayDate(receipt.receiptDate)}
                      </AccountsTableCell>
                      <AccountsTableCell align="right" money>
                        {formatMoney(receipt.originalAmount)}
                      </AccountsTableCell>
                      <AccountsTableCell align="right" money>
                        {formatMoney(receipt.totalAllocatedAmount)}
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
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs gap-1"
                            aria-expanded={expanded}
                            onClick={() =>
                              toggleExpanded(receipt.receiptVoucherId)
                            }
                          >
                            {expanded ? "Hide" : "View"}
                            <ChevronDown
                              className={cn(
                                "h-3.5 w-3.5 transition-transform",
                                expanded && "rotate-180",
                              )}
                            />
                          </Button>
                        </div>
                      </AccountsTableCell>
                    </AccountsTableRow>
                    {expanded ? (
                      <AccountsTableRow>
                        <AccountsTableCell
                          colSpan={RECEIPT_COL_SPAN}
                          className="!p-0 !h-auto bg-slate-50/90"
                          wrap
                        >
                          <div className="px-4 py-3">
                            <p className="mb-2 text-[11px] font-medium text-muted-foreground">
                              Invoice allocations for{" "}
                              <span className="font-mono text-foreground">
                                {receipt.receiptNumber}
                              </span>
                            </p>
                            <div className="overflow-x-auto rounded-md border border-border/70 bg-white">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="border-b border-border/70 bg-muted/40 text-[10px] uppercase tracking-wide text-muted-foreground">
                                    <th className="px-3 py-2 text-left font-semibold">
                                      Invoice
                                    </th>
                                    <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">
                                      Inv. Date
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                                      Original
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                                      Allocated
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                                      Outstanding
                                    </th>
                                    <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">
                                      Alloc. Date
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold min-w-[7.5rem]">
                                      Action
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {receipt.allocations.map((allocation) => (
                                    <tr
                                      key={`${allocation.origin}-${allocation.invoiceSettlementId}`}
                                      className="border-b border-border/50 last:border-b-0"
                                    >
                                      <td className="px-3 py-2.5 font-mono font-semibold align-middle">
                                        {allocation.invoiceNumber}
                                      </td>
                                      <td className="px-3 py-2.5 whitespace-nowrap align-middle text-muted-foreground">
                                        {formatDisplayDate(
                                          allocation.invoiceDate,
                                        )}
                                      </td>
                                      <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap align-middle">
                                        {formatMoney(
                                          allocation.invoiceOriginalAmount,
                                        )}
                                      </td>
                                      <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap align-middle font-medium">
                                        {formatMoney(
                                          allocation.allocatedAmount,
                                        )}
                                      </td>
                                      <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap align-middle">
                                        {formatMoney(
                                          allocation.invoiceOutstandingAmount ??
                                            0,
                                        )}
                                      </td>
                                      <td className="px-3 py-2.5 whitespace-nowrap align-middle text-muted-foreground">
                                        {formatDisplayDate(
                                          allocation.settlementDate,
                                        )}
                                      </td>
                                      <td className="px-3 py-2.5 align-middle min-w-[7.5rem]">
                                        <div className="flex flex-col items-end gap-1">
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-7 text-xs text-red-700 border-red-200 hover:bg-red-50 disabled:opacity-50"
                                            disabled={
                                              allocation.canUnsettle === false
                                            }
                                            title={
                                              allocation.canUnsettle === false
                                                ? (allocation.unsettleBlockedReason ??
                                                  undefined)
                                                : undefined
                                            }
                                            onClick={() => {
                                              if (
                                                allocation.canUnsettle === false
                                              )
                                                return;
                                              setUnsettleError(null);
                                              setUnsettleTarget({
                                                receipt,
                                                allocation,
                                              });
                                            }}
                                          >
                                            Unsettle
                                          </Button>
                                          {allocation.canUnsettle === false &&
                                          allocation.unsettleBlockedReason ? (
                                            <p className="text-[10px] leading-snug text-amber-700 text-right max-w-[14rem]">
                                              {allocation.unsettleBlockedReason}
                                            </p>
                                          ) : null}
                                        </div>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </AccountsTableCell>
                      </AccountsTableRow>
                    ) : null}
                  </Fragment>
                );
              })
            )}
          </AccountsTableBody>
        </AccountsTable>
      </AccountsTableScroll>

      {paginate && !loading && !error && receipts.length > 0 ? (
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

      <Dialog
        open={unsettleTarget != null}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setUnsettleTarget(null);
            setUnsettleError(null);
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Unsettle allocation</DialogTitle>
            <DialogDescription className="pt-1 space-y-1.5">
              <span className="block">
                This reverses only the selected receipt–invoice link. The
                receipt voucher stays posted.
              </span>
              <span className="block text-[11px] text-muted-foreground">
                Invoice outstanding increases, receipt available balance is
                restored, and allocation references / status are updated. The
                reversed settlement is kept for history.
              </span>
            </DialogDescription>
          </DialogHeader>
          {unsettleTarget ? (
            <div className="space-y-2 text-xs py-1">
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Receipt</span>
                <span className="font-mono font-semibold">
                  {unsettleTarget.receipt.receiptNumber}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Invoice</span>
                <span className="font-mono font-semibold">
                  {unsettleTarget.allocation.invoiceNumber}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Allocated amount</span>
                <span className="tabular-nums font-semibold">
                  {formatMoney(unsettleTarget.allocation.allocatedAmount)}
                </span>
              </div>
              {unsettleError ? (
                <p className="text-red-600 pt-1 break-words">{unsettleError}</p>
              ) : null}
            </div>
          ) : null}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              disabled={busy}
              onClick={() => {
                setUnsettleTarget(null);
                setUnsettleError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs bg-red-600 hover:bg-red-700"
              disabled={busy}
              onClick={() => void confirmUnsettle()}
            >
              {busy ? "Unsettling…" : "Unsettle"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
