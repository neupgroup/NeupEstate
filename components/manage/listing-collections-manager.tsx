"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FolderPlus, Globe2, Link2, LockKeyhole, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@neup/components/ui/button";
import { Input } from "@neup/components/ui/input";
import { Skeleton } from "@neup/components/ui/skeleton";
import { CardGroup, CardGroupItem } from "@/components/ui/card-group";
import {
    addListingToCollection,
    CollectionAccess,
    CollectionDetail,
    CollectionListing,
    CollectionSummary,
    createCollection,
    loadCollection,
    loadCollectionsAndListings,
    removeListingFromCollection,
    updateCollection,
} from "@/services/listings/collection-client";

const accessLabels: Record<CollectionAccess, string> = {
    public: "Public",
    unlisted: "Unlisted",
    private: "Private",
};

// Render and manage the signed-in account's curated listing collections.
export function ListingCollectionsManager({ initialCollectionId, showCollectionIndex = true, showCreateForm = false }: { initialCollectionId?: string; showCollectionIndex?: boolean; showCreateForm?: boolean }) {
    const [collections, setCollections] = useState<CollectionSummary[]>([]);
    const [availableListings, setAvailableListings] = useState<CollectionListing[]>([]);
    const [activeId, setActiveId] = useState<string | null>(null);
    const [activeCollection, setActiveCollection] = useState<CollectionDetail | null>(null);
    const [newTitle, setNewTitle] = useState("");
    const [newAccess, setNewAccess] = useState<CollectionAccess>("unlisted");
    const [editTitle, setEditTitle] = useState("");
    const [editAccess, setEditAccess] = useState<CollectionAccess>("unlisted");
    const [isLoading, setIsLoading] = useState(true);
    const [isWorking, setIsWorking] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const refreshIndex = useCallback(async () => {
        const result = await loadCollectionsAndListings();
        setCollections(result.collections);
        setAvailableListings(result.listings);
        return result.collections;
    }, []);

    useEffect(() => {
        let isMounted = true;
        loadCollectionsAndListings()
            .then((result) => {
                if (!isMounted) return;
                setCollections(result.collections);
                setAvailableListings(result.listings);
                setActiveId(initialCollectionId ?? result.collections[0]?.id ?? null);
            })
            .catch((loadError: unknown) => {
                if (isMounted) setError(errorMessage(loadError));
            })
            .finally(() => {
                if (isMounted) setIsLoading(false);
            });
        return () => { isMounted = false; };
    }, [initialCollectionId]);

    useEffect(() => {
        if (!activeId) {
            setActiveCollection(null);
            return;
        }
        let isMounted = true;
        loadCollection(activeId)
            .then((collection) => {
                if (!isMounted) return;
                setActiveCollection(collection);
                setEditTitle(collection.title);
                setEditAccess(collection.access);
            })
            .catch((loadError: unknown) => {
                if (isMounted) setError(errorMessage(loadError));
            });
        return () => { isMounted = false; };
    }, [activeId]);

    const availableToAdd = useMemo(() => {
        const included = new Set(activeCollection?.properties.map((listing) => listing.slug) ?? []);
        return availableListings.filter((listing) => !included.has(listing.slug));
    }, [activeCollection, availableListings]);

    async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const title = newTitle.trim();
        if (!title) return;
        setIsWorking(true);
        setError(null);
        setNotice(null);
        try {
            const created = await createCollection({ title, access: newAccess });
            const updatedCollections = await refreshIndex();
            setNewTitle("");
            setActiveId(created.id);
            if (!updatedCollections.some((collection) => collection.id === created.id)) {
                setCollections((current) => [
                    { ...created, role: "creator", propertyCount: 0 },
                    ...current,
                ]);
            }
            setNotice("Collection created.");
        } catch (createError) {
            setError(errorMessage(createError));
        } finally {
            setIsWorking(false);
        }
    }

    async function handleSave(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!activeId || !editTitle.trim()) return;
        setIsWorking(true);
        setError(null);
        setNotice(null);
        try {
            await updateCollection(activeId, { title: editTitle.trim(), access: editAccess });
            await refreshIndex();
            const updated = await loadCollection(activeId);
            setActiveCollection(updated);
            setNotice("Collection updated.");
        } catch (saveError) {
            setError(errorMessage(saveError));
        } finally {
            setIsWorking(false);
        }
    }

    async function handleAdd(listing: CollectionListing) {
        if (!activeId) return;
        setIsWorking(true);
        setError(null);
        try {
            await addListingToCollection(activeId, listing.slug);
            setActiveCollection(await loadCollection(activeId));
            await refreshIndex();
        } catch (addError) {
            setError(errorMessage(addError));
        } finally {
            setIsWorking(false);
        }
    }

    async function handleRemove(listing: CollectionListing) {
        if (!activeId) return;
        setIsWorking(true);
        setError(null);
        try {
            await removeListingFromCollection(activeId, listing.slug);
            setActiveCollection(await loadCollection(activeId));
            await refreshIndex();
        } catch (removeError) {
            setError(errorMessage(removeError));
        } finally {
            setIsWorking(false);
        }
    }

    if (isLoading || (activeId && !activeCollection && !error)) {
        return (
            <div className="space-y-6">
                {showCollectionIndex && (
                    <div className="grid gap-6 xl:grid-cols-[minmax(240px,0.8fr)_minmax(0,2fr)]">
                        <CardGroup>{[0, 1, 2].map((item) => <CardGroupItem key={item} className="flex items-center gap-3"><Skeleton className="h-10 w-10 rounded-xl" /><Skeleton className="h-4 w-40" /></CardGroupItem>)}</CardGroup>
                        <CollectionDetailSkeleton />
                    </div>
                )}
                {!showCollectionIndex && <CollectionDetailSkeleton />}
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {error && <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
            {notice && <p role="status" className="rounded-xl bg-primary/10 px-4 py-3 text-sm">{notice}</p>}

            {showCreateForm && <section className="space-y-3">
                <h3 className="text-base font-semibold">Create a collection</h3>
                <CardGroup>
                    <CardGroupItem>
                        <form onSubmit={handleCreate} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                            <label className="flex-1 space-y-2 text-sm font-medium">
                                Collection name
                                <Input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} maxLength={120} placeholder="e.g. Homes near the city" required />
                            </label>
                            <label className="space-y-2 text-sm font-medium">
                                Visibility
                                <AccessSelect value={newAccess} onChange={setNewAccess} />
                            </label>
                            <Button htmlType="submit" type="solid" disabled={isWorking || !newTitle.trim()}>
                                <FolderPlus className="mr-2 h-4 w-4" /> Create collection
                            </Button>
                        </form>
                    </CardGroupItem>
                </CardGroup>
            </section>}

            <div className={`grid gap-6 ${showCollectionIndex ? "xl:grid-cols-[minmax(240px,0.8fr)_minmax(0,2fr)]" : "grid-cols-1"}`}>
                {showCollectionIndex && (
                <section className="space-y-3">
                    <div className="flex items-center justify-between">
                        <h3 className="text-base font-semibold">Your collections</h3>
                        <span className="text-sm text-muted-foreground">{collections.length}</span>
                    </div>
                    {collections.length ? (
                        <CardGroup>
                            {collections.map((collection) => (
                                <CardGroupItem key={collection.id} className="p-0">
                                    <button
                                        type="button"
                                        onClick={() => { setActiveId(collection.id); setError(null); setNotice(null); }}
                                        aria-pressed={activeId === collection.id}
                                        className={`flex w-full items-center justify-between gap-3 rounded-[inherit] px-4 py-3 text-left transition-colors hover:bg-muted/20 ${activeId === collection.id ? "bg-muted/30" : ""}`}
                                    >
                                        <span className="min-w-0">
                                            <span className="block truncate text-sm font-semibold">{collection.title}</span>
                                            <span className="mt-1 block text-xs text-muted-foreground">{collection.propertyCount} listings · {accessLabels[collection.access]}</span>
                                        </span>
                                        <AccessIcon access={collection.access} />
                                    </button>
                                </CardGroupItem>
                            ))}
                        </CardGroup>
                    ) : (
                        <CardGroup><CardGroupItem><p className="text-sm text-muted-foreground">No collections yet. Create one to start curating listings.</p></CardGroupItem></CardGroup>
                    )}
                </section>
                )}

                <section className="space-y-5">
                    {activeCollection ? (
                        <>
                            <CardGroup>
                                <CardGroupItem>
                                    <form onSubmit={handleSave} className="space-y-4">
                                        <div>
                                            <h3 className="text-base font-semibold">Collection details</h3>
                                            <p className="mt-1 text-sm text-muted-foreground">Update the collection name and who can see it.</p>
                                        </div>
                                        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                                            <label className="flex-1 space-y-2 text-sm font-medium">
                                                Name
                                                <Input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} maxLength={120} required />
                                            </label>
                                            <label className="space-y-2 text-sm font-medium">
                                                Visibility
                                                <AccessSelect value={editAccess} onChange={setEditAccess} />
                                            </label>
                                            <Button htmlType="submit" type="outlined" disabled={isWorking || !editTitle.trim()}>
                                                <Save className="mr-2 h-4 w-4" /> Save
                                            </Button>
                                        </div>
                                    </form>
                                </CardGroupItem>
                            </CardGroup>

                            <section className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-base font-semibold">Included listings</h3>
                                    <span className="text-sm text-muted-foreground">{activeCollection.properties.length}</span>
                                </div>
                                {activeCollection.properties.length ? (
                                    <CardGroup>
                                        {activeCollection.properties.map((listing) => (
                                            <ListingRow key={listing.slug} listing={listing} actionLabel="Remove" onAction={() => handleRemove(listing)} disabled={isWorking} />
                                        ))}
                                    </CardGroup>
                                ) : (
                                    <CardGroup><CardGroupItem><p className="text-sm text-muted-foreground">This collection is empty. Add one of your active listings below.</p></CardGroupItem></CardGroup>
                                )}
                            </section>

                            <section className="space-y-3">
                                <h3 className="text-base font-semibold">Add your active listings</h3>
                                {availableToAdd.length ? (
                                    <CardGroup>
                                        {availableToAdd.map((listing) => (
                                            <ListingRow key={listing.slug} listing={listing} actionLabel="Add" onAction={() => handleAdd(listing)} disabled={isWorking} />
                                        ))}
                                    </CardGroup>
                                ) : (
                                    <CardGroup><CardGroupItem><p className="text-sm text-muted-foreground">There are no other active listings available to add.</p></CardGroupItem></CardGroup>
                                )}
                            </section>
                        </>
                    ) : (
                        <CardGroup><CardGroupItem><p className="text-sm text-muted-foreground">Select a collection to manage its listings and visibility.</p></CardGroupItem></CardGroup>
                    )}
                </section>
            </div>
        </div>
    );
}

// Render a listing row and its add or remove action.
function ListingRow({ listing, actionLabel, onAction, disabled }: { listing: CollectionListing; actionLabel: string; onAction: () => void; disabled: boolean }) {
    return (
        <CardGroupItem className="flex items-center justify-between gap-4">
            <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{listing.title || "Untitled listing"}</p>
                {listing.location && <p className="mt-1 truncate text-xs text-muted-foreground">{listing.location}</p>}
            </div>
            <Button htmlType="button" type={actionLabel === "Remove" ? "outlined" : "tinted"} size="sm" disabled={disabled} onClick={onAction}>
                {actionLabel === "Remove" ? <Trash2 className="mr-2 h-4 w-4" /> : <Plus className="mr-2 h-4 w-4" />}
                {actionLabel}
            </Button>
        </CardGroupItem>
    );
}

// Preserve the details page structure while the selected collection is loading.
function CollectionDetailSkeleton() {
    return (
        <div className="space-y-5">
            <CardGroup>
                <CardGroupItem className="space-y-4">
                    <div className="space-y-2"><Skeleton className="h-5 w-40" /><Skeleton className="h-4 w-64" /></div>
                    <div className="flex flex-col gap-3 sm:flex-row"><Skeleton className="h-10 flex-1" /><Skeleton className="h-10 w-32" /><Skeleton className="h-10 w-24" /></div>
                </CardGroupItem>
            </CardGroup>
            <CardGroup>{[0, 1].map((item) => <CardGroupItem key={item} className="flex items-center justify-between"><div className="space-y-2"><Skeleton className="h-4 w-48" /><Skeleton className="h-3 w-32" /></div><Skeleton className="h-9 w-24" /></CardGroupItem>)}</CardGroup>
        </div>
    );
}

// Select one of the supported collection visibility modes.
function AccessSelect({ value, onChange }: { value: CollectionAccess; onChange: (value: CollectionAccess) => void }) {
    return (
        <select
            value={value}
            onChange={(event) => onChange(event.target.value as CollectionAccess)}
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
        >
            <option value="unlisted">Unlisted</option>
            <option value="public">Public</option>
            <option value="private">Private</option>
        </select>
    );
}

// Display a compact icon that communicates the collection's visibility.
function AccessIcon({ access }: { access: CollectionAccess }) {
    const Icon = access === "public" ? Globe2 : access === "private" ? LockKeyhole : Link2;
    return <Icon aria-label={accessLabels[access]} className="h-4 w-4 shrink-0 text-muted-foreground" />;
}

// Convert API and network failures into a readable collection page message.
function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : "Unable to complete this collection action.";
}
