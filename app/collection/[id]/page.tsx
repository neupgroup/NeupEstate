import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FolderOpen } from "lucide-react";
import { getPublicListingCollectionById } from "@/services/listings/collections";

// Render a public collection and its currently active listings.
export default async function PublicCollectionPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const collection = await getPublicListingCollectionById(id);
    if (!collection) notFound();
    const collectionsHref = collection.accountNeupId ? `/@${encodeURIComponent(collection.accountNeupId)}/collections` : "/";

    return (
        <main className="min-h-screen bg-muted/20">
            <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
                <Link href={collectionsHref} className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                    <ArrowLeft className="h-4 w-4" /> Collections
                </Link>
                <header className="mb-8 rounded-3xl bg-card p-6 shadow-sm sm:p-8">
                    <p className="flex items-center gap-2 text-sm text-muted-foreground"><FolderOpen className="h-4 w-4" /> Listing collection</p>
                    <h1 className="mt-3 text-3xl font-semibold tracking-tight">{collection.title}</h1>
                    <p className="mt-2 text-sm text-muted-foreground">{collection.properties.length} {collection.properties.length === 1 ? "property" : "properties"}</p>
                </header>

                {collection.properties.length ? (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {collection.properties.map((listing) => (
                            <Link key={listing.slug} href={`/listings/${encodeURIComponent(listing.slug)}`} className="rounded-2xl bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
                                <h2 className="font-semibold">{listing.title || "Property listing"}</h2>
                                {listing.location && <p className="mt-2 text-sm text-muted-foreground">{listing.location}</p>}
                            </Link>
                        ))}
                    </div>
                ) : (
                    <div className="rounded-2xl bg-card p-8 text-center text-sm text-muted-foreground shadow-sm">This collection has no active properties yet.</div>
                )}
            </div>
        </main>
    );
}
