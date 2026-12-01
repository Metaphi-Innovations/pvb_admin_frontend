"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useClientMounted } from "@/lib/use-client-mounted";
import {
  invoicesListHref,
  parseSalesInvoiceTabParam,
  withReturnTo,
} from "@/app/(app)/accounts/invoices/invoice-utils";
import { Ban, Download, Mail, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { showToast } from "@/lib/toast";
import { SendSalesInvoiceEmailModal } from "./SendSalesInvoiceEmailModal";
import { AccountsPageShell } from "@/components/accounts/AccountsPageShell";
import {
  AccountsTable,
  AccountsTableBody,
  AccountsTableCell,
  AccountsTableHead,
  AccountsTableHeadRow,
  AccountsTableRow,
} from "@/components/accounts/AccountsTable";
import {
  AccountsTableEmpty,
  AccountsTableListing,
  AccountsTableLoading,
  AccountsTablePagination,
} from "@/components/accounts/AccountsTableListing";
import {
  ReportBranchMultiFilter,
  ReportDateRangeFilter,
  ReportFilterRow,
  ReportFinancialYearFilter,
  ReportFromDateFilter,
  ReportMoreFilters,
  ReportSearchFilter,
  ReportToDateFilter,
} from "@/components/accounts/ReportFilters";
import { AccountsExportMenu } from "@/components/accounts/AccountsExportMenu";
import { MoneyAmount } from "@/components/accounts/MoneyAmount";
import { formatMoney } from "@/lib/accounts/money-format";
import { formatDisplayDate } from "@/lib/accounts/date-display";
import {
  exportTabularReportToPdf,
  buildReportDocumentHtml,
  buildStandardReportTableHtml,
  todayExportDateSuffix,
} from "@/lib/accounts/report-export-presentation";
import {
  AccountsEditAction,
  AccountsMoreActions,
  AccountsTableActionCell,
  AccountsViewAction,
  ACCOUNTS_ACTION_BTN_CLASS,
  ACCOUNTS_ACTION_ICON_CLASS,
} from "@/components/accounts/AccountsTableActions";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { loadFinancialYears } from "@/app/(app)/accounts/masters/masters-data";
import { FinancialYearApiService } from "@/services/financial-year.service";
import { WarehouseService } from "@/services/warehouse.service";
import { resolveDateRangePreset, type DateRangePresetId } from "@/lib/accounts/report-date-presets";
import { accountsBreadcrumb } from "@/lib/accounts/accounts-nav";
import { accountsDataService } from "@/lib/accounts/accounts-data-service";
import {
  AccountsClearListingFiltersButton,
  AccountsColumnFilterProvider,
  AccountsColumnHeader,
  SortTh,
  useAccountsColumnFilterContext,
  useAccountsFilteredRows,
} from "@/app/(app)/accounts/components/AccountsUI";
import type { AccountsColumnFilterConfig } from "@/lib/accounts/column-filter-types";
import {
  fetchSalesInvoicesByTab,
  SALES_INVOICE_DELIVERY_STATUS_OPTIONS,
  SALES_INVOICE_TAB_META,
  SALES_INVOICE_VISIBLE_TABS,
  type SalesInvoiceListRow,
  type SalesInvoiceTabId,
} from "./sales-invoice-tab-data";
import { DELIVERY_STATUS_BADGE_CONFIG } from "@/app/(app)/warehouse/dispatch/constants";
import { Badge } from "@/components/ui/badge";
import {
  useSalesInvoiceListingState,
  type SalesInvoiceTabCache,
} from "./sales-invoice-listing-state-context";
import {
  SalesInvoiceService,
  mapSalesInvoiceDetailToRecord,
} from "@/services/sales-invoice.service";
import type { ColumnValueOption } from "@/lib/accounts/column-filter-types";
import { downloadInvoicePdf } from "@/app/(app)/accounts/invoices/invoice-pdf";
import {
  openProformaInvoicePreview,
  openTaxInvoicePreview,
  TAX_INVOICE_COPY_LABELS,
} from "./sales-invoice-official-pdf";
import { InvoiceCancelDialog } from "@/app/(app)/accounts/invoices/components/InvoiceCancelDialog";
import { InvoiceStatusBadge } from "@/app/(app)/accounts/invoices/components/InvoiceStatusBadge";
import { CustomerPartyNameCell } from "@/app/(app)/accounts/invoices/components/CustomerPartyInfo";
import { SalesInvoicesTabs } from "./SalesInvoicesTabs";
import {
  SalesInvoiceEInvoiceStatusCell,
  SalesInvoiceEWayStatusCell,
} from "./SalesInvoiceStatutoryStatusCell";
import {
  LISTING_EINVOICE_STATUS_OPTIONS,
  LISTING_EWAY_STATUS_OPTIONS,
} from "./sales-invoice-statutory";
import "./sales-invoices-compact.css";

type TabCache = SalesInvoiceTabCache;

function applyToolbarFilters(
  rows: SalesInvoiceListRow[],
  opts: { search: string; dateFrom: string; dateTo: string; branches: string[] },
): SalesInvoiceListRow[] {
  let list = [...rows];
  if (opts.search.trim()) {
    const q = opts.search.toLowerCase();
    list = list.filter(
      (r) =>
        r.invoiceNo.toLowerCase().includes(q) ||
        r.orderNo.toLowerCase().includes(q) ||
        r.dispatchNo.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.customerCode.toLowerCase().includes(q) ||
        r.partyOrTransfer.toLowerCase().includes(q) ||
        r.invoiceTypeLabel.toLowerCase().includes(q) ||
        r.referencePrimary.toLowerCase().includes(q) ||
        r.fromWarehouse.toLowerCase().includes(q) ||
        r.toWarehouse.toLowerCase().includes(q) ||
        r.deliveryStatus.toLowerCase().includes(q),
    );
  }
  if (opts.dateFrom || opts.dateTo) {
    list = list.filter((r) => {
      const dateKey = (r.invoiceDate || "").trim();
      if (!dateKey) return true;
      if (opts.dateFrom && dateKey < opts.dateFrom) return false;
      if (opts.dateTo && dateKey > opts.dateTo) return false;
      return true;
    });
  }
  if (opts.branches.length) list = list.filter((r) => opts.branches.includes(r.branch));
  return list;
}

/** Export control inside column-filter provider — uses global + table filters. */
function SalesInvoicesExportMenu({
  tab,
  toolbarRows,
}: {
  tab: SalesInvoiceTabId;
  toolbarRows: SalesInvoiceListRow[];
}) {
  const exportRows = useAccountsFilteredRows(toolbarRows);
  return (
    <AccountsExportMenu
      onExcel={() => exportSalesInvoiceTabExcel(tab, exportRows)}
      onPdf={() => exportSalesInvoiceTabPdf(tab, exportRows)}
      disabled={exportRows.length === 0}
    />
  );
}

async function exportSalesInvoiceTabExcel(tab: SalesInvoiceTabId, rows: SalesInvoiceListRow[]) {
  const meta = SALES_INVOICE_TAB_META[tab];
  let headers: string[];
  let toRow: (r: SalesInvoiceListRow) => (string | number)[];

  if (tab === "all") {
    headers = [
      "Invoice Date",
      "Invoice No.",
      "Invoice Type",
      "Reference No.",
      "Party / Transfer",
      "PAN No.",
      "SO Delivery Date",
      "Dispatch Date",
      "Delivery Status",
      "Qty / Item Count",
      "Total Amount",
      "Status",
      "E-Invoice Status",
      "E-Way Bill Status",
    ];
    toRow = (r) => [
      formatDisplayDate(r.invoiceDate),
      r.invoiceNo,
      r.invoiceTypeLabel,
      [r.referencePrimary, r.referenceSecondary].filter(Boolean).join(" / "),
      r.partyOrTransfer,
      r.panNo || "—",
      r.soDeliveryDate === "—" ? "—" : formatDisplayDate(r.soDeliveryDate),
      r.dispatchDate === "—" ? "—" : formatDisplayDate(r.dispatchDate),
      r.deliveryStatus,
      r.qtyOrItemCount,
      r.sourceType === "sample_order" ? 0 : r.totalAmount,
      r.invoiceStatus,
      r.eInvoiceStatusLabel,
      r.ewayBillStatusLabel,
    ];
  } else if (tab === "stock_transfer") {
    headers = [
      "Invoice Date",
      "Invoice No.",
      "Stock Transfer No.",
      "Dispatch No.",
      "SO Delivery Date",
      "Dispatch Date",
      "Delivery Status",
      "From Warehouse",
      "To Warehouse",
      "Total Amount",
      "Qty",
      "Status",
      "E-Invoice Status",
      "E-Way Bill Status",
    ];
    toRow = (r) => [
      formatDisplayDate(r.invoiceDate),
      r.invoiceNo,
      r.orderNo,
      r.dispatchNo,
      r.soDeliveryDate === "—" ? "—" : formatDisplayDate(r.soDeliveryDate),
      r.dispatchDate === "—" ? "—" : formatDisplayDate(r.dispatchDate),
      r.deliveryStatus,
      r.fromWarehouse || "—",
      r.toWarehouse || "—",
      r.totalAmount,
      r.qtyOrItemCount,
      r.invoiceStatus,
      r.eInvoiceStatusLabel,
      r.ewayBillStatusLabel,
    ];
  } else {
    headers = [
      "Invoice Date",
      "Invoice No.",
      tab === "sample_order" ? "Sample Order No." : "Sales Order No.",
      "Dispatch No.",
      "SO Delivery Date",
      "Dispatch Date",
      "Delivery Status",
      "Customer",
      "PAN No.",
      "Total Amount",
      "Qty",
      "Status",
      "E-Invoice Status",
      "E-Way Bill Status",
    ];
    toRow = (r) => [
      formatDisplayDate(r.invoiceDate),
      r.invoiceNo,
      r.orderNo,
      r.dispatchNo,
      r.soDeliveryDate === "—" ? "—" : formatDisplayDate(r.soDeliveryDate),
      r.dispatchDate === "—" ? "—" : formatDisplayDate(r.dispatchDate),
      r.deliveryStatus,
      r.customerName,
      r.panNo || "—",
      tab === "sample_order" ? 0 : r.totalAmount,
      r.qtyOrItemCount,
      r.invoiceStatus,
      r.eInvoiceStatusLabel,
      r.ewayBillStatusLabel,
    ];
  }

  const dataRows = rows.map((r) => toRow(r));
  const filename = meta.exportFileName;

  const excelBlob = await SalesInvoiceService.generateExcel({ headers, rows: dataRows, filename });
  const url = URL.createObjectURL(excelBlob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function exportSalesInvoiceTabPdf(tab: SalesInvoiceTabId, rows: SalesInvoiceListRow[]) {
  const meta = SALES_INVOICE_TAB_META[tab];
  let headers: string[];
  let toRow: (r: SalesInvoiceListRow) => (string | number)[];

  if (tab === "all") {
    headers = [
      "Invoice Date",
      "Invoice No.",
      "Invoice Type",
      "Reference No.",
      "Party / Transfer",
      "PAN No.",
      "SO Delivery Date",
      "Dispatch Date",
      "Delivery Status",
      "Qty / Item Count",
      "Total Amount",
      "Status",
      "E-Invoice Status",
      "E-Way Bill Status",
    ];
    toRow = (r) => [
      formatDisplayDate(r.invoiceDate),
      r.invoiceNo,
      r.invoiceTypeLabel,
      [r.referencePrimary, r.referenceSecondary].filter(Boolean).join(" / "),
      r.partyOrTransfer,
      r.panNo || "—",
      r.soDeliveryDate === "—" ? "—" : formatDisplayDate(r.soDeliveryDate),
      r.dispatchDate === "—" ? "—" : formatDisplayDate(r.dispatchDate),
      r.deliveryStatus,
      r.qtyOrItemCount,
      formatMoney(r.sourceType === "sample_order" ? 0 : r.totalAmount),
      r.invoiceStatus,
      r.eInvoiceStatusLabel,
      r.ewayBillStatusLabel,
    ];
  } else if (tab === "stock_transfer") {
    headers = [
      "Invoice Date",
      "Invoice No.",
      "Stock Transfer No.",
      "Dispatch No.",
      "SO Delivery Date",
      "Dispatch Date",
      "Delivery Status",
      "From Warehouse",
      "To Warehouse",
      "Total Amount",
      "Qty",
      "Status",
      "E-Invoice Status",
      "E-Way Bill Status",
    ];
    toRow = (r) => [
      formatDisplayDate(r.invoiceDate),
      r.invoiceNo,
      r.orderNo,
      r.dispatchNo,
      r.soDeliveryDate === "—" ? "—" : formatDisplayDate(r.soDeliveryDate),
      r.dispatchDate === "—" ? "—" : formatDisplayDate(r.dispatchDate),
      r.deliveryStatus,
      r.fromWarehouse || "—",
      r.toWarehouse || "—",
      formatMoney(r.totalAmount),
      r.qtyOrItemCount,
      r.invoiceStatus,
      r.eInvoiceStatusLabel,
      r.ewayBillStatusLabel,
    ];
  } else {
    headers = [
      "Invoice Date",
      "Invoice No.",
      tab === "sample_order" ? "Sample Order No." : "Sales Order No.",
      "Dispatch No.",
      "SO Delivery Date",
      "Dispatch Date",
      "Delivery Status",
      "Customer",
      "PAN No.",
      "Total Amount",
      "Qty",
      "Status",
      "E-Invoice Status",
      "E-Way Bill Status",
    ];
    toRow = (r) => [
      formatDisplayDate(r.invoiceDate),
      r.invoiceNo,
      r.orderNo,
      r.dispatchNo,
      r.soDeliveryDate === "—" ? "—" : formatDisplayDate(r.soDeliveryDate),
      r.dispatchDate === "—" ? "—" : formatDisplayDate(r.dispatchDate),
      r.deliveryStatus,
      r.customerName,
      r.panNo || "—",
      formatMoney(tab === "sample_order" ? 0 : r.totalAmount),
      r.qtyOrItemCount,
      r.invoiceStatus,
      r.eInvoiceStatusLabel,
      r.ewayBillStatusLabel,
    ];
  }

  const columns = headers.map((h, i) => ({
    label: h,
    align: h === "Qty" || h === "Total Amount" || h === "Qty / Item Count" ? ("right" as const) : ("left" as const),
    className: h === "Qty" || h === "Total Amount" || h === "Qty / Item Count" ? "num" : undefined,
  }));

  const bodyHtml = rows
    .map((r) => {
      const vals = toRow(r);
      const cells = vals
        .map((v, i) => {
          const isNum = headers[i] === "Qty" || headers[i] === "Total Amount" || headers[i] === "Qty / Item Count";
          return `<td class="${isNum ? "num" : ""}">${v}</td>`;
        })
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");

  const htmlContent = buildReportDocumentHtml({
    title: meta.label,
    header: {
      reportTitle: meta.label,
    },
    bodyHtml: buildStandardReportTableHtml({ columns, bodyHtml }),
    landscape: headers.length > 6,
  });

  const filename = `${meta.label.replace(/\s+/g, "_")}_${todayExportDateSuffix()}.pdf`;
  const pdfBlob = await SalesInvoiceService.generatePdf({ htmlContent, filename });
  const url = URL.createObjectURL(pdfBlob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function StatutoryStatusHeaders() {
  return (
    <>
      <SortTh
        label="E-Invoice / IRN"
        colKey="eInvoiceStatusLabel"
        filterType="status"
      />
      <SortTh
        label="E-Way Bill"
        colKey="ewayBillStatusLabel"
        filterType="status"
      />
    </>
  );
}

function StatutoryStatusCells({ row }: { row: SalesInvoiceListRow }) {
  return (
    <>
      <AccountsTableCell>
        <SalesInvoiceEInvoiceStatusCell details={row.eInvoiceDetails} />
      </AccountsTableCell>
      <AccountsTableCell>
        <SalesInvoiceEWayStatusCell details={row.ewayBillDetails} />
      </AccountsTableCell>
    </>
  );
}

/** Invoice No. filter values from loaded listing rows (includes cancelled). */
function buildInvoiceNoFilterFromRows(rows: SalesInvoiceListRow[]): {
  valueOptions: ColumnValueOption[];
  optionLabels: Record<string, string>;
} {
  const counts = new Map<string, number>();
  const cancelled = new Set<string>();
  const optionLabels: Record<string, string> = {};
  for (const row of rows) {
    const value = String(row.invoiceNo || "").trim();
    if (!value || value === "—") continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
    if (row.invoiceStatus === "cancelled") {
      cancelled.add(value);
      optionLabels[value] = `${value} (Cancelled)`;
    }
  }
  const byInvoiceNo = (a: string, b: string) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  // Pin cancelled numbers first so they aren't buried under hundreds of active SIs
  // (SI/27… sorts after SI/19–24 and used to disappear entirely under a 200-option cap).
  const valueOptions = [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => {
      const aCancelled = cancelled.has(a.value) ? 0 : 1;
      const bCancelled = cancelled.has(b.value) ? 0 : 1;
      if (aCancelled !== bCancelled) return aCancelled - bCancelled;
      return byInvoiceNo(a.value, b.value);
    });
  return { valueOptions, optionLabels };
}

function SalesInvoicesListing({
  tab,
  listReturnHref,
  mounted,
  toolbarRows,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  loading,
  error,
  clearFilters,
  hasToolbarFilters,
  onCancel,
  onPrint,
  onSendEmail,
  invoiceNoFilter,
}: {
  tab: SalesInvoiceTabId;
  listReturnHref: string;
  mounted: boolean;
  toolbarRows: SalesInvoiceListRow[];
  page: number;
  pageSize: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (s: number) => void;
  loading: boolean;
  error: string | null;
  clearFilters?: () => void;
  hasToolbarFilters: boolean;
  onCancel: (row: SalesInvoiceListRow) => void;
  onPrint: (row: SalesInvoiceListRow) => void;
  onSendEmail: (row: SalesInvoiceListRow) => void;
  invoiceNoFilter: {
    valueOptions?: ColumnValueOption[];
    optionLabels?: Record<string, string>;
    optionsReady?: boolean;
  };
}) {
  const visible = useAccountsFilteredRows(toolbarRows);
  return (
    <AccountsTableListing
      footer={
        mounted && !loading && visible.length > 0 ? (
          <AccountsTablePagination
            page={page}
            pageSize={pageSize}
            totalRecords={visible.length}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            recordLabel="invoices"
          />
        ) : null
      }
    >
      <SalesInvoicesTable
        tab={tab}
        listReturnHref={listReturnHref}
        mounted={mounted}
        toolbarRows={toolbarRows}
        page={page}
        pageSize={pageSize}
        onPageChange={onPageChange}
        loading={loading}
        error={error}
        clearFilters={clearFilters}
        hasToolbarFilters={hasToolbarFilters}
        onCancel={onCancel}
        onPrint={onPrint}
        onSendEmail={onSendEmail}
        invoiceNoFilter={invoiceNoFilter}
      />
    </AccountsTableListing>
  );
}

function RowActions({
  row,
  listReturnHref,
  onCancel,
  onPrint,
  onSendEmail,
}: {
  row: SalesInvoiceListRow;
  listReturnHref: string;
  onCancel: (row: SalesInvoiceListRow) => void;
  onPrint: (row: SalesInvoiceListRow) => void;
  onSendEmail: (row: SalesInvoiceListRow) => void;
}) {
  const invoiceId = String(row.salesInvoiceId || row.invoiceId);
  const showOfficialDownloads = row.canDownloadPi;
  const showSendEmail =
    row.canDownloadTaxInvoice &&
    row.invoiceStatus !== "cancelled" &&
    (row.sourceType === "sales_order" ||
      row.sourceType === "stock_transfer" ||
      row.sourceType === "sample_order");
  const viewHref = withReturnTo(row.viewHref, listReturnHref);
  const editHref = row.editHref
    ? withReturnTo(row.editHref, listReturnHref)
    : null;
  const cancelBlocked =
    row.invoiceStatus !== "cancelled" &&
    !row.canCancel &&
    Boolean(row.cancelBlockedReason);
  const showMoreMenu = showSendEmail || row.canCancel || cancelBlocked;

  const handleOfficialError = (error: unknown, fallback: string) => {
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

  return (
    <AccountsTableActionCell variant="multi">
      <AccountsViewAction href={viewHref} title="View Invoice" />
      {showOfficialDownloads ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title="Download invoice PDFs"
              aria-label="Download invoice PDFs"
              className={cn(ACCOUNTS_ACTION_BTN_CLASS)}
            >
              <Download className={ACCOUNTS_ACTION_ICON_CLASS} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem
              onClick={() => {
                void openProformaInvoicePreview(invoiceId).catch((error) =>
                  handleOfficialError(error, "Failed to open Proforma Invoice."),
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
                  void openTaxInvoicePreview(invoiceId, copyLabel).catch((error) =>
                    handleOfficialError(error, "Failed to open Tax Invoice."),
                  );
                }}
              >
                {copyLabel}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : row.canPdf ? (
        <button
          type="button"
          title="Print / Download Invoice"
          aria-label="Print / Download Invoice"
          className={cn(ACCOUNTS_ACTION_BTN_CLASS)}
          onClick={() => onPrint(row)}
        >
          <Download className={ACCOUNTS_ACTION_ICON_CLASS} />
        </button>
      ) : null}
      {row.canEdit && editHref ? (
        <AccountsEditAction href={editHref} title="Edit Invoice" />
      ) : null}
      {showMoreMenu ? (
        <AccountsMoreActions contentClassName="w-48">
          {showSendEmail ? (
            <DropdownMenuItem
              className="text-xs gap-2"
              onClick={() => onSendEmail(row)}
            >
              <Mail className="w-3.5 h-3.5" />
              Send Email
            </DropdownMenuItem>
          ) : null}
          {showSendEmail && (row.canCancel || cancelBlocked) ? (
            <DropdownMenuSeparator />
          ) : null}
          {row.canCancel ? (
            <DropdownMenuItem
              className="text-xs gap-2 text-red-600 focus:text-red-600"
              onClick={() => onCancel(row)}
            >
              <Ban className="w-3.5 h-3.5" />
              Cancel Invoice
            </DropdownMenuItem>
          ) : cancelBlocked ? (
            <DropdownMenuItem
              disabled
              title={row.cancelBlockedReason ?? undefined}
              className="text-xs gap-2 text-muted-foreground"
            >
              <Ban className="w-3.5 h-3.5" />
              Cancel disabled
            </DropdownMenuItem>
          ) : null}
        </AccountsMoreActions>
      ) : null}
    </AccountsTableActionCell>
  );
}

function DeliveryStatusCell({ row }: { row: SalesInvoiceListRow }) {
  if (!row.deliveryStatusRaw || row.deliveryStatus === "—") {
    return <span className="text-muted-foreground">—</span>;
  }
  const cfg =
    DELIVERY_STATUS_BADGE_CONFIG[row.deliveryStatusRaw] ||
    DELIVERY_STATUS_BADGE_CONFIG[row.deliveryStatusRaw.toUpperCase()] ||
    DELIVERY_STATUS_BADGE_CONFIG[row.deliveryStatus];
  if (!cfg) {
    return <span className="text-xs font-medium text-foreground">{row.deliveryStatus}</span>;
  }
  return (
    <Badge variant="outline" className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold", cfg.bg)}>
      {cfg.label}
    </Badge>
  );
}

function ReferenceCell({ row }: { row: SalesInvoiceListRow }) {
  if (row.sourceType === "service") {
    return <span className="text-xs text-foreground">{row.referencePrimary}</span>;
  }
  return (
    <div className="min-w-0 leading-tight">
      <p className="text-xs font-mono font-semibold text-brand-700 truncate">{row.referencePrimary}</p>
      {row.referenceSecondary ? (
        <p className="text-[11px] font-mono text-muted-foreground mt-0.5 truncate">
          {row.referenceSecondary}
        </p>
      ) : null}
    </div>
  );
}

function PartyCell({ row }: { row: SalesInvoiceListRow }) {
  if (row.sourceType === "stock_transfer") {
    return (
      <div className="min-w-0 leading-tight">
        <p className="text-xs font-semibold text-foreground truncate">{row.fromWarehouse || "—"}</p>
        <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
          → {row.toWarehouse || "—"}
        </p>
      </div>
    );
  }
  return (
    <CustomerPartyNameCell
      customerName={row.customerName}
      customerCode={row.customerCode}
      branch={row.branch}
      gstin={row.gstin}
    />
  );
}

function SalesInvoicesTable({
  tab,
  listReturnHref,
  mounted,
  toolbarRows,
  page,
  pageSize,
  onPageChange,
  loading,
  error,
  clearFilters,
  hasToolbarFilters,
  onCancel,
  onPrint,
  onSendEmail,
  invoiceNoFilter,
}: {
  tab: SalesInvoiceTabId;
  listReturnHref: string;
  mounted: boolean;
  toolbarRows: SalesInvoiceListRow[];
  page: number;
  pageSize: number;
  onPageChange: (p: number) => void;
  loading: boolean;
  error: string | null;
  clearFilters?: () => void;
  hasToolbarFilters: boolean;
  onCancel: (row: SalesInvoiceListRow) => void;
  onPrint: (row: SalesInvoiceListRow) => void;
  onSendEmail: (row: SalesInvoiceListRow) => void;
  invoiceNoFilter: {
    valueOptions?: ColumnValueOption[];
    optionLabels?: Record<string, string>;
    optionsReady?: boolean;
  };
}) {
  const meta = SALES_INVOICE_TAB_META[tab];
  const ctx = useAccountsColumnFilterContext();
  const visible = useAccountsFilteredRows(toolbarRows);
  const safePageSize = Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 25;
  const safePage = Math.max(1, page || 1);
  const pagedRows = useMemo(
    () => visible.slice((safePage - 1) * safePageSize, safePage * safePageSize),
    [visible, safePage, safePageSize],
  );

  // Reset to page 1 only when filters/sort actually change — not when onPageChange identity changes.
  const filterSortKey = `${JSON.stringify(ctx?.columnFilters ?? {})}|${ctx?.sortKey ?? ""}|${ctx?.sortDir ?? ""}`;
  useEffect(() => {
    onPageChange(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: reset only on filter/sort content change
  }, [filterSortKey]);

  const isAll = tab === "all";
  const isStockTransfer = tab === "stock_transfer";
  const isSampleOrder = tab === "sample_order";
  // Source tabs also show Status (Sent / Cancelled) so cancelled invoices are visible.
  // Delivery cols + PAN on customer tabs.
  const colSpan = 15;


  const hasColumnOrSort =
    (ctx?.activeFilterCount ?? 0) > 0 || Boolean(ctx?.sortKey);
  const canClearFilters = hasToolbarFilters || hasColumnOrSort;

  const emptyStates =
    loading && toolbarRows.length === 0 ? (
      <AccountsTableLoading colSpan={colSpan} message="Loading invoices…" />
    ) : error ? (
      <AccountsTableEmpty colSpan={colSpan} message={error} />
    ) : toolbarRows.length === 0 ? (
      <AccountsTableEmpty
        colSpan={colSpan}
        message={meta.emptyMessage}
        onClear={canClearFilters ? clearFilters : undefined}
      />
    ) : visible.length === 0 ? (
      <AccountsTableEmpty
        colSpan={colSpan}
        message="No records match the column filters."
        onClear={canClearFilters ? clearFilters : undefined}
      />
    ) : null;

  if (isAll) {
    return (
      <AccountsTable minWidth={1380}>
        <AccountsTableHead>
          <AccountsTableHeadRow>
            <SortTh label="Invoice Date" colKey="invoiceDate" filterType="date" />
            <SortTh label="Invoice No." colKey="invoiceNo" {...invoiceNoFilter} />
            <SortTh label="Invoice Type" colKey="invoiceTypeLabel" filterType="select" />
            <SortTh label="Reference No." colKey="referencePrimary" />
            <SortTh label="Party / Transfer" colKey="partyOrTransfer" className="accounts-col-party" />
            <SortTh label="PAN No." colKey="panNo" />
            <SortTh label="SO Delivery Date" colKey="soDeliveryDate" filterType="date" />
            <SortTh label="Dispatch Date" colKey="dispatchDate" filterType="date" />
            <SortTh label="Delivery Status" colKey="deliveryStatus" filterType="status" />
            <SortTh label="Qty / Item Count" colKey="qtyOrItemCount" filterType="amount" align="right" />
            <SortTh label="Total Amount" colKey="totalAmount" filterType="amount" align="right" />
            <SortTh label="Status" colKey="invoiceStatus" filterType="status" />
            <StatutoryStatusHeaders />
            <AccountsColumnHeader
              label="Actions"
              colKey="_actions"
              sortable={false}
              filterable={false}
              align="right"
              className="accounts-col-actions-wide"
            />
          </AccountsTableHeadRow>
        </AccountsTableHead>
        <AccountsTableBody>
          {emptyStates ??
            pagedRows.map((r) => (
              <AccountsTableRow key={r.id}>
                <AccountsTableCell className="tabular-nums">{formatDisplayDate(r.invoiceDate)}</AccountsTableCell>
                <AccountsTableCell
                  mono
                  className={cn(
                    "font-semibold",
                    r.invoiceStatus === "cancelled"
                      ? "text-muted-foreground line-through"
                      : "text-brand-700",
                  )}
                >
                  <Link href={withReturnTo(r.viewHref, listReturnHref)} className="hover:underline">
                    {r.invoiceNo}
                  </Link>
                </AccountsTableCell>
                <AccountsTableCell>
                  <span className="text-xs font-medium text-foreground">{r.invoiceTypeLabel}</span>
                </AccountsTableCell>
                <AccountsTableCell>
                  <ReferenceCell row={r} />
                </AccountsTableCell>
                <AccountsTableCell className="accounts-col-party">
                  <PartyCell row={r} />
                </AccountsTableCell>
                <AccountsTableCell mono className="text-xs whitespace-nowrap">
                  {r.panNo || "—"}
                </AccountsTableCell>
                <AccountsTableCell className="tabular-nums">
                  {r.soDeliveryDate === "—" ? "—" : formatDisplayDate(r.soDeliveryDate)}
                </AccountsTableCell>
                <AccountsTableCell className="tabular-nums">
                  {r.dispatchDate === "—" ? "—" : formatDisplayDate(r.dispatchDate)}
                </AccountsTableCell>
                <AccountsTableCell>
                  <DeliveryStatusCell row={r} />
                </AccountsTableCell>
                <AccountsTableCell align="right" className="tabular-nums">
                  {r.qtyOrItemCount}
                </AccountsTableCell>
                <AccountsTableCell align="right" money className="font-semibold">
                  <MoneyAmount amount={r.sourceType === "sample_order" ? 0 : r.totalAmount} />
                </AccountsTableCell>
                <AccountsTableCell>
                  <InvoiceStatusBadge status={r.invoiceStatus} />
                </AccountsTableCell>
                <StatutoryStatusCells row={r} />
                <AccountsTableCell align="right" actions>
                  <RowActions
                    row={r}
                    listReturnHref={listReturnHref}
                    onCancel={onCancel}
                    onPrint={onPrint}
                    onSendEmail={onSendEmail}
                  />
                </AccountsTableCell>
              </AccountsTableRow>
            ))}
        </AccountsTableBody>
      </AccountsTable>
    );
  }

  if (isStockTransfer) {
    return (
      <AccountsTable minWidth={1380}>
        <AccountsTableHead>
          <AccountsTableHeadRow>
            <SortTh label="Invoice Date" colKey="invoiceDate" filterType="date" />
            <SortTh label="Invoice No." colKey="invoiceNo" {...invoiceNoFilter} />
            <SortTh label="Stock Transfer No." colKey="orderNo" />
            <SortTh label="Dispatch No." colKey="dispatchNo" />
            <SortTh label="SO Delivery Date" colKey="soDeliveryDate" filterType="date" />
            <SortTh label="Dispatch Date" colKey="dispatchDate" filterType="date" />
            <SortTh label="Delivery Status" colKey="deliveryStatus" filterType="status" />
            <SortTh label="From Warehouse" colKey="fromWarehouse" />
            <SortTh label="To Warehouse" colKey="toWarehouse" />
            <SortTh label="Total Amount" colKey="totalAmount" filterType="amount" align="right" />
            <SortTh label="Qty" colKey="qtyOrItemCount" filterType="amount" align="right" />
            <SortTh label="Status" colKey="invoiceStatus" filterType="status" />
            <StatutoryStatusHeaders />
            <AccountsColumnHeader
              label="Actions"
              colKey="_actions"
              sortable={false}
              filterable={false}
              align="right"
              className="accounts-col-actions-wide"
            />
          </AccountsTableHeadRow>
        </AccountsTableHead>
        <AccountsTableBody>
          {emptyStates ??
            pagedRows.map((r) => (
              <AccountsTableRow key={r.id}>
                <AccountsTableCell className="tabular-nums">{formatDisplayDate(r.invoiceDate)}</AccountsTableCell>
                <AccountsTableCell
                  mono
                  className={cn(
                    "font-semibold",
                    r.invoiceStatus === "cancelled"
                      ? "text-muted-foreground line-through"
                      : "text-brand-700",
                  )}
                >
                  <Link href={withReturnTo(r.viewHref, listReturnHref)} className="hover:underline">
                    {r.invoiceNo}
                  </Link>
                </AccountsTableCell>
                <AccountsTableCell mono>{r.orderNo}</AccountsTableCell>
                <AccountsTableCell mono>{r.dispatchNo}</AccountsTableCell>
                <AccountsTableCell className="tabular-nums">
                  {r.soDeliveryDate === "—" ? "—" : formatDisplayDate(r.soDeliveryDate)}
                </AccountsTableCell>
                <AccountsTableCell className="tabular-nums">
                  {r.dispatchDate === "—" ? "—" : formatDisplayDate(r.dispatchDate)}
                </AccountsTableCell>
                <AccountsTableCell>
                  <DeliveryStatusCell row={r} />
                </AccountsTableCell>
                <AccountsTableCell>{r.fromWarehouse || "—"}</AccountsTableCell>
                <AccountsTableCell>{r.toWarehouse || "—"}</AccountsTableCell>
                <AccountsTableCell align="right" money className="font-semibold">
                  <MoneyAmount amount={r.totalAmount} />
                </AccountsTableCell>
                <AccountsTableCell align="right" className="tabular-nums">
                  {r.qtyOrItemCount}
                </AccountsTableCell>
                <AccountsTableCell>
                  <InvoiceStatusBadge status={r.invoiceStatus} />
                </AccountsTableCell>
                <StatutoryStatusCells row={r} />
                <AccountsTableCell align="right" actions>
                  <RowActions
                    row={r}
                    listReturnHref={listReturnHref}
                    onCancel={onCancel}
                    onPrint={onPrint}
                    onSendEmail={onSendEmail}
                  />
                </AccountsTableCell>
              </AccountsTableRow>
            ))}
        </AccountsTableBody>
      </AccountsTable>
    );
  }

  return (
    <AccountsTable minWidth={1380}>
      <AccountsTableHead>
        <AccountsTableHeadRow>
          <SortTh label="Invoice Date" colKey="invoiceDate" filterType="date" />
          <SortTh label="Invoice No." colKey="invoiceNo" {...invoiceNoFilter} />
          <SortTh
            label={isSampleOrder ? "Sample Order No." : "Sales Order No."}
            colKey="orderNo"
          />
          <SortTh label="Dispatch No." colKey="dispatchNo" />
          <SortTh label="SO Delivery Date" colKey="soDeliveryDate" filterType="date" />
          <SortTh label="Dispatch Date" colKey="dispatchDate" filterType="date" />
          <SortTh label="Delivery Status" colKey="deliveryStatus" filterType="status" />
          <SortTh label="Customer" colKey="customerName" className="accounts-col-party" />
          <SortTh label="PAN No." colKey="panNo" />
          <SortTh label="Total Amount" colKey="totalAmount" filterType="amount" align="right" />
          <SortTh label="Qty" colKey="qtyOrItemCount" filterType="amount" align="right" />
          <SortTh label="Status" colKey="invoiceStatus" filterType="status" />
          <StatutoryStatusHeaders />
          <AccountsColumnHeader
            label="Actions"
            colKey="_actions"
            sortable={false}
            filterable={false}
            align="right"
            className="accounts-col-actions-wide"
          />
        </AccountsTableHeadRow>
      </AccountsTableHead>
      <AccountsTableBody>
        {emptyStates ??
          pagedRows.map((r) => (
            <AccountsTableRow key={r.id}>
              <AccountsTableCell className="tabular-nums">{formatDisplayDate(r.invoiceDate)}</AccountsTableCell>
              <AccountsTableCell
                mono
                className={cn(
                  "font-semibold",
                  r.invoiceStatus === "cancelled"
                    ? "text-muted-foreground line-through"
                    : "text-brand-700",
                )}
              >
                <Link href={withReturnTo(r.viewHref, listReturnHref)} className="hover:underline">
                  {r.invoiceNo}
                </Link>
              </AccountsTableCell>
              <AccountsTableCell mono>{r.orderNo}</AccountsTableCell>
              <AccountsTableCell mono>{r.dispatchNo}</AccountsTableCell>
              <AccountsTableCell className="tabular-nums">
                {r.soDeliveryDate === "—" ? "—" : formatDisplayDate(r.soDeliveryDate)}
              </AccountsTableCell>
              <AccountsTableCell className="tabular-nums">
                {r.dispatchDate === "—" ? "—" : formatDisplayDate(r.dispatchDate)}
              </AccountsTableCell>
              <AccountsTableCell>
                <DeliveryStatusCell row={r} />
              </AccountsTableCell>
              <AccountsTableCell className="accounts-col-party">
                <CustomerPartyNameCell
                  customerName={r.customerName}
                  customerCode={r.customerCode}
                  branch={r.branch}
                  gstin={r.gstin}
                />
              </AccountsTableCell>
              <AccountsTableCell mono className="text-xs whitespace-nowrap">
                {r.panNo || "—"}
              </AccountsTableCell>
              <AccountsTableCell align="right" money className="font-semibold">
                <MoneyAmount amount={isSampleOrder ? 0 : r.totalAmount} />
              </AccountsTableCell>
              <AccountsTableCell align="right" className="tabular-nums">
                {r.qtyOrItemCount}
              </AccountsTableCell>
              <AccountsTableCell>
                <InvoiceStatusBadge status={r.invoiceStatus} />
              </AccountsTableCell>
              <StatutoryStatusCells row={r} />
              <AccountsTableCell align="right" actions>
                <RowActions
                  row={r}
                  listReturnHref={listReturnHref}
                  onCancel={onCancel}
                  onPrint={onPrint}
                  onSendEmail={onSendEmail}
                />
              </AccountsTableCell>
            </AccountsTableRow>
          ))}
      </AccountsTableBody>
    </AccountsTable>
  );
}

function SalesInvoiceSortSync({
  sortKey,
  sortDir,
  columnFilters,
  onSortChange,
  onFilterChange,
}: {
  sortKey: string;
  sortDir: "asc" | "desc";
  columnFilters: Record<string, unknown>;
  onSortChange: (sortKey: string, sortDir: "asc" | "desc") => void;
  onFilterChange: (filters: Record<string, unknown>) => void;
}) {
  const ctx = useAccountsColumnFilterContext();

  useEffect(() => {
    if (!ctx) return;
    const nextKey = ctx.sortKey || "";
    const nextDir = ctx.sortDir ?? "asc";
    if (nextKey !== sortKey || (nextKey !== "" && nextDir !== sortDir)) {
      onSortChange(nextKey, nextDir);
    }
  }, [ctx?.sortKey, ctx?.sortDir, sortKey, sortDir, onSortChange]);

  useEffect(() => {
    if (!ctx) return;
    const ctxFiltersStr = JSON.stringify(ctx.columnFilters || {});
    const propFiltersStr = JSON.stringify(columnFilters || {});
    if (ctxFiltersStr !== propFiltersStr) {
      onFilterChange(ctx.columnFilters || {});
    }
  }, [ctx?.columnFilters, columnFilters, onFilterChange]);

  return null;
}

export default function SalesInvoicesPageClient() {
  const mounted = useClientMounted();
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab =
    parseSalesInvoiceTabParam(searchParams.get("tab")) ?? "all";
  const listReturnHref = invoicesListHref(activeTab);
  const {
    tabState,
    setTabState,
    toolbar,
    setToolbar,
    filterEpoch,
    setFilterEpoch,
  } = useSalesInvoiceListingState();
  const { preset, dateFrom, dateTo, financialYearId, branches } = toolbar;
  const setPreset = useCallback(
    (next: typeof preset) => {
      setToolbar((prev) => ({ ...prev, preset: next }));
    },
    [setToolbar],
  );
  const setDateFrom = useCallback(
    (next: string) => {
      setToolbar((prev) => ({ ...prev, dateFrom: next }));
    },
    [setToolbar],
  );
  const setDateTo = useCallback(
    (next: string) => {
      setToolbar((prev) => ({ ...prev, dateTo: next }));
    },
    [setToolbar],
  );
  const setFinancialYearId = useCallback(
    (next: string) => {
      setToolbar((prev) => ({ ...prev, financialYearId: next }));
    },
    [setToolbar],
  );
  const setBranches = useCallback(
    (next: string[]) => {
      setToolbar((prev) => ({ ...prev, branches: next }));
    },
    [setToolbar],
  );
  const [warehouseIdByName, setWarehouseIdByName] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [cancelTarget, setCancelTarget] = useState<SalesInvoiceListRow | null>(null);
  const [sendEmailInvoiceId, setSendEmailInvoiceId] = useState<string | null>(null);
  const [sendEmailOpen, setSendEmailOpen] = useState(false);

  const tabStateRef = useRef(tabState);
  tabStateRef.current = tabState;

  // Stable ref so we always read the current active tab inside event handlers.
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const filterKey = `${financialYearId}|${dateFrom}|${dateTo}|${branches.join(",")}`;
  const prevFilterKey = useRef<string | null>(null);

  // Keep a stable ref to the latest filter params so callbacks never go stale.
  const filterParamsRef = useRef({
    dateFrom,
    dateTo,
    financialYearId,
    branches,
    warehouseIdByName,
  });
  filterParamsRef.current = {
    dateFrom,
    dateTo,
    financialYearId,
    branches,
    warehouseIdByName,
  };

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    void WarehouseService.dropdown()
      .then((list) => {
        if (cancelled) return;
        const map = new Map<string, string>();
        for (const w of list) {
          const name = String(w.warehouse_name || "").trim();
          const id = String(w.warehouse_id || "").trim();
          if (name && id) map.set(name, id);
        }
        setWarehouseIdByName(map);
      })
      .catch(() => {
        /* branch filter still works client-side */
      });
    return () => {
      cancelled = true;
    };
  }, [mounted]);

  const fetchTab = useCallback(async (tab: SalesInvoiceTabId) => {
    const {
      dateFrom: df,
      dateTo: dt,
      financialYearId: fy,
      branches: br,
      warehouseIdByName: whMap,
    } = filterParamsRef.current;
    const warehouseId = br.length === 1 ? whMap.get(br[0]) : undefined;
    setTabState((prev) => ({
      ...prev,
      [tab]: { ...prev[tab], loading: true, error: null },
    }));
    try {
      accountsDataService.invalidate();
      const { rows } = await fetchSalesInvoicesByTab(tab, {
        search: tabStateRef.current[tab]?.search,
        dateFrom: df,
        dateTo: dt,
        financialYearId: fy,
        warehouseId,
        // Omit page so fetch walks API pages (max 100 each) for the full filtered set.
      });
      setTabState((prev) => ({
        ...prev,
        [tab]: {
          ...prev[tab],
          loaded: true,
          loading: false,
          error: null,
          rows,
        },
      }));
    } catch (e) {
      setTabState((prev) => ({
        ...prev,
        [tab]: {
          ...prev[tab],
          loaded: true,
          loading: false,
          error: e instanceof Error ? e.message : "Failed to load invoices.",
          rows: [],
        },
      }));
    }
  }, []);

  // Stable ref so focus/visibility handlers always call the latest fetchTab.
  const fetchTabRef = useRef(fetchTab);
  fetchTabRef.current = fetchTab;

  // Single effect: fires only when the filter key genuinely changes (or on first mount).
  // Always fetches only the currently active tab; other tabs load lazily on click.
  useEffect(() => {
    if (!mounted) return;
    if (prevFilterKey.current === filterKey) return;
    prevFilterKey.current = filterKey;

    // Invalidate all tab caches so stale data isn't shown when switching tabs.
    setTabState((prev) => {
      const next = { ...prev };
      (Object.keys(next) as SalesInvoiceTabId[]).forEach((tab) => {
        next[tab] = { ...next[tab], loaded: false, rows: [], page: 1 };
      });
      return next;
    });
    // Only fetch the active tab immediately.
    void fetchTabRef.current(activeTabRef.current);
  }, [filterKey, mounted]);

  // Refresh only the active tab when the user returns to this window/browser tab.
  useEffect(() => {
    if (!mounted) return;
    let wasBlurred = false;

    const onBlur = () => { wasBlurred = true; };
    const onFocus = () => {
      if (wasBlurred) {
        wasBlurred = false;
        void fetchTabRef.current(activeTabRef.current);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible" && wasBlurred) {
        wasBlurred = false;
        void fetchTabRef.current(activeTabRef.current);
      } else if (document.visibilityState === "hidden") {
        wasBlurred = true;
      }
    };

    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [mounted]);

  const handleTabChange = (tab: SalesInvoiceTabId) => {
    router.push(invoicesListHref(tab), { scroll: false });
    // Fetch lazily — only if this tab hasn't been loaded yet.
    if (!tabState[tab].loaded && !tabState[tab].loading) {
      void fetchTab(tab);
    }
  };

  const active = tabState[activeTab];

  const toolbarRows = useMemo(
    () =>
      applyToolbarFilters(active.rows, {
        search: active.search,
        dateFrom,
        dateTo,
        branches,
      }),
    [active.rows, active.search, dateFrom, dateTo, branches],
  );

  // Same row set the table uses (+ full tab load) so any on-screen invoice no.
  // — including cancelled — is always present in the Invoice No. filter.
  const invoiceNoFilter = useMemo(() => {
    const built = buildInvoiceNoFilterFromRows(
      active.rows.length > 0 ? active.rows : toolbarRows,
    );
    return {
      valueOptions: built.valueOptions,
      optionLabels: built.optionLabels,
      optionsReady: true,
    };
  }, [active.rows, toolbarRows]);

  const branchOptions = useMemo(() => {
    if (!mounted) return [];
    const set = new Set<string>();
    SALES_INVOICE_VISIBLE_TABS.forEach((tab) => {
      if (tabState[tab].loaded) {
        for (const r of tabState[tab].rows) if (r.branch && r.branch !== "—") set.add(r.branch);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [mounted, tabState]);

  const handleFinancialYearChange = useCallback(
    (fyId: string) => {
      setFinancialYearId(fyId);
      if (fyId === "all") return;

      const applyFyDates = (startDate: string, endDate: string) => {
        setDateFrom(startDate);
        setDateTo(endDate);
        setPreset("custom");
      };

      const localFy = loadFinancialYears().find((f) => String(f.id) === fyId);
      if (localFy) {
        applyFyDates(localFy.startDate, localFy.endDate);
        return;
      }

      void FinancialYearApiService.getDropdown()
        .then((list) => {
          const fy = list.find((f) => String(f.financialYearId) === fyId);
          if (fy) applyFyDates(fy.startDate, fy.endDate);
        })
        .catch(() => undefined);
    },
    [setDateFrom, setDateTo, setPreset],
  );

  const clearFilters = useCallback(() => {
    setTabState((prev) => ({
      ...prev,
      [activeTab]: {
        ...prev[activeTab],
        search: "",
        page: 1,
        sortKey: "",
        sortDir: "desc",
        columnFilters: {},
      },
    }));
    setFinancialYearId("all");
    setBranches([]);
    setPreset("this_year");
    const { from, to } = resolveDateRangePreset("this_year");
    setDateFrom(from);
    setDateTo(to);
    setFilterEpoch((n) => n + 1);
  }, [
    activeTab,
    setBranches,
    setDateFrom,
    setDateTo,
    setFinancialYearId,
    setFilterEpoch,
    setPreset,
    setTabState,
  ]);

  const hasToolbarFilters =
    Boolean(active.search.trim()) ||
    preset !== "this_year" ||
    financialYearId !== "all" ||
    branches.length > 0;

  const tabCounts = useMemo(() => {
    const counts: Partial<Record<SalesInvoiceTabId, number | null>> = {};
    if (!mounted) return counts;
    SALES_INVOICE_VISIBLE_TABS.forEach((tab) => {
      const cache = tabState[tab];
      if (!cache.loaded) {
        counts[tab] = null;
        return;
      }
      counts[tab] = applyToolbarFilters(cache.rows, {
        search: cache.search,
        dateFrom,
        dateTo,
        branches,
      }).length;
    });
    return counts;
  }, [mounted, tabState, dateFrom, dateTo, branches]);

  const setActiveSearch = (search: string) => {
    setTabState((prev) => ({
      ...prev,
      [activeTab]: { ...prev[activeTab], search, page: 1 },
    }));
  };

  const setActivePage = useCallback(
    (page: number) => {
      setTabState((prev) => ({
        ...prev,
        [activeTab]: { ...prev[activeTab], page },
      }));
    },
    [activeTab],
  );

  const setActivePageSize = (pageSize: number) => {
    setTabState((prev) => ({
      ...prev,
      [activeTab]: { ...prev[activeTab], pageSize, page: 1 },
    }));
  };

  useEffect(() => {
    setActivePage(1);
  }, [active.search, dateFrom, dateTo, financialYearId, branches, active.pageSize, setActivePage]);

  const handlePresetChange = (value: DateRangePresetId) => {
    setPreset(value);
    if (value !== "custom") {
      const { from, to } = resolveDateRangePreset(value);
      setDateFrom(from);
      setDateTo(to);
    }
  };

  const handlePrint = useCallback(async (row: SalesInvoiceListRow) => {
    const id = String(row.salesInvoiceId || row.invoiceId);
    if (!SalesInvoiceService.isUuid(id)) return;
    try {
      const dto = await SalesInvoiceService.getById(id);
      downloadInvoicePdf(mapSalesInvoiceDetailToRecord(dto));
    } catch {
      // ignore print failures silently — user can retry from view
    }
  }, []);

  const handleCancelConfirm = useCallback(
    async (reason: string) => {
      if (!cancelTarget) return;
      const id = String(cancelTarget.salesInvoiceId || cancelTarget.invoiceId);
      try {
        if (SalesInvoiceService.isUuid(id)) {
          await SalesInvoiceService.cancel(id, { reason });
        }
        setCancelTarget(null);
        void fetchTabRef.current(activeTabRef.current);
      } catch (e) {
        setCancelTarget(null);
        alert(e instanceof Error ? e.message : "Failed to cancel invoice.");
      }
    },
    [cancelTarget],
  );

  const getCellValue = useCallback((row: SalesInvoiceListRow, key: string) => {
    if (key === "totalAmount") {
      return formatMoney(row.sourceType === "sample_order" ? 0 : row.totalAmount);
    }
    return (row as unknown as Record<string, unknown>)[key];
  }, []);

  const statutoryFilterCols = {
    eInvoiceStatusLabel: {
      type: "status" as const,
      options: [...LISTING_EINVOICE_STATUS_OPTIONS],
    },
    ewayBillStatusLabel: {
      type: "status" as const,
      options: [...LISTING_EWAY_STATUS_OPTIONS],
    },
  };

  const deliveryFilterCols = {
    soDeliveryDate: { type: "date" as const },
    dispatchDate: { type: "date" as const },
    deliveryStatus: {
      type: "status" as const,
      options: [...SALES_INVOICE_DELIVERY_STATUS_OPTIONS, "—"],
    },
  };

  const columnConfig: AccountsColumnFilterConfig =
    activeTab === "all"
      ? {
          invoiceDate: { type: "date" },
          invoiceNo: { type: "text" },
          invoiceTypeLabel: {
            type: "select",
            options: ["Sales Order", "Stock Transfer", "Sample Order", "Service"],
          },
          referencePrimary: { type: "text" },
          partyOrTransfer: { type: "text" },
          panNo: { type: "text" },
          ...deliveryFilterCols,
          qtyOrItemCount: { type: "amount" },
          totalAmount: { type: "amount" },
          invoiceStatus: {
            type: "status",
            options: ["draft", "sent", "cancelled"],
            optionLabels: { draft: "Draft", sent: "Sent", cancelled: "Cancelled" },
          },
          ...statutoryFilterCols,
        }
      : activeTab === "stock_transfer"
        ? {
            invoiceDate: { type: "date" },
            invoiceNo: { type: "text" },
            orderNo: { type: "text" },
            dispatchNo: { type: "text" },
            ...deliveryFilterCols,
            fromWarehouse: { type: "text" },
            toWarehouse: { type: "text" },
            totalAmount: { type: "amount" },
            qtyOrItemCount: { type: "amount" },
            invoiceStatus: {
              type: "status" as const,
              options: ["draft", "sent", "cancelled"],
              optionLabels: { draft: "Draft", sent: "Sent", cancelled: "Cancelled" },
            },
            ...statutoryFilterCols,
          }
        : {
            invoiceDate: { type: "date" },
            invoiceNo: { type: "text" },
            orderNo: { type: "text" },
            dispatchNo: { type: "text" },
            ...deliveryFilterCols,
            customerName: { type: "text" },
            panNo: { type: "text" },
            totalAmount: { type: "amount" },
            qtyOrItemCount: { type: "amount" },
            invoiceStatus: {
              type: "status" as const,
              options: ["draft", "sent", "cancelled"],
              optionLabels: { draft: "Draft", sent: "Sent", cancelled: "Cancelled" },
            },
            ...statutoryFilterCols,
          };

  return (
    <div className="sales-invoices-compact h-full min-h-0">
      <AccountsColumnFilterProvider
        key={`${activeTab}-${filterEpoch}`}
        rows={toolbarRows}
        getCellValue={getCellValue}
        columnConfig={columnConfig}
        defaultSortKey={active.sortKey || "invoiceDate"}
        defaultSortDir={active.sortDir || "desc"}
        initialColumnFilters={active.columnFilters as Record<string, any>}
        initialSortKey={active.sortKey || null}
        initialSortDir={active.sortDir || "desc"}
      >
        <SalesInvoiceSortSync
          sortKey={active.sortKey}
          sortDir={active.sortDir}
          columnFilters={active.columnFilters}
          onSortChange={(key, dir) =>
            setTabState((prev) => ({
              ...prev,
              [activeTab]: {
                ...prev[activeTab],
                sortKey: key,
                sortDir: dir,
                page: 1,
              },
            }))
          }
          onFilterChange={(filters) =>
            setTabState((prev) => ({
              ...prev,
              [activeTab]: {
                ...prev[activeTab],
                columnFilters: filters,
                page: 1,
              },
            }))
          }
        />
        <AccountsPageShell
          breadcrumbs={accountsBreadcrumb("Transactions", "Sales Invoice")}
          title="Sales Invoices"
          description="Generated tax invoices by source — sales order, stock transfer, sample order, and service."
          hideDescription
          layout="split"
          className="h-full min-h-0"
          subHeader={
            <SalesInvoicesTabs
              value={activeTab}
              onChange={handleTabChange}
              counts={tabCounts}
            />
          }
          filters={
            <ReportFilterRow
              end={
                <div className="flex items-center gap-2">
                  <AccountsClearListingFiltersButton
                    hasToolbarFilters={hasToolbarFilters}
                    onClear={clearFilters}
                  />
                  <Button
                    asChild
                    size="sm"
                    className="h-8 text-xs gap-1.5 bg-brand-600 hover:bg-brand-700 text-white"
                  >
                    <Link
                      href={withReturnTo(
                        "/accounts/transactions/invoices/new-service",
                        listReturnHref,
                      )}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Create Service Invoice
                    </Link>
                  </Button>
                  <SalesInvoicesExportMenu tab={activeTab} toolbarRows={toolbarRows} />
                </div>
              }
            >
              <ReportFinancialYearFilter
                value={financialYearId}
                onChange={handleFinancialYearChange}
              />
              <ReportDateRangeFilter
                preset={preset}
                dateFrom={dateFrom}
                dateTo={dateTo}
                onPresetChange={handlePresetChange}
                onDateFromChange={setDateFrom}
                onDateToChange={setDateTo}
                inlineCustomDates={false}
              />
              <ReportFromDateFilter value={dateFrom} onChange={setDateFrom} />
              <ReportToDateFilter value={dateTo} onChange={setDateTo} />
              <ReportBranchMultiFilter
                values={branches}
                onChange={setBranches}
                options={branchOptions}
              />
              <ReportMoreFilters activeCount={active.search.trim() ? 1 : 0}>
                <ReportSearchFilter
                  value={active.search}
                  onChange={setActiveSearch}
                  placeholder={`Search invoice, ${SALES_INVOICE_TAB_META[activeTab].sourceNoLabel.toLowerCase()}, dispatch…`}
                />
              </ReportMoreFilters>
            </ReportFilterRow>
          }
        >
          <SalesInvoicesListing
            tab={activeTab}
            listReturnHref={listReturnHref}
            mounted={mounted}
            toolbarRows={toolbarRows}
            page={active.page}
            pageSize={active.pageSize}
            onPageChange={setActivePage}
            onPageSizeChange={setActivePageSize}
            loading={active.loading}
            error={active.error}
            clearFilters={clearFilters}
            hasToolbarFilters={hasToolbarFilters}
            onCancel={setCancelTarget}
            onPrint={handlePrint}
            onSendEmail={(row) => {
              setSendEmailInvoiceId(String(row.salesInvoiceId || row.invoiceId));
              setSendEmailOpen(true);
            }}
            invoiceNoFilter={invoiceNoFilter}
          />
        </AccountsPageShell>
      </AccountsColumnFilterProvider>

      <InvoiceCancelDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        invoiceNo={cancelTarget?.invoiceNo ?? ""}
        onConfirm={handleCancelConfirm}
      />

      <SendSalesInvoiceEmailModal
        open={sendEmailOpen}
        salesInvoiceId={sendEmailInvoiceId}
        onOpenChange={(open) => {
          setSendEmailOpen(open);
          if (!open) setSendEmailInvoiceId(null);
        }}
        onSent={(result) => {
          showToast(
            result.invoiceType === "STOCK_TRANSFER"
              ? `Stock Transfer Invoice email sent to ${result.to}.`
              : `Tax Invoice email sent to ${result.to}.`,
            "success",
          );
        }}
      />
    </div>
  );
}
