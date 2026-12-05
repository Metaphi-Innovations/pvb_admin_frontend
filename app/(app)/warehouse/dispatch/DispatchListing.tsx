"use client";

import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { MasterListing } from "@/components/listing/MasterListing";
import { warehouseColumnLayout } from "@/components/listing/long-name-column";
import { ColumnConfig, FilterState, SortState, ActionItemConfig } from "@/components/listing/types";
import {
  Eye, Pencil, RotateCcw, FileText, CheckCircle2, Mail,
  Download, Printer, Upload,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

import { AutocompleteSelect } from "@/components/ui/AutocompleteSelect";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { DispatchRecord } from "./types";
// TODO: re-enable with delivery confirmation fields
// import { DispatchRecord, DeliveryDetails } from "./types";
import {
  getDispatches,
  revertDispatch,
  getDispatchFilterDropdown,
  updateDispatchStatus,
  getDispatchById,
  allocateStockTransferInvoiceNumber,
  buildDispatchApiFilters,
  buildDispatchOrdering,
  resolveDispatchApiSourceType,
  exportDispatchTaxInvoiceReport,
  uploadDispatchPod,
  uploadDispatchLrReceipt,
  type DispatchSourceTab,
} from "./services";
import { useDispatchListingState } from "./dispatch-listing-state-context";
import {
  openDeliveryChallanPreviewForDispatch,
} from "./dc-pdf/deliveryChallanPdf";
import {
  mapDispatchToStockTransfer,
  openEditableStockTransferPreview,
} from "./stock-transfer-pdf/stockTransferPdf";
import { axiosInstance } from "@/api/axios";
import { API_ENDPOINTS } from "@/api/endpoints";
import {
  DELIVERY_STATUS_BADGE_CONFIG,
  TRANSPORTER_OPTIONS,
} from "./constants";
import { invalidatePurchaseOrderModuleListingQueries } from "@/lib/procurement/invalidate-po-listing-queries";

import Link from "next/link";
import {
  resolveWarehouseOrderType,
  matchesOrderTypeFilter,
  ORDER_TYPE_BADGE_CONFIG,
  formatWarehouseOrderAmount,
  formatDispatchStatusLabel,
  type OrderTypeFilterTab,
} from "@/app/(app)/warehouse/lib/order-document-type";
import { getSampleOrderByDocumentNo } from "@/app/(app)/sales/sample-order/packing-sync";
import { downloadProformaInvoice } from "@/app/(app)/sales/sample-order/pi-document";
import { SendChallanEmailModal } from "./components/SendChallanEmailModal";
import { SampleShipToBeforeChallanModal } from "./components/SampleShipToBeforeChallanModal";
import { Toast } from "@/app/(app)/procurement/components/ProcurementUI";

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

/** Stock transfer party column = target warehouse only (not "Source - Target"). */
function resolveDispatchPartyLabel(
  row: DispatchRecord,
  subTab?: DispatchSourceTab,
): string {
  const sourceType = asText(row.source_type).toLowerCase();
  const isStockTransfer =
    subTab === "stock_transfer" ||
    sourceType === "stock_transfer" ||
    resolveWarehouseOrderType({
      sourceDocumentType: row.sourceDocumentType,
      source_type: row.source_type,
      salesOrderNo: row.salesOrderNumber,
      source_document_no: row.source_document_no,
    }) === "stock_transfer";

  if (isStockTransfer) {
    const snap =
      row.customer_snapshot && typeof row.customer_snapshot === "object"
        ? (row.customer_snapshot as Record<string, unknown>)
        : {};
    const st =
      row.stock_transfer && typeof row.stock_transfer === "object"
        ? (row.stock_transfer as Record<string, unknown>)
        : {};
    return (
      asText(row.to_warehouse) ||
      asText(row.target_warehouse) ||
      asText(row.targetWarehouse) ||
      asText(st.to_warehouse) ||
      asText(snap.to_warehouse) ||
      asText(snap.target_warehouse) ||
      asText(row.customer_name) ||
      asText((row.customer as any)?.customer_name) ||
      asText(row.customer) ||
      ""
    );
  }

  return (
    asText(row.customer_name) ||
    asText((row.customer as any)?.customer_name) ||
    asText(row.customer) ||
    ""
  );
}

function resolveDispatchSourceWarehouseLabel(row: DispatchRecord): string {
  const sourceType = asText(row.source_type).toLowerCase();
  const isStockTransfer = sourceType === "stock_transfer";
  if (isStockTransfer) {
    const snap =
      row.customer_snapshot && typeof row.customer_snapshot === "object"
        ? (row.customer_snapshot as Record<string, unknown>)
        : {};
    const st =
      row.stock_transfer && typeof row.stock_transfer === "object"
        ? (row.stock_transfer as Record<string, unknown>)
        : {};
    return (
      asText(row.from_warehouse) ||
      asText(row.source_warehouse) ||
      asText(st.from_warehouse) ||
      asText(snap.from_warehouse) ||
      asText(snap.source_warehouse) ||
      asText(row.source_warehouse_name) ||
      asText(row.sourceWarehouse) ||
      asText((row.warehouse as any)?.warehouse_name) ||
      asText(row.warehouse) ||
      ""
    );
  }

  return (
    asText(row.source_warehouse_name) ||
    asText(row.sourceWarehouse) ||
    asText((row.warehouse as any)?.warehouse_name) ||
    asText(row.warehouse) ||
    ""
  );
}

interface DispatchListingProps {
  selectedWarehouse?: string;
}

function parseDispatchSourceTab(value: string | null | undefined): DispatchSourceTab | null {
  if (
    value === "sample" ||
    value === "stock_transfer" ||
    value === "purchase_return" ||
    value === "sales_order"
  ) {
    return value;
  }
  return null;
}

export function DispatchListing({ selectedWarehouse = "All" }: DispatchListingProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const {
    activeSubTab,
    setActiveSubTab,
    getListing,
    setListing,
  } = useDispatchListingState();

  const subTab = activeSubTab;
  const {
    filters,
    sort,
    page,
    pageSize,
  } = getListing(subTab);

  // Sync URL ↔ remembered source tab (restore after create/view/edit).
  useEffect(() => {
    const fromUrl = parseDispatchSourceTab(searchParams?.get("tab"));
    if (fromUrl) {
      if (fromUrl !== activeSubTab) setActiveSubTab(fromUrl);
      return;
    }
    const params = new URLSearchParams(searchParams?.toString() || "");
    params.set("tab", activeSubTab);
    router.replace(`?${params.toString()}`, { scroll: false });
  }, [activeSubTab, router, searchParams, setActiveSubTab]);

  // Modal states
  const [revertTarget, setRevertTarget] = useState<any>(null);
  const [deliveryTarget, setDeliveryTarget] = useState<any>(null);
  const [uploadTarget, setUploadTarget] = useState<{
    row: DispatchRecord;
    kind: "pod" | "lr_receipt";
  } | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPodDate, setUploadPodDate] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [sendEmailDispatchId, setSendEmailDispatchId] = useState<string | null>(null);
  const [sendEmailOpen, setSendEmailOpen] = useState(false);
  const [sampleShipToModal, setSampleShipToModal] = useState<{
    dispatchId: string;
    sampleOrderId: string;
    withGoodsValue: boolean;
  } | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);
  const [exporting, setExporting] = useState(false);

  const openChallanForRow = useCallback(
    async (row: DispatchRecord, withGoodsValue: boolean) => {
      const sourceType = asText(row.source_type).toLowerCase();
      const isSample =
        sourceType === "sample" ||
        subTab === "sample" ||
        resolveWarehouseOrderType({
          sourceDocumentType: row.sourceDocumentType,
          source_type: row.source_type,
          salesOrderNo: row.salesOrderNumber,
          source_document_no: row.source_document_no,
        }) === "sample_order";

      if (isSample) {
        let sampleOrderId = asText(row.source_id || (row as any).sourceId);
        if (!sampleOrderId) {
          const detail = await getDispatchById(row.id);
          sampleOrderId = asText(detail?.source_id || detail?.sourceId);
        }
        if (!sampleOrderId) {
          setToast({
            msg: "Could not resolve Sample Order for this dispatch.",
            type: "error",
          });
          return;
        }
        setSampleShipToModal({
          dispatchId: row.id,
          sampleOrderId,
          withGoodsValue,
        });
        return;
      }

      await openDeliveryChallanPreviewForDispatch(row.id, { withGoodsValue });
    },
    [subTab],
  );
  // TODO: re-enable when delivery confirmation fields are stored
  // const [deliveryForm, setDeliveryForm] = useState<DeliveryDetails>({ deliveryDate: "", receiverName: "", remarks: "" });

  const [data, setData] = useState<DispatchRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(false);

  const [customerOptions, setCustomerOptions] = useState<{label: string, value: string}[]>([]);
  const [statusOptions, setStatusOptions] = useState<{label: string, value: string}[]>([]);

  const [dispatchNoOptions, setDispatchNoOptions] = useState<{label: string, value: string}[]>([]);
  const [sourceDocOptions, setSourceDocOptions] = useState<{label: string, value: string}[]>([]);
  const [vehicleOptions, setVehicleOptions] = useState<{label: string, value: string}[]>([]);
  const [driverOptions, setDriverOptions] = useState<{label: string, value: string}[]>([]);
  const [sourceWarehouseOptions, setSourceWarehouseOptions] = useState<{label: string, value: string}[]>([]);

  const loadedFiltersRef = useRef<Set<string>>(new Set());

  // Clear dropdown caches when tab or warehouse changes; listing filters stay
  // in module context (per source tab).
  useEffect(() => {
    setData([]);
    setTotalRecords(0);
    setLoading(true);
    loadedFiltersRef.current.clear();
    setDispatchNoOptions([]);
    setSourceDocOptions([]);
    setCustomerOptions([]);
    setSourceWarehouseOptions([]);
    setVehicleOptions([]);
    setDriverOptions([]);
    setStatusOptions([]);
  }, [subTab, selectedWarehouse]);

  const FILTER_FIELD_MAP: Record<string, { field: string; setter: (opts: { label: string; value: string }[]) => void }> = useMemo(() => ({
    dispatch_number: { field: "dispatch_number", setter: setDispatchNoOptions },
    source_document_no: { field: "source_document_no", setter: setSourceDocOptions },
    "customer.customer_name": { field: "customer_name", setter: setCustomerOptions },
    source_warehouse_name: { field: "warehouse__warehouse_name", setter: setSourceWarehouseOptions },
    vehicleNumber: { field: "vehicle_number", setter: setVehicleOptions },
    driverName: { field: "transporter", setter: setDriverOptions },
    status: { field: "status", setter: setStatusOptions },
  }), []);

  const handleOpenFilter = useCallback(async (columnKey: string) => {
    if (loadedFiltersRef.current.has(columnKey)) return;
    const mapping = FILTER_FIELD_MAP[columnKey];
    if (!mapping) return;
    loadedFiltersRef.current.add(columnKey);
    try {
      const apiSourceType = resolveDispatchApiSourceType(subTab);
      const fieldName =
        columnKey === "customer.customer_name" && apiSourceType === "stock_transfer"
          ? "to_warehouse"
          : mapping.field;
      const options = await getDispatchFilterDropdown(fieldName, apiSourceType, {
        warehouseId: selectedWarehouse === "All" ? undefined : selectedWarehouse,
      });
      mapping.setter(options);
    } catch (err) {
      console.error(`Failed to fetch filter options for ${columnKey}`, err);
      loadedFiltersRef.current.delete(columnKey);
    }
  }, [FILTER_FIELD_MAP, subTab, selectedWarehouse]);

  const handleFilterChange = useCallback(
    (next: FilterState) => {
      setListing(subTab, (prev) => ({ ...prev, filters: next, page: 1 }));
    },
    [setListing, subTab],
  );

  const handleSortChange = useCallback(
    (next: SortState) => {
      setListing(subTab, (prev) => ({ ...prev, sort: next, page: 1 }));
    },
    [setListing, subTab],
  );

  const setPage = useCallback(
    (next: number) => {
      setListing(subTab, (prev) => ({ ...prev, page: next }));
    },
    [setListing, subTab],
  );

  const setPageSize = useCallback(
    (next: number) => {
      setListing(subTab, (prev) => ({ ...prev, pageSize: next, page: 1 }));
    },
    [setListing, subTab],
  );

  const fetchData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const apiSourceType = resolveDispatchApiSourceType(subTab);
      const payload: {
        page: number;
        page_size: number;
        filters: ReturnType<typeof buildDispatchApiFilters>;
        ordering?: string;
        search?: string;
        signal?: AbortSignal;
      } = {
        page,
        page_size: pageSize,
        filters: buildDispatchApiFilters(filters, {
          selectedWarehouse,
          sourceType: apiSourceType,
        }),
        signal,
      };

      const ordering = buildDispatchOrdering(sort.key, sort.direction);
      if (ordering) payload.ordering = ordering;
      if (filters.search) payload.search = String(filters.search);

      const res = await getDispatches(payload);
      if (signal?.aborted) return;
      setData(res?.data || []);
      setTotalRecords(res?.totalRecords || res?.count || 0);
    } catch (err) {
      if (
        (err as { name?: string } | null)?.name === "CanceledError" ||
        (err as { name?: string } | null)?.name === "AbortError" ||
        (err as { code?: string } | null)?.code === "ERR_CANCELED"
      ) {
        return;
      }
      console.error(err);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [page, pageSize, sort, filters, selectedWarehouse, subTab]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchData(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchData]);

  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const apiSourceType = resolveDispatchApiSourceType(subTab);
      const apiFilters = buildDispatchApiFilters(filters, {
        selectedWarehouse,
        sourceType: apiSourceType,
      });
      const ordering = buildDispatchOrdering(sort.key, sort.direction);
      await exportDispatchTaxInvoiceReport({
        search: filters.search ? String(filters.search) : undefined,
        ordering,
        filters: apiFilters,
      });
      setToast({ msg: "Dispatch tax invoice report exported.", type: "success" });
    } catch (err) {
      console.error(err);
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : "Failed to export dispatch tax invoice report.";
      setToast({ msg, type: "error" });
    } finally {
      setExporting(false);
    }
  }, [exporting, subTab, filters, selectedWarehouse, sort.key, sort.direction]);

  const partyHeader =
    subTab === "sample"
      ? "Issued To Employee"
      : subTab === "stock_transfer"
        ? "Target Warehouse"
        : subTab === "purchase_return"
          ? "Supplier"
          : "Customer";

  const orderNoHeader = subTab === "purchase_return" ? "Return No" : "Order No";

  // Columns
  const salesOrderColumns = useMemo(() => {
    return [

      {
        key: "dispatch_number",
        header: "Dispatch No",
        sortable: true,
        filterable: true,
        filterType: "dropdown",
        filterOptions: dispatchNoOptions,
        width: "150px",
        truncate: true,
        tooltipText: (_: unknown, row: DispatchRecord) =>
          String(row.dispatch_no || row.dispatchNumber || row.dispatch_number || "").trim() || null,
        render: (_: unknown, row: DispatchRecord) => {
          const value = String(
            row.dispatch_no || row.dispatchNumber || row.dispatch_number || "",
          ).trim();
          return (
            <Link
              href={`/warehouse/dispatch/view/${row.id}`}
              className="font-mono text-xs font-semibold text-brand-700 hover:underline"
              title={value || undefined}
            >
              {value || "—"}
            </Link>
          );
        },
      },
      {
        key: "source_document_no",
        header: orderNoHeader,
        sortable: true,
        filterable: true,
        filterType: "dropdown",
        filterOptions: sourceDocOptions,
        width: "170px",
        truncate: true,
        tooltipText: (_: unknown, row: DispatchRecord) => {
          const value = String(
            row.source_document_no ||
              row.salesOrderNumber ||
              (row.packing_done as any)?.packing_done_no ||
              "",
          ).trim();
          return value || null;
        },
        render: (_: unknown, row: DispatchRecord) => {
          const value = String(
            row.source_document_no ||
              row.salesOrderNumber ||
              (row.packing_done as any)?.packing_done_no ||
              "",
          ).trim();
          return (
            <span className="font-mono text-xs font-semibold text-foreground" title={value || undefined}>
              {value || "—"}
            </span>
          );
        },
      },
      {
        key: "customer.customer_name",
        header: partyHeader,
        sortable: true,
        filterable: true,
        filterType: "dropdown",
        filterOptions: customerOptions,
        width: "160px",
        truncate: true,
        tooltipText: (_: unknown, row: DispatchRecord) => {
          const label = resolveDispatchPartyLabel(row, subTab);
          return label || null;
        },
        render: (_: unknown, row: DispatchRecord) => {
          const type = resolveWarehouseOrderType({
            sourceDocumentType: row.sourceDocumentType,
            source_type: row.source_type,
            salesOrderNo: row.salesOrderNumber,
            source_document_no: row.source_document_no,
          });
          const label = resolveDispatchPartyLabel(row, subTab) || "Unknown";
          return (
            <div className="min-w-0">
              <span className="text-xs font-bold text-foreground block truncate" title={String(label)}>
                {label}
              </span>
              {type === "purchase_return" && row.supplierCode && (
                <span className="text-[11px] text-muted-foreground font-mono">{row.supplierCode}</span>
              )}
            </div>
          );
        },
      },
      {
        key: "source_warehouse_name",
        header: "Source Warehouse",
        sortable: true,
        filterable: true,
        filterType: "dropdown",
        filterOptions: sourceWarehouseOptions,
        ...warehouseColumnLayout,
        tooltipText: (_: unknown, row: DispatchRecord) => {
          const value = resolveDispatchSourceWarehouseLabel(row);
          return value || null;
        },
        render: (_: unknown, row: DispatchRecord) => {
          const value = resolveDispatchSourceWarehouseLabel(row);
          return (
            <span className="text-xs text-foreground font-medium" title={value || undefined}>
              {value || "—"}
            </span>
          );
        },
      },
      {
        key: "orderAmount",
        header: "Amount",
        sortable: true,
        align: "right",
        width: "130px",
        truncate: false,
        render: (_: unknown, row: DispatchRecord) => {
          const type = resolveWarehouseOrderType({
            sourceDocumentType: row.sourceDocumentType,
            source_type: row.source_type,
            salesOrderNo: row.salesOrderNumber,
            source_document_no: row.source_document_no,
          });
          const amount =
            row.orderAmount != null
              ? Number(row.orderAmount)
              : row.order_amount != null
                ? Number(row.order_amount)
                : undefined;
          return (
            <span className="font-mono text-xs tabular-nums">
              {formatWarehouseOrderAmount(type, amount)}
            </span>
          );
        },
      },
      {
        key: "vehicleNumber",
        header: "Vehicle No",
        sortable: true,
        filterable: true,
        filterType: "dropdown",
        filterOptions: vehicleOptions,
        width: "120px",
        render: (_: unknown, row: DispatchRecord) => <span className="font-mono text-xs">{(row.vehicleNumber || row.vehicle_number || "—") as string}</span>,
      },
      { 
        key: "driverName", 
        header: "Driver / Transporter", 
        sortable: true, 
        filterable: true, 
        filterType: "dropdown",
        filterOptions: driverOptions,
        render: (_: unknown, row: DispatchRecord) => <span className="text-xs text-muted-foreground">{(row.driverName || row.transporter || "—") as string}</span>
      },
      {
        key: "dispatch_date",
        header: "Dispatch Date",
        sortable: true,
        filterable: true,
        filterType: "date",
        width: "135px",
        render: (_: unknown, row: DispatchRecord) => {
          const dateStr = row.dispatch_date || row.dispatchDate;
          if (!dateStr) return <span className="text-xs">—</span>;
          const date = new Date(dateStr);
          const formatted = date.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric"
          });
          return <span className="text-xs">{formatted}</span>;
        }
      },
      {
        key: "status",
        header: "Status",
        sortable: true,
        filterable: true,
        filterType: "dropdown",
        filterOptions: statusOptions,
        width: "155px",
        render: (_: unknown, row: DispatchRecord) => {
          const type = resolveWarehouseOrderType({
            sourceDocumentType: row.sourceDocumentType,
            source_type: row.source_type,
            salesOrderNo: row.salesOrderNumber,
            source_document_no: row.source_document_no,
          });
          const rawStatus = row.dispatch_status || row.status || row.deliveryStatus;
          const label = formatDispatchStatusLabel(type, rawStatus);
          const cfg = DELIVERY_STATUS_BADGE_CONFIG[label] || {
            bg: "bg-slate-100 text-slate-600 border-slate-200",
            label,
          };
          return (
            <span
              className={`inline-flex items-center text-[11px] px-2.5 py-0.5 rounded-full font-medium border ${cfg.bg}`}
            >
              {cfg.label}
            </span>
          );
        },
      },
    ] as ColumnConfig<DispatchRecord>[];
  }, [subTab, partyHeader, orderNoHeader, dispatchNoOptions, sourceDocOptions, customerOptions, sourceWarehouseOptions, vehicleOptions, driverOptions, statusOptions]);

  const columns = salesOrderColumns;

  // Actions
  const actions: ActionItemConfig<DispatchRecord>[] = [
    {
      label: "View",
      action: "view",
      icon: Eye,
      onClick: (row) => router.push(`/warehouse/dispatch/view/${row.id}`),
    },
    {
      label: "Edit",
      action: "edit",
      icon: Pencil,
      onClick: (row) => router.push(`/warehouse/dispatch/edit/${row.id}`),
      hide: (row) => row.status === "DELIVERED" || row.status === "CLOSED" || row.status === "CANCELLED",
    },
    {
      label: "Revert",
      action: "revert",
      icon: RotateCcw,
      onClick: (row) => setRevertTarget(row),
      hide: (row) => row.status === "DELIVERED" || row.status === "CLOSED" || row.status === "CANCELLED",
    },
    {
      label: "Download Challan",
      action: "challan",
      icon: FileText,
      children: [
        {
          label: "With Goods Value",
          action: "challan_with_value",
          icon: FileText,
          onClick: async (row) => {
            try {
              await openChallanForRow(row, true);
            } catch (err) {
              console.error(err);
              setToast({
                msg: err instanceof Error ? err.message : "Failed to open Delivery Challan.",
                type: "error",
              });
            }
          },
        },
        {
          label: "Without Goods Value",
          action: "challan_wo_value",
          icon: FileText,
          onClick: async (row) => {
            try {
              await openChallanForRow(row, false);
            } catch (err) {
              console.error(err);
              setToast({
                msg: err instanceof Error ? err.message : "Failed to open Delivery Challan.",
                type: "error",
              });
            }
          },
        },
      ],
    },
    {
      label: "Send Email",
      action: "send_challan_email",
      icon: Mail,
      onClick: (row) => {
        setSendEmailDispatchId(row.id);
        setSendEmailOpen(true);
      },
      hide: (row) => row.status === "CANCELLED",
    },
    {
      label: "Download Stock Transfer",
      action: "stock_transfer_pdf",
      icon: FileText,
      onClick: async (row) => {
        try {
          const detail = await getDispatchById(row.id);
          const source = detail || row;
          let stockTransfer: Record<string, unknown> | null =
            (source.stock_transfer as Record<string, unknown>) || null;
          const sourceId = source.source_id || source.sourceId;
          if (!stockTransfer && sourceId) {
            try {
              const stRes = await axiosInstance.get(
                API_ENDPOINTS.SALES.STOCK_TRANSFER.DETAILS(String(sourceId)),
              );
              stockTransfer = (stRes.data?.data || null) as Record<string, unknown> | null;
            } catch {
              stockTransfer = null;
            }
          }
          let allocatedInvoiceNo: string | null = null;
          try {
            const allocated = await allocateStockTransferInvoiceNumber(String(row.id));
            allocatedInvoiceNo = allocated || null;
          } catch {
            allocatedInvoiceNo = null;
          }
          await openEditableStockTransferPreview(
            mapDispatchToStockTransfer(source, stockTransfer, allocatedInvoiceNo),
          );
        } catch (err) {
          console.error(err);
        }
      },
      // Hidden for now — restore previous visibility logic when re-enabling
      hide: () => true,
    },
    {
      label: "Sample Issue Note",
      action: "sample_issue_note",
      icon: FileText,
      onClick: (row) => {
        const docNo = row.source_document_no || row.salesOrderNumber;
        const order = getSampleOrderByDocumentNo(docNo);
        if (order) downloadProformaInvoice(order);
      },
      // Hidden for now — restore previous visibility logic when re-enabling
      hide: () => true,
    },
    {
      label: "Delivery Done",
      action: "delivery_done",
      icon: CheckCircle2,
      onClick: (row) => {
        setDeliveryTarget(row);
      },
      // Replaced by Upload POD (file + date → Delivered). Keep hidden.
      hide: () => true,
    },
    {
      label: "Upload POD",
      action: "upload_pod",
      icon: Upload,
      onClick: (row) => {
        setUploadFile(null);
        setUploadPodDate(new Date().toISOString().slice(0, 10));
        setUploadTarget({ row, kind: "pod" });
      },
      // After Sales Invoice generated (Normal Sales / invoiced Stock Transfer).
      hide: (row) => {
        const status = String(row.status || "").trim().toUpperCase();
        if (status === "CANCELLED") return true;
        return !(
          status === "INVOICE_GENERATED" ||
          status === "DELIVERED" ||
          status === "CLOSED"
        );
      },
      // Once POD is saved, do not allow another upload.
      disabled: (row) =>
        Boolean(
          String(
            (row as { pod_attachment_url?: string | null }).pod_attachment_url ||
              "",
          ).trim(),
        ),
    },
    {
      label: "Upload LR Receipt",
      action: "upload_lr_receipt",
      icon: Upload,
      onClick: (row) => {
        setUploadFile(null);
        setUploadPodDate("");
        setUploadTarget({ row, kind: "lr_receipt" });
      },
      hide: (row) => {
        const status = String(row.status || "").trim().toUpperCase();
        if (status === "CANCELLED") return true;
        return !(
          status === "INVOICE_GENERATED" ||
          status === "DELIVERED" ||
          status === "CLOSED"
        );
      },
      // Once LR receipt is saved, do not allow another upload.
      disabled: (row) =>
        Boolean(
          String(
            (row as { lr_receipt_attachment_url?: string | null })
              .lr_receipt_attachment_url || "",
          ).trim(),
        ),
    },
  ];

  const handleRevertConfirm = async () => {
    if (!revertTarget) return;
    try {
      await revertDispatch(revertTarget.id);
      await invalidatePurchaseOrderModuleListingQueries(queryClient);
      fetchData();
    } catch (error) {
      console.error(error);
    } finally {
      setRevertTarget(null);
    }
  };

  const handleDeliveryConfirm = async () => {
    if (!deliveryTarget) return;
    try {
      await updateDispatchStatus(deliveryTarget.id, "DELIVERED");
      fetchData();
    } catch (error) {
      console.error(error);
    } finally {
      setDeliveryTarget(null);
    }
  };

  const handleUploadConfirm = async () => {
    if (!uploadTarget || !uploadFile || uploadBusy) return;
    if (uploadTarget.kind === "pod" && !uploadPodDate.trim()) {
      setToast({
        msg: "POD date is required together with the POD file.",
        type: "error",
      });
      return;
    }
    setUploadBusy(true);
    try {
      if (uploadTarget.kind === "pod") {
        const result = await uploadDispatchPod(
          uploadTarget.row.id,
          uploadFile,
          uploadPodDate.trim(),
        );
        const markedDelivered =
          String(result.status || "").trim().toUpperCase() === "DELIVERED";
        setToast({
          msg: markedDelivered
            ? "POD saved. Status set to Delivered."
            : "POD saved.",
          type: "success",
        });
      } else {
        await uploadDispatchLrReceipt(uploadTarget.row.id, uploadFile);
        setToast({ msg: "LR receipt saved.", type: "success" });
      }
      setUploadTarget(null);
      setUploadFile(null);
      setUploadPodDate("");
      fetchData();
    } catch (error) {
      console.error(error);
      setToast({
        msg:
          error instanceof Error
            ? error.message
            : "Failed to save attachment.",
        type: "error",
      });
    } finally {
      setUploadBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Tabs
        value={subTab}
        onValueChange={(val: string) => {
          const next = parseDispatchSourceTab(val);
          if (!next) return;
          setActiveSubTab(next);
          // Clear immediately so the previous tab's rows never flash under the new tab
          // while the reset effect / fetch run.
          setData([]);
          setTotalRecords(0);
          setLoading(true);
          const params = new URLSearchParams(searchParams?.toString() || "");
          params.set("tab", next);
          router.replace(`?${params.toString()}`, { scroll: false });
        }}
        className="w-full"
      >
        <TabsList>
          <TabsTrigger value="sales_order" className="text-xs">Normal Sales</TabsTrigger>
          <TabsTrigger value="sample" className="text-xs">Sample</TabsTrigger>
          <TabsTrigger value="stock_transfer" className="text-xs">Stock Transfer</TabsTrigger>
          <TabsTrigger value="purchase_return" className="text-xs">Purchase Return</TabsTrigger>
        </TabsList>
      </Tabs>

      <MasterListing<DispatchRecord>
        key={subTab}
        columns={columns}
        data={data}
        loading={loading}
        totalRecords={totalRecords}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        onSortChange={handleSortChange}
        onFilterChange={handleFilterChange}
        actions={actions}
        onAdd={() => {
          const sourceType = resolveDispatchApiSourceType(subTab);
          const params = new URLSearchParams();
          params.set("sourceType", sourceType);
          router.push(`/warehouse/dispatch/create?${params.toString()}`);
        }}
        emptyMessage="dispatch records"
        searchPlaceholder="Search dispatches..."
        onOpenFilter={handleOpenFilter}
        currentFilters={filters}
        currentSort={sort}
        onExport={() => void handleExport()}
      />

      <SampleShipToBeforeChallanModal
        open={Boolean(sampleShipToModal)}
        sampleOrderId={sampleShipToModal?.sampleOrderId ?? null}
        withGoodsValue={sampleShipToModal?.withGoodsValue ?? true}
        onClose={() => setSampleShipToModal(null)}
        onContinue={(withGoodsValue) => {
          const dispatchId = sampleShipToModal?.dispatchId;
          if (!dispatchId) return;
          void openDeliveryChallanPreviewForDispatch(dispatchId, { withGoodsValue }).catch(
            (err) => {
              console.error(err);
              setToast({
                msg: err instanceof Error ? err.message : "Failed to open Delivery Challan.",
                type: "error",
              });
            },
          );
        }}
      />
      <SendChallanEmailModal
        open={sendEmailOpen}
        dispatchId={sendEmailDispatchId}
        onOpenChange={(open) => {
          setSendEmailOpen(open);
          if (!open) setSendEmailDispatchId(null);
        }}
        onSent={(result) => {
          setToast({
            msg: `Delivery Challan email sent to ${result.to}.`,
            type: "success",
          });
        }}
      />

      {toast && <Toast toast={toast} onDismiss={() => setToast(null)} />}

      {/* ── REVERT CONFIRMATION DIALOG ── */}
      <Dialog open={!!revertTarget} onOpenChange={() => setRevertTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center">
                <RotateCcw className="w-4 h-4 text-amber-500" />
              </div>
              Revert Dispatch?
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to revert{" "}
            <span className="font-semibold text-foreground">{revertTarget?.dispatchNumber}</span>{" "}
            back to Packing? This action cannot be undone.
          </p>
          <DialogFooter className="flex gap-2 justify-end pt-2">
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setRevertTarget(null)}>
              Cancel
            </Button>
            <Button size="sm" className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white" onClick={handleRevertConfirm}>
              Confirm Revert
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── DELIVERY DONE DIALOG ── */}
      <Dialog open={!!deliveryTarget} onOpenChange={() => setDeliveryTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              Mark as Delivered
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to mark{" "}
            <span className="font-semibold text-foreground">{deliveryTarget?.dispatchNumber}</span>{" "}
            as delivered?
          </p>
          {/* TODO: re-enable when delivery confirmation details are stored
          <p className="text-xs text-muted-foreground">
            Mark{" "}
            <span className="font-semibold text-foreground">{deliveryTarget?.dispatchNumber}</span>{" "}
            as delivered. Please fill in the delivery confirmation details.
          </p>
          <div className="space-y-3 py-1">
            <div>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider mb-1.5">Delivery Date *</p>
              <Input
                type="date"
                value={deliveryForm.deliveryDate}
                onChange={e => setDeliveryForm(f => ({ ...f, deliveryDate: e.target.value }))}
                className="h-8 text-xs"
              />
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider mb-1.5">Receiver Name *</p>
              <Input
                value={deliveryForm.receiverName}
                onChange={e => setDeliveryForm(f => ({ ...f, receiverName: e.target.value }))}
                className="h-8 text-xs"
                placeholder="Enter receiver name"
              />
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider mb-1.5">Remarks</p>
              <textarea
                value={deliveryForm.remarks}
                onChange={e => setDeliveryForm(f => ({ ...f, remarks: e.target.value }))}
                className="w-full h-20 text-xs border border-input rounded-md px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-brand-500"
                placeholder="Optional remarks..."
              />
            </div>
          </div>
          */}
          <DialogFooter className="flex gap-2 justify-end pt-2">
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setDeliveryTarget(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
              onClick={handleDeliveryConfirm}
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Delivery
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── UPLOAD POD / LR RECEIPT (saved only on Save) ── */}
      <Dialog
        open={!!uploadTarget}
        onOpenChange={(open) => {
          if (!open && !uploadBusy) {
            setUploadTarget(null);
            setUploadFile(null);
            setUploadPodDate("");
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <div className="w-8 h-8 rounded-lg bg-brand-50 border border-brand-100 flex items-center justify-center">
                <Upload className="w-4 h-4 text-brand-600" />
              </div>
              {uploadTarget?.kind === "pod" ? "Upload POD" : "Upload LR Receipt"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Select details for{" "}
            <span className="font-semibold text-foreground">
              {uploadTarget?.row?.dispatchNumber ||
                (uploadTarget?.row as { dispatch_number?: string } | undefined)
                  ?.dispatch_number}
            </span>
            . Nothing is saved until you click Save.
            {uploadTarget?.kind === "pod"
              ? " Both POD file and POD date are required; status becomes Delivered on save."
              : null}
          </p>
          <div className="space-y-3 pt-1">
            <div>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider mb-1.5">
                {uploadTarget?.kind === "pod" ? "POD File *" : "LR Receipt File *"}
              </p>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.doc,.docx,.xls,.xlsx,image/*,application/pdf"
                className="block w-full text-xs file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-brand-700 hover:file:bg-brand-100"
                disabled={uploadBusy}
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setUploadFile(file);
                }}
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Accepted: PDF, image, Word, or Excel. Preview opens in-app with
                Download available.
              </p>
              {uploadFile ? (
                <p className="mt-1 text-[11px] text-muted-foreground truncate">
                  Selected: {uploadFile.name}
                </p>
              ) : null}
            </div>
            {uploadTarget?.kind === "pod" ? (
              <div>
                <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider mb-1.5">
                  POD Date *
                </p>
                <Input
                  type="date"
                  value={uploadPodDate}
                  onChange={(e) => setUploadPodDate(e.target.value)}
                  className="h-8 text-xs"
                  disabled={uploadBusy}
                />
              </div>
            ) : null}
          </div>
          <DialogFooter className="flex gap-2 justify-end pt-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              disabled={uploadBusy}
              onClick={() => {
                setUploadTarget(null);
                setUploadFile(null);
                setUploadPodDate("");
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs gap-1"
              disabled={
                !uploadFile ||
                uploadBusy ||
                (uploadTarget?.kind === "pod" && !uploadPodDate.trim())
              }
              onClick={() => void handleUploadConfirm()}
            >
              <Upload className="w-3.5 h-3.5" />
              {uploadBusy ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
