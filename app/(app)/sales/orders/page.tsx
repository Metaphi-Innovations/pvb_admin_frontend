"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  Download,
  MoreVertical,
  ChevronDown,
  ChevronsUpDown,
  Eye,
  Edit,
  Trash2,
  CheckCircle2,
  TrendingUp,
  ShoppingBag,
  Split,
  Package,
  XCircle,
  FileText,
  Mail,
  Scissors,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ListingContainer } from "@/components/layout/ListingContainer";
import { MasterListing } from "@/components/listing/MasterListing";
import type { ColumnConfig, FilterState, SortState } from "@/components/listing/types";
import CancelOrderDialog from "./components/CancelOrderDialog";
import ShortCloseSOModal from "./components/ShortCloseSOModal";
import { SendSOEmailModal } from "./components/SendSOEmailModal";
import { SalesReturnTab } from "./components/SalesReturnTab";
import { getSalesReturnRecords } from "./sales-return-data";
import {
  openPackingListPdfById,
} from "./pl-pdf/packingListPdfGenerator";
import { PackingListDownloadDialog, type PackingListDownloadOption } from "@/app/(app)/sales/shared/PackingListDownloadDialog";
import {
  type SalesOrder,
  type OrderStatus,
  formatOrderStatus,
  formatFulfillmentStatus,
  canEditOrder,
  canSplitOrder,
  canCancelOrder,
  canShortCloseOrder,
  canGeneratePackingList,
  canDownloadPackingList,
  hydrateOrderLineItems,
  FULFILLMENT_STATUS_OPTIONS,
} from "./orders-data";
import { useSalesOrders, useCancelSalesOrder, useSalesOrderFilterOptions } from "@/hooks/sales/use-sales-orders";
import { SalesOrderService } from "@/services/sales-order.service";
import { getErrorMessage } from "@/lib/masters/master-query-errors";
import {
  parseSoListTabParam,
  useSoListingState,
  type SoListTabId,
  type SoListingState,
  type SoModuleTabId,
} from "./so-listing-state-context";

const STATUS_CFG: Record<string, { bg: string; text: string; dot: string }> = {
  draft: { bg: "bg-slate-100", text: "text-slate-600", dot: "bg-slate-400" },
  pending_approval: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-400" },
  approved: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  rejected: { bg: "bg-red-50", text: "text-red-700", dot: "bg-red-400" },
  confirmed: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
  cancelled: { bg: "bg-red-50", text: "text-red-700", dot: "bg-red-400" },
  pending: { bg: "bg-slate-100", text: "text-slate-600", dot: "bg-slate-400" },
  ready_for_packing: { bg: "bg-cyan-50", text: "text-cyan-700", dot: "bg-cyan-500" },
  partially_packed: { bg: "bg-sky-50", text: "text-sky-700", dot: "bg-sky-500" },
  fully_packed: { bg: "bg-sky-50", text: "text-sky-800", dot: "bg-sky-600" },
  partially_dispatched: { bg: "bg-violet-50", text: "text-violet-700", dot: "bg-violet-500" },
  fully_dispatched: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-400" },
  short_closed: { bg: "bg-purple-50", text: "text-purple-700", dot: "bg-purple-500" },
};

const STATUS_OPTIONS = [
  { label: "Draft", value: "DRAFT" },
  { label: "Pending Approval", value: "PENDING_APPROVAL" },
  { label: "Approved", value: "APPROVED" },
  { label: "Rejected", value: "REJECTED" },
  { label: "Cancelled", value: "CANCELLED" },
];

type OrderListTab = SoModuleTabId;

function StatusPill({ status }: { status: string }) {
  const key = status.toLowerCase().replace(/\s+/g, "_");
  const cfg = STATUS_CFG[key] ?? STATUS_CFG.draft;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full font-medium", cfg.bg, cfg.text)}>
      <span className={cn("w-1.5 h-1.5 rounded-full", cfg.dot)} />
      {formatOrderStatus(status as OrderStatus)}
    </span>
  );
}

function FulfillmentPill({ status }: { status?: string | null }) {
  const label = formatFulfillmentStatus(status);
  const key = label.toLowerCase().replace(/\s+/g, "_");
  const cfg = STATUS_CFG[key] ?? STATUS_CFG.pending;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full font-medium", cfg.bg, cfg.text)}>
      <span className={cn("w-1.5 h-1.5 rounded-full", cfg.dot)} />
      {label}
    </span>
  );
}

export default function SalesOrdersPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    activeTab,
    setActiveTab,
    soListingByTab,
    setSoListingByTab,
    returnListing,
    setReturnListing,
  } = useSoListingState();
  const lastSoTabKeyRef = useRef<SoListTabId>("all");
  const isSoTab = activeTab !== "sales_return";
  if (isSoTab) {
    lastSoTabKeyRef.current = activeTab;
  }
  const soTabKey: SoListTabId = isSoTab ? activeTab : lastSoTabKeyRef.current;
  const { filters, sort, page, pageSize } = soListingByTab[soTabKey];

  const updateSoListing = (
    key: SoListTabId,
    updater: (prev: SoListingState) => SoListingState,
  ) => {
    setSoListingByTab((prev) => ({
      ...prev,
      [key]: updater(prev[key]),
    }));
  };

  const setFilters = (next: FilterState) => {
    updateSoListing(soTabKey, (prev) => ({ ...prev, filters: next, page: 1 }));
  };
  const setSort = (next: SortState) => {
    updateSoListing(soTabKey, (prev) => ({ ...prev, sort: next, page: 1 }));
  };
  const setPage = (next: number) => {
    updateSoListing(soTabKey, (prev) => ({ ...prev, page: next }));
  };
  const setPageSize = (next: number) => {
    updateSoListing(soTabKey, (prev) => ({ ...prev, pageSize: next, page: 1 }));
  };

  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);
  const [plDownloadOpen, setPlDownloadOpen] = useState(false);
  const [plDownloadOptions, setPlDownloadOptions] = useState<PackingListDownloadOption[]>([]);
  const [salesReturnCount, setSalesReturnCount] = useState(0);
  const [cancelOrder, setCancelOrder] = useState<SalesOrder | null>(null);
  const [shortCloseOrder, setShortCloseOrder] = useState<SalesOrder | null>(null);
  const [shortCloseLoadingId, setShortCloseLoadingId] = useState<string | null>(null);
  const [downloadingSoId, setDownloadingSoId] = useState<string | null>(null);
  const [sendEmailSoId, setSendEmailSoId] = useState<string | null>(null);

  const { data: customerFilterRaw } = useSalesOrderFilterOptions("customer__customer_name", soTabKey);
  const { data: soNumberFilterRaw } = useSalesOrderFilterOptions("so_number", soTabKey);
  const { data: statusFilterRaw } = useSalesOrderFilterOptions("status", soTabKey);

  const customerOptions = useMemo(() => {
    return (customerFilterRaw || []).map((item: any) => ({
      label: item.customer__customer_name,
      value: item.customer__customer_name,
    }));
  }, [customerFilterRaw]);

  const soNumberOptions = useMemo(() => {
    return (soNumberFilterRaw || []).map((item: any) => ({
      label: item.so_number,
      value: item.so_number,
    }));
  }, [soNumberFilterRaw]);

  const statusOptions = useMemo(() => {
    if (!statusFilterRaw || statusFilterRaw.length === 0) return STATUS_OPTIONS;
    const allowed = new Set(STATUS_OPTIONS.map((o) => o.value.toUpperCase()));
    return statusFilterRaw
      .filter((item: any) => allowed.has(String(item.status || "").toUpperCase()))
      .map((item: any) => ({
        label: formatOrderStatus(item.status as OrderStatus) || item.status,
        value: item.status,
      }));
  }, [statusFilterRaw]);

  useEffect(() => {
    setSalesReturnCount(getSalesReturnRecords().length);
  }, []);

  useEffect(() => {
    const parsed = parseSoListTabParam(searchParams.get("tab"));
    if (parsed) {
      setActiveTab(parsed);
    }
    // No ?tab= (e.g. back from SO view): keep module-scoped activeTab as-is.
    const toastType = searchParams.get("toast");
    if (toastType === "approved") setToast({ msg: "Sales order approved successfully.", type: "success" });
    if (toastType === "rejected") setToast({ msg: "Sales order rejected successfully.", type: "success" });
  }, [searchParams, setActiveTab]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Construct ordering query param
  const ordering = useMemo(() => {
    if (!sort.key || sort.direction === "none") return undefined;
    const fieldMap: Record<string, string> = {
      soNumber: "so_number",
      customerName: "customer__customer_name",
      items: "items",
      status: "status",
      fulfillmentStatus: "fulfillment_status",
      orderDate: "order_date",
      totalAmount: "grand_total",
    };
    const backendKey = fieldMap[sort.key] || sort.key;
    return sort.direction === "desc" ? `-${backendKey}` : backendKey;
  }, [sort]);

  // Construct filters payload (multi-select → string | string[] for dynamicFilter `in`)
  const apiFilters = useMemo(() => {
    const backendFilters: Record<string, any> = {};
    if (soTabKey !== "all") {
      backendFilters.status = soTabKey.toUpperCase();
    }

    const asList = (value: unknown): string[] => {
      if (value == null || value === "") return [];
      if (Array.isArray(value)) return value.map(String).map((v) => v.trim()).filter(Boolean);
      if (typeof value === "object") return [];
      const s = String(value).trim();
      return s ? [s] : [];
    };
    const asApi = (value: unknown): string | string[] | undefined => {
      const list = asList(value);
      if (list.length === 0) return undefined;
      return list.length === 1 ? list[0] : list;
    };

    const soNumber = asApi(filters.soNumber);
    if (soNumber !== undefined) backendFilters.so_number = soNumber;

    const statusList = asList(filters.status).map((s) => s.toUpperCase());
    if (statusList.length > 0) {
      backendFilters.status = statusList.length === 1 ? statusList[0] : statusList;
    }

    const fulfillment = asApi(filters.fulfillmentStatus);
    if (fulfillment !== undefined) backendFilters.fulfillment_status = fulfillment;

    const customerName = asApi(filters.customerName);
    if (customerName !== undefined) {
      backendFilters.customer = { customer_name: customerName };
    }

    if (filters.orderDate && typeof filters.orderDate === "object" && !Array.isArray(filters.orderDate)) {
      const range = filters.orderDate as { fromDate?: string; toDate?: string };
      if (range.fromDate || range.toDate) {
        backendFilters.range = {
          order_date: {
            from: range.fromDate || undefined,
            to: range.toDate || undefined,
          }
        };
      }
    }

    return backendFilters;
  }, [soTabKey, filters]);

  // Pending export ignores tab/column status (always APPROVED server-side) but
  // must still respect SO #, customer, fulfillment, date range, and search.
  const pendingApiFilters = useMemo(() => {
    const { status: _status, ...rest } = apiFilters;
    return rest;
  }, [apiFilters]);

  const searchVal = (filters.search as string) || "";

  const pendingExportParamsRef = useRef({
    search: searchVal,
    ordering,
    apiFilters: pendingApiFilters,
  });
  pendingExportParamsRef.current = {
    search: searchVal,
    ordering,
    apiFilters: pendingApiFilters,
  };

  // Call the useSalesOrders Query hook
  const { data: salesOrdersData, isLoading, refetch } = useSalesOrders({
    page,
    pageSize,
    search: searchVal,
    ordering,
    apiFilters,
  });

  const orders = salesOrdersData?.items ?? [];
  const totalRecords = salesOrdersData?.total ?? 0;

  // Auxiliary queries to fetch counts for all other tabs
  const { data: allCountData } = useSalesOrders({
    page: 1,
    pageSize: 1,
    search: searchVal,
    apiFilters: {},
  });
  const { data: draftCountData } = useSalesOrders({
    page: 1,
    pageSize: 1,
    search: searchVal,
    apiFilters: { status: "DRAFT" },
  });
  const { data: approvalCountData } = useSalesOrders({
    page: 1,
    pageSize: 1,
    search: searchVal,
    apiFilters: { status: "PENDING_APPROVAL" },
  });
  const { data: rejectedCountData } = useSalesOrders({
    page: 1,
    pageSize: 1,
    search: searchVal,
    apiFilters: { status: "REJECTED" },
  });

  // KPI cards must use full-dataset totals, not the current page rows.
  const { data: approvedCountData } = useSalesOrders({
    page: 1,
    pageSize: 1,
    search: searchVal,
    apiFilters: { status: "APPROVED" },
  });
  const { data: partiallyDispatchedCountData } = useSalesOrders({
    page: 1,
    pageSize: 1,
    search: searchVal,
    apiFilters: { fulfillment_status: "Partially Dispatched" },
  });
  const { data: fullyDispatchedCountData } = useSalesOrders({
    page: 1,
    pageSize: 1,
    search: searchVal,
    apiFilters: { fulfillment_status: "Fully Dispatched" },
  });

  const allCount = allCountData?.total ?? 0;
  const draftCount = draftCountData?.total ?? 0;
  const approvalCount = approvalCountData?.total ?? 0;
  const rejectedCount = rejectedCountData?.total ?? 0;
  const approvedCount = approvedCountData?.total ?? 0;
  const partiallyDispatchedCount = partiallyDispatchedCountData?.total ?? 0;
  const fullyDispatchedCount = fullyDispatchedCountData?.total ?? 0;

  const cancelMutation = useCancelSalesOrder();

  const handleCancelSuccess = () => {
    refetch();
    setCancelOrder(null);
    setToast({ msg: "Sales order cancelled successfully.", type: "success" });
  };

  const openShortClose = async (orderId: string) => {
    setShortCloseLoadingId(orderId);
    try {
      // Load full order details for the modal (list rows may omit line items).
      const detail = await SalesOrderService.getById(orderId);
      setShortCloseOrder(detail);
    } catch (e) {
      console.error("Failed to open short close:", e);
      setToast({
        msg: getErrorMessage(e, "Failed to open Short Close."),
        type: "error",
      });
    } finally {
      setShortCloseLoadingId(null);
    }
  };

  const handleTabChange = (tab: string) => {
    setActiveTab(tab as OrderListTab);
    router.replace(`/sales/orders?tab=${tab}`, { scroll: false });
  };

  const isApprovalTab = activeTab === "pending_approval";

  const columns: ColumnConfig<SalesOrder>[] = [
    {
      key: "soNumber",
      header: "SO Number",
      sortable: true,
      filterable: true,
      filterType: "dropdown",
      filterOptions: soNumberOptions,
      render: (val, row) => (
        <div>
          <span className="font-mono text-xs font-semibold text-brand-700">{row.soNumber}</span>
          {row.parentOrderNumber && (
            <p className="text-[10px] text-muted-foreground mt-0.5">Split from {row.parentOrderNumber}</p>
          )}
        </div>
      )
    },
    {
      key: "customerName",
      header: "Customer",
      sortable: true,
      filterable: true,
      filterType: "dropdown",
      filterOptions: customerOptions,
      render: (val, row) => (
        <div>
          <p className="text-xs font-semibold text-foreground">{row.customerName}</p>
          <p className="text-[11px] text-muted-foreground">{row.customerCode}</p>
        </div>
      )
    },
    {
      key: "items",
      header: "Items",
      sortable: true,
      align: "center",
      render: (val, row) => (
        <span className="text-xs text-foreground">{row.items}</span>
      )
    },
    {
      key: "totalAmount",
      header: "Amount",
      sortable: true,
      render: (val, row) => (
        <span className="text-xs font-semibold text-foreground">₹{row.totalAmount.toLocaleString()}</span>
      )
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      filterable: activeTab === "all",
      filterType: "dropdown",
      filterOptions: statusOptions,
      render: (val, row) => (
        <div>
          <StatusPill status={row.status} />
        </div>
      )
    },
    {
      key: "fulfillmentStatus",
      header: "Fulfillment",
      sortable: true,
      filterable: activeTab === "all",
      filterType: "dropdown",
      filterOptions: FULFILLMENT_STATUS_OPTIONS,
      render: (_val, row) => (
        <div>
          <FulfillmentPill status={row.fulfillmentStatus} />
        </div>
      )
    },
    {
      key: "orderDate",
      header: "Order Date",
      sortable: true,
      filterable: true,
      filterType: "date",
      render: (val, row) => (
        <span className="text-xs text-muted-foreground">{row.orderDate}</span>
      )
    },
    {
      key: "actions",
      header: "",
      align: "right",
      sticky: true,
      render: (val, row) => {
        const hydrated = hydrateOrderLineItems(row);
        // Editable until packing list is generated (see canEditOrder).
        const editable = canEditOrder(hydrated);
        const splittable = canSplitOrder(hydrated);
        const cancellable = canCancelOrder(hydrated);
        const shortCloseable = canShortCloseOrder(hydrated);
        const packingAllowed = canGeneratePackingList(hydrated);
        const packingDownloadAllowed = canDownloadPackingList(hydrated);
        const statusUpper = String(hydrated.status || "").toUpperCase();
        const canSendEmail =
          statusUpper !== "DRAFT" && statusUpper !== "CANCELLED";
        const isDownloadingPdf = downloadingSoId === String(hydrated.id);

        return isApprovalTab ? (
          <button
            type="button"
            title="View"
            onClick={() => router.push(`/sales/orders/${row.id}?from=approval`)}
            className="p-1.5 hover:bg-muted rounded-md transition-colors"
          >
            <Eye className="w-4 h-4 text-muted-foreground" />
          </button>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="p-1.5 hover:bg-muted rounded-md transition-colors opacity-100 ">
                <MoreVertical className="w-4 h-4 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 z-[200]">
              <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase tracking-widest py-1">
                Actions
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <button
                type="button"
                onClick={() => router.push(`/sales/orders/${row.id}`)}
                className="flex items-center gap-2 w-full px-2 py-1.5 text-xs text-foreground hover:bg-muted/60 transition-colors rounded-sm"
              >
                <Eye className="w-3.5 h-3.5 mr-2" /> View
              </button>
              <button
                type="button"
                disabled={!editable}
                onClick={() => router.push(`/sales/orders/${row.id}/edit`)}
                className={cn(
                  "flex items-center gap-2 w-full px-2 py-1.5 text-xs transition-colors rounded-sm",
                  !editable ? "text-muted-foreground/50 cursor-not-allowed" : "text-foreground hover:bg-muted/60"
                )}
              >
                <Edit className="w-3.5 h-3.5 mr-2" /> Edit
              </button>
              <button
                type="button"
                disabled={!splittable}
                onClick={() => router.push(`/sales/orders/${row.id}/split`)}
                className={cn(
                  "flex items-center gap-2 w-full px-2 py-1.5 text-xs transition-colors rounded-sm",
                  !splittable ? "text-muted-foreground/50 cursor-not-allowed" : "text-foreground hover:bg-muted/60"
                )}
              >
                <Split className="w-3.5 h-3.5 mr-2" /> Split Order
              </button>
              <button
                type="button"
                disabled={!packingAllowed}
                onClick={() => router.push(`/sales/orders/${hydrated.id}/packing-list/new`)}
                className={cn(
                  "flex items-center gap-2 w-full px-2 py-1.5 text-xs transition-colors rounded-sm",
                  !packingAllowed ? "text-muted-foreground/50 cursor-not-allowed" : "text-foreground hover:bg-muted/60"
                )}
              >
                <Package className="w-3.5 h-3.5 mr-2" /> Generate Packing List
              </button>
              <button
                type="button"
                disabled={!packingDownloadAllowed}
                onClick={() => {
                  const opts: PackingListDownloadOption[] =
                    (hydrated.packingLists && hydrated.packingLists.length > 0
                      ? hydrated.packingLists
                      : hydrated.packingListId
                        ? [
                            {
                              packingListId: String(hydrated.packingListId),
                              packingNumber: hydrated.packingListNumber || String(hydrated.packingListId),
                            },
                          ]
                        : []);
                  if (opts.length === 1) {
                    void (async () => {
                      try {
                        await openPackingListPdfById(opts[0].packingListId);
                        setToast({ msg: "Packing List ready to download.", type: "success" });
                      } catch (e: unknown) {
                        const message =
                          e instanceof Error && e.message
                            ? e.message
                            : "Failed to download Packing List.";
                        setToast({ msg: message, type: "error" });
                      }
                    })();
                    return;
                  }
                  setPlDownloadOptions(opts);
                  setPlDownloadOpen(true);
                }}
                className={cn(
                  "flex items-center gap-2 w-full px-2 py-1.5 text-xs transition-colors rounded-sm",
                  !packingDownloadAllowed
                    ? "text-muted-foreground/50 cursor-not-allowed"
                    : "text-foreground hover:bg-muted/60"
                )}
              >
                <Download className="w-3.5 h-3.5 mr-2" /> Download Packing List
              </button>
              <DropdownMenuSeparator />
              <button
                type="button"
                disabled={isDownloadingPdf}
                onClick={() => {
                  void (async () => {
                    try {
                      setDownloadingSoId(String(hydrated.id));
                      await SalesOrderService.downloadPdfById(String(hydrated.id));
                      setToast({ msg: "Sales Order PDF ready to download.", type: "success" });
                    } catch (e: unknown) {
                      setToast({
                        msg: getErrorMessage(e, "Failed to download Sales Order PDF."),
                        type: "error",
                      });
                    } finally {
                      setDownloadingSoId(null);
                    }
                  })();
                }}
                className={cn(
                  "flex items-center gap-2 w-full px-2 py-1.5 text-xs transition-colors rounded-sm",
                  isDownloadingPdf
                    ? "text-muted-foreground/50 cursor-not-allowed"
                    : "text-foreground hover:bg-muted/60",
                )}
              >
                <FileText className="w-3.5 h-3.5 mr-2" />
                {isDownloadingPdf ? "Preparing PDF…" : "Download PDF"}
              </button>
              <button
                type="button"
                disabled={!canSendEmail}
                onClick={() => setSendEmailSoId(String(hydrated.id))}
                className={cn(
                  "flex items-center gap-2 w-full px-2 py-1.5 text-xs transition-colors rounded-sm",
                  !canSendEmail
                    ? "text-muted-foreground/50 cursor-not-allowed"
                    : "text-foreground hover:bg-muted/60",
                )}
              >
                <Mail className="w-3.5 h-3.5 mr-2" /> Send Email
              </button>
              <DropdownMenuSeparator />
              {shortCloseable && (
                <button
                  type="button"
                  disabled={shortCloseLoadingId === String(row.id)}
                  onClick={() => void openShortClose(String(row.id))}
                  className={cn(
                    "flex items-center gap-2 w-full px-2 py-1.5 text-xs transition-colors rounded-sm text-foreground hover:bg-muted/60",
                    shortCloseLoadingId === String(row.id) &&
                      "text-muted-foreground/50 cursor-not-allowed",
                  )}
                >
                  <Scissors className="w-3.5 h-3.5 mr-2" />
                  {shortCloseLoadingId === String(row.id) ? "Opening…" : "Short Close"}
                </button>
              )}
              <button
                type="button"
                disabled={!cancellable}
                onClick={() => setCancelOrder(hydrated)}
                className={cn(
                  "flex items-center gap-2 w-full px-2 py-1.5 text-xs transition-colors rounded-sm text-red-600 hover:bg-red-50",
                  !cancellable && "text-muted-foreground/50 cursor-not-allowed hover:bg-transparent"
                )}
              >
                <Trash2 className="w-3.5 h-3.5 mr-2" /> Cancel Order
              </button>
            </DropdownMenuContent>
          </DropdownMenu>
        );
      }
    }
  ];

  return (
    <ListingContainer
      title="Sales Orders"
      titleIcon={ShoppingBag}
      metrics={
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: "Total Orders", value: allCount, icon: ShoppingBag, accent: true },
            { label: "Approved", value: approvedCount, icon: CheckCircle2 },
            { label: "Partially Dispatched", value: partiallyDispatchedCount, icon: TrendingUp },
            { label: "Fully Dispatched", value: fullyDispatchedCount, icon: CheckCircle2 },
          ].map(({ label, value, icon: Icon, accent }) => (
            <div key={label} className="bg-white rounded-xl border border-border p-2 flex items-center gap-3">
              <div
                className={cn("w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0", accent ? "bg-brand-600" : "bg-muted")}
              >
                <Icon className={cn("w-4 h-4", accent ? "text-white" : "text-muted-foreground")} />
              </div>
              <div>
                <p className="text-base font-bold text-foreground leading-none">{value}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{label}</p>
              </div>
            </div>
          ))}
        </div>
      }
      tabs={[
        { value: "all", label: "Sales" },
        { value: "draft", label: "Draft" },
        { value: "pending_approval", label: "Approval" },
        { value: "rejected", label: "Rejected" },
        { value: "sales_return", label: "Sales Return" },
      ]}
      activeTab={activeTab}
      onTabChange={handleTabChange}
    >
      {activeTab === "sales_return" ? (
        <SalesReturnTab
          onCountChange={setSalesReturnCount}
          filters={returnListing.filters}
          onFiltersChange={(next) =>
            setReturnListing((prev) => ({ ...prev, filters: next, page: 1 }))
          }
          sort={returnListing.sort}
          onSortChange={(next) =>
            setReturnListing((prev) => ({ ...prev, sort: next, page: 1 }))
          }
          page={returnListing.page}
          onPageChange={(next) =>
            setReturnListing((prev) => ({ ...prev, page: next }))
          }
          pageSize={returnListing.pageSize}
          onPageSizeChange={(next) =>
            setReturnListing((prev) => ({
              ...prev,
              pageSize: next,
              page: 1,
            }))
          }
        />
      ) : (
        <div>
          <MasterListing<SalesOrder>
            columns={columns}
            data={orders}
            totalRecords={totalRecords}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            onSortChange={setSort}
            onFilterChange={setFilters}
            emptyMessage=""
            searchPlaceholder="Search orders, customers…"
            currentFilters={filters}
            currentSort={sort}
            onAdd={() => router.push("/sales/orders/add")}
            addLabel="New Order"
            loading={isLoading}
            exportMenuItems={[
              {
                label: "Export Sales Orders",
                onClick: async () => {
                  try {
                    await SalesOrderService.export({
                      search: searchVal,
                      ordering,
                      apiFilters,
                    });
                    setToast({
                      msg: "Sales orders export downloaded.",
                      type: "success",
                    });
                  } catch (e) {
                    console.error("Export error", e);
                    setToast({
                      msg: "Failed to export sales orders.",
                      type: "error",
                    });
                  }
                },
              },
              {
                label: "Export Pending Summary",
                onClick: async () => {
                  try {
                    const params = pendingExportParamsRef.current;
                    await SalesOrderService.exportPendingItems({
                      search: params.search,
                      ordering: params.ordering,
                      apiFilters: params.apiFilters,
                      view: "summary",
                    });
                    setToast({
                      msg: "Pending summary export downloaded.",
                      type: "success",
                    });
                  } catch (e) {
                    console.error("Export pending summary error", e);
                    setToast({
                      msg: "Failed to export pending summary.",
                      type: "error",
                    });
                  }
                },
              },
              {
                label: "Export Pending Detail",
                onClick: async () => {
                  try {
                    const params = pendingExportParamsRef.current;
                    await SalesOrderService.exportPendingItems({
                      search: params.search,
                      ordering: params.ordering,
                      apiFilters: params.apiFilters,
                      view: "detail",
                    });
                    setToast({
                      msg: "Pending detail export downloaded.",
                      type: "success",
                    });
                  } catch (e) {
                    console.error("Export pending detail error", e);
                    setToast({
                      msg: "Failed to export pending detail.",
                      type: "error",
                    });
                  }
                },
              },
            ]}
          />
        </div>
      )}

      {cancelOrder && (
        <CancelOrderDialog
          order={cancelOrder}
          open={!!cancelOrder}
          onClose={() => setCancelOrder(null)}
          onSuccess={handleCancelSuccess}
        />
      )}

      {shortCloseOrder && (
        <ShortCloseSOModal
          order={shortCloseOrder}
          open={!!shortCloseOrder}
          onClose={() => setShortCloseOrder(null)}
          onSuccess={() => {
            setShortCloseOrder(null);
            refetch();
            setToast({ msg: "Sales order short closed successfully.", type: "success" });
          }}
        />
      )}

      <PackingListDownloadDialog
        open={plDownloadOpen}
        onOpenChange={setPlDownloadOpen}
        options={plDownloadOptions}
        onDownload={async (opt) => {
          try {
            await openPackingListPdfById(opt.packingListId);
            setPlDownloadOpen(false);
            setToast({ msg: "Packing List ready to download.", type: "success" });
          } catch (e: unknown) {
            const message =
              e instanceof Error && e.message
                ? e.message
                : "Failed to download Packing List.";
            setToast({ msg: message, type: "error" });
          }
        }}
      />

      <SendSOEmailModal
        open={Boolean(sendEmailSoId)}
        onOpenChange={(open) => {
          if (!open) setSendEmailSoId(null);
        }}
        salesOrderId={sendEmailSoId}
        onSent={(result) => {
          setToast({
            msg: `Sales Order ${result.soNo} emailed to ${result.to}.`,
            type: "success",
          });
        }}
      />

      {toast && (
        <div
          className={cn(
            "fixed bottom-5 right-5 z-[100] flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl text-white text-sm font-medium",
            toast.type === "success" ? "bg-emerald-600" : "bg-red-600",
          )}
        >
          {toast.type === "success" ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
          {toast.msg}
        </div>
      )}
    </ListingContainer>
  );
}
