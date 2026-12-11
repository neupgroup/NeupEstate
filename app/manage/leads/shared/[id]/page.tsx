import { notFound } from 'next/navigation';
import { getLeadActivity } from '@/services/leads/activity/view';
import { getListings } from '@/services/listings/list';
import { ActivityList } from '@/components/manage/activity-list';
import { ListingCard } from '@/components/property-card';
import { getRecommendedLeadProperties } from '@/services/leads/shared/recommended-properties';
import { SharedLeadHeader } from './_components/shared-lead-header';
import { LeadRequirementsSummary } from './_components/lead-requirements-summary';
import { CardGroup, CardGroupItem } from '@/components/ui/card-group';
import { Link } from '@neup/components/ui/link';
import { ChevronRight } from 'lucide-react';

// Show requirement, activity, and recommendation previews for one shared lead.
export default async function SharedLeadPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const [{ lead, activities }, listings] = await Promise.all([
        getLeadActivity(id),
        getListings({ includeInactive: true }),
    ]);

    if (!lead) notFound();

    const recommendedProperties = await getRecommendedLeadProperties(lead.requirements);
    const serializedActivities = activities.map((activity) => ({
        ...activity,
        activityOn: activity.activityOn.toISOString(),
    }));
    const serializedListings = listings.map((property) => ({
        id: property.id,
        title: property.title,
        location: property.location || null,
    }));

    return (
        <div className="space-y-6">
            <SharedLeadHeader lead={lead} />

            <LeadRequirementsSummary leadId={lead.id} requirements={lead.requirements} />

            <ActivityList
                activities={serializedActivities as any}
                leadId={lead.id}
                listings={serializedListings}
                viewMoreHref={`/manage/leads/shared/${lead.id}/activity`}
            />

            <section className="space-y-4" aria-labelledby="recommended-properties-heading">
                <div>
                    <h3 id="recommended-properties-heading" className="text-2xl font-semibold leading-none tracking-tight">Recommended Listings</h3>
                    <p className="mt-1 text-sm text-muted-foreground">Active listings that match this lead’s property requirements.</p>
                </div>
                {recommendedProperties === null ? (
                    <p className="rounded-lg bg-card p-4 text-sm text-muted-foreground">Add property details to this lead’s requirements to see recommended listings.</p>
                ) : recommendedProperties.length > 0 ? (
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
                        {recommendedProperties.map((property) => <ListingCard key={property.id} property={property} />)}
                    </div>
                ) : (
                    <p className="rounded-lg bg-card p-4 text-sm text-muted-foreground">No active listings match the saved requirements yet.</p>
                )}
                <CardGroup>
                    <CardGroupItem className="overflow-hidden p-0">
                        <Link href={`/manage/leads/shared/${lead.id}/recommendations`} className="group flex items-center justify-between gap-3 px-4 py-4 text-sm font-semibold hover:bg-muted/40">
                            <span>View more recommendations</span>
                            <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                        </Link>
                    </CardGroupItem>
                </CardGroup>
            </section>
        </div>
    );
}
