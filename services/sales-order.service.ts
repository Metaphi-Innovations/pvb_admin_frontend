import { axiosInstance } from "@/api/axios";
import { API_ENDPOINTS } from "@/api/endpoints";
import { openEditablePdfPreview } from "@/lib/pdf/paramverse";
import { calculateOrderTotalsSummary, isProductDiscountSchemeApplied, normalizeLineDiscountType, resolveTaxSupplyType, syncManualLineDiscount } from "@/app/(app)/sales/orders/orders-data";
import type { SalesOrder, SalesOrderLineItem, SalesOrderAdditionalExpense } from "@/app/(app)/sales/orders/orders-data";
import type { SalesOrderFormValues } from "@/app/(app)/sales/orders/components/SalesOrderForm";
import { getCustomerAddressesForSalesOrder } from "@/app/(app)/sales/orders/sales-order-address-utils";
import { resolveSezLutSupply } from "@/lib/settings/gst-tax-config";

export type SalesOrderEmailPreview = {
  to: string | null;
  subject: string;
  text: string;
  html: string;
  customerName: string;
  contactPerson: string;
  soNo: string;
  soDate: string;
  soAmount: string;
  attachmentFileName: string;
  soStatus: string | null;
  canSend: boolean;
  missingReason?: string;
};

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function fileNameFromDisposition(
  header: string | undefined,
  fallback: string,
): string {
  if (!header) return fallback;
  const match = /filename\*?=(?:UTF-8'')?["']?([^"';]+)/i.exec(header);
  if (!match?.[1]) return fallback;
  try {
    return decodeURIComponent(match[1].trim());
  } catch {
    return match[1].trim() || fallback;
  }
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function asString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function asDateOnly(value: unknown): string {
  const raw = asString(value);
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

function toUuidOrNull(value: unknown): string | null {
  const raw = asString(value).trim();
  if (!raw || !UUID_RE.test(raw)) return null;
  return raw;
}

/** Map line discount for create/update — manual discount only (scheme stored separately). */
function mapLineDiscountForApi(line: SalesOrderLineItem): {
  discount_type: "Percentage" | "Flat";
  discount_percentage: number;
  discount_amount: number;
} {
  return {
    discount_type: normalizeLineDiscountType(line.discountType),
    discount_percentage: line.discount || 0,
    discount_amount: line.discountValue || 0,
  };
}

function mapLineSchemeForApi(line: SalesOrderLineItem): {
  scheme_id: string | null;
  scheme_snapshot: Record<string, unknown> | null;
  scheme_discount_type: "Percentage" | "Flat" | null;
  scheme_discount_value: number | null;
  scheme_discount_amount: number | null;
} {
  if (!isProductDiscountSchemeApplied(line) || !line.appliedSchemeId) {
    return {
      scheme_id: null,
      scheme_snapshot: null,
      scheme_discount_type: null,
      scheme_discount_value: null,
      scheme_discount_amount: null,
    };
  }
  const isFlat = line.schemeDiscountType === "Rupees";
  return {
    scheme_id: String(line.appliedSchemeId),
    scheme_snapshot: (line.schemeSnapshot as Record<string, unknown>) ?? {
      scheme_id: String(line.appliedSchemeId),
      scheme_code: line.appliedSchemeCode ?? line.schemeCode ?? "",
      scheme_name: line.appliedSchemeName ?? line.schemeName ?? "",
      discount_type: isFlat ? "Flat" : "Percentage",
      discount_value: String(line.schemeDiscountValue ?? 0),
    },
    scheme_discount_type: isFlat ? "Flat" : "Percentage",
    scheme_discount_value: line.schemeDiscountValue ?? null,
    scheme_discount_amount: line.schemeDiscountAmount ?? null,
  };
}

function toDisplayName(user: unknown): string {
  if (!user || typeof user !== "object") return "";
  const record = user as Record<string, unknown>;
  const first = asString(record.first_name).trim();
  const last = asString(record.last_name).trim();
  const fullName = `${first} ${last}`.trim();
  if (fullName) return fullName;
  return asString(record.username).trim();
}

function mapBackendStatusToFrontend(status: string): any {
  const s = asString(status).toLowerCase().replace(/\s+/g, "_");
  if (s === "pending_approval") return "pending_approval";
  if (s === "approved") return "approved";
  if (s === "rejected") return "rejected";
  if (s === "confirmed") return "confirmed";
  if (s === "cancelled") return "cancelled";
  return "draft";
}

function mapFrontendStatusToBackend(status: string): string {
  const s = asString(status).toLowerCase();
  if (s === "pending_approval") return "PENDING_APPROVAL";
  // "confirmed" is the FE submit signal — backend stores APPROVED (approval bypassed).
  if (s === "approved" || s === "confirmed") return "APPROVED";
  if (s === "rejected") return "REJECTED";
  if (s === "cancelled") return "CANCELLED";
  return "DRAFT";
}

function mapBackendFulfillmentStatus(status: string): string {
  const raw = asString(status).trim();
  if (!raw) return "PENDING";
  return raw;
}

function mapBackendLineItem(raw: Record<string, unknown>, idx: number): SalesOrderLineItem {
  const quantity = asNumber(raw.base_qty ?? raw.quantity);
  const snapshot = (raw.product_snapshot || {}) as Record<string, any>;
  const product = (raw.product || {}) as Record<string, any>;
  
  const packSize = asNumber(product.unit_per_packing ?? snapshot.conversion_qty ?? snapshot.unit_per_packing ?? 1) || 1;
  
  let quantityType: "Case" | "Piece" = "Piece";
  if (raw.quantity_type) {
    quantityType = String(raw.quantity_type).toUpperCase() === "CASE" ? "Case" : "Piece";
  } else if (raw.per_case_qty && asNumber(raw.per_case_qty) > 0) {
    quantityType = "Case";
  }

  let caseQuantity = 0;
  let pieceQuantity = 0;
  if (quantityType === "Case") {
    caseQuantity = packSize > 0 ? Math.floor(quantity / packSize) : 0;
    pieceQuantity = 0;
  } else {
    caseQuantity = 0;
    pieceQuantity = quantity;
  }

  const gstPercentage = asNumber(raw.gst_percentage);
  const cgstPercentage = asNumber(raw.cgst_percentage);
  const sgstPercentage = asNumber(raw.sgst_percentage);
  const igstPercentage = asNumber(raw.igst_percentage);
  const unitPrice = asNumber(raw.unit_price);
  const discountType = normalizeLineDiscountType(raw.discount_type);
  const discountPct = asNumber(raw.discount_percentage ?? raw.discount);
  const discountValue = asNumber(raw.discount_amount);

  const schemeId = raw.scheme_id ? asString(raw.scheme_id) : "";
  const schemeSnapshot =
    raw.scheme_snapshot && typeof raw.scheme_snapshot === "object"
      ? (raw.scheme_snapshot as Record<string, unknown>)
      : undefined;
  const schemeDiscountTypeRaw = asString(raw.scheme_discount_type);
  const schemeDiscountValue = asNumber(raw.scheme_discount_value);
  const schemeDiscountAmount = asNumber(raw.scheme_discount_amount);
  const hasScheme = Boolean(schemeId);
  const schemeDiscountType =
    schemeDiscountTypeRaw === "Flat" || schemeDiscountTypeRaw === "Fixed Amount"
      ? ("Rupees" as const)
      : schemeDiscountTypeRaw === "Percentage"
        ? ("Percentage" as const)
        : undefined;
  const schemeDiscountPercent =
    hasScheme && schemeDiscountType === "Percentage"
      ? schemeDiscountValue
      : hasScheme && unitPrice > 0 && schemeDiscountAmount > 0
        ? Math.round((schemeDiscountAmount / unitPrice) * 10000) / 100
        : 0;
  const rateAfterScheme = hasScheme
    ? Math.max(0, Math.round((unitPrice - schemeDiscountAmount) * 100) / 100)
    : unitPrice;

  const schemeCode = asString(
    schemeSnapshot?.scheme_code ?? raw.scheme_code,
  );
  const schemeName = asString(
    schemeSnapshot?.scheme_name ?? raw.scheme_name,
  );

  const mappedBase: SalesOrderLineItem = {
    id: asString(raw.id || raw.sales_order_product_id || `line-${idx}`),
    productId: asNumber(raw.product_id) || (raw.product_id as any),
    productCode: asString(raw.product_code || product.product_code || product.code || (raw.product as any)?.product_code),
    productName: asString(raw.product_name || product.product_name || product.name || (raw.product as any)?.product_name),
    availableStock: asNumber(raw.available_stock ?? 0),
    quantityType,
    caseQuantity,
    pieceQuantity,
    packSize,
    quantity,
    generatedBaseQty: asNumber(raw.generated_base_qty),
    shortClosedBaseQty: asNumber(raw.short_closed_base_qty),
    invoicedBaseQty: asNumber(raw.invoiced_base_qty),
    dealerPrice: unitPrice,
    unitPrice,
    discountType,
    discount: discountPct,
    discountValue,
    schemeDiscountPercent,
    schemeDiscountAmount,
    schemeDiscountType,
    schemeDiscountValue: hasScheme ? schemeDiscountValue : undefined,
    finalRate: rateAfterScheme,
    schemeApplied: hasScheme ? "Yes" : "No",
    schemeCode: hasScheme ? schemeCode : undefined,
    schemeName: hasScheme ? schemeName : undefined,
    appliedSchemeId: hasScheme ? schemeId : undefined,
    appliedSchemeCode: hasScheme ? schemeCode : undefined,
    appliedSchemeName: hasScheme ? schemeName : undefined,
    schemeSnapshot,
    originalDealerPrice: hasScheme ? unitPrice : undefined,
    finalRateAfterScheme: hasScheme ? rateAfterScheme : undefined,
    uom: asString(product.unit || snapshot.unit || snapshot.base_unit || snapshot.uom),
    unitPackSize:
      asNumber(product.pack_size ?? snapshot.pack_size ?? snapshot.unit_pack_size ?? product.unit_pack_size) ||
      null,
    netWeight:
      asNumber(product.net_weight ?? snapshot.net_weight ?? snapshot.netWeight) || null,
    gstAmount: asNumber(raw.gst_amount),
    cgstAmount: asNumber(raw.cgst_amount),
    sgstAmount: asNumber(raw.sgst_amount),
    igstAmount: asNumber(raw.igst_amount),
    cgstPercentage,
    sgstPercentage,
    igstPercentage,
    gstPercentage: gstPercentage || cgstPercentage + sgstPercentage + igstPercentage,
    lineTotal: asNumber(raw.item_total ?? raw.lineTotal),
  };

  // Keep scheme post-rate; manual discount is applied on line total only.
  const synced = syncManualLineDiscount(mappedBase);
  return {
    ...mappedBase,
    ...synced,
    finalRate: rateAfterScheme,
    finalRateAfterScheme: hasScheme ? rateAfterScheme : undefined,
  };
}

function mapBackendExpense(raw: Record<string, unknown>, idx: number): SalesOrderAdditionalExpense {
  return {
    id: asString(raw.sales_order_expense_id || raw.id || `exp-${idx}`),
    expenseName: asString(raw.charge_name),
    amount: asNumber(raw.amount),
    discountType: "percent",
    discountValue: 0,
    netAmount: asNumber(raw.amount),
    gstRate: asString(raw.gst_percent || "0"),
    cgstAmount: asNumber(raw.cgst_amount),
    sgstAmount: asNumber(raw.sgst_amount),
    igstAmount: asNumber(raw.igst_amount),
    gstAmount: asNumber(raw.cgst_amount ?? 0) + asNumber(raw.sgst_amount ?? 0) + asNumber(raw.igst_amount ?? 0),
    totalAmount: asNumber(raw.total_amount),
    remarks: asString(raw.remarks),
  };
}

export function mapBackendSalesOrder(raw: Record<string, unknown>): SalesOrder {
  const customer = (raw.customer || {}) as Record<string, unknown>;
  const salesman = (raw.salesman || {}) as Record<string, unknown>;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const rawExpenses = Array.isArray(raw.expenses) ? raw.expenses : [];

  const lineItems = rawItems.map((item, idx) => mapBackendLineItem(item as Record<string, unknown>, idx));
  const additionalExpenses = rawExpenses.map((exp, idx) => mapBackendExpense(exp as Record<string, unknown>, idx));

  return {
    id: raw.id as any,
    soNumber: asString(raw.so_number || raw.soNumber),
    customerId: (toUuidOrNull(raw.customer_id) || customer.id) as any,
    customerName: asString(customer.customer_name || raw.customer_name),
    customerCode: asString(customer.customer_code || raw.customer_code),
    salesManId: (toUuidOrNull(raw.salesman_id) || salesman.id) as any,
    salesManName: toDisplayName(salesman) || asString(raw.salesman_name),
    orderDate: asDateOnly(raw.order_date),
    deliveryDate: asDateOnly(raw.delivery_date),
    status: mapBackendStatusToFrontend(asString(raw.status)),
    fulfillmentStatus: mapBackendFulfillmentStatus(asString(raw.fulfillment_status)),
    lineItems,
    additionalExpenses,
    totalAmount: asNumber(raw.grand_total ?? raw.totalAmount),
    requiresApproval: asString(raw.status).toUpperCase() === "PENDING_APPROVAL",
    items: raw._count && typeof (raw._count as any).items === "number" ? (raw._count as any).items : lineItems.length,
    createdBy: toDisplayName(raw.created_by_user) || "Admin",
    createdDate: asDateOnly(raw.created_at || raw.createdDate),
    updatedBy: toDisplayName(raw.updated_by_user) || "Admin",
    updatedDate: asDateOnly(raw.updated_at || raw.updatedDate),
    approvedBy: toDisplayName(raw.approved_by_user) || undefined,
    approvedDate: raw.approved_at ? asDateOnly(raw.approved_at) : undefined,
    parentOrderNumber: asString(raw.parent_sales_order_number),
    referenceOrderNumber: asString(raw.reference_sales_order_number),
    remarks: asString(raw.remarks),
    warehouseId: toUuidOrNull(raw.source_warehouse_id) as any,
    warehouseName: raw.source_warehouse ? asString((raw.source_warehouse as any).warehouse_name) : "",
    packingListNumber:
      Array.isArray(raw.packing_lists) && raw.packing_lists.length > 0
        ? asString(raw.packing_lists[0].packing_number)
        : undefined,
    packingListId:
      Array.isArray(raw.packing_lists) && raw.packing_lists.length > 0
        ? (raw.packing_lists[0].packing_list_id as any)
        : undefined,
    hasPackingList:
      raw.has_packing_list === true ||
      (Array.isArray(raw.packing_lists) && raw.packing_lists.length > 0),
    packingLists: Array.isArray(raw.packing_lists)
      ? raw.packing_lists.map((pl: any) => ({
          packingListId: asString(pl.packing_list_id),
          packingNumber: asString(pl.packing_number),
          generatedAt: asDateOnly(pl.generated_at || pl.created_at),
          status: asString(pl.status),
        }))
      : undefined,
    shortClose:
      asString(raw.fulfillment_status) === "Short_Closed" ||
      Boolean(raw.short_closed_at) ||
      Boolean(raw.short_close_reason || raw.short_close_remarks)
        ? {
            closeType: "short_close" as const,
            reason: asString(raw.short_close_reason),
            remarks: asString(raw.short_close_remarks),
            shortClosedBy: toDisplayName(raw.short_closed_by_user),
            shortClosedDate: asDateOnly(raw.short_closed_at),
          }
        : undefined,
    shortCloseInFlightMessage: asString(raw.short_close_in_flight_message) || null,
  };
}

export function resolveBillShipObjects(form: { billToAddressId?: string | null; shipToAddressId?: string | null; }, customerDetails?: any) {
  let billToObj: any = null;
  let shipToObj: any = null;

  if (customerDetails) {
    let base: any;
    if (customerDetails.customer_id) {
      base = {
        id: customerDetails.customer_id,
        customerCode: customerDetails.customer_code,
        customerName: customerDetails.customer_name,
        customerType: customerDetails.customer_type?.customer_type_name || "",
        status: customerDetails.is_active ? "active" : "inactive",
        mobile: customerDetails.mobile_no || "",
        email: customerDetails.email || "",
        gstApplicable: customerDetails.gst_applicable,
        gstin: customerDetails.gstin_no || "",
        registeredLegalName: customerDetails.registered_legal_name || "",
        registeredAddress: customerDetails.registered_gst_address || "",
        pan: customerDetails.pan_no || "",
        branches: (customerDetails.branches || []).map((b: any) => ({
          branchName: b.branch_name,
          isMain: b.is_main_branch,
          billingAddress: {
            address: `${b.billing_address_line_1 || ""} ${b.billing_address_line_2 || ""}`.trim(),
            city: b.billing_city || "",
            state: b.billing_state || "",
            pincode: b.billing_pincode || "",
            gstin: customerDetails.gstin_no || "",
          },
          shippingAddress: {
            address: `${b.shipping_address_line_1 || ""} ${b.shipping_address_line_2 || ""}`.trim(),
            city: b.shipping_city || "",
            state: b.shipping_state || "",
            pincode: b.shipping_pincode || "",
            gstin: customerDetails.gstin_no || "",
          },
        })),
      };
    } else {
      base = customerDetails;
    }

    const customerAddresses = getCustomerAddressesForSalesOrder(base as any);
    const billToAddr = customerAddresses.find((a) => a.id === form.billToAddressId);
    const shipToAddr = customerAddresses.find((a) => a.id === form.shipToAddressId);

    if (billToAddr) {
      billToObj = {
        address: billToAddr.addressLine1,
        city: billToAddr.city,
        state: billToAddr.state,
        pincode: billToAddr.pincode,
      };
    }
    if (shipToAddr) {
      shipToObj = {
        address: shipToAddr.addressLine1,
        city: shipToAddr.city,
        state: shipToAddr.state,
        pincode: shipToAddr.pincode,
      };
    }
  }

  if (!billToObj && form.billToAddressId) {
    billToObj = { address: form.billToAddressId, city: "Mumbai", state: "Maharashtra", pincode: "400001" };
  }
  if (!shipToObj && form.shipToAddressId) {
    shipToObj = { address: form.shipToAddressId, city: "Pune", state: "Maharashtra", pincode: "411001" };
  }

  return { billToObj, shipToObj };
}

function buildBackendWriteBody(
  form: SalesOrderFormValues,
  options: { soNumber: string; status: string },
  customerDetails?: any
): Record<string, unknown> {
  const { billToObj, shipToObj } = resolveBillShipObjects(form, customerDetails);

  const gstCategory =
    customerDetails?.gst_category ||
    customerDetails?.gstCategory ||
    (customerDetails?.gst_applicable || customerDetails?.gstApplicable ? "regular" : "unregistered");
  const sezLut = resolveSezLutSupply({
    customerGstCategory: gstCategory,
    transactionDate: form.orderDate,
  });
  const taxSupplyType = resolveTaxSupplyType(
    customerDetails?.source_warehouse?.state || billToObj?.state || "",
    shipToObj?.state || "",
  );

  const totals = calculateOrderTotalsSummary(form.lineItems, form.additionalExpenses ?? [], {
    sezLutApplies: sezLut.appliesLut,
    taxSupplyType,
  });

  return {
    so_number: options.soNumber,
    customer_id: form.customerId,
    salesman_id: form.salesManId,
    order_date: form.orderDate ? new Date(form.orderDate).toISOString() : null,
    delivery_date: form.deliveryDate ? new Date(form.deliveryDate).toISOString() : null,
    status: mapFrontendStatusToBackend(options.status),
    remarks: form.remarks || null,
    subtotal_amount: totals.netTotal,
    discount_amount: totals.productDiscountTotal + totals.expenseDiscountTotal,
    tax_amount: totals.totalGst,
    grand_total: totals.grandTotal,
    source_warehouse_id: toUuidOrNull(form.warehouseId),
    bill_to: billToObj,
    ship_to: shipToObj,
    expenses: (form.additionalExpenses ?? []).map((exp) => {
      const isInter = (exp.igstAmount || 0) > 0;
      const gstPct = asNumber(exp.gstRate);
      return {
        charge_name: exp.expenseName,
        amount: exp.amount,
        gst_percent: gstPct,
        cgst_percentage: isInter ? 0 : gstPct / 2,
        cgst_amount: isInter ? 0 : exp.cgstAmount,
        sgst_percentage: isInter ? 0 : gstPct / 2,
        sgst_amount: isInter ? 0 : exp.sgstAmount,
        igst_percentage: isInter ? gstPct : 0,
        igst_amount: isInter ? exp.igstAmount : 0,
        total_amount: exp.totalAmount,
        remarks: exp.remarks || "",
      };
    }),
    items: form.lineItems.map((line) => ({
      product_id: line.productId,
      base_qty: line.quantity,
      quantity_type: line.quantityType,
      unit_price: line.unitPrice,
      ...mapLineDiscountForApi(line),
      ...mapLineSchemeForApi(line),
      gst_percentage: line.gstPercentage ?? 0,
      gst_amount: line.gstAmount,
      cgst_percentage: line.cgstPercentage ?? 0,
      cgst_amount: line.cgstAmount || 0,
      sgst_percentage: line.sgstPercentage ?? 0,
      sgst_amount: line.sgstAmount || 0,
      igst_percentage: line.igstPercentage ?? 0,
      igst_amount: line.igstAmount || 0,
      item_total: line.lineTotal,
      remarks: "",
    })),
  };
}

export const SalesOrderService = {
  async getNextSoNumber(
    warehouseId?: string | null,
    signal?: AbortSignal,
  ): Promise<string> {
    const response = await axiosInstance.get(
      API_ENDPOINTS.SALES.SALES_ORDER.NEXT_SO_NUMBER,
      {
        signal,
        params: warehouseId
          ? { warehouse_id: warehouseId }
          : undefined,
        headers: { "Cache-Control": "no-cache" },
      },
    );
    return response.data?.data?.so_number || "";
  },

  async list(params: {
    page: number;
    pageSize: number;
    search?: string;
    ordering?: string;
    apiFilters?: Record<string, unknown>;
    signal?: AbortSignal;
  }): Promise<{ items: SalesOrder[]; total: number }> {
    const queryParams = new URLSearchParams();
    queryParams.set("page", String(params.page));
    queryParams.set("page_size", String(params.pageSize));
    if (params.ordering) queryParams.set("ordering", params.ordering);
    if (params.search) queryParams.set("search", params.search);

    const response = await axiosInstance.post(
      `${API_ENDPOINTS.SALES.SALES_ORDER.LIST}?${queryParams.toString()}`,
      {
        filters: params.apiFilters ?? {},
      },
      { signal: params.signal }
    );

    const payload = response.data;
    const items = (payload.data || []).map((row: any) => mapBackendSalesOrder(row));
    return {
      items,
      total: Number(payload.totalRecords ?? items.length),
    };
  },

  async getById(id: string | number, signal?: AbortSignal): Promise<SalesOrder> {
    const response = await axiosInstance.get(API_ENDPOINTS.SALES.SALES_ORDER.DETAILS(String(id)), { signal });
    return mapBackendSalesOrder(response.data?.data || {});
  },

  async create(form: SalesOrderFormValues, options: { soNumber: string; status: string }): Promise<SalesOrder> {
    const customerDetails = form.customerId ? await this.getCustomerDetails(String(form.customerId)) : null;
    const body = buildBackendWriteBody(form, options, customerDetails);
    const response = await axiosInstance.post(API_ENDPOINTS.SALES.SALES_ORDER.CREATE, body);
    return mapBackendSalesOrder(response.data?.data || {});
  },

  async update(id: string | number, form: SalesOrderFormValues, options: { soNumber: string; status: string }): Promise<SalesOrder> {
    const customerDetails = form.customerId ? await this.getCustomerDetails(String(form.customerId)) : null;
    const body = buildBackendWriteBody(form, options, customerDetails);
    const response = await axiosInstance.put(API_ENDPOINTS.SALES.SALES_ORDER.UPDATE(String(id)), body);
    return mapBackendSalesOrder(response.data?.data || {});
  },

  async approveReject(id: string | number, action: "APPROVE" | "REJECT", remarks?: string): Promise<SalesOrder> {
    const response = await axiosInstance.post(API_ENDPOINTS.SALES.SALES_ORDER.APPROVE_REJECT(String(id)), {
      action,
      remarks,
    });
    return mapBackendSalesOrder(response.data?.data || {});
  },

  async cancel(id: string | number, remarks?: string): Promise<SalesOrder> {
    const response = await axiosInstance.post(API_ENDPOINTS.SALES.SALES_ORDER.CANCEL(String(id)), {
      remarks,
    });
    return mapBackendSalesOrder(response.data?.data || {});
  },

  async shortClose(
    id: string | number,
    input: { shortCloseReason?: string; shortCloseRemarks: string },
  ): Promise<SalesOrder> {
    const response = await axiosInstance.post(
      API_ENDPOINTS.SALES.SALES_ORDER.SHORT_CLOSE(String(id)),
      {
        short_close_reason: input.shortCloseReason || null,
        short_close_remarks: input.shortCloseRemarks,
      },
    );
    return mapBackendSalesOrder(response.data?.data || {});
  },

  async getFilterDropdown(fieldName: string, activeTab?: string, signal?: AbortSignal): Promise<any[]> {
    const queryParams = new URLSearchParams();
    queryParams.set("field_name", fieldName);
    if (activeTab && activeTab !== "all" && activeTab !== "sales_return") {
      queryParams.set("status", activeTab.toUpperCase());
    }
    const response = await axiosInstance.get(
      `${API_ENDPOINTS.SALES.SALES_ORDER.FILTER}?${queryParams.toString()}`,
      { signal }
    );
    return response.data?.data || [];
  },

  async getCustomersDropdown(): Promise<any[]> {
    const response = await axiosInstance.get(API_ENDPOINTS.MASTER.CUSTOMER.DROPDOWN);
    return response.data?.data || [];
  },

  async getCustomerDetails(id: string): Promise<any> {
    const response = await axiosInstance.get(API_ENDPOINTS.MASTER.CUSTOMER.VIEW(id));
    return response.data?.data || {};
  },

  async getWarehousesDropdown(): Promise<any[]> {
    const response = await axiosInstance.get(API_ENDPOINTS.MASTER_DROPDOWNS.WAREHOUSE);
    return response.data?.data || [];
  },

  async getSalesmenDropdown(): Promise<any[]> {
    const response = await axiosInstance.get(
      `${API_ENDPOINTS.USER_MANAGEMENT.USER.DROPDOWN}?role_type=Field User`
    );
    return response.data?.data || [];
  },

  async getProductsDropdown(): Promise<any[]> {
    const response = await axiosInstance.get(API_ENDPOINTS.MASTER.PRODUCT.DROPDOWN);
    return response.data?.data || [];
  },

  async getProductPricingDropdown(): Promise<any[]> {
    const response = await axiosInstance.get(API_ENDPOINTS.MASTER.PRICING.DROPDOWN);
    return response.data?.data || [];
  },

  async export(params: {
    search?: string;
    ordering?: string;
    apiFilters?: Record<string, unknown>;
  }): Promise<void> {
    const queryParams = new URLSearchParams();
    if (params.ordering) queryParams.set("ordering", params.ordering);
    if (params.search) queryParams.set("search", params.search);

    const response = await axiosInstance.post(
      `${API_ENDPOINTS.SALES.SALES_ORDER.EXPORT}?${queryParams.toString()}`,
      { filters: params.apiFilters ?? {} },
      { responseType: "blob" }
    );

    const blob = response.data as Blob;
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sales_orders_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  async exportPendingItems(params: {
    search?: string;
    ordering?: string;
    apiFilters?: Record<string, unknown>;
    /** summary = brief product rollup; detail = SO + each pending product */
    view?: "summary" | "detail" | "both";
  }): Promise<void> {
    const queryParams = new URLSearchParams();
    if (params.ordering) queryParams.set("ordering", params.ordering);
    if (params.search) queryParams.set("search", params.search);
    const view = params.view ?? "summary";
    queryParams.set("view", view);

    // Prefer endpoints constant; fall back to literal if HMR/cache is stale.
    const exportPath =
      API_ENDPOINTS.SALES.SALES_ORDER.EXPORT_PENDING_ITEMS ||
      "/sales/sales-order/export-pending-items";

    const response = await axiosInstance.post(
      `${exportPath}?${queryParams.toString()}`,
      { filters: params.apiFilters ?? {} },
      { responseType: "blob", timeout: 120000 },
    );

    const blob = response.data as Blob;
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const stamp = new Date().toISOString().slice(0, 10);
    link.download =
      view === "detail"
        ? `pending_sales_order_detail_${stamp}.xlsx`
        : view === "both"
          ? `pending_sales_order_items_${stamp}.xlsx`
          : `pending_sales_order_summary_${stamp}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  async split(
    id: string | number,
    form: SalesOrderFormValues,
    options: { status: string; reason?: string }
  ): Promise<any> {
    const customerDetails = form.customerId ? await this.getCustomerDetails(String(form.customerId)) : null;
    const { billToObj, shipToObj } = resolveBillShipObjects(form, customerDetails);
    const gstCategory =
      customerDetails?.gst_category ||
      customerDetails?.gstCategory ||
      (customerDetails?.gst_applicable || customerDetails?.gstApplicable ? "regular" : "unregistered");
    const sezLut = resolveSezLutSupply({
      customerGstCategory: gstCategory,
      transactionDate: form.orderDate,
    });
    const taxSupplyType = resolveTaxSupplyType(
      customerDetails?.source_warehouse?.state || billToObj?.state || "",
      shipToObj?.state || "",
    );
    const totals = calculateOrderTotalsSummary(form.lineItems, form.additionalExpenses ?? [], {
      sezLutApplies: sezLut.appliesLut,
      taxSupplyType,
    });
    const body = {
      reason: options.reason || "Quantity not available",
      customer_id: form.customerId,
      salesman_id: form.salesManId,
      order_date: form.orderDate ? new Date(form.orderDate).toISOString() : null,
      delivery_date: form.deliveryDate ? new Date(form.deliveryDate).toISOString() : null,
      status: mapFrontendStatusToBackend(options.status),
      remarks: form.remarks || null,
      source_warehouse_id: toUuidOrNull(form.warehouseId),
      bill_to: billToObj,
      ship_to: shipToObj,
      subtotal_amount: totals.netTotal,
      discount_amount: totals.productDiscountTotal + totals.expenseDiscountTotal,
      tax_amount: totals.totalGst,
      grand_total: totals.grandTotal,
      expenses: (form.additionalExpenses ?? []).map((exp) => {
        const isInter = (exp.igstAmount || 0) > 0;
        const gstPct = asNumber(exp.gstRate);
        return {
          charge_name: exp.expenseName,
          amount: exp.amount,
          gst_percent: gstPct,
          cgst_percentage: isInter ? 0 : gstPct / 2,
          cgst_amount: isInter ? 0 : exp.cgstAmount,
          sgst_percentage: isInter ? 0 : gstPct / 2,
          sgst_amount: isInter ? 0 : exp.sgstAmount,
          igst_percentage: isInter ? gstPct : 0,
          igst_amount: isInter ? exp.igstAmount : 0,
          total_amount: exp.totalAmount,
          remarks: exp.remarks || "",
        };
      }),
      items: form.lineItems
        .filter((line) => line.productId && line.quantity > 0)
        .map((line) => ({
          parent_item_id: toUuidOrNull(line.splitSourceLineId),
          product_id: line.productId,
          base_qty: line.quantity,
          quantity_type: line.quantityType,
          unit_price: line.unitPrice,
          ...mapLineDiscountForApi(line),
          ...mapLineSchemeForApi(line),
          gst_percentage: line.gstPercentage ?? 0,
          gst_amount: line.gstAmount,
          cgst_percentage: line.cgstPercentage ?? 0,
          cgst_amount: line.cgstAmount || 0,
          sgst_percentage: line.sgstPercentage ?? 0,
          sgst_amount: line.sgstAmount || 0,
          igst_percentage: line.igstPercentage ?? 0,
          igst_amount: line.igstAmount || 0,
          item_total: line.lineTotal,
          remarks: "",
        })),
    };

    const response = await axiosInstance.post(API_ENDPOINTS.SALES.SALES_ORDER.SPLIT(String(id)), body);
    return response.data?.data || {};
  },

  async createPackingList(payload: {
    source_type: string;
    source_id: string;
    warehouse_id: string;
    remarks?: string;
    products: Array<{
      source_item_id: string;
      batch_code: string;
      order_qty: number;
      available_inventory_id: string;
    }>;
  }): Promise<any> {
    const response = await axiosInstance.post(
      API_ENDPOINTS.WAREHOUSE.PACKING_LIST.CREATE,
      payload
    );
    return response.data?.data || {};
  },

  async getBatches(productId: string | number, warehouseId: string | number, quantityType?: string): Promise<any[]> {
    let url = `${API_ENDPOINTS.WAREHOUSE.PACKING_LIST.BATCHES}?product_id=${productId}&warehouse_id=${warehouseId}`;
    if (quantityType) {
      url += `&quantity_type=${quantityType}`;
    }
    const response = await axiosInstance.get(url);
    return response.data?.data || [];
  },

  async fetchPdfPreviewById(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ html: string; fileName: string }> {
    const response = await axiosInstance.get(
      API_ENDPOINTS.SALES.SALES_ORDER.PREVIEW(id),
      {
        signal,
        params: { _ts: Date.now() },
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      },
    );
    const data = (response.data as Record<string, any>)?.data || {};
    return {
      html: String(data.html || ""),
      fileName: String(data.fileName || "sales-order.pdf"),
    };
  },

  async downloadPdfFileById(id: string, signal?: AbortSignal): Promise<void> {
    const response = await axiosInstance.get(
      API_ENDPOINTS.SALES.SALES_ORDER.PDF(id),
      { responseType: "blob", signal },
    );
    const blob = response.data as Blob;
    const fileName = fileNameFromDisposition(
      response.headers?.["content-disposition"] as string | undefined,
      "sales-order.pdf",
    );
    triggerBlobDownload(blob, fileName);
  },

  async downloadPdfById(
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<void> {
    const { html, fileName } = await this.fetchPdfPreviewById(id, options?.signal);
    if (!html.trim()) {
      throw new Error("Empty Sales Order preview received from server.");
    }
    await openEditablePdfPreview({
      title: "Sales Order PDF Preview",
      initialData: { html },
      renderHtml: (data) => String(data.html || ""),
      enableDirectPreviewEditing: false,
      printButtonLabel: "Download SO PDF",
      outputFileName: fileName,
      onDownload: () => this.downloadPdfFileById(id, options?.signal),
    });
  },

  async fetchEmailPreviewById(
    id: string,
    signal?: AbortSignal,
  ): Promise<SalesOrderEmailPreview> {
    const response = await axiosInstance.get(
      API_ENDPOINTS.SALES.SALES_ORDER.EMAIL_PREVIEW(id),
      { signal },
    );
    const data = ((response.data as Record<string, unknown>)?.data ||
      {}) as Record<string, unknown>;
    return {
      to: asString(data.to) || null,
      subject: asString(data.subject),
      text: asString(data.text),
      html: asString(data.html),
      customerName: asString(data.customer_name),
      contactPerson: asString(data.contact_person),
      soNo: asString(data.so_no),
      soDate: asString(data.so_date),
      soAmount: asString(data.so_amount),
      attachmentFileName: asString(data.attachment_file_name),
      soStatus: asString(data.so_status) || null,
      canSend: Boolean(data.can_send),
      missingReason: asString(data.missing_reason) || undefined,
    };
  },

  async sendEmailById(
    id: string,
    options?: { to?: string; signal?: AbortSignal },
  ): Promise<{ to: string; soNo: string }> {
    const response = await axiosInstance.post(
      API_ENDPOINTS.SALES.SALES_ORDER.SEND_EMAIL(id),
      options?.to ? { to: options.to } : {},
      { signal: options?.signal },
    );
    const data = ((response.data as Record<string, unknown>)?.data ||
      {}) as Record<string, unknown>;
    return {
      to: asString(data.to),
      soNo: asString(data.so_no),
    };
  },
};
