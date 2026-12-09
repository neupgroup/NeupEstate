import { Suspense } from 'react';
import Link from 'next/link';
import { getSharedLeads } from '@/services/leads/search';
import { checkAuthenticationForWeb } from '@/services/neupid/check-auth-web';
import { Badge } from '@neup/components/ui/badge';
import { CardGroupItem } from '@/components/ui/card-group';
import { Bell } from 'lucide-react';
import { requirePagePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';
import { GroupedLeadList, GroupedLeadListLoading } from '../_components/_grouped-lead-list';

// Keeps the alerts heading visible while alert records load.
export default function LeadAlertsPage() {
    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-semibold leading-none tracking-tight">Lead Alerts</h1>
                <p className="mt-1 text-sm text-muted-foreground">High-priority and urgent leads.</p>
            </div>
            <Suspense fallback={<GroupedLeadListLoading />}>
                <LeadAlertsContent />
            </Suspense>
        </div>
    );
}

// Loads urgent leads after the static page heading has rendered.
async function LeadAlertsContent() {
    await requirePagePermission(PERMISSIONS.crm.lead.view);
    await checkAuthenticationForWeb();
    const leads = await getSharedLeads();
    const alerts = leads.filter((lead) => ['HIGH', 'URGENT'].includes(String(lead.priority)));

    return (
        <>
            <GroupedLeadList>
                {alerts.map((lead) => {
                    const contact = lead.client.contact as any;

                    return (
                        <CardGroupItem key={lead.id} className="overflow-hidden p-0">
                            <Link href={`/manage/leads/shared/${lead.id}`} className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/20">
                                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-muted/50">
                                    <Bell className="h-5 w-5 text-muted-foreground transition-colors group-hover:text-primary" />
                                </span>
                                <span className="min-w-0 flex-1 space-y-1">
                                    <span className="block truncate text-sm font-semibold transition-colors group-hover:text-primary">{lead.client.firstName} {lead.client.lastName}</span>
                                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                        {contact?.phone && <span>{contact.phone}</span>}
                                        {contact?.email && <span>{contact.email}</span>}
                                    </span>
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
            {alerts.length === 0 && <p className="pt-4 text-center text-sm text-muted-foreground">No urgent leads right now.</p>}
        </>
    );
}
