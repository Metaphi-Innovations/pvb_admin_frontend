"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FileJson } from "lucide-react";
import { AccountsPageShell } from "@/components/accounts/AccountsPageShell";
import { AccountsReportBody } from "@/components/accounts/AccountsReportLayout";
import { Button } from "@/components/ui/button";
import { accountsBreadcrumb } from "@/lib/accounts/accounts-nav";
import { ACCOUNTS_ACTION_BUTTON_CLASS } from "@/lib/accounts/accounts-typography";
import { cn } from "@/lib/utils";
import { showToast } from "@/lib/toast";
import {
  GstSummaryApiError,
  GstSummaryApiService,
  type Gstr1JsonValidationReport,
} from "@/services/gst-summary.service";
import type { Gstr1HubResult } from "@/types/gst-summary.types";
import { useGstSummaryApiFilters } from "../useGstSummaryApiFilters";
import { GstReportFilterBar } from "../components/GstReportFilterBar";
import { GstReportNavTabs } from "../components/GstReportNavTabs";
import { GstSummaryExportMenu } from "../components/GstSummaryExportMenu";
import { Gstr1ReportHeaderBlock } from "./components/Gstr1ReportHeaderBlock";
import { Gstr1VoucherSummaryTable } from "./components/Gstr1VoucherSummaryTable";
import { Gstr1SummaryTable } from "./components/Gstr1SummaryTable";
import type { Gstr1ReportHeader, Gstr1SummaryRow, Gstr1VoucherSummary } from "./gstr1-report-types";
import type { GstSummaryTableRow } from "../gst-summary-column-filters";

function mapHubToUi(report: Gstr1HubResult): {
  header: Gstr1ReportHeader;
  voucherSummary: Gstr1VoucherSummary;
  sections: Array<GstSummaryTableRow & { supported?: boolean; notes?: string | null }>;
} {
  const header: Gstr1ReportHeader = {
    companyName: report.header.company_name,
    reportName: report.header.report_name,
    gstin: report.header.gstin ?? "—",
    financialYear: report.header.financial_year ?? "—",
    returnPeriod: report.header.return_period ?? "All months",
    filingStatus: report.header.filing_status,
  };

  const voucherSummary: Gstr1VoucherSummary = {
    totalVouchers: report.voucher_summary.total_outward_documents,
    includedInReturn: report.voucher_summary.included_in_return,
    notRelevant: report.voucher_summary.quarantined,
    needsReview: report.voucher_summary.needs_review,
  };

  const sections = report.sections.map((s) => {
    const rowType =
      s.row_type === "unsupported"
        ? ("section" as const)
        : s.row_type === "total"
          ? ("total" as const)
          : s.row_type;

    return {
      sectionId: s.section_id,
      particulars:
        s.supported === false
          ? `${s.particulars} (Not available yet)`
          : s.particulars,
      voucherCount: s.document_count,
      taxableAmount: Number(s.taxable_amount) || 0,
      igst: Number(s.igst_amount) || 0,
      cgst: Number(s.cgst_amount) || 0,
      sgst: Number(s.sgst_amount) || 0,
      taxAmount: Number(s.gst_amount) || 0,
      invoiceAmount: Number(s.invoice_amount) || 0,
      rowType,
      supported: s.supported,
      notes: s.notes,
    };
  });

  return { header, voucherSummary, sections };
}

export default function Gstr1PageClient() {
  const filterState = useGstSummaryApiFilters();
  const {
    mounted,
    datesReady,
    filters,
    queryParams,
    filtersLoading,
    filtersError,
  } = filterState;

  const [hub, setHub] = useState<Gstr1HubResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jsonExporting, setJsonExporting] = useState(false);
  const [jsonValidation, setJsonValidation] =
    useState<Gstr1JsonValidationReport | null>(null);

  useEffect(() => {
    if (!queryParams) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setJsonValidation(null);
    void GstSummaryApiService.getGstr1Hub(queryParams, controller.signal)
      .then((result) => {
        setHub(result);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        const message =
          err instanceof GstSummaryApiError
            ? err.message
            : "Failed to load GSTR-1 summary.";
        setError(message);
        setHub(null);
        setLoading(false);
      });
    return () => controller.abort();
  }, [queryParams]);

  const mapped = useMemo(() => (hub ? mapHubToUi(hub) : null), [hub]);
  const showLoading =
    !mounted || filtersLoading || !datesReady || (loading && !hub);

  const handleExport = useCallback(
    async (format: "EXCEL" | "PDF") => {
      if (!queryParams) return;
      await GstSummaryApiService.exportGstr1({ ...queryParams, format });
    },
    [queryParams],
  );

  const jsonExportBlockedReason = useMemo(() => {
    if (!queryParams) return "Select filters first.";
    if (!queryParams.gstin?.trim()) {
      return "Select a GST registration before exporting JSON.";
    }
    if (!queryParams.gst_period || queryParams.gst_period === "all") {
      return "Select a specific GST period (month) before exporting JSON.";
    }
    return null;
  }, [queryParams]);

  const handleExportJson = useCallback(async () => {
    if (!queryParams || jsonExportBlockedReason || jsonExporting) return;
    setJsonExporting(true);
    setJsonValidation(null);
    try {
      await GstSummaryApiService.exportGstr1Json(queryParams);
      showToast("GSTR-1 JSON downloaded.", "success");
    } catch (err) {
      const apiErr = err instanceof GstSummaryApiError ? err : null;
      const validation =
        apiErr?.details &&
        typeof apiErr.details === "object" &&
        apiErr.details !== null &&
        "validation" in apiErr.details
          ? (apiErr.details as { validation: Gstr1JsonValidationReport })
              .validation
          : null;
      if (validation) setJsonValidation(validation);
      showToast(
        apiErr?.message ??
          (err instanceof Error ? err.message : "GSTR-1 JSON export failed."),
        "error",
      );
    } finally {
      setJsonExporting(false);
    }
  }, [jsonExportBlockedReason, jsonExporting, queryParams]);

  return (
    <AccountsPageShell
      breadcrumbs={accountsBreadcrumb("Reports", "GST Summary", "GSTR-1")}
      title="GSTR-1"
      description="Outward supplies return — section-wise summary."
      hideDescription
      layout="split"
      className="h-full min-h-0"
      filters={
        <GstReportFilterBar
          filterState={filterState}
          mounted={mounted}
          end={
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={cn(ACCOUNTS_ACTION_BUTTON_CLASS, "text-xs px-2.5")}
                disabled={
                  !!jsonExportBlockedReason ||
                  jsonExporting ||
                  loading ||
                  !hub
                }
                title={
                  jsonExportBlockedReason ??
                  (jsonExporting ? "Generating JSON…" : "Export GST Portal JSON")
                }
                onClick={() => void handleExportJson()}
              >
                <FileJson className="w-4 h-4" />
                {jsonExporting ? "Exporting…" : "Export JSON"}
              </Button>
              <GstSummaryExportMenu
                disabled={!queryParams || loading || !hub}
                onExport={handleExport}
              />
            </div>
          }
        />
      }
      subHeader={<GstReportNavTabs filters={filters} />}
    >
      <div className="flex-1 min-h-0 overflow-y-auto">
        <AccountsReportBody className="space-y-3 pb-4">
          {filtersError || error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-4 text-xs text-red-700">
              {filtersError || error}
            </div>
          ) : showLoading ? (
            <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
              Loading GSTR-1…
            </div>
          ) : mapped && hub ? (
            <>
              {hub.health.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 space-y-1">
                  {hub.health.warnings.map((w) => (
                    <p key={w} className="text-[11px] text-amber-800">
                      {w}
                    </p>
                  ))}
                </div>
              )}
              {jsonValidation && !jsonValidation.can_export && (
                <div className="rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 space-y-1">
                  <p className="text-[11px] font-medium text-red-800">
                    GSTR-1 JSON export blocked — resolve the issues below, then retry.
                  </p>
                  {jsonValidation.reconciliation &&
                    !jsonValidation.reconciliation.matched && (
                      <p className="text-[11px] text-red-700">
                        Reconciliation: report B2B{" "}
                        {jsonValidation.reconciliation.report_b2b} / JSON{" "}
                        {jsonValidation.reconciliation.json_b2b}; B2C{" "}
                        {jsonValidation.reconciliation.report_b2c} / JSON{" "}
                        {jsonValidation.reconciliation.json_b2cl +
                          jsonValidation.reconciliation
                            .json_b2cs_source_invoices}
                        ; CDNUR{" "}
                        {jsonValidation.reconciliation.report_cn_unregistered} /{" "}
                        {jsonValidation.reconciliation.json_cdnur}.
                      </p>
                    )}
                  {jsonValidation.issues
                    .filter((i) => i.severity === "error")
                    .slice(0, 20)
                    .map((i) => (
                      <p
                        key={`${i.code}-${i.document_number ?? ""}-${i.message}`}
                        className="text-[11px] text-red-700"
                      >
                        [{i.section}] {i.message}
                      </p>
                    ))}
                  {jsonValidation.sections_omitted.length > 0 && (
                    <p className="text-[11px] text-red-700/80 pt-1">
                      Unsupported / omitted:{" "}
                      {jsonValidation.sections_omitted
                        .map((s) => s.section)
                        .join(", ")}
                    </p>
                  )}
                </div>
              )}
              <Gstr1ReportHeaderBlock header={mapped.header} />
              <Gstr1VoucherSummaryTable summary={mapped.voucherSummary} />
              <Gstr1SummaryTable
                sections={mapped.sections as Gstr1SummaryRow[]}
                filters={filters}
                backendTotalRow={
                  mapped.sections.find((s) => s.rowType === "total") ?? null
                }
              />
            </>
          ) : (
            <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
              No GSTR-1 transactions found for the selected filters.
            </div>
          )}
        </AccountsReportBody>
      </div>
    </AccountsPageShell>
  );
}
