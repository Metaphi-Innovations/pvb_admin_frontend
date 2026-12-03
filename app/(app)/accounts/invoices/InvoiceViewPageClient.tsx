"use client";

/**
 * Sales Invoice View — read-only layout aligned with Generate Sales Invoice (soGen).
 * Does not change totals, posting, PDF, or edit flow.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ChevronDown, Download, Mail } from "lucide-react";
import { showToast } from "@/lib/toast";
import { dispatchAccountsDataChanged } from "@/lib/accounts/accounts-data-events";
import { SendSalesInvoiceEmailModal } from "@/app/(app)/accounts/transactions/invoices/SendSalesInvoiceEmailModal";
import { loadProducts } from "@/app/(app)/masters/products/product-data";
import {
  calcLineAmounts,
  getInvoiceById,
  getInvoiceRowActions,
  type InvoiceAppliedCnScheme,
  type InvoiceLineItem,
  type InvoiceRecord,
} from "./invoices-data";
import { formatSchemeRupee } from "@/app/(app)/masters/scheme/product-near-expiry-scheme";
import {
  SalesInvoiceService,
  mapSalesInvoiceDetailToRecord,
  type CancelEwayBillInput,
  type PreviewEwayBillResult,
  type UpdateTransportDetailsPayload,
} from "@/services/sales-invoice.service";
import { useBankAccountOptions } from "@/hooks/accounts/use-bank-accounts-list";
import { bankAccountOptionToPrintDetails } from "@/components/accounts/WarehouseMappedBankAccountSelect";
import {
  calcAdditionalExpensesTotals,
  resolveInvoiceAdditionalExpenses,
} from "./invoice-additional-expenses";
import { GoodsInvoiceAdditionalChargesEditor } from "./components/GoodsInvoiceAdditionalChargesEditor";
import { InvoiceViewStatutorySection } from "./components/InvoiceViewStatutorySection";
import { EwayBillPreviewDialog } from "./components/EwayBillPreviewDialog";
import { EwayBillCancelDialog } from "./components/EwayBillCancelDialog";
import {
  recordToTransportState,
  transportStateToPayload,
} from "./components/EditTransportDetailsDialog";
import {
  GoodsTransportStatutorySection,
  type GoodsTransportStatutoryState,
} from "./components/GoodsTransportStatutorySection";
import { downloadSalesInvoiceEwayBillPdf } from "./eway-bill-official-pdf";
import { downloadInvoicePdf } from "./invoice-pdf";
import {
  openProformaInvoicePreview,
  openTaxInvoicePreview,
  TAX_INVOICE_COPY_LABELS,
} from "@/app/(app)/accounts/transactions/invoices/sales-invoice-official-pdf";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatSignedRoundOff } from "@/components/accounts/voucher-form/VoucherSignedRoundOffInput";
import {
  formatINR,
  INVOICES_LIST_PATH,
  invoicesListHrefForSourceType,
  safeInternalReturnPath,
  withReturnTo,
} from "./invoice-utils";
import {
  resolveWorkflowStatus,
  WORKFLOW_STATUS_LABELS,
} from "@/lib/accounts/accounts-maker-checker";
import { getInvoiceGstBreakup, getLineGstSplit } from "@/lib/accounts/invoice-gst-breakup";
import {
  INVOICE_TYPE_LABELS,
  resolveInvoiceDocumentType,
} from "@/lib/accounts/invoice-type";
import { formatMoneyOrDash } from "@/lib/accounts/money-format";
import { GENERAL_LEDGER_HREF } from "@/lib/accounts/general-ledger-data";
import { accountsBreadcrumb } from "@/lib/accounts/accounts-nav";
import { cn } from "@/lib/utils";
import {
  InvoiceFormLayout,
  INVOICE_FORM_GRID_CLASS,
} from "@/app/(app)/accounts/components/InvoiceFormLayout";
import { VoucherFormSectionCard } from "@/components/accounts/voucher-form/VoucherFormSectionCard";
import {
  TransactionViewHero,
  buildVoucherViewMeta,
  voucherStatusToBadgeKey,
} from "@/components/accounts/voucher-form/TransactionViewHero";
import {
  formatMonthYear,
  invoiceHasProductDiscount,
  lineHasProductDiscount,
  resolveDisplayDiscountAmount,
  resolveDisplayDiscountPct,
  resolveLineDiscountParts,
  resolveLineSku,
} from "./invoice-view-display";

function schemeRateLabel(line: InvoiceLineItem): string {
  if (line.schemeDiscountType === "Rupees" && (line.schemeDiscountAmount ?? 0) > 0) {
    return `₹${line.schemeDiscountAmount}/unit`;
  }
  if (line.schemeDiscountType === "Percentage" && (line.schemeDiscountPercent ?? 0) > 0) {
    return `${line.schemeDiscountPercent}%`;
  }
  return "";
}
import { formatDisplayDate } from "@/lib/accounts/date-display";
import "./sales-order-invoice-form-compact.css";
import "@/components/accounts/voucher-form/transaction-view.css";

function Field({
  label,
  value,
  mono,
  multiline,
  className,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  multiline?: boolean;
  className?: string;
}) {
  const empty =
    value == null || value === "" || (typeof value === "string" && !value.trim());
  const title = typeof value === "string" && value.trim() ? value : undefined;
  return (
    <div className={cn("so-goods-field so-goods-field--view min-w-0 w-full", className)}>
      <p className="so-goods-field__label">{label}</p>
      <div
        className={cn(
          "so-goods-ro text-xs font-medium min-w-0 w-full",
          multiline && "so-goods-ro--multiline h-auto min-h-[var(--so-ctrl-h)] items-start py-1.5 whitespace-pre-wrap",
          mono && "so-goods-ro--mono font-mono text-brand-700",
          empty && "text-muted-foreground",
        )}
        title={title}
      >
        {multiline ? (
          empty ? "—" : value
        ) : (
          <span className="block min-w-0 truncate">{empty ? "—" : value}</span>
        )}
      </div>
    </div>
  );
}

function SummaryRow({
  label,
  value,
  grand,
}: {
  label: string;
  value: React.ReactNode;
  grand?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 py-0.5",
        grand && "border-t border-border/60 pt-1.5 mt-0.5",
      )}
    >
      <span className={grand ? "so-grand-total-label" : "so-summary-label"}>{label}</span>
      <span className={grand ? "so-grand-total-value" : "so-summary-value"}>{value}</span>
    </div>
  );
}

function ServiceLinesTable({
  lines,
  interstate,
}: {
  lines: InvoiceLineItem[];
  interstate: boolean;
}) {
  const headers = interstate
    ? ([
        "Service Description",
        "Income Ledger",
        "SAC Code",
        "Qty",
        "UOM",
        "Rate",
        "Disc %",
        "Disc Amt",
        "Taxable",
        "GST %",
        "IGST",
        "Line Total",
      ] as const)
    : ([
        "Service Description",
        "Income Ledger",
        "SAC Code",
        "Qty",
        "UOM",
        "Rate",
        "Disc %",
        "Disc Amt",
        "Taxable",
        "GST %",
        "CGST",
        "SGST",
        "Line Total",
      ] as const);

  const rightAlign = new Set([
    "Qty",
    "Rate",
    "Disc %",
    "Disc Amt",
    "Taxable",
    "GST %",
    "CGST",
    "SGST",
    "IGST",
    "Line Total",
  ]);

  return (
    <div className="so-goods-product-table-wrap overflow-x-auto">
      <table className="w-full text-xs min-w-[980px] so-invoice-table">
        <thead className="border-b border-border/60 bg-muted/20">
          <tr>
            {headers.map((h) => (
              <th
                key={h}
                className={cn(
                  "px-2 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap",
                  rightAlign.has(h) && "text-right",
                )}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className="py-8 text-center text-muted-foreground">
                No service lines on this invoice.
              </td>
            </tr>
          ) : (
            lines.map((line) => {
              const discPct = resolveDisplayDiscountPct(line);
              const discAmt = resolveDisplayDiscountAmount(line);
              const split = getLineGstSplit(line, interstate);
              const ledgerLabel =
                [line.incomeLedgerCode, line.incomeLedgerName].filter(Boolean).join(" · ") ||
                "—";

              return (
                <tr key={line.id} className="border-b border-border/40 last:border-0">
                  <td className="px-2 py-1.5 align-middle min-w-[160px]">
                    <p className="leading-tight truncate" title={line.productName}>
                      {line.productName || line.description || "—"}
                    </p>
                  </td>
                  <td className="px-2 py-1.5 align-middle min-w-[180px]">
                    <p className="leading-tight truncate" title={ledgerLabel}>
                      {ledgerLabel}
                    </p>
                  </td>
                  <td className="px-2 py-1.5 align-middle text-muted-foreground whitespace-nowrap">
                    {line.hsn?.trim() || "—"}
                  </td>
                  <td className="px-2 py-1.5 align-middle text-right tabular-nums">{line.qty}</td>
                  <td className="px-2 py-1.5 align-middle whitespace-nowrap">{line.unit || "—"}</td>
                  <td className="px-2 py-1.5 align-middle text-right tabular-nums">
                    {formatINR(line.unitPrice)}
                  </td>
                  <td className="px-2 py-1.5 align-middle text-right tabular-nums">
                    {discPct > 0 ? `${discPct}%` : "—"}
                  </td>
                  <td className="px-2 py-1.5 align-middle text-right tabular-nums">
                    {discAmt > 0 ? formatINR(discAmt) : "—"}
                  </td>
                  <td className="px-2 py-1.5 align-middle text-right tabular-nums">
                    {formatINR(split.taxable)}
                  </td>
                  <td className="px-2 py-1.5 align-middle text-right tabular-nums">
                    {line.taxPct > 0 ? `${line.taxPct}%` : "—"}
                  </td>
                  {interstate ? (
                    <td className="px-2 py-1.5 align-middle text-right tabular-nums text-muted-foreground">
                      {formatMoneyOrDash(split.igst)}
                    </td>
                  ) : (
                    <>
                      <td className="px-2 py-1.5 align-middle text-right tabular-nums text-muted-foreground">
                        {formatMoneyOrDash(split.cgst)}
                      </td>
                      <td className="px-2 py-1.5 align-middle text-right tabular-nums text-muted-foreground">
                        {formatMoneyOrDash(split.sgst)}
                      </td>
                    </>
                  )}
                  <td className="px-2 py-1.5 align-middle text-right tabular-nums font-medium">
                    {formatINR(split.lineTotal)}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

function ProductTable({
  lines,
  interstate,
  productCodeById,
  productSkuByUuid,
  hideDiscount = false,
}: {
  lines: InvoiceLineItem[];
  interstate: boolean;
  productCodeById: Map<number, string>;
  productSkuByUuid: Map<string, string>;
  hideDiscount?: boolean;
}) {
  const baseHeaders = interstate
    ? ([
        "Product",
        "SKU",
        "Batch No.",
        "HSN",
        "Qty of Case",
        "Qty",
        "UOM",
        "Rate",
        "Gross Amount",
        "Scheme Applied",
        "Final Rate",
        "Manual Discount",
        "Taxable",
        "GST %",
        "IGST",
        "Line Total",
        "Sales Person",
      ] as const)
    : ([
        "Product",
        "SKU",
        "Batch No.",
        "HSN",
        "Qty of Case",
        "Qty",
        "UOM",
        "Rate",
        "Gross Amount",
        "Scheme Applied",
        "Final Rate",
        "Manual Discount",
        "Taxable",
        "GST %",
        "CGST",
        "SGST",
        "Line Total",
        "Sales Person",
      ] as const);
  const discountHeaders = new Set(["Scheme Applied", "Final Rate", "Manual Discount"]);
  const headers = hideDiscount
    ? baseHeaders.filter((h) => !discountHeaders.has(h))
    : [...baseHeaders];

  const rightAlign = new Set([
    "Qty of Case",
    "Qty",
    "Rate",
    "Gross Amount",
    "Final Rate",
    "Manual Discount",
    "Taxable",
    "GST %",
    "CGST",
    "SGST",
    "IGST",
    "Line Total",
  ]);

  const colClassByHeader: Record<string, string> = {
    Product: "so-col-product",
    SKU: "so-col-sku",
    "Batch No.": "so-col-batch",
    HSN: "so-col-hsn",
    "Qty of Case": "so-col-qty-case",
    Qty: "so-col-qty",
    UOM: "so-col-uom",
    Rate: "so-col-rate",
    "Gross Amount": "so-col-gross",
    "Scheme Applied": "so-col-scheme",
    "Final Rate": "so-col-final-rate",
    "Manual Discount": "so-col-manual-disc",
    Taxable: "so-col-taxable",
    "GST %": "so-col-gst-pct",
    CGST: "so-col-gst-amt",
    SGST: "so-col-gst-amt",
    IGST: "so-col-gst-amt",
    "Line Total": "so-col-line-total",
    "Sales Person": "so-col-salesperson",
  };

  return (
    <div className="so-goods-product-table-wrap">
      <table
        className={cn(
          "w-full text-xs so-goods-product-table table-fixed",
          hideDiscount ? "min-w-[1100px]" : "min-w-[1680px]",
        )}
      >
        <thead className="border-b border-border/60 bg-muted/20">
          <tr>
            {headers.map((h) => (
              <th
                key={h}
                className={cn(
                  "px-2 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap",
                  colClassByHeader[h],
                  rightAlign.has(h) && "text-right",
                )}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className="py-8 text-center text-muted-foreground">
                No line items on this invoice.
              </td>
            </tr>
          ) : (
            lines.map((line) => {
              const { base } = calcLineAmounts(line);
              const disc = resolveLineDiscountParts(line);
              /** GST / taxable / line total from stored line amounts — do not re-apply scheme % into totals. */
              const split = getLineGstSplit(line, interstate);
              const sku = resolveLineSku(line, productCodeById, productSkuByUuid);
              const hasScheme = lineHasProductDiscount(line);

              return (
                <tr key={line.id} className="border-b border-border/40 last:border-0">
                  <td className="px-2 py-1.5 align-middle so-col-product">
                    <p className="so-product-name leading-tight truncate" title={line.productName}>
                      {line.productName || "—"}
                    </p>
                    <p className="so-product-meta mt-0.5 leading-tight">
                      MFG Date: {formatMonthYear(line.manufacturingDate)}
                    </p>
                    <p className="so-product-meta leading-tight">
                      EXP Date: {formatMonthYear(line.expiryDate)}
                    </p>
                  </td>
                  <td className="px-2 py-1.5 align-middle so-col-sku">
                    <p className="so-sku-value leading-tight truncate">{sku || "—"}</p>
                  </td>
                  <td className="px-2 py-1.5 align-middle so-col-batch">
                    <p className="so-batch-value leading-tight truncate">
                      {line.batchNo?.trim() || "—"}
                    </p>
                  </td>
                  <td className="px-2 py-1.5 align-middle so-col-hsn text-left text-muted-foreground">
                    {line.hsn?.trim() || "—"}
                  </td>
                  <td className="px-2 py-1.5 align-middle so-col-qty-case so-cell-num text-muted-foreground">
                    {line.qtyInCase != null && line.qtyInCase > 0 ? line.qtyInCase : "—"}
                  </td>
                  <td className="px-2 py-1.5 align-middle so-col-qty so-cell-num tabular-nums">
                    {line.qty}
                  </td>
                  <td className="px-2 py-1.5 align-middle so-col-uom whitespace-nowrap">
                    {line.unit || "—"}
                  </td>
                  <td className="px-2 py-1.5 align-middle so-col-rate so-cell-num">
                    {formatINR(line.unitPrice)}
                  </td>
                  <td className="px-2 py-1.5 align-middle so-col-gross so-cell-num">
                    {formatINR(base)}
                  </td>
                  {!hideDiscount ? (
                    <>
                      <td className="px-2 py-1.5 align-middle so-col-scheme">
                        {hasScheme ? (
                          <div className="min-w-0 max-w-full overflow-hidden">
                            <p className="text-[11px] font-medium leading-tight truncate" title={line.schemeName || "Product Discount"}>
                              {line.schemeName || "Product Discount"}
                            </p>
                            <p className="font-mono text-[10px] text-brand-700 leading-tight truncate">
                              {line.schemeCode || "—"}
                            </p>
                            <p className="text-[10px] text-muted-foreground leading-tight truncate">
                              {schemeRateLabel(line) || "Product Discount"}
                              {disc.schemeAmt > 0 ? ` · −${formatINR(disc.schemeAmt)}` : ""}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 align-middle so-col-final-rate so-cell-num">
                        {formatINR(disc.finalRate)}
                      </td>
                      <td className="px-2 py-1.5 align-middle so-col-manual-disc so-cell-num">
                        {disc.manualAmt > 0 ? (
                          <>
                            <p className="leading-tight">{formatINR(disc.manualAmt)}</p>
                            {disc.manualLabel ? (
                              <p className="so-product-meta leading-tight">{disc.manualLabel}</p>
                            ) : null}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                    </>
                  ) : null}
                  <td className="px-2 py-1.5 align-middle so-col-taxable so-cell-num">
                    {formatINR(split.taxable)}
                  </td>
                  <td className="px-2 py-1.5 align-middle so-col-gst-pct so-cell-num tabular-nums">
                    {line.taxPct > 0 ? `${line.taxPct}%` : "—"}
                  </td>
                  {interstate ? (
                    <td className="px-2 py-1.5 align-middle so-col-gst-amt so-cell-num text-muted-foreground">
                      {formatMoneyOrDash(split.igst)}
                    </td>
                  ) : (
                    <>
                      <td className="px-2 py-1.5 align-middle so-col-gst-amt so-cell-num text-muted-foreground">
                        {formatMoneyOrDash(split.cgst)}
                      </td>
                      <td className="px-2 py-1.5 align-middle so-col-gst-amt so-cell-num text-muted-foreground">
                        {formatMoneyOrDash(split.sgst)}
                      </td>
                    </>
                  )}
                  <td className="px-2 py-1.5 align-middle so-col-line-total so-cell-num font-medium">
                    {formatINR(split.lineTotal)}
                  </td>
                  <td className="px-2 py-1.5 align-middle so-col-salesperson whitespace-nowrap">
                    {line.salesperson?.trim() || "—"}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

function CompactSchemeInformation({ record }: { record: InvoiceRecord }) {
  if (!invoiceHasProductDiscount(record)) return null;
  const schemeLines = record.lineItems.filter(lineHasProductDiscount);
  const primary = schemeLines[0];
  const isSplit = (l: InvoiceLineItem) =>
    l.manualDiscountType != null || l.schemeLineAmount != null;
  const discountAmount = schemeLines.reduce(
    (sum, l) =>
      sum + (isSplit(l) ? resolveLineDiscountParts(l).schemeAmt : resolveDisplayDiscountAmount(l)),
    0,
  );
  const discountPct = isSplit(primary)
    ? primary.schemeDiscountType === "Percentage"
      ? primary.schemeDiscountPercent ?? 0
      : 0
    : resolveDisplayDiscountPct(primary);
  const discountType =
    primary.schemeDiscountType ?? (discountPct > 0 ? "Percentage" : "Rupees");
  const turnoverEligible =
    record.productDiscountTurnoverEligible ??
    !Boolean(record.productDiscountExclusionReason?.trim());
  const exclusionReason = record.productDiscountExclusionReason?.trim() || "";

  return (
    <div className="rounded-lg border border-border/60 bg-muted/10 px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">
        Scheme Information
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px]">
        <span>
          <span className="text-muted-foreground">Scheme Name: </span>
          <span className="font-medium">{primary.schemeName || "Product Discount"}</span>
        </span>
        <span>
          <span className="text-muted-foreground">Scheme Code: </span>
          <span className="font-mono font-semibold text-brand-700">
            {primary.schemeCode || "—"}
          </span>
        </span>
        <span>
          <span className="text-muted-foreground">Discount Type: </span>
          {discountType}
        </span>
        <span>
          <span className="text-muted-foreground">Discount %: </span>
          {discountPct > 0 ? `${discountPct}%` : "—"}
        </span>
        <span>
          <span className="text-muted-foreground">Discount Amount: </span>
          {discountAmount > 0 ? formatINR(discountAmount) : "—"}
        </span>
        <span>
          <span className="text-muted-foreground">Included in Turnover Calculation: </span>
          {turnoverEligible ? "Yes" : "No"}
        </span>
        {!turnoverEligible && exclusionReason ? (
          <span className="basis-full text-muted-foreground">
            Exclusion Reason: <span className="text-foreground">{exclusionReason}</span>
          </span>
        ) : null}
      </div>
    </div>
  );
}

function cnSchemeTypeLabel(type: string): string {
  if (type === "NEAR_EXPIRY") return "Near Expiry";
  if (type === "SPECIAL_SCHEME") return "Special Discount";
  return type || "—";
}

function cnSchemeDiscountLabel(scheme: InvoiceAppliedCnScheme): string {
  if (scheme.discountType === "Percentage" && scheme.discountValue != null) {
    return `${scheme.discountValue}%`;
  }
  if (scheme.discountValue != null) {
    return scheme.schemeType === "NEAR_EXPIRY"
      ? `₹${scheme.discountValue}/unit`
      : formatSchemeRupee(scheme.discountValue);
  }
  return "—";
}

/** Credit Note scheme applied at post — Pending CN benefit; not invoice line discount. */
function CompactAppliedCnSchemeInformation({
  scheme,
}: {
  scheme: InvoiceAppliedCnScheme;
}) {
  const benefit =
    scheme.estimatedBenefitAmount != null && scheme.estimatedBenefitAmount > 0
      ? formatSchemeRupee(scheme.estimatedBenefitAmount)
      : "—";

  return (
    <div className="rounded-lg border border-amber-200/80 bg-amber-50/40 px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-widest text-amber-900/80 mb-1.5">
        Applied Credit Note Scheme
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px]">
        <span>
          <span className="text-muted-foreground">Scheme Name: </span>
          <span className="font-medium">{scheme.schemeName || "—"}</span>
        </span>
        <span>
          <span className="text-muted-foreground">Scheme Code: </span>
          <span className="font-mono font-semibold text-brand-700">
            {scheme.schemeCode || "—"}
          </span>
        </span>
        <span>
          <span className="text-muted-foreground">Scheme Type: </span>
          {cnSchemeTypeLabel(scheme.schemeType)}
        </span>
        <span>
          <span className="text-muted-foreground">Scheme Discount: </span>
          {cnSchemeDiscountLabel(scheme)}
        </span>
        <span>
          <span className="text-muted-foreground">Discount Amount: </span>
          <span className="font-medium tabular-nums">{benefit}</span>
        </span>
        {scheme.runMode ? (
          <span>
            <span className="text-muted-foreground">Applied: </span>
            {scheme.runMode === "AUTOMATIC" ? "Automatic" : "Selected"}
          </span>
        ) : null}
        <span>
          <span className="text-muted-foreground">Included in Turnover Calculation: </span>
          {scheme.excludeFromTurnoverDiscount ? "No" : "Yes"}
        </span>
        {scheme.summary ? (
          <span className="basis-full text-muted-foreground">
            {scheme.summary}
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 text-[10px] text-muted-foreground">
        Settles via Pending Credit Note. Does not change invoice product totals.
      </p>
    </div>
  );
}

export default function InvoiceViewPageClient({
  invoiceId,
}: {
  invoiceId: number | string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [record, setRecord] = useState<InvoiceRecord | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sendEmailOpen, setSendEmailOpen] = useState(false);
  const [eInvoiceBusy, setEInvoiceBusy] = useState(false);
  const [ewayBusy, setEwayBusy] = useState(false);
  const [ewayDownloadBusy, setEwayDownloadBusy] = useState(false);
  const [postingDraft, setPostingDraft] = useState(false);
  const [ewayPreviewOpen, setEwayPreviewOpen] = useState(false);
  const [ewayPreviewLoading, setEwayPreviewLoading] = useState(false);
  const [ewayPreview, setEwayPreview] = useState<PreviewEwayBillResult | null>(
    null,
  );
  const [ewayCancelOpen, setEwayCancelOpen] = useState(false);
  const [transportSaving, setTransportSaving] = useState(false);
  const [transportDraft, setTransportDraft] =
    useState<GoodsTransportStatutoryState | null>(null);

  const listHref = useMemo(
    () =>
      safeInternalReturnPath(
        searchParams.get("returnTo"),
        invoicesListHrefForSourceType(record?.sourceType),
      ),
    [searchParams, record?.sourceType],
  );

  const warehouseIdForBank = record?.warehouseUuid?.trim() || "";
  const bankOptionsQuery = useBankAccountOptions({
    warehouseId: warehouseIdForBank || undefined,
    usage: "RECEIPT",
    enabled: Boolean(warehouseIdForBank),
  });

  const refresh = async () => {
    setLoadError(null);
    const idStr = String(invoiceId);
    if (SalesInvoiceService.isUuid(idStr)) {
      try {
        const dto = await SalesInvoiceService.getById(idStr);
        setRecord(mapSalesInvoiceDetailToRecord(dto));
        return;
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : "Failed to load invoice.");
        setRecord(null);
        return;
      }
    }
    const numericId = Number(invoiceId);
    if (!Number.isFinite(numericId)) {
      router.replace(listHref);
      return;
    }
    const r = getInvoiceById(numericId);
    if (!r) {
      router.replace(listHref);
      return;
    }
    setRecord(r);
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceId]);

  const productCodeById = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of loadProducts()) {
      if (p.sku?.trim()) map.set(p.id, p.sku.trim());
    }
    return map;
  }, []);

  const productSkuByUuid = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of loadProducts()) {
      const uuid = (p as { productUuid?: string }).productUuid?.trim();
      const sku = p.sku?.trim();
      if (uuid && sku) map.set(uuid, sku);
    }
    return map;
  }, []);

  const isServiceViewEarly = record?.sourceType === "service";
  const hasTransportEarly = Boolean(
    record?.transportMode ||
      record?.transporterName ||
      record?.secondaryTransporterName ||
      record?.vehicleNo ||
      record?.lrNo ||
      record?.transportDocNo ||
      record?.distanceKm,
  );
  const showTransportSectionEarly =
    Boolean(record) &&
    !isServiceViewEarly &&
    Boolean(record?.salesInvoiceId) &&
    (hasTransportEarly || Boolean(record?.sourceDispatchId));
  const canEditTransportEarly =
    showTransportSectionEarly &&
    record?.invoiceStatus !== "cancelled" &&
    Boolean(record?.salesInvoiceId) &&
    SalesInvoiceService.isUuid(String(record?.salesInvoiceId || ""));

  useEffect(() => {
    if (!record || !canEditTransportEarly) {
      setTransportDraft(null);
      return;
    }
    setTransportDraft(recordToTransportState(record));
  }, [record, canEditTransportEarly]);

  if (loadError) {
    return (
      <div className="p-6 text-sm text-red-600">
        {loadError}{" "}
        <Link href={listHref} className="underline text-brand-700">
          Back to list
        </Link>
      </div>
    );
  }

  if (!record) return null;

  const actions = getInvoiceRowActions(record);
  const workflowStatus = resolveWorkflowStatus(record.workflow, record.invoiceStatus);
  const invoiceType = resolveInvoiceDocumentType(record);
  const gst = getInvoiceGstBreakup(record);
  const interstate = gst.interstate;
  const isSalesOrderView =
    record.sourceType === "sales_order" ||
    (invoiceType === "sales" && Boolean(record.salesOrderNo || record.dispatchNo));
  const isStockTransferView =
    invoiceType === "stock_transfer" || record.sourceType === "stock_transfer";
  const isServiceView = record.sourceType === "service";
  const canEditDraftOnly = record.invoiceStatus === "draft";
  const salespersonDisplay =
    record.salesperson?.trim() ||
    record.lineItems.find((l) => l.salesperson?.trim())?.salesperson?.trim() ||
    "";

  const bankDetails = (() => {
    if (record.bankAccountPrint) return record.bankAccountPrint;
    const options = bankOptionsQuery.data ?? [];
    if (!options.length) return null;
    const selectedId =
      typeof record.bankAccountId === "string" ? record.bankAccountId.trim() : "";
    const matched = selectedId
      ? options.find((o) => o.bankAccountId === selectedId)
      : undefined;
    const preferred =
      matched || options.find((o) => o.default) || options[0] || null;
    return bankAccountOptionToPrintDetails(preferred);
  })();

  const expenses = resolveInvoiceAdditionalExpenses(
    record.additionalExpenses,
    record.shippingCharges,
    record.otherCharges,
  );
  const expenseTotals = calcAdditionalExpensesTotals(expenses);
  const summaryAdditionalCharges = expenseTotals.addTaxableAmount;
  const summaryAdditionalDiscount = expenseTotals.deductTaxableAmount;
  const allowAdditionalDiscount = isSalesOrderView;

  const productGross = record.lineItems.reduce((s, l) => {
    const { base } = calcLineAmounts(l);
    return s + base;
  }, 0);
  const productDiscount = record.lineItems.reduce(
    (s, l) => s + resolveDisplayDiscountAmount(l),
    0,
  );
  /** Prefer stored discountTotal; derive line discount for display only when seed omitted it. */
  const storedDiscount = record.discountTotal || 0;
  const displayDiscount = storedDiscount > 0 ? storedDiscount : productDiscount;
  const roundOff = record.roundOff ?? 0;
  const gstin =
    record.customerGst?.trim() ||
    (record as InvoiceRecord & { gstin?: string }).gstin?.trim() ||
    "";

  const hasTransport = Boolean(
    record.transportMode ||
      record.transporterName ||
      record.secondaryTransporterName ||
      record.vehicleNo ||
      record.lrNo ||
      record.transportDocNo ||
      record.distanceKm,
  );

  const showTransportSection =
    !isServiceView &&
    Boolean(record.salesInvoiceId) &&
    (hasTransport || Boolean(record.sourceDispatchId));

  const canEditTransport =
    showTransportSection &&
    record.invoiceStatus !== "cancelled" &&
    Boolean(record.salesInvoiceId) &&
    SalesInvoiceService.isUuid(String(record.salesInvoiceId));

  const showStatutorySection =
    record.sourceType !== "service" && Boolean(record.salesInvoiceId);

  const canGenerateStatutory =
    record.invoiceStatus !== "cancelled" && Boolean(record.salesInvoiceId);

  const handleSaveTransportDetails = async () => {
    if (!record?.salesInvoiceId || !transportDraft || transportSaving) return;
    setTransportSaving(true);
    try {
      const payload: UpdateTransportDetailsPayload =
        transportStateToPayload(transportDraft);
      const result = await SalesInvoiceService.updateTransportDetails(
        String(record.salesInvoiceId),
        payload,
      );
      showToast("Transporter details updated.", "success");
      if (result.eway_bill_stale_warning) {
        showToast(
          "E-Way Bill is already generated — cancel and regenerate if statutory details must match.",
          "warning",
        );
      }
      await refresh();
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Failed to update transporter details.",
        "error",
      );
    } finally {
      setTransportSaving(false);
    }
  };

  const handleGenerateIRN = async () => {
    if (!record?.salesInvoiceId || eInvoiceBusy) return;
    setEInvoiceBusy(true);
    try {
      const result = await SalesInvoiceService.generateIrn(
        String(record.salesInvoiceId),
      );
      showToast(
        result.already_generated
          ? "IRN was already generated for this invoice."
          : "IRN generated successfully.",
        "success",
      );
      await refresh();
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Failed to generate IRN.",
        "error",
      );
    } finally {
      setEInvoiceBusy(false);
    }
  };

  const handleOpenEwayPreview = async () => {
    if (!record?.salesInvoiceId || ewayBusy || ewayPreviewLoading) return;
    setEwayPreviewLoading(true);
    setEwayPreview(null);
    setEwayPreviewOpen(true);
    try {
      const preview = await SalesInvoiceService.previewEwayBill(
        String(record.salesInvoiceId),
      );
      setEwayPreview(preview);
      if (preview.already_generated) {
        showToast(
          "E-Way Bill was already generated for this invoice.",
          "success",
        );
      }
    } catch (e) {
      setEwayPreviewOpen(false);
      showToast(
        e instanceof Error ? e.message : "Failed to preview E-Way Bill.",
        "error",
      );
    } finally {
      setEwayPreviewLoading(false);
    }
  };

  const handleConfirmGenerateEway = async () => {
    if (!record?.salesInvoiceId || ewayBusy) return;
    setEwayBusy(true);
    try {
      const result = await SalesInvoiceService.generateEwayBill(
        String(record.salesInvoiceId),
      );
      showToast(
        result.already_generated
          ? "E-Way Bill was already generated for this invoice."
          : "E-Way Bill generated successfully.",
        "success",
      );
      setEwayPreviewOpen(false);
      setEwayPreview(null);
      await refresh();
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Failed to generate E-Way Bill.",
        "error",
      );
    } finally {
      setEwayBusy(false);
    }
  };

  const handleConfirmCancelEway = async (input: CancelEwayBillInput) => {
    if (!record?.salesInvoiceId || ewayBusy) return;
    setEwayBusy(true);
    try {
      const result = await SalesInvoiceService.cancelEwayBill(
        String(record.salesInvoiceId),
        input,
      );
      showToast(
        result.already_cancelled
          ? "E-Way Bill was already cancelled for this invoice."
          : "E-Way Bill cancelled successfully.",
        "success",
      );
      setEwayCancelOpen(false);
      await refresh();
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Failed to cancel E-Way Bill.",
        "error",
      );
    } finally {
      setEwayBusy(false);
    }
  };

  const handleDownloadEway = async () => {
    if (!record?.salesInvoiceId || ewayDownloadBusy) return;
    setEwayDownloadBusy(true);
    try {
      await downloadSalesInvoiceEwayBillPdf(String(record.salesInvoiceId));
      showToast("E-Way Bill PDF downloaded.", "success");
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : "Failed to download E-Way Bill PDF.",
        "error",
      );
    } finally {
      setEwayDownloadBusy(false);
    }
  };

  const narration =
    record.internalRemarks?.trim() ||
    record.remarks?.trim() ||
    record.customerNotes?.trim() ||
    "";

  const canDownloadPi =
    record.sourceType !== "service" &&
    Boolean(record.salesInvoiceId) &&
    Boolean(record.sourceDispatchId);
  const invoicePdfId = String(record.salesInvoiceId || "");

  const handleOfficialPdfError = (error: unknown, fallback: string) => {
    const err = error as {
      response?: { data?: { message?: string } };
      message?: string;
      code?: string;
    };
    const raw = err?.response?.data?.message || err?.message || fallback;
    const timedOut =
      err?.code === "ECONNABORTED" ||
      /timeout of \d+ms exceeded/i.test(String(raw));
    alert(
      timedOut
        ? "PDF generation is taking longer than expected. Please try again in a moment."
        : raw,
    );
  };

  const downloadMenu = canDownloadPi ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 text-xs font-medium gap-1.5">
          <Download className="w-3.5 h-3.5" /> Download PDF
          <ChevronDown className="w-3.5 h-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem
          onClick={() => {
            void openProformaInvoicePreview(invoicePdfId).catch((error) =>
              handleOfficialPdfError(error, "Failed to open Proforma Invoice."),
            );
          }}
        >
          Download Proforma Invoice
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Tax Invoice</DropdownMenuLabel>
        {TAX_INVOICE_COPY_LABELS.map((copyLabel) => (
          <DropdownMenuItem
            key={copyLabel}
            onClick={() => {
              void openTaxInvoicePreview(invoicePdfId, copyLabel).catch((error) =>
                handleOfficialPdfError(error, "Failed to open Tax Invoice."),
              );
            }}
          >
            {copyLabel}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : (
    <Button
      variant="outline"
      size="sm"
      className="h-8 text-xs font-medium gap-1.5"
      onClick={() => downloadInvoicePdf(record)}
    >
      <Download className="w-3.5 h-3.5" /> Print / PDF
    </Button>
  );

  const stickyFooter = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {canEditDraftOnly ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          onClick={() =>
            router.push(
              withReturnTo(
                `${INVOICES_LIST_PATH}/${record.salesInvoiceId || record.id}/edit`,
                listHref,
              ),
            )
          }
        >
          Edit
        </Button>
      ) : null}
      {actions.includes("post") &&
      record.sourceType === "service" &&
      record.salesInvoiceId ? (
        <Button
          type="button"
          size="sm"
          className="h-8 text-xs font-medium bg-brand-600 hover:bg-brand-700 text-white"
          disabled={postingDraft}
          onClick={() => {
            void (async () => {
              if (!record.salesInvoiceId || postingDraft) return;
              setPostingDraft(true);
              try {
                await SalesInvoiceService.postDraftDirectService(
                  String(record.salesInvoiceId),
                );
                showToast("Service invoice posted successfully.", "success");
                dispatchAccountsDataChanged("sales-invoices");
                await refresh();
              } catch (e) {
                showToast(
                  e instanceof Error
                    ? e.message
                    : "Failed to post service invoice draft.",
                  "error",
                );
              } finally {
                setPostingDraft(false);
              }
            })();
          }}
        >
          {postingDraft ? "Posting…" : "Post Invoice"}
        </Button>
      ) : null}
      {downloadMenu}
      {canDownloadPi && record.invoiceStatus !== "cancelled" ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs font-medium gap-1.5"
          onClick={() => setSendEmailOpen(true)}
        >
          <Mail className="w-3.5 h-3.5" /> Send Email
        </Button>
      ) : null}
    </div>
  );

  return (
    <div className="sales-order-invoice-form-compact h-full min-h-0 flex flex-col w-full">
      <InvoiceFormLayout
        title={
          isStockTransferView
            ? "View Stock Transfer Invoice"
            : isServiceView
              ? "View Service Invoice"
              : "View Sales Invoice"
        }
        subtitle={`${record.invoiceNo} · ${WORKFLOW_STATUS_LABELS[workflowStatus]}`}
        breadcrumb={accountsBreadcrumb(
          "Transactions",
          isStockTransferView
            ? "Stock Transfer Invoice"
            : isServiceView
              ? "Service Invoice"
              : "Sales Invoice",
          listHref,
        )}
        backHref={listHref}
        stickyFooter={stickyFooter}
      >
        <div
          className={cn(
            "space-y-2 transaction-voucher-view",
            isSalesOrderView && "so-invoice-view-page",
          )}
        >
          <TransactionViewHero
            statusKey={voucherStatusToBadgeKey(workflowStatus)}
            statusLabel={WORKFLOW_STATUS_LABELS[workflowStatus]}
            chips={[INVOICE_TYPE_LABELS[invoiceType]]}
            metaItems={buildVoucherViewMeta({
              draftNo: record.invoiceNo,
              accountingVoucherNo: record.postedVoucherNo || null,
              voucherDate: record.invoiceDate,
              branchName: record.warehouse || record.branch || undefined,
            })}
            partyLabel={
              isStockTransferView
                ? record.destinationWarehouseName || record.customerName || "Destination Warehouse"
                : record.customerName
            }
            amountLabel="Grand Total"
            amount={gst.invoiceTotal}
          />

          {isStockTransferView ? (
            <VoucherFormSectionCard title="Warehouse Transfer Details" highlight>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2">
                <Field label="Source Warehouse" value={record.warehouse} />
                <Field
                  label="Destination Warehouse"
                  value={record.destinationWarehouseName || record.customerName}
                />
                <Field label="Source Warehouse GSTIN" value={record.sourceWarehouseGstin} mono />
                <Field
                  label="Destination Warehouse GSTIN"
                  value={record.destinationWarehouseGstin || gstin}
                  mono
                />
                <Field
                  label="Stock Transfer No."
                  value={record.salesOrderNo || record.referenceNo}
                  mono
                />
                <Field label="Place of Supply" value={record.placeOfSupply} />
                <div className="sm:col-span-2">
                  <span className="inline-flex items-center h-6 px-2 rounded border border-amber-200 bg-amber-50 text-[10px] font-semibold uppercase tracking-wide text-amber-900">
                    Inter-GSTIN / Taxable Transfer
                  </span>
                </div>
              </div>
            </VoucherFormSectionCard>
          ) : (
          <VoucherFormSectionCard title="Customer" highlight>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2">
              <Field label="Customer Name" value={record.customerName} />
              <Field label="GSTIN" value={gstin} mono />
              <Field label="Billing Address" value={record.billingAddress} multiline />
              <Field
                label="Shipping Address"
                value={record.shippingAddress || record.billingAddress}
                multiline
              />
            </div>
          </VoucherFormSectionCard>
          )}

          <VoucherFormSectionCard title="Invoice Details" highlight>
            <div className={INVOICE_FORM_GRID_CLASS}>
              <Field label="Invoice No." value={record.invoiceNo} mono />
              <Field label="Invoice Date" value={formatDisplayDate(record.invoiceDate)} />
              {!isStockTransferView ? (
                <Field label="Due Date" value={formatDisplayDate(record.dueDate)} />
              ) : null}
              <Field
                label={isStockTransferView ? "Stock Transfer No." : "Sales Order No."}
                value={record.salesOrderNo || record.referenceNo}
                mono
              />
              <Field label="Dispatch No." value={record.dispatchNo} mono />
              <Field
                label="Bank Account"
                value={
                  bankDetails
                    ? `${bankDetails.bankName} · ${bankDetails.accountNumber}`
                    : ""
                }
              />
              <Field label="Sales Person" value={salespersonDisplay} />
              {!isStockTransferView ? (
                <Field label="Warehouse" value={record.warehouse} />
              ) : null}
              <Field label="Branch" value={record.branch} />
              <Field label="Place of Supply" value={record.placeOfSupply} />
              <Field label="Type" value={INVOICE_TYPE_LABELS[invoiceType]} />
              <Field
                label="Accounting Voucher"
                value={
                  record.postedVoucherId ? (
                    <Link
                      href={`/accounts/vouchers/view/${record.postedVoucherId}`}
                      className="font-mono text-brand-700 hover:underline"
                    >
                      {record.postedVoucherNo || `V-${record.postedVoucherId}`}
                    </Link>
                  ) : (
                    ""
                  )
                }
              />
              {!isStockTransferView ? (
              <Field
                label="General Ledger"
                value={
                  record.customerLedgerUuid ? (
                    <Link
                      href={`/accounts/masters/chart-of-accounts?node=${encodeURIComponent(record.customerLedgerUuid)}`}
                      className="text-brand-700 hover:underline text-xs"
                    >
                      Open customer ledger
                    </Link>
                  ) : record.customerLedgerId ? (
                    <Link
                      href={`${GENERAL_LEDGER_HREF}?ledgerId=${record.customerLedgerId}&ledgerType=Customer`}
                      className="text-brand-700 hover:underline text-xs"
                    >
                      Open customer ledger
                    </Link>
                  ) : (
                    <Link href={GENERAL_LEDGER_HREF} className="text-brand-700 hover:underline text-xs">
                      Open General Ledger
                    </Link>
                  )
                }
              />
              ) : null}
            </div>
          </VoucherFormSectionCard>

          {showTransportSection ? (
            <VoucherFormSectionCard
              title="Transport Details"
              highlight
              headerActions={
                canEditTransport ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={transportSaving || !transportDraft}
                    onClick={() => void handleSaveTransportDetails()}
                  >
                    {transportSaving ? "Saving…" : "Save transporter details"}
                  </Button>
                ) : null
              }
            >
              {canEditTransport && transportDraft ? (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Primary transporter details are used for E-Way Bill. Secondary
                    transporter and document fields are operational only. Invoice
                    amounts and posting are not changed.
                  </p>
                  {record.ewayBillStatus === "generated" ? (
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      An E-Way Bill is already generated for this invoice. After
                      saving, cancel and regenerate the E-Way Bill if the
                      statutory transport details must match the new values.
                    </div>
                  ) : null}
                  <GoodsTransportStatutorySection
                    value={transportDraft}
                    onChange={(patch) =>
                      setTransportDraft((prev) =>
                        prev ? { ...prev, ...patch } : prev,
                      )
                    }
                    hideDistance={isStockTransferView}
                  />
                </div>
              ) : hasTransport ? (
                <div className="space-y-3">
                  <div
                    className={cn(
                      INVOICE_FORM_GRID_CLASS,
                      "lg:grid-cols-3 xl:grid-cols-5",
                    )}
                  >
                    <Field label="Transport Mode" value={record.transportMode} />
                    <Field label="Transporter Name" value={record.transporterName} />
                    <Field label="Transporter ID" value={record.transporterId} />
                    <Field label="Vehicle No." value={record.vehicleNo} />
                    {!isStockTransferView ? (
                      <Field
                        label="Distance (KM)"
                        value={
                          record.distanceKm != null && record.distanceKm > 0
                            ? String(record.distanceKm)
                            : ""
                        }
                      />
                    ) : null}
                  </div>
                  <div
                    className={cn(
                      INVOICE_FORM_GRID_CLASS,
                      "lg:grid-cols-3 xl:grid-cols-5",
                    )}
                  >
                    <Field
                      label="Secondary Transporter Name"
                      value={record.secondaryTransporterName}
                    />
                    <Field label="LR / Lorry Receipt No." value={record.lrNo} />
                    <Field label="LR Date" value={formatDisplayDate(record.lrDate)} />
                    <Field label="Transport Doc No." value={record.transportDocNo} />
                    <Field
                      label="Transport Doc Date"
                      value={formatDisplayDate(record.transportDocDate)}
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No transporter details yet.
                </p>
              )}
            </VoucherFormSectionCard>
          ) : null}

          {showStatutorySection ? (
            <VoucherFormSectionCard title="E-Invoice & E-Way Bill" highlight>
              <InvoiceViewStatutorySection
                record={record}
                canAct={canGenerateStatutory}
                onGenerateEInvoice={() => void handleGenerateIRN()}
                onGenerateEway={() => void handleOpenEwayPreview()}
                onCancelEway={() => setEwayCancelOpen(true)}
                onDownloadEway={() => void handleDownloadEway()}
                eInvoiceBusy={eInvoiceBusy}
                ewayBusy={ewayBusy || ewayPreviewLoading}
                ewayDownloadBusy={ewayDownloadBusy}
              />
            </VoucherFormSectionCard>
          ) : null}

          {isServiceView ? (
            <VoucherFormSectionCard title="Service Lines" highlight flush>
              <ServiceLinesTable lines={record.lineItems} interstate={interstate} />
            </VoucherFormSectionCard>
          ) : (
            <VoucherFormSectionCard title="Product Details" highlight flush>
              <ProductTable
                lines={record.lineItems}
                interstate={interstate}
                productCodeById={productCodeById}
                productSkuByUuid={productSkuByUuid}
                hideDiscount={isStockTransferView}
              />
              {!isStockTransferView &&
              (invoiceHasProductDiscount(record) || record.appliedCnScheme) ? (
                <div className="px-3 pb-3 space-y-2">
                  <CompactSchemeInformation record={record} />
                  {record.appliedCnScheme ? (
                    <CompactAppliedCnSchemeInformation
                      scheme={record.appliedCnScheme}
                    />
                  ) : null}
                </div>
              ) : null}
            </VoucherFormSectionCard>
          )}

          {expenses.length > 0 ? (
            <VoucherFormSectionCard title="Additional Charges" highlight flush>
              <GoodsInvoiceAdditionalChargesEditor
                expenses={expenses}
                onChange={() => undefined}
                disabled
                interstate={interstate}
                tableVariant="invoice"
                allowAdditionalDiscount={allowAdditionalDiscount}
              />
            </VoucherFormSectionCard>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-2.5 items-start">
            <VoucherFormSectionCard title="Narration" highlight>
              <p className="text-xs text-foreground whitespace-pre-wrap min-h-[48px]">
                {narration || "—"}
              </p>
            </VoucherFormSectionCard>

            <VoucherFormSectionCard title="Invoice Summary" highlight>
              <div className="space-y-1 so-invoice-summary">
                <SummaryRow label="Gross Amount" value={formatINR(productGross || record.subtotal)} />
                {!isStockTransferView ? (
                  <SummaryRow label="Discount" value={formatINR(displayDiscount)} />
                ) : null}
                {summaryAdditionalCharges > 0 ? (
                  <SummaryRow
                    label="Additional Charges"
                    value={formatINR(summaryAdditionalCharges)}
                  />
                ) : null}
                {summaryAdditionalDiscount > 0 ? (
                  <SummaryRow
                    label="Additional Discount"
                    value={`−${formatINR(summaryAdditionalDiscount)}`}
                  />
                ) : null}
                <SummaryRow
                  label="Taxable Amount"
                  value={formatINR(
                    Math.max(
                      0,
                      Math.round(
                        ((productGross || record.subtotal) -
                          displayDiscount +
                          expenseTotals.taxableAmount) *
                          100,
                      ) / 100,
                    ),
                  )}
                />
                {interstate ? (
                  <SummaryRow label="Output IGST" value={formatMoneyOrDash(gst.igst)} />
                ) : (
                  <>
                    <SummaryRow label="Output CGST" value={formatMoneyOrDash(gst.cgst)} />
                    <SummaryRow label="Output SGST" value={formatMoneyOrDash(gst.sgst)} />
                  </>
                )}
                <SummaryRow label="Round Off" value={formatSignedRoundOff(roundOff)} />
                <SummaryRow label="Grand Total" value={formatINR(gst.invoiceTotal)} grand />
                {!isStockTransferView ? (
                  <>
                    <SummaryRow label="Received" value={formatINR(record.amountReceived)} />
                    <SummaryRow label="Balance Due" value={formatINR(record.balanceAmount)} />
                  </>
                ) : null}
              </div>
            </VoucherFormSectionCard>
          </div>
        </div>
      </InvoiceFormLayout>

      <SendSalesInvoiceEmailModal
        open={sendEmailOpen}
        salesInvoiceId={invoicePdfId || null}
        onOpenChange={setSendEmailOpen}
        onSent={(result) => {
          showToast(
            result.invoiceType === "STOCK_TRANSFER"
              ? `Stock Transfer Invoice email sent to ${result.to}.`
              : `Tax Invoice email sent to ${result.to}.`,
            "success",
          );
        }}
      />

      <EwayBillPreviewDialog
        open={ewayPreviewOpen}
        onClose={() => {
          if (ewayBusy || ewayPreviewLoading) return;
          setEwayPreviewOpen(false);
          setEwayPreview(null);
        }}
        preview={ewayPreview}
        loading={ewayPreviewLoading}
        generating={ewayBusy}
        onConfirmGenerate={handleConfirmGenerateEway}
      />

      <EwayBillCancelDialog
        open={ewayCancelOpen}
        onClose={() => {
          if (ewayBusy) return;
          setEwayCancelOpen(false);
        }}
        ewayBillNo={record?.ewayBillNo}
        cancelling={ewayBusy}
        onConfirmCancel={(input) => void handleConfirmCancelEway(input)}
      />

    </div>
  );
}
