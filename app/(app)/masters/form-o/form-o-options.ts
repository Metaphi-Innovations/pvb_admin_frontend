import type {
  FormOIssuerStatus,
  FormOPurpose,
  FormORecipientStatus,
} from "@/services/form-o.service";

export const FORM_O_PURPOSE_OPTIONS: { value: FormOPurpose; label: string }[] = [
  { value: "FRESH", label: "Fresh certificate of registration" },
  { value: "RENEWAL", label: "Renewal of certificate of registration" },
];

export const FORM_O_RECIPIENT_STATUS_OPTIONS: {
  value: FormORecipientStatus;
  label: string;
}[] = [
  { value: "WHOLESALE_DEALER", label: "Wholesale Dealer" },
  { value: "RETAIL_DEALER", label: "Retail Dealer" },
];

export const FORM_O_ISSUER_STATUS_OPTIONS: {
  value: FormOIssuerStatus;
  label: string;
}[] = [
  { value: "WHOLESALE_DEALER", label: "Wholesale Dealer" },
  { value: "MANUFACTURER", label: "Manufacturer" },
  { value: "POOL_HANDLING_AGENCY", label: "Pool Handling Agency" },
  { value: "STATE_GOVERNMENT", label: "State Government" },
];
