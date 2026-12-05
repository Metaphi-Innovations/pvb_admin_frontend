"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { billWiseOnAccountReceiptsHref } from "@/lib/accounts/bill-wise-outstanding";

/** Legacy route — redirects to the combined On-Account Receipts page. */
export default function AllocatedReceiptsRedirectPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const ledgerKey = decodeURIComponent(String(params.id ?? "")).trim();

  useEffect(() => {
    if (!ledgerKey) return;
    const from = new URLSearchParams(window.location.search).get("from");
    router.replace(
      billWiseOnAccountReceiptsHref({
        ledgerKey,
        from,
        tab: "allocated",
      }),
    );
  }, [ledgerKey, router]);

  return (
    <div className="py-16 text-center text-sm text-muted-foreground">
      Redirecting…
    </div>
  );
}
