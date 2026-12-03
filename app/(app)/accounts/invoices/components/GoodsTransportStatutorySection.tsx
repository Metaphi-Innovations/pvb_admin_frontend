"use client";

/**
 * Goods Sales Invoice — Transport & Statutory Details (editable by Accounts).
 * Module-scoped to soGen / sourceType=sales_order. Not used by Service Invoice.
 * Statutory Generate actions live in GoodsStatutoryGenerationSection (bottom).
 */

import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AccountsDateInput } from "@/components/accounts/AccountsDateInput";
import { cn } from "@/lib/utils";

const TRANSPORT_MODES = ["Road", "Rail", "Air", "Ship", "Other"] as const;

export type GoodsEwayStatus = "not_generated" | "generated" | "manual" | "stale";
export type GoodsEInvoiceStatus =
  | "not_applicable"
  | "not_generated"
  | "generated"
  | "stale";

export interface GoodsTransportStatutoryState {
  transportMode: string;
  transporterName: string;
  transporterId: string;
  /** Operational only — not sent to E-Way Bill. */
  secondaryTransporterName: string;
  vehicleNo: string;
  lrNo: string;
  lrDate: string;
  transportDocNo: string;
  transportDocDate: string;
  distanceKm: string;
  ewayBillNo: string;
  ewayBillExpiryDate: string;
  ewayBillStatus: GoodsEwayStatus;
  eInvoiceNo: string;
  acknowledgementNo: string;
  acknowledgementDate: string;
  irn: string;
  eInvoiceStatus: GoodsEInvoiceStatus;
  qrCodeAvailable: boolean;
}

export const EMPTY_TRANSPORT_STATUTORY: GoodsTransportStatutoryState = {
  transportMode: "",
  transporterName: "",
  transporterId: "",
  secondaryTransporterName: "",
  vehicleNo: "",
  lrNo: "",
  lrDate: "",
  transportDocNo: "",
  transportDocDate: "",
  distanceKm: "",
  ewayBillNo: "",
  ewayBillExpiryDate: "",
  ewayBillStatus: "not_generated",
  eInvoiceNo: "",
  acknowledgementNo: "",
  acknowledgementDate: "",
  irn: "",
  eInvoiceStatus: "not_generated",
  qrCodeAvailable: false,
};

function Field({
  label,
  required,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("so-goods-field so-transport-cell", className)}>
      <p className="so-goods-field__label">
        {label}
        {required ? <span className="text-red-500 ml-0.5">*</span> : null}
      </p>
      <div className="so-goods-field__control">{children}</div>
    </div>
  );
}

function CtrlInput({
  value,
  onChange,
  placeholder,
  type = "text",
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  className?: string;
}) {
  return (
    <Input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn("h-8 text-xs w-full", className)}
    />
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground pt-1">
      {children}
    </p>
  );
}

export function GoodsTransportStatutorySection({
  value,
  onChange,
  hideDistance = false,
  /** Kept for callers; transport fields are all optional on Sales Invoice. */
  requireTransportDocs = false,
}: {
  value: GoodsTransportStatutoryState;
  onChange: (patch: Partial<GoodsTransportStatutoryState>) => void;
  /** Stock Transfer: Distance field hidden from UI. */
  hideDistance?: boolean;
  requireTransportDocs?: boolean;
}) {
  const set = (patch: Partial<GoodsTransportStatutoryState>) => onChange(patch);
  void requireTransportDocs;

  return (
    <div className="so-transport-layout space-y-3">
      <div className="space-y-1.5">
        <SectionLabel>Primary transporter</SectionLabel>
        <div
          className={cn(
            "so-transport-grid",
            hideDistance ? "so-transport-grid--docs" : "so-transport-grid--5",
          )}
        >
          <Field label="Transport Mode">
            <Select
              value={value.transportMode || undefined}
              onValueChange={(v) => set({ transportMode: v })}
            >
              <SelectTrigger className="h-8 text-xs w-full">
                <SelectValue placeholder="Select mode…" />
              </SelectTrigger>
              <SelectContent className="text-xs">
                {TRANSPORT_MODES.map((m) => (
                  <SelectItem key={m} value={m} className="text-xs font-normal">
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Transporter Name">
            <CtrlInput
              value={value.transporterName}
              onChange={(v) => set({ transporterName: v })}
              placeholder="Transporter name"
            />
          </Field>
          <Field label="Transporter ID">
            <CtrlInput
              value={value.transporterId}
              onChange={(v) => set({ transporterId: v })}
              placeholder="GSTIN / ID"
            />
          </Field>
          <Field label="Vehicle No.">
            <CtrlInput
              value={value.vehicleNo}
              onChange={(v) => set({ vehicleNo: v })}
              placeholder="MH-12-AB-1234"
              className="font-mono uppercase"
            />
          </Field>
          {!hideDistance ? (
            <Field label="Distance (KM)">
              <CtrlInput
                type="number"
                value={value.distanceKm}
                onChange={(v) => set({ distanceKm: v })}
                placeholder="0"
                className="tabular-nums text-right"
              />
            </Field>
          ) : null}
        </div>
      </div>

      <div className="space-y-1.5 border-t border-border/70 pt-3">
        <SectionLabel>Additional details</SectionLabel>
        <div className="so-transport-grid so-transport-grid--additional">
          <Field label="Secondary Transporter Name">
            <CtrlInput
              value={value.secondaryTransporterName}
              onChange={(v) => set({ secondaryTransporterName: v })}
              placeholder="Secondary transporter (optional)"
            />
          </Field>
          <Field label="LR / Lorry Receipt No.">
            <CtrlInput
              value={value.lrNo}
              onChange={(v) => set({ lrNo: v })}
              placeholder="LR number"
            />
          </Field>
          <Field label="LR Date" className="so-transport-date">
            <AccountsDateInput
              className="h-8 text-xs w-full"
              value={value.lrDate}
              onChange={(v) => {
                const patch: Partial<GoodsTransportStatutoryState> = {
                  lrDate: v,
                };
                // Transport Doc Date cannot be earlier than LR Date.
                if (
                  v &&
                  value.transportDocDate &&
                  value.transportDocDate < v
                ) {
                  patch.transportDocDate = v;
                }
                set(patch);
              }}
              aria-label="LR Date"
            />
          </Field>
          <Field label="Transport Doc No.">
            <CtrlInput
              value={value.transportDocNo}
              onChange={(v) => set({ transportDocNo: v })}
              placeholder="Transport document no."
            />
          </Field>
          <Field label="Transport Doc Date" className="so-transport-date">
            <AccountsDateInput
              className="h-8 text-xs w-full"
              value={value.transportDocDate}
              min={value.lrDate || undefined}
              onChange={(v) => set({ transportDocDate: v })}
              aria-label="Transport Doc Date"
            />
          </Field>
        </div>
      </div>
    </div>
  );
}
