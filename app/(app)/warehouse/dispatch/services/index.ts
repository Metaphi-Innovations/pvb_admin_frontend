import { axiosInstance as api } from "@/api/axios";
import { API_ENDPOINTS } from "@/api/endpoints";
import type { FilterState } from "@/components/listing/types";
import { toApiFilterValue } from "@/lib/listing/filter-values";

export async function getPreviewNumber(warehouseId?: string | null): Promise<string> {
  const response = await api.get(API_ENDPOINTS.WAREHOUSE.DISPATCH.PREVIEW_NUMBER, {
    params: warehouseId ? { warehouse_id: warehouseId } : undefined,
    headers: { "Cache-Control": "no-cache" },
  });
  const data = response.data?.data;
  return typeof data === "string" ? data : data?.dispatchNumber || data?.dispatch_number || "";
}

export async function getDispatches(
  payload: {
    page?: number;
    page_size?: number;
    search?: string;
    ordering?: string;
    filters?: Record<string, unknown>;
    signal?: AbortSignal;
  } = {},
) {
  const { page, page_size, search, ordering, filters, signal } = payload;
  const params: Record<string, number | string> = {};
  if (page) params.page = page;
  if (page_size) params.page_size = page_size;
  if (search) params.search = search;
  if (ordering) params.ordering = ordering;

  const response = await api.post(
    API_ENDPOINTS.WAREHOUSE.DISPATCH.LIST,
    { filters: filters || {} },
    { params, signal },
  );
  return response.data;
}

async function readBlobErrorMessage(
  data: unknown,
  fallback: string,
): Promise<string> {
  if (!(data instanceof Blob)) {
    if (data && typeof data === "object") {
      const rec = data as { message?: string; error?: string };
      return rec.message || rec.error || fallback;
    }
    return fallback;
  }
  try {
    const text = await data.text();
    if (!text.trim()) return fallback;
    try {
      const json = JSON.parse(text) as { message?: string; error?: string };
      return json.message || json.error || fallback;
    } catch {
      return text.slice(0, 240) || fallback;
    }
  } catch {
    return fallback;
  }
}

/** Download Tax Invoice dispatch report Excel (current filters / tab / warehouse). */
export async function exportDispatchTaxInvoiceReport(payload: {
  search?: string;
  ordering?: string;
  filters?: Record<string, unknown>;
}): Promise<void> {
  const params: Record<string, string> = {};
  if (payload.search) params.search = payload.search;
  if (payload.ordering) params.ordering = payload.ordering;

  // Prefer endpoints constant; fall back to literal if HMR/cache is stale
  // (undefined path would POST to base `/api` and 404).
  const exportPath =
    API_ENDPOINTS.WAREHOUSE.DISPATCH.EXPORT_TAX_INVOICE_REPORT ||
    "/warehouse/dispatch/export-tax-invoice-report";

  let response;
  try {
    response = await api.post(
      exportPath,
      { filters: payload.filters || {} },
      { params, responseType: "blob", timeout: 120000 },
    );
  } catch (err) {
    const axiosErr = err as {
      response?: { data?: unknown };
      message?: string;
    };
    const message = await readBlobErrorMessage(
      axiosErr?.response?.data,
      axiosErr?.message || "Failed to export dispatch tax invoice report.",
    );
    throw new Error(message);
  }

  const blob = response.data as Blob;
  const contentType = String(
    blob?.type || response.headers?.["content-type"] || "",
  );
  if (contentType.includes("application/json")) {
    throw new Error(
      await readBlobErrorMessage(
        blob,
        "Failed to export dispatch tax invoice report.",
      ),
    );
  }

  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;

  const disposition = String(response.headers?.["content-disposition"] || "");
  const matched = disposition.match(/filename="?([^"]+)"?/i);
  link.download = matched?.[1] || "dispatch_tax_invoice_report.xlsx";

  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export interface DispatchDropdownItem {
  id: string;
  dispatch_number: string;
  source_type: string;
  source_id: string | null;
  source_document_no: string;
  status: string;
  customer_id: string | null;
  customer_name: string;
  customer_code?: string;
  warehouse_id: string | null;
  warehouse_name: string;
  label: string;
}

export type DispatchFilterOption = { label: string; value: string };

export type DispatchSourceTab =
  | "sales_order"
  | "sample"
  | "stock_transfer"
  | "purchase_return";

function asString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

export function resolveDispatchApiSourceType(
  subTab: DispatchSourceTab,
): "normal_sales" | "sample" | "stock_transfer" | "purchase_return" {
  if (subTab === "sales_order") return "normal_sales";
  if (subTab === "sample") return "sample";
  if (subTab === "stock_transfer") return "stock_transfer";
  return "purchase_return";
}

/** Map listing column filters to backend whitelist keys. */
export function buildDispatchApiFilters(
  filters: FilterState,
  options: {
    selectedWarehouse?: string | null;
    sourceType: string;
  },
): Record<string, unknown> {
  const apiFilters: Record<string, unknown> = {
    source_type: options.sourceType,
  };

  if (options.selectedWarehouse && options.selectedWarehouse !== "All") {
    apiFilters.warehouse_id = options.selectedWarehouse;
  }

  const dispatchNo = toApiFilterValue(filters.dispatch_number);
  if (dispatchNo !== undefined) apiFilters.dispatch_number = dispatchNo;

  const sourceDocNo = toApiFilterValue(filters.source_document_no);
  if (sourceDocNo !== undefined) apiFilters.source_document_no = sourceDocNo;

  const party = toApiFilterValue(filters["customer.customer_name"]);
  if (party !== undefined) {
    if (options.sourceType === "stock_transfer") {
      apiFilters.to_warehouse = party;
    } else {
      apiFilters.customer_name = party;
    }
  }

  const warehouseName = toApiFilterValue(filters.source_warehouse_name);
  if (warehouseName !== undefined) {
    apiFilters.warehouse = { warehouse_name: warehouseName };
  }

  const vehicleNo = toApiFilterValue(filters.vehicleNumber);
  if (vehicleNo !== undefined) apiFilters.vehicle_number = vehicleNo;

  const transporter = toApiFilterValue(filters.driverName);
  if (transporter !== undefined) apiFilters.transporter = transporter;

  const status = toApiFilterValue(filters.status);
  if (status !== undefined) apiFilters.status = status;

  const dateRange = filters.dispatch_date;
  if (
    dateRange &&
    typeof dateRange === "object" &&
    ("fromDate" in dateRange || "toDate" in dateRange)
  ) {
    apiFilters.range = {
      dispatch_date: {
        from: (dateRange as { fromDate?: string }).fromDate,
        to: (dateRange as { toDate?: string }).toDate,
      },
    };
  }

  return apiFilters;
}

export function buildDispatchOrdering(
  sortKey: string,
  direction: "asc" | "desc" | "none",
): string | undefined {
  if (!sortKey || direction === "none") return undefined;

  const fieldMap: Record<string, string> = {
    dispatch_number: "dispatch_number",
    source_document_no: "source_document_no",
    "customer.customer_name": "customer.customer_name",
    source_warehouse_name: "source_warehouse_name",
    orderAmount: "order_amount",
    vehicleNumber: "vehicle_number",
    driverName: "transporter",
    dispatch_date: "dispatch_date",
    status: "status",
  };

  const backendKey = fieldMap[sortKey];
  if (!backendKey) return undefined;
  return direction === "desc" ? `-${backendKey}` : backendKey;
}

function pickFilterOptionValue(row: Record<string, unknown>, fieldName: string): string {
  const direct = asString(row[fieldName]).trim();
  if (direct) return direct;
  for (const value of Object.values(row)) {
    const text = asString(value).trim();
    if (text) return text;
  }
  return "";
}

/** Lightweight dispatch options for form selects (prefer over list API). */
export async function getDispatchDropdown(params?: {
  source_type?: string;
  status?: string;
  exclude_fully_returned?: boolean;
}): Promise<DispatchDropdownItem[]> {
  const response = await api.get(API_ENDPOINTS.WAREHOUSE.DISPATCH.DROPDOWN, {
    params: params || {},
  });
  const data = response.data?.data;
  return Array.isArray(data) ? data : [];
}

export async function getDispatchById(id: string) {
  const response = await api.get(API_ENDPOINTS.WAREHOUSE.DISPATCH.DETAILS(id));
  return response.data?.data;
}

function extractDispatchErrorMessage(error: unknown, fallback: string): string {
  const err = error as {
    response?: { data?: { message?: string; error?: string } };
    message?: string;
  };
  return (
    err?.response?.data?.message ||
    err?.response?.data?.error ||
    err?.message ||
    fallback
  );
}

export type DispatchPreviewEwayBillResult = {
  already_generated: boolean;
  flow: "standalone";
  dispatch_id: string;
  dispatch_number?: string | null;
  challan_number?: string | null;
  transfer_no?: string | null;
  eway_bill_number?: string | null;
  eway_bill_date?: string | Date | null;
  eway_bill_valid_upto?: string | Date | null;
  eway_bill_status?: string | null;
  summary: Record<string, string | number | null> | null;
  payload: Record<string, unknown> | null;
};

export type DispatchGenerateEwayBillResult = {
  already_generated: boolean;
  dispatch_id: string;
  dispatch_number?: string | null;
  challan_number?: string | null;
  eway_bill_number: string;
  eway_bill_date?: string | Date | null;
  eway_bill_valid_upto?: string | Date | null;
  eway_bill_status?: string | null;
  eway_bill_qr_code?: string | null;
};

export type DispatchCancelEwayBillResult = {
  already_cancelled: boolean;
  dispatch_id: string;
  dispatch_number?: string | null;
  challan_number?: string | null;
  eway_bill_number?: string | null;
  eway_bill_date?: string | Date | null;
  eway_bill_valid_upto?: string | Date | null;
  eway_bill_status?: string | null;
  eway_bill_qr_code?: string | null;
};

export async function previewDispatchEwayBill(
  id: string,
): Promise<DispatchPreviewEwayBillResult> {
  try {
    const response = await api.get(
      API_ENDPOINTS.WAREHOUSE.DISPATCH.PREVIEW_EWAY_BILL(id),
    );
    return response.data?.data as DispatchPreviewEwayBillResult;
  } catch (error) {
    throw new Error(
      extractDispatchErrorMessage(
        error,
        "Failed to preview E-Way Bill for Dispatch.",
      ),
    );
  }
}

export async function generateDispatchEwayBill(
  id: string,
): Promise<DispatchGenerateEwayBillResult> {
  try {
    const response = await api.post(
      API_ENDPOINTS.WAREHOUSE.DISPATCH.GENERATE_EWAY_BILL(id),
    );
    return response.data?.data as DispatchGenerateEwayBillResult;
  } catch (error) {
    throw new Error(
      extractDispatchErrorMessage(
        error,
        "Failed to generate E-Way Bill for Dispatch.",
      ),
    );
  }
}

export async function cancelDispatchEwayBill(
  id: string,
  input: { cancelRsnCode: 1 | 2 | 3 | 4; cancelRmrk?: string },
): Promise<DispatchCancelEwayBillResult> {
  try {
    const response = await api.post(
      API_ENDPOINTS.WAREHOUSE.DISPATCH.CANCEL_EWAY_BILL(id),
      {
        cancelRsnCode: input.cancelRsnCode,
        cancelRmrk: input.cancelRmrk,
      },
    );
    return response.data?.data as DispatchCancelEwayBillResult;
  } catch (error) {
    throw new Error(
      extractDispatchErrorMessage(
        error,
        "Failed to cancel E-Way Bill for Dispatch.",
      ),
    );
  }
}

export async function createDispatch(payload: any) {
  const response = await api.post(API_ENDPOINTS.WAREHOUSE.DISPATCH.CREATE, payload);
  return response.data;
}

export async function updateDispatch(id: string, payload: any) {
  const response = await api.patch(`/warehouse/dispatch/${id}`, payload);
  return response.data;
}

export async function updateDispatchStatus(id: string, status: string) {
  const response = await api.patch(`/warehouse/dispatch/${id}/status`, { status });
  return response.data;
}

export async function getDispatchFilterDropdown(
  fieldName: string,
  sourceType?: string,
  options?: {
    status?: string;
    excludeExistingStGrn?: boolean;
    warehouseId?: string;
  },
): Promise<DispatchFilterOption[]> {
  const params: Record<string, string> = { field_name: fieldName };
  if (sourceType) params.source_type = sourceType;
  if (options?.status) params.status = options.status;
  if (options?.excludeExistingStGrn) params.exclude_existing_st_grn = "true";
  if (options?.warehouseId) params.warehouse_id = options.warehouseId;

  const response = await api.get(API_ENDPOINTS.WAREHOUSE.DISPATCH.FILTER_DROPDOWN, {
    params,
  });
  const data = response.data?.data;
  if (!Array.isArray(data)) return [];

  return data
    .map((row: Record<string, unknown>) => {
      const value = pickFilterOptionValue(row, fieldName);
      return value ? { label: value, value } : null;
    })
    .filter((opt): opt is DispatchFilterOption => Boolean(opt));
}

export async function revertDispatch(id: string) {
  const response = await api.post(API_ENDPOINTS.WAREHOUSE.DISPATCH.REVERT(id));
  return response.data;
}

export async function allocateDeliveryChallanNumber(id: string): Promise<string> {
  const response = await api.get(API_ENDPOINTS.WAREHOUSE.DISPATCH.ALLOCATE_DC(id));
  const data = response.data?.data;
  return (
    data?.challan_number ||
    response.data?.challan_number ||
    ""
  );
}

export async function allocateSalesInvoiceNumber(id: string): Promise<string> {
  const response = await api.get(API_ENDPOINTS.WAREHOUSE.DISPATCH.ALLOCATE_SI(id));
  const data = response.data?.data;
  return (
    data?.invoice_no ||
    response.data?.invoice_no ||
    ""
  );
}

export async function allocateStockTransferInvoiceNumber(id: string): Promise<string> {
  const response = await api.get(API_ENDPOINTS.WAREHOUSE.DISPATCH.ALLOCATE_ST(id));
  const data = response.data?.data;
  return (
    data?.invoice_no ||
    response.data?.invoice_no ||
    ""
  );
}

export async function downloadDeliveryChallan(
  id: string,
  options: { withGoodsValue?: boolean } = {},
): Promise<void> {
  const { blob, fileName } = await fetchDeliveryChallanPdf(id, options);
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

/** Delivery Challan HTML/PDF generation can exceed the default 15s axios timeout. */
const DELIVERY_CHALLAN_PDF_TIMEOUT_MS = 120_000;

export async function fetchDeliveryChallanPreview(
  id: string,
  options: { withGoodsValue?: boolean } = {},
): Promise<{ html: string; fileName: string; challanNumber: string }> {
  const withGoodsValue = options.withGoodsValue !== false;
  const response = await api.get(
    API_ENDPOINTS.WAREHOUSE.DISPATCH.CHALLAN_PREVIEW(id),
    { params: { withGoodsValue }, timeout: DELIVERY_CHALLAN_PDF_TIMEOUT_MS },
  );
  const data = response.data?.data || {};
  return {
    html: String(data.html || ""),
    fileName: String(data.fileName || "delivery-challan.pdf"),
    challanNumber: String(data.challan_number || data.challanNumber || ""),
  };
}

export async function fetchDeliveryChallanPdf(
  id: string,
  options: { withGoodsValue?: boolean } = {},
): Promise<{ blob: Blob; fileName: string }> {
  const withGoodsValue = options.withGoodsValue !== false;
  const response = await api.get(
    API_ENDPOINTS.WAREHOUSE.DISPATCH.DOWNLOAD_CHALLAN(id),
    {
      responseType: "blob",
      params: { withGoodsValue },
      timeout: DELIVERY_CHALLAN_PDF_TIMEOUT_MS,
    },
  );
  const blob = response.data as Blob;
  const disposition = response.headers?.["content-disposition"] as string | undefined;
  const matched = disposition?.match(/filename="?([^"]+)"?/i);
  return {
    blob,
    fileName:
      matched?.[1] ||
      `delivery-challan-${withGoodsValue ? "with-value" : "without-value"}-${id}.pdf`,
  };
}

export type DeliveryChallanEmailPreview = {
  to: string | null;
  subject: string;
  text: string;
  html: string;
  customerName: string;
  dcNo: string;
  dcDate: string;
  orderNo: string;
  vehicleNo: string;
  transporter: string;
  attachmentFileName: string;
  canSend: boolean;
  missingReason?: string;
};

export async function fetchDeliveryChallanEmailPreview(
  id: string,
  signal?: AbortSignal,
): Promise<DeliveryChallanEmailPreview> {
  const response = await api.get(
    API_ENDPOINTS.WAREHOUSE.DISPATCH.CHALLAN_EMAIL_PREVIEW(id),
    { signal },
  );
  const data = (response.data?.data || {}) as Record<string, unknown>;
  return {
    to: asString(data.to) || null,
    subject: asString(data.subject),
    text: asString(data.text),
    html: asString(data.html),
    customerName: asString(data.customer_name),
    dcNo: asString(data.dc_no),
    dcDate: asString(data.dc_date),
    orderNo: asString(data.order_no),
    vehicleNo: asString(data.vehicle_no),
    transporter: asString(data.transporter),
    attachmentFileName: asString(data.attachment_file_name),
    canSend: Boolean(data.can_send),
    missingReason: asString(data.missing_reason) || undefined,
  };
}

export async function sendDeliveryChallanEmail(
  id: string,
  options?: { to?: string; withGoodsValue?: boolean; signal?: AbortSignal },
): Promise<{ to: string; dcNo: string }> {
  const response = await api.post(
    API_ENDPOINTS.WAREHOUSE.DISPATCH.SEND_CHALLAN_EMAIL(id),
    {
      ...(options?.to ? { to: options.to } : {}),
      with_goods_value: options?.withGoodsValue !== false,
    },
    { signal: options?.signal },
  );
  const data = (response.data?.data || {}) as Record<string, unknown>;
  return {
    to: asString(data.to),
    dcNo: asString(data.dc_no),
  };
}

/** Open official server PDF in a new tab for printing. */
export async function printDeliveryChallan(
  id: string,
  options: { withGoodsValue?: boolean } = {},
): Promise<void> {
  const { blob } = await fetchDeliveryChallanPdf(id, options);
  const url = window.URL.createObjectURL(blob);
  const popup = window.open(url, "_blank");
  if (!popup) {
    window.URL.revokeObjectURL(url);
    throw new Error("Popup blocked. Allow popups to print the delivery challan.");
  }
  const revoke = () => window.URL.revokeObjectURL(url);
  popup.addEventListener("load", () => {
    try {
      popup.focus();
      popup.print();
    } finally {
      setTimeout(revoke, 60_000);
    }
  });
  // Fallback revoke
  setTimeout(revoke, 120_000);
}

export async function getFilterDropdown(fieldName: string, sourceType?: string) {
  const params: any = { field_name: fieldName };
  if (sourceType) params.source_type = sourceType;
  
  const response = await api.get(API_ENDPOINTS.WAREHOUSE.DISPATCH.FILTER_DROPDOWN, { params });
  return response.data?.data || [];
}

export type DispatchAttachmentUploadResult = {
  id: string;
  dispatch_number: string;
  status: string;
  secondary_transporter_name?: string | null;
  pod_date?: string | null;
  pod_attachment_url?: string | null;
  lr_receipt_attachment_url?: string | null;
};

async function uploadDispatchAttachment(
  url: string,
  file: File,
  fieldName: string,
  extraFields?: Record<string, string>,
): Promise<DispatchAttachmentUploadResult> {
  const formData = new FormData();
  formData.append(fieldName, file);
  if (extraFields) {
    for (const [key, value] of Object.entries(extraFields)) {
      formData.append(key, value);
    }
  }
  const response = await api.post(url, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return (response.data?.data || {}) as DispatchAttachmentUploadResult;
}

/**
 * Persist POD file + date together (Save). Requires invoice generated.
 * Status becomes Delivered when both are saved.
 */
export async function uploadDispatchPod(
  id: string,
  file: File,
  podDate: string,
): Promise<DispatchAttachmentUploadResult> {
  return uploadDispatchAttachment(
    API_ENDPOINTS.WAREHOUSE.DISPATCH.UPLOAD_POD(id),
    file,
    "podFile",
    { pod_date: podDate },
  );
}

/** Persist LR receipt file on Save. Requires invoice generated. */
export async function uploadDispatchLrReceipt(
  id: string,
  file: File,
): Promise<DispatchAttachmentUploadResult> {
  return uploadDispatchAttachment(
    API_ENDPOINTS.WAREHOUSE.DISPATCH.UPLOAD_LR_RECEIPT(id),
    file,
    "lrReceiptFile",
  );
}

export type DispatchAttachmentKind = "pod" | "lr_receipt";

/** Fetch attachment bytes for in-app preview (authenticated, inline). */
export async function fetchDispatchAttachmentPreview(
  id: string,
  kind: DispatchAttachmentKind,
): Promise<{ blob: Blob; fileName: string; contentType: string }> {
  const response = await api.get(
    API_ENDPOINTS.WAREHOUSE.DISPATCH.ATTACHMENT_PREVIEW(id, kind),
    { responseType: "blob" },
  );
  const contentType =
    String(response.headers?.["content-type"] || "").split(";")[0].trim() ||
    "application/octet-stream";
  const disposition = String(response.headers?.["content-disposition"] || "");
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const fileName = match?.[1] || `${kind}-attachment`;
  return {
    blob: response.data as Blob,
    fileName,
    contentType,
  };
}

/** Download attachment via API (Content-Disposition: attachment). */
export async function downloadDispatchAttachmentFile(
  id: string,
  kind: DispatchAttachmentKind,
): Promise<void> {
  const response = await api.get(
    API_ENDPOINTS.WAREHOUSE.DISPATCH.ATTACHMENT_DOWNLOAD(id, kind),
    { responseType: "blob" },
  );
  const disposition = String(response.headers?.["content-disposition"] || "");
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const fileName = match?.[1] || `${kind}-attachment`;
  const contentType =
    String(response.headers?.["content-type"] || "").split(";")[0].trim() ||
    "application/octet-stream";
  const blob = new Blob([response.data], { type: contentType });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function getPackingDoneList(payload: any = {}) {
  const response = await api.post(API_ENDPOINTS.WAREHOUSE.PACKING_DONE.LIST, payload);
  return response.data;
}

export async function getPackingDoneById(id: string) {
  const response = await api.get(API_ENDPOINTS.WAREHOUSE.PACKING_DONE.DETAILS(id));
  return response.data?.data;
}

export interface PackedOrderDropdownItem {
  order_id: string;
  order_number: string;
  order_status: string | null;
  source_type: string;
  label: string;
  packing_list: {
    packing_list_id: string;
    packing_number: string;
    status: string;
    warehouse_id: string;
    warehouse_name: string;
    customer_name: string;
    order_amount: number;
    order_date: string | null;
    expected_delivery_date: string | null;
    customer_snapshot: unknown;
    remarks: string | null;
    generated_at: string | null;
    created_at: string;
    packing_dones: Array<{
      packing_done_id: string;
      packing_done_no: string;
      status: string;
      packing_date: string | null;
      warehouse_id: string | null;
      products?: Array<{
        packing_done_product_id: string;
        packing_list_product_id: string;
        product_id: string;
        product_code: string | null;
        sku?: string | null;
        product_name: string | null;
        product_snapshot: unknown;
        batch_code: string | null;
        batch_snapshot: unknown;
        /** Qty packed in THIS packing done (base units). */
        base_qty: number;
        order_base_qty: number;
        packed_base_qty: number;
        pending_base_qty: number;
        quantity_type: string | null;
        unit_per_packing: number;
        remarks: string | null;
      }>;
    }>;
    products: Array<{
      packing_list_product_id: string;
      source_item_id: string | null;
      product_id: string;
      product_code: string | null;
      product_name: string | null;
      product_snapshot: unknown;
      batch_code: string | null;
      batch_snapshot: unknown;
      order_base_qty: number;
      packed_base_qty: number;
      pending_base_qty: number;
      quantity_type: string | null;
      unit_per_packing?: number;
      remarks: string | null;
    }>;
  };
}

export async function getPackedOrdersDropdown(params?: {
  source_type?: string;
  warehouse_id?: string;
}): Promise<PackedOrderDropdownItem[]> {
  const response = await api.get(API_ENDPOINTS.WAREHOUSE.PACKING_LIST.ORDERS_DROPDOWN, {
    params: params || {},
  });
  const data = response.data?.data;
  return Array.isArray(data) ? data : [];
}