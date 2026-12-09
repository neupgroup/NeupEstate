import { Suspense } from 'react';
import { getMyLeads } from '@/services/leads/search';
import { checkAuthenticationForWeb, getAccountIdFromJWT } from '@/services/neupid/check-auth-web';
import Link from 'next/link';
import { Badge } from '@neup/components/ui/badge';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';
import { CircleUserRound } from 'lucide-react';
import { requirePagePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';
import { DisplayBudget } from '@/components/display-preferences';
import { GroupedLeadList, GroupedLeadListLoading } from '../_components/_grouped-lead-list';

// Renders the static My Leads heading while the grouped cards load.
export default function MyLeadsPage() {
    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-semibold leading-none tracking-tight">My Leads</h1>
                <p className="mt-1 text-sm text-muted-foreground">Leads assigned to your account.</p>
            </div>

            <Suspense fallback={<GroupedLeadListLoading />}>
                <MyLeadsContent />
            </Suspense>
        </div>
    );
}

// Loads assigned leads after the static page controls have rendered.
async function MyLeadsContent() {
    await requirePagePermission(PERMISSIONS.crm.lead.view);
    await checkAuthenticationForWeb();
    const accountId = await getAccountIdFromJWT();
    const leads = accountId ? await getMyLeads(accountId) : [];

    return (
        <>
          <GroupedLeadList>
            {leads.map((lead) => {
                const contact = lead.client.contact as any;
                const req = lead.requirements as Record<string, any> | null;

                return (
                    <CardGroupItem key={lead.id} className="overflow-hidden p-0">
                        <Link
                            href={`/manage/leads/shared/${lead.id}`}
                            className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/20"
                        >
                            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-muted/50">
                                <CircleUserRound className="h-5 w-5 text-muted-foreground transition-colors group-hover:text-primary" />
                            </span>
                            <span className="min-w-0 flex-1 space-y-1">
                                <span className="block truncate text-sm font-semibold transition-colors group-hover:text-primary">
                                    {lead.client.firstName} {lead.client.lastName}
                                </span>
                                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                    {lead.client.source && <span>{lead.client.source}</span>}
                                    {contact?.phone && <span>{contact.phone}</span>}
                                    {contact?.email && <span>{contact.email}</span>}
                                </span>
                                {req && (req.location || req.minBudget || req.maxBudget || req.notes) && (
                                    <span className="block truncate text-xs text-muted-foreground">
                                        {[req.location, req.notes].filter(Boolean).join(' · ')}
                                        {(req.minBudget != null || req.maxBudget != null) && <>{(req.location || req.notes) ? ' · ' : ''}<DisplayBudget minimum={req.minBudget} maximum={req.maxBudget} /></>}
                                    </span>
                                )}
                            </span>
                            <span className="flex shrink-0 items-center gap-2">
                                <Badge variant="outline">{lead.type}</Badge>
                                <Badge variant="outline" className="capitalize">{lead.priority.toLowerCase()}</Badge>
                            </span>
                        </Link>
                    </CardGroupItem>
                );
            })}
          </GroupedLeadList>
          {leads.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No leads assigned to you yet.</p>}
        </>
    );
}
