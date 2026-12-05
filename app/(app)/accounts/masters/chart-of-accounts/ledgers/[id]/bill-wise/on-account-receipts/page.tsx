"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  resolveBillWiseLedgerContext,
  type ResolvedBillWiseLedgerContext,
} from "@/lib/accounts/resolve-party-ledger";
import OnAccountReceiptsPageClient from "./OnAccountReceiptsPageClient";

export default function OnAccountReceiptsPage() {
  const params = useParams<{ id: string }>();
  const ledgerKey = decodeURIComponent(String(params.id ?? "")).trim();
  const [from, setFrom] = useState<string | null | undefined>(undefined);
  const [defaultTab, setDefaultTab] = useState<"available" | "allocated">(
    "available",
  );
  const [resolved, setResolved] = useState<ResolvedBillWiseLedgerContext | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    setFrom(qs.get("from"));
    setDefaultTab(qs.get("tab") === "allocated" ? "allocated" : "available");
  }, []);

  useEffect(() => {
    if (!ledgerKey) {
      setResolved(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const ctx = await resolveBillWiseLedgerContext(ledgerKey);
        if (!cancelled) setResolved(ctx);
      } catch {
        if (!cancelled) setResolved(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ledgerKey]);

  if (!ledgerKey) {
    return (
      <div className="py-16 text-center text-sm text-muted-foreground">
        Invalid on-account receipts link.
      </div>
    );
  }

  if (from === undefined || loading) {
    return (
      <div className="py-16 text-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }

  const partyLedgerId = resolved?.partyLedgerId || ledgerKey;

  return (
    <OnAccountReceiptsPageClient
      ledgerKey={partyLedgerId}
      from={from}
      partyCode={resolved?.partyCode}
      partyName={resolved?.partyName}
      defaultTab={defaultTab}
    />
  );
}
