import { redirect } from 'next/navigation';

// Keep the legacy dashboard URL pointed at the permission-aware manage home.
export default function ManageDashboardAliasPage() {
  redirect('/manage');
}
