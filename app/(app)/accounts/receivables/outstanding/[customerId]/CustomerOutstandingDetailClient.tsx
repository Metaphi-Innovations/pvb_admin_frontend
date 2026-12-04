"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Info } from "lucide-react";
import { AccountsPageShell } from "@/components/accounts/AccountsPageShell";
import { accountsBreadcrumb } from "@/lib/accounts/accounts-nav";
import { useAccountsSectionRefresh } from "@/lib/accounts/use-accounts-section-refresh";
import { formatDisplayDate } from "@/lib/accounts/date-display";
import { formatMoney } from "@/lib/accounts/money-format";
import { ReceivablesService } from "@/services/receivables.service";
import type {
  CustomerOutstandingDetailApi,
  CustomerReceiptHistoryRow,
} from "@/types/receivables.types";
import { defaultAsOnDate } from "@/lib/accounts/report-date-presets";
import {
  fetchCustomerReceiptHistory,
  paymentVoucherStatusToBadgeKey,
} from "@/lib/accounts/outstanding-voucher-history";
import { receiptViewPath } from "@/app/(app)/accounts/vouchers/receipt/receipt-voucher-utils";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
import { PartyCrossNavButtons } from "@/components/accounts/PartyCrossNavButtons";
import { buildReceivablesDetailCrossNavLinks } from "@/lib/accounts/party-cross-nav";
import { resolveCustomerPartyLedgerId } from "@/lib/accounts/resolve-party-ledger";
import { loadChartOfAccounts } from "@/app/(app)/accounts/masters/chart-of-accounts/chart-of-accounts-data";
import { mapCustomerDetailInvoiceRow } from "@/lib/accounts/receivables-api-mappers";
import {
  AccountsTableActionCell,
  AccountsViewAction,
  accountsActionColClass,
} from "@/components/accounts/AccountsTableActions";

function parseReceiptInvoiceLabels(invoiceNos: string): string[] {
  const raw = invoiceNos.trim();
  if (!raw || raw === "—" || raw === "Advance / Unallocated") return [];
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function ReceiptInvoiceNosCell({ invoiceNos }: { invoiceNos: string }) {
  const labels = parseReceiptInvoiceLabels(invoiceNos);
  if (labels.length === 0) {
    return <>{invoiceNos || "—"}</>;
  }
  if (labels.length <= 2) {
    return <span>{labels.join(", ")}</span>;
  }
  return (
    <div className="flex items-center gap-1.5 min-w-0">
      <span className="truncate">{labels.slice(0, 2).join(", ")}</span>
      <TooltipProvider delayDuration={150}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="inline-flex shrink-0 p-0.5 rounded text-muted-foreground hover:text-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
              aria-label={`Show all ${labels.length} linked invoices`}
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs max-h-48 overflow-y-auto">
            <p className="mb-1 font-semibold text-[11px]">
              Linked invoices ({labels.length})
            </p>
            <ul className="space-y-0.5 font-mono text-[10px]">
              {labels.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
}

export default function CustomerOutstandingDetailClient() {
  const params = useParams();
  const customerId = String(params.customerId ?? "");
  const [asOnDate] = useState(defaultAsOnDate());

  const sectionRefresh = useAccountsSectionRefresh();
  const [detail, setDetail] = useState<CustomerOutstandingDetailApi | null>(null);
  const [receiptHistory, setReceiptHistory] = useState<CustomerReceiptHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [partyLedgerId, setPartyLedgerId] = useState<string | null>(null);

  useEffect(() => {
    if (!customerId) {
      setDetail(null);
      setReceiptHistory([]);
      setPartyLedgerId(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [data, ledgerId] = await Promise.all([
          ReceivablesService.getCustomerOutstanding(customerId),
          resolveCustomerPartyLedgerId(customerId),
        ]);
        if (!cancelled) {
          setDetail(data);
          setPartyLedgerId(ledgerId);
        }
      } catch (e) {
        if (!cancelled) {
          setDetail(null);
          setPartyLedgerId(null);
          setError(
            e instanceof Error ? e.message : "Failed to load customer outstanding.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId, sectionRefresh]);

  useEffect(() => {
    if (!customerId) return;
    let cancelled = false;
    (async () => {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const history = await fetchCustomerReceiptHistory(customerId, asOnDate);
        if (!cancelled) setReceiptHistory(history);
      } catch (e) {
        if (!cancelled) {
          setReceiptHistory([]);
          setHistoryError(
            e instanceof Error ? e.message : "Failed to load receipt history.",
          );
        }
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId, asOnDate, sectionRefresh]);

  const coaLedgerId = useMemo(() => {
    const hit = loadChartOfAccounts().find((r) => {
      if (r.nodeLevel !== "ledger") return false;
      const sourceId = r.masterId ?? r.erpSourceId;
      return String(sourceId) === String(customerId);
    });
    return hit?.id;
  }, [customerId, sectionRefresh]);

  const openInvoices = useMemo(
    () =>
      (detail?.openInvoices ?? [])
        .map(mapCustomerDetailInvoiceRow)
        .filter((inv) => inv.outstanding > 0.009),
    [detail],
  );

  if (loading) {
    return (
      <AccountsPageShell
        breadcrumbs={accountsBreadcrumb(
          "Receivables",
          "Customer Outstanding",
          "/accounts/receivables/outstanding",
        )}
        title="Customer Outstanding Details"
        description="Loading…"
        layout="standard"
      >
        <div className="p-8 text-center text-sm text-muted-foreground">
          Loading customer outstanding…
        </div>
      </AccountsPageShell>
    );
  }

  if (!detail) {
    return (
      <AccountsPageShell
        breadcrumbs={accountsBreadcrumb(
          "Receivables",
          "Customer Outstanding",
          "/accounts/receivables/outstanding",
        )}
        title="Customer Not Found"
        description={error || "No customer outstanding record for this ID."}
        layout="standard"
      >
        <div className="p-8 text-center">
          <Link
            href="/accounts/receivables/outstanding"
            className="text-sm text-brand-600 hover:underline inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Customer Outstanding
          </Link>
        </div>
      </AccountsPageShell>
    );
  }

  const { customer } = detail;
  const crossNav = buildReceivablesDetailCrossNavLinks({
    customerId: customer.customerId,
    ledgerId: coaLedgerId,
    partyLedgerId,
  });

  return (
    <AccountsPageShell
      breadcrumbs={[
        ...accountsBreadcrumb(
          "Receivables",
          "Customer Outstanding",
          "/accounts/receivables/outstanding",
        ),
        { label: customer.customerName },
      ]}
      title="Customer Outstanding Details"
      description={`${customer.customerCode} · ${customer.territory || "—"}`}
      actions={
        <Link href="/accounts/receivables/outstanding">
          <Button
            variant="outline"
            size="sm"
            className="h-9 text-sm font-medium gap-1"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </Button>
        </Link>
      }
      layout="split"
      className="h-full min-h-0"
    >
      <div className="flex-1 min-h-0 overflow-auto">
        <div className="border-b border-border/60 bg-white px-4 py-3 space-y-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">
              Customer Information
            </p>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
              {[
                ["Customer", customer.customerName],
                ["Code", customer.customerCode],
                ["GSTIN", customer.gstin || "—"],
                ["Mobile", customer.mobile || "—"],
                ["Credit Limit", formatMoney(customer.creditLimit ?? 0)],
                ["Territory", customer.territory || "—"],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="text-xs uppercase text-muted-foreground font-semibold">
                    {label}
                  </p>
                  <p className="font-medium mt-0.5">{value}</p>
                </div>
              ))}
            </div>
          </div>

          <PartyCrossNavButtons items={crossNav} label="Go to" />

          <div className="grid grid-cols-3 gap-3 rounded-lg border border-border/60 bg-muted/10 p-3 text-xs">
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold">
                Total Sales
              </p>
              <p className="text-sm font-bold mt-0.5 tabular-nums">
                {formatMoney(detail.totalSales)}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold">
                Total Receipts
              </p>
              <p className="text-sm font-bold mt-0.5 tabular-nums">
                {formatMoney(detail.totalReceipts)}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold">
                Current Outstanding
              </p>
              <p className="text-sm font-bold mt-0.5 tabular-nums text-brand-700">
                {formatMoney(detail.currentOutstanding)}
              </p>
            </div>
          </div>
        </div>

        <section className="bg-white shadow-sm border-t border-border/60">
          <div className="px-4 py-2.5 border-b border-border bg-muted/20">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Open Invoices
            </p>
          </div>
          <AccountsTableScroll className="!flex-none max-h-none overflow-visible">
            <AccountsTable minWidth={900}>
              <AccountsTableHead>
                <AccountsTableHeadRow>
                  <AccountsTableHeadCell>Invoice No.</AccountsTableHeadCell>
                  <AccountsTableHeadCell>Invoice Date</AccountsTableHeadCell>
                  <AccountsTableHeadCell align="right">
                    Invoice Amount
                  </AccountsTableHeadCell>
                  <AccountsTableHeadCell align="right">Received</AccountsTableHeadCell>
                  <AccountsTableHeadCell align="right">Outstanding</AccountsTableHeadCell>
                  <AccountsTableHeadCell>Due Date</AccountsTableHeadCell>
                  <AccountsTableHeadCell
                    align="right"
                    className={accountsActionColClass("single")}
                  />
                </AccountsTableHeadRow>
              </AccountsTableHead>
              <AccountsTableBody>
                {openInvoices.length === 0 ? (
                  <AccountsTableRow>
                    <AccountsTableCell colSpan={7} className="accounts-table-empty">
                      No open invoices for this customer.
                    </AccountsTableCell>
                  </AccountsTableRow>
                ) : (
                  openInvoices.map((invoice) => {
                    const invoiceDetailHref = `/accounts/receivables/outstanding/invoice/${invoice.openItemId}`;
                    return (
                      <AccountsTableRow key={invoice.openItemId}>
                        <AccountsTableCell mono>
                          <Link
                            href={invoiceDetailHref}
                            className="font-semibold text-brand-700 hover:underline"
                          >
                            {invoice.invoiceNo}
                          </Link>
                        </AccountsTableCell>
                        <AccountsTableCell>
                          {formatDisplayDate(invoice.invoiceDate)}
                        </AccountsTableCell>
                        <AccountsTableCell align="right" money>
                          {formatMoney(invoice.invoiceAmount)}
                        </AccountsTableCell>
                        <AccountsTableCell align="right" money>
                          {formatMoney(invoice.paidAmount)}
                        </AccountsTableCell>
                        <AccountsTableCell align="right" money>
                          {formatMoney(invoice.outstanding)}
                        </AccountsTableCell>
                        <AccountsTableCell>
                          {formatDisplayDate(invoice.dueDate)}
                        </AccountsTableCell>
                        <AccountsTableCell align="right">
                          <AccountsTableActionCell variant="single">
                            <AccountsViewAction
                              title="View invoice"
                              href={invoiceDetailHref}
                            />
                          </AccountsTableActionCell>
                        </AccountsTableCell>
                      </AccountsTableRow>
                    );
                  })
                )}
              </AccountsTableBody>
            </AccountsTable>
          </AccountsTableScroll>
        </section>

        <section className="bg-white shadow-sm border-t border-border/60">
          <div className="px-4 py-2.5 border-b border-border bg-muted/20">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Receipt History
            </p>
            {historyError ? (
              <p className="text-xs text-red-600 mt-1">{historyError}</p>
            ) : null}
          </div>
          <AccountsTableScroll className="!flex-none max-h-none overflow-visible">
            <AccountsTable minWidth={960}>
              <AccountsTableHead>
                <AccountsTableHeadRow>
                  <AccountsTableHeadCell>Receipt No.</AccountsTableHeadCell>
                  <AccountsTableHeadCell>Date</AccountsTableHeadCell>
                  <AccountsTableHeadCell align="right">Amount</AccountsTableHeadCell>
                  <AccountsTableHeadCell align="right">
                    Allocated
                  </AccountsTableHeadCell>
                  <AccountsTableHeadCell>Invoice No.</AccountsTableHeadCell>
                  <AccountsTableHeadCell>Bank Account</AccountsTableHeadCell>
                  <AccountsTableHeadCell>Reference</AccountsTableHeadCell>
                  <AccountsTableHeadCell>Status</AccountsTableHeadCell>
                </AccountsTableHeadRow>
              </AccountsTableHead>
              <AccountsTableBody>
                {historyLoading && receiptHistory.length === 0 ? (
                  <AccountsTableRow>
                    <AccountsTableCell colSpan={8} className="accounts-table-empty">
                      Loading receipt history…
                    </AccountsTableCell>
                  </AccountsTableRow>
                ) : receiptHistory.length === 0 ? (
                  <AccountsTableRow>
                    <AccountsTableCell colSpan={8} className="accounts-table-empty">
                      No receipt vouchers recorded for this customer.
                    </AccountsTableCell>
                  </AccountsTableRow>
                ) : (
                  receiptHistory.map((receipt) => (
                    <AccountsTableRow
                      key={receipt.receiptVoucherId}
                      className="group"
                    >
                      <AccountsTableCell mono>
                        <Link
                          href={receiptViewPath(receipt.receiptVoucherId)}
                          className="font-semibold text-brand-700 hover:underline"
                        >
                          {receipt.receiptNo}
                        </Link>
                      </AccountsTableCell>
                      <AccountsTableCell>
                        {formatDisplayDate(receipt.receiptDate)}
                      </AccountsTableCell>
                      <AccountsTableCell align="right" money>
                        {formatMoney(receipt.amount)}
                      </AccountsTableCell>
                      <AccountsTableCell align="right" money>
                        {formatMoney(receipt.allocatedAmount)}
                      </AccountsTableCell>
                      <AccountsTableCell mono>
                        <ReceiptInvoiceNosCell
                          invoiceNos={receipt.invoiceNos || "—"}
                        />
                      </AccountsTableCell>
                      <AccountsTableCell>{receipt.bankAccount}</AccountsTableCell>
                      <AccountsTableCell mono>{receipt.referenceNo}</AccountsTableCell>
                      <AccountsTableCell>
                        <StatusBadge
                          status={paymentVoucherStatusToBadgeKey(receipt.status)}
                          label={receipt.statusLabel}
                          size="sm"
                          showDot
                        />
                      </AccountsTableCell>
                    </AccountsTableRow>
                  ))
                )}
              </AccountsTableBody>
            </AccountsTable>
          </AccountsTableScroll>
        </section>
      </div>
    </AccountsPageShell>
  );
}
