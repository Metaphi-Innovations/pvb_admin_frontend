"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AccountsPageShell } from "@/components/accounts/AccountsPageShell";
import { OnAccountReceiptsSection } from "@/components/accounts/outstanding/OnAccountReceiptsSection";
import { Button } from "@/components/ui/button";
import { accountsBreadcrumb } from "@/lib/accounts/accounts-nav";
import {
  billWiseAllocateAdvanceHref,
  billWiseOutstandingHref,
} from "@/lib/accounts/bill-wise-outstanding";

export default function OnAccountReceiptsPageClient({
  ledgerKey,
  from,
  partyCode,
  partyName,
  defaultTab = "available",
}: {
  ledgerKey: string;
  from?: string | null;
  partyCode?: string;
  partyName?: string;
  defaultTab?: "available" | "allocated";
}) {
  const backHref = billWiseOutstandingHref(
    ledgerKey,
    from === "gl" || from === "coa" ? from : undefined,
    ledgerKey,
  );
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <AccountsPageShell
      layout="split"
      breadcrumbs={[
        ...accountsBreadcrumb(
          "Chart of Accounts",
          partyName || "Ledger",
          backHref,
        ),
        { label: "Bill-wise Outstanding", href: backHref },
        { label: "On-Account Receipts" },
      ]}
      title="On-Account / Advance Receipts"
      description={`${partyCode || "—"} · ${partyName || "Ledger"} · Allocate available credit or unsettle receipt–invoice links`}
      actions={
        <Button
          variant="outline"
          size="sm"
          className="h-8 text-xs gap-1.5"
          asChild
        >
          <Link href={backHref}>
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Bill-wise
          </Link>
        </Button>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-border bg-white">
        <OnAccountReceiptsSection
          partyLedgerId={ledgerKey}
          refreshKey={refreshKey}
          enabled
          variant="page"
          defaultTab={defaultTab}
          onChanged={() => setRefreshKey((k) => k + 1)}
          allocateHrefForReceipt={(receipt) =>
            billWiseAllocateAdvanceHref({
              ledgerKey,
              advanceOpenItemId: receipt.openItemId,
              from,
            })
          }
        />
      </div>
    </AccountsPageShell>
  );
}
