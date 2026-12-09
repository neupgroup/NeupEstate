"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FolderOpen, Plus } from "lucide-react";
import { Button } from "@neup/components/ui/button";
import { Input } from "@neup/components/ui/input";
import { Skeleton } from "@neup/components/ui/skeleton";
import { CardGroup, CardGroupItem } from "@/components/ui/card-group";
import { CollectionSummary, createCollection, loadCollections } from "@/services/listings/collection-client";
import { getCollectionManagementSlug } from "@/services/listings/collection-client";

// Show only collection names and listing counts, linking each row to its detail page.
export function ListingCollectionsIndex() {
    const router = useRouter();
    const [collections, setCollections] = useState<CollectionSummary[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isCreating, setIsCreating] = useState(false);
    const [title, setTitle] = useState("");
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let isMounted = true;
        loadCollections()
            .then((result) => { if (isMounted) setCollections(result); })
            .catch((loadError: unknown) => { if (isMounted) setError(messageFor(loadError)); })
            .finally(() => { if (isMounted) setIsLoading(false); });
        return () => { isMounted = false; };
    }, []);

    async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!title.trim()) return;
        setError(null);
        setIsCreating(true);
        try {
            const collection = await createCollection({ title: title.trim(), access: "unlisted" });
            router.push(`/manage/collections/${getCollectionManagementSlug(title, collection.id)}`);
        } catch (createError) {
            setError(messageFor(createError));
            setIsCreating(false);
        }
    }

    return (
        <div className="space-y-4">
            {isCreating && (
                <CardGroup>
                    <CardGroupItem>
                        <form onSubmit={handleCreate} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                            <label className="flex-1 space-y-2 text-sm font-medium">
                                Collection name
                                <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="e.g. Homes near the city" required autoFocus />
                            </label>
                            <Button htmlType="submit" type="solid" disabled={!title.trim()}>Create collection</Button>
                        </form>
                    </CardGroupItem>
                </CardGroup>
            )}

            {error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
            {isLoading ? (
                <CardGroup>
                    <CardGroupItem className="flex items-center gap-4">
                        <Skeleton className="h-14 w-14 rounded-xl" />
                        <div className="flex-1 space-y-2"><Skeleton className="h-4 w-36" /><Skeleton className="h-3 w-56" /></div>
                    </CardGroupItem>
                    {[0, 1, 2].map((item) => (
                        <CardGroupItem key={item} className="flex items-center justify-between gap-4">
                            <div className="flex flex-1 items-center gap-3"><Skeleton className="h-10 w-10 rounded-xl" /><Skeleton className="h-4 w-48" /></div>
                            <Skeleton className="h-4 w-24" />
                        </CardGroupItem>
                    ))}
                </CardGroup>
            ) : (
                <CardGroup>
                    <CardGroupItem className="overflow-hidden p-0">
                        <button
                            type="button"
                            onClick={() => { setIsCreating((current) => !current); setError(null); }}
                            aria-expanded={isCreating}
                            className="group flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-muted/20"
                        >
                            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-border bg-background transition-colors group-hover:border-primary">
                                <Plus className="h-6 w-6 text-muted-foreground transition-colors group-hover:text-primary" />
                            </span>
                            <span className="min-w-0 flex-1 space-y-1">
                                <span className="block text-sm font-semibold leading-snug transition-colors group-hover:text-primary">New collection</span>
                                <span className="block text-xs text-muted-foreground">Create a collection to curate listings</span>
                            </span>
                        </button>
                    </CardGroupItem>
                    {collections.map((collection) => (
                        <CardGroupItem key={collection.id} className="p-0">
                            <Link
                                href={`/manage/collections/${getCollectionManagementSlug(collection.title, collection.id)}`}
                                className="flex items-center justify-between gap-4 rounded-[inherit] px-4 py-4 transition-colors hover:bg-muted/20"
                            >
                                <span className="flex min-w-0 items-center gap-3">
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted/50">
                                        <FolderOpen className="h-5 w-5 text-muted-foreground" />
                                    </span>
                                    <span className="truncate text-sm font-semibold">{collection.title}</span>
                                </span>
                                <span className="shrink-0 text-sm text-muted-foreground">
                                    {collection.propertyCount} {collection.propertyCount === 1 ? "property" : "properties"}
                                </span>
                            </Link>
                        </CardGroupItem>
                    ))}
                    {!collections.length && <CardGroupItem><p className="text-sm text-muted-foreground">No collections yet. Create one to start curating listings.</p></CardGroupItem>}
                </CardGroup>
            )}
        </div>
    );
}

// Convert collection API errors into a readable page message.
function messageFor(error: unknown) {
    return error instanceof Error ? error.message : "Unable to load collections.";
}
