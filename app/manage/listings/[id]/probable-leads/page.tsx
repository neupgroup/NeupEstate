import { notFound } from 'next/navigation';
import { getProbableLeads } from '@/services/leads/shared/probable-listings';
import { getListingById } from '@/services/listings';
import { ProbableLeadsFilters } from './probable-leads-filters';
import { Link } from '@neup/components/ui/link';
import { hasPermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

type SearchParams = { leadType?: string; priority?: string };

// Show leads whose saved property requirements fit this listing, with query-string filters.
export default async function ProbableLeadsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [canViewListing, canViewLeads] = await Promise.all([
    hasPermission(PERMISSIONS.estate.listings.view),
    hasPermission(PERMISSIONS.estate.listings.viewLeads),
  ]);
  if (!canViewListing || !canViewLeads) notFound();
  const listing = await getListingById(id, { includeInactive: true });
  if (!listing) notFound();
  const filters = { leadType: query.leadType || undefined, priority: query.priority || undefined };
  const leads = await getProbableLeads(id, filters);
  if (leads === null) notFound();

  return <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
    <Link href={`/manage/listings/${id}`} className="text-sm text-muted-foreground hover:text-foreground">← Back to listing</Link>
    <header><h1 className="text-2xl font-semibold">Probable Leads</h1><p className="mt-1 text-sm text-muted-foreground">Leads with requirements that may fit {listing.title ?? 'this listing'}.</p></header>
    <ProbableLeadsFilters initialValues={query} />
    <p className="text-sm text-muted-foreground">{leads.length} matching {leads.length === 1 ? 'lead' : 'leads'}</p>
    {leads.length ? <div className="grid gap-3 md:grid-cols-2">{leads.map((lead) => <article key={lead.id} className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">{lead.name}</h2><p className="text-sm text-muted-foreground">{lead.type.toLowerCase()} · {lead.priority.toLowerCase()} priority</p></div><Link href={`/manage/leads/shared/${lead.id}`} className="text-sm underline">Open lead</Link></div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">{lead.requirements.propertyType?.length ? <div><dt className="text-muted-foreground">Property</dt><dd>{lead.requirements.propertyType.join(', ')}</dd></div> : null}{lead.requirements.purpose ? <div><dt className="text-muted-foreground">Purpose</dt><dd>{lead.requirements.purpose}</dd></div> : null}{lead.requirements.minBudget != null || lead.requirements.maxBudget != null ? <div><dt className="text-muted-foreground">Budget</dt><dd>{lead.requirements.minBudget ?? '—'} – {lead.requirements.maxBudget ?? '—'}</dd></div> : null}{lead.requirements.location ? <div><dt className="text-muted-foreground">Location</dt><dd>{lead.requirements.location}</dd></div> : null}</dl>
    </article>)}</div> : <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No leads match this listing and filter set.</p>}
  </main>;
}
