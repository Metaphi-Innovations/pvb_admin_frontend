"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  resolveBillWiseLedgerContext,
  type ResolvedBillWiseLedgerContext,
} from "@/lib/accounts/resolve-party-ledger";
import AllocateOnAccountAdvanceClient from "./AllocateOnAccountAdvanceClient";

export default function AllocateOnAccountAdvancePage() {
  const params = useParams<{ id: string; advanceOpenItemId: string }>();
  const ledgerKey = decodeURIComponent(String(params.id ?? "")).trim();
  const advanceOpenItemId = decodeURIComponent(
    String(params.advanceOpenItemId ?? ""),
  ).trim();
  const [from, setFrom] = useState<string | null | undefined>(undefined);
  const [resolved, setResolved] = useState<ResolvedBillWiseLedgerContext | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setFrom(new URLSearchParams(window.location.search).get("from"));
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

  if (!ledgerKey || !advanceOpenItemId) {
    return (
      <div className="py-16 text-center text-sm text-muted-foreground">
        Invalid allocation link.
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
    <AllocateOnAccountAdvanceClient
      ledgerKey={partyLedgerId}
      advanceOpenItemId={advanceOpenItemId}
      from={from}
      partyCode={resolved?.partyCode}
      partyName={resolved?.partyName}
    />
  );
}
