// ── Employee Master — types, seed data, validation, and storage helpers ──────

import { loadRoles, loadPermissionTemplates } from "../roles/roles-data";
import type { EmployeeDocument, EmployeeActivityEntry } from "./employee-documents";

export type { EmployeeDocument, EmployeeActivityEntry } from "./employee-documents";
export {
  applyEmployeeStatusChange,
  canActivateEmployee,
  computeProfileCompletion,
  ALL_EMPLOYEE_DOCUMENT_TYPES,
  EMPLOYEE_DOCUMENT_TYPE_GROUPS,
  EMPLOYEE_DOCUMENT_MAX_BYTES,
  EMPLOYEE_DOCUMENT_ACCEPT,
  PROFILE_DOCUMENT_TYPES,
  DOCUMENT_STATUS_STYLES,
  newDocumentId,
} from "./employee-documents";

// ── Types ─────────────────────────────────────────────────────────────────────

export type RoleType = "Field User" | "Admin User";
export type SalesType = "Retail Sales" | "Institutional Sales";

// ── Permission types ──────────────────────────────────────────────────────────

export type WebAction = "view" | "create" | "edit" | "delete" | "approve" | "export" | "import";
export type MobileAction = "view" | "create" | "edit" | "delete" | "approve";

export interface SubmodulePermission {
  view: boolean; create: boolean; edit: boolean; delete: boolean;
  approve: boolean; export: boolean; import: boolean;
}

export interface MobileFeaturePermission {
  view: boolean; create: boolean; edit: boolean; delete: boolean; approve: boolean;
}

export interface UserPermissions {
  web: Record<string, Record<string, SubmodulePermission>>;
  mobile: Record<string, Record<string, MobileFeaturePermission>>;
}

// ── Permission sub-types for registry ─────────────────────────────────────────

export interface PermSubmodule { id: string; label: string; actions: WebAction[] }
export interface PermModule { id: string; label: string; submodules: PermSubmodule[] }
export interface MobileFeatureDef { id: string; label: string; actions: MobileAction[] }
export interface MobileGroupDef { id: string; label: string; features: MobileFeatureDef[] }

export interface Employee {
  id: number;
  userUuid?: string;
  employeeId: string;           // Auto-generated EMP-0001
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;                // Unique
  mobile: string;               // 10-digit, unique
  password?: string;
  countryCode?: string;         // e.g. "+91"
  alternativeMobile?: string;
  bloodGroup: "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-" | "Unknown";
  gender?: "Male" | "Female" | "Other";
  dob?: string;
  // Employment
  departmentId: number | string | null;
  department: string;
  employeeType?: "Full-time" | "Part-time" | "Contract" | "Trainee";
  roleType?: RoleType;
  salesType?: SalesType;
  roleId: number | string | null;
  role: string;
  roleGeoLevel?: string;
  reportingManagerId: number | string | null;
  reportingManager: string;
  status: "active" | "inactive" | "draft" | "archived";
  joiningDate: string;
  // Address (structured — preferred)
  currentAddressLine1?: string;
  currentAddressLine2?: string;
  currentPincode?: string;
  currentCity?: string;
  currentTown?: string;
  currentDistrict?: string;
  currentState?: string;
  /** @deprecated use currentCity / currentTown */
  currentCityTownLocality?: string;
  permanentAddressLine1?: string;
  permanentAddressLine2?: string;
  permanentPincode?: string;
  permanentCity?: string;
  permanentTown?: string;
  permanentDistrict?: string;
  permanentState?: string;
  /** @deprecated use permanentCity / permanentTown */
  permanentCityTownLocality?: string;
  emergencyAddressLine1?: string;
  emergencyAddressLine2?: string;
  emergencyPincode?: string;
  emergencyCity?: string;
  emergencyTown?: string;
  emergencyDistrict?: string;
  emergencyState?: string;
  /** @deprecated use emergencyCity / emergencyTown */
  emergencyCityTownLocality?: string;
  /** @deprecated legacy geo-node IDs */
  currentStateId?: number | null;
  currentCityId?: number | null;
  currentPincodeId?: number | null;
  permanentStateId?: number | null;
  permanentCityId?: number | null;
  permanentPincodeId?: number | null;
  emergencyStateId?: number | null;
  emergencyCityId?: number | null;
  emergencyPincodeId?: number | null;
  sameAsCurrentAddress?: boolean;
  // Address (legacy flat strings — kept for display / exports)
  currentAddress?: string;
  permanentAddress?: string;
  emergencyContactName: string;
  emergencyContactMobile: string;
  emergencyContactRelation: "Spouse" | "Parent" | "Sibling" | "Child" | "Friend" | "Other";
  emergencyContactAddress?: string;
  // Geography (Field Users)
  geoZone?: string;
  geoRegion?: string;
  geoArea?: string;
  territory?: string;
  geoMappings?: Array<{
    geoZone?: string;
    geoRegion?: string;
    geoArea?: string;
    territory?: string;
  }>;
  // Permissions
  permissions?: UserPermissions;
  // Approval Chain
  approvalLevel1Id?: number | string | null;
  approvalLevel1Name?: string;
  approvalLevel1Role?: string;
  approvalLevel2Id?: number | string | null;
  approvalLevel2Name?: string;
  approvalLevel2Role?: string;
  approvalLevel3Id?: number | string | null;
  approvalLevel3Name?: string;
  approvalLevel3Role?: string;
  approvalLevels?: Array<{
    level: string;
    approverId: string;
    name: string;
    employeeId: string;
    designation: string;
    department: string;
    role: string;
  }>;
  // Legacy fields (kept for backward compat)
  designation?: string;
  branch?: string;
  workLocation?: string;
  city?: string;
  pincode?: string;
  address?: string;
  state?: string;
  relativeName?: string;
  correspondenceAddress?: string;
  remarks?: string;
  profilePhotoPath?: string;
  documents?: EmployeeDocument[];
  activityLog?: EmployeeActivityEntry[];
  // Audit
  createdBy: string;
  createdDate: string;
  updatedBy: string;
  updatedDate: string;
  lastStatusChange: string;
}

// ── Constants ─────────────────────────────────────────────────────────────────

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Unknown"];
export const GENDERS = ["Male", "Female", "Other"];
export const EMPLOYEE_TYPES = ["Full-time", "Part-time", "Contract", "Trainee"];
export const RELATIONS = ["Spouse", "Parent", "Sibling", "Child", "Friend", "Other"];
export const ROLE_TYPES: RoleType[] = ["Field User", "Admin User"];
export const SALES_TYPES: SalesType[] = ["Retail Sales", "Institutional Sales"];

export const COUNTRY_CODES = [
  { code: "+91", label: "+91  India" },
  { code: "+1", label: "+1   USA / Canada" },
  { code: "+44", label: "+44  UK" },
  { code: "+61", label: "+61  Australia" },
  { code: "+971", label: "+971 UAE" },
  { code: "+65", label: "+65  Singapore" },
  { code: "+60", label: "+60  Malaysia" },
];

// ── Role Definitions ──────────────────────────────────────────────────────────

export const RETAIL_SALES_ROLES = [
  { id: 101, name: "DO", fullName: "Distribution Officer (DO)" },
  { id: 102, name: "Intern", fullName: "Intern" },
  { id: 103, name: "TM", fullName: "Territory Manager (TM)" },
  { id: 104, name: "FMO", fullName: "Field Marketing Officer (FMO)" },
  { id: 105, name: "ASM", fullName: "Area Sales Manager (ASM)" },
  { id: 106, name: "RSM", fullName: "Regional Sales Manager (RSM)" },
  { id: 107, name: "ZSM", fullName: "Zonal Sales Manager (ZSM)" },
  { id: 108, name: "NSM", fullName: "National Sales Manager (NSM)" },
];

// Hierarchy: NSM/SPM → ZSM → RSM → ASM/KAM → TM → FMO → DO/Intern
export const INSTITUTIONAL_SALES_ROLES = [
  { id: 108, name: "NSM", fullName: "National Sales Manager (NSM)" },
  { id: 110, name: "SPM", fullName: "Senior Planning Manager (SPM)" },
  { id: 107, name: "ZSM", fullName: "Zonal Sales Manager (ZSM)" },
  { id: 106, name: "RSM", fullName: "Regional Sales Manager (RSM)" },
  { id: 105, name: "ASM", fullName: "Area Sales Manager (ASM)" },
  { id: 109, name: "KAM", fullName: "Key Account Manager (KAM)" },
  { id: 103, name: "TM", fullName: "Territory Manager (TM)" },
  { id: 104, name: "FMO", fullName: "Field Marketing Officer (FMO)" },
  { id: 101, name: "DO", fullName: "Distribution Officer (DO)" },
  { id: 102, name: "Intern", fullName: "Intern" },
];

// Admin User roles — includes national-level heads; no geography mapping required
export const ADMIN_ROLES = [
  { id: 301, name: "NSM", fullName: "National Sales Manager (NSM)" },
  { id: 302, name: "SPM", fullName: "Senior Planning Manager (SPM)" },
  { id: 201, name: "Procurement Head", fullName: "Procurement Head" },
  { id: 202, name: "Accounts Manager", fullName: "Accounts Manager" },
  { id: 203, name: "HR Admin", fullName: "HR Admin" },
  { id: 204, name: "Operations Manager", fullName: "Operations Manager" },
  { id: 205, name: "Finance Manager", fullName: "Finance Manager" },
  { id: 206, name: "Back Office Manager", fullName: "Back Office Manager" },
];

// Geography fields required per field role (top-down hierarchy)
export const ROLE_GEO_FIELDS: Record<string, string[]> = {
  "NSM": [],                                                       // National — no geo mapping
  "SPM": [],                                                       // National — no geo mapping (Institutional top level)
  "ZSM": ["Zone"],                                                 // Zonal
  "RSM": ["Zone", "Region"],                                       // Regional
  "ASM": ["Zone", "Region", "Area"],
  "KAM": ["Zone", "Region", "Area"],
  "TM": ["Zone", "Region", "Area", "Territory"],
  "FMO": ["Zone", "Region", "Area", "Territory"],
  "DO": ["Zone", "Region", "Area", "Territory"],
  "Intern": ["Zone", "Region", "Area", "Territory"],
};

// ── Web Portal Permission Registry ─────────────────────────────────────────────
// Add new modules / submodules here — the UI and defaults auto-reflect instantly.

export const PERMISSION_REGISTRY: PermModule[] = [
  {
    id: "usermanagement", label: "User Management",
    submodules: [
      { id: "geography", label: "Geography", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "department", label: "Department", actions: ["view", "create", "edit", "delete"] },
      { id: "roles", label: "Roles", actions: ["view", "create", "edit", "delete"] },
      { id: "user", label: "User", actions: ["view", "create", "edit", "delete", "approve", "export", "import"] },
    ],
  },
  {
    id: "masters", label: "Masters",
    submodules: [
      { id: "cropMaster", label: "Crop Master", actions: ["view", "create", "edit", "delete", "export", "import"] },
      { id: "productMaster", label: "Product Master", actions: ["view", "create", "edit", "delete", "export", "import"] },
      { id: "brandMaster", label: "Brand Master", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "category", label: "Category Master", actions: ["view", "create", "edit", "delete"] },
      { id: "cfu", label: "CFU", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "hsnTax", label: "HSN / Tax", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "customerCategory", label: "Customer Type", actions: ["view", "create", "edit", "delete"] },
      { id: "customerMaster", label: "Customer Master", actions: ["view", "create", "edit", "delete"] },
      { id: "document_type", label: "Document Type", actions: ["view", "create", "edit", "delete"] },
      { id: "event_type", label: "Event Type", actions: ["view", "create", "edit", "delete"] },
      { id: "formO", label: "Form O", actions: ["view", "create", "edit", "delete"] },
      { id: "formulation", label: "Formulation", actions: ["view", "create", "edit", "delete"] },
      { id: "gst", label: "GST", actions: ["view", "create", "edit", "delete"] },
      { id: "pricing", label: "Pricing", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "scheme", label: "Scheme", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "segment", label: "Segment", actions: ["view", "create", "edit", "delete"] },
      { id: "supplier_type", label: "Supplier Type", actions: ["view", "create", "edit", "delete"] },
      { id: "supplier", label: "Supplier Master", actions: ["view", "create", "edit", "delete"] },
      { id: "warehouseMaster", label: "Warehouse", actions: ["view", "create", "edit", "delete"] },
      { id: "uomMaster", label: "Units of Measure", actions: ["view", "create", "edit", "delete"] },
      { id: "tds", label: "TDS Master", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "tcs", label: "TCS Master", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "additional_charge", label: "Additional Charge", actions: ["view", "create", "edit", "delete", "export"] },
    ],
  },
  {
    id: "procurement", label: "Procurement",
    submodules: [
      { id: "purchaseRequisition", label: "Purchase Requisition", actions: ["view", "create", "edit", "delete", "approve", "export"] },
      { id: "purchaseOrder", label: "Purchase Order", actions: ["view", "create", "edit", "delete", "approve", "export"] },
    ],
  },
  {
    id: "sales", label: "Sales",
    submodules: [
      { id: "salesOrder", label: "Sales Orders", actions: ["view", "create", "edit", "delete", "approve", "export"] },
      { id: "sample_orders", label: "Sample Orders", actions: ["view", "create", "edit", "delete", "approve", "export"] },
      { id: "stock_transfers", label: "Stock Transfer", actions: ["view", "create", "edit", "delete", "approve", "export"] },
      // Scheme Progress hidden from permissions UI for now
      // { id: "scheme_progress", label: "Scheme Progress", actions: ["view", "create", "edit", "delete", "approve", "export"] },
    ],
  },
  {
    id: "warehouse", label: "Warehouse",
    submodules: [
      { id: "grn", label: "GRN", actions: ["view", "create", "edit", "delete", "approve", "export"] },
      { id: "qc", label: "QC", actions: ["view", "create", "edit", "delete", "approve", "export"] },
      { id: "packing", label: "Packing", actions: ["view", "create", "edit", "delete", "approve", "export"] },
      { id: "dispatch", label: "Dispatch", actions: ["view", "create", "edit", "delete", "approve", "export"] },
      { id: "reorder_level", label: "Reorder Level", actions: ["view", "create", "edit", "delete", "approve", "export"] },
      { id: "stock_overview", label: "Stock Overview", actions: ["view", "export"] },
    ],
  },
  {
    id: "hr", label: "HR",
    submodules: [
      { id: "attendance", label: "Attendance", actions: ["view", "create", "edit", "approve", "export"] },
      { id: "holidaySetup", label: "Holiday Setup", actions: ["view", "create", "edit", "delete"] },
      { id: "weekOffSetup", label: "Week Off Setup", actions: ["view", "create", "edit", "delete"] },
      { id: "policyMaster", label: "Policy Master", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "tadaClaims", label: "TA/DA Claims", actions: ["view", "create", "edit", "approve", "export"] },
    ],
  },
  {
    id: "accounts", label: "Accounts",
    submodules: [
      { id: "chart_of_accounts", label: "Chart of Accounts", actions: ["view", "create", "edit", "delete"] },
      { id: "pending_invoices", label: "Pending Invoices", actions: ["view", "create", "edit", "delete"] },
      { id: "sales_invoice", label: "Sales Invoice", actions: ["view", "create", "edit", "delete"] },
      { id: "purchase_invoice", label: "Purchase Invoice", actions: ["view", "create", "edit", "delete"] },
      { id: "credit_note", label: "Credit Note", actions: ["view", "create", "edit", "delete"] },
      { id: "debit_note", label: "Debit Note", actions: ["view", "create", "edit", "delete"] },
      { id: "receipt_voucher", label: "Receipt Voucher", actions: ["view", "create", "edit", "delete"] },
      { id: "payment_voucher", label: "Payment Voucher", actions: ["view", "create", "edit", "delete"] },
      { id: "journal_voucher", label: "Journal Voucher", actions: ["view", "create", "edit", "delete"] },
      { id: "contra_voucher", label: "Contra Voucher", actions: ["view", "create", "edit", "delete"] },
      { id: "customer_outstanding", label: "Customer Outstanding", actions: ["view", "create", "edit", "delete"] },
      { id: "outstanding", label: "Supplier Outstanding", actions: ["view", "create", "edit", "delete"] },
      { id: "bank_accounts", label: "Bank Accounts", actions: ["view", "create", "edit", "delete"] },
      { id: "bank_reconciliation", label: "Bank Reconciliation", actions: ["view", "create", "edit", "delete"] },
      { id: "bank_book", label: "Bank Book", actions: ["view", "create", "edit", "delete"] },
      { id: "cash_book", label: "Cash Book", actions: ["view", "create", "edit", "delete"] },
      { id: "trial_balance", label: "Trial Balance", actions: ["view", "create", "edit", "delete"] },
      { id: "profit_loss", label: "Profit & Loss", actions: ["view", "create", "edit", "delete"] },
      { id: "balance_sheet", label: "Balance Sheet", actions: ["view", "create", "edit", "delete"] },
      { id: "cash_flow", label: "Cash Flow", actions: ["view", "create", "edit", "delete"] },
      { id: "general_ledger", label: "General Ledger", actions: ["view", "create", "edit", "delete"] },
      { id: "day_book", label: "Day Book", actions: ["view", "create", "edit", "delete"] },
      { id: "gst_summary", label: "GST Summary", actions: ["view", "create", "edit", "delete"] },
      { id: "tds_summary", label: "TDS Summary", actions: ["view", "create", "edit", "delete"] },
      { id: "sales_register", label: "Sales Register", actions: ["view", "create", "edit", "delete"] },
      { id: "purchase_register", label: "Purchase Register", actions: ["view", "create", "edit", "delete"] },
      { id: "stock_valuation", label: "Stock Valuation", actions: ["view", "create", "edit", "delete"] },
      { id: "stock_register", label: "Stock Register", actions: ["view", "create", "edit", "delete"] },
      { id: "audit_trail", label: "Audit Trail", actions: ["view", "create", "edit", "delete"] },
    ],
  },
  {
    id: "database", label: "Database",
    submodules: [
      { id: "farmer", label: "Farmer Database", actions: ["view", "create", "edit", "delete", "export", "import"] },
      { id: "distributor", label: "Distributor Database", actions: ["view", "create", "edit", "delete", "export", "import"] },
    ],
  },
  {
    id: "events", label: "Events",
    submodules: [
      { id: "event", label: "Events", actions: ["view", "create", "edit", "delete", "export"] },
      { id: "demo", label: "Demo", actions: ["view", "create", "edit", "delete", "export"] },
    ],
  },
];

// ── Mobile App Permission Registry ─────────────────────────────────────────────
// Add new mobile features here — the UI auto-reflects instantly.

export const MOBILE_PERMISSION_REGISTRY: MobileGroupDef[] = [
  {
    id: "fieldOps", label: "Field Operations",
    features: [
      { id: "mobileLogin", label: "Mobile Login", actions: ["view"] },
      { id: "attendance", label: "Attendance Marking", actions: ["view", "create"] },
      { id: "beatPlanning", label: "Beat Planning", actions: ["view", "create", "edit", "delete"] },
      { id: "beatPlanExecution", label: "Beat Plan Execution", actions: ["view", "create", "edit"] },
      { id: "locationTracking", label: "Location Tracking", actions: ["view", "create"] },
      { id: "routeTracking", label: "Route Tracking", actions: ["view", "create"] },
      { id: "gpsCapture", label: "GPS Capture", actions: ["create"] },
    ],
  },
  {
    id: "salesOps", label: "Sales & Orders",
    features: [
      { id: "orderTaking", label: "Order Taking", actions: ["view", "create", "edit", "delete"] },
      { id: "collectionEntry", label: "Collection Entry", actions: ["view", "create", "edit"] },
      { id: "leadCreation", label: "Lead Creation", actions: ["view", "create", "edit", "delete"] },
      { id: "productCatalogue", label: "Product Catalogue", actions: ["view"] },
    ],
  },
  {
    id: "masterAccess", label: "Master Data Access",
    features: [
      { id: "customerMaster", label: "Customer Master Access", actions: ["view", "create", "edit", "delete"] },
      { id: "productMaster", label: "Product Master Access", actions: ["view"] },
      { id: "distributorCreation", label: "Distributor Creation", actions: ["view", "create", "edit"] },
      { id: "retailerCreation", label: "Retailer Creation", actions: ["view", "create", "edit"] },
      { id: "customerCreation", label: "Customer Creation", actions: ["view", "create", "edit", "delete"] },
    ],
  },
  {
    id: "farmerOps", label: "Farmer Operations",
    features: [
      { id: "farmerCreation", label: "Farmer Creation", actions: ["view", "create", "edit", "delete"] },
      { id: "farmerSurvey", label: "Farmer Survey", actions: ["view", "create", "edit", "delete"] },
      { id: "demoScheduling", label: "Demo Scheduling", actions: ["view", "create", "edit", "delete"] },
      { id: "demoExecution", label: "Demo Execution", actions: ["view", "create", "edit"] },
      { id: "demoReporting", label: "Demo Reporting", actions: ["view", "create", "edit"] },
    ],
  },
  {
    id: "hrOps", label: "HR & Expenses",
    features: [
      { id: "leaveApplication", label: "Leave Application", actions: ["view", "create", "edit", "delete"] },
      { id: "leaveApproval", label: "Leave Approval", actions: ["view", "approve"] },
      { id: "expenseEntry", label: "Expense Entry", actions: ["view", "create", "edit", "delete"] },
      { id: "expenseApproval", label: "Expense Approval", actions: ["view", "approve"] },
    ],
  },
  {
    id: "dataOps", label: "Data & Uploads",
    features: [
      { id: "databaseCreation", label: "Database Creation", actions: ["view", "create"] },
      { id: "databaseImport", label: "Database Import", actions: ["create"] },
      { id: "photoUpload", label: "Photo Upload", actions: ["create"] },
      { id: "documentUpload", label: "Document Upload", actions: ["create"] },
      { id: "offlineMode", label: "Offline Mode", actions: ["view"] },
      { id: "syncData", label: "Sync Data", actions: ["view", "create"] },
    ],
  },
];

// ── Permission helpers ─────────────────────────────────────────────────────────

export function defaultSubPerm(): SubmodulePermission {
  return { view: false, create: false, edit: false, delete: false, approve: false, export: false, import: false };
}

export function defaultMobilePerm(): MobileFeaturePermission {
  return { view: false, create: false, edit: false, delete: false, approve: false };
}

export function defaultPermissions(): UserPermissions {
  const web: Record<string, Record<string, SubmodulePermission>> = {};
  PERMISSION_REGISTRY.forEach(mod => {
    web[mod.id] = {};
    mod.submodules.forEach(sub => { web[mod.id][sub.id] = defaultSubPerm(); });
  });
  const mobile: Record<string, Record<string, MobileFeaturePermission>> = {};
  MOBILE_PERMISSION_REGISTRY.forEach(grp => {
    mobile[grp.id] = {};
    grp.features.forEach(f => { mobile[grp.id][f.id] = defaultMobilePerm(); });
  });
  return { web, mobile };
}

export function fullPermissions(): UserPermissions {
  const web: Record<string, Record<string, SubmodulePermission>> = {};
  PERMISSION_REGISTRY.forEach(mod => {
    web[mod.id] = {};
    mod.submodules.forEach(sub => {
      web[mod.id][sub.id] = { view: true, create: true, edit: true, delete: true, approve: true, export: true, import: true };
    });
  });
  const mobile: Record<string, Record<string, MobileFeaturePermission>> = {};
  MOBILE_PERMISSION_REGISTRY.forEach(grp => {
    mobile[grp.id] = {};
    grp.features.forEach(f => { mobile[grp.id][f.id] = { view: true, create: true, edit: true, delete: true, approve: true }; });
  });
  return { web, mobile };
}

/** Safely migrate old-format or null permissions to the current structure. */
export function migratePermissions(raw: any): UserPermissions {
  if (raw && typeof raw === "object" && "web" in raw && "mobile" in raw)
    return raw as UserPermissions;
  return defaultPermissions();
}

/** Auto-suggest sensible defaults based on selected role. Admin can override after. */
export function roleDefaultPermissions(role: string): UserPermissions {
  const p = defaultPermissions();
  try {
    const roles = loadRoles();
    const templates = loadPermissionTemplates();

    // Find the role in roles-data.ts by matching roleName or role string
    const matchedRole = roles.find(r => r.roleName.toLowerCase() === role.toLowerCase());
    if (!matchedRole) {
      // Fallback to SPM/NSM check
      if (["NSM", "SPM"].includes(role)) {
        return fullPermissions();
      }
      return p;
    }

    const template = templates[matchedRole.id] || templates[String(matchedRole.id)];
    if (!template) return p;

    if (template.accessType === "web" && Array.isArray(template.webPermissions)) {
      template.webPermissions.forEach((perm: any) => {
        let mKey = perm.moduleKey || perm.module || perm.moduleId || perm.moduleName;
        const aKey = perm.actionKey || perm.action || perm.permission;
        if (mKey && aKey) {
          if (mKey === "sales.customers") {
            mKey = "masters.customerMaster";
          }
          const parts = mKey.split(".");
          if (parts.length >= 2) {
            const modId = parts[0];
            const subId = parts[1];
            if (p.web[modId] && p.web[modId][subId]) {
              (p.web[modId][subId] as any)[aKey] = true;
            }
          }
        }
      });
    } else if (template.accessType === "mobile" && Array.isArray(template.mobilePermissions)) {
      template.mobilePermissions.forEach((perm: any) => {
        const mKey = perm.moduleKey || perm.module || perm.moduleId || perm.moduleName;
        const aKey = perm.actionKey || perm.action || perm.permission;
        if (mKey && aKey) {
          const parts = mKey.split(".");
          if (parts.length >= 2) {
            const grpId = parts[0];
            const featId = parts[1];
            if (p.mobile[grpId] && p.mobile[grpId][featId]) {
              (p.mobile[grpId][featId] as any)[aKey] = true;
            }
          }
        }
      });
    }
  } catch (err) {
    console.error("Error loading dynamic role defaults:", err);
  }
  return p;
}

// Legacy compat
export const ROLE_TYPE_ROLES: Record<RoleType, string[]> = {
  "Field User": ["DO", "Intern", "TM", "FMO", "ASM", "KAM", "RSM", "ZSM", "NSM", "SPM"],
  "Admin User": ["NSM", "SPM", "Procurement Head", "Accounts Manager", "HR Admin", "Operations Manager", "Finance Manager", "Back Office Manager"],
};

// ── Utility Functions ─────────────────────────────────────────────────────────

export function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export function nextEmployeeId(employees: Employee[]): string {
  const ids = employees
    .map(e => parseInt(e.employeeId.replace("EMP-", "")))
    .filter(n => !isNaN(n));
  const maxId = Math.max(0, ...ids);
  return `EMP-${String(maxId + 1).padStart(4, "0")}`;
}

export function getNextId(employees: Employee[]): number {
  return Math.max(0, ...employees.map(e => e.id)) + 1;
}

// ── Validation Functions ──────────────────────────────────────────────────────

export function validateEmail(email: string): string | null {
  if (!email.trim()) return "Email is required";
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) return "Invalid email format";
  return null;
}

export function validateEmailUnique(email: string, employees: Employee[], excludeId?: number): string | null {
  const exists = employees.some(
    e => e.email.toLowerCase() === email.toLowerCase() && e.id !== excludeId
  );
  return exists ? "Email already in use" : null;
}

export function formatEmployeeRoleLabel(employee: Pick<Employee, "roleType" | "role">): string {
  const role = employee.role?.trim();
  const roleType = employee.roleType?.trim();
  if (roleType && role) return `${roleType} - ${role}`;
  return role || roleType || "—";
}

export function formatEmployeeMobile(
  mobile?: string,
  countryCode = "+91",
): string {
  const digits = (mobile || "").replace(/\D/g, "");
  if (!digits) return "—";
  const code = countryCode || "+91";
  return `${code} ${digits}`;
}

export function validateMobile(mobile: string): string | null {
  if (!mobile.trim()) return "Mobile number is required";
  if (!/^\d{10}$/.test(mobile)) return "Mobile number must be exactly 10 digits";
  return null;
}

export function validateMobileUnique(mobile: string, employees: Employee[], excludeId?: number): string | null {
  const exists = employees.some(
    e => e.mobile === mobile && e.id !== excludeId
  );
  return exists ? "Mobile number already in use" : null;
}

export function validateCircularReporting(
  employeeId: number | string,
  reportingManagerId: number | string | null,
  employees: Employee[]
): string | null {
  if (!reportingManagerId) return null;
  if (String(employeeId) === String(reportingManagerId)) return "Cannot report to yourself";
  if (typeof reportingManagerId === "string" || typeof employeeId === "string") return null;

  const visited = new Set<number>();
  let current: number | null = reportingManagerId;
  while (current !== null) {
    if (visited.has(current)) return "Circular reporting detected";
    visited.add(current);
    const emp = employees.find((e) => e.id === current);
    if (!emp) break;
    const next = emp.reportingManagerId;
    current = typeof next === "number" ? next : null;
  }
  return null;
}

// ── Seed Data ─────────────────────────────────────────────────────────────────

export const SEED_EMPLOYEES: Employee[] = [
  {
    id: 1,
    employeeId: "EMP-0001",
    firstName: "Rajesh",
    lastName: "Kumar",
    fullName: "Rajesh Kumar",
    email: "rajesh.kumar@paramverse.bio",
    mobile: "9876543210",
    countryCode: "+91",
    alternativeMobile: "9988776655",
    bloodGroup: "B+",
    gender: "Male",
    dob: "1985-05-15",
    employeeType: "Full-time",
    departmentId: 1,
    department: "Sales",
    branch: "Mumbai HO",
    roleType: "Field User",
    salesType: "Retail Sales",
    roleId: 106,
    role: "RSM",
    geoZone: "West",
    geoRegion: "Mumbai",
    territory: "Mumbai Region",
    emergencyContactName: "Priya Kumar",
    emergencyContactMobile: "9876543215",
    emergencyContactRelation: "Spouse",
    emergencyContactAddress: "123 Business Park, Mumbai 400001",
    currentAddress: "123 Business Park, Mumbai 400001",
    permanentAddress: "Flat 101, Star Heights, FC Road, Pune 411004",
    geoMappings: [
      {
        geoZone: "West",
        geoRegion: "Mumbai",
        geoArea: "Central Mumbai",
        territory: "Mumbai Region",
      }
    ],
    approvalLevel1Id: 4,
    approvalLevel1Name: "Priya Patel",
    approvalLevel1Role: "HR Manager",
    approvalLevel2Id: 5,
    approvalLevel2Name: "Arjun Verma",
    approvalLevel2Role: "Accounts Manager",
    permissions: fullPermissions(),
    reportingManagerId: null,
    reportingManager: "",
    status: "active",
    joiningDate: "2018-03-20",
    createdBy: "Admin",
    createdDate: "2024-01-10",
    updatedBy: "Admin",
    updatedDate: "2024-01-10",
    lastStatusChange: "2024-01-10",
    documents: [
      {
        id: "doc-seed-1",
        documentName: "Aadhaar Card",
        documentType: "Aadhaar Card",
        documentNumber: "XXXX-XXXX-1234",
        status: "verified",
        fileName: "rajesh-aadhaar.pdf",
        fileUrl: "data:application/pdf;base64,JVBERi0xLjQKJeLjz9MKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFI+PgplbmRvYmoKMiAwIG9iago8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PgplbmRvYmoKMyAwIG9iago8PC9UeXBlL1BhZ2UvTWVkaWFCb3hbMCAwIDMgM10+PgplbmRvYmoKeHJlZgowIDQKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDA5IDAwMDAwIG4gCjAwMDAwMDAwNTggMDAwMDAgbiAKMDAwMDAwMDExNSAwMDAwMCBuIAp0cmFpbGVyCjw8L1NpemUgNC9Sb290IDEgMCBSL0luZm8gNCAwIFI+PgpzdGFydHhyZWYKMTg5CiUlRU9G",
        mimeType: "application/pdf",
        uploadedBy: "Admin",
        uploadedOn: "2024-01-10",
        verifiedBy: "Priya Patel",
        verifiedDate: "2024-01-11",
      },
      {
        id: "doc-seed-2",
        documentName: "PAN Card",
        documentType: "PAN Card",
        documentNumber: "ABCDE1234F",
        status: "uploaded",
        fileName: "rajesh-pan.jpg",
        fileUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDAQwNDR8REiUeHyAeJS4pJS4pJS4pJS4pJS4pJS4pJS4pJS4pJS4pJS4pJS4pJS4pJS4pJS4pJS4pJS4pJS4pL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwAA//2Q==",
        mimeType: "image/jpeg",
        uploadedBy: "Admin",
        uploadedOn: "2024-01-10",
      },
      {
        id: "doc-seed-3",
        documentName: "Photograph",
        documentType: "Photograph",
        status: "uploaded",
        fileName: "rajesh-photo.png",
        fileUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        mimeType: "image/png",
        uploadedBy: "Admin",
        uploadedOn: "2024-01-10",
      },
    ],
    activityLog: [],
  },
  {
    id: 2, employeeId: "EMP-0002", firstName: "Anjali", lastName: "Sharma",
    fullName: "Anjali Sharma", email: "anjali.sharma@paramverse.bio",
    mobile: "9876543211", countryCode: "+91", bloodGroup: "O+", gender: "Female",
    dob: "1990-08-22", employeeType: "Full-time",
    departmentId: 1, department: "Sales", roleType: "Field User",
    salesType: "Retail Sales", roleId: 105, role: "ASM",
    geoZone: "West", geoRegion: "Mumbai", geoArea: "Central Mumbai",
    territory: "Dadar-Parel Territory",
    emergencyContactName: "Vikram Sharma", emergencyContactMobile: "9876543216",
    emergencyContactRelation: "Parent",
    currentAddress: "456 Corporate Tower, Mumbai 400014",
    reportingManagerId: 1, reportingManager: "Rajesh Kumar", status: "active",
    joiningDate: "2020-06-15", createdBy: "Admin", createdDate: "2024-01-12",
    updatedBy: "Admin", updatedDate: "2024-01-12", lastStatusChange: "2024-01-12",
  },
  {
    id: 3, employeeId: "EMP-0003", firstName: "Deepak", lastName: "Singh",
    fullName: "Deepak Singh", email: "deepak.singh@paramverse.bio",
    mobile: "9876543212", countryCode: "+91", bloodGroup: "A+", gender: "Male",
    dob: "1988-11-10", employeeType: "Full-time",
    departmentId: 5, department: "Field Force", roleType: "Field User",
    salesType: "Retail Sales", roleId: 101, role: "DO",
    geoZone: "West", geoRegion: "Mumbai", geoArea: "Central Mumbai",
    territory: "West Territory",
    emergencyContactName: "Neha Singh", emergencyContactMobile: "9876543217",
    emergencyContactRelation: "Spouse",
    currentAddress: "789 Residential Complex, Mumbai 400019",
    reportingManagerId: 2, reportingManager: "Anjali Sharma", status: "active",
    joiningDate: "2021-02-10", createdBy: "Admin", createdDate: "2024-01-15",
    updatedBy: "Admin", updatedDate: "2024-01-15", lastStatusChange: "2024-01-15",
  },
  {
    id: 4, employeeId: "EMP-0004", firstName: "Priya", lastName: "Patel",
    fullName: "Priya Patel", email: "priya.patel@paramverse.bio",
    mobile: "9876543213", countryCode: "+91", bloodGroup: "AB-", gender: "Female",
    dob: "1992-03-18", employeeType: "Full-time",
    departmentId: 2, department: "HR", roleType: "Admin User",
    roleId: 203, role: "HR Manager",
    emergencyContactName: "Anil Patel", emergencyContactMobile: "9876543218",
    emergencyContactRelation: "Parent",
    currentAddress: "321 Tech Park, Mumbai 400005",
    reportingManagerId: null, reportingManager: "", status: "active",
    joiningDate: "2019-09-12", createdBy: "Admin", createdDate: "2024-01-18",
    updatedBy: "Admin", updatedDate: "2024-01-18", lastStatusChange: "2024-01-18",
  },
  {
    id: 5, employeeId: "EMP-0005", firstName: "Arjun", lastName: "Verma",
    fullName: "Arjun Verma", email: "arjun.verma@paramverse.bio",
    mobile: "9876543214", countryCode: "+91", bloodGroup: "O-", gender: "Male",
    dob: "1995-07-25", employeeType: "Full-time",
    departmentId: 3, department: "Accounts", roleType: "Admin User",
    roleId: 202, role: "Accounts Manager",
    emergencyContactName: "Sunita Verma", emergencyContactMobile: "9876543219",
    emergencyContactRelation: "Parent",
    currentAddress: "654 Finance Block, Mumbai 400008",
    reportingManagerId: null, reportingManager: "", status: "active",
    joiningDate: "2021-04-20", createdBy: "Admin", createdDate: "2024-01-20",
    updatedBy: "Admin", updatedDate: "2024-01-20", lastStatusChange: "2024-01-20",
  },
  {
    id: 6, employeeId: "EMP-0006", firstName: "Sneha", lastName: "Gupta",
    fullName: "Sneha Gupta", email: "sneha.gupta@paramverse.bio",
    mobile: "8765432109", countryCode: "+91", bloodGroup: "B-", gender: "Female",
    dob: "1993-12-30", employeeType: "Full-time",
    departmentId: 1, department: "Sales", roleType: "Field User",
    salesType: "Institutional Sales", roleId: 109, role: "KAM",
    geoZone: "West", geoRegion: "Mumbai", geoArea: "North Mumbai",
    emergencyContactName: "Rohit Gupta", emergencyContactMobile: "8765432114",
    emergencyContactRelation: "Sibling",
    currentAddress: "987 Skyline Tower, Mumbai 400066",
    reportingManagerId: 1, reportingManager: "Rajesh Kumar", status: "active",
    joiningDate: "2022-01-15", createdBy: "Admin", createdDate: "2024-02-05",
    updatedBy: "Admin", updatedDate: "2024-02-05", lastStatusChange: "2024-02-05",
  },
  {
    id: 7, employeeId: "EMP-0007", firstName: "Vikram", lastName: "Rao",
    fullName: "Vikram Rao", email: "vikram.rao@paramverse.bio",
    mobile: "8765432110", countryCode: "+91", bloodGroup: "A-", gender: "Male",
    dob: "1987-04-12", employeeType: "Full-time",
    departmentId: 5, department: "Field Force", roleType: "Field User",
    salesType: "Retail Sales", roleId: 103, role: "TM",
    geoZone: "South", geoRegion: "Bangalore", geoArea: "Central Bangalore",
    territory: "Bangalore Region",
    emergencyContactName: "Lakshmi Rao", emergencyContactMobile: "8765432115",
    emergencyContactRelation: "Spouse",
    currentAddress: "234 Tech Valley, Bangalore 560034",
    reportingManagerId: null, reportingManager: "", status: "inactive",
    joiningDate: "2016-08-20", createdBy: "Admin", createdDate: "2024-02-10",
    updatedBy: "Admin", updatedDate: "2024-02-12", lastStatusChange: "2024-02-12",
  },
  {
    id: 8, employeeId: "EMP-0008", firstName: "Nisha", lastName: "Desai",
    fullName: "Nisha Desai", email: "nisha.desai@paramverse.bio",
    mobile: "8765432111", countryCode: "+91", bloodGroup: "O+", gender: "Female",
    dob: "1996-06-08", employeeType: "Part-time",
    departmentId: 5, department: "Field Force", roleType: "Field User",
    salesType: "Retail Sales", roleId: 101, role: "DO",
    geoZone: "South", geoRegion: "Bangalore", geoArea: "East Bangalore",
    territory: "South Territory",
    emergencyContactName: "Suresh Desai", emergencyContactMobile: "8765432116",
    emergencyContactRelation: "Parent",
    currentAddress: "567 Garden View, Bangalore 560038",
    reportingManagerId: 7, reportingManager: "Vikram Rao", status: "inactive",
    joiningDate: "2024-01-01", createdBy: "Admin", createdDate: "2024-02-15",
    updatedBy: "Admin", updatedDate: "2024-02-15", lastStatusChange: "2024-02-15",
  },
  {
    id: 9, employeeId: "EMP-0009", firstName: "Sanjay", lastName: "Mishra",
    fullName: "Sanjay Mishra", email: "sanjay.mishra@paramverse.bio",
    mobile: "8765432112", countryCode: "+91", bloodGroup: "AB+", gender: "Male",
    dob: "1984-09-05", employeeType: "Full-time",
    departmentId: 1, department: "Sales", roleType: "Field User",
    salesType: "Institutional Sales", roleId: 106, role: "RSM",
    geoZone: "South", geoRegion: "Chennai",
    emergencyContactName: "Meera Mishra", emergencyContactMobile: "8765432117",
    emergencyContactRelation: "Spouse",
    currentAddress: "890 Business Plaza, Chennai 600002",
    reportingManagerId: null, reportingManager: "", status: "active",
    joiningDate: "2017-11-10", createdBy: "Admin", createdDate: "2024-02-20",
    updatedBy: "Admin", updatedDate: "2024-02-20", lastStatusChange: "2024-02-20",
  },
  {
    id: 10, employeeId: "EMP-0010", firstName: "Kavya", lastName: "Iyer",
    fullName: "Kavya Iyer", email: "kavya.iyer@paramverse.bio",
    mobile: "8765432113", countryCode: "+91", bloodGroup: "B+", gender: "Female",
    dob: "1998-01-14", employeeType: "Trainee",
    departmentId: 4, department: "Procurement", roleType: "Admin User",
    roleId: 201, role: "Procurement Head",
    emergencyContactName: "Ramakrishnan Iyer", emergencyContactMobile: "8765432118",
    emergencyContactRelation: "Parent",
    currentAddress: "112 Tech Hub, Chennai 600004",
    reportingManagerId: 9, reportingManager: "Sanjay Mishra", status: "active",
    joiningDate: "2023-06-01", createdBy: "Admin", createdDate: "2024-02-25",
    updatedBy: "Admin", updatedDate: "2024-02-25", lastStatusChange: "2024-02-25",
  },
  {
    id: 11, employeeId: "EMP-0011", firstName: "Rahul", lastName: "Sharma",
    fullName: "Rahul Sharma", email: "rahul.sharma@paramverse.bio",
    mobile: "8765432120", countryCode: "+91", bloodGroup: "B+", gender: "Male",
    dob: "1991-03-12", employeeType: "Full-time",
    departmentId: 3, department: "Accounts", roleType: "Admin User",
    roleId: 206, role: "Accounts Executive",
    approvalLevel1Id: 12, approvalLevel1Name: "Priya Mehta", approvalLevel1Role: "Accounts Manager",
    approvalLevel2Id: 13, approvalLevel2Name: "Rajesh Malhotra", approvalLevel2Role: "Finance Manager",
    approvalLevel3Id: 14, approvalLevel3Name: "Anita Deshmukh", approvalLevel3Role: "CFO",
    emergencyContactName: "Sunita Sharma", emergencyContactMobile: "8765432121",
    emergencyContactRelation: "Spouse",
    currentAddress: "45 Finance Lane, Mumbai 400001",
    reportingManagerId: 12, reportingManager: "Priya Mehta", status: "active",
    joiningDate: "2022-04-01", createdBy: "Admin", createdDate: "2024-03-01",
    updatedBy: "Admin", updatedDate: "2024-03-01", lastStatusChange: "2024-03-01",
  },
  {
    id: 12, employeeId: "EMP-0012", firstName: "Priya", lastName: "Mehta",
    fullName: "Priya Mehta", email: "priya.mehta@paramverse.bio",
    mobile: "8765432122", countryCode: "+91", bloodGroup: "A+", gender: "Female",
    dob: "1986-07-18", employeeType: "Full-time",
    departmentId: 3, department: "Accounts", roleType: "Admin User",
    roleId: 202, role: "Accounts Manager",
    emergencyContactName: "Vikram Mehta", emergencyContactMobile: "8765432123",
    emergencyContactRelation: "Spouse",
    currentAddress: "12 Accounts Tower, Mumbai 400002",
    reportingManagerId: 13, reportingManager: "Rajesh Malhotra", status: "active",
    joiningDate: "2018-01-15", createdBy: "Admin", createdDate: "2024-03-01",
    updatedBy: "Admin", updatedDate: "2024-03-01", lastStatusChange: "2024-03-01",
  },
  {
    id: 13, employeeId: "EMP-0013", firstName: "Rajesh", lastName: "Malhotra",
    fullName: "Rajesh Malhotra", email: "rajesh.malhotra@paramverse.bio",
    mobile: "8765432124", countryCode: "+91", bloodGroup: "O+", gender: "Male",
    dob: "1980-11-02", employeeType: "Full-time",
    departmentId: 3, department: "Accounts", roleType: "Admin User",
    roleId: 205, role: "Finance Manager",
    emergencyContactName: "Kavita Malhotra", emergencyContactMobile: "8765432125",
    emergencyContactRelation: "Spouse",
    currentAddress: "88 Corporate Heights, Mumbai 400003",
    reportingManagerId: 14, reportingManager: "Anita Deshmukh", status: "active",
    joiningDate: "2015-06-01", createdBy: "Admin", createdDate: "2024-03-01",
    updatedBy: "Admin", updatedDate: "2024-03-01", lastStatusChange: "2024-03-01",
  },
  {
    id: 14, employeeId: "EMP-0014", firstName: "Anita", lastName: "Deshmukh",
    fullName: "Anita Deshmukh", email: "anita.deshmukh@paramverse.bio",
    mobile: "8765432126", countryCode: "+91", bloodGroup: "AB+", gender: "Female",
    dob: "1978-05-22", employeeType: "Full-time",
    departmentId: 3, department: "Accounts", roleType: "Admin User",
    roleId: 301, role: "CFO",
    emergencyContactName: "Ramesh Deshmukh", emergencyContactMobile: "8765432127",
    emergencyContactRelation: "Spouse",
    currentAddress: "1 Executive Plaza, Mumbai 400004",
    reportingManagerId: null, reportingManager: "", status: "active",
    joiningDate: "2012-03-10", createdBy: "Admin", createdDate: "2024-03-01",
    updatedBy: "Admin", updatedDate: "2024-03-01", lastStatusChange: "2024-03-01",
  },
];

// ── localStorage Helpers ──────────────────────────────────────────────────────

const EMPLOYEE_KEY = "ds_employees";
const EMPLOYEE_VERSION = 7;

interface StoredEmployeeData {
  version: number;
  employees: Employee[];
}

export function loadEmployees(): Employee[] {
  if (typeof window === "undefined") return [...SEED_EMPLOYEES];
  try {
    const raw = localStorage.getItem(EMPLOYEE_KEY);
    const getSeeded = () => SEED_EMPLOYEES.map(emp => {
      // Map seed employees permissions to their role template defaults
      const perms = emp.role === "HR Admin" ? fullPermissions() : roleDefaultPermissions(emp.role);
      return {
        ...emp,
        permissions: perms,
      };
    });
    if (!raw) {
      const seeded = getSeeded();
      localStorage.setItem(EMPLOYEE_KEY, JSON.stringify({ version: EMPLOYEE_VERSION, employees: seeded }));
      return seeded;
    }
    const parsed = JSON.parse(raw) as StoredEmployeeData;
    if (parsed.version !== EMPLOYEE_VERSION) {
      if (parsed.version === 6 && Array.isArray(parsed.employees)) {
        const existingIds = new Set(parsed.employees.map((e: Employee) => e.id));
        const newAccountsTeam = SEED_EMPLOYEES.filter((e) => e.id >= 11 && !existingIds.has(e.id));
        const migrated = [...parsed.employees, ...newAccountsTeam].map((e: Employee) => ({
          ...e,
          documents: e.documents ?? [],
          activityLog: e.activityLog ?? [],
        }));
        localStorage.setItem(
          EMPLOYEE_KEY,
          JSON.stringify({ version: EMPLOYEE_VERSION, employees: migrated }),
        );
        return migrated;
      }
      if (parsed.version === 5 && Array.isArray(parsed.employees)) {
        const migrated = parsed.employees.map((e: Employee) => ({
          ...e,
          documents: e.documents ?? [],
          activityLog: e.activityLog ?? [],
        }));
        localStorage.setItem(
          EMPLOYEE_KEY,
          JSON.stringify({ version: EMPLOYEE_VERSION, employees: migrated }),
        );
        return migrated;
      }
      const seeded = getSeeded();
      localStorage.setItem(EMPLOYEE_KEY, JSON.stringify({ version: EMPLOYEE_VERSION, employees: seeded }));
      return seeded;
    }
    return parsed.employees || getSeeded();
  } catch {
    return SEED_EMPLOYEES.map(emp => ({
      ...emp,
      permissions: roleDefaultPermissions(emp.role),
    }));
  }
}

export function saveEmployees(employees: Employee[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(EMPLOYEE_KEY, JSON.stringify({ version: EMPLOYEE_VERSION, employees }));
  } catch { /* ignore */ }
}

// ── CSV Export ────────────────────────────────────────────────────────────────

export function generateEmployeeCSV(employees: Employee[]): string {
  const headers = ["User ID", "Name", "Email", "Mobile", "Department", "Role Type", "Role", "Status", "Joining Date", "Reporting Manager"];
  const rows = employees.map(e => [
    e.employeeId, e.fullName, e.email, e.mobile, e.department,
    e.roleType || "", e.role, e.status.toUpperCase(), e.joiningDate, e.reportingManager || "N/A",
  ]);
  return [headers.join(","), ...rows.map(r => r.map(c => `"${c}"`).join(","))].join("\n");
}

export function downloadEmployeeCSV(employees: Employee[], filename = "users.csv"): void {
  const csv = generateEmployeeCSV(employees);
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
