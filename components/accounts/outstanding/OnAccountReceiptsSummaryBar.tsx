"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/accounts/money-format";
import { BillWiseOutstandingService } from "@/services/bill-wise-outstanding.service";

export function OnAccountReceiptsSummaryBar({
  partyLedgerId,
  viewHref,
  refreshKey,
  enabled = true,
}: {
  partyLedgerId?: string | null;
  viewHref: string;
  refreshKey?: number | string;
  enabled?: boolean;
}) {
  const [totalAvailable, setTotalAvailable] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!enabled || !partyLedgerId) {
      setTotalAvailable(0);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const data =
          await BillWiseOutstandingService.listOnAccountReceipts(partyLedgerId);
        if (!cancelled) setTotalAvailable(data.totalAvailable);
      } catch {
        if (!cancelled) setTotalAvailable(0);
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
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">
            On-Account / Advance Receipts
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Allocate available credit against open invoices, or review and
            unsettle existing receipt–invoice links without reversing the
            voucher.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs tabular-nums text-muted-foreground">
            Total available:{" "}
            <span className="font-semibold text-brand-700">
              {loading ? "…" : formatMoney(totalAvailable)}
            </span>
          </div>
          <Button asChild variant="outline" size="sm" className="h-7 text-xs">
            <Link href={viewHref}>View</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
