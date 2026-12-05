"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AccountsPageShell } from "@/components/accounts/AccountsPageShell";
import { OutstandingBillsTable } from "@/components/accounts/outstanding/OutstandingBillsTable";
import {
  AccountsTablePagination,
  ACCOUNTS_DEFAULT_PAGE_SIZE,
} from "@/components/accounts/AccountsTableListing";
import { Button } from "@/components/ui/button";
import { accountsBreadcrumb } from "@/lib/accounts/accounts-nav";
import {
  billWiseOnAccountReceiptsHref,
  billWiseOutstandingHref,
} from "@/lib/accounts/bill-wise-outstanding";
import { formatDisplayDate } from "@/lib/accounts/date-display";
import { formatMoney } from "@/lib/accounts/money-format";
import { useBillWiseOutstanding } from "@/lib/accounts/use-bill-wise-outstanding";
import { BillWiseOutstandingService } from "@/services/bill-wise-outstanding.service";
import type {
  OnAccountReceiptRowApi,
  OutstandingBillDisplayRow,
} from "@/types/bill-wise-outstanding.types";

export default function AllocateOnAccountAdvanceClient({
  ledgerKey,
  advanceOpenItemId,
  from,
  partyCode,
  partyName,
}: {
  ledgerKey: string;
  advanceOpenItemId: string;
  from?: string | null;
  partyCode?: string;
  partyName?: string;
}) {
  const router = useRouter();
  const billWiseHref = billWiseOutstandingHref(
    ledgerKey,
    from === "gl" || from === "coa" ? from : undefined,
    ledgerKey,
  );
  const backHref = billWiseOnAccountReceiptsHref({
    ledgerKey,
    from,
  });

  const [receipt, setReceipt] = useState<OnAccountReceiptRowApi | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(true);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const [sortBy, setSortBy] = useState("invoiceDate");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [selectedInvoices, setSelectedInvoices] = useState<
    Record<string, boolean>
  >({});
  const [allocationAmounts, setAllocationAmounts] = useState<
    Record<string, number | string>
  >({});
  const [allocating, setAllocating] = useState(false);
  const [allocationError, setAllocationError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const {
    rows,
    page,
    limit,
    totalRecords,
    loading,
    error,
    setPage,
    setLimit,
    resetPage,
    reload,
  } = useBillWiseOutstanding({
    partyLedgerId: ledgerKey,
    openOutstandingOnly: true,
    sortBy,
    sortOrder,
    enabled: Boolean(ledgerKey),
    refreshKey,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setReceiptLoading(true);
      setReceiptError(null);
      try {
        const data =
          await BillWiseOutstandingService.listOnAccountReceipts(ledgerKey);
        if (cancelled) return;
        const match =
          data.receipts.find((r) => r.openItemId === advanceOpenItemId) ?? null;
        setReceipt(match);
        if (!match) {
          setReceiptError(
            "This on-account receipt is no longer available for allocation.",
          );
        }
      } catch (e) {
        if (cancelled) return;
        setReceipt(null);
        setReceiptError(
          e instanceof Error ? e.message : "Failed to load on-account receipt.",
        );
      } finally {
        if (!cancelled) setReceiptLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ledgerKey, advanceOpenItemId, refreshKey]);

  const handleSort = useCallback(
    (key: string) => {
      if (sortBy === key) {
        setSortOrder((d) => (d === "asc" ? "desc" : "asc"));
      } else {
        setSortBy(key);
        setSortOrder("desc");
      }
      resetPage();
    },
    [sortBy, resetPage],
  );

  const handleToggleInvoice = useCallback(
    (row: OutstandingBillDisplayRow) => {
      if (!receipt) return;
      setSelectedInvoices((prev) => {
        const nextSelected = !prev[row.openItemId];
        const next = { ...prev, [row.openItemId]: nextSelected };
        if (nextSelected) {
          setAllocationAmounts((amounts) => {
            if (
              amounts[row.openItemId] != null &&
              amounts[row.openItemId] !== ""
            ) {
              return amounts;
            }
            const remaining = Object.entries(amounts).reduce((s, [id, v]) => {
              if (!next[id] || id === row.openItemId) return s;
              const n = Number(v);
              return s + (Number.isFinite(n) ? n : 0);
            }, 0);
            const cap = Math.max(0, receipt.availableAmount - remaining);
            return {
              ...amounts,
              [row.openItemId]: Math.min(row.outstandingAmount, cap),
            };
          });
        }
        return next;
      });
      setAllocationError(null);
    },
    [receipt],
  );

  const totalAllocation = useMemo(() => {
    return Object.entries(selectedInvoices).reduce((s, [id, on]) => {
      if (!on) return s;
      const n = Number(allocationAmounts[id] || 0);
      return s + (Number.isFinite(n) ? n : 0);
    }, 0);
  }, [selectedInvoices, allocationAmounts]);

  const remainingAdvance = Math.max(
    0,
    (receipt?.availableAmount ?? 0) - totalAllocation,
  );

  const handleConfirmAllocation = useCallback(async () => {
    if (!receipt) {
      setAllocationError("On-account receipt is not available.");
      return;
    }
    const allocations = Object.entries(selectedInvoices)
      .filter(([, on]) => on)
      .map(([invoiceOpenItemId]) => ({
        invoiceOpenItemId,
        amount: Number(allocationAmounts[invoiceOpenItemId] || 0),
      }))
      .filter((a) => a.amount > 0);

    if (allocations.length === 0) {
      setAllocationError(
        "Select at least one invoice with an allocation amount.",
      );
      return;
    }
    if (totalAllocation - (receipt.availableAmount + 0.009) > 0) {
      setAllocationError("Total allocation exceeds available receipt balance.");
      return;
    }

    setAllocating(true);
    setAllocationError(null);
    try {
      await BillWiseOutstandingService.allocateOnAccount(ledgerKey, {
        advanceOpenItemId: receipt.openItemId,
        allocations,
      });
      setSelectedInvoices({});
      setAllocationAmounts({});
      setRefreshKey((k) => k + 1);
      await reload();
      router.push(backHref);
    } catch (e) {
      setAllocationError(
        e instanceof Error ? e.message : "Failed to confirm allocation.",
      );
    } finally {
      setAllocating(false);
    }
  }, [
    receipt,
    selectedInvoices,
    allocationAmounts,
    totalAllocation,
    ledgerKey,
    reload,
    router,
    backHref,
  ]);

  return (
    <AccountsPageShell
      breadcrumbs={[
        ...accountsBreadcrumb(
          "Chart of Accounts",
          partyName || "Ledger",
          billWiseHref,
        ),
        { label: "Bill-wise Outstanding", href: billWiseHref },
        { label: "On-Account Receipts", href: backHref },
        { label: "Allocate Advance" },
      ]}
      title="Allocate On-Account Receipt"
      description={`${partyCode || "—"} · ${partyName || "Customer"} · ${
        receipt?.receiptNumber || "Receipt"
      }`}
      actions={
        <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" asChild>
          <Link href={backHref}>
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </Link>
        </Button>
      }
      layout="split"
      className="h-full min-h-0"
    >
      <div className="flex-1 min-h-0 flex flex-col bg-white overflow-auto">
        <section className="flex-shrink-0 border-b border-border/60 px-4 py-3 space-y-3">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Selected Receipt
          </p>
          {receiptLoading ? (
            <p className="text-sm text-muted-foreground">Loading receipt…</p>
          ) : receiptError && !receipt ? (
            <p className="text-sm text-red-600">{receiptError}</p>
          ) : receipt ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div>
                <p className="text-muted-foreground uppercase font-semibold">
                  Receipt
                </p>
                <p className="font-mono font-semibold mt-0.5">
                  {receipt.receiptNumber}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground uppercase font-semibold">
                  Date
                </p>
                <p className="mt-0.5">{formatDisplayDate(receipt.receiptDate)}</p>
              </div>
              <div>
                <p className="text-muted-foreground uppercase font-semibold">
                  Original
                </p>
                <p className="tabular-nums mt-0.5">
                  {formatMoney(receipt.originalAmount)}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground uppercase font-semibold">
                  Previously Allocated
                </p>
                <p className="tabular-nums mt-0.5">
                  {formatMoney(receipt.allocatedAmount)}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground uppercase font-semibold">
                  Available
                </p>
                <p className="tabular-nums font-semibold text-brand-700 mt-0.5">
                  {formatMoney(receipt.availableAmount)}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground uppercase font-semibold">
                  Reference
                </p>
                <p className="mt-0.5 truncate">{receipt.referenceNumber || "—"}</p>
              </div>
            </div>
          ) : null}
        </section>

        <section className="flex-shrink-0 border-b border-border/60 px-4 py-3 space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Previous Allocations
          </p>
          {!receipt || receipt.previousAllocations.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              None — no invoices have been allocated from this receipt yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded border border-border/60">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="text-left font-medium px-2 py-1.5">Invoice</th>
                    <th className="text-left font-medium px-2 py-1.5">
                      Invoice Date
                    </th>
                    <th className="text-right font-medium px-2 py-1.5">
                      Allocated
                    </th>
                    <th className="text-left font-medium px-2 py-1.5">
                      Settlement Date
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.previousAllocations.map((row) => (
                    <tr
                      key={row.settlementId}
                      className="border-t border-border/50"
                    >
                      <td className="px-2 py-1.5 font-mono font-semibold">
                        {row.invoiceNumber}
                      </td>
                      <td className="px-2 py-1.5">
                        {formatDisplayDate(row.invoiceDate)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {formatMoney(row.allocatedAmount)}
                      </td>
                      <td className="px-2 py-1.5">
                        {formatDisplayDate(row.settlementDate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="flex-1 min-h-0 flex flex-col">
          <div className="px-4 py-2.5 border-b border-border bg-muted/20">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Open Invoices
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Select one or more open invoices and enter allocation amounts.
            </p>
          </div>
          <OutstandingBillsTable
            rows={rows}
            loading={loading}
            error={error}
            docLabel="Invoice"
            sortBy={sortBy}
            sortOrder={sortOrder}
            onSort={handleSort}
            allocationMode={Boolean(receipt)}
            selectedOpenItemIds={selectedInvoices}
            allocationAmounts={allocationAmounts}
            onToggleInvoice={handleToggleInvoice}
            onAllocationAmountChange={(openItemId, value) => {
              setAllocationAmounts((prev) => ({ ...prev, [openItemId]: value }));
              setAllocationError(null);
            }}
            emptyMessage="No open invoices for this customer."
          />
          <AccountsTablePagination
            page={page}
            pageSize={limit || ACCOUNTS_DEFAULT_PAGE_SIZE}
            totalRecords={totalRecords}
            onPageChange={setPage}
            onPageSizeChange={setLimit}
            recordLabel="invoices"
          />
        </section>

        <div className="flex-shrink-0 px-4 py-2.5 border-t border-border bg-muted/10 space-y-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span>
              Current allocation:{" "}
              <strong className="tabular-nums">{formatMoney(totalAllocation)}</strong>
            </span>
            <span>
              Remaining advance:{" "}
              <strong className="tabular-nums">{formatMoney(remainingAdvance)}</strong>
            </span>
          </div>
          {allocationError ? (
            <p className="text-xs text-red-600">{allocationError}</p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              disabled={allocating}
              asChild
            >
              <Link href={backHref}>Cancel</Link>
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              disabled={allocating || !receipt || totalAllocation <= 0}
              onClick={() => void handleConfirmAllocation()}
            >
              {allocating ? "Allocating…" : "Confirm Allocation"}
            </Button>
          </div>
        </div>
      </div>
    </AccountsPageShell>
  );
}
