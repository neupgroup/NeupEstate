import { listAccountInquiries, type AccountInquiry } from '@/data/inquiries';

// Load account-scoped listing inquiries through the data service.
export function getAccountInquiries(): Promise<AccountInquiry[]> {
  return listAccountInquiries();
}
