import { axiosInstance } from "@/api/axios";
import { API_ENDPOINTS } from "@/api/endpoints";
import type {
  AllocateOnAccountPayload,
  AllocateOnAccountResultApi,
  AllocatedReceiptsQuery,
  AllocatedReceiptsResultApi,
  BillWiseOutstandingDetailApi,
  BillWiseOutstandingListQuery,
  BillWiseOutstandingListResultApi,
  OnAccountReceiptsResultApi,
  UnsettleAllocationPayload,
  UnsettleAllocationResultApi,
} from "@/types/bill-wise-outstanding.types";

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

function unwrapData<T>(response: { data?: { data?: T } | T }): T {
  const body = response.data as { data?: T } | T | undefined;
  if (
    body &&
    typeof body === "object" &&
    "data" in body &&
    (body as { data?: T }).data !== undefined
  ) {
    return (body as { data: T }).data;
  }
  return body as T;
}

function buildQueryParams(
  params: Record<string, string | number | boolean | undefined | null>,
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    out[key] = value;
  }
  return out;
}

async function withBwoError<T>(
  action: () => Promise<T>,
  fallback: string,
): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw new Error(extractErrorMessage(error, fallback));
  }
}

/**
 * Bill-wise Outstanding (receivables / customer open items).
 * Backend recalculates outstanding as of date from AccountingSettlement.
 * Does not support payable/vendor open items — use PayablesService for those.
 */
export const BillWiseOutstandingService = {
  extractErrorMessage,

  async list(
    query: BillWiseOutstandingListQuery = {},
  ): Promise<BillWiseOutstandingListResultApi> {
    return withBwoError(async () => {
      const response = await axiosInstance.get(
        API_ENDPOINTS.ACCOUNTS.BILL_WISE_OUTSTANDING.LIST,
        {
          params: buildQueryParams({
            financialYearId: query.financialYearId,
            startDate: query.startDate,
            endDate: query.endDate,
            asOfDate: query.asOfDate,
            branchId: query.branchId,
            partyLedgerId: query.partyLedgerId,
            status: query.status,
            search: query.search,
            openOutstandingOnly:
              query.openOutstandingOnly === true ? "true" : undefined,
            page: query.page,
            limit: query.limit,
            sortBy: query.sortBy,
            sortOrder: query.sortOrder,
          }),
        },
      );
      return unwrapData<BillWiseOutstandingListResultApi>(response);
    }, "Failed to load bill-wise outstanding.");
  },

  async listByParty(
    partyLedgerId: string,
    query: BillWiseOutstandingListQuery = {},
  ): Promise<BillWiseOutstandingListResultApi> {
    return withBwoError(async () => {
      const response = await axiosInstance.get(
        API_ENDPOINTS.ACCOUNTS.BILL_WISE_OUTSTANDING.BY_PARTY(partyLedgerId),
        {
          params: buildQueryParams({
            financialYearId: query.financialYearId,
            startDate: query.startDate,
            endDate: query.endDate,
            asOfDate: query.asOfDate,
            branchId: query.branchId,
            status: query.status,
            search: query.search,
            openOutstandingOnly:
              query.openOutstandingOnly === true ? "true" : undefined,
            page: query.page,
            limit: query.limit,
            sortBy: query.sortBy,
            sortOrder: query.sortOrder,
          }),
        },
      );
      return unwrapData<BillWiseOutstandingListResultApi>(response);
    }, "Failed to load party bill-wise outstanding.");
  },

  async getDetail(
    openItemId: string,
    query?: { asOfDate?: string; financialYearId?: string },
  ): Promise<BillWiseOutstandingDetailApi> {
    return withBwoError(async () => {
      const response = await axiosInstance.get(
        API_ENDPOINTS.ACCOUNTS.BILL_WISE_OUTSTANDING.DETAIL(openItemId),
        {
          params: buildQueryParams({
            asOfDate: query?.asOfDate,
            financialYearId: query?.financialYearId,
          }),
        },
      );
      return unwrapData<BillWiseOutstandingDetailApi>(response);
    }, "Failed to load bill outstanding detail.");
  },

  async listOnAccountReceipts(
    partyLedgerId: string,
  ): Promise<OnAccountReceiptsResultApi> {
    return withBwoError(async () => {
      const response = await axiosInstance.get(
        API_ENDPOINTS.ACCOUNTS.BILL_WISE_OUTSTANDING.ON_ACCOUNT_RECEIPTS(
          partyLedgerId,
        ),
      );
      return unwrapData<OnAccountReceiptsResultApi>(response);
    }, "Failed to load on-account receipts.");
  },

  async allocateOnAccount(
    partyLedgerId: string,
    payload: AllocateOnAccountPayload,
  ): Promise<AllocateOnAccountResultApi> {
    return withBwoError(async () => {
      const response = await axiosInstance.post(
        API_ENDPOINTS.ACCOUNTS.BILL_WISE_OUTSTANDING.ALLOCATE_ON_ACCOUNT(
          partyLedgerId,
        ),
        payload,
      );
      return unwrapData<AllocateOnAccountResultApi>(response);
    }, "Failed to allocate on-account advance.");
  },

  async listAllocatedReceipts(
    partyLedgerId: string,
    query: AllocatedReceiptsQuery = {},
  ): Promise<AllocatedReceiptsResultApi> {
    return withBwoError(async () => {
      const response = await axiosInstance.get(
        API_ENDPOINTS.ACCOUNTS.BILL_WISE_OUTSTANDING.ALLOCATED_RECEIPTS(
          partyLedgerId,
        ),
        {
          params: buildQueryParams({
            financialYearId: query.financialYearId,
            startDate: query.startDate,
            endDate: query.endDate,
            branchId: query.branchId,
            branches:
              query.branches && query.branches.length > 0
                ? query.branches.join(",")
                : undefined,
          }),
        },
      );
      return unwrapData<AllocatedReceiptsResultApi>(response);
    }, "Failed to load allocated receipts.");
  },

  async unsettleAllocation(
    partyLedgerId: string,
    payload: UnsettleAllocationPayload,
  ): Promise<UnsettleAllocationResultApi> {
    return withBwoError(async () => {
      const response = await axiosInstance.post(
        API_ENDPOINTS.ACCOUNTS.BILL_WISE_OUTSTANDING.UNSETTLE_ALLOCATION(
          partyLedgerId,
        ),
        payload,
      );
      return unwrapData<UnsettleAllocationResultApi>(response);
    }, "Failed to unsettle allocation.");
  },
};
