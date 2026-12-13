import { getAuthAccountToken } from '@neup/core/auth/session';
import { runApi } from '@neup/core/infrastructure/api';

const DEFAULT_API_BASE_URL = 'https://neupgroup.com/estate';

export type AccountInquiry = {
  id: string;
  propertyId: string;
  propertyTitle: string;
  name: string;
  email: string;
  phone: string | null;
  question: string;
  status: string;
  createdAt: string;
};

// Load the signed-in account's listing inquiries from the Estate API.
export async function listAccountInquiries(): Promise<AccountInquiry[]> {
  const token = await getAuthAccountToken();
  const apiBase = (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/$/, '');
  const response = await runApi<{ success?: boolean; result?: { inquiries?: AccountInquiry[] }; error?: string | { description?: string } }>({
    baseUrl: new URL(apiBase).origin,
    path: `${apiBase}/bridge/api.v1/inquiry`,
    headers: token ? { 'x-auth': token } : undefined,
  });
  const body = response.body;
  if (!response.ok || body?.success !== true || !Array.isArray(body.result?.inquiries)) {
    const error = body?.error;
    throw new Error(typeof error === 'string' ? error : error?.description || 'Unable to load inquiries.');
  }
  return body.result.inquiries;
}
