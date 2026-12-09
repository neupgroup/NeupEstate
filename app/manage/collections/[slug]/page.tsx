import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@neup/components/ui/button";
import { ListingCollectionsManager } from "@/components/manage/listing-collections-manager";
import { requirePagePermission } from "@/services/permissions";
import { PERMISSIONS } from "@/services/permission-names";

// Resolve a collection route segment from either UUID or readable-slug--UUID form.
function resolveCollectionId(routeSlug: string) {
    const match = routeSlug.match(/(?:^|--)(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))$/i);
    return match?.[1] ?? null;
}

// Show collection details and allow the owner to curate its listing membership.
export default async function ManageCollectionDetailPage({ params }: { params: Promise<{ slug: string }> }) {
    await requirePagePermission(PERMISSIONS.manage.propertyCollectionSelfView);
    const { slug } = await params;
    const collectionId = resolveCollectionId(decodeURIComponent(slug));
    if (!collectionId) notFound();

    return (
        <div className="space-y-6">
            <div>
                <Button asChild type="ghost" size="sm" className="mb-3 -ml-2">
                    <Link href="/manage/collections"><ArrowLeft className="mr-2 h-4 w-4" />Collections</Link>
                </Button>
                <h2 className="text-2xl font-semibold leading-none tracking-tight">Collection</h2>
            </div>
            <ListingCollectionsManager initialCollectionId={collectionId} showCollectionIndex={false} />
        </div>
    );
}
