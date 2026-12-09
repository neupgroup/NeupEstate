import { requirePagePermission } from "@/services/permissions";
import { PERMISSIONS } from "@/services/permission-names";
import { ListingCollectionsIndex } from "@/components/manage/listing-collections-index";

// List collection names and listing counts for the signed-in account.
export default async function CollectionsPage() {
    await requirePagePermission(PERMISSIONS.manage.propertyCollectionSelfView);
    return (
        <div className="space-y-6">
            <header>
                <h2 className="text-2xl font-semibold leading-none tracking-tight">Listing Collections</h2>
                <p className="mt-1 text-sm text-muted-foreground">Manage and curate collections of listings.</p>
            </header>
            <ListingCollectionsIndex />
        </div>
    );
}
