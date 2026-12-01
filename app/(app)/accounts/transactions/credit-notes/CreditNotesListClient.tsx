"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  AccountsEditAction,
  AccountsMoreActions,
  AccountsTableActionCell,
  AccountsViewAction,
  ACCOUNTS_ACTION_BTN_CLASS,
  ACCOUNTS_ACTION_ICON_CLASS,
  accountsActionColClass,
} from "@/components/accounts/AccountsTableActions";
import { XCircle, Download } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { AccountsToast, useAccountsToast } from "@/components/accounts/AccountsToast";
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
  AccountsListingFilterCard,
} from "@/components/accounts/AccountsTableListing";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useAccountsSectionRefresh } from "@/lib/accounts/use-accounts-section-refresh";
import { formatDisplayDate, toIsoDateOnly } from "@/lib/accounts/date-display";
import {
  escapeHtml,
  exportTabularReportToPdf,
  formatExportAmount,
  resolveReportPeriod,
  todayExportDateSuffix,
  type ReportHeaderOptions,
} from "@/lib/accounts/report-export-presentation";
import { accountsBreadcrumb } from "@/lib/accounts/accounts-nav";
import { useClientMounted } from "@/lib/use-client-mounted";
import type { StatusKey } from "@/lib/tokens";
import {
  canDownloadCreditNoteOfficialPdf,
  openCreditNotePdfPreview,
} from "@/app/(app)/accounts/credit-notes/credit-note-official-pdf";
import {
  SectionTabs,
  AccountsColumnFilterProvider,
  AccountsColumnHeader,
  SortTh,
  useAccountsColumnFilterContext,
  useAccountsFilteredRows,
} from "../../components/AccountsUI";
import {
  NotesListingFilterBar,
  NotesListHeaderActions,
  NOTES_MODULE_TABS,
  NOTES_STATUS_FILTER_OPTIONS,
  NOTES_STATUS_TABS,
  type NotesListingFilterState,
  uniqueOptionsFromValues,
  matchesMulti,
} from "../../components/notes-listing-shared";
import { CreditNoteCancelDialog } from "../../credit-notes/components/CreditNoteCancelDialog";
import { CreditNoteReverseDialog } from "../../credit-notes/components/CreditNoteReverseDialog";
import { PendingCreditNotesPanel } from "../../credit-notes/components/PendingCreditNotesPanel";
import {
  CreditNoteListApi,
  creditNoteListApiError,
  type CreditNoteListApiLine,
  type CreditNoteListApiRow,
} from "../../credit-notes/credit-note-list-api";
import {
  CREDIT_NOTES_LIST_PATH,
  creditNotesListHref,
  formatINR,
  parseCreditNotesModuleTab,
  parseCreditNotesStatusTab,
  type CreditNotesStatusTabId,
  withReturnTo,
} from "../../credit-notes/note-utils";
import {
  hasDocumentsListingFilters,
  parseDocumentsListingFiltersFromSearch,
} from "@/lib/accounts/documents-listing-filter-query";
import {
  createDefaultCreditNoteRecordsListingState,
  useCreditNoteListingState,
} from "./credit-note-listing-state-context";

const LIST_PATH = CREDIT_NOTES_LIST_PATH;

const CN_SOURCE_LABELS: Record<string, string> = {
  DIRECT: "Direct",
  SALES_INVOICE: "Sales Invoice",
  SALES_RETURN: "Sales Return",
  CASH_DISCOUNT: "Cash Discount",
  SPECIAL_SCHEME: "Special Scheme",
  TURNOVER_DISCOUNT: "Turnover Discount",
  NEAR_EXPIRY: "Near Expiry",
};

type CreditNoteListLine = {
  lineNumber: number;
  description: string;
  productCode: string;
  productName: string;
  hsnCode: string;
  batchNo: string;
  ledgerName: string;
  qtyUnits: number;
  totalCases: number;
  qtyKgLtr: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
};

type CreditNoteListRow = {
  credit_note_id: string;
  cn_number: string;
  source_type: string;
  invoiceNos: string[];
  customerName: string;
  customerGstin: string;
  panNo: string;
  customerState: string;
  tmName: string;
  warehouse: string;
  totalCases: number;
  qtyUnits: number;
  qtyKgLtr: number;
  creditNoteDate: string;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  currentCreditAmount: number;
  status: string;
  lines: CreditNoteListLine[];
};

function uniqueInvoiceCodes(raw: CreditNoteListApiRow): string[] {
  const seen = new Set<string>();
  const codes: string[] = [];
  for (const ref of raw.references ?? []) {
    if (ref.reference_type !== "SALES_INVOICE") continue;
    const code = ref.reference_code?.trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    codes.push(code);
  }
  return codes;
}

function toNum(value: unknown, fallback = 0): number {
  if (value == null || value === "") return fallback;
  if (typeof value === "number") return Number.isFinite(value) ? value : fallback;
  const n = parseFloat(String(value));
  return Number.isFinite(n) ? n : fallback;
}

function toDate(value: unknown): string {
  return toIsoDateOnly(value);
}

function snapshotField(
  snap: Record<string, unknown> | null | undefined,
  ...keys: string[]
): string {
  if (!snap || typeof snap !== "object") return "";
  for (const key of keys) {
    const value = snap[key];
    if (value == null) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return "";
}

function userDisplayName(
  user?: {
    first_name?: string | null;
    last_name?: string | null;
  } | null,
): string {
  if (!user) return "";
  return [user.first_name, user.last_name]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join(" ")
    .trim();
}

function mapCreditNoteListLine(raw: CreditNoteListApiLine): CreditNoteListLine {
  return {
    lineNumber: toNum(raw.line_number),
    description: String(raw.description || "").trim(),
    productCode: String(raw.product_code || "").trim(),
    productName: String(raw.product_name || "").trim(),
    hsnCode: String(raw.hsn_code || "").trim(),
    batchNo: String(raw.batch_no || "").trim(),
    ledgerName: String(raw.ledger_name || "").trim(),
    qtyUnits: toNum(raw.quantity),
    totalCases: toNum(raw.total_cases),
    qtyKgLtr: toNum(raw.qty_kg_ltr),
    taxableValue: toNum(raw.taxable_amount),
    cgstAmount: toNum(raw.cgst_amount),
    sgstAmount: toNum(raw.sgst_amount),
    igstAmount: toNum(raw.igst_amount),
    lineTotal: toNum(raw.line_total),
  };
}

function mapCreditNoteListRow(raw: CreditNoteListApiRow): CreditNoteListRow {
  const customerSnap = raw.customer_snapshot;
  const billingSnap = raw.billing_address_snapshot;
  const posSnap = raw.place_of_supply_snapshot;
  const mainBranch = raw.customer?.branches?.[0];

  const panFromSnap = snapshotField(customerSnap, "pan_no", "pan_number", "pan");
  const panNo = String(raw.customer?.pan_no || panFromSnap || "")
    .trim()
    .toUpperCase();

  const gstinFromSnap = snapshotField(customerSnap, "gstin_no", "gstin", "gst_number");
  const customerGstin = String(raw.customer?.gstin_no || gstinFromSnap || "")
    .trim()
    .toUpperCase();

  const customerState =
    snapshotField(posSnap, "customer_state", "state_name", "state") ||
    snapshotField(billingSnap, "state", "billing_state") ||
    String(mainBranch?.billing_state || "").trim();

  const tmFromSnap = snapshotField(
    customerSnap,
    "sales_man_name",
    "salesperson_name",
    "tm_name",
  );
  const tmName =
    userDisplayName(raw.customer?.sales_man) ||
    userDisplayName(mainBranch?.sales_man) ||
    tmFromSnap;

  return {
    credit_note_id: raw.credit_note_id,
    cn_number: raw.cn_number || "—",
    source_type: raw.source_type || "",
    invoiceNos: uniqueInvoiceCodes(raw),
    customerName: raw.customer?.customer_name || "",
    customerGstin,
    panNo,
    customerState,
    tmName,
    warehouse: raw.warehouse?.warehouse_name || "",
    totalCases: toNum(raw.total_cases),
    qtyUnits: toNum(raw.qty_units),
    qtyKgLtr: toNum(raw.qty_kg_ltr),
    creditNoteDate: toDate(raw.cn_date),
    taxableValue: toNum(raw.taxable_amount),
    cgstAmount: toNum(raw.cgst_amount),
    sgstAmount: toNum(raw.sgst_amount),
    igstAmount: toNum(raw.igst_amount),
    currentCreditAmount: toNum(raw.cn_amount),
    status: raw.status || "",
    lines: (raw.lines ?? []).map(mapCreditNoteListLine),
  };
}

function sourceLabel(source: string): string {
  return CN_SOURCE_LABELS[source] || source || "—";
}

function cnStatusToBadge(status: string): { status: StatusKey; label: string } {
  switch (status) {
    case "POSTED":
      return { status: "approved", label: "Posted" };
    case "APPROVED":
      return { status: "approved", label: "Approved" };
    case "CANCELLED":
      return { status: "rejected", label: "Cancelled" };
    case "REVERSED":
      return { status: "rejected", label: "Reversed" };
    case "DRAFT":
      return { status: "draft", label: "Draft" };
    case "PENDING_APPROVAL":
      return { status: "pending", label: "Pending Approval" };
    case "REJECTED":
      return { status: "rejected", label: "Rejected" };
    default:
      return { status: "draft", label: status.replaceAll("_", " ") || "—" };
  }
}

function canEditListRow(row: CreditNoteListRow): boolean {
  return row.status === "DRAFT" || row.status === "REJECTED";
}

function canCancelListRow(row: CreditNoteListRow): boolean {
  return row.status !== "CANCELLED" && row.status !== "REVERSED";
}

function isPostedListRow(row: CreditNoteListRow): boolean {
  return row.status === "POSTED";
}

function mapUiStatusToApi(status: string): string | undefined {
  switch (status) {
    case "draft":
      return "DRAFT";
    case "pending_approval":
      return "PENDING_APPROVAL";
    case "approved":
      return "POSTED";
    case "posted":
      return "POSTED";
    case "cancelled":
      return "CANCELLED";
    case "reversed":
      return "REVERSED";
    case "rejected":
      return "REJECTED";
    default:
      return undefined;
  }
}

function mapUiStatusesToApi(statuses: string[]): string[] {
  return [
    ...new Set(
      statuses.map(mapUiStatusToApi).filter((s): s is string => Boolean(s)),
    ),
  ];
}

function applyCreditNoteToolbarFilters(
  records: CreditNoteListRow[],
  statusTab: string,
  filters: NotesListingFilterState,
): CreditNoteListRow[] {
  let list = records;
  if (statusTab === "draft") list = list.filter((x) => x.status === "DRAFT");
  else if (statusTab === "posted") list = list.filter((x) => x.status === "POSTED" || x.status === "APPROVED");
  else if (statusTab === "cancelled") list = list.filter((x) => x.status === "CANCELLED");
  else if (statusTab === "reversed") list = list.filter((x) => x.status === "REVERSED");

  if (filters.dateFrom) list = list.filter((x) => x.creditNoteDate >= filters.dateFrom);
  if (filters.dateTo) list = list.filter((x) => x.creditNoteDate <= filters.dateTo);
  if (filters.branches.length) {
    list = list.filter((x) => matchesMulti(filters.branches, x.warehouse));
  }
  if (filters.parties.length) {
    list = list.filter((x) => matchesMulti(filters.parties, x.customerName));
  }
  if (filters.sources.length) {
    list = list.filter((x) => matchesMulti(filters.sources, sourceLabel(x.source_type)));
  }
  if (filters.status.length) {
    const apiStatuses = mapUiStatusesToApi(filters.status);
    if (apiStatuses.length) {
      list = list.filter((x) => apiStatuses.includes(x.status));
    }
  }
  if (filters.voucherNo.trim()) {
    const q = filters.voucherNo.toLowerCase();
    list = list.filter((x) => x.cn_number.toLowerCase().includes(q));
  }
  if (filters.invoiceNo.trim()) {
    const q = filters.invoiceNo.toLowerCase();
    list = list.filter((x) => x.invoiceNos.some((n) => n.toLowerCase().includes(q)));
  }
  if (filters.search.trim()) {
    const q = filters.search.toLowerCase();
    list = list.filter(
      (x) =>
        x.cn_number.toLowerCase().includes(q) ||
        x.customerName.toLowerCase().includes(q) ||
        sourceLabel(x.source_type).toLowerCase().includes(q) ||
        x.warehouse.toLowerCase().includes(q) ||
        x.status.toLowerCase().includes(q) ||
        cnStatusToBadge(x.status).label.toLowerCase().includes(q) ||
        x.invoiceNos.some((n) => n.toLowerCase().includes(q)),
    );
  }
  return list;
}

function computeTabCounts(
  records: CreditNoteListRow[],
  filters: NotesListingFilterState,
): Record<string, number> {
  const base = applyCreditNoteToolbarFilters(records, "all", { ...filters, status: [] });
  return {
    all: base.length,
    draft: base.filter((r) => r.status === "DRAFT").length,
    posted: base.filter((r) => r.status === "POSTED" || r.status === "APPROVED").length,
    cancelled: base.filter((r) => r.status === "CANCELLED").length,
    reversed: base.filter((r) => r.status === "REVERSED").length,
  };
}

const CREDIT_NOTE_EXPORT_COLUMNS = [
  { label: "Credit Note Date" },
  { label: "Credit Note No." },
  { label: "Source" },
  { label: "Against Invoice" },
  { label: "Customer" },
  { label: "Customer GSTIN" },
  { label: "PAN No." },
  { label: "Customer State" },
  { label: "TM Name" },
  { label: "Warehouse" },
  { label: "Total Cases" },
  { label: "Qty in Units" },
  { label: "Qty in kg/ltr" },
  { label: "Taxable Value" },
  { label: "CGST" },
  { label: "SGST" },
  { label: "IGST" },
  { label: "Total" },
  { label: "Status" },
] as const;

function creditNoteExportCells(r: CreditNoteListRow): Record<(typeof CREDIT_NOTE_EXPORT_COLUMNS)[number]["label"], string | number> {
  return {
    "Credit Note Date": formatDisplayDate(r.creditNoteDate),
    "Credit Note No.": r.cn_number,
    Source: sourceLabel(r.source_type),
    "Against Invoice": r.invoiceNos.join(", ") || "—",
    Customer: r.customerName,
    "Customer GSTIN": r.customerGstin || "—",
    "PAN No.": r.panNo || "—",
    "Customer State": r.customerState || "—",
    "TM Name": r.tmName || "—",
    Warehouse: r.warehouse || "—",
    "Total Cases": r.totalCases,
    "Qty in Units": r.qtyUnits,
    "Qty in kg/ltr": r.qtyKgLtr,
    "Taxable Value": r.taxableValue,
    CGST: r.cgstAmount,
    SGST: r.sgstAmount,
    IGST: r.igstAmount,
    Total: r.currentCreditAmount,
    Status: r.status.replaceAll("_", " "),
  };
}

const CREDIT_NOTE_ITEM_EXPORT_COLUMNS = [
  { label: "Credit Note Date" },
  { label: "Credit Note No." },
  { label: "Source" },
  { label: "Against Invoice" },
  { label: "Customer" },
  { label: "Customer GSTIN" },
  { label: "PAN No." },
  { label: "Customer State" },
  { label: "TM Name" },
  { label: "Warehouse" },
  { label: "Line No." },
  { label: "Product Code" },
  { label: "Product Name" },
  { label: "HSN / SAC" },
  { label: "Batch No." },
  { label: "Particulars / Ledger" },
  { label: "Total Cases" },
  { label: "Qty in Units" },
  { label: "Qty in kg/ltr" },
  { label: "Taxable Value" },
  { label: "CGST" },
  { label: "SGST" },
  { label: "IGST" },
  { label: "Line Total" },
  { label: "Status" },
] as const;

function creditNoteItemExportCells(
  r: CreditNoteListRow,
  line?: CreditNoteListLine,
): Record<(typeof CREDIT_NOTE_ITEM_EXPORT_COLUMNS)[number]["label"], string | number> {
  const productLabel =
    line?.productName ||
    line?.description ||
    line?.ledgerName ||
    "—";
  return {
    "Credit Note Date": formatDisplayDate(r.creditNoteDate),
    "Credit Note No.": r.cn_number,
    Source: sourceLabel(r.source_type),
    "Against Invoice": r.invoiceNos.join(", ") || "—",
    Customer: r.customerName,
    "Customer GSTIN": r.customerGstin || "—",
    "PAN No.": r.panNo || "—",
    "Customer State": r.customerState || "—",
    "TM Name": r.tmName || "—",
    Warehouse: r.warehouse || "—",
    "Line No.": line?.lineNumber || "—",
    "Product Code": line?.productCode || "—",
    "Product Name": productLabel,
    "HSN / SAC": line?.hsnCode || "—",
    "Batch No.": line?.batchNo || "—",
    "Particulars / Ledger": line?.ledgerName || line?.description || "—",
    "Total Cases": line?.totalCases ?? 0,
    "Qty in Units": line?.qtyUnits ?? 0,
    "Qty in kg/ltr": line?.qtyKgLtr ?? 0,
    "Taxable Value": line?.taxableValue ?? r.taxableValue,
    CGST: line?.cgstAmount ?? r.cgstAmount,
    SGST: line?.sgstAmount ?? r.sgstAmount,
    IGST: line?.igstAmount ?? r.igstAmount,
    "Line Total": line?.lineTotal ?? r.currentCreditAmount,
    Status: r.status.replaceAll("_", " "),
  };
}

type CreditNoteExportMeta = {
  dateFrom?: string;
  dateTo?: string;
};

function expandCreditNoteItemRows(rows: CreditNoteListRow[]): Array<{
  header: CreditNoteListRow;
  line?: CreditNoteListLine;
}> {
  const out: Array<{ header: CreditNoteListRow; line?: CreditNoteListLine }> = [];
  for (const row of rows) {
    if (row.lines.length === 0) {
      out.push({ header: row });
      continue;
    }
    for (const line of row.lines) {
      out.push({ header: row, line });
    }
  }
  return out;
}

function creditNotePeriodLabel(dateFrom?: string, dateTo?: string): string {
  if (dateFrom && dateTo) {
    return resolveReportPeriod({ reportTitle: "", dateFrom, dateTo }) || "All dates";
  }
  if (dateFrom) return `From ${formatDisplayDate(dateFrom)}`;
  if (dateTo) return `Up to ${formatDisplayDate(dateTo)}`;
  return "All dates";
}

function creditNoteExportHeader(
  reportTitle: string,
  meta: CreditNoteExportMeta,
): ReportHeaderOptions {
  const dateFrom = meta.dateFrom?.trim() || undefined;
  const dateTo = meta.dateTo?.trim() || undefined;
  return {
    reportTitle,
    dateFrom,
    dateTo,
    reportPeriod: creditNotePeriodLabel(dateFrom, dateTo),
    filters: [
      { label: "From Date", value: dateFrom ? formatDisplayDate(dateFrom) : "—" },
      { label: "To Date", value: dateTo ? formatDisplayDate(dateTo) : "—" },
    ],
  };
}

async function writeCreditNoteExcelWorkbook(options: {
  sheetName: string;
  filename: string;
  title: string;
  columns: ReadonlyArray<{ label: string }>;
  dataRows: Array<Record<string, string | number>>;
  meta: CreditNoteExportMeta;
}): Promise<void> {
  const XLSX = await import("xlsx");
  const header = creditNoteExportHeader(options.title, options.meta);
  const columnLabels = options.columns.map((c) => c.label);
  const aoa: (string | number)[][] = [
    ["Report Name", options.title],
    ["From Date", header.filters?.[0]?.value ?? "—"],
    ["To Date", header.filters?.[1]?.value ?? "—"],
    ["Report Period", header.reportPeriod || "All dates"],
    [],
    columnLabels,
    ...options.dataRows.map((row) =>
      columnLabels.map((label) => {
        const value = row[label];
        return value == null || value === "" ? "" : value;
      }),
    ),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, options.sheetName);
  XLSX.writeFile(wb, options.filename);
}

async function exportCreditNoteListRowsExcel(
  rows: CreditNoteListRow[],
  meta: CreditNoteExportMeta,
): Promise<void> {
  await writeCreditNoteExcelWorkbook({
    sheetName: "Credit Notes",
    filename: `credit-notes-${todayExportDateSuffix()}.xlsx`,
    title: "Credit Notes",
    columns: CREDIT_NOTE_EXPORT_COLUMNS,
    dataRows: rows.map((r) => creditNoteExportCells(r)),
    meta,
  });
}

async function exportCreditNoteItemRowsExcel(
  rows: CreditNoteListRow[],
  meta: CreditNoteExportMeta,
): Promise<void> {
  const itemRows = expandCreditNoteItemRows(rows).map(({ header, line }) =>
    creditNoteItemExportCells(header, line),
  );
  await writeCreditNoteExcelWorkbook({
    sheetName: "Credit Notes Itemwise",
    filename: `credit-notes-itemwise-${todayExportDateSuffix()}.xlsx`,
    title: "Credit Notes — Item-wise",
    columns: CREDIT_NOTE_ITEM_EXPORT_COLUMNS,
    dataRows: itemRows,
    meta,
  });
}

function exportCreditNoteListRowsPdf(
  rows: CreditNoteListRow[],
  meta: CreditNoteExportMeta,
): void {
  const bodyHtml = rows
    .map((r) => {
      const cells = creditNoteExportCells(r);
      return `<tr>
        <td>${escapeHtml(String(cells["Credit Note Date"]))}</td>
        <td class="mono">${escapeHtml(String(cells["Credit Note No."]))}</td>
        <td>${escapeHtml(String(cells.Source))}</td>
        <td class="mono">${escapeHtml(String(cells["Against Invoice"]))}</td>
        <td>${escapeHtml(String(cells.Customer))}</td>
        <td class="mono">${escapeHtml(String(cells["Customer GSTIN"]))}</td>
        <td class="mono">${escapeHtml(String(cells["PAN No."]))}</td>
        <td>${escapeHtml(String(cells["Customer State"]))}</td>
        <td>${escapeHtml(String(cells["TM Name"]))}</td>
        <td>${escapeHtml(String(cells.Warehouse))}</td>
        <td class="num">${escapeHtml(String(cells["Total Cases"]))}</td>
        <td class="num">${escapeHtml(String(cells["Qty in Units"]))}</td>
        <td class="num">${escapeHtml(String(cells["Qty in kg/ltr"]))}</td>
        <td class="num">${formatExportAmount(Number(cells["Taxable Value"]))}</td>
        <td class="num">${formatExportAmount(Number(cells.CGST))}</td>
        <td class="num">${formatExportAmount(Number(cells.SGST))}</td>
        <td class="num">${formatExportAmount(Number(cells.IGST))}</td>
        <td class="num">${formatExportAmount(Number(cells.Total))}</td>
        <td>${escapeHtml(String(cells.Status))}</td>
      </tr>`;
    })
    .join("");

  exportTabularReportToPdf({
    title: "Credit Notes",
    header: creditNoteExportHeader("Credit Notes", meta),
    columns: CREDIT_NOTE_EXPORT_COLUMNS.map((c) => ({ label: c.label })),
    bodyHtml,
    landscape: true,
    footerNote: `Exported ${todayExportDateSuffix()} · ${rows.length} record(s)`,
  });
}

function exportCreditNoteItemRowsPdf(
  rows: CreditNoteListRow[],
  meta: CreditNoteExportMeta,
): void {
  const itemRows = expandCreditNoteItemRows(rows);
  const bodyHtml = itemRows
    .map(({ header, line }) => {
      const cells = creditNoteItemExportCells(header, line);
      return `<tr>
        <td>${escapeHtml(String(cells["Credit Note Date"]))}</td>
        <td class="mono">${escapeHtml(String(cells["Credit Note No."]))}</td>
        <td>${escapeHtml(String(cells.Source))}</td>
        <td class="mono">${escapeHtml(String(cells["Against Invoice"]))}</td>
        <td>${escapeHtml(String(cells.Customer))}</td>
        <td class="mono">${escapeHtml(String(cells["Customer GSTIN"]))}</td>
        <td class="mono">${escapeHtml(String(cells["PAN No."]))}</td>
        <td>${escapeHtml(String(cells["Customer State"]))}</td>
        <td>${escapeHtml(String(cells["TM Name"]))}</td>
        <td>${escapeHtml(String(cells.Warehouse))}</td>
        <td class="num">${escapeHtml(String(cells["Line No."]))}</td>
        <td class="mono">${escapeHtml(String(cells["Product Code"]))}</td>
        <td>${escapeHtml(String(cells["Product Name"]))}</td>
        <td class="mono">${escapeHtml(String(cells["HSN / SAC"]))}</td>
        <td class="mono">${escapeHtml(String(cells["Batch No."]))}</td>
        <td>${escapeHtml(String(cells["Particulars / Ledger"]))}</td>
        <td class="num">${escapeHtml(String(cells["Total Cases"]))}</td>
        <td class="num">${escapeHtml(String(cells["Qty in Units"]))}</td>
        <td class="num">${escapeHtml(String(cells["Qty in kg/ltr"]))}</td>
        <td class="num">${formatExportAmount(Number(cells["Taxable Value"]))}</td>
        <td class="num">${formatExportAmount(Number(cells.CGST))}</td>
        <td class="num">${formatExportAmount(Number(cells.SGST))}</td>
        <td class="num">${formatExportAmount(Number(cells.IGST))}</td>
        <td class="num">${formatExportAmount(Number(cells["Line Total"]))}</td>
        <td>${escapeHtml(String(cells.Status))}</td>
      </tr>`;
    })
    .join("");

  exportTabularReportToPdf({
    title: "Credit Notes (Item-wise)",
    header: creditNoteExportHeader("Credit Notes — Item-wise", meta),
    columns: CREDIT_NOTE_ITEM_EXPORT_COLUMNS.map((c) => ({ label: c.label })),
    bodyHtml,
    landscape: true,
    footerNote: `Exported ${todayExportDateSuffix()} · ${itemRows.length} line(s)`,
  });
}

function NotesSortSync({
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

function CreditNotesRecordsTable({
  loading,
  toolbarFiltered,
  listReturnHref,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onView,
  onCancel,
  onDownloadPdf,
  actionBusy,
}: {
  loading: boolean;
  toolbarFiltered: CreditNoteListRow[];
  listReturnHref: string;
  page: number;
  pageSize: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (s: number) => void;
  onView: (r: CreditNoteListRow) => void;
  onCancel: (r: CreditNoteListRow) => void;
  onDownloadPdf: (r: CreditNoteListRow) => void;
  actionBusy?: boolean;
}) {
  const ctx = useAccountsColumnFilterContext();
  const visible = useAccountsFilteredRows(toolbarFiltered);
  const pagedRows = useMemo(
    () => visible.slice((page - 1) * pageSize, page * pageSize),
    [visible, page, pageSize],
  );

  useEffect(() => {
    onPageChange(1);
  }, [ctx?.columnFilters, ctx?.sortKey, ctx?.sortDir, onPageChange]);

  return (
    <>
      <AccountsTable minWidth={1180}>
        <AccountsTableHead>
          <AccountsTableHeadRow>
            <SortTh label="CN No." colKey="cn_number" />
            <SortTh
              label="Source"
              colKey="source_type"
              filterType="status"
              statusOptions={Object.values(CN_SOURCE_LABELS)}
            />
            <SortTh label="Invoice" colKey="invoice" />
            <SortTh label="Customer" colKey="customerName" className="accounts-col-party" />
            <SortTh label="PAN No." colKey="panNo" />
            <SortTh label="Warehouse" colKey="warehouse" />
            <SortTh label="Date" colKey="creditNoteDate" filterType="date" />
            <SortTh label="Taxable" colKey="taxableValue" filterType="amount" align="right" />
            <SortTh label="CGST" colKey="cgstAmount" filterType="amount" align="right" />
            <SortTh label="SGST" colKey="sgstAmount" filterType="amount" align="right" />
            <SortTh label="IGST" colKey="igstAmount" filterType="amount" align="right" />
            <SortTh label="Total" colKey="currentCreditAmount" filterType="amount" align="right" className="min-w-[6.5rem]" />
            <SortTh
              label="Status"
              colKey="status"
              filterType="status"
              statusOptions={["Draft", "Pending Approval", "Approved", "Posted", "Rejected", "Cancelled", "Reversed"]}
            />
            <AccountsColumnHeader
              label="Actions"
              colKey="_actions"
              sortable={false}
              filterable={false}
              align="right"
              className={accountsActionColClass("multi")}
            />
          </AccountsTableHeadRow>
        </AccountsTableHead>
        <AccountsTableBody>
          {loading && toolbarFiltered.length === 0 ? (
            <AccountsTableLoading colSpan={14} message="Loading credit notes…" />
          ) : toolbarFiltered.length === 0 ? (
            <AccountsTableEmpty colSpan={14} message="No credit notes found." />
          ) : visible.length === 0 ? (
            <AccountsTableEmpty colSpan={14} message="No records match the column filters." />
          ) : (
            pagedRows.map((r) => {
              const badge = cnStatusToBadge(r.status);
              return (
                <AccountsTableRow key={r.credit_note_id}>
                  <AccountsTableCell mono>
                    <button
                      type="button"
                      className="hover:underline text-left truncate max-w-full font-mono text-xs font-semibold text-brand-700"
                      title={r.cn_number}
                      onClick={() => onView(r)}
                    >
                      {r.cn_number}
                    </button>
                  </AccountsTableCell>
                  <AccountsTableCell className="truncate text-xs">
                    {sourceLabel(r.source_type)}
                  </AccountsTableCell>
                  <AccountsTableCell mono className="text-xs">
                    {r.invoiceNos.length === 0 ? (
                      "—"
                    ) : r.invoiceNos.length <= 2 ? (
                      <span>{r.invoiceNos.join(", ")}</span>
                    ) : (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{r.invoiceNos.slice(0, 2).join(", ")}</span>
                        <TooltipProvider delayDuration={150}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="cursor-pointer inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-brand-50 text-brand-700 border border-brand-200 hover:bg-brand-100">
                                +{r.invoiceNos.length - 2} more
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="max-w-xs max-h-48 overflow-y-auto">
                              <p className="font-semibold mb-1 text-[11px]">
                                All Linked Invoices ({r.invoiceNos.length}):
                              </p>
                              <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                                {r.invoiceNos.map((inv) => (
                                  <span key={inv} className="bg-muted px-1 py-0.5 rounded">
                                    {inv}
                                  </span>
                                ))}
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </div>
                    )}
                  </AccountsTableCell>
                  <AccountsTableCell className="accounts-col-party truncate text-xs font-medium" title={r.customerName}>
                    {r.customerName || "—"}
                  </AccountsTableCell>
                  <AccountsTableCell mono className="text-xs whitespace-nowrap">
                    {r.panNo || "—"}
                  </AccountsTableCell>
                  <AccountsTableCell className="truncate text-xs">{r.warehouse || "—"}</AccountsTableCell>
                  <AccountsTableCell className="tabular-nums text-xs whitespace-nowrap">
                    {formatDisplayDate(r.creditNoteDate)}
                  </AccountsTableCell>
                  <AccountsTableCell align="right" money className="text-xs">
                    {formatINR(r.taxableValue)}
                  </AccountsTableCell>
                  <AccountsTableCell align="right" money className="text-xs">
                    {formatINR(r.cgstAmount)}
                  </AccountsTableCell>
                  <AccountsTableCell align="right" money className="text-xs">
                    {formatINR(r.sgstAmount)}
                  </AccountsTableCell>
                  <AccountsTableCell align="right" money className="text-xs">
                    {formatINR(r.igstAmount)}
                  </AccountsTableCell>
                  <AccountsTableCell align="right" money className="text-xs font-medium">
                    {formatINR(r.currentCreditAmount)}
                  </AccountsTableCell>
                  <AccountsTableCell>
                    <StatusBadge status={badge.status} label={badge.label} size="sm" />
                  </AccountsTableCell>
                  <AccountsTableCell align="right" className={accountsActionColClass("multi")}>
                    <AccountsTableActionCell>
                      <AccountsViewAction onClick={() => onView(r)} />
                      {canDownloadCreditNoteOfficialPdf(r.status) ? (
                        <button
                          type="button"
                          title="Download PDF"
                          className={ACCOUNTS_ACTION_BTN_CLASS}
                          disabled={actionBusy}
                          onClick={() => onDownloadPdf(r)}
                        >
                          <Download className={ACCOUNTS_ACTION_ICON_CLASS} />
                        </button>
                      ) : null}
                      {canEditListRow(r) && (
                        <AccountsEditAction
                          href={withReturnTo(
                            `${LIST_PATH}/${r.credit_note_id}/edit`,
                            listReturnHref,
                          )}
                        />
                      )}
                      {canCancelListRow(r) && (
                        <AccountsMoreActions contentClassName="w-44">
                          <DropdownMenuItem
                            className="text-xs gap-2 text-red-600"
                            disabled={actionBusy}
                            onClick={() => onCancel(r)}
                          >
                            <XCircle className="w-4 h-4" /> Cancel
                          </DropdownMenuItem>
                        </AccountsMoreActions>
                      )}
                    </AccountsTableActionCell>
                  </AccountsTableCell>
                </AccountsTableRow>
              );
            })
          )}
        </AccountsTableBody>
      </AccountsTable>
      {!loading && visible.length > 0 ? (
        <AccountsTablePagination
          page={page}
          pageSize={pageSize}
          totalRecords={visible.length}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
          recordLabel="credit notes"
        />
      ) : null}
    </>
  );
}

export default function CreditNotesListClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mounted = useClientMounted();
  const { toast, showToast, dismissToast } = useAccountsToast();
  const {
    records: listing,
    setRecords: setListing,
    recordsFilterEpoch,
    setRecordsFilterEpoch,
  } = useCreditNoteListingState();

  const moduleTab =
    parseCreditNotesModuleTab(searchParams.get("tab")) ?? "pending";
  const urlStatusTab =
    parseCreditNotesStatusTab(searchParams.get("status")) ?? "all";
  const statusTab = listing.statusTab;
  const listReturnHref = creditNotesListHref(moduleTab, statusTab);

  const filters = listing.filters;
  const page = listing.page;
  const pageSize = listing.pageSize;
  const wasRecordsRef = useRef(moduleTab === "records");
  const deepLinkedStatusRef = useRef(false);

  // Deep link: adopt ?status= once on first records view.
  useEffect(() => {
    if (deepLinkedStatusRef.current) return;
    if (moduleTab !== "records") return;
    deepLinkedStatusRef.current = true;
    if (urlStatusTab === listing.statusTab) return;
    setListing((prev) => ({ ...prev, statusTab: urlStatusTab, page: 1 }));
  }, [moduleTab, urlStatusTab, listing.statusTab, setListing]);

  // Pending → All: restore secondary status into the URL from persisted listing state.
  useEffect(() => {
    const wasRecords = wasRecordsRef.current;
    wasRecordsRef.current = moduleTab === "records";
    if (moduleTab !== "records" || wasRecords) return;
    if (urlStatusTab === listing.statusTab) return;
    router.replace(creditNotesListHref("records", listing.statusTab), {
      scroll: false,
    });
  }, [moduleTab, urlStatusTab, listing.statusTab, router]);

  const setFilters = useCallback(
    (updater: SetStateAction<NotesListingFilterState>) => {
      setListing((prev) => {
        const nextFilters =
          typeof updater === "function" ? updater(prev.filters) : updater;
        if (nextFilters === prev.filters) return prev;
        return { ...prev, filters: nextFilters };
      });
    },
    [setListing],
  );
  const setPage = useCallback(
    (next: SetStateAction<number>) => {
      setListing((prev) => {
        const pageValue = typeof next === "function" ? next(prev.page) : next;
        if (pageValue === prev.page) return prev;
        return { ...prev, page: pageValue };
      });
    },
    [setListing],
  );
  const setPageSize = useCallback(
    (next: SetStateAction<number>) => {
      setListing((prev) => {
        const pageSizeValue =
          typeof next === "function" ? next(prev.pageSize) : next;
        if (pageSizeValue === prev.pageSize) return prev;
        return { ...prev, pageSize: pageSizeValue, page: 1 };
      });
    },
    [setListing],
  );

  const [records, setRecords] = useState<CreditNoteListRow[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [cancelTarget, setCancelTarget] = useState<CreditNoteListRow | null>(null);
  const [reverseTarget, setReverseTarget] = useState<CreditNoteListRow | null>(null);
  const [reverseBusy, setReverseBusy] = useState(false);
  const reverseBusyRef = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);

  const sectionRefresh = useAccountsSectionRefresh("credit-notes");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      // Omit status from API — backend accepts a single enum only; multi OR-matches client-side.
      const sourceType =
        filters.sources.length === 1
          ? Object.entries(CN_SOURCE_LABELS).find(
              ([, label]) => label === filters.sources[0],
            )?.[0]
          : undefined;

      const baseQuery = {
        search: filters.search.trim() || undefined,
        source_type: sourceType,
        from_date: filters.dateFrom || undefined,
        to_date: filters.dateTo || undefined,
        cn_number: filters.voucherNo.trim() || undefined,
      };

      const FETCH_PAGE_SIZE = 100;
      const [first, pendingResult] = await Promise.all([
        CreditNoteListApi.list({
          ...baseQuery,
          page: 1,
          page_size: FETCH_PAGE_SIZE,
        }),
        CreditNoteListApi.listPending({ page: 1, page_size: 1 }),
      ]);

      const allItems = [...(first.items ?? [])];
      const total = first.pagination?.total ?? allItems.length;
      const totalPages = Math.max(1, Math.ceil(total / FETCH_PAGE_SIZE));
      for (let p = 2; p <= totalPages; p++) {
        const next = await CreditNoteListApi.list({
          ...baseQuery,
          page: p,
          page_size: FETCH_PAGE_SIZE,
        });
        allItems.push(...(next.items ?? []));
      }

      setRecords(allItems.map(mapCreditNoteListRow));
      setPendingCount(pendingResult.pagination?.total ?? pendingResult.items?.length ?? 0);
    } catch (e) {
      setRecords([]);
      showToast(creditNoteListApiError(e, "Failed to load credit notes."), "error");
    } finally {
      setLoading(false);
    }
  }, [showToast, filters.search, filters.sources, filters.dateFrom, filters.dateTo, filters.voucherNo]);

  useEffect(() => {
    if (!mounted) return;
    void refresh();
  }, [mounted, refresh, sectionRefresh]);

  useEffect(() => {
    const qs = searchParams.toString();
    if (!hasDocumentsListingFilters(qs)) return;
    const parsed = parseDocumentsListingFiltersFromSearch(qs);
    if (parsed.dateFrom || parsed.dateTo || parsed.branch) {
      setFilters((prev) => ({
        ...prev,
        ...(parsed.dateFrom
          ? { dateFrom: parsed.dateFrom, preset: "custom" as const }
          : {}),
        ...(parsed.dateTo
          ? { dateTo: parsed.dateTo, preset: "custom" as const }
          : {}),
        ...(parsed.branch ? { branches: [parsed.branch] } : {}),
      }));
    }
    if (moduleTab !== "records") {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", "records");
      router.replace(`${LIST_PATH}?${params.toString()}`, { scroll: false });
    }
  }, [searchParams, setFilters, moduleTab, router]);

  const handleModuleTabChange = useCallback(
    (tab: string) => {
      router.push(
        creditNotesListHref(tab, tab === "records" ? listing.statusTab : null),
        { scroll: false },
      );
      if (tab === "pending") void refresh();
    },
    [router, listing.statusTab, refresh],
  );

  const handleStatusTabChange = useCallback(
    (tab: string) => {
      const next = (parseCreditNotesStatusTab(tab) ?? "all") as CreditNotesStatusTabId;
      setListing((prev) =>
        prev.statusTab === next && prev.page === 1
          ? prev
          : { ...prev, statusTab: next, page: 1 },
      );
      router.push(creditNotesListHref("records", next), { scroll: false });
    },
    [router, setListing],
  );

  const counts = useMemo(() => computeTabCounts(records, filters), [records, filters]);

  const partyOptions = useMemo(
    () => uniqueOptionsFromValues(records.map((r) => r.customerName)),
    [records],
  );
  const sourceOptions = useMemo(
    () => uniqueOptionsFromValues(records.map((r) => sourceLabel(r.source_type))),
    [records],
  );
  const warehouseOptions = useMemo(
    () => uniqueOptionsFromValues(records.map((r) => r.warehouse)),
    [records],
  );

  const toolbarFiltered = useMemo(() => {
    if (!mounted) return [];
    return applyCreditNoteToolbarFilters(records, statusTab, filters);
  }, [records, statusTab, filters, mounted]);

  const getCellValue = useCallback((row: CreditNoteListRow, key: string) => {
    if (key === "source_type") return sourceLabel(row.source_type);
    if (key === "invoice") return row.invoiceNos.join(", ");
    if (key === "status") return cnStatusToBadge(row.status).label;
    return (row as unknown as Record<string, unknown>)[key];
  }, []);

  const columnConfig = useMemo(
    () => ({
      cn_number: { type: "text" as const },
      source_type: { type: "text" as const },
      invoice: { type: "text" as const },
      customerName: { type: "text" as const },
      panNo: { type: "text" as const },
      warehouse: { type: "text" as const },
      creditNoteDate: { type: "date" as const },
      taxableValue: { type: "amount" as const },
      cgstAmount: { type: "amount" as const },
      sgstAmount: { type: "amount" as const },
      igstAmount: { type: "amount" as const },
      currentCreditAmount: { type: "amount" as const },
      status: { type: "text" as const },
    }),
    [],
  );

  useEffect(() => {
    setPage(1);
  }, [filters, statusTab, pageSize]);

  const exportMeta = useMemo<CreditNoteExportMeta>(
    () => ({
      dateFrom: filters.dateFrom || undefined,
      dateTo: filters.dateTo || undefined,
    }),
    [filters.dateFrom, filters.dateTo],
  );

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      await exportCreditNoteListRowsExcel(toolbarFiltered, exportMeta);
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = () => {
    setExporting(true);
    try {
      exportCreditNoteListRowsPdf(toolbarFiltered, exportMeta);
    } finally {
      setExporting(false);
    }
  };

  const handleExportExcelItemWise = async () => {
    setExporting(true);
    try {
      await exportCreditNoteItemRowsExcel(toolbarFiltered, exportMeta);
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdfItemWise = () => {
    setExporting(true);
    try {
      exportCreditNoteItemRowsPdf(toolbarFiltered, exportMeta);
    } finally {
      setExporting(false);
    }
  };

  const handleResetFilters = () => {
    setListing(createDefaultCreditNoteRecordsListingState());
    setRecordsFilterEpoch((n) => n + 1);
    router.push(creditNotesListHref("records", "all"), { scroll: false });
  };

  const handleSortChange = useCallback(
    (sortKey: string, sortDir: "asc" | "desc") => {
      setListing((prev) => ({ ...prev, sortKey, sortDir, page: 1 }));
    },
    [setListing],
  );

  const handleColumnFilterChange = useCallback(
    (columnFilters: Record<string, unknown>) => {
      setListing((prev) => ({ ...prev, columnFilters, page: 1 }));
    },
    [setListing],
  );

  const handleView = (row: CreditNoteListRow) => {
    router.push(
      withReturnTo(`${LIST_PATH}/${row.credit_note_id}`, listReturnHref),
    );
  };

  return (
    <>
      <AccountsPageShell
        breadcrumbs={accountsBreadcrumb("Transactions", "Credit Notes")}
        title="Credit Notes"
        description="Customer credit notes — pending sales returns & scheme settlements, plus manual adjustments."
        hideDescription
        actions={
          <NotesListHeaderActions
            onRefresh={() => void refresh()}
            onExportExcel={moduleTab === "records" ? () => void handleExportExcel() : undefined}
            onExportPdf={moduleTab === "records" ? handleExportPdf : undefined}
            onExportExcelItemWise={
              moduleTab === "records" ? () => void handleExportExcelItemWise() : undefined
            }
            onExportPdfItemWise={moduleTab === "records" ? handleExportPdfItemWise : undefined}
            exportDisabled={exporting || toolbarFiltered.length === 0}
            createLabel="Create Credit Note"
            onCreate={() =>
              router.push(
                withReturnTo(`${LIST_PATH}/new?mode=fresh`, listReturnHref),
              )
            }
          />
        }
        layout="split"
        className="h-full min-h-0"
      >
        <div className="flex flex-col flex-1 min-h-0 gap-1.5 overflow-hidden">
          <SectionTabs
            tabs={[...NOTES_MODULE_TABS]}
            active={moduleTab}
            onChange={handleModuleTabChange}
            counts={{ pending: pendingCount, records: counts.all }}
            compact
          />

          {moduleTab === "pending" ? (
            <PendingCreditNotesPanel onCountChange={setPendingCount} />
          ) : (
            <AccountsColumnFilterProvider
              key={`records-${recordsFilterEpoch}`}
              rows={toolbarFiltered}
              getCellValue={getCellValue}
              columnConfig={columnConfig}
              defaultSortKey="creditNoteDate"
              defaultSortDir="desc"
              initialColumnFilters={listing.columnFilters as Record<string, any>}
              initialSortKey={listing.sortKey || null}
              initialSortDir={listing.sortDir || "desc"}
            >
              <NotesSortSync
                sortKey={listing.sortKey}
                sortDir={listing.sortDir}
                columnFilters={listing.columnFilters}
                onSortChange={handleSortChange}
                onFilterChange={handleColumnFilterChange}
              />
              <AccountsTableListing
                subheader={
                  <SectionTabs
                    tabs={[...NOTES_STATUS_TABS]}
                    active={statusTab}
                    onChange={handleStatusTabChange}
                    counts={counts}
                    compact
                  />
                }
                toolbar={
                  <AccountsListingFilterCard>
                    <NotesListingFilterBar
                      filters={filters}
                      partyLabel="Customer"
                      branchOptions={warehouseOptions}
                      partyOptions={partyOptions}
                      sourceOptions={sourceOptions}
                      statusOptions={NOTES_STATUS_FILTER_OPTIONS}
                      searchPlaceholder="Search CN no., customer, warehouse, source, invoice…"
                      showEntityFilters={false}
                      onChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
                      onReset={handleResetFilters}
                    />
                  </AccountsListingFilterCard>
                }
              >
                <CreditNotesRecordsTable
                  loading={loading}
                  toolbarFiltered={toolbarFiltered}
                  listReturnHref={listReturnHref}
                  page={page}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={setPageSize}
                  onView={handleView}
                  actionBusy={reverseBusy}
                  onDownloadPdf={(r) => {
                    void openCreditNotePdfPreview(r.credit_note_id).catch((e) =>
                      showToast(
                        creditNoteListApiError(e, "Failed to open Credit Note PDF."),
                        "error",
                      ),
                    );
                  }}
                  onCancel={(r) => {
                    if (isPostedListRow(r)) setReverseTarget(r);
                    else setCancelTarget(r);
                  }}
                />
              </AccountsTableListing>
            </AccountsColumnFilterProvider>
          )}
        </div>
      </AccountsPageShell>

      <AccountsToast toast={toast} onDismiss={dismissToast} />

      <CreditNoteCancelDialog
        open={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        creditNoteNo={cancelTarget?.cn_number ?? ""}
        busy={reverseBusy}
        onConfirm={async (reason) => {
          if (!cancelTarget || reverseBusyRef.current) return;
          reverseBusyRef.current = true;
          setReverseBusy(true);
          try {
            await CreditNoteListApi.cancel(cancelTarget.credit_note_id, reason);
            showToast(`Cancelled ${cancelTarget.cn_number}`);
            setCancelTarget(null);
            await refresh();
          } catch (e) {
            showToast(creditNoteListApiError(e, "Could not cancel credit note."), "error");
          } finally {
            reverseBusyRef.current = false;
            setReverseBusy(false);
          }
        }}
      />

      <CreditNoteReverseDialog
        open={!!reverseTarget}
        onClose={() => {
          if (!reverseBusy) setReverseTarget(null);
        }}
        busy={reverseBusy}
        onConfirm={async (payload) => {
          if (!reverseTarget || reverseBusyRef.current) return;
          reverseBusyRef.current = true;
          setReverseBusy(true);
          try {
            await CreditNoteListApi.reverse(reverseTarget.credit_note_id, payload);
            showToast(`Cancelled ${reverseTarget.cn_number}`);
            setReverseTarget(null);
            await refresh();
          } catch (e) {
            showToast(creditNoteListApiError(e, "Could not cancel this Credit Note."), "error");
          } finally {
            reverseBusyRef.current = false;
            setReverseBusy(false);
          }
        }}
      />
    </>
  );
}
