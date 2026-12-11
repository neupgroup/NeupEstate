import { notFound } from 'next/navigation';
import { DisplayBudget } from '@/components/display-preferences';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';
import { getLeadActivity } from '@/services/leads/activity/view';
import { SharedLeadHeader } from '../_components/shared-lead-header';
import { Link } from '@neup/components/ui/link';

type RequirementRecord = Record<string, unknown>;

// Convert stored JSON values into readable requirement text.
function getRequirementText(value: unknown): string | null {
    if (typeof value === 'string') return value.trim() || null;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (Array.isArray(value)) {
        const values = value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
        return values.length > 0 ? values.join(', ') : null;
    }
    return null;
}

// Show the saved property criteria attached to the shared lead.
export default async function SharedLeadRequirementsPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const { lead } = await getLeadActivity(id);

    if (!lead) notFound();

    const requirements = lead.requirements && typeof lead.requirements === 'object' && !Array.isArray(lead.requirements)
        ? lead.requirements as RequirementRecord
        : null;
    const hasBudget = requirements && (typeof requirements.minBudget === 'number' || typeof requirements.maxBudget === 'number');
    const requirementRows: Array<{ label: string; value: string | null; hasBudget?: boolean }> = requirements ? [
        { label: 'Budget', value: null, hasBudget: true },
        { label: 'Location', value: getRequirementText(requirements.location) },
        { label: 'Property type', value: getRequirementText(requirements.propertyType) },
        { label: 'Purpose', value: getRequirementText(requirements.purpose) },
        { label: 'Bedrooms', value: getRequirementText(requirements.minBedrooms) ? `${getRequirementText(requirements.minBedrooms)} or more` : null },
        { label: 'Bathrooms', value: getRequirementText(requirements.minBathrooms) ? `${getRequirementText(requirements.minBathrooms)} or more` : null },
        { label: 'Notes', value: getRequirementText(requirements.notes ?? requirements.requestRemarks) },
    ].filter((row) => row.hasBudget ? hasBudget : row.value) : [];

    return (
        <div className="space-y-6">
            <SharedLeadHeader lead={lead} />
            <section className="space-y-4" aria-labelledby="lead-requirements-heading">
                <div>
                    <h2 id="lead-requirements-heading" className="text-2xl font-semibold leading-none tracking-tight">Requirements</h2>
                    <p className="mt-1 text-sm text-muted-foreground">Property criteria saved for this lead.</p>
                </div>
                <Link href={`/manage/leads/shared/${lead.id}/requirements/new`} className="inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                    {requirementRows.length > 0 ? 'Update requirements' : 'Add requirements'}
                </Link>
                {requirementRows.length > 0 ? (
                    <CardGroup>
                        {requirementRows.map((row) => (
                            <CardGroupItem key={row.label} className="grid gap-1 sm:grid-cols-[180px_1fr] sm:items-center">
                                <span className="text-sm text-muted-foreground">{row.label}</span>
                                <span className="text-sm font-medium">
                                    {row.hasBudget && hasBudget
                                        ? <DisplayBudget minimum={typeof requirements?.minBudget === 'number' ? requirements.minBudget : undefined} maximum={typeof requirements?.maxBudget === 'number' ? requirements.maxBudget : undefined} />
                                        : row.value}
                                </span>
                            </CardGroupItem>
                        ))}
                    </CardGroup>
                ) : (
                    <p className="rounded-3xl bg-card p-4 text-sm text-muted-foreground">No property requirements have been added to this lead.</p>
                )}
            </section>
        </div>
    );
}
