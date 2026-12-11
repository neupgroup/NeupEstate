import { ChevronLeft } from 'lucide-react';
import { Badge } from '@neup/components/ui/badge';
import { Link } from '@neup/components/ui/link';

type SharedLeadHeaderProps = {
    lead: {
        id: string;
        type: string;
        priority: string;
        client: {
            firstName: string;
            lastName: string;
            contact?: { email?: string | null; phone?: string | null } | null;
        };
    };
};

// Keep shared lead identity consistent across detail routes.
export function SharedLeadHeader({ lead }: SharedLeadHeaderProps) {
    const clientName = `${lead.client.firstName} ${lead.client.lastName}`.trim();

    return (
        <header>
            <div>
                <Link href="/manage/leads/shared" className="mb-4 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                    <ChevronLeft className="h-4 w-4" /> Back to Shared Leads
                </Link>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h1 className="text-2xl font-semibold leading-none tracking-tight">{clientName}</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {[lead.client.contact?.email, lead.client.contact?.phone].filter(Boolean).join(' · ') || 'Shared lead'}
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Badge variant="outline">{lead.type}</Badge>
                        <Badge variant="outline" className="capitalize">{lead.priority.toLowerCase()}</Badge>
                    </div>
                </div>
            </div>
        </header>
    );
}
