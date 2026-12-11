import { notFound } from 'next/navigation';
import { ListingCard } from '@/components/property-card';
import { SharedLeadHeader } from '../_components/shared-lead-header';
import { getLeadActivity } from '@/services/leads/activity/view';
import { getRecommendedLeadProperties } from '@/services/leads/shared/recommended-properties';

// Show active listings matched against this shared lead's property criteria.
export default async function SharedLeadRecommendationsPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const { lead } = await getLeadActivity(id);

    if (!lead) notFound();

    const listings = await getRecommendedLeadProperties(lead.requirements);

    return (
        <div className="space-y-6">
            <SharedLeadHeader lead={lead} />
            <section className="space-y-4" aria-labelledby="recommended-listings-heading">
                <div>
                    <h2 id="recommended-listings-heading" className="text-2xl font-semibold leading-none tracking-tight">Recommended Listings</h2>
                    <p className="mt-1 text-sm text-muted-foreground">Active listings that match this lead’s property requirements.</p>
                </div>
                {listings === null ? (
                    <p className="rounded-3xl bg-card p-4 text-sm text-muted-foreground">Add property details to this lead’s requirements to see recommended listings.</p>
                ) : listings.length > 0 ? (
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
                        {listings.map((listing) => <ListingCard key={listing.id} property={listing} />)}
                    </div>
                ) : (
                    <p className="rounded-3xl bg-card p-4 text-sm text-muted-foreground">No active listings match the saved requirements yet.</p>
                )}
            </section>
        </div>
    );
}
