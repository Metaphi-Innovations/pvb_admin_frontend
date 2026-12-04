import { axiosInstance } from "@/api/axios";
import { API_ENDPOINTS } from "@/api/endpoints";
import type { ApiResponse } from "@/types/api.types";
import type {
  InvoiceAppliedCnScheme,
  InvoiceLineItem,
  InvoiceRecord,
  InvoiceStatus,
} from "@/app/(app)/accounts/invoices/invoices-data";
import {
  calcLineAmounts,
  recalculateLineItem,
} from "@/app/(app)/accounts/invoices/invoices-data";
import type { InvoiceAdditionalExpense } from "@/app/(app)/accounts/invoices/invoice-additional-expenses";
import { resolveProductSkuDisplay } from "@/lib/accounts/product-sku";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type SalesInvoiceBackendType = "SALES" | "DIRECT_SERVICE" | "STOCK_TRANSFER";
export type SalesInvoiceBackendStatus =
  | "DRAFT"
  | "POSTED"
  | "CANCELLED"
  | "REVERSED";

export type SiNumberParams = {
  warehouseId?: string | null;
  state?: string | null;
  /** STOCK_TRANSFER → ST/ series; omit for normal SI/ */
  invoiceType?: string | null;
};

export type ListSalesInvoicesQuery = {
  page?: number;
  page_size?: number;
  search?: string;
  customer_id?: string;
  warehouse_id?: string;
  invoice_type?: SalesInvoiceBackendType;
  status?: SalesInvoiceBackendStatus;
  from_date?: string;
  to_date?: string;
  financial_year_id?: string;
};

export type EligibleDispatchesQuery = {
  page?: number;
  page_size?: number;
  search?: string;
  warehouse_id?: string;
  from_date?: string;
  to_date?: string;
};

export type AdditionalChargeInput = {
  charge_name: string;
  ledger_id: string;
  /** Required when gst_applicable is true. */
  hsn_id?: string | null;
  amount: number | string;
  gst_applicable?: boolean;
  gst_rate?: number | string;
  remarks?: string | null;
  charge_source: "ORDER" | "INVOICE";
  /** Optional — legacy / source master link only. */
  additional_charge_id?: string | null;
  /** ADD (default) or DEDUCT (invoice-level discount). */
  charge_effect?: "ADD" | "DEDUCT";
};

export type DispatchLineItemOverride = {
  dispatch_item_id?: string;
  product_id?: string;
  discount_percentage?: number | string | null;
  discount_amount?: number | string | null;
  /** Manual discount on the line total after scheme (scheme itself is never sent). */
  manual_discount_type?: "Percentage" | "Flat" | null;
  manual_discount_value?: number | string | null;
  rate?: number | string | null;
};

export function toDispatchLineItemOverride(l: InvoiceLineItem): DispatchLineItemOverride {
  const common = {
    dispatch_item_id: l.dispatchItemId || undefined,
    product_id: l.productId ? String(l.productId) : undefined,
    rate: l.unitPrice != null ? Number(l.unitPrice) : undefined,
  };
  if (l.discountMode === "split") {
    return {
      ...common,
      manual_discount_type: l.manualDiscountType ?? "Percentage",
      manual_discount_value: Number(l.manualDiscountValue || 0),
    };
  }
  return {
    ...common,
    discount_percentage: l.discountPct != null ? Number(l.discountPct) : undefined,
    discount_amount: calcLineAmounts(l).discountAmt,
  };
}

export type CreateFromDispatchPayload = {
  invoice_date: string;
  due_date?: string | null;
  narration?: string | null;
  remarks?: string | null;
  transporter?: string | null;
  transporter_id?: string | null;
  transport_mode?: string | null;
  vehicle_number?: string | null;
  vehicle_type?: string | null;
  lr_number?: string | null;
  lr_date?: string | null;
  transport_doc_number?: string | null;
  transport_doc_date?: string | null;
  approx_distance?: number | string | null;
  /** Operational only — not used for E-Way Bill. */
  secondary_transporter_name?: string | null;
  irn_number?: string | null;
  acknowledgement_number?: string | null;
  acknowledgement_date?: string | null;
  signed_qr_code?: string | null;
  einvoice_status?: string | null;
  eway_bill_number?: string | null;
  eway_bill_date?: string | null;
  eway_bill_valid_upto?: string | null;
  eway_bill_status?: string | null;
  eway_bill_qr_code?: string | null;
  additional_charges?: AdditionalChargeInput[];
  round_off_amount?: number | string | null;
  line_item_overrides?: DispatchLineItemOverride[];
  /** Near Expiry / Special — when set, automatic schemes are skipped. */
  selected_cn_scheme_id?: string | null;
  /** Bank account printed on Tax Invoice PDF. */
  bank_account_id?: string | null;
};

/** Post-generation edit of transporter / vehicle / LR fields only. */
export type UpdateTransportDetailsPayload = {
  transporter?: string | null;
  transporter_id?: string | null;
  transport_mode?: string | null;
  vehicle_number?: string | null;
  vehicle_type?: string | null;
  lr_number?: string | null;
  lr_date?: string | null;
  transport_doc_number?: string | null;
  transport_doc_date?: string | null;
  approx_distance?: number | string | null;
  /** Operational only — not used for E-Way Bill. */
  secondary_transporter_name?: string | null;
};

export type UpdateTransportDetailsResult = {
  sales_invoice_id: string;
  invoice_number: string;
  dispatch: {
    id: string;
    transporter?: string | null;
    transporter_id?: string | null;
    transport_mode?: string | null;
    vehicle_number?: string | null;
    vehicle_type?: string | null;
    lr_number?: string | null;
    lr_date?: string | null;
    transport_doc_number?: string | null;
    transport_doc_date?: string | null;
    approx_distance?: number | string | null;
    secondary_transporter_name?: string | null;
  };
  eway_bill_stale_warning?: boolean;
};

export type DirectServiceItemInput = {
  service_ledger_id: string;
  service_name: string;
  sac_id: string;
  quantity?: number | string;
  rate: number | string;
  discount_percentage?: number | string | null;
  discount_amount?: number | string | null;
  gst_rate?: number | string;
  narration?: string | null;
};

export type CreateDirectServicePayload = {
  invoice_date: string;
  due_date?: string | null;
  warehouse_id: string;
  customer_id: string;
  narration?: string | null;
  remarks?: string | null;
  save_as_draft?: boolean;
  items: DirectServiceItemInput[];
  additional_charges?: AdditionalChargeInput[];
  round_off_amount?: number | string | null;
  /** Bank account printed on invoice PDF. */
  bank_account_id?: string | null;
};

export type CancelSalesInvoicePayload = {
  reason: string;
  reversal_date?: string;
};

export type SalesInvoiceCreateResult = {
  sales_invoice_id: string;
  invoice_number: string;
  invoice_type: SalesInvoiceBackendType;
  status: SalesInvoiceBackendStatus;
  invoice_amount: string;
  accounting_voucher_id?: string;
  voucher_number?: string;
  already_posted?: boolean;
  cn_scheme?: {
    applied: boolean;
    scheme_id: string | null;
    scheme_type: string | null;
    pending_credit_note_id: string | null;
    skipped_reason?: string;
  } | null;
};

export type EligibleInvoiceCnSchemeOffer = {
  scheme_id: string;
  scheme_code: string;
  scheme_name: string;
  scheme_type: "NEAR_EXPIRY" | "SPECIAL_SCHEME";
  run_mode: "AUTOMATIC" | "MANUAL";
  will_auto_apply: boolean;
  based_on?: "SALES_AMOUNT" | "SALES_QUANTITY" | null;
  /** Special qty only — Piece (Unit Qty) or KG_LTR (Quantity Base). */
  quantity_uom?: "Piece" | "KG_LTR" | null;
  evaluation_scope?: "PER_INVOICE" | "SCHEME_PERIOD" | null;
  discount_type: "Percentage" | "Flat" | null;
  discount_value: number | null;
  estimated_benefit_amount: number;
  summary: string;
  qualifying_lines: Array<{
    product_id: string;
    product_code: string;
    product_name: string;
    quantity: number;
    taxable_amount: number;
    batch_number?: string | null;
    batch_expiry_date?: string | null;
    remaining_expiry_days?: number | null;
    line_benefit_amount: number;
  }>;
  /** Special only — products counted toward the combined threshold (display). */
  contributing_products?: Array<{
    product_id: string;
    product_code: string;
    product_name: string;
    quantity: number;
    taxable_amount: number;
  }>;
  /** Special only — combined qty or ₹ achieved on this invoice. */
  achievement_value?: number | null;
  /** Special only — minimum qty or ₹ for the matched threshold / slab. */
  min_required_value?: number | null;
};

export type EligibleInvoiceCnSchemesResult = {
  schemes: EligibleInvoiceCnSchemeOffer[];
  default_auto_scheme_id: string | null;
};

export type SalesInvoiceCancelResult = {
  sales_invoice_id: string;
  status: SalesInvoiceBackendStatus;
  reversal_voucher_id?: string;
  reversal_voucher_number?: string;
  already_reversed?: boolean;
};

export type GenerateIrnResult = {
  already_generated: boolean;
  sales_invoice_id: string;
  invoice_number?: string;
  irn_number: string;
  acknowledgement_number?: string | null;
  acknowledgement_date?: string | null;
  signed_qr_code?: string | null;
  einvoice_status?: string | null;
};

export type GenerateEwayBillResult = {
  already_generated: boolean;
  sales_invoice_id: string;
  invoice_number?: string;
  irn_number?: string | null;
  eway_bill_number: string;
  eway_bill_date?: string | Date | null;
  eway_bill_valid_upto?: string | Date | null;
  eway_bill_status?: string | null;
  eway_bill_qr_code?: string | null;
};

export type CancelEwayBillResult = {
  already_cancelled: boolean;
  sales_invoice_id: string;
  invoice_number?: string;
  irn_number?: string | null;
  eway_bill_number?: string | null;
  eway_bill_date?: string | Date | null;
  eway_bill_valid_upto?: string | Date | null;
  eway_bill_status?: string | null;
  eway_bill_qr_code?: string | null;
};

export type CancelEwayBillInput = {
  cancelRsnCode: 1 | 2 | 3 | 4;
  cancelRmrk?: string;
};

export type PreviewEwayBillResult = {
  already_generated: boolean;
  flow: "by_irn" | "standalone";
  sales_invoice_id?: string;
  invoice_number?: string;
  irn_number?: string | null;
  /** Dispatch-level standalone EWB (same-GSTIN stock transfer). */
  dispatch_id?: string;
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

export type EligibleDispatchDto = {
  dispatch_id: string;
  dispatch_number: string;
  dispatch_date: string;
  status: string;
  source_type: string;
  source_id: string | null;
  warehouse_id: string;
  warehouse_name?: string | null;
  customer_id: string | null;
  customer_name?: string | null;
  item_count: number;
  total_qty: string | number;
};

export type SalesInvoiceListDto = {
  sales_invoice_id: string;
  sr_no?: string | number;
  invoice_number: string;
  invoice_date: string;
  due_date?: string | null;
  invoice_type: SalesInvoiceBackendType;
  status: SalesInvoiceBackendStatus;
  invoice_amount: string | number;
  taxable_amount?: string | number;
  gst_amount?: string | number;
  warehouse_id: string;
  customer_id?: string | null;
  dispatch_id?: string | null;
  destination_warehouse_id?: string | null;
  irn_number?: string | null;
  einvoice_status?: string | null;
  acknowledgement_number?: string | null;
  acknowledgement_date?: string | null;
  signed_qr_code?: string | null;
  eway_bill_number?: string | null;
  eway_bill_date?: string | null;
  eway_bill_valid_upto?: string | null;
  eway_bill_status?: string | null;
  eway_bill_qr_code?: string | null;
  dispatch?: {
    dispatch_number?: string | null;
    dispatch_date?: string | null;
    status?: string | null;
    source_id?: string | null;
    source_type?: string | null;
    transporter?: string | null;
    transporter_id?: string | null;
    transport_mode?: string | null;
    vehicle_number?: string | null;
    vehicle_type?: string | null;
    lr_number?: string | null;
    lr_date?: string | null;
    transport_doc_number?: string | null;
    transport_doc_date?: string | null;
    approx_distance?: number | string | null;
    secondary_transporter_name?: string | null;
    pod_date?: string | null;
    pod_attachment_url?: string | null;
    lr_receipt_attachment_url?: string | null;
  } | null;
  narration?: string | null;
  remarks?: string | null;
  cancellation_reason?: string | null;
  customer?: {
    customer_id: string;
    customer_code?: string | null;
    customer_name?: string | null;
    pan_no?: string | null;
  } | null;
  warehouse?: {
    warehouse_id: string;
    warehouse_name?: string | null;
  } | null;
  customer_snapshot?: Record<string, unknown> | null;
  warehouse_snapshot?: Record<string, unknown> | null;
  destination_warehouse_snapshot?: Record<string, unknown> | null;
  dispatch_number?: string | null;
  /** Linked dispatch date (material left warehouse). */
  dispatch_date?: string | null;
  /** Linked dispatch workflow status (e.g. DISPATCHED, INVOICE_GENERATED, DELIVERED). */
  dispatch_status?: string | null;
  sales_order?: {
    sales_order_id?: string | null;
    so_number?: string | null;
    /** Promised / requested SO delivery date. */
    delivery_date?: string | null;
    salesperson_name?: string | null;
  } | null;
  stock_transfer?: {
    stock_transfer_id?: string | null;
    transfer_no?: string | null;
    salesperson_name?: string | null;
  } | null;
  sample_order?: {
    sample_order_id?: string | null;
    order_no?: string | null;
  } | null;
  total_quantity?: number | string | null;
  can_cancel?: boolean;
  cancel_blocked_reason?: string | null;
  cancel_blockers?: string[];
  /** From AccountingOpenItem — receipt/CN settlements against this invoice. */
  payment_status?: "PAID" | "UNPAID" | "PARTIAL" | string;
  amount_received?: string | number;
  outstanding_amount?: string | number;
};

export type SalesInvoiceDetailDto = SalesInvoiceListDto & {
  items?: Array<Record<string, unknown>>;
  additional_charges?: Array<Record<string, unknown>>;
  dispatch?: {
    id: string;
    dispatch_number?: string | null;
    dispatch_date?: string | null;
    source_id?: string | null;
    source_type?: string | null;
    transporter?: string | null;
    transporter_id?: string | null;
    transport_mode?: string | null;
    vehicle_number?: string | null;
    vehicle_type?: string | null;
    lr_number?: string | null;
    lr_date?: string | null;
    transport_doc_number?: string | null;
    transport_doc_date?: string | null;
    approx_distance?: number | string | null;
    secondary_transporter_name?: string | null;
    pod_date?: string | null;
    pod_attachment_url?: string | null;
    lr_receipt_attachment_url?: string | null;
  } | null;
  billing_address_snapshot?: Record<string, unknown> | null;
  shipping_address_snapshot?: Record<string, unknown> | null;
  place_of_supply_state_code?: string | null;
  place_of_supply_snapshot?: Record<string, unknown> | null;
  is_interstate?: boolean;
  gross_amount?: string | number;
  product_discount_amount?: string | number;
  additional_charge_amount?: string | number;
  cgst_amount?: string | number;
  sgst_amount?: string | number;
  igst_amount?: string | number;
  round_off_amount?: string | number;
  acknowledgement_number?: string | null;
  acknowledgement_date?: string | null;
  signed_qr_code?: string | null;
  accounting_voucher?: {
    accounting_voucher_id?: string;
    voucher_number?: string | null;
    status?: string | null;
    party_ledger_id?: string | null;
  } | null;
  customer_ledger_id?: string | null;
  salesperson_name?: string | null;
  /** Present on STOCK_TRANSFER invoices when backend includes relation fields. */
  stock_transfer_id?: string | null;
  destination_warehouse_id?: string | null;
  destination_warehouse_snapshot?: Record<string, unknown> | null;
  destination_warehouse_gst_snapshot?: Record<string, unknown> | null;
  source_warehouse_gst_snapshot?: Record<string, unknown> | null;
  warehouse_gst_snapshot?: Record<string, unknown> | null;
  stock_transfer?: {
    stock_transfer_id?: string;
    transfer_no?: string | null;
    salesperson_name?: string | null;
  } | null;
  /** Nested statutory blocks from Sales Invoice View API. */
  einvoice?: {
    applicable: boolean;
    status: string;
    reason?: string;
  } | null;
  ewayBill?: {
    status: string;
    eway_bill_number?: string | null;
    eway_bill_date?: string | Date | null;
    eway_bill_valid_upto?: string | Date | null;
    eway_bill_qr_code?: string | null;
  } | null;
  applied_cn_scheme_id?: string | null;
  applied_cn_scheme_snapshot?: Record<string, unknown> | null;
  exclude_from_turnover_discount?: boolean;
  exclude_from_cash_discount?: boolean;
  bank_account_id?: string | null;
  bank_account_snapshot?: {
    bank_account_id?: string | null;
    bank_name?: string | null;
    account_holder_name?: string | null;
    account_number?: string | null;
    ifsc_code?: string | null;
    branch_name?: string | null;
  } | null;
};

export type PrepareDispatchInvoiceDto = {
  dispatch: {
    dispatch_id: string;
    dispatch_number: string;
    dispatch_date: string;
    status: string;
    source_type: string;
    source_id: string | null;
    transporter?: string | null;
    transporter_id?: string | null;
    transport_mode?: string | null;
    vehicle_number?: string | null;
    vehicle_type?: string | null;
    lr_number?: string | null;
    lr_date?: string | null;
    transport_doc_number?: string | null;
    transport_doc_date?: string | null;
    approx_distance?: number | string | null;
    secondary_transporter_name?: string | null;
    remarks?: string | null;
  };
  sales_order: {
    sales_order_id: string;
    so_number: string | null;
    order_date?: string | null;
    salesperson_name?: string | null;
  } | null;
  customer: Record<string, unknown>;
  customer_ledger_id?: string | null;
  warehouse: Record<string, unknown>;
  warehouse_gst?: Record<string, unknown> | null;
  source_warehouse_gst?: Record<string, unknown> | null;
  destination_warehouse_gst?: Record<string, unknown> | null;
  stock_transfer?: {
    stock_transfer_id: string;
    transfer_no: string | null;
    transport_details?: Record<string, unknown> | string | null;
    distance_km?: number | null;
    from_warehouse?: {
      warehouse_id: string;
      warehouse_name: string;
      state?: string | null;
      gst_number?: string | null;
      address?: string | null;
      city?: string | null;
      pincode?: string | null;
    } | null;
    to_warehouse?: {
      warehouse_id: string;
      warehouse_name: string;
      state?: string | null;
      gst_number?: string | null;
      address?: string | null;
      city?: string | null;
      pincode?: string | null;
    } | null;
  } | null;
  place_of_supply?: Record<string, unknown> | null;
  billing_address?: Record<string, unknown> | null;
  shipping_address?: Record<string, unknown> | null;
  items: Array<{
    dispatch_item_id: string;
    product_id: string;
    product_code?: string | null;
    /** Product Master SKU (prefer over product_code for display). */
    sku?: string | null;
    product_name?: string | null;
    batch_id?: string | null;
    batch_no?: string | null;
    manufacture_date?: string | null;
    expiry_date?: string | null;
    unit_per_packing?: number | null;
    qty_in_case?: number | null;
    salesperson_name?: string | null;
    quantity: string;
    quantity_type?: string | null;
    unit_price?: string | null;
    discount_amount?: string | null;
    discount_percentage?: string | null;
    /** "split" = Sales Order line: scheme (read-only) + manual discount. */
    discount_mode?: "split" | null;
    /** Product Discount ₹ for the whole dispatched line. */
    scheme_discount_line_amount?: string | null;
    manual_discount_type?: "Percentage" | "Flat" | null;
    manual_discount_value?: string | null;
    manual_discount_amount?: string | null;
    scheme_id?: string | null;
    scheme_code?: string | null;
    scheme_name?: string | null;
    scheme_discount_type?: string | null;
    scheme_discount_value?: string | null;
    scheme_discount_amount?: string | null;
    gst_rate?: string | null;
    hsn_id?: string | null;
    hsn_code?: string | null;
    unit_cost?: string | null;
    /** Stock Transfer: authoritative transfer cost from Stock Transfer item. */
    cp_price?: string | null;
    source_item_id?: string | null;
  }>;
  suggested_additional_charges: Array<{
    sales_order_expense_id: string;
    stock_transfer_expense_id?: string | null;
    charge_name: string;
    amount: string;
    gst_percent: string | null;
    charge_source: "ORDER";
    matched_additional_charge_id: string | null;
    matched_ledger_id: string | null;
    matched_ledger_code: string | null;
    matched_ledger_name: string | null;
    gst_applicable: boolean | null;
    default_gst_rate: string | null;
    mapping_ok: boolean;
    hsn_id?: string | null;
    hsn_code?: string | null;
    suggested_hsn_id?: string | null;
    suggested_hsn_sac_code?: string | null;
  }>;
  totals?: DispatchInvoiceTotalsPreview;
};

export type DispatchInvoiceTotalsPreview = {
  gross_amount: string;
  product_discount_amount: string;
  taxable_amount: string;
  additional_charge_amount: string;
  cgst_amount: string;
  sgst_amount: string;
  igst_amount: string;
  gst_amount: string;
  round_off_amount: string;
  invoice_amount: string;
};

export function readTransportDistanceKm(
  transportDetails: unknown,
): number | null {
  if (!transportDetails) return null;
  if (typeof transportDetails === "string") {
    const trimmed = transportDetails.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isFinite(n) && n > 0 ? n : null;
    }
    return null;
  }
  if (typeof transportDetails !== "object" || Array.isArray(transportDetails)) {
    return null;
  }
  const record = transportDetails as Record<string, unknown>;
  for (const key of ["distance_km", "distanceKm", "distance", "km"]) {
    const raw = record[key];
    if (raw == null || raw === "") continue;
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const details = record.details;
  if (typeof details === "string") {
    const trimmed = details.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isFinite(n) && n > 0 ? n : null;
    }
  }
  return null;
}

export function readWarehouseGstin(
  ...sources: Array<
    | {
        gst_number?: string | null;
        gstNumber?: string | null;
        gstin?: string | null;
        gstin_no?: string | null;
      }
    | Record<string, unknown>
    | null
    | undefined
  >
): string {
  for (const source of sources) {
    if (!source) continue;
    const value =
      source.gst_number ??
      source.gstNumber ??
      source.gstin ??
      source.gstin_no;
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return "";
}

export function resolvePreparePlaceOfSupply(
  pos: Record<string, unknown> | null | undefined,
  billing?: Record<string, unknown> | null,
  shipping?: Record<string, unknown> | null,
): string {
  const snap = (pos?.placeOfSupplySnapshot ||
    pos?.place_of_supply_snapshot) as Record<string, unknown> | undefined;
  return asString(
    pos?.placeOfSupplyStateName ||
      pos?.place_of_supply_state_name ||
      snap?.state_name ||
      billing?.state ||
      shipping?.state ||
      "",
  );
}

/** Backend Place of Supply interstate flag from prepare-dispatch (camel or snake). */
export function resolvePreparePlaceOfSupplyInterstate(
  pos: Record<string, unknown> | null | undefined,
): boolean | null {
  if (!pos) return null;
  const snap = (pos.placeOfSupplySnapshot ||
    pos.place_of_supply_snapshot) as Record<string, unknown> | undefined;
  const candidates = [
    pos.isInterstate,
    pos.is_interstate,
    snap?.is_interstate,
    snap?.isInterstate,
  ];
  for (const value of candidates) {
    if (typeof value === "boolean") return value;
  }
  return null;
}

export function mapPrepareDispatchItemsToLineItems(
  items: PrepareDispatchInvoiceDto["items"],
  dispatchNumber: string,
  salespersonName?: string | null,
): InvoiceLineItem[] {
  const sp = salespersonName?.trim() || "";
  return (items || []).map((item, index) => {
    const qty = Number(item.quantity || 0);
    // ST: prefer cp_price (Stock Transfer item), then unit_price/unit_cost (batch).
    // Sales: unit_price from SO.
    const rate = Number(
      (item as { cp_price?: string | null }).cp_price ||
        item.unit_price ||
        item.unit_cost ||
        0,
    );
    const cpMissing = !(rate > 0);
    const discountPct = Number(item.discount_percentage || 0);
    const discountAmt = Number(item.discount_amount || 0);
    const gstPercent = Number(item.gst_rate || 18);
    const unitPerPacking =
      item.unit_per_packing != null ? Number(item.unit_per_packing) : null;
    const qtyInCaseFromApi =
      item.qty_in_case != null ? Number(item.qty_in_case) : null;
    const qtyInCase =
      qtyInCaseFromApi != null && qtyInCaseFromApi > 0
        ? qtyInCaseFromApi
        : qty > 0 && unitPerPacking != null && unitPerPacking > 1
          ? qty / unitPerPacking
          : qty > 0
            ? qty
            : null;
    const schemeType = String(item.scheme_discount_type || "").toLowerCase();
    const schemeValue = Number(item.scheme_discount_value || 0);
    const schemeAmtPerUnit = Number(item.scheme_discount_amount || 0);
    const hasScheme = Boolean(item.scheme_id || schemeValue > 0 || schemeAmtPerUnit > 0);
    const isSplit = item.discount_mode === "split";
    const schemeIsFlat =
      schemeType === "flat" || schemeType === "rupees" || schemeType === "fixed amount";
    // Mirrors backend resolveSchemeDiscountAmount: % only when a % value exists, else ₹/unit.
    const schemeDiscountType = !hasScheme
      ? undefined
      : !schemeIsFlat && schemeValue > 0
        ? ("Percentage" as const)
        : schemeAmtPerUnit > 0
          ? ("Rupees" as const)
          : schemeIsFlat
            ? ("Rupees" as const)
            : ("Percentage" as const);
    const schemeDiscountPercent =
      schemeDiscountType === "Percentage"
        ? schemeValue > 0
          ? schemeValue
          : isSplit
            ? 0
            : discountPct
        : 0;
    const manualType = item.manual_discount_type ?? "Percentage";
    return recalculateLineItem({
      ...(isSplit
        ? {
            discountMode: "split" as const,
            schemeLineAmount: Number(item.scheme_discount_line_amount || 0),
            manualDiscountType: manualType,
            manualDiscountValue: Number(item.manual_discount_value || 0),
            manualDiscountAmount: Number(item.manual_discount_amount || 0),
          }
        : {}),
      id: item.dispatch_item_id || `line-${index}`,
      productId: null,
      productUuid: item.product_id || null,
      productCode: resolveProductSkuDisplay(item.sku),
      productName: item.product_name || "—",
      description: `Dispatch Ref: ${dispatchNumber}`,
      hsn: item.hsn_code || "—",
      qty,
      unit: item.quantity_type || "PCS",
      unitPrice: cpMissing ? 0 : rate,
      discountPct,
      discountAmt: discountAmt > 0 ? discountAmt : undefined,
      taxPct: gstPercent,
      amount: qty * (cpMissing ? 0 : rate),
      batchNo: item.batch_no || "—",
      batchId: item.batch_id || undefined,
      manufacturingDate: asDateOnly(item.manufacture_date) || undefined,
      expiryDate: asDateOnly(item.expiry_date) || undefined,
      qtyInCase: qtyInCase != null && qtyInCase > 0 ? qtyInCase : null,
      salesperson: item.salesperson_name?.trim() || sp || undefined,
      dispatchReadyQty: qty,
      dispatchItemId: item.dispatch_item_id || undefined,
      schemeCode: item.scheme_code || undefined,
      schemeName: item.scheme_name || undefined,
      schemeDiscountPercent: hasScheme ? schemeDiscountPercent : undefined,
      schemeDiscountAmount: hasScheme ? schemeAmtPerUnit : undefined,
      schemeDiscountType,
      schemeApplied: hasScheme ? "Yes" : "No",
      costPrice: cpMissing ? 0 : rate,
      costPriceSource: cpMissing
        ? "Cost Price not available"
        : (item as { cp_price?: string | null }).cp_price
          ? "Stock Transfer · CP"
          : "Inventory batch · unit cost",
      cpMissing,
    });
  });
}

export type PaginatedResult<T> = {
  page: number;
  page_size: number;
  total: number;
  results: T[];
};

export type SalesInvoiceKindFromApi =
  | "sales_order"
  | "stock_transfer"
  | "sample_order"
  | "service";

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

function mapBackendPaymentStatus(
  value: string | null | undefined,
  amountReceived: number,
  grandTotal: number,
  invoiceStatus: InvoiceStatus,
): InvoiceRecord["paymentStatus"] {
  if (invoiceStatus === "cancelled") return "paid";
  const key = String(value ?? "").toUpperCase();
  if (key === "PAID") return "paid";
  if (key === "PARTIAL" || key === "PARTIALLY_PAID") return "partially_paid";
  if (key === "UNPAID") return "unpaid";
  if (amountReceived <= 0) return "unpaid";
  if (amountReceived >= grandTotal - 0.0001) return "paid";
  return "partially_paid";
}

function asDateOnly(value: unknown): string {
  const raw = asString(value);
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

function unwrapData<T>(response: { data?: ApiResponse<T> | T }): T {
  const body = response.data as ApiResponse<T> | T | undefined;
  if (
    body &&
    typeof body === "object" &&
    "data" in body &&
    (body as ApiResponse<T>).data !== undefined
  ) {
    return (body as ApiResponse<T>).data as T;
  }
  return body as T;
}

function extractErrorMessage(error: unknown, fallback: string): string {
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

function snapshotStr(
  snapshot: Record<string, unknown> | null | undefined,
  ...keys: string[]
): string {
  if (!snapshot) return "";
  for (const key of keys) {
    const v = snapshot[key];
    if (v != null && String(v).trim()) return String(v).trim();
  }
  return "";
}

function statutoryStatus(
  stored: string | null | undefined,
  hasDocument: boolean,
): string {
  const raw = String(stored || "").trim().toLowerCase();
  if (raw) return raw;
  return hasDocument ? "generated" : "not_generated";
}

function formatAddressSnapshot(
  snapshot: Record<string, unknown> | null | undefined,
): string {
  if (!snapshot) return "";
  const single = snapshotStr(
    snapshot,
    "address",
    "full_address",
    "line1",
    "address_line_1",
    "registered_gst_address",
    "billing_address",
    "shipping_address",
  );
  if (single) return single;

  const parts = [
    snapshot.address_line_1 ?? snapshot.addressLine1,
    snapshot.address_line_2 ?? snapshot.addressLine2,
    snapshot.city,
    snapshot.state,
    snapshot.pincode,
  ]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean);
  return parts.join(", ");
}

function mapBackendStatusToFrontend(status: string | undefined): InvoiceStatus {
  const s = asString(status).toUpperCase();
  if (s === "CANCELLED" || s === "REVERSED") return "cancelled";
  if (s === "POSTED") return "sent";
  if (s === "DRAFT") return "draft";
  return "draft";
}

export function mapInvoiceTypeToKind(
  invoiceType: string | undefined,
  sourceType?: string | null,
): SalesInvoiceKindFromApi {
  const t = asString(invoiceType).toUpperCase();
  if (t === "DIRECT_SERVICE") return "service";
  if (t === "STOCK_TRANSFER") return "stock_transfer";
  const src = asString(sourceType).toLowerCase();
  if (src.includes("sample")) return "sample_order";
  if (src.includes("stock")) return "stock_transfer";
  return "sales_order";
}

export function tabToInvoiceType(
  tab: SalesInvoiceKindFromApi | "all",
): SalesInvoiceBackendType | undefined {
  if (tab === "service") return "DIRECT_SERVICE";
  if (tab === "stock_transfer") return "STOCK_TRANSFER";
  if (tab === "sales_order" || tab === "sample_order") return "SALES";
  return undefined;
}

function mapBackendLineItem(
  raw: Record<string, unknown>,
  idx: number,
): InvoiceLineItem {
  const productSnap = (raw.product_snapshot || {}) as Record<string, unknown>;
  const sacSnap = (raw.sac_snapshot || {}) as Record<string, unknown>;
  const hsnSnap = (raw.hsn_snapshot || {}) as Record<string, unknown>;
  const batchSnap = (raw.batch_snapshot || {}) as Record<string, unknown>;
  const uomSnap = (raw.uom_snapshot || {}) as Record<string, unknown>;
  const qty = asNumber(raw.quantity);
  const rate = asNumber(raw.rate);
  const discountPct = asNumber(raw.discount_percentage);
  const gstPct = asNumber(raw.gst_rate);
  const taxable = asNumber(raw.taxable_amount);
  const lineTotal = asNumber(raw.line_total);
  const serviceName = asString(raw.service_name);
  const unitPerPacking = asNumber(
    raw.unit_per_packing ??
      productSnap.unit_per_packing ??
      productSnap.unitPerPacking,
  );
  const qtyInCaseRaw = asNumber(raw.qty_in_case);
  const qtyInCase =
    qtyInCaseRaw > 0
      ? qtyInCaseRaw
      : qty > 0 && unitPerPacking > 1
        ? qty / unitPerPacking
        : qty > 0
          ? qty
          : 0;
  const salesperson =
    asString(raw.salesperson_name) ||
    asString(raw.salesperson) ||
    asString(productSnap.salesperson_name);
  const productName =
    serviceName ||
    asString(productSnap.product_name) ||
    asString(productSnap.productName) ||
    `Line ${idx + 1}`;

  const schemeSnap = (raw.scheme_snapshot || {}) as Record<string, unknown>;
  const rawManualType = asString(raw.manual_discount_type);
  const manualType =
    rawManualType === "Flat" || rawManualType === "Percentage"
      ? rawManualType
      : undefined;
  const hasSchemeId = Boolean(asString(raw.scheme_id));
  const hasSplitDiscount =
    raw.scheme_discount_amount != null || manualType != null || hasSchemeId;
  const schemeLineAmount = asNumber(raw.scheme_discount_amount);
  const hasSchemeOnLine = hasSchemeId || schemeLineAmount > 0;
  const snapSchemeType = asString(schemeSnap.discount_type).toLowerCase();
  const snapSchemeValue = asNumber(schemeSnap.discount_value);

  const serviceLedger = raw.service_ledger as
    | { ledger_id?: string; ledger_code?: string; ledger_name?: string }
    | null
    | undefined;
  const incomeLedgerCode =
    asString(serviceLedger?.ledger_code) ||
    asString((raw as { service_ledger_code?: string }).service_ledger_code);
  const incomeLedgerName =
    asString(serviceLedger?.ledger_name) ||
    asString((raw as { service_ledger_name?: string }).service_ledger_name);
  const sacId =
    asString(raw.sac_id) ||
    asString(sacSnap.id || sacSnap.sac_id) ||
    null;

  return {
    id: asString(raw.sales_invoice_item_id || raw.id || `line-${idx}`),
    productId: null,
    productUuid:
      asString(raw.product_id) ||
      asString(productSnap.product_id) ||
      null,
    productName,
    productCode: resolveProductSkuDisplay(
      productSnap.sku as string | undefined,
      productSnap.product_sku as string | undefined,
      productSnap.SKU as string | undefined,
      (raw as { sku?: string | null }).sku,
      (raw.product as { sku?: string | null } | null | undefined)?.sku,
    ),
    description: asString(raw.narration) || productName,
    hsn:
      asString(hsnSnap.hsnCode || hsnSnap.hsn_code) ||
      asString(sacSnap.hsnCode || sacSnap.hsn_code || sacSnap.code) ||
      "",
    sacId,
    incomeLedgerCode: incomeLedgerCode || undefined,
    incomeLedgerName: incomeLedgerName || undefined,
    qty,
    unit: asString(uomSnap.label || uomSnap.uom || uomSnap.unit || raw.quantity_type) || "NOS",
    unitPrice: rate,
    discountPct,
    taxPct: gstPct,
    amount: lineTotal || taxable,
    cgstAmount: asNumber(raw.cgst_amount),
    sgstAmount: asNumber(raw.sgst_amount),
    igstAmount: asNumber(raw.igst_amount),
    batchNo: asString(batchSnap.batch_no || batchSnap.batch_code || batchSnap.batchNo),
    manufacturingDate: asDateOnly(
      batchSnap.manufacture_date || batchSnap.mfg_date || batchSnap.manufacturingDate,
    ),
    expiryDate: asDateOnly(batchSnap.expiry_date || batchSnap.expiryDate),
    qtyInCase: qtyInCase > 0 ? qtyInCase : null,
    salesperson: salesperson || undefined,
    ...(hasSplitDiscount
      ? {
          schemeCode: asString(schemeSnap.scheme_code) || undefined,
          schemeName: asString(schemeSnap.scheme_name) || undefined,
          schemeApplied: hasSchemeOnLine ? ("Yes" as const) : ("No" as const),
          ...(snapSchemeType === "flat" || snapSchemeType === "rupees"
            ? {
                schemeDiscountType: "Rupees" as const,
                schemeDiscountAmount: snapSchemeValue,
              }
            : snapSchemeValue > 0
              ? {
                  schemeDiscountType: "Percentage" as const,
                  schemeDiscountPercent: snapSchemeValue,
                }
              : {}),
          schemeLineAmount: schemeLineAmount,
          manualDiscountType: manualType,
          manualDiscountValue: asNumber(raw.manual_discount_value),
          manualDiscountAmount: asNumber(raw.manual_discount_amount),
          finalRate:
            qty > 0
              ? Math.round(((qty * rate - schemeLineAmount) / qty) * 100) / 100
              : rate,
        }
      : {
          schemeDiscountPercent: discountPct,
          schemeDiscountAmount: asNumber(raw.discount_amount),
          schemeApplied:
            asNumber(raw.discount_amount) > 0 ? ("Yes" as const) : ("No" as const),
        }),
  };
}

function mapBackendAdditionalCharge(
  raw: Record<string, unknown>,
  idx: number,
): InvoiceAdditionalExpense {
  const snap = (raw.additional_charge_snapshot || {}) as Record<string, unknown>;
  const ledgerSnap = (raw.ledger_snapshot || {}) as Record<string, unknown>;
  const hsnSnap = (raw.hsn_snapshot || {}) as Record<string, unknown>;
  const gstPct = asNumber(raw.gst_rate);
  const chargeName =
    asString(raw.charge_name) ||
    asString(snap.charge_name || snap.chargeName) ||
    "Other Charges";
  const ledgerId =
    asString(raw.ledger_id) ||
    asString(ledgerSnap.ledger_id || ledgerSnap.id) ||
    undefined;
  const ledgerName =
    asString(raw.ledger_name) ||
    asString(ledgerSnap.ledger_name || ledgerSnap.name) ||
    "";
  const ledgerCode =
    asString(raw.ledger_code) ||
    asString(ledgerSnap.ledger_code || ledgerSnap.code) ||
    "";
  const hsnId =
    asString(raw.hsn_id) ||
    asString(hsnSnap.hsn_id || hsnSnap.id) ||
    undefined;
  const hsnCode =
    asString(raw.hsn_code) ||
    asString(hsnSnap.hsn_code || hsnSnap.hsnCode || hsnSnap.code) ||
    undefined;
  const chargeSourceRaw = asString(raw.charge_source).toUpperCase();
  const isOrder = chargeSourceRaw === "ORDER";
  const effectRaw = asString(
    raw.charge_effect ||
      snap.charge_effect ||
      snap.chargeEffect ||
      (raw as { chargeEffect?: unknown }).chargeEffect,
  ).toUpperCase();
  const chargeEffect = effectRaw === "DEDUCT" ? ("DEDUCT" as const) : ("ADD" as const);

  return {
    id: asString(raw.sales_invoice_additional_charge_id || raw.id || `chg-${idx}`),
    expenseHead: chargeName,
    amount: asNumber(raw.amount ?? raw.taxable_amount),
    gstApplicable:
      chargeEffect === "DEDUCT"
        ? false
        : Boolean(raw.gst_applicable) || gstPct > 0,
    gstPct: chargeEffect === "DEDUCT" ? 0 : gstPct,
    remarks: asString(raw.remarks) || "",
    origin: isOrder ? "sales_order" : "manual",
    chargeSource: isOrder ? "ORDER" : "INVOICE",
    chargeMasterId: asString(raw.additional_charge_id) || undefined,
    coaLedgerId: ledgerId || undefined,
    coaLedgerName: ledgerName,
    coaLedgerCode: ledgerCode,
    hsnId: hsnId || undefined,
    hsnCode: hsnCode || undefined,
    chargeEffect,
  };
}

export function mapSalesInvoiceDetailToRecord(
  dto: SalesInvoiceDetailDto,
): InvoiceRecord {
  const kind = mapInvoiceTypeToKind(dto.invoice_type, dto.dispatch?.source_type);
  const customerSnap = (dto.customer_snapshot || {}) as Record<string, unknown>;
  const warehouseSnap = (dto.warehouse_snapshot || {}) as Record<string, unknown>;
  const billing = (dto.billing_address_snapshot || {}) as Record<string, unknown>;
  const shipping = (dto.shipping_address_snapshot || {}) as Record<string, unknown>;
  const status = mapBackendStatusToFrontend(dto.status);
  const grandTotal = asNumber(dto.invoice_amount);
  const taxAmount = asNumber(dto.gst_amount);
  const discountTotal = asNumber(dto.product_discount_amount);
  const subtotal = asNumber(dto.gross_amount) || asNumber(dto.taxable_amount);
  const amountReceived = Math.max(0, asNumber(dto.amount_received));
  const outstandingFromApi =
    dto.outstanding_amount != null ? asNumber(dto.outstanding_amount) : null;
  const balanceAmount =
    status === "cancelled"
      ? 0
      : outstandingFromApi != null
        ? Math.max(0, outstandingFromApi)
        : Math.max(0, Math.round((grandTotal - amountReceived) * 100) / 100);
  const paymentStatus = mapBackendPaymentStatus(
    dto.payment_status,
    amountReceived,
    grandTotal,
    status,
  );
  const customerName =
    dto.customer?.customer_name ||
    snapshotStr(customerSnap, "customer_name", "customerName", "name") ||
    (kind === "stock_transfer"
      ? snapshotStr(
          customerSnap,
          "warehouse_name",
          "registered_legal_name",
        ) ||
        snapshotStr(
          (dto.destination_warehouse_snapshot || null) as Record<
            string,
            unknown
          > | null,
          "warehouse_name",
          "name",
        )
      : "") ||
    "";
  const gstin =
    snapshotStr(customerSnap, "gstin_no", "gstin", "customerGst", "gst_number") ||
    (kind === "stock_transfer"
      ? readWarehouseGstin(
          dto.destination_warehouse_gst_snapshot as Record<string, unknown> | null,
          customerSnap,
        ) || ""
      : "");
  const warehouseName =
    dto.warehouse?.warehouse_name ||
    snapshotStr(warehouseSnap, "warehouse_name", "warehouseName", "name") ||
    "";
  const salespersonName =
    asString(dto.salesperson_name) ||
    asString(dto.sales_order?.salesperson_name) ||
    asString(dto.stock_transfer?.salesperson_name) ||
    "";
  const posSnap = (dto.place_of_supply_snapshot || {}) as Record<string, unknown>;
  const placeOfSupply =
    snapshotStr(posSnap, "state_name", "stateName") ||
    asString(dto.place_of_supply_state_code);
  const lineItems = (dto.items || []).map((item, idx) => {
    const line = mapBackendLineItem(item, idx);
    return salespersonName && !line.salesperson
      ? { ...line, salesperson: salespersonName }
      : line;
  });
  const additionalExpenses = (dto.additional_charges || []).map((c, idx) =>
    mapBackendAdditionalCharge(c, idx),
  );
  const srNo = asNumber(dto.sr_no);
  const cnSnap = (dto.applied_cn_scheme_snapshot || null) as Record<
    string,
    unknown
  > | null;
  const appliedCnSchemeId =
    asString(dto.applied_cn_scheme_id) || asString(cnSnap?.scheme_id);
  const appliedCnScheme: InvoiceAppliedCnScheme | null = appliedCnSchemeId
    ? {
        schemeId: appliedCnSchemeId,
        schemeCode: asString(cnSnap?.scheme_code),
        schemeName: asString(cnSnap?.scheme_name),
        schemeType: asString(cnSnap?.scheme_type) || "SPECIAL_SCHEME",
        runMode: asString(cnSnap?.run_mode) || null,
        discountType: asString(cnSnap?.discount_type) || null,
        discountValue:
          cnSnap?.discount_value != null && cnSnap.discount_value !== ""
            ? asNumber(cnSnap.discount_value)
            : null,
        estimatedBenefitAmount:
          cnSnap?.estimated_benefit_amount != null &&
          cnSnap.estimated_benefit_amount !== ""
            ? asNumber(cnSnap.estimated_benefit_amount)
            : null,
        summary: asString(cnSnap?.summary) || null,
        excludeFromTurnoverDiscount: Boolean(
          cnSnap?.exclude_from_turnover_discount,
        ),
        excludeFromCashDiscount: Boolean(cnSnap?.exclude_from_cash_discount),
      }
    : null;

  return {
    id: srNo || 0,
    salesInvoiceId: dto.sales_invoice_id,
    invoiceNo: dto.invoice_number,
    invoiceType:
      kind === "stock_transfer"
        ? "stock_transfer"
        : kind === "sample_order"
          ? "sample_order"
          : "sales",
    invoiceDate: asDateOnly(dto.invoice_date),
    dueDate: asDateOnly(dto.due_date) || asDateOnly(dto.invoice_date),
    referenceNo: dto.dispatch?.dispatch_number || "",
    remarks: asString(dto.remarks || dto.narration),
    customerId: null,
    customerUuid: dto.customer_id || dto.customer?.customer_id || undefined,
    customerName,
    customerMobile: snapshotStr(customerSnap, "mobile_no", "mobile"),
    customerEmail: snapshotStr(customerSnap, "email"),
    customerGst: gstin,
    billingAddress:
      formatAddressSnapshot(billing) ||
      snapshotStr(customerSnap, "registered_gst_address", "billing_address"),
    shippingAddress:
      formatAddressSnapshot(shipping) ||
      snapshotStr(customerSnap, "shipping_address"),
    lineItems,
    subtotal,
    discountTotal,
    taxAmount,
    grandTotal,
    amountReceived: Math.round(amountReceived * 100) / 100,
    balanceAmount: Math.round(balanceAmount * 100) / 100,
    invoiceStatus: status,
    paymentStatus,
    collections: [],
    attachments: [],
    activity: [],
    cancellationReason: asString(dto.cancellation_reason) || undefined,
    sourceDispatchId: dto.dispatch_id || dto.dispatch?.id || undefined,
    dispatchDate: asDateOnly(dto.dispatch?.dispatch_date),
    sourceType:
      kind === "service"
        ? "service"
        : kind === "stock_transfer"
          ? "stock_transfer"
          : kind === "sample_order"
            ? "sample_order"
            : "sales_order",
    dispatchNo: dto.dispatch?.dispatch_number || dto.dispatch_number || undefined,
    salesOrderNo:
      dto.sales_order?.so_number ||
      dto.stock_transfer?.transfer_no ||
      dto.sample_order?.order_no ||
      snapshotStr(
        (dto.destination_warehouse_snapshot || null) as Record<string, unknown> | null,
        "transfer_no",
      ) ||
      undefined,
    salesOrderId: dto.sales_order?.sales_order_id ?? null,
    branch: warehouseName,
    warehouse: warehouseName,
    warehouseUuid: dto.warehouse_id || dto.warehouse?.warehouse_id || undefined,
    placeOfSupply,
    interstate: dto.is_interstate ?? (kind === "stock_transfer" ? true : false),
    /** ST destination warehouse name is stored as party/customer display. */
    sourceWarehouseGstin: readWarehouseGstin(
      dto.source_warehouse_gst_snapshot as Record<string, unknown> | null,
      dto.warehouse_gst_snapshot as Record<string, unknown> | null,
    ),
    destinationWarehouseGstin: readWarehouseGstin(
      dto.destination_warehouse_gst_snapshot as Record<string, unknown> | null,
      (dto.customer_snapshot || null) as Record<string, unknown> | null,
    ),
    destinationWarehouseName:
      snapshotStr(
        (dto.destination_warehouse_snapshot || null) as Record<string, unknown> | null,
        "warehouse_name",
        "name",
      ) ||
      (kind === "stock_transfer" ? customerName : undefined),
    stockTransferId:
      dto.stock_transfer_id ||
      dto.stock_transfer?.stock_transfer_id ||
      undefined,
    cgstTotal: asNumber(dto.cgst_amount),
    sgstTotal: asNumber(dto.sgst_amount),
    igstTotal: asNumber(dto.igst_amount),
    additionalExpenses,
    roundOff: asNumber(dto.round_off_amount),
    irn: asString(dto.irn_number) || undefined,
    eInvoiceNo: asString(dto.acknowledgement_number) || undefined,
    eInvoiceApplicable: dto.einvoice?.applicable ?? false,
    eInvoiceApplicabilityReason: asString(dto.einvoice?.reason) || undefined,
    eInvoiceStatus: (dto.einvoice?.status
      ? statutoryStatus(dto.einvoice.status, Boolean(asString(dto.irn_number)))
      : dto.einvoice_status || dto.irn_number
        ? statutoryStatus(dto.einvoice_status, Boolean(asString(dto.irn_number)))
        : "not_generated") as InvoiceRecord["eInvoiceStatus"],
    acknowledgementNo: asString(dto.acknowledgement_number) || undefined,
    acknowledgementDate: asDateOnly(dto.acknowledgement_date) || undefined,
    qrCodeAvailable: Boolean(
      asString(dto.signed_qr_code || dto.irn_number || dto.eway_bill_qr_code),
    ),
    signedQrCode: asString(dto.signed_qr_code) || undefined,
    ewayBillQrCode: asString(dto.eway_bill_qr_code) ||
      asString(
        (dto.ewayBill as { eway_bill_qr_code?: string | null } | undefined)
          ?.eway_bill_qr_code,
      ) ||
      undefined,
    ewayBillNo: asString(dto.eway_bill_number) || undefined,
    ewayBillExpiryDate: asDateOnly(dto.eway_bill_valid_upto) || undefined,
    ewayBillGeneratedAt: asDateOnly(dto.eway_bill_date) || undefined,
    ewayBillStatus: (dto.ewayBill?.status
      ? statutoryStatus(
          dto.ewayBill.status,
          Boolean(asString(dto.eway_bill_number)),
        )
      : dto.eway_bill_status || dto.eway_bill_number
        ? statutoryStatus(
            dto.eway_bill_status,
            Boolean(asString(dto.eway_bill_number)),
          )
        : "not_generated") as InvoiceRecord["ewayBillStatus"],
    vehicleNo: asString(dto.dispatch?.vehicle_number) || undefined,
    transporterName: asString(dto.dispatch?.transporter) || undefined,
    transporterId: asString(dto.dispatch?.transporter_id) || undefined,
    secondaryTransporterName:
      asString(dto.dispatch?.secondary_transporter_name) || undefined,
    transportMode: asString(dto.dispatch?.transport_mode) || undefined,
    lrNo: asString(dto.dispatch?.lr_number) || undefined,
    lrDate: asDateOnly(dto.dispatch?.lr_date) || undefined,
    transportDocNo:
      asString(dto.dispatch?.transport_doc_number) ||
      asString(dto.dispatch?.lr_number) ||
      undefined,
    transportDocDate:
      asDateOnly(dto.dispatch?.transport_doc_date) ||
      asDateOnly(dto.dispatch?.lr_date) ||
      undefined,
    distanceKm: (() => {
      const n = Number(dto.dispatch?.approx_distance);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    })(),
    postedVoucherNo: dto.accounting_voucher?.voucher_number || undefined,
    postedVoucherId: dto.accounting_voucher?.accounting_voucher_id ?? null,
    customerLedgerUuid:
      dto.customer_ledger_id ||
      dto.accounting_voucher?.party_ledger_id ||
      undefined,
    salesperson:
      salespersonName ||
      lineItems.find((line) => line.salesperson)?.salesperson ||
      undefined,
    appliedCnScheme,
    productDiscountTurnoverEligible: !Boolean(dto.exclude_from_turnover_discount),
    bankAccountId: asString(dto.bank_account_id) || null,
    bankAccountPrint: (() => {
      const snap = dto.bank_account_snapshot;
      if (!snap) return null;
      const bankName = asString(snap.bank_name);
      const accountNumber = asString(snap.account_number);
      const ifsc = asString(snap.ifsc_code);
      if (!bankName && !accountNumber && !ifsc) return null;
      return {
        bankName: bankName || "—",
        accountNumber: accountNumber || "—",
        ifsc: ifsc || "—",
        branchName: asString(snap.branch_name) || "—",
      };
    })(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: "",
    updatedBy: "",
  };
}

function buildQuery(params: Record<string, unknown>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    qs.set(key, String(value));
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export const SalesInvoiceService = {
  async getPreviewNumber(params: SiNumberParams = {}): Promise<string> {
    const response = await axiosInstance.get(
      API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.PREVIEW_NUMBER,
      {
        params: {
          ...(params.warehouseId ? { warehouse_id: params.warehouseId } : {}),
          ...(params.state ? { state: params.state } : {}),
          ...(params.invoiceType ? { invoice_type: params.invoiceType } : {}),
        },
        headers: { "Cache-Control": "no-cache" },
      },
    );
    const data = unwrapData(response) as Record<string, unknown> | string;
    if (typeof data === "string") return data;
    return asString(data?.invoice_no) || asString(data?.invoiceNo) || "";
  },

  async allocateNumber(
    params: SiNumberParams = {},
  ): Promise<{ invoice_no: string; document_sequence_id: string }> {
    const response = await axiosInstance.post(
      API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.ALLOCATE,
      {
        ...(params.warehouseId ? { warehouse_id: params.warehouseId } : {}),
        ...(params.state ? { state: params.state } : {}),
        ...(params.invoiceType ? { invoice_type: params.invoiceType } : {}),
      },
    );
    const data = (unwrapData(response) ?? {}) as Record<string, unknown>;
    return {
      invoice_no: asString(data.invoice_no || data.invoiceNo),
      document_sequence_id: asString(
        data.document_sequence_id || data.documentSequenceId,
      ),
    };
  },

  async listEligibleDispatches(
    query: EligibleDispatchesQuery = {},
  ): Promise<PaginatedResult<EligibleDispatchDto>> {
    try {
      const response = await axiosInstance.get(
        `${API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.ELIGIBLE_DISPATCHES}${buildQuery(query)}`,
      );
      return unwrapData(response) as PaginatedResult<EligibleDispatchDto>;
    } catch (error) {
      throw new Error(
        extractErrorMessage(error, "Failed to load eligible dispatches."),
      );
    }
  },

  async prepareDispatch(dispatchId: string): Promise<PrepareDispatchInvoiceDto> {
    try {
      const response = await axiosInstance.get(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.PREPARE_DISPATCH(dispatchId),
      );
      return unwrapData(response) as PrepareDispatchInvoiceDto;
    } catch (error) {
      throw new Error(
        extractErrorMessage(error, "Failed to prepare dispatch for invoice."),
      );
    }
  },

  async previewDispatchTotals(
    dispatchId: string,
    payload: Pick<
      CreateFromDispatchPayload,
      "additional_charges" | "round_off_amount" | "line_item_overrides"
    > = {},
  ): Promise<DispatchInvoiceTotalsPreview> {
    try {
      const response = await axiosInstance.post(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.PREVIEW_DISPATCH_TOTALS(dispatchId),
        payload,
      );
      const data = unwrapData(response);
      if (!data) {
        throw new Error("Failed to preview dispatch invoice totals.");
      }
      return data as DispatchInvoiceTotalsPreview;
    } catch (error) {
      throw new Error(
        extractErrorMessage(error, "Failed to preview dispatch invoice totals."),
      );
    }
  },

  async getEligibleCnSchemes(
    dispatchId: string,
    invoiceDate?: string,
  ): Promise<EligibleInvoiceCnSchemesResult> {
    try {
      const qs = invoiceDate
        ? `?invoice_date=${encodeURIComponent(invoiceDate)}`
        : "";
      const response = await axiosInstance.get(
        `${API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.ELIGIBLE_CN_SCHEMES(dispatchId)}${qs}`,
      );
      const data = unwrapData(response);
      return (data ?? {
        schemes: [],
        default_auto_scheme_id: null,
      }) as EligibleInvoiceCnSchemesResult;
    } catch (error) {
      throw new Error(
        extractErrorMessage(error, "Failed to load eligible schemes."),
      );
    }
  },

  async createFromDispatch(
    dispatchId: string,
    payload: CreateFromDispatchPayload,
  ): Promise<SalesInvoiceCreateResult> {
    try {
      const response = await axiosInstance.post(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.CREATE_FROM_DISPATCH(dispatchId),
        payload,
      );
      const data = unwrapData(response);
      if (!data) throw new Error("Failed to create sales invoice from dispatch.");
      return data as SalesInvoiceCreateResult;
    } catch (error) {
      throw new Error(
        extractErrorMessage(error, "Failed to create sales invoice from dispatch."),
      );
    }
  },

  async createDirectService(
    payload: CreateDirectServicePayload,
  ): Promise<SalesInvoiceCreateResult> {
    try {
      const response = await axiosInstance.post(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.CREATE_DIRECT_SERVICE,
        payload,
      );
      const data = unwrapData(response);
      if (!data) throw new Error("Failed to create service invoice.");
      return data as SalesInvoiceCreateResult;
    } catch (error) {
      throw new Error(
        extractErrorMessage(error, "Failed to create service invoice."),
      );
    }
  },

  async postDraftDirectService(id: string): Promise<SalesInvoiceCreateResult> {
    try {
      const response = await axiosInstance.post(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.POST_DRAFT(id),
      );
      const data = unwrapData(response);
      if (!data) throw new Error("Failed to post service invoice draft.");
      return data as SalesInvoiceCreateResult;
    } catch (error) {
      throw new Error(
        extractErrorMessage(error, "Failed to post service invoice draft."),
      );
    }
  },

  async list(
    query: ListSalesInvoicesQuery = {},
  ): Promise<PaginatedResult<SalesInvoiceListDto>> {
    try {
      const response = await axiosInstance.get(
        `${API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.LIST}${buildQuery(query)}`,
      );
      return unwrapData(response) as PaginatedResult<SalesInvoiceListDto>;
    } catch (error) {
      throw new Error(extractErrorMessage(error, "Failed to list sales invoices."));
    }
  },

  async getFilterDropdown(
    fieldName: string,
    opts?: {
      invoice_type?: SalesInvoiceBackendType;
      warehouse_id?: string;
    },
  ): Promise<Array<Record<string, string>>> {
    try {
      const response = await axiosInstance.get(
        `${API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.FILTER_DROPDOWN}${buildQuery({
          field_name: fieldName,
          invoice_type: opts?.invoice_type,
          warehouse_id: opts?.warehouse_id,
        })}`,
      );
      return (unwrapData(response) as Array<Record<string, string>>) || [];
    } catch (error) {
      throw new Error(
        extractErrorMessage(error, "Failed to load filter options."),
      );
    }
  },

  async getById(id: string): Promise<SalesInvoiceDetailDto> {
    try {
      const response = await axiosInstance.get(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.BY_ID(id),
      );
      return unwrapData(response) as SalesInvoiceDetailDto;
    } catch (error) {
      throw new Error(extractErrorMessage(error, "Failed to load sales invoice."));
    }
  },

  async updateTransportDetails(
    id: string,
    payload: UpdateTransportDetailsPayload,
  ): Promise<UpdateTransportDetailsResult> {
    try {
      const response = await axiosInstance.patch(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.UPDATE_TRANSPORT(id),
        payload,
      );
      const data = unwrapData(response);
      if (!data) throw new Error("Failed to update transporter details.");
      return data as UpdateTransportDetailsResult;
    } catch (error) {
      throw new Error(
        extractErrorMessage(error, "Failed to update transporter details."),
      );
    }
  },

  async cancel(
    id: string,
    payload: CancelSalesInvoicePayload,
  ): Promise<SalesInvoiceCancelResult> {
    try {
      const response = await axiosInstance.post(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.CANCEL(id),
        payload,
      );
      return unwrapData(response) as SalesInvoiceCancelResult;
    } catch (error) {
      throw new Error(extractErrorMessage(error, "Failed to cancel sales invoice."));
    }
  },

  async generateIrn(id: string): Promise<GenerateIrnResult> {
    try {
      const response = await axiosInstance.post(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.GENERATE_IRN(id),
      );
      return unwrapData(response) as GenerateIrnResult;
    } catch (error) {
      throw new Error(
        extractErrorMessage(error, "Failed to generate IRN for sales invoice."),
      );
    }
  },

  async previewEwayBill(id: string): Promise<PreviewEwayBillResult> {
    try {
      const response = await axiosInstance.get(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.PREVIEW_EWAY_BILL(id),
      );
      return unwrapData(response) as PreviewEwayBillResult;
    } catch (error) {
      throw new Error(
        extractErrorMessage(
          error,
          "Failed to preview E-Way Bill for sales invoice.",
        ),
      );
    }
  },

  async generateEwayBill(id: string): Promise<GenerateEwayBillResult> {
    try {
      const response = await axiosInstance.post(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.GENERATE_EWAY_BILL(id),
      );
      return unwrapData(response) as GenerateEwayBillResult;
    } catch (error) {
      throw new Error(
        extractErrorMessage(
          error,
          "Failed to generate E-Way Bill for sales invoice.",
        ),
      );
    }
  },

  async cancelEwayBill(
    id: string,
    input: CancelEwayBillInput,
  ): Promise<CancelEwayBillResult> {
    try {
      const response = await axiosInstance.post(
        API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.CANCEL_EWAY_BILL(id),
        {
          cancelRsnCode: input.cancelRsnCode,
          cancelRmrk: input.cancelRmrk,
        },
      );
      return unwrapData(response) as CancelEwayBillResult;
    } catch (error) {
      throw new Error(
        extractErrorMessage(
          error,
          "Failed to cancel E-Way Bill for sales invoice.",
        ),
      );
    }
  },

  async generatePdf(params: {
    htmlContent: string;
    filename: string;
  }): Promise<Blob> {
    const response = await axiosInstance.post(
      API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.PDF,
      { htmlContent: params.htmlContent, filename: params.filename },
      { responseType: "blob", timeout: 120_000 },
    );
    return response.data as Blob;
  },

  async generateExcel(params: {
    headers: string[];
    rows: unknown[][];
    filename: string;
  }): Promise<Blob> {
    const response = await axiosInstance.post(
      API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.EXCEL,
      {
        headers: params.headers,
        rows: params.rows,
        filename: params.filename,
      },
      { responseType: "blob", timeout: 120_000 },
    );
    return response.data as Blob;
  },

  async fetchEmailPreview(
    salesInvoiceId: string,
    signal?: AbortSignal,
  ): Promise<SalesInvoiceEmailPreview> {
    const response = await axiosInstance.get(
      API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.EMAIL_PREVIEW(salesInvoiceId),
      { signal },
    );
    const data = ((response.data as Record<string, unknown>)?.data ||
      {}) as Record<string, unknown>;
    return {
      to: asString(data.to) || null,
      subject: asString(data.subject),
      text: asString(data.text),
      html: asString(data.html),
      invoiceType:
        asString(data.invoice_type).toUpperCase() === "STOCK_TRANSFER"
          ? "STOCK_TRANSFER"
          : "SALES",
      recipientLabel: asString(data.recipient_label),
      invoiceNo: asString(data.invoice_no),
      invoiceDate: asString(data.invoice_date) || undefined,
      orderNo: asString(data.order_no) || undefined,
      fromWarehouse: asString(data.from_warehouse) || undefined,
      toWarehouse: asString(data.to_warehouse) || undefined,
      dispatchDate: asString(data.dispatch_date) || undefined,
      taxableAmount: asString(data.taxable_amount) || undefined,
      gstAmount: asString(data.gst_amount) || undefined,
      totalAmount: asString(data.total_amount) || undefined,
      attachmentFileName: asString(data.attachment_file_name),
      canSend: Boolean(data.can_send),
      missingReason: asString(data.missing_reason) || undefined,
    };
  },

  async sendEmail(
    salesInvoiceId: string,
    options?: { to?: string; signal?: AbortSignal },
  ): Promise<{
    to: string;
    invoiceNo: string;
    invoiceType: "SALES" | "STOCK_TRANSFER";
  }> {
    const response = await axiosInstance.post(
      API_ENDPOINTS.ACCOUNTS.SALES_INVOICE.SEND_EMAIL(salesInvoiceId),
      options?.to ? { to: options.to } : {},
      { signal: options?.signal },
    );
    const data = ((response.data as Record<string, unknown>)?.data ||
      {}) as Record<string, unknown>;
    return {
      to: asString(data.to),
      invoiceNo: asString(data.invoice_no),
      invoiceType:
        asString(data.invoice_type).toUpperCase() === "STOCK_TRANSFER"
          ? "STOCK_TRANSFER"
          : "SALES",
    };
  },

  isUuid(value: string | null | undefined): boolean {
    return Boolean(value && UUID_RE.test(value.trim()));
  },
};

export type SalesInvoiceEmailPreview = {
  to: string | null;
  subject: string;
  text: string;
  html: string;
  invoiceType: "SALES" | "STOCK_TRANSFER";
  recipientLabel: string;
  invoiceNo: string;
  invoiceDate?: string;
  orderNo?: string;
  fromWarehouse?: string;
  toWarehouse?: string;
  dispatchDate?: string;
  taxableAmount?: string;
  gstAmount?: string;
  totalAmount?: string;
  attachmentFileName: string;
  canSend: boolean;
  missingReason?: string;
};
