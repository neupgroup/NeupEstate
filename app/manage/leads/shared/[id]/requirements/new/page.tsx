import { notFound } from 'next/navigation';
import { Link } from '@neup/components/ui/link';
import { getLeadActivity } from '@/services/leads/activity/view';
import { LeadRequirementsForm } from '@/components/manage/lead-requirements-form';
import { SharedLeadHeader } from '../../_components/shared-lead-header';

type LeadRequirementValues = {
    minBudget?: number;
    maxBudget?: number;
    location?: string;
    propertyType?: string[];
    purpose?: string;
    minBedrooms?: number;
    minBathrooms?: number;
    notes?: string;
};

// Render the create or edit form for one shared lead's property requirements.
export default async function NewSharedLeadRequirementsPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const { lead } = await getLeadActivity(id);

    if (!lead) notFound();

    const initialRequirements = lead.requirements && typeof lead.requirements === 'object' && !Array.isArray(lead.requirements)
        ? lead.requirements as LeadRequirementValues
        : undefined;

    return (
        <div className="space-y-6">
            <SharedLeadHeader lead={lead} />
            <section className="space-y-4" aria-labelledby="requirements-form-heading">
                <div>
                    <h2 id="requirements-form-heading" className="text-2xl font-semibold leading-none tracking-tight">
                        {initialRequirements ? 'Update Requirements' : 'Add Requirements'}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">Set the property criteria for this lead.</p>
                </div>
                <LeadRequirementsForm leadId={lead.id} initialRequirements={initialRequirements} />
                <Link href={`/manage/leads/shared/${lead.id}/requirements`} className="inline-flex text-sm text-muted-foreground hover:text-foreground">
                    Cancel
                </Link>
            </section>
        </div>
    );
}
