import { notFound } from 'next/navigation';
import { ActivityList } from '@/components/manage/activity-list';
import { getLeadActivity } from '@/services/leads/activity/view';
import { getListings } from '@/services/listings/list';
import { SharedLeadHeader } from '../_components/shared-lead-header';

// Show the timeline and activity composer for one shared lead.
export default async function SharedLeadActivityPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const [{ lead, activities }, listings] = await Promise.all([
        getLeadActivity(id),
        getListings({ includeInactive: true }),
    ]);

    if (!lead) notFound();

    const serializedActivities = activities.map((activity) => ({
        ...activity,
        activityOn: activity.activityOn.toISOString(),
    }));
    const serializedListings = listings.map((listing) => ({
        id: listing.id,
        title: listing.title,
        location: listing.location || null,
    }));

    return (
        <div className="space-y-6">
            <SharedLeadHeader lead={lead} />
            <ActivityList activities={serializedActivities} leadId={lead.id} listings={serializedListings} />
        </div>
    );
}
