"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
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
  AccountsTableActionCell,
  accountsActionColClass,
} from "@/components/accounts/AccountsTableActions";
import { formatDisplayDate } from "@/lib/accounts/date-display";
import { formatMoney } from "@/lib/accounts/money-format";
import { cn } from "@/lib/utils";
import { BillWiseOutstandingService } from "@/services/bill-wise-outstanding.service";
import type { OnAccountReceiptRowApi } from "@/types/bill-wise-outstanding.types";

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
}: {
  partyLedgerId?: string | null;
  /** Build the dedicated allocation page href for a receipt row. */
  allocateHrefForReceipt: (receipt: OnAccountReceiptRowApi) => string;
  refreshKey?: number | string;
  enabled?: boolean;
}) {
  const [receipts, setReceipts] = useState<OnAccountReceiptRowApi[]>([]);
  const [totalAvailable, setTotalAvailable] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="flex-shrink-0 border-t border-border bg-white">
      <div className="px-4 py-3 border-b border-border/60 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            On-Account / Advance Receipts
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Select a receipt to open the allocation page and apply its available
            balance against open invoices.
          </p>
        </div>
        <div className="text-xs tabular-nums text-muted-foreground">
          Total available:{" "}
          <span className="font-semibold text-brand-700">
            {formatMoney(totalAvailable)}
          </span>
        </div>
      </div>

      <AccountsTableScroll className="!flex-none max-h-[280px]">
        <AccountsTable minWidth={960} className="text-xs">
          <AccountsTableHead>
            <AccountsTableHeadRow>
              <AccountsTableHeadCell>Receipt</AccountsTableHeadCell>
              <AccountsTableHeadCell>Date</AccountsTableHeadCell>
              <AccountsTableHeadCell align="right">
                Original Amount
              </AccountsTableHeadCell>
              <AccountsTableHeadCell align="right">Allocated</AccountsTableHeadCell>
              <AccountsTableHeadCell align="right">Available</AccountsTableHeadCell>
              <AccountsTableHeadCell>Status</AccountsTableHeadCell>
              <AccountsTableHeadCell
                align="right"
                className={accountsActionColClass("single")}
              >
                Action
              </AccountsTableHeadCell>
            </AccountsTableHeadRow>
          </AccountsTableHead>
          <AccountsTableBody>
            {loading ? (
              <AccountsTableRow>
                <AccountsTableCell colSpan={7} className="accounts-table-empty">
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
                <AccountsTableCell colSpan={7} className="accounts-table-empty">
                  No eligible posted on-account receipts with unallocated balance.
                </AccountsTableCell>
              </AccountsTableRow>
            ) : (
              receipts.map((receipt) => (
                <AccountsTableRow key={receipt.openItemId}>
                  <AccountsTableCell mono>
                    <span className="font-semibold">{receipt.receiptNumber}</span>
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
                  <AccountsTableCell align="right" actions="single">
                    <AccountsTableActionCell variant="single">
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                      >
                        <Link href={allocateHrefForReceipt(receipt)}>Select</Link>
                      </Button>
                    </AccountsTableActionCell>
                  </AccountsTableCell>
                </AccountsTableRow>
              ))
            )}
          </AccountsTableBody>
        </AccountsTable>
      </AccountsTableScroll>
    </div>
  );
}
