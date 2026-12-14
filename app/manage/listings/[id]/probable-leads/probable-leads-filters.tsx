'use client';

import { useSearchParams } from 'next/navigation';
import { Button } from '@neup/components/ui/button';

// Add optional lead-level filters while leaving the listing match criteria fixed.
export function ProbableLeadsFilters({ initialValues }: { initialValues: { leadType?: string; priority?: string } }) {
  const searchParams = useSearchParams();
  return <form action="" method="get" className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
    <label className="space-y-1 text-sm">Lead type<select name="leadType" defaultValue={searchParams.get('leadType') ?? initialValues.leadType ?? ''} className="block h-10 min-w-40 rounded-md border border-input bg-background px-3"><option value="">All types</option><option value="BUYER">Buyer</option><option value="TENANT">Tenant</option></select></label>
    <label className="space-y-1 text-sm">Priority<select name="priority" defaultValue={searchParams.get('priority') ?? initialValues.priority ?? ''} className="block h-10 min-w-40 rounded-md border border-input bg-background px-3"><option value="">All priorities</option><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="URGENT">Urgent</option></select></label>
    <div className="flex gap-2"><Button htmlType="submit">Add filters</Button><a href="?" className="inline-flex h-10 items-center rounded-md border px-4 text-sm">Clear</a></div>
  </form>;
}
