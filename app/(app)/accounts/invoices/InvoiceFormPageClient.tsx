"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AutoRoundOffDisplay } from "@/components/accounts/voucher-form/AutoRoundOffDisplay";
import { computeAutomaticRoundOff } from "@/lib/accounts/money-format";
import { Textarea } from "@/components/ui/textarea";
import {
	isSezGstCategory,
	getSezSupplyTypeLabel,
	resolveCustomerGstPrefill,
} from "@/lib/masters/gst-compliance";
import {
	LUT_SUPPLY_DECLARATION,
	resolveSezLutSupply,
} from "@/lib/settings/gst-tax-config";
import { accountsBreadcrumb } from "@/lib/accounts/accounts-nav";
import {
  InvoiceFormAddress,
  InvoiceFormCard,
  InvoiceFormField,
  InvoiceFormInput,
  InvoiceFormLayout,
  InvoiceFormReadOnly,
  InvoiceFormSection,
  INVOICE_FORM_GRID_CLASS,
  INVOICE_FORM_INPUT_CLASS,
  INVOICE_FORM_LABEL_CLASS,
  INVOICE_FORM_HELPER_CLASS,
} from "@/app/(app)/accounts/components/InvoiceFormLayout";
import {
  buildSalesInvoicePrefill,
  type SalesInvoicePrefill,
} from "@/lib/accounts/sales-invoice-prefill";
import {
  mapDispatchSchemeToInvoiceSettlement,
  getDispatchById,
  resolveWarehouseMaster,
} from "@/lib/accounts/dispatch-invoice-bridge";
import type { PendingDispatchInvoiceRow } from "@/lib/accounts/dispatch-invoice-bridge";
import type { InvoiceDocumentType } from "@/lib/accounts/invoice-type";
import type { DispatchNearExpirySchemeEntry } from "@/app/(app)/warehouse/dispatch/types";
import { InvoiceLinesEditor } from "./components/InvoiceLinesEditor";
import { InvoiceProductLinesReadOnly } from "./components/InvoiceProductLinesReadOnly";
import { SalesOrderInvoiceLinesEditor } from "./components/SalesOrderInvoiceLinesEditor";
import {
  StockTransferInvoiceLinesEditor,
  validateStockTransferCostPrices,
} from "./components/StockTransferInvoiceLinesEditor";
import {
  StockTransferWarehouseDetailsSection,
  StockTransferInvoiceDetailsSection,
} from "./components/StockTransferHeaderSections";
import {
  SampleOrderCustomerSection,
  SampleOrderProformaDetailsSection,
} from "./components/SampleOrderHeaderSections";
import { SampleOrderInvoiceLinesEditor } from "./components/SampleOrderInvoiceLinesEditor";
import {
  validateSampleOrderBatchStock,
  validateSampleOrderCostPrices,
} from "./components/SampleOrderInvoiceLinesEditor";
import {
  GoodsInvoiceAdditionalChargesEditor,
  validateGoodsAdditionalCharges,
} from "./components/GoodsInvoiceAdditionalChargesEditor";
import { SalesInvoiceCustomerSection } from "./components/SalesInvoiceCustomerSection";
import { CustomerPartyInfoButton, formatCustomerMasterPaymentTerms } from "./components/CustomerPartyInfo";
import { InvoiceWarehouseInfoButton } from "./components/InvoiceWarehouseInfoButton";
import { SalesInvoiceDocumentInfoSection } from "./components/SalesInvoiceDocumentInfoSection";
import {
  GoodsTransportStatutorySection,
  EMPTY_TRANSPORT_STATUTORY,
  type GoodsTransportStatutoryState,
  type GoodsEwayStatus,
  type GoodsEInvoiceStatus,
} from "./components/GoodsTransportStatutorySection";
import { getOrderById } from "@/app/(app)/sales/orders/orders-data";
import { SalesInvoiceNumberService } from "@/services/sales-invoice-number.service";
import { WarehouseService } from "@/services/warehouse.service";
import {
  SalesInvoiceService,
  mapPrepareDispatchItemsToLineItems,
  readTransportDistanceKm,
  readWarehouseGstin,
  resolvePreparePlaceOfSupply,
  resolvePreparePlaceOfSupplyInterstate,
  toDispatchLineItemOverride,
  type DispatchInvoiceTotalsPreview,
  type PrepareDispatchInvoiceDto,
} from "@/services/sales-invoice.service";
import {
  classifyStockTransferByGstin,
  isSameGstinInvoiceError,
  isSameGstinTreatment,
  resolveStockTransferInterstateDisplay,
  SAME_GSTIN_INVOICE_BLOCKED_MESSAGE,
} from "@/lib/accounts/stock-transfer-gstin";
import Link from "next/link";
import {
  calculateInvoiceTotals,
  createEmptyLine,
  canEditInvoice,
  createInvoice,
  customerToInvoiceFields,
  getCustomersForInvoice,
  getInvoiceById,
  getProductsForInvoice,
  loadInvoices,
  recalculateLineItem,
  updateInvoice,
  type InvoiceAttachment,
  type InvoiceNearExpirySchemeSettlement,
  type InvoiceStatus,
} from "./invoices-data";
import { formatINR, INVOICES_LIST_PATH, invoicesListHrefForSourceType, safeInternalReturnPath } from "./invoice-utils";
import { showToast } from "@/lib/toast";
import {
  customerLicenseFieldsFromApi,
  showCustomerLicenseToasts,
} from "@/lib/masters/customer-license-alerts";
import { SalesOrderService } from "@/services/sales-order.service";
import { dispatchAccountsDataChanged } from "@/lib/accounts/accounts-data-events";
import { cn } from "@/lib/utils";
import { useFormDirtySnapshot } from "@/lib/accounts/use-form-dirty-snapshot";
import {
  useTransactionFormCancel,
} from "@/components/accounts/TransactionFormCancel";
import { VoucherFormActionBar } from "@/components/accounts/voucher-form/VoucherFormActionBar";
import { VoucherFormSectionCard } from "@/components/accounts/voucher-form/VoucherFormSectionCard";
import { VOUCHER_INPUT_CLASS } from "@/components/accounts/voucher-simple-form-ui";
import {
  customerMasterToTransactionFields,
  type CustomerTransactionFields,
} from "@/lib/accounts/transaction-master-fetch";
import type { Customer } from "@/app/(app)/masters/customers/customer-data";
import { syncCustomerLedger } from "@/lib/accounts/erp-accounting-mapping";
import {
  getCustomerAddressesForSalesOrder,
  getDefaultBillShipAddressIds,
} from "@/app/(app)/sales/orders/sales-order-address-utils";
import {
  calcAdditionalExpensesTotals,
  createEmptyAdditionalExpense,
  deriveLegacyChargeFields,
  mapSuggestedAdditionalChargesToExpenses,
  resolveInvoiceAdditionalExpenses,
  scaleLineGstAfterAdditionalDiscount,
  toAdditionalChargePayloadList,
  type InvoiceAdditionalExpense,
} from "./invoice-additional-expenses";
import {
  WarehouseMappedBankAccountSelect,
  bankAccountOptionToPrintDetails,
  type BankAccountPrintDetails,
  type WarehouseMappedBankAccountSelectOption,
} from "@/components/accounts/WarehouseMappedBankAccountSelect";
import {
  peekNextSampleOrderProformaNo,
  type InvoiceDocumentKind,
  type SalesInvoiceSourceType,
} from "@/lib/accounts/invoice-type";
import { splitInvoiceGst } from "@/lib/accounts/invoice-gst-breakup";
import { resolveSalesInterstateDisplay } from "@/lib/accounts/gst-accounting";
import "./sales-order-invoice-form-compact.css";
import "./stock-transfer-invoice-form-compact.css";
import "./sample-order-invoice-form-compact.css";

const SalesInvoiceAccountingPanel = dynamic(
  () =>
    import("@/components/accounts/SalesInvoiceAccountingPanel").then((m) => ({
      default: m.SalesInvoiceAccountingPanel,
    })),
  { ssr: false, loading: () => null },
);

const InvoiceApplicableSchemesPanel = dynamic(
  () =>
    import("./components/InvoiceApplicableSchemesPanel").then((m) => ({
      default: m.InvoiceApplicableSchemesPanel,
    })),
  { ssr: false, loading: () => null },
);

function Section({
  title,
  children,
  className,
  compact,
  flush,
  headerActions,
  helper,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  compact?: boolean;
  flush?: boolean;
  headerActions?: ReactNode;
  helper?: string;
}) {
  if (compact) {
    return (
      <VoucherFormSectionCard
        title={title}
        helper={helper}
        flush={flush}
        headerActions={headerActions}
        className={className}
      >
        {children}
      </VoucherFormSectionCard>
    );
  }
  return (
    <InvoiceFormSection title={title}>
      <div className={className}>{children}</div>
    </InvoiceFormSection>
  );
}

function DetailsCard({
  title,
  compact,
  children,
}: {
  title: string;
  compact?: boolean;
  children: ReactNode;
}) {
  if (compact) {
    return <VoucherFormSectionCard title={title}>{children}</VoucherFormSectionCard>;
  }
  return <InvoiceFormCard title={title}>{children}</InvoiceFormCard>;
}

function computeDueDate(baseDate: string, creditDays: number): string {
  const d = new Date(baseDate);
  if (Number.isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + creditDays);
  return d.toISOString().slice(0, 10);
}

/** Payment terms / credit days from prepare-dispatch Customer master payload (no local seed). */
function paymentFromPreparedCustomer(customer: Record<string, unknown> | null | undefined): {
  paymentTerms: string;
  creditDays: number;
} {
  const paymentType = String(customer?.payment_type ?? customer?.paymentType ?? "").trim();
  const creditDaysRaw = customer?.credit_days ?? customer?.creditDays;
  const advance = customer?.advance ?? customer?.advancePercentage;
  const creditDays =
    creditDaysRaw != null && creditDaysRaw !== "" && Number.isFinite(Number(creditDaysRaw))
      ? Number(creditDaysRaw)
      : 0;
  const paymentTerms = formatCustomerMasterPaymentTerms({
    paymentType,
    creditDays,
    advance: advance as number | string | null | undefined,
  });
  const type = paymentType.toLowerCase();
  return {
    paymentTerms,
    creditDays: type === "credit" ? creditDays : 0,
  };
}

export default function InvoiceFormPageClient({ invoiceId }: { invoiceId?: number }) {
  const router = useRouter();
  const isEdit = invoiceId != null;
  const customers = useMemo(() => getCustomersForInvoice(), []);

  const [invoiceNo, setInvoiceNo] = useState("");
  const [previewInvoiceNo, setPreviewInvoiceNo] = useState("");
  const [customerId, setCustomerId] = useState<string>("");
  const [customerCode, setCustomerCode] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerMobile, setCustomerMobile] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerGst, setCustomerGst] = useState("");
  const [customerGstCategory, setCustomerGstCategory] = useState("");
  const [sezSupplyType, setSezSupplyType] = useState("");
  const [lutNumber, setLutNumber] = useState("");
  const [lutDeclaration, setLutDeclaration] = useState("");
  const [billingAddress, setBillingAddress] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [pan, setPan] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [creditDays, setCreditDays] = useState(0);
  const [placeOfSupply, setPlaceOfSupply] = useState("");
  const [stateName, setStateName] = useState("");
  const [sourceWarehouseGstin, setSourceWarehouseGstin] = useState("");
  const [destinationWarehouseGstin, setDestinationWarehouseGstin] = useState("");
  const [sourceWarehouseState, setSourceWarehouseState] = useState("");
  const [destinationWarehouseState, setDestinationWarehouseState] = useState("");
  const [sourceWarehouseId, setSourceWarehouseId] = useState<string | null>(null);
  const [destinationWarehouseId, setDestinationWarehouseId] = useState<string | null>(null);
  const [stockTransferRecordId, setStockTransferRecordId] = useState<string | null>(null);
  const [backendPlaceOfSupplyInterstate, setBackendPlaceOfSupplyInterstate] = useState<
    boolean | null
  >(null);
  const [gstTreatment, setGstTreatment] = useState("");
  const [receivableLedger, setReceivableLedger] = useState("");
  const [customerFields, setCustomerFields] = useState<CustomerTransactionFields | null>(null);
  const [billToId, setBillToId] = useState("");
  const [shipToId, setShipToId] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [termsAndConditions, setTermsAndConditions] = useState("");
  const [internalRemarks, setInternalRemarks] = useState("");
  const [salesperson, setSalesperson] = useState("");
  const [additionalExpenses, setAdditionalExpenses] = useState<InvoiceAdditionalExpense[]>([
    createEmptyAdditionalExpense(),
  ]);
  const [soOriginExpenses, setSoOriginExpenses] = useState<InvoiceAdditionalExpense[]>([]);
  const [backendTotals, setBackendTotals] = useState<DispatchInvoiceTotalsPreview | null>(
    null,
  );
  const [salesOrderId, setSalesOrderId] = useState<number | string | null>(null);
  const [invoiceType, setInvoiceType] = useState<InvoiceDocumentType>("sales");
  const [sourceType, setSourceType] = useState<SalesInvoiceSourceType | "">("");
  const [sourceDispatchId, setSourceDispatchId] = useState("");
  const [selectedDispatchId, setSelectedDispatchId] = useState("");
  const [customerLedgerId, setCustomerLedgerId] = useState<number | null>(null);
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [salesOrderRef, setSalesOrderRef] = useState("");
  const [salesOrderDate, setSalesOrderDate] = useState("");
  const [dispatchRef, setDispatchRef] = useState("");
  const [dispatchDate, setDispatchDate] = useState("");
  const [billFrom, setBillFrom] = useState("");
  const [billTo, setBillTo] = useState("");
  const [shipTo, setShipTo] = useState("");
  const [dispatchQty, setDispatchQty] = useState(0);
  const [branch, setBranch] = useState("Head Office");
  const [warehouse, setWarehouse] = useState("Central Warehouse");
  const [bankAccountId, setBankAccountId] = useState<string | null>(null);
  const [bankAccountPrint, setBankAccountPrint] = useState<BankAccountPrintDetails | null>(null);
  const [remarks, setRemarks] = useState("");
  const [narration, setNarration] = useState("");
  const [transport, setTransport] = useState<GoodsTransportStatutoryState>(
    EMPTY_TRANSPORT_STATUTORY,
  );
  const [lines, setLines] = useState([createEmptyLine()]);
  const [attachments] = useState<InvoiceAttachment[]>([]);
  const [schemeSettlementEntries, setSchemeSettlementEntries] = useState<
    DispatchNearExpirySchemeEntry[] | InvoiceNearExpirySchemeSettlement[]
  >([]);
  const [eligibleCnSchemes, setEligibleCnSchemes] = useState<
    import("@/services/sales-invoice.service").EligibleInvoiceCnSchemeOffer[]
  >([]);
  const [selectedCnSchemeId, setSelectedCnSchemeId] = useState<string | null>(
    null,
  );
  const [loadingCnSchemes, setLoadingCnSchemes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const addChargeRowRef = useRef<(() => void) | null>(null);

  const patchTransport = useCallback((patch: Partial<GoodsTransportStatutoryState>) => {
    setTransport((prev) => ({ ...prev, ...patch }));
  }, []);

  const statutoryFingerprintRef = useRef<string | null>(null);
  const dispatchTotalsReadyRef = useRef(false);
  /** Tracks which customer we already showed licence toasts for (once per selection). */
  const licenseToastCustomerIdRef = useRef<string | null>(null);

  const searchParams = useSearchParams();
  const routeSourceType = searchParams.get("sourceType");
  const routeDispatchId = searchParams.get("dispatchId");
  const routeSoId = searchParams.get("so");
  const routeDispatchNo = searchParams.get("dispatch");
  const listHref = useMemo(
    () =>
      safeInternalReturnPath(
        searchParams.get("returnTo"),
        invoicesListHrefForSourceType(routeSourceType || sourceType || undefined),
      ),
    [searchParams, routeSourceType, sourceType],
  );
  /** Create flow opened from Pending → Sales Order Invoices → Generate. */
  const isSalesOrderGeneration =
    !isEdit && (routeSourceType === "sales_order" || sourceType === "sales_order");
  /** Create or edit of a Sales Order–sourced invoice (locked layout / output tax). */
  const isSalesOrderInvoice = isSalesOrderGeneration || sourceType === "sales_order";
  /** Create flow from Pending → Stock Transfer → Generate. */
  const isStockTransferGeneration =
    !isEdit &&
    (routeSourceType === "stock_transfer" || sourceType === "stock_transfer");
  /** Create flow from Pending → Sample Order Invoices → Generate. */
  const isSampleOrderGeneration =
    !isEdit && (routeSourceType === "sample_order" || sourceType === "sample_order");
  const isSampleOrderInvoice = isSampleOrderGeneration || sourceType === "sample_order";

  const products = useMemo(
    () => {
      if (
        isSalesOrderInvoice ||
        isStockTransferGeneration ||
        isSampleOrderGeneration
      ) {
        return [];
      }
      return getProductsForInvoice(customerId ? Number(customerId) : undefined);
    },
    [customerId, isSalesOrderInvoice, isStockTransferGeneration, isSampleOrderGeneration],
  );

  useEffect(() => {
    if (!error) return;
    showToast(error, "error");
    setError(null);
  }, [error]);

  useEffect(() => {
    if (!success) return;
    showToast(success, "success");
    setSuccess(null);
  }, [success]);

  const invoicesCacheRef = useRef<ReturnType<typeof loadInvoices> | null>(null);
  const prefillKeyRef = useRef<string | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    if (invoiceDate && creditDays >= 0) {
      setDueDate(computeDueDate(invoiceDate, creditDays));
    }
  }, [invoiceDate, creditDays]);

  // Load eligible Near Expiry + Special (per-invoice) schemes for CN settlement.
  useEffect(() => {
    if (
      isEdit ||
      isStockTransferGeneration ||
      !sourceDispatchId ||
      !invoiceDate
    ) {
      setEligibleCnSchemes([]);
      setSelectedCnSchemeId(null);
      setLoadingCnSchemes(false);
      return;
    }

    let cancelled = false;
    setLoadingCnSchemes(true);
    void SalesInvoiceService.getEligibleCnSchemes(sourceDispatchId, invoiceDate)
      .then((result) => {
        if (cancelled) return;
        setEligibleCnSchemes(result.schemes ?? []);
        setSelectedCnSchemeId((prev) => {
          if (!prev) return null;
          const stillThere = (result.schemes ?? []).some(
            (s) => s.scheme_id === prev,
          );
          return stillThere ? prev : null;
        });
      })
      .catch(() => {
        if (cancelled) return;
        setEligibleCnSchemes([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCnSchemes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    isEdit,
    isStockTransferGeneration,
    sourceDispatchId,
    invoiceDate,
  ]);

  // Local seed peek removed — preview number always comes from Sales Invoice API below.

  useEffect(() => {
    if (!isStockTransferGeneration || isEdit) return;
    if (sourceWarehouseGstin.trim() && destinationWarehouseGstin.trim() && placeOfSupply.trim()) {
      return;
    }
    const sourceWh = resolveWarehouseMaster(warehouse);
    const destWh = resolveWarehouseMaster(customerName);
    if (!sourceWarehouseGstin.trim() && sourceWh?.gstNumber) {
      setSourceWarehouseGstin(sourceWh.gstNumber);
    }
    if (!sourceWarehouseState.trim() && sourceWh?.state) {
      setSourceWarehouseState(sourceWh.state);
    }
    if (!destinationWarehouseGstin.trim() && destWh?.gstNumber) {
      setDestinationWarehouseGstin(destWh.gstNumber);
    }
    if (!destinationWarehouseState.trim() && destWh?.state) {
      setDestinationWarehouseState(destWh.state);
    }
    if (!placeOfSupply.trim() && destWh?.state) {
      setPlaceOfSupply(destWh.state);
      setStateName(destWh.state);
    }
  }, [
    isStockTransferGeneration,
    isEdit,
    warehouse,
    customerName,
    sourceWarehouseGstin,
    destinationWarehouseGstin,
    placeOfSupply,
    sourceWarehouseState,
    destinationWarehouseState,
  ]);

  useEffect(() => {
    if (!isStockTransferGeneration || isEdit) return;

    const hydrateWarehouseGstin = async () => {
      if (!sourceWarehouseGstin.trim() && sourceWarehouseId) {
        try {
          const details = await WarehouseService.getDetails(sourceWarehouseId);
          const gstin = readWarehouseGstin(details);
          if (gstin) setSourceWarehouseGstin(gstin);
          if (!sourceWarehouseState.trim() && details.state) {
            setSourceWarehouseState(details.state);
          }
        } catch {
          // Ignore — validation will surface missing GSTIN if still absent.
        }
      }

      if (!destinationWarehouseGstin.trim() && destinationWarehouseId) {
        try {
          const details = await WarehouseService.getDetails(destinationWarehouseId);
          const gstin = readWarehouseGstin(details);
          if (gstin) setDestinationWarehouseGstin(gstin);
          if (!destinationWarehouseState.trim() && details.state) {
            setDestinationWarehouseState(details.state);
          }
          if (!placeOfSupply.trim() && details.state) {
            setPlaceOfSupply(details.state);
            setStateName(details.state);
          }
        } catch {
          // Ignore — validation will surface missing GSTIN if still absent.
        }
      }
    };

    void hydrateWarehouseGstin();
  }, [
    isStockTransferGeneration,
    isEdit,
    sourceWarehouseId,
    destinationWarehouseId,
    sourceWarehouseGstin,
    destinationWarehouseGstin,
    sourceWarehouseState,
    destinationWarehouseState,
    placeOfSupply,
  ]);

  useEffect(() => {
    if (!isSampleOrderGeneration || isEdit) return;
    if (!invoiceDate?.trim()) {
      setPreviewInvoiceNo("");
      return;
    }
    if (!invoicesCacheRef.current) {
      invoicesCacheRef.current = loadInvoices();
    }
    setPreviewInvoiceNo(
      peekNextSampleOrderProformaNo(invoicesCacheRef.current, invoiceDate),
    );
  }, [isSampleOrderGeneration, isEdit, invoiceDate]);

  const applyCustomerTransactionFields = (fields: CustomerTransactionFields) => {
    setCustomerFields(fields);
    setBillToId(fields.defaultBillToId);
    setShipToId(fields.defaultShipToId);
    setCustomerCode(fields.customerCode);
    setCustomerName(fields.customerName);
    setCustomerMobile(fields.customerMobile);
    setCustomerEmail(fields.customerEmail);
    setCustomerGst(fields.customerGst);
    setCustomerGstCategory(fields.customerGstCategory ?? "");
    setBillingAddress(fields.billingAddress);
    setShippingAddress(fields.shippingAddress);
    setPan(fields.pan);
    setContactPerson(fields.contactPerson);
    setPaymentTerms(fields.paymentTerms);
    setCreditDays(fields.creditDays);
    setPlaceOfSupply(fields.placeOfSupply);
    setStateName(fields.state);
    setGstTreatment(fields.gstTreatment);
    setReceivableLedger(fields.receivableLedger);
  };

  const applyCustomerFields = (f: ReturnType<typeof customerToInvoiceFields>, full?: CustomerTransactionFields) => {
    setCustomerCode(f.customerCode ?? "");
    setCustomerName(f.customerName);
    setCustomerMobile(f.customerMobile);
    setCustomerEmail(f.customerEmail);
    setCustomerGst(f.customerGst);
    setCustomerGstCategory(f.customerGstCategory ?? "");
    setBillingAddress(f.billingAddress);
    setShippingAddress(f.shippingAddress || f.billingAddress);
    setPan(f.pan ?? "");
    setContactPerson(f.contactPerson ?? "");
    setPaymentTerms(f.paymentTerms ?? "");
    setCreditDays(f.creditDays ?? 0);
    setPlaceOfSupply(f.placeOfSupply ?? "");
    setStateName(f.state ?? "");
    setGstTreatment(f.gstTreatment ?? "");
    setReceivableLedger(f.receivableLedger ?? f.customerName);
    if (full) applyCustomerTransactionFields(full);
  };

  const applySalesInvoicePrefill = (prefill: SalesInvoicePrefill) => {
    if (prefill.lineErrors.length > 0) {
      setError(prefill.lineErrors.join(" "));
    } else {
      setError(null);
    }

    setSalesOrderId(prefill.salesOrderId);
    setInvoiceType(prefill.invoiceType ?? "sales");
    if (prefill.sourceType) setSourceType(prefill.sourceType);
    setSourceDispatchId(prefill.sourceDispatchId);
    setSelectedDispatchId(prefill.sourceDispatchId);
    setCustomerLedgerId(prefill.customerLedgerId);
    setSalesOrderRef(prefill.salesOrderNo);
    setSalesOrderDate(prefill.salesOrderDate || "");
    setDispatchRef(prefill.dispatchNo);
    setDispatchDate(prefill.dispatchDate || "");
    setReferenceNo(prefill.referenceNo);
    setBranch(prefill.branch);
    setWarehouse(prefill.warehouse);
    setBillFrom(prefill.billFrom || prefill.warehouse || "");
    setBillTo(prefill.billTo || prefill.customerName || "");
    setShipTo(prefill.shipTo || prefill.customerName || "");
    setDispatchQty(prefill.dispatchQty || 0);
    setSalesperson(prefill.salesperson);
    setPaymentTerms(prefill.paymentTerms);
    setCreditDays(prefill.creditDays);
    setDueDate(prefill.dueDate);
    if (prefill.invoiceDate) setInvoiceDate(prefill.invoiceDate);
    setCustomerId(prefill.customerId ? String(prefill.customerId) : "");
    setCustomerCode(prefill.customerCode);
    setCustomerName(prefill.customerName);
    setCustomerMobile(prefill.customerMobile);
    setCustomerEmail(prefill.customerEmail);
    setCustomerGst(prefill.customerGst);
    setCustomerGstCategory(prefill.customerGstCategory ?? "");
    setBillingAddress(prefill.billingAddress);
    setShippingAddress(prefill.shippingAddress);
    setPan(prefill.pan);
    setContactPerson(prefill.contactPerson);
    setPlaceOfSupply(prefill.placeOfSupply);
    setStateName(prefill.state);
    setGstTreatment(prefill.gstTreatment);
    setReceivableLedger(prefill.receivableLedger);
    setSourceWarehouseGstin(prefill.sourceWarehouseGstin || "");
    setDestinationWarehouseGstin(prefill.destinationWarehouseGstin || "");
    setSourceWarehouseState(prefill.sourceWarehouseState || "");
    setDestinationWarehouseState(prefill.destinationWarehouseState || prefill.placeOfSupply || "");
    setTransport({
      ...EMPTY_TRANSPORT_STATUTORY,
      transportMode: prefill.transportMode || "",
      transporterName: prefill.transporterName || "",
      transporterId: prefill.transporterId || "",
      secondaryTransporterName: prefill.secondaryTransporterName || "",
      vehicleNo: prefill.vehicleNo || "",
      lrNo: prefill.lrNo || "",
      lrDate: prefill.lrDate || "",
      transportDocNo: prefill.transportDocNo || "",
      transportDocDate: prefill.transportDocDate || "",
      distanceKm:
        prefill.distanceKm != null && prefill.distanceKm > 0
          ? String(prefill.distanceKm)
          : "",
    });

    const customer = prefill.customerId
      ? customers.find((c) => c.id === prefill.customerId)
      : undefined;
    if (customer) {
      applyCustomerFields(customerToInvoiceFields(customer), customerMasterToTransactionFields(customer));
      // Keep prefilled credit days / payment terms after master re-apply for SO generation.
      if (prefill.sourceType === "sales_order") {
        setCreditDays(prefill.creditDays);
        setPaymentTerms(prefill.paymentTerms);
        setDueDate(prefill.dueDate);
        if (prefill.billingAddress) setBillingAddress(prefill.billingAddress);
        if (prefill.shippingAddress) setShippingAddress(prefill.shippingAddress);
        // Prefer bridge-resolved Place of Supply over blank master overwrite.
        setPlaceOfSupply(
          prefill.placeOfSupply ||
            customer.stateName ||
            customerMasterToTransactionFields(customer).placeOfSupply ||
            "",
        );
        if (prefill.customerGst) setCustomerGst(prefill.customerGst);
        if (prefill.customerCode) setCustomerCode(prefill.customerCode);
      }
    } else if (prefill.placeOfSupply) {
      setPlaceOfSupply(prefill.placeOfSupply);
    }

    if (prefill.lineItems.length) {
      const sp = prefill.salesperson?.trim() || "";
      const isSample = prefill.sourceType === "sample_order";
      setLines(
        prefill.lineItems.map((l) =>
          recalculateLineItem({
            ...l,
            salesperson: l.salesperson?.trim() || sp || undefined,
            dispatchReadyQty: l.dispatchReadyQty ?? l.qty,
            ...(isSample
              ? {
                  unitPrice: 0,
                  amount: 0,
                  dealerPrice: 0,
                  finalRate: 0,
                  description: "",
                  /** Keep taxPct / discountPct / scheme / costPrice from bridge for reference + inventory. */
                }
              : null),
          }),
        ),
      );
    }
    if (
      prefill.sourceType === "sample_order" ||
      prefill.sourceType === "sales_order" ||
      prefill.sourceType === "stock_transfer"
    ) {
      if (prefill.sourceType === "sample_order") {
        setAdditionalExpenses([]);
        setSoOriginExpenses([]);
      } else if (prefill.additionalExpenses?.length) {
        setSoOriginExpenses(
          prefill.additionalExpenses.map((e) => ({
            ...e,
            coaLedgerId: null,
            coaLedgerName: "",
            coaLedgerCode: "",
            chargeSource: "ORDER" as const,
            origin: e.origin === "manual" ? "sales_order" : e.origin || "sales_order",
          })),
        );
        setAdditionalExpenses([createEmptyAdditionalExpense()]);
      } else {
        setSoOriginExpenses([]);
        setAdditionalExpenses([createEmptyAdditionalExpense()]);
      }
    } else if (prefill.additionalExpenses?.length) {
      setAdditionalExpenses(prefill.additionalExpenses);
      setSoOriginExpenses([]);
    } else {
      setSoOriginExpenses([]);
    }
    setSchemeSettlementEntries(prefill.nearExpirySchemes);
    setEligibleCnSchemes([]);
    setSelectedCnSchemeId(null);
  };

  const clearDispatchLinkedFields = () => {
    setSelectedDispatchId("");
    setSoOriginExpenses([]);
    setSourceDispatchId("");
    setSalesOrderId(null);
    setCustomerLedgerId(null);
    setSalesOrderRef("");
    setSalesOrderDate("");
    setDispatchRef("");
    setDispatchDate("");
    setBillFrom("");
    setBillTo("");
    setShipTo("");
    setDispatchQty(0);
    setReferenceNo("");
    setSalesperson("");
    setWarehouse("Central Warehouse");
    setBranch("Head Office");
    setTransport(EMPTY_TRANSPORT_STATUTORY);
    setLines([createEmptyLine()]);
    setAdditionalExpenses([]);
    setError(null);
    setSchemeSettlementEntries([]);
    setEligibleCnSchemes([]);
    setSelectedCnSchemeId(null);
  };

  const onCustomerSelect = (
    id: string,
    customer: Customer | null,
    addressDefaults?: {
      billToId: string;
      shipToId: string;
      billingAddress: string;
      shippingAddress: string;
    },
  ) => {
    const customerChanged = customerId !== id;
    setCustomerId(id);
    if (!customer) {
      setCustomerFields(null);
      if (customerChanged) {
        licenseToastCustomerIdRef.current = null;
        clearDispatchLinkedFields();
      }
      return;
    }
    applyCustomerTransactionFields(customerMasterToTransactionFields(customer));
    const ledger = syncCustomerLedger(customer);
    setCustomerLedgerId(ledger?.id ?? null);
    if (ledger?.accountName) setReceivableLedger(ledger.accountName);
    if (addressDefaults) {
      setBillToId(addressDefaults.billToId);
      setShipToId(addressDefaults.shipToId);
      setBillingAddress(addressDefaults.billingAddress);
      setShippingAddress(addressDefaults.shippingAddress);
    }
    if (customerChanged) clearDispatchLinkedFields();
  };

  // Licence status toasts once per customer selection on invoice forms.
  useEffect(() => {
    if (!customerId) {
      licenseToastCustomerIdRef.current = null;
      return;
    }
    // Prefer UUID customer master ids for the details API.
    const looksLikeUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        String(customerId),
      );
    if (!looksLikeUuid) return;
    const customerKey = String(customerId);
    if (licenseToastCustomerIdRef.current === customerKey) return;

    let cancelled = false;
    void (async () => {
      try {
        const details = await SalesOrderService.getCustomerDetails(customerKey);
        if (cancelled) return;
        licenseToastCustomerIdRef.current = customerKey;
        const fields = customerLicenseFieldsFromApi(details);
        if (fields) {
          fields.customerName =
            fields.customerName || customerName || customerFields?.customerName || "";
          showCustomerLicenseToasts(fields);
        }
      } catch {
        // Silent: licence alerts are advisory; form must still work if details fail.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [customerId, customerName, customerFields?.customerName]);

  const onDispatchSelect = useCallback(
    (dispatchId: string, row: PendingDispatchInvoiceRow | null) => {
      setSelectedDispatchId(dispatchId);
      if (!dispatchId || !row) {
        setSourceDispatchId("");
        setSalesOrderId(null);
        setSalesOrderRef("");
        setDispatchRef("");
        setDispatchDate("");
        setReferenceNo("");
        setSalesperson("");
        setWarehouse("Central Warehouse");
        setBranch("Head Office");
        setLines([createEmptyLine()]);
        setAdditionalExpenses([]);
        setError(null);
        setSchemeSettlementEntries([]);
        setBackendPlaceOfSupplyInterstate(null);
        setBackendTotals(null);
        setSourceWarehouseState("");
        setDestinationWarehouseState("");
        return;
      }

      setDispatchDate(row.dispatchDate);
      setSourceDispatchId(dispatchId);
      setDispatchRef(row.dispatchNo);
      setReferenceNo(row.dispatchNo);

      void (async () => {
        try {
          const prepared = await SalesInvoiceService.prepareDispatch(dispatchId);
          const customer = prepared.customer || {};
          const warehouseSnap = prepared.warehouse || {};
          const billing = prepared.billing_address || {};
          const shipping = prepared.shipping_address || {};
          const pos = prepared.place_of_supply || {};
          const salespersonName =
            prepared.sales_order?.salesperson_name?.trim() ||
            (prepared.items || [])
              .map((item) => item.salesperson_name?.trim())
              .find(Boolean) ||
            "";
          const placeOfSupplyValue = resolvePreparePlaceOfSupply(
            pos,
            billing,
            shipping,
          );
          const customerState = String(billing.state || shipping.state || "");

          const lineItems = mapPrepareDispatchItemsToLineItems(
            prepared.items,
            prepared.dispatch.dispatch_number,
            salespersonName,
          );

          const suggestedExpenses = mapSuggestedAdditionalChargesToExpenses(
            prepared.suggested_additional_charges || [],
            "sales_order",
          );

          const customerName = String(
            customer.customer_name || customer.customerName || row.customerName || "",
          );
          const warehouseName = String(
            warehouseSnap.warehouse_name ||
              warehouseSnap.warehouseName ||
              row.warehouse ||
              "",
          );
          const warehouseUuid = String(
            warehouseSnap.warehouse_id || warehouseSnap.warehouseId || "",
          );
          const customerPayment = paymentFromPreparedCustomer(
            customer as Record<string, unknown>,
          );
          const invoiceDateToday = new Date().toISOString().split("T")[0];

          applySalesInvoicePrefill({
            invoiceType: "sales",
            sourceType: "sales_order",
            salesOrderId: prepared.sales_order?.sales_order_id ?? null,
            salesOrderNo: prepared.sales_order?.so_number || row.soNumber || "",
            salesOrderDate: String(prepared.sales_order?.order_date || "").slice(0, 10),
            sourceDispatchId: prepared.dispatch.dispatch_id,
            dispatchNo: prepared.dispatch.dispatch_number,
            dispatchDate: String(prepared.dispatch.dispatch_date || "").slice(0, 10),
            branch: warehouseName || "Head Office",
            warehouse: warehouseName || "Central Warehouse",
            salesperson: salespersonName || "—",
            referenceNo: prepared.dispatch.dispatch_number,
            paymentTerms: customerPayment.paymentTerms,
            creditDays: customerPayment.creditDays,
            dueDate: computeDueDate(invoiceDateToday, customerPayment.creditDays),
            invoiceDate: invoiceDateToday,
            customerId: (prepared.customer as any)?.customer_id || customer.customer_id || null,
            customerLedgerId: prepared.customer_ledger_id || null,
            customerCode: String(customer.customer_code || customer.customerCode || ""),
            customerName,
            customerMobile: String(customer.mobile_no || customer.mobile || ""),
            customerEmail: String(customer.email || ""),
            ...(() => {
              const gst = resolveCustomerGstPrefill(
                customer as Record<string, unknown>,
              );
              return {
                customerGst: gst.customerGst,
                customerGstCategory: gst.customerGstCategory,
                gstTreatment: gst.gstTreatment,
              };
            })(),
            billingAddress: String(
              billing.full_address || billing.address || customer.registered_gst_address || "",
            ),
            shippingAddress: String(
              shipping.full_address || shipping.address || customer.registered_gst_address || "",
            ),
            pan: String(customer.pan_no || customer.pan || ""),
            contactPerson: String(customer.contact_person || ""),
            placeOfSupply: placeOfSupplyValue,
            state: placeOfSupplyValue || customerState,
            receivableLedger: customerName,
            billFrom: warehouseName,
            billTo: customerName,
            shipTo: customerName,
            dispatchQty: lineItems.reduce((acc, l) => acc + (l.qty || 0), 0),
            transportMode: prepared.dispatch.transport_mode || "",
            transporterName: prepared.dispatch.transporter || "",
            transporterId: prepared.dispatch.transporter_id || "",
            vehicleNo: prepared.dispatch.vehicle_number || "",
            lrNo: prepared.dispatch.lr_number || "",
            lrDate: String(prepared.dispatch.lr_date || "").slice(0, 10),
            transportDocNo:
              prepared.dispatch.transport_doc_number ||
              prepared.dispatch.lr_number ||
              "",
            transportDocDate: String(
              prepared.dispatch.transport_doc_date ||
                prepared.dispatch.lr_date ||
                "",
            ).slice(0, 10),
            distanceKm:
              prepared.dispatch.approx_distance != null
                ? Number(prepared.dispatch.approx_distance)
                : null,
            lineItems,
            lineErrors: [],
            additionalExpenses: suggestedExpenses,
            nearExpirySchemes: [],
            sourceWarehouseGstin: String(
              (prepared.warehouse_gst as Record<string, unknown> | null)?.gst_number ||
                warehouseSnap.gst_number ||
                "",
            ),
            destinationWarehouseGstin: String(customer.gstin_no || customer.gstin || ""),
            sourceWarehouseState: String(warehouseSnap.state || ""),
            destinationWarehouseState: customerState || placeOfSupplyValue,
          } as unknown as SalesInvoicePrefill);

          setSourceWarehouseId(warehouseUuid || null);
          setBackendPlaceOfSupplyInterstate(
            resolvePreparePlaceOfSupplyInterstate(
              pos as Record<string, unknown> | null,
            ),
          );

          setTransport((prev) => ({
            ...prev,
            transportMode: prepared.dispatch.transport_mode || prev.transportMode,
            transporterName: prepared.dispatch.transporter || prev.transporterName,
            transporterId: prepared.dispatch.transporter_id || prev.transporterId,
            vehicleNo: prepared.dispatch.vehicle_number || prev.vehicleNo,
            lrNo: prepared.dispatch.lr_number || prev.lrNo,
            lrDate:
              String(prepared.dispatch.lr_date || "").slice(0, 10) || prev.lrDate,
            transportDocNo:
              prepared.dispatch.transport_doc_number ||
              prepared.dispatch.lr_number ||
              prev.transportDocNo,
            transportDocDate:
              String(
                prepared.dispatch.transport_doc_date ||
                  prepared.dispatch.lr_date ||
                  "",
              ).slice(0, 10) || prev.transportDocDate,
            distanceKm:
              prepared.dispatch.approx_distance != null &&
              Number(prepared.dispatch.approx_distance) > 0
                ? String(prepared.dispatch.approx_distance)
                : prev.distanceKm,
          }));
          if (prepared.totals) {
            dispatchTotalsReadyRef.current = true;
            setBackendTotals(prepared.totals);
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to prepare dispatch for invoice.",
          );
        }
      })();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    if (!sourceDispatchId) {
      dispatchTotalsReadyRef.current = false;
      setBackendTotals(null);
    }
  }, [sourceDispatchId]);

  useEffect(() => {
    if (isEdit) return;
    const dispatchId = routeDispatchId;
    const soId = routeSoId;
    const dispatchNo = routeDispatchNo;
    const routeSource = routeSourceType;
    const prefillKey = `${routeSource ?? ""}|${dispatchId ?? ""}|${soId ?? ""}|${dispatchNo ?? ""}`;
    if (prefillKeyRef.current === prefillKey) return;
    prefillKeyRef.current = prefillKey;

    if (routeSource === "sales_order") setSourceType("sales_order");
    else if (routeSource === "stock_transfer") setSourceType("stock_transfer");
    else if (routeSource === "sample_order") setSourceType("sample_order");

    if (dispatchId) {
      const loadPrefillFromBackend = async (dId: string) => {
        try {
          const prepared = await SalesInvoiceService.prepareDispatch(dId);
          const customer = prepared.customer || {};
          const warehouse = prepared.warehouse || {};
          const billing = prepared.billing_address || {};
          const shipping = prepared.shipping_address || {};
          const pos = prepared.place_of_supply || {};
          const salespersonName =
            prepared.sales_order?.salesperson_name?.trim() ||
            (prepared.items || [])
              .map((item) => item.salesperson_name?.trim())
              .find(Boolean) ||
            "";
          const placeOfSupplyValue = resolvePreparePlaceOfSupply(
            pos,
            billing,
            shipping,
          );
          const customerState = String(billing.state || shipping.state || "");

          const lineItems = mapPrepareDispatchItemsToLineItems(
            prepared.items,
            prepared.dispatch.dispatch_number,
            salespersonName,
          );

          const isSTDispatch = routeSource === "stock_transfer";
          const suggestedExpenses = mapSuggestedAdditionalChargesToExpenses(
            prepared.suggested_additional_charges || [],
            isSTDispatch ? "stock_transfer" : "sales_order",
          );

          const customerName = String(
            customer.customer_name || customer.customerName || "",
          );
          const warehouseName = String(
            warehouse.warehouse_name || warehouse.warehouseName || "",
          );
          // resolved below after stData is available

          const stData = prepared.stock_transfer ?? null;
          const transportDistanceKm =
            stData?.distance_km ??
            readTransportDistanceKm(stData?.transport_details) ??
            null;
          const sourceWhName = stData?.from_warehouse?.warehouse_name || warehouseName || "Central Warehouse";
          const destWhName = stData?.to_warehouse?.warehouse_name || customerName || "";
          const sourceWhGstin = readWarehouseGstin(
            prepared.source_warehouse_gst as Record<string, unknown> | null,
            stData?.from_warehouse as Record<string, unknown> | null,
            prepared.warehouse_gst as Record<string, unknown> | null,
            warehouse as Record<string, unknown>,
          );
          const destWhGstin = readWarehouseGstin(
            prepared.destination_warehouse_gst as Record<string, unknown> | null,
            stData?.to_warehouse as Record<string, unknown> | null,
            customer as Record<string, unknown>,
          );
          const sourceWhState = stData?.from_warehouse?.state || String(warehouse.state || "");
          const destWhState = stData?.to_warehouse?.state || customerState || placeOfSupplyValue;
          const billingAddressText = isSTDispatch
            ? String(
                billing.full_address ||
                  [
                    billing.address,
                    billing.city,
                    billing.state,
                    billing.pincode,
                  ]
                    .filter(Boolean)
                    .join(", ") ||
                  "",
              )
            : String(
                billing.full_address ||
                  billing.address ||
                  customer.registered_gst_address ||
                  "",
              );
          const shippingAddressText = isSTDispatch
            ? String(
                shipping.full_address ||
                  [
                    shipping.address,
                    shipping.city,
                    shipping.state,
                    shipping.pincode,
                  ]
                    .filter(Boolean)
                    .join(", ") ||
                  billingAddressText ||
                  "",
              )
            : String(
                shipping.full_address ||
                  shipping.address ||
                  customer.registered_gst_address ||
                  "",
              );

          const customerPayment = paymentFromPreparedCustomer(
            customer as Record<string, unknown>,
          );
          const invoiceDateToday = new Date().toISOString().split("T")[0];

          const prefill: any = {
            invoiceType: isSTDispatch ? "stock_transfer" : "sales",
            sourceType: routeSource,
            salesOrderId: prepared.sales_order?.sales_order_id ?? (isSTDispatch ? null : prepared.dispatch.source_id),
            salesOrderNo: isSTDispatch
              ? (stData?.transfer_no || "")
              : (prepared.sales_order?.so_number || ""),
            salesOrderDate: isSTDispatch
              ? ""
              : String(prepared.sales_order?.order_date || "").slice(0, 10),
            sourceDispatchId: prepared.dispatch.dispatch_id,
            dispatchNo: prepared.dispatch.dispatch_number,
            dispatchDate: String(prepared.dispatch.dispatch_date || "").slice(0, 10),
            branch: sourceWhName || "Head Office",
            warehouse: sourceWhName || "Central Warehouse",
            salesperson: salespersonName || "—",
            referenceNo: isSTDispatch
              ? (stData?.transfer_no || prepared.dispatch.dispatch_number)
              : prepared.dispatch.dispatch_number,
            paymentTerms: isSTDispatch ? "Immediate" : customerPayment.paymentTerms,
            creditDays: isSTDispatch ? 0 : customerPayment.creditDays,
            dueDate: isSTDispatch
              ? invoiceDateToday
              : computeDueDate(invoiceDateToday, customerPayment.creditDays),
            invoiceDate: invoiceDateToday,
            customerId: prepared.customer?.customer_id || customer.customer_id || null,
            customerLedgerId: prepared.customer_ledger_id || null,
            customerCode: String(customer.customer_code || customer.customerCode || ""),
            customerName: isSTDispatch ? destWhName : customerName,
            customerMobile: String(customer.mobile_no || customer.mobile || ""),
            customerEmail: String(customer.email || ""),
            ...(() => {
              const gst = resolveCustomerGstPrefill(
                customer as Record<string, unknown>,
              );
              return {
                customerGst: isSTDispatch ? destWhGstin : gst.customerGst,
                customerGstCategory: gst.customerGstCategory,
                gstTreatment: gst.gstTreatment,
              };
            })(),
            billingAddress: billingAddressText,
            shippingAddress: shippingAddressText,
            pan: String(customer.pan_no || customer.pan || ""),
            contactPerson: String(customer.contact_person || ""),
            placeOfSupply: isSTDispatch ? destWhState : placeOfSupplyValue,
            state: isSTDispatch ? destWhState : (placeOfSupplyValue || customerState),
            receivableLedger: isSTDispatch ? destWhName : customerName,
            billFrom: sourceWhName,
            billTo: isSTDispatch ? destWhName : customerName,
            shipTo: isSTDispatch ? destWhName : customerName,
            dispatchQty: lineItems.reduce((acc, l) => acc + (l.qty || 0), 0),
            transportMode:
              prepared.dispatch.transport_mode ||
              (transportDistanceKm != null ? "Road" : ""),
            transporterName: prepared.dispatch.transporter || "",
            transporterId: prepared.dispatch.transporter_id || "",
            vehicleNo: prepared.dispatch.vehicle_number || "",
            lrNo: prepared.dispatch.lr_number || "",
            lrDate: String(prepared.dispatch.lr_date || "").slice(0, 10),
            transportDocNo:
              prepared.dispatch.transport_doc_number ||
              prepared.dispatch.lr_number ||
              "",
            transportDocDate: String(
              prepared.dispatch.transport_doc_date ||
                prepared.dispatch.lr_date ||
                prepared.dispatch.dispatch_date ||
                "",
            ).slice(0, 10),
            distanceKm:
              prepared.dispatch.approx_distance != null
                ? Number(prepared.dispatch.approx_distance)
                : transportDistanceKm,
            lineItems,
            lineErrors: [],
            additionalExpenses: suggestedExpenses,
            nearExpirySchemes: [],
            sourceWarehouseGstin: sourceWhGstin,
            destinationWarehouseGstin: destWhGstin,
            sourceWarehouseState: sourceWhState,
            destinationWarehouseState: destWhState,
            sourceWarehouseId: stData?.from_warehouse?.warehouse_id ?? null,
            destinationWarehouseId: stData?.to_warehouse?.warehouse_id ?? null,
          };

          applySalesInvoicePrefill(prefill);
          setStockTransferRecordId(
            isSTDispatch ? (stData?.stock_transfer_id ?? null) : null,
          );
          const posInterstate = resolvePreparePlaceOfSupplyInterstate(
            pos as Record<string, unknown> | null,
          );
          if (typeof posInterstate === "boolean") {
            setBackendPlaceOfSupplyInterstate(posInterstate);
          } else if (isSTDispatch) {
            // Different-GSTIN create path forces IGST; align preview when POS flag absent.
            const gstinClass = classifyStockTransferByGstin({
              sourceGstin: sourceWhGstin,
              destinationGstin: destWhGstin,
            });
            setBackendPlaceOfSupplyInterstate(
              gstinClass.treatment === "DIFFERENT_GSTIN" ? true : null,
            );
          } else {
            setBackendPlaceOfSupplyInterstate(null);
          }
          setSourceWarehouseId(
            isSTDispatch
              ? (stData?.from_warehouse?.warehouse_id ?? null)
              : (String(
                  (warehouse as Record<string, unknown>).warehouse_id ||
                    (warehouse as Record<string, unknown>).warehouseId ||
                    "",
                ) || null),
          );
          setDestinationWarehouseId(stData?.to_warehouse?.warehouse_id ?? null);
          if (
            prepared.dispatch.transporter ||
            prepared.dispatch.vehicle_number ||
            prepared.dispatch.transport_mode ||
            transportDistanceKm != null
          ) {
            setTransport((prev) => ({
              ...prev,
              transportMode:
                prepared.dispatch.transport_mode || prev.transportMode,
              transporterName: prepared.dispatch.transporter || prev.transporterName,
              transporterId:
                prepared.dispatch.transporter_id || prev.transporterId,
              vehicleNo: prepared.dispatch.vehicle_number || prev.vehicleNo,
              lrNo: prepared.dispatch.lr_number || prev.lrNo,
              lrDate:
                String(prepared.dispatch.lr_date || "").slice(0, 10) ||
                prev.lrDate,
              transportDocNo:
                prepared.dispatch.transport_doc_number ||
                prepared.dispatch.lr_number ||
                prev.transportDocNo,
              transportDocDate:
                String(
                  prepared.dispatch.transport_doc_date ||
                    prepared.dispatch.lr_date ||
                    prepared.dispatch.dispatch_date ||
                    "",
                ).slice(0, 10) || prev.transportDocDate,
              distanceKm:
                prepared.dispatch.approx_distance != null &&
                Number(prepared.dispatch.approx_distance) > 0
                  ? String(prepared.dispatch.approx_distance)
                  : transportDistanceKm != null && transportDistanceKm > 0
                    ? String(transportDistanceKm)
                    : prev.distanceKm,
            }));
          }
          if (prepared.totals) {
            dispatchTotalsReadyRef.current = true;
            setBackendTotals(prepared.totals);
          }
        } catch (err) {
          console.error("Failed to load prefill from backend:", err);
          const msg =
            err instanceof Error
              ? err.message
              : "Failed to prepare dispatch for invoice.";
          setError(
            isSameGstinInvoiceError(msg)
              ? SAME_GSTIN_INVOICE_BLOCKED_MESSAGE
              : msg,
          );
        }
      };
      void loadPrefillFromBackend(dispatchId);
      return;
    }

    if (!soId) return;

    const prefill = buildSalesInvoicePrefill(
      Number(soId),
      dispatchNo,
      dispatchId,
    );

    if (!prefill) {
      const order = getOrderById(Number(soId));
      if (!order) return;
      setSalesOrderRef(order.soNumber);
      setReferenceNo(order.soNumber);
      setSalesOrderId(order.id);
      if (routeSource === "sales_order") setSourceType("sales_order");
      if (order.customerId) {
        setCustomerId(String(order.customerId));
        const c = customers.find((x) => x.id === order.customerId);
        if (c) applyCustomerFields(customerToInvoiceFields(c), customerMasterToTransactionFields(c));
      } else {
        setCustomerName(order.customerName);
      }
      return;
    }

    if (routeSource === "sales_order" && !prefill.sourceType) {
      prefill.sourceType = "sales_order";
    }
    applySalesInvoicePrefill(prefill);
  }, [isEdit, routeDispatchId, routeSoId, routeDispatchNo, routeSourceType, customers]);

  useEffect(() => {
    if (!isEdit || invoiceId == null) return;
    const rec = getInvoiceById(invoiceId);
    if (!rec) {
      router.replace(INVOICES_LIST_PATH);
      return;
    }
    if (!canEditInvoice(rec)) {
      router.replace(`${INVOICES_LIST_PATH}/${invoiceId}`);
      return;
    }
    const c = rec.customerId ? customers.find((x) => x.id === rec.customerId) : undefined;
    setInvoiceNo(rec.invoiceNo);
    setCustomerId(rec.customerId ? String(rec.customerId) : "");
    setCustomerCode(c?.customerCode ?? "");
    setCustomerName(rec.customerName);
    setCustomerMobile(rec.customerMobile);
    setCustomerEmail(rec.customerEmail);
    setCustomerGst(rec.customerGst);
    setCustomerGstCategory(rec.customerGstCategory ?? "");
    setSezSupplyType(rec.sezSupplyType ?? "");
    setLutNumber(rec.lutNumber ?? "");
    setLutDeclaration(rec.lutDeclaration ?? "");
    setBillingAddress(rec.billingAddress);
    setShippingAddress(rec.shippingAddress ?? rec.billingAddress);
    setPan(rec.pan ?? "");
    setContactPerson(rec.contactPerson ?? "");
    setPaymentTerms(rec.paymentTerms ?? "");
    setCreditDays(rec.creditDays ?? 0);
    setPlaceOfSupply(rec.placeOfSupply ?? "");
    setStateName(rec.state ?? "");
    setGstTreatment(rec.gstTreatment ?? "");
    setBackendPlaceOfSupplyInterstate(
      typeof rec.interstate === "boolean" ? rec.interstate : null,
    );
    setReceivableLedger(rec.receivableLedger ?? rec.customerName);
    if (c) {
      applyCustomerTransactionFields(customerMasterToTransactionFields(c));
      const addresses = getCustomerAddressesForSalesOrder(c);
      const { billToAddressId, shipToAddressId } = getDefaultBillShipAddressIds(addresses);
      setBillToId(billToAddressId);
      setShipToId(shipToAddressId);
      // Prefer invoice / resolved POS over master re-apply blank.
      setPlaceOfSupply(rec.placeOfSupply || c.stateName || "");
    }
    setSalesOrderRef(rec.salesOrderNo ?? rec.referenceNo ?? "");
    setSalesOrderDate("");
    setDispatchRef(rec.dispatchNo ?? "");
    const dispatch = rec.sourceDispatchId ? getDispatchById(rec.sourceDispatchId) : null;
    setDispatchDate(rec.dispatchDate || dispatch?.dispatchDate || "");
    setBillFrom(rec.warehouse ?? dispatch?.warehouse ?? "");
    setBillTo(rec.customerName);
    setShipTo(rec.customerName);
    setDispatchQty(rec.lineItems.reduce((s, l) => s + (l.qty || 0), 0));
    setBranch(rec.branch ?? "Head Office");
    setWarehouse(rec.warehouse ?? "Central Warehouse");
    setSourceWarehouseId(rec.warehouseUuid || null);
    setBankAccountId(
      typeof rec.bankAccountId === "string" ? rec.bankAccountId : null,
    );
    setBankAccountPrint(rec.bankAccountPrint ?? null);
    setSalesperson(rec.salesperson ?? "");
    setSalesOrderId(rec.salesOrderId ?? null);
    setInvoiceType(rec.invoiceType ?? (rec.invoiceNo.startsWith("STI-") ? "stock_transfer" : "sales"));
    setSourceType(rec.sourceType ?? "");
    setSourceDispatchId(rec.sourceDispatchId ?? "");
    setSelectedDispatchId(rec.sourceDispatchId ?? "");
    setCustomerLedgerId(rec.customerLedgerId ?? null);
    setTransport({
      ...EMPTY_TRANSPORT_STATUTORY,
      transportMode: rec.transportMode ?? "",
      transporterName: rec.transporterName ?? "",
      transporterId: rec.transporterId ?? "",
      secondaryTransporterName: rec.secondaryTransporterName ?? "",
      vehicleNo: rec.vehicleNo ?? "",
      lrNo: rec.lrNo ?? "",
      lrDate: rec.lrDate ?? "",
      transportDocNo: rec.transportDocNo ?? "",
      transportDocDate: rec.transportDocDate ?? "",
      distanceKm:
        rec.distanceKm != null && rec.distanceKm > 0 ? String(rec.distanceKm) : "",
      ewayBillNo: rec.ewayBillNo ?? "",
      ewayBillExpiryDate: rec.ewayBillExpiryDate ?? "",
      ewayBillStatus: (rec.ewayBillStatus ?? "not_generated") as GoodsEwayStatus,
      eInvoiceNo: rec.eInvoiceNo ?? "",
      acknowledgementNo: rec.acknowledgementNo ?? "",
      acknowledgementDate: rec.acknowledgementDate ?? "",
      irn: rec.irn ?? "",
      eInvoiceStatus: (rec.eInvoiceStatus ?? "not_generated") as GoodsEInvoiceStatus,
      qrCodeAvailable: Boolean(rec.qrCodeAvailable),
    });
    setCustomerNotes(rec.customerNotes ?? "");
    setTermsAndConditions(rec.termsAndConditions ?? "");
    setInternalRemarks(rec.internalRemarks ?? rec.remarks ?? "");
    setNarration(rec.internalRemarks || rec.remarks || rec.customerNotes || "");
    const expenses = resolveInvoiceAdditionalExpenses(
      rec.additionalExpenses,
      rec.shippingCharges,
      rec.otherCharges,
    );
    setAdditionalExpenses(
      expenses.length ? expenses : [createEmptyAdditionalExpense()],
    );
    setInvoiceDate(rec.invoiceDate);
    setDueDate(rec.dueDate);
    setReferenceNo(rec.referenceNo);
    setRemarks(rec.remarks);
    setLines(rec.lineItems.length ? rec.lineItems : [createEmptyLine()]);
    setSchemeSettlementEntries(rec.nearExpirySchemeSettlements ?? []);
  }, [isEdit, invoiceId, router, customers]);

  const [baselineReady, setBaselineReady] = useState(false);
  const searchParamsKey = `${routeSourceType ?? ""}|${routeDispatchId ?? ""}|${routeSoId ?? ""}|${routeDispatchNo ?? ""}`;
  useEffect(() => {
    setBaselineReady(false);
    const id = window.setTimeout(() => setBaselineReady(true), 350);
    return () => window.clearTimeout(id);
  }, [isEdit, invoiceId, searchParamsKey]);

  /** Serialize heavy arrays independently so narration/bank edits don't re-stringify them. */
  const linesDirtyKey = useMemo(() => JSON.stringify(lines), [lines]);
  const expensesDirtyKey = useMemo(
    () => JSON.stringify(additionalExpenses),
    [additionalExpenses],
  );
  const schemesDirtyKey = useMemo(
    () => JSON.stringify(schemeSettlementEntries),
    [schemeSettlementEntries],
  );
  const transportDirtyKey = useMemo(() => JSON.stringify(transport), [transport]);

  const formSnapshot = useMemo(
    () => ({
      customerId,
      customerName,
      invoiceDate,
      dueDate,
      referenceNo,
      branch,
      warehouse,
      bankAccountId,
      remarks,
      narration,
      linesDirtyKey,
      expensesDirtyKey,
      invoiceType,
      sourceType,
      selectedDispatchId,
      customerNotes,
      termsAndConditions,
      internalRemarks,
      salesperson,
      schemesDirtyKey,
      transportDirtyKey,
      placeOfSupply,
    }),
    [
      customerId,
      customerName,
      invoiceDate,
      dueDate,
      referenceNo,
      branch,
      warehouse,
      bankAccountId,
      remarks,
      narration,
      linesDirtyKey,
      expensesDirtyKey,
      invoiceType,
      sourceType,
      selectedDispatchId,
      customerNotes,
      termsAndConditions,
      internalRemarks,
      salesperson,
      schemesDirtyKey,
      transportDirtyKey,
      placeOfSupply,
    ],
  );
  const isDirty = useFormDirtySnapshot(formSnapshot, { ready: baselineReady });
  const { requestCancel, discardDialog } = useTransactionFormCancel({
    listHref,
    isDirty,
  });

  const lineTotals = useMemo(() => calculateInvoiceTotals(lines), [lines]);

  const expenseTotals = useMemo(
    () => calcAdditionalExpensesTotals(additionalExpenses),
    [additionalExpenses],
  );

  const totals = useMemo(() => {
    const lineTaxable = Math.round(
      (lineTotals.subtotal - lineTotals.discountTotal) * 100,
    ) / 100;
    // GST after additional discount on product taxable; ADD-charge GST unchanged.
    const scaledLineGst = scaleLineGstAfterAdditionalDiscount(
      lineTaxable,
      lineTotals.taxAmount,
      expenseTotals.deductTaxableAmount,
    );
    const taxAmount =
      Math.round((scaledLineGst + expenseTotals.gstAmount) * 100) / 100;
    const subtotal =
      Math.round((lineTotals.subtotal + expenseTotals.taxableAmount) * 100) / 100;
    const taxableAfterCharges =
      Math.round((lineTaxable + expenseTotals.taxableAmount) * 100) / 100;
    const unrounded =
      Math.round((taxableAfterCharges + taxAmount) * 100) / 100;
    const autoRoundOff = computeAutomaticRoundOff(unrounded);
    const grandTotal = Math.round((unrounded + autoRoundOff) * 100) / 100;
    return {
      subtotal,
      discountTotal: lineTotals.discountTotal,
      taxAmount,
      productSubtotal: lineTotals.subtotal,
      expenseTaxable: expenseTotals.taxableAmount,
      expenseAddTaxable: expenseTotals.addTaxableAmount,
      expenseDeductTaxable: expenseTotals.deductTaxableAmount,
      expenseGst: expenseTotals.gstAmount,
      roundOff: autoRoundOff,
      grandTotal,
    };
  }, [lineTotals, expenseTotals]);
  const roundOff = totals.roundOff;

  const isDispatchGenerationPreview =
    !isEdit &&
    Boolean(sourceDispatchId) &&
    (isSalesOrderGeneration || isStockTransferGeneration);

  const dispatchTotalsPreview = useMemo(() => {
    if (!backendTotals) return null;
    const n = (value: string) => Number(value) || 0;
    return {
      roundOff: n(backendTotals.round_off_amount),
      grandTotal: n(backendTotals.invoice_amount),
      gstAmount: n(backendTotals.gst_amount),
      cgst: n(backendTotals.cgst_amount),
      sgst: n(backendTotals.sgst_amount),
      igst: n(backendTotals.igst_amount),
      grossAmount: n(backendTotals.gross_amount),
      discountAmount: n(backendTotals.product_discount_amount),
      additionalChargeAmount: n(backendTotals.additional_charge_amount),
      taxableAmount: n(backendTotals.taxable_amount),
    };
  }, [backendTotals]);

  useEffect(() => {
    if (
      !isDispatchGenerationPreview ||
      !sourceDispatchId ||
      !dispatchTotalsReadyRef.current
    ) {
      return;
    }

    const charges = toAdditionalChargePayloadList(additionalExpenses, "INVOICE").filter(
      (c) =>
        Boolean(c.charge_name?.trim()) &&
        Boolean(c.ledger_id?.trim()) &&
        Number(c.amount) > 0 &&
        (c.gst_applicable ? Boolean(c.hsn_id?.trim()) : true),
    );

    const lineOverrides = lines.map(toDispatchLineItemOverride);

    let cancelled = false;
    const timer = window.setTimeout(() => {
      SalesInvoiceService.previewDispatchTotals(sourceDispatchId, {
        additional_charges: charges,
        round_off_amount: roundOff,
        line_item_overrides: lineOverrides,
      })
        .then((previewTotals) => {
          if (cancelled) return;
          setBackendTotals(previewTotals);
        })
        .catch(() => {
          /* keep last good preview while charge rows are edited */
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    isDispatchGenerationPreview,
    sourceDispatchId,
    additionalExpenses,
    roundOff,
    lines,
  ]);

  const accountingPreview = useMemo(() => {
    if (isSalesOrderInvoice) return null;
    return {
      invoiceNo: invoiceNo || "Auto",
      invoiceStatus: "draft" as const,
      customerName: customerName.trim() || "Customer",
      grandTotal: totals.grandTotal,
      taxAmount: totals.taxAmount,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      lineItems: lines.filter((l) => l.productName || l.productId),
      placeOfSupply,
    };
  }, [
    isSalesOrderInvoice,
    invoiceNo,
    customerName,
    totals,
    lines,
    placeOfSupply,
  ]);

  const showSezSupply = isSezGstCategory(customerGstCategory);

  const stockTransferGstinClass = useMemo(() => {
    if (!(invoiceType === "stock_transfer" || isStockTransferGeneration)) {
      return null;
    }
    return classifyStockTransferByGstin({
      sourceGstin: sourceWarehouseGstin,
      destinationGstin: destinationWarehouseGstin,
    });
  }, [
    invoiceType,
    isStockTransferGeneration,
    sourceWarehouseGstin,
    destinationWarehouseGstin,
  ]);

  const sameGstinStockTransferBlocked = Boolean(
    stockTransferGstinClass && isSameGstinTreatment(stockTransferGstinClass.treatment),
  );

  const interstateGst = useMemo(() => {
    if (invoiceType === "stock_transfer" || isStockTransferGeneration) {
      return resolveStockTransferInterstateDisplay({
        treatment: stockTransferGstinClass?.treatment ?? "UNKNOWN",
        backendIsInterstate: backendPlaceOfSupplyInterstate,
        backendIgstAmount: backendTotals ? Number(backendTotals.igst_amount) : null,
        backendCgstAmount: backendTotals ? Number(backendTotals.cgst_amount) : null,
      });
    }
    // Compare Place of Supply to issuing warehouse state (not hardcoded Maharashtra).
    return resolveSalesInterstateDisplay({
      placeOfSupply:
        placeOfSupply || destinationWarehouseState || stateName || "",
      supplierState: sourceWarehouseState || "",
      supplierGstin: sourceWarehouseGstin || "",
      customerGstin: customerGst || destinationWarehouseGstin || "",
      backendIsInterstate: backendPlaceOfSupplyInterstate,
      gstTreatment,
    });
  }, [
    gstTreatment,
    placeOfSupply,
    stateName,
    sourceWarehouseState,
    destinationWarehouseState,
    sourceWarehouseGstin,
    destinationWarehouseGstin,
    customerGst,
    invoiceType,
    isStockTransferGeneration,
    stockTransferGstinClass,
    backendPlaceOfSupplyInterstate,
    backendTotals,
  ]);

  // Preview SI / ST invoice number from DocumentSequence (create only).
  // Stock Transfer: ST/ series; number follows source warehouse (issuer), not Place of Supply.
  useEffect(() => {
    if (isEdit) return;
    let cancelled = false;
    const stMode =
      isStockTransferGeneration || invoiceType === "stock_transfer";
    const params = stMode
      ? sourceWarehouseId
        ? {
            warehouseId: sourceWarehouseId,
            invoiceType: "STOCK_TRANSFER",
          }
        : {
            state:
              sourceWarehouseState.trim() ||
              stateName.trim() ||
              "Maharashtra",
            invoiceType: "STOCK_TRANSFER",
          }
      : {
          state: stateName.trim() || placeOfSupply.trim() || "Maharashtra",
        };
    SalesInvoiceNumberService.getPreviewNumber(params)
      .then((num) => {
        if (!cancelled) setPreviewInvoiceNo(num);
      })
      .catch(() => {
        if (!cancelled) setPreviewInvoiceNo("");
      });
    return () => {
      cancelled = true;
    };
  }, [
    isEdit,
    isStockTransferGeneration,
    invoiceType,
    sourceWarehouseId,
    sourceWarehouseState,
    stateName,
    placeOfSupply,
  ]);

  const sezLutResolution = useMemo(
    () =>
      showSezSupply
        ? resolveSezLutSupply({
            customerGstCategory,
            transactionDate: invoiceDate,
          })
        : { appliesLut: false },
    [showSezSupply, customerGstCategory, invoiceDate],
  );

  useEffect(() => {
    if (!showSezSupply) {
      setSezSupplyType("");
      setLutNumber("");
      setLutDeclaration("");
      return;
    }

    if (sezLutResolution.appliesLut) {
      setSezSupplyType("lut_bond");
      setLutNumber(sezLutResolution.lutNumber ?? "");
      setLutDeclaration(sezLutResolution.declaration ?? LUT_SUPPLY_DECLARATION);
      setLines((prev) => {
        if (prev.every((line) => line.taxPct === 0)) return prev;
        return prev.map((line) =>
          line.taxPct === 0 ? line : { ...line, taxPct: 0 },
        );
      });
      return;
    }

    setSezSupplyType("with_igst");
    setLutNumber("");
    setLutDeclaration("");
  }, [
    showSezSupply,
    sezLutResolution.appliesLut,
    sezLutResolution.lutNumber,
    sezLutResolution.declaration,
  ]);

  const bankPrintDetails = bankAccountPrint;

  const handleBankAccountChange = useCallback(
    (id: string | null, option?: WarehouseMappedBankAccountSelectOption) => {
      setBankAccountId(id);
      setBankAccountPrint(bankAccountOptionToPrintDetails(option) ?? null);
    },
    [],
  );

  const buildInput = (invoiceStatus: InvoiceStatus) => {
    const soMode = isSalesOrderGeneration || sourceType === "sales_order";
    const stMode = isStockTransferGeneration || sourceType === "stock_transfer";
    const smMode = isSampleOrderGeneration || sourceType === "sample_order";
    const goodsMode = soMode || stMode;
    const narrationText = goodsMode || smMode
      ? narration.trim()
      : internalRemarks.trim() || remarks.trim();
    const sampleLines = smMode
      ? lines
          .filter((l) => l.productName || l.productId)
          .map((l) =>
            recalculateLineItem({
              ...l,
              unitPrice: 0,
              amount: 0,
              dealerPrice: 0,
              finalRate: 0,
              description: "",
              /** Preserve taxPct / discountPct / scheme / costPrice for reference + inventory posting. */
            }),
          )
      : null;
    return {
      invoiceDate,
      dueDate: smMode ? invoiceDate : dueDate,
      referenceNo: referenceNo.trim() || salesOrderRef.trim(),
      remarks: narrationText,
      customerId: customerId && !isNaN(Number(customerId)) ? Number(customerId) : null,
      customerName: customerName.trim(),
      customerMobile: customerMobile.trim(),
      customerEmail: customerEmail.trim(),
      customerGst: customerGst.trim(),
      customerGstCategory: customerGstCategory || undefined,
      sezSupplyType: showSezSupply && sezSupplyType
        ? (sezSupplyType as "lut_bond" | "with_igst")
        : undefined,
      lutNumber: sezLutResolution.appliesLut ? lutNumber : undefined,
      lutDeclaration: sezLutResolution.appliesLut ? lutDeclaration : undefined,
      billingAddress: billingAddress.trim(),
      shippingAddress: shippingAddress.trim(),
      pan: pan.trim(),
      contactPerson: contactPerson.trim(),
      paymentTerms: smMode ? "N/A" : paymentTerms,
      creditDays: smMode ? 0 : creditDays,
      placeOfSupply,
      state: stateName,
      gstTreatment,
      receivableLedger: smMode ? "" : receivableLedger,
      salesOrderNo: salesOrderRef.trim(),
      salesOrderId: smMode ? null : (salesOrderId && !isNaN(Number(salesOrderId)) ? Number(salesOrderId) : null),
      sourceDispatchId: sourceDispatchId || undefined,
      dispatchDate: dispatchDate || undefined,
      sourceType: (sourceType ||
        (soMode
          ? "sales_order"
          : stMode
            ? "stock_transfer"
            : smMode
              ? "sample_order"
              : undefined)) as SalesInvoiceSourceType | undefined,
      customerLedgerId: smMode ? null : customerLedgerId,
      dispatchNo: dispatchRef.trim(),
      branch: branch.trim(),
      warehouse: warehouse.trim(),
      warehouseUuid: sourceWarehouseId || undefined,
      bankAccountId,
      bankAccountPrint: bankAccountPrint ?? null,
      salesperson: salesperson.trim(),
      transportMode: goodsMode ? transport.transportMode.trim() : undefined,
      transporterName: goodsMode ? transport.transporterName.trim() : undefined,
      transporterId: goodsMode ? transport.transporterId.trim() : undefined,
      vehicleNo: goodsMode ? transport.vehicleNo.trim() : undefined,
      lrNo: goodsMode ? transport.lrNo.trim() : undefined,
      lrDate: goodsMode ? transport.lrDate.trim() || undefined : undefined,
      transportDocNo: goodsMode ? transport.transportDocNo.trim() : undefined,
      transportDocDate: goodsMode ? transport.transportDocDate.trim() || undefined : undefined,
      distanceKm: goodsMode
        ? transport.distanceKm.trim()
          ? Number(transport.distanceKm)
          : null
        : undefined,
      ewayBillNo: goodsMode ? transport.ewayBillNo.trim() : undefined,
      ewayBillExpiryDate: goodsMode
        ? transport.ewayBillExpiryDate.trim() || undefined
        : undefined,
      ewayBillStatus: goodsMode ? transport.ewayBillStatus : undefined,
      eInvoiceNo: goodsMode ? transport.eInvoiceNo.trim() : undefined,
      acknowledgementNo: goodsMode ? transport.acknowledgementNo.trim() : undefined,
      acknowledgementDate: goodsMode
        ? transport.acknowledgementDate.trim() || undefined
        : undefined,
      irn: goodsMode ? transport.irn.trim() : undefined,
      eInvoiceStatus: goodsMode ? transport.eInvoiceStatus : undefined,
      qrCodeAvailable: goodsMode ? transport.qrCodeAvailable : undefined,
      customerNotes: goodsMode || smMode ? "" : customerNotes.trim(),
      termsAndConditions: goodsMode || smMode ? "" : termsAndConditions.trim(),
      internalRemarks: goodsMode || smMode ? narrationText : internalRemarks.trim(),
      ...(smMode
        ? deriveLegacyChargeFields([])
        : deriveLegacyChargeFields(additionalExpenses)),
      additionalExpenses: smMode
        ? []
        : additionalExpenses.filter((e) => e.expenseHead.trim() || e.amount > 0),
      roundOff: smMode ? 0 : roundOff,
      adjustment: 0,
      tdsTcs: 0,
      lineItems: sampleLines ?? lines.filter((l) => l.productName || l.productId),
      attachments,
      invoiceStatus,
      invoiceType: smMode ? ("sample_order" as const) : invoiceType,
      documentType: smMode
        ? ("proforma_invoice" as InvoiceDocumentKind)
        : undefined,
      nearExpirySchemeSettlements:
        smMode || !schemeSettlementEntries.length
          ? undefined
          : schemeSettlementEntries.map((entry) =>
              "settlementMethod" in entry
                ? entry
                : mapDispatchSchemeToInvoiceSettlement(entry),
            ),
    };
  };

  const isManualInvoice = !sourceDispatchId;

  const isStockTransferInvoice = invoiceType === "stock_transfer";

  const useLocalDispatchSummary =
    isSalesOrderGeneration || isStockTransferGeneration;

  const outputGstSplit = useMemo(() => {
    if (
      isDispatchGenerationPreview &&
      !useLocalDispatchSummary &&
      dispatchTotalsPreview
    ) {
      return {
        cgst: dispatchTotalsPreview.cgst,
        sgst: dispatchTotalsPreview.sgst,
        igst: dispatchTotalsPreview.igst,
      };
    }
    if (useLocalDispatchSummary || !dispatchTotalsPreview) {
      // Prefer header tax (already scaled after additional discount).
      return splitInvoiceGst(totals.taxAmount, interstateGst);
    }
    return splitInvoiceGst(totals.taxAmount, interstateGst);
  }, [
    isDispatchGenerationPreview,
    useLocalDispatchSummary,
    dispatchTotalsPreview,
    totals.taxAmount,
    interstateGst,
  ]);

  /** Fingerprint of values that invalidate generated statutory docs when changed. */
  const statutoryValueFingerprint = useMemo(
    () =>
      JSON.stringify({
        lines: lines.map((l) => ({
          id: l.id,
          qty: l.qty,
          unitPrice: l.unitPrice,
          discountPct: l.discountPct,
          taxPct: l.taxPct,
          amount: l.amount,
        })),
        expenses: additionalExpenses.map((e) => ({
          id: e.id,
          amount: e.amount,
          gstApplicable: e.gstApplicable,
          gstPct: e.gstPct,
          expenseHead: e.expenseHead,
        })),
        roundOff,
        placeOfSupply,
        invoiceDate,
        grandTotal: totals.grandTotal,
        taxAmount: totals.taxAmount,
        transportMode: transport.transportMode,
        vehicleNo: transport.vehicleNo,
        transporterName: transport.transporterName,
        distanceKm: transport.distanceKm,
        transportDocNo: transport.transportDocNo,
        transportDocDate: transport.transportDocDate,
      }),
    [
      lines,
      additionalExpenses,
      roundOff,
      placeOfSupply,
      invoiceDate,
      totals.grandTotal,
      totals.taxAmount,
      transport.transportMode,
      transport.vehicleNo,
      transport.transporterName,
      transport.distanceKm,
      transport.transportDocNo,
      transport.transportDocDate,
    ],
  );

  useEffect(() => {
    if (!isSalesOrderInvoice && !isStockTransferGeneration) return;
    const prevFp = statutoryFingerprintRef.current;
    if (prevFp == null) {
      statutoryFingerprintRef.current = statutoryValueFingerprint;
      return;
    }
    if (prevFp === statutoryValueFingerprint) return;

    const shouldMarkStale =
      transport.eInvoiceStatus === "generated" ||
      transport.ewayBillStatus === "generated" ||
      transport.ewayBillStatus === "manual";

    statutoryFingerprintRef.current = statutoryValueFingerprint;
    if (!shouldMarkStale) return;

    setTransport((prev) => {
      const next = { ...prev };
      let changed = false;
      if (prev.eInvoiceStatus === "generated") {
        next.eInvoiceStatus = "stale";
        changed = true;
      }
      if (prev.ewayBillStatus === "generated" || prev.ewayBillStatus === "manual") {
        next.ewayBillStatus = "stale";
        changed = true;
      }
      return changed ? next : prev;
    });
    // Only react to value fingerprint changes — status reads are intentional snapshots.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSalesOrderInvoice, isStockTransferGeneration, statutoryValueFingerprint]);

  const scrollToStatutory = useCallback(() => {
    document.getElementById("goods-statutory-generation")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, []);

  const validateGoodsInvoiceCore = useCallback((): string | null => {
    if (!customerName.trim()) return "Select a customer from Customer Master.";
    if (!invoiceDate?.trim()) return "Invoice Date is required.";
    if (bankAccountId == null && !sourceDispatchId) {
      return "Select a Bank Account for the invoice PDF.";
    }
    if (!placeOfSupply.trim()) {
      return "Place of Supply is required. Check customer / ship-to state.";
    }
    {
      const treatment = gstTreatment.trim().toLowerCase();
      const category = customerGstCategory.trim().toLowerCase();
      const isUnregistered =
        treatment === "unregistered" || category === "unregistered";
      if (
        !isUnregistered &&
        (treatment === "registered" || category === "regular") &&
        !customerGst.trim()
      ) {
        return "Customer GSTIN is required for registered customers.";
      }
    }
    const validLines = lines.filter((l) => l.productName || l.productId);
    if (validLines.length === 0) return "Add at least one product line.";
    const badQty = validLines.find((l) => !(l.qty > 0));
    if (badQty) {
      return `Invoice quantity must be greater than zero for "${badQty.productName || "line item"}".`;
    }
    const missingProduct = validLines.find((l) => !l.productId);
    // createFromDispatch rebuilds lines from dispatch — skip local product-id gate
    if (missingProduct && !sourceDispatchId) {
      return `Product mapping missing for "${missingProduct.productName || "line item"}".`;
    }
    const chargeErr = validateGoodsAdditionalCharges(additionalExpenses, {
      allowAdditionalDiscount:
        !isStockTransferGeneration &&
        invoiceType !== "stock_transfer" &&
        !isSampleOrderGeneration,
    });
    if (chargeErr) return chargeErr;
    return null;
  }, [
    customerName,
    invoiceDate,
    bankAccountId,
    placeOfSupply,
    gstTreatment,
    customerGstCategory,
    customerGst,
    lines,
    additionalExpenses,
    sourceDispatchId,
    isStockTransferGeneration,
    isSampleOrderGeneration,
    invoiceType,
  ]);

  const validateStockTransferInvoiceCore = useCallback((): string | null => {
    if (!customerName.trim()) return "Destination warehouse is required.";
    if (!warehouse.trim()) return "Source warehouse is required.";
    if (!invoiceDate?.trim()) return "Invoice Date is required.";
    if (!placeOfSupply.trim()) {
      return "Place of Supply is required (Destination Warehouse State).";
    }
    if (!sourceWarehouseGstin.trim()) {
      return "Source Warehouse GSTIN is required. Update Warehouse Master.";
    }
    if (!destinationWarehouseGstin.trim()) {
      return "Destination Warehouse GSTIN is required. Update Warehouse Master.";
    }
    const validLines = lines.filter((l) => l.productName || l.productId);
    if (validLines.length === 0) return "Add at least one product line.";
    const badQty = validLines.find((l) => !(l.qty > 0));
    if (badQty) {
      return `Invoice quantity must be greater than zero for "${badQty.productName || "line item"}".`;
    }
    const missingProduct = validLines.find((l) => !l.productId);
    if (missingProduct && !sourceDispatchId) {
      return `Product mapping missing for "${missingProduct.productName || "line item"}".`;
    }
    const cpErr = validateStockTransferCostPrices(lines);
    if (cpErr) return cpErr;
    const chargeErr = validateGoodsAdditionalCharges(additionalExpenses, {
      allowAdditionalDiscount: false,
    });
    if (chargeErr) return chargeErr;
    return null;
  }, [
    customerName,
    warehouse,
    invoiceDate,
    placeOfSupply,
    sourceWarehouseGstin,
    destinationWarehouseGstin,
    lines,
    additionalExpenses,
    sourceDispatchId,
  ]);

  const validateSampleOrderInvoiceCore = useCallback((): string | null => {
    if (!customerName.trim()) return "Customer is required.";
    if (!invoiceDate?.trim()) return "Invoice Date is required.";
    const validLines = lines.filter((l) => l.productName || l.productId);
    if (validLines.length === 0) return "Add at least one sample product line.";
    const badQty = validLines.find((l) => !(l.qty > 0));
    if (badQty) {
      return `Quantity must be greater than zero for "${badQty.productName || "line item"}".`;
    }
    const missingProduct = validLines.find((l) => !l.productId);
    if (missingProduct) {
      return `Product mapping missing for "${missingProduct.productName || "line item"}". Check Product Master.`;
    }
    const cpErr = validateSampleOrderCostPrices(validLines);
    if (cpErr) return cpErr;
    const stockErr = validateSampleOrderBatchStock(validLines);
    if (stockErr) return stockErr;
    return null;
  }, [customerName, invoiceDate, lines]);

  const submit = async (asDraft: boolean) => {
    if (savingRef.current || saving) return;
    setError(null);
    setSuccess(null);
    if (!customerName.trim()) {
      setError(
        isStockTransferInvoice
          ? "Destination warehouse is required."
          : "Select a customer from Customer Master.",
      );
      return;
    }
    if (isSalesOrderGeneration || sourceType === "sales_order") {
      if (!invoiceDate?.trim()) {
        setError("Invoice Date is required.");
        return;
      }
      if (bankAccountId == null) {
        setError("Select a Bank Account for the invoice PDF.");
        return;
      }
      if (!placeOfSupply.trim()) {
        setError("Place of Supply is required. Check customer / ship-to state.");
        return;
      }
      {
        const treatment = gstTreatment.trim().toLowerCase();
        const category = customerGstCategory.trim().toLowerCase();
        const isUnregistered =
          treatment === "unregistered" || category === "unregistered";
        if (
          !isUnregistered &&
          (treatment === "registered" || category === "regular") &&
          !customerGst.trim()
        ) {
          setError("Customer GSTIN is required for registered customers.");
          return;
        }
      }
      if (!asDraft) {
        // Transport / transporter fields are optional at Sales Invoice generation.
        // Only validate consistency when related values are provided.
        if (
          transport.lrDate.trim() &&
          transport.transportDocDate.trim() &&
          transport.transportDocDate.trim() < transport.lrDate.trim()
        ) {
          setError("Transport Doc Date cannot be earlier than LR Date.");
          return;
        }
        if (transport.ewayBillNo.trim() && !transport.ewayBillExpiryDate.trim()) {
          setError("E-Way Bill Expiry Date is required when E-Way Bill No. is entered.");
          return;
        }
      }
      const chargeErr = validateGoodsAdditionalCharges(additionalExpenses, {
        allowAdditionalDiscount: true,
      });
      if (chargeErr) {
        setError(chargeErr);
        return;
      }
    } else if (
      !isSampleOrderGeneration &&
      sourceType !== "sample_order" &&
      !isStockTransferGeneration &&
      sourceType !== "stock_transfer"
    ) {
      // Manual Sales Invoice — same Additional Charges validation as dispatch-generated.
      const chargeErr = validateGoodsAdditionalCharges(additionalExpenses, {
        allowAdditionalDiscount: true,
      });
      if (chargeErr) {
        setError(chargeErr);
        return;
      }
    }
    if (isStockTransferGeneration || sourceType === "stock_transfer") {
      if (sameGstinStockTransferBlocked) {
        setError(SAME_GSTIN_INVOICE_BLOCKED_MESSAGE);
        return;
      }
      const stErr = validateStockTransferInvoiceCore();
      if (stErr) {
        setError(stErr);
        return;
      }
      if (!asDraft) {
        // Transport / transporter fields are optional at Stock Transfer invoice generation.
        if (
          transport.lrDate.trim() &&
          transport.transportDocDate.trim() &&
          transport.transportDocDate.trim() < transport.lrDate.trim()
        ) {
          setError("Transport Doc Date cannot be earlier than LR Date.");
          return;
        }
      }
    }
    if (isSampleOrderGeneration || sourceType === "sample_order") {
      const smErr = validateSampleOrderInvoiceCore();
      if (smErr) {
        setError(smErr);
        return;
      }
    }
    const validLines = lines.filter((l) => l.productName || l.productId);
    if (validLines.length === 0) {
      setError("Add at least one product or service line.");
      return;
    }
    if (
      isSalesOrderGeneration ||
      sourceType === "sales_order" ||
      isStockTransferGeneration ||
      sourceType === "stock_transfer"
    ) {
      const badQty = validLines.find((l) => !(l.qty > 0));
      if (badQty) {
        setError(
          `Invoice quantity must be greater than zero for "${badQty.productName || "line item"}".`,
        );
        return;
      }
    }
    const missingProduct = validLines.find((l) => !l.productId);
    if (
      missingProduct &&
      !(
        sourceDispatchId &&
        (isSalesOrderGeneration ||
          isStockTransferGeneration ||
          sourceType === "sales_order" ||
          sourceType === "stock_transfer")
      )
    ) {
      setError(
        `Product mapping missing for "${missingProduct.productName || "line item"}". Please check Product Master or regenerate from Pending Invoice.`,
      );
      return;
    }
    try {
      savingRef.current = true;
      setSaving(true);
      const status: InvoiceStatus = asDraft ? "draft" : "sent";

      const goToInvoiceList = (message: string, href = listHref) => {
        dispatchAccountsDataChanged("sales-invoices");
        showToast(message, "success");
        // replace + no post-success setState — setSaving(false) after push can abort soft nav
        router.replace(href);
      };

      if ((isSalesOrderGeneration || isStockTransferGeneration) && !asDraft) {
        const charges = toAdditionalChargePayloadList(additionalExpenses, "INVOICE");

        const lineItemOverrides = lines.map(toDispatchLineItemOverride);

        await SalesInvoiceService.createFromDispatch(sourceDispatchId, {
          invoice_date: invoiceDate,
          due_date: dueDate || undefined,
          narration: narration.trim() || undefined,
          remarks: narration.trim() || remarks.trim() || undefined,
          transporter: transport.transporterName.trim() || undefined,
          transporter_id: transport.transporterId.trim() || undefined,
          transport_mode: transport.transportMode.trim() || undefined,
          vehicle_number: transport.vehicleNo.trim() || undefined,
          lr_number: transport.lrNo.trim() || undefined,
          lr_date: transport.lrDate.trim() || undefined,
          transport_doc_number:
            transport.transportDocNo.trim() || transport.lrNo.trim() || undefined,
          transport_doc_date:
            transport.transportDocDate.trim() || transport.lrDate.trim() || undefined,
          approx_distance: transport.distanceKm.trim()
            ? Number(transport.distanceKm)
            : undefined,
          secondary_transporter_name:
            transport.secondaryTransporterName.trim() || undefined,
          // IRN / EWB are generated from invoice view after posting (real PeriOne flow).
          additional_charges: charges.length > 0 ? charges : undefined,
          round_off_amount: roundOff,
          line_item_overrides: lineItemOverrides.length > 0 ? lineItemOverrides : undefined,
          selected_cn_scheme_id: selectedCnSchemeId || undefined,
          bank_account_id: bankAccountId || undefined,
        });

        // Always land on Sales Invoice Listing (not Pending returnTo / invoice detail).
        goToInvoiceList(
          isStockTransferGeneration
            ? "Stock Transfer Invoice generated successfully."
            : "Sales Invoice generated successfully.",
          invoicesListHrefForSourceType(routeSourceType || sourceType || undefined),
        );
        return;
      }

      if (isSampleOrderGeneration || sourceType === "sample_order") {
        setError(
          "Sample Order proforma is no longer created from local demo data. Use an API-backed sample order flow when available.",
        );
        savingRef.current = false;
        setSaving(false);
        return;
      }

      if (isEdit && invoiceId != null) {
        updateInvoice(invoiceId, buildInput(status));
        goToInvoiceList(
          asDraft
            ? "Invoice saved as draft."
            : "Invoice saved and posted to ledger successfully.",
        );
        return;
      }

      await createInvoice(buildInput(status));
      goToInvoiceList(
        asDraft
          ? "Invoice saved as draft."
          : "Invoice saved and posted to ledger successfully.",
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not save invoice.";
      setError(isSameGstinInvoiceError(msg) ? SAME_GSTIN_INVOICE_BLOCKED_MESSAGE : msg);
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleTopGenerateClick = () => {
    if (
      !isSalesOrderGeneration &&
      !isStockTransferGeneration &&
      !isSampleOrderGeneration
    ) {
      submit(false);
      return;
    }
    setError(null);
    if (isStockTransferGeneration && sameGstinStockTransferBlocked) {
      setError(SAME_GSTIN_INVOICE_BLOCKED_MESSAGE);
      return;
    }
    const coreErr = isStockTransferGeneration
      ? validateStockTransferInvoiceCore()
      : isSampleOrderGeneration
        ? validateSampleOrderInvoiceCore()
        : validateGoodsInvoiceCore();
    if (coreErr) {
      setError(coreErr);
      if (!isSampleOrderGeneration) scrollToStatutory();
      return;
    }
    submit(false);
  };

  const soGen = isSalesOrderInvoice;
  const stGen = isStockTransferGeneration || (isStockTransferInvoice && !isEdit);
  const smGen = isSampleOrderGeneration || (isSampleOrderInvoice && !isEdit);
  const compactGen = soGen || stGen || smGen;

  const summaryRoundOff =
    isDispatchGenerationPreview &&
    !useLocalDispatchSummary &&
    dispatchTotalsPreview
      ? dispatchTotalsPreview.roundOff
      : roundOff;
  const summaryGrandTotal =
    isDispatchGenerationPreview &&
    !useLocalDispatchSummary &&
    dispatchTotalsPreview
      ? dispatchTotalsPreview.grandTotal
      : totals.grandTotal;
  const summaryTaxAmount =
    isDispatchGenerationPreview &&
    !useLocalDispatchSummary &&
    dispatchTotalsPreview
      ? dispatchTotalsPreview.gstAmount
      : totals.taxAmount;
  const summaryGrossAmount =
    isDispatchGenerationPreview &&
    !useLocalDispatchSummary &&
    dispatchTotalsPreview
      ? dispatchTotalsPreview.grossAmount
      : totals.productSubtotal;
  const summaryDiscountAmount = totals.discountTotal;
  const summaryAdditionalCharges = totals.expenseAddTaxable;
  const summaryAdditionalDiscount = totals.expenseDeductTaxable;
  const summaryTaxableAmount = Math.max(
    0,
    totals.productSubtotal - totals.discountTotal + totals.expenseTaxable,
  );

  const sampleCustomerMeta = useMemo(() => {
    if (!smGen || !customerName.trim()) return { customerType: "", salesperson: "" };
    const match =
      customers.find((c) => c.id === Number(customerId)) ||
      customers.find(
        (c) => c.customerName.trim().toLowerCase() === customerName.trim().toLowerCase(),
      );
    return {
      customerType: match?.customerType || "",
      salesperson: salesperson.trim() || match?.salesManName || "",
    };
  }, [smGen, customerName, customerId, customers, salesperson]);

  /** Prefer backend UUID from prepare/API — never resolve via local seed customers. */
  const partyInfoCustomerId = useMemo(() => {
    const id = customerId?.trim();
    if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      return id;
    }
    return undefined;
  }, [customerId]);

  return (
    <div
      className={cn(
        "h-full min-h-0 flex flex-col w-full",
        soGen && "sales-order-invoice-form-compact",
        stGen && "sales-order-invoice-form-compact stock-transfer-invoice-form-compact",
        smGen && "sales-order-invoice-form-compact sample-order-invoice-form-compact",
      )}
    >
    <InvoiceFormLayout
      title={
        isEdit
          ? isStockTransferInvoice
            ? "Edit Stock Transfer Invoice"
            : isSampleOrderInvoice
              ? "Edit Sample Order Invoice"
              : "Edit Sales Invoice"
          : smGen
            ? "Generate Sample Order Invoice"
            : stGen
              ? "Generate Stock Transfer Invoice"
              : soGen
                ? "Generate Sales Invoice"
                : "Create Sales Invoice"
      }
      subtitle={
        smGen
          ? "Details auto-fetched from linked Sample Order and Dispatch."
          : stGen
            ? "Details auto-fetched from linked Stock Transfer and Dispatch."
            : soGen
              ? "Details auto-fetched from linked Sales Order and Dispatch."
              : "Select customer and dispatch to auto-fill invoice details, or create a manual invoice."
      }
      breadcrumb={accountsBreadcrumb(
        "Transactions",
        isEdit
          ? "Edit Invoice"
          : smGen
            ? "Generate Sample Order Invoice"
            : stGen
              ? "Generate Stock Transfer Invoice"
              : soGen
                ? "Generate Invoice"
                : "Create Invoice",
        listHref,
      )}
      backHref={listHref}
      onBackClick={requestCancel}
      stickyFooter={
        isSalesOrderGeneration ||
        isStockTransferGeneration ||
        isSampleOrderGeneration ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between w-full">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5 text-red-600 border-red-200 hover:bg-red-50 self-start sm:self-auto"
              onClick={requestCancel}
              disabled={saving}
            >
              Cancel
            </Button>
            <div className="flex items-center gap-2 flex-wrap justify-end w-full sm:w-auto">
              {smGen ? (
                <span className="inline-flex items-center h-7 px-2.5 rounded-md border border-border bg-muted/40 text-[11px] font-semibold text-foreground">
                  Sample Order
                </span>
              ) : null}
              {stGen && sameGstinStockTransferBlocked ? (
                <>
                  {stockTransferRecordId ? (
                    <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                      <Link href={`/sales/stock-transfer/${stockTransferRecordId}`}>
                        View Stock Transfer
                      </Link>
                    </Button>
                  ) : null}
                  {sourceDispatchId ? (
                    <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                      <Link href={`/warehouse/dispatch/view/${sourceDispatchId}`}>
                        View Dispatch / Delivery Challan
                      </Link>
                    </Button>
                  ) : null}
                </>
              ) : (
                <Button
                  size="sm"
                  className="h-8 text-xs font-medium bg-brand-600 hover:bg-brand-700 text-white border-0"
                  onClick={handleTopGenerateClick}
                  disabled={saving || (stGen && sameGstinStockTransferBlocked)}
                >
                  {saving
                    ? "Saving…"
                    : isSampleOrderGeneration
                      ? "Generate Proforma Invoice"
                      : isStockTransferGeneration
                        ? "Generate Stock Transfer Invoice"
                        : "Generate Invoice"}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <VoucherFormActionBar
            onDiscard={requestCancel}
            onSaveDraft={() => submit(true)}
            onSaveAndPost={() => submit(false)}
            saveAndPostLabel={saving ? "Saving…" : "Post Invoice"}
            discardDisabled={saving}
            saveDraftDisabled={saving}
            saveAndPostDisabled={saving}
          />
        )
      }
    >
      <div className={cn(compactGen ? "space-y-2.5" : "space-y-4")}>
        {stGen && sameGstinStockTransferBlocked ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 leading-snug">
            <p className="font-semibold">Same GSTIN — Delivery Challan Only</p>
            <p className="mt-1">{SAME_GSTIN_INVOICE_BLOCKED_MESSAGE}</p>
          </div>
        ) : null}
        {!soGen ? (
        <InvoiceFormCard title={stGen ? "Warehouse Transfer Details" : isStockTransferInvoice ? "Destination Warehouse" : "Customer"}>
          {stGen ? (
            <StockTransferWarehouseDetailsSection
              sourceWarehouse={warehouse}
              destinationWarehouse={customerName}
              sourceGstin={sourceWarehouseGstin}
              destinationGstin={destinationWarehouseGstin}
              stockTransferNo={salesOrderRef}
              placeOfSupply={placeOfSupply}
              transferTaxBadge={
                sameGstinStockTransferBlocked
                  ? "Same GSTIN — Delivery Challan Only"
                  : stockTransferGstinClass?.treatment === "DIFFERENT_GSTIN"
                    ? "Inter-GSTIN / Taxable Transfer"
                    : null
              }
            />
          ) : isStockTransferInvoice ? (
            <div className={INVOICE_FORM_GRID_CLASS}>
              <InvoiceFormReadOnly label="Destination Warehouse" value={customerName} className="sm:col-span-2 lg:col-span-3" />
              <InvoiceFormReadOnly label="Source Warehouse" value={warehouse} />
              <InvoiceFormReadOnly label="Dispatch No." value={dispatchRef} mono />
              <InvoiceFormReadOnly label="Stock Transfer No." value={salesOrderRef} mono />
            </div>
          ) : smGen ? (
            <SampleOrderCustomerSection
              customerId={partyInfoCustomerId}
              customerName={customerName}
              customerCode={customerCode}
              customerGst={customerGst}
              billingAddress={billingAddress}
              shippingAddress={shippingAddress}
              placeOfSupply={placeOfSupply}
              branch={branch}
              customerType={sampleCustomerMeta.customerType}
              salesperson={sampleCustomerMeta.salesperson}
            />
          ) : (
            <SalesInvoiceCustomerSection
              customers={customers}
              customerId={customerId}
              onCustomerIdChange={onCustomerSelect}
              billToId={billToId}
              shipToId={shipToId}
              onBillToChange={(id, addr) => {
                setBillToId(id);
                setBillingAddress(addr);
              }}
              onShipToChange={(id, shipAddr) => {
                setShipToId(id);
                setShippingAddress(shipAddr);
              }}
            />
          )}
        </InvoiceFormCard>
        ) : null}

        <DetailsCard title="Invoice & Dispatch Details" compact={compactGen}>
          {stGen ? (
            <StockTransferInvoiceDetailsSection
              isEdit={isEdit}
              invoiceNo={invoiceNo}
              previewInvoiceNo={previewInvoiceNo}
              invoiceDate={invoiceDate}
              onInvoiceDateChange={setInvoiceDate}
              dispatchNo={dispatchRef}
              dispatchDate={dispatchDate}
              warehouseId={sourceWarehouseId}
              bankAccountId={bankAccountId}
              onBankAccountChange={handleBankAccountChange}
              bankAccountHelper={
                bankPrintDetails
                  ? `${bankPrintDetails.bankName} · ${bankPrintDetails.accountNumber}`
                  : undefined
              }
            />
          ) : (
          <SalesInvoiceDocumentInfoSection
            isEdit={isEdit}
            invoiceNo={isEdit ? invoiceNo : previewInvoiceNo}
            invoiceDate={invoiceDate}
            onInvoiceDateChange={setInvoiceDate}
            dueDate={dueDate}
            creditDays={creditDays}
            salesOrderRef={salesOrderRef}
            dispatchRef={dispatchRef}
            dispatchDate={dispatchDate}
            sourceDispatchId={sourceDispatchId}
            customerId={customerId}
            selectedDispatchId={selectedDispatchId}
            onDispatchSelect={onDispatchSelect}
            showDispatchSelect={!isStockTransferInvoice && !soGen}
            previewInvoiceNo={soGen ? previewInvoiceNo : undefined}
            compactGrid={soGen}
            invoiceDateRequired
            goodsGenerateCompact={soGen}
            sourceDocumentLabel={
              isStockTransferInvoice ? "Stock Transfer No." : "Sales Order No."
            }
            hideDueDate={isStockTransferInvoice}
            bankAccountSlot={
              soGen ? (
                <WarehouseMappedBankAccountSelect
                  warehouseId={sourceWarehouseId}
                  value={bankAccountId}
                  onChange={handleBankAccountChange}
                  label=""
                  required
                  hideHint
                  className="so-bank-select-compact"
                />
              ) : undefined
            }
            bankAccountHelper={
              soGen && bankPrintDetails
                ? `${bankPrintDetails.bankName} · ${bankPrintDetails.accountNumber}`
                : undefined
            }
            customerName={soGen ? customerName : undefined}
            customerInfoButton={
              soGen ? (
                <CustomerPartyInfoButton
                  className="so-goods-info-btn"
                  customerId={partyInfoCustomerId}
                  customerName={customerName}
                  customerCode={customerCode}
                  branch={branch}
                  gstin={customerGst}
                  billingAddress={billingAddress}
                  shippingAddress={shippingAddress}
                  placeOfSupply={placeOfSupply}
                  linkedLedger={receivableLedger || undefined}
                />
              ) : undefined
            }
            warehouseName={soGen ? warehouse : undefined}
            warehouseInfoButton={
              soGen ? (
                <InvoiceWarehouseInfoButton
                  className="so-goods-info-btn"
                  warehouseId={sourceWarehouseId}
                />
              ) : undefined
            }
            dispatchContext={
              soGen
                ? {
                    salesOrderNo: salesOrderRef,
                    salesOrderDate,
                    dispatchDate,
                    placeOfSupply,
                    billFrom: billFrom || warehouse,
                    billTo: billTo || customerName,
                    shipTo: shipTo || customerName,
                    warehouse,
                    dispatchQty:
                      dispatchQty ||
                      lines.reduce((s, l) => s + (l.qty || 0), 0),
                    qtyUnit: lines[0]?.unit || "BAG",
                  }
                : undefined
            }
          />
          )}
          
          {showSezSupply && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <p className="text-xs font-medium text-slate-800">SEZ Customer — {getSezSupplyTypeLabel(sezSupplyType)}</p>
              {sezLutResolution.appliesLut ? (
                <p className={INVOICE_FORM_HELPER_CLASS}>
                  Active LUT: {lutNumber}. IGST will not be charged.
                </p>
              ) : (
                <p className={INVOICE_FORM_HELPER_CLASS}>No active LUT — IGST applies.</p>
              )}
            </div>
          )}
          {!soGen && !stGen ? (
            <div className="mt-3 max-w-md">
              <WarehouseMappedBankAccountSelect
                warehouseId={sourceWarehouseId}
                value={bankAccountId}
                onChange={handleBankAccountChange}
                label="Bank Account (for payment / print)"
                required={!sourceDispatchId}
              />
              {bankPrintDetails && (
                <p className="text-[11px] text-muted-foreground mt-1 font-mono">
                  {bankPrintDetails.bankName} · A/c {bankPrintDetails.accountNumber} ·{" "}
                  {bankPrintDetails.branchName || "—"}
                </p>
              )}
            </div>
          ) : null}
        </DetailsCard>

        {(soGen || stGen) && !isEdit ? (
          compactGen ? (
            <VoucherFormSectionCard title="Transport & Statutory Details">
              <div id="goods-transport-section" className="scroll-mt-24">
                <GoodsTransportStatutorySection
                  value={transport}
                  onChange={patchTransport}
                  requireTransportDocs={!stGen}
                />
              </div>
            </VoucherFormSectionCard>
          ) : (
          <InvoiceFormCard title="Transport & Statutory Details">
            <div id="goods-transport-section" className="scroll-mt-24">
              <GoodsTransportStatutorySection
                value={transport}
                onChange={patchTransport}
                requireTransportDocs={!stGen}
              />
            </div>
          </InvoiceFormCard>
          )
        ) : null}

        {!isStockTransferInvoice && !smGen ? (
          <InvoiceApplicableSchemesPanel
            cnSchemes={eligibleCnSchemes}
            selectedCnSchemeId={selectedCnSchemeId}
            onSelectCnScheme={isEdit ? undefined : setSelectedCnSchemeId}
            loadingCnSchemes={loadingCnSchemes}
            forceShowCnSection={Boolean(sourceDispatchId) && !isEdit}
          />
        ) : null}

        <Section title="Product Details" compact={compactGen} flush={compactGen}>
          {stGen ? (
            <StockTransferInvoiceLinesEditor
              lines={lines}
              onChange={setLines}
              interstate={interstateGst}
            />
          ) : smGen ? (
            <SampleOrderInvoiceLinesEditor lines={lines} />
          ) : soGen ? (
            <SalesOrderInvoiceLinesEditor
              lines={lines}
              onChange={setLines}
              interstate={interstateGst}
            />
          ) : isManualInvoice && !isStockTransferInvoice ? (
            <InvoiceLinesEditor
              lines={lines}
              products={products}
              onChange={setLines}
              interstate={interstateGst}
              hideMasterHint
              manualEntry
            />
          ) : (
            <InvoiceProductLinesReadOnly lines={lines} interstate={interstateGst} />
          )}
        </Section>

        {!smGen ? (
        <>
        {soOriginExpenses.length > 0 ? (
          <Section
            title="Sales Order Additional Charges (ERP — Reference Only)"
            compact={compactGen && (soGen || stGen)}
            flush={compactGen && (soGen || stGen)}
          >
            <div className="overflow-x-auto rounded-lg border border-border/40 bg-muted/10">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-border/60 bg-muted/40">
                    <th className="px-3 py-2.5 font-semibold text-muted-foreground">Particular (From Sales Order)</th>
                    <th className="px-3 py-2.5 font-semibold text-right text-muted-foreground">Amount</th>
                    <th className="px-3 py-2.5 font-semibold text-center text-muted-foreground">GST Applicable</th>
                    <th className="px-3 py-2.5 font-semibold text-right text-muted-foreground">GST %</th>
                    <th className="px-3 py-2.5 font-semibold text-right text-muted-foreground">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/20 bg-background/50">
                  {soOriginExpenses.map((exp, idx) => {
                    const gstAmount = exp.gstApplicable && exp.gstPct > 0 ? (exp.amount * exp.gstPct) / 100 : 0;
                    const total = exp.amount + gstAmount;
                    return (
                      <tr key={exp.id || idx} className="hover:bg-muted/20 transition-colors">
                        <td className="px-3 py-2 font-medium text-foreground">
                          {exp.expenseHead || "Additional Charge"}
                          <span className="ml-2 text-[10px] text-muted-foreground font-normal bg-muted px-1.5 py-0.5 rounded">ERP Origin</span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-mono">{formatINR(exp.amount)}</td>
                        <td className="px-3 py-2 text-center text-muted-foreground">{exp.gstApplicable ? "Yes" : "No"}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-mono">{exp.gstApplicable && exp.gstPct > 0 ? `${exp.gstPct}%` : "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-mono font-semibold text-foreground">{formatINR(total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>
        ) : null}

        <Section
          title="Additional Charges"
          compact={compactGen && (soGen || stGen)}
          flush={compactGen && (soGen || stGen)}
          headerActions={
            compactGen && (soGen || stGen) ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="so-section-header-btn"
                onClick={() => addChargeRowRef.current?.()}
              >
                <Plus /> Add Charge
              </Button>
            ) : undefined
          }
        >
          {!compactGen ? (
            <p className={cn(INVOICE_FORM_HELPER_CLASS, "-mt-1")}>
              Optional freight, packing, or other charges. These post on the sales
              invoice. Select ledger and HSN for each row.
            </p>
          ) : null}
          <GoodsInvoiceAdditionalChargesEditor
            expenses={additionalExpenses}
            onChange={setAdditionalExpenses}
            interstate={interstateGst}
            tableVariant={compactGen && (soGen || stGen) ? "invoice" : "default"}
            hideAddButton={Boolean(compactGen && (soGen || stGen))}
            allowAdditionalDiscount={
              !isStockTransferGeneration &&
              invoiceType !== "stock_transfer" &&
              !isSampleOrderGeneration
            }
            onBindAddRow={(fn) => {
              addChargeRowRef.current = fn;
            }}
          />
        </Section>
        </>
        ) : null}

        <div
          className={cn(
            "grid grid-cols-1 gap-4 items-start",
            compactGen
              ? "lg:grid-cols-[minmax(0,1fr)_300px] gap-2.5"
              : "lg:grid-cols-[minmax(0,1fr)_340px]",
          )}
        >
          {soGen || stGen || smGen ? (
            <Section title="Narration" compact={compactGen}>
              {compactGen ? (
                <Textarea
                  className={cn(VOUCHER_INPUT_CLASS, "so-goods-narration min-h-[60px] h-auto resize-y text-xs")}
                  value={narration}
                  onChange={(e) => setNarration(e.target.value)}
                  placeholder={
                    smGen
                      ? "Optional narration for this Sample Order Proforma…"
                      : "Optional narration for this invoice…"
                  }
                  maxLength={500}
                />
              ) : (
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <Textarea
                  className={cn(INVOICE_FORM_INPUT_CLASS, "so-goods-narration resize-y")}
                  value={narration}
                  onChange={(e) => setNarration(e.target.value)}
                  placeholder={
                    smGen
                      ? "Optional narration for this Sample Order Proforma…"
                      : "Optional narration for this invoice…"
                  }
                  maxLength={500}
                />
              </div>
              )}
            </Section>
          ) : (
          <Section title="Customer Notes &amp; Terms">
            <div
              className={cn(
                "rounded-lg border border-slate-200 bg-white space-y-3",
                "p-4",
              )}
            >
                  <InvoiceFormField label="Customer Notes">
                    <Textarea
                      className={cn(INVOICE_FORM_INPUT_CLASS, "min-h-[72px] resize-y")}
                      value={customerNotes}
                      onChange={(e) => setCustomerNotes(e.target.value)}
                      placeholder="Thanks for your business."
                    />
                  </InvoiceFormField>
                  <InvoiceFormField label="Terms &amp; Conditions">
                    <Textarea
                      className={cn(INVOICE_FORM_INPUT_CLASS, "min-h-[72px] resize-y")}
                      value={termsAndConditions}
                      onChange={(e) => setTermsAndConditions(e.target.value)}
                    />
                  </InvoiceFormField>
                  <InvoiceFormField label="Internal Remarks">
                    <Textarea
                      className={cn(INVOICE_FORM_INPUT_CLASS, "min-h-[72px] resize-y")}
                      value={internalRemarks}
                      onChange={(e) => setInternalRemarks(e.target.value)}
                      placeholder="Internal use only"
                    />
                  </InvoiceFormField>
            </div>
          </Section>
          )}

          {compactGen ? (
            <VoucherFormSectionCard title={
              smGen
                ? "Sample Order Summary"
                : stGen
                  ? "Stock Transfer Invoice Summary"
                  : "Invoice Summary"
            } className="lg:sticky lg:top-3 lg:z-10">
            <div className="space-y-1.5 so-invoice-summary">
              {smGen ? (
                <>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Total Item Count</span>
                    <span className="so-summary-value">
                      {lines.filter((l) => l.productName || l.productId).length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Total Qty</span>
                    <span className="so-summary-value">
                      {lines.reduce((s, l) => s + (l.qty || 0), 0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Inventory Value (CP)</span>
                    <span className="so-summary-value">
                      {formatINR(
                        lines.reduce((s, l) => {
                          const cp = typeof l.costPrice === "number" && l.costPrice > 0 ? l.costPrice : 0;
                          return s + (l.qty || 0) * cp;
                        }, 0),
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-1.5 border-t border-border/60">
                    <span className="so-grand-total-label">Proforma Value</span>
                    <span className="so-grand-total-value">{formatINR(0)}</span>
                  </div>
                  <div className="flex items-center justify-end pt-1">
                    <span className="so-zero-billing">Zero Billing</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground leading-snug pt-1">
                    Posts Dr Sample / Promotional Expense · Cr Inventory at Cost Price. No receivable or GST.
                  </p>
                </>
              ) : stGen ? (
                <>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Gross Amount</span>
                    <span className="so-summary-value">{formatINR(summaryGrossAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Additional Charges</span>
                    <span className="so-summary-value">{formatINR(summaryAdditionalCharges)}</span>
                  </div>
                  {summaryAdditionalDiscount > 0 ? (
                    <div className="flex items-center justify-between gap-4 py-0.5">
                      <span className="so-summary-label">Additional Discount</span>
                      <span className="so-summary-value">
                        −{formatINR(summaryAdditionalDiscount)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Taxable Value</span>
                    <span className="so-summary-value">{formatINR(summaryTaxableAmount)}</span>
                  </div>
                  {interstateGst ? (
                    <div className="flex items-center justify-between gap-4 py-0.5 border-t border-border/60 pt-1.5">
                      <span className="so-summary-label">IGST</span>
                      <span className="so-summary-value">{formatINR(outputGstSplit.igst)}</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-4 py-0.5 border-t border-border/60 pt-1.5">
                        <span className="so-summary-label">CGST</span>
                        <span className="so-summary-value">{formatINR(outputGstSplit.cgst)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-0.5">
                        <span className="so-summary-label">SGST</span>
                        <span className="so-summary-value">{formatINR(outputGstSplit.sgst)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Total Tax</span>
                    <span className="so-summary-value">{formatINR(summaryTaxAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Round Off</span>
                    <AutoRoundOffDisplay value={summaryRoundOff} />
                  </div>
                  <div className="flex items-center justify-between gap-4 py-1.5 border-t border-border/60">
                    <span className="so-grand-total-label">Total Invoice Value</span>
                    <span className="so-grand-total-value">{formatINR(summaryGrandTotal)}</span>
                  </div>
                </>
              ) : soGen ? (
                <>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Gross Amount</span>
                    <span className="so-summary-value">{formatINR(summaryGrossAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Discount</span>
                    <span className="so-summary-value">{formatINR(summaryDiscountAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Additional Charges</span>
                    <span className="so-summary-value">{formatINR(summaryAdditionalCharges)}</span>
                  </div>
                  {summaryAdditionalDiscount > 0 ? (
                    <div className="flex items-center justify-between gap-4 py-0.5">
                      <span className="so-summary-label">Additional Discount</span>
                      <span className="so-summary-value">
                        −{formatINR(summaryAdditionalDiscount)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Taxable Amount</span>
                    <span className="so-summary-value">{formatINR(summaryTaxableAmount)}</span>
                  </div>
                  {interstateGst ? (
                    <div className="flex items-center justify-between gap-4 py-0.5">
                      <span className="so-summary-label">Output IGST</span>
                      <span className="so-summary-value">{formatINR(outputGstSplit.igst)}</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-4 py-0.5">
                        <span className="so-summary-label">Output CGST</span>
                        <span className="so-summary-value">{formatINR(outputGstSplit.cgst)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-0.5">
                        <span className="so-summary-label">Output SGST</span>
                        <span className="so-summary-value">{formatINR(outputGstSplit.sgst)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="so-summary-label">Round Off</span>
                    <AutoRoundOffDisplay value={summaryRoundOff} />
                  </div>
                  <div className="flex items-center justify-between gap-4 py-1.5 border-t border-border/60">
                    <span className="so-grand-total-label">Grand Total</span>
                    <span className="so-grand-total-value">{formatINR(summaryGrandTotal)}</span>
                  </div>
                </>
              ) : (
                <>
              <div className="flex items-center justify-between gap-4 py-0.5">
                <span className="text-muted-foreground">Gross Amount</span>
                <span className="font-medium tabular-nums">
                  {formatINR(summaryGrossAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 py-0.5">
                <span className="text-muted-foreground">Discount</span>
                <span className="font-medium tabular-nums">
                  {formatINR(summaryDiscountAmount)}
                </span>
              </div>
              {summaryAdditionalCharges > 0 && (
                <div className="flex items-center justify-between gap-4 py-0.5">
                  <span className="text-muted-foreground">Additional Charges</span>
                  <span className="font-medium tabular-nums">
                    {formatINR(summaryAdditionalCharges)}
                  </span>
                </div>
              )}
              {summaryAdditionalDiscount > 0 && (
                <div className="flex items-center justify-between gap-4 py-0.5">
                  <span className="text-muted-foreground">Additional Discount</span>
                  <span className="font-medium tabular-nums">
                    −{formatINR(summaryAdditionalDiscount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 py-0.5">
                <span className="text-muted-foreground">Taxable Amount</span>
                <span className="font-medium tabular-nums">
                  {formatINR(summaryTaxableAmount)}
                </span>
              </div>
              {interstateGst ? (
                <div className="flex items-center justify-between gap-4 py-0.5">
                  <span className="text-muted-foreground">Output IGST</span>
                  <span className="font-medium tabular-nums">{formatINR(outputGstSplit.igst)}</span>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="text-muted-foreground">Output CGST</span>
                    <span className="font-medium tabular-nums">{formatINR(outputGstSplit.cgst)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="text-muted-foreground">Output SGST</span>
                    <span className="font-medium tabular-nums">{formatINR(outputGstSplit.sgst)}</span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between gap-4 py-0.5">
                <span className="text-muted-foreground text-xs">Round Off</span>
                <AutoRoundOffDisplay value={summaryRoundOff} />
              </div>
              <div className="flex items-center justify-between gap-4 py-1.5 border-t border-border/60">
                <span className="font-semibold text-sm">Grand Total</span>
                <span className="font-bold text-sm tabular-nums text-brand-700">
                  {formatINR(summaryGrandTotal)}
                </span>
              </div>
                </>
              )}
            </div>
            </VoucherFormSectionCard>
          ) : (
          <div
            className="rounded-lg border border-slate-200 bg-white space-y-2 lg:sticky lg:top-3 lg:z-10 shadow-sm p-4 space-y-3"
          >
            <h2 className="accounts-card-title">Invoice Summary</h2>
            <div className="space-y-1.5 so-invoice-summary text-sm space-y-2">
              <div className="flex items-center justify-between gap-4 py-0.5">
                <span className="text-muted-foreground">Gross Amount</span>
                <span className="font-medium tabular-nums">
                  {formatINR(summaryGrossAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 py-0.5">
                <span className="text-muted-foreground">Discount</span>
                <span className="font-medium tabular-nums">
                  {formatINR(summaryDiscountAmount)}
                </span>
              </div>
              {summaryAdditionalCharges > 0 && (
                <div className="flex items-center justify-between gap-4 py-0.5">
                  <span className="text-muted-foreground">Additional Charges</span>
                  <span className="font-medium tabular-nums">
                    {formatINR(summaryAdditionalCharges)}
                  </span>
                </div>
              )}
              {summaryAdditionalDiscount > 0 && (
                <div className="flex items-center justify-between gap-4 py-0.5">
                  <span className="text-muted-foreground">Additional Discount</span>
                  <span className="font-medium tabular-nums">
                    −{formatINR(summaryAdditionalDiscount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 py-0.5">
                <span className="text-muted-foreground">Taxable Amount</span>
                <span className="font-medium tabular-nums">
                  {formatINR(summaryTaxableAmount)}
                </span>
              </div>
              {interstateGst ? (
                <div className="flex items-center justify-between gap-4 py-0.5">
                  <span className="text-muted-foreground">Output IGST</span>
                  <span className="font-medium tabular-nums">{formatINR(outputGstSplit.igst)}</span>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="text-muted-foreground">Output CGST</span>
                    <span className="font-medium tabular-nums">{formatINR(outputGstSplit.cgst)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-0.5">
                    <span className="text-muted-foreground">Output SGST</span>
                    <span className="font-medium tabular-nums">{formatINR(outputGstSplit.sgst)}</span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between gap-4 py-0.5">
                <span className="text-muted-foreground text-xs">Round Off</span>
                <AutoRoundOffDisplay value={summaryRoundOff} />
              </div>
              <div className="flex items-center justify-between gap-4 py-1.5 border-t border-border/60">
                <span className="font-semibold text-sm">Grand Total</span>
                <span className="font-bold text-sm tabular-nums text-brand-700">
                  {formatINR(summaryGrandTotal)}
                </span>
              </div>
            </div>
          </div>
          )}
        </div>

        {stGen && !isEdit && !sameGstinStockTransferBlocked ? (
          <VoucherFormSectionCard title="E-Invoice & E-Way Bill">
            <div
              id="goods-statutory-generation"
              className="space-y-2 rounded-lg border border-border bg-muted/10 px-3 py-3 text-xs text-muted-foreground"
            >
              <p className="font-medium text-foreground">
                Same flow as Sales Invoice (after posting)
              </p>
              <ul className="list-disc space-y-1 pl-4">
                <li>
                  Buyer / consignee is the <strong>destination warehouse</strong>{" "}
                  (not a customer).
                </li>
                <li>
                  After you generate this invoice, open the invoice view to{" "}
                  <strong>Generate IRN</strong> and/or{" "}
                  <strong>Generate E-Way Bill</strong>.
                </li>
                <li>
                  E-Way Bill: with IRN → EWB-by-IRN; without IRN → standalone EWB
                  (preview payload, then confirm).
                </li>
              </ul>
              <p>
                All transport / transporter fields are optional on the invoice.
                Fill them when needed for E-Way Bill generation.
              </p>
            </div>
          </VoucherFormSectionCard>
        ) : null}

        {!compactGen && accountingPreview && (
          <Section title="Ledger Impact Preview">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <SalesInvoiceAccountingPanel invoice={accountingPreview} />
            </div>
          </Section>
        )}

      </div>
    </InvoiceFormLayout>
    {discardDialog}
    </div>
  );
}
