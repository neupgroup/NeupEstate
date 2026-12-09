"use client";

import { z } from "zod";

const collectionAccessSchema = z.enum(["unlisted", "public", "private"]);
const collectionSummarySchema = z.object({
    id: z.string(),
    title: z.string(),
    access: collectionAccessSchema,
    createdOn: z.string(),
    updatedOn: z.string(),
    role: z.enum(["owner", "creator", "modifier"]),
    propertyCount: z.number(),
});
const listingSchema = z.object({
    id: z.string(),
    slug: z.string(),
    title: z.string(),
    location: z.string().nullable().optional(),
    media: z.unknown().optional(),
    priceListed: z.union([z.number(), z.string()]).nullable().optional(),
    priceCurrency: z.string().nullable().optional(),
});
const collectionDetailSchema = z.object({
    id: z.string(),
    title: z.string(),
    access: collectionAccessSchema,
    createdOn: z.string(),
    updatedOn: z.string(),
    properties: z.array(listingSchema),
});
const collectionIndexSchema = z.object({
    collections: z.array(collectionSummarySchema),
    listings: z.array(listingSchema),
});

export type CollectionAccess = z.infer<typeof collectionAccessSchema>;
export type CollectionSummary = z.infer<typeof collectionSummarySchema>;
export type CollectionListing = z.infer<typeof listingSchema>;
export type CollectionDetail = z.infer<typeof collectionDetailSchema>;

// Derive a readable route segment while retaining the stable collection identity.
export function getCollectionManagementSlug(title: string, id: string) {
    const titleSlug = title
        .normalize("NFKD")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "collection";
    return `${titleSlug}--${id}`;
}

const apiBasePath = process.env.NEXT_PUBLIC_APP_BASEPATH ?? "";
const collectionsPath = `${apiBasePath}/bridge/api.v1/listings/collections`;

// Validate collection API payloads before exposing them to the management UI.
async function requestCollectionApi<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
    const response = await fetch(path, {
        ...init,
        headers: { "Content-Type": "application/json", ...init?.headers },
    });
    const payload = await response.json().catch(() => null) as { success?: boolean; data?: unknown; error?: string } | null;
    if (!response.ok || !payload?.success) throw new Error(payload?.error ?? "Unable to load collections.");
    return schema.parse(payload.data);
}

// Validate success-only collection mutations that have no data payload.
async function requestCollectionAction(path: string, init: RequestInit) {
    const response = await fetch(path, {
        ...init,
        headers: { "Content-Type": "application/json", ...init.headers },
    });
    const payload = await response.json().catch(() => null) as { success?: boolean; error?: string } | null;
    if (!response.ok || !payload?.success) throw new Error(payload?.error ?? "Unable to update this collection.");
}

// Fetch collection summaries and active listings available for curation.
export async function loadCollectionsAndListings() {
    return requestCollectionApi(`${collectionsPath}?include=createdListings`, collectionIndexSchema, { cache: "no-store" });
}

// Fetch collection names and listing counts for the management index.
export async function loadCollections() {
    return requestCollectionApi(collectionsPath, z.array(collectionSummarySchema), { cache: "no-store" });
}

// Fetch one collection and its current listing membership.
export async function loadCollection(collectionId: string) {
    return requestCollectionApi(`${collectionsPath}/${encodeURIComponent(collectionId)}`, collectionDetailSchema, { cache: "no-store" });
}

// Create a listing collection with the selected visibility.
export async function createCollection(input: { title: string; access: CollectionAccess }) {
    return requestCollectionApi(`${collectionsPath}`, collectionDetailSchema.omit({ properties: true }).extend({ properties: z.array(listingSchema).optional() }), {
        method: "POST",
        body: JSON.stringify(input),
    });
}

// Update the title and visibility of a collection.
export async function updateCollection(collectionId: string, input: { title: string; access: CollectionAccess }) {
    return requestCollectionApi(`${collectionsPath}/${encodeURIComponent(collectionId)}`, collectionDetailSchema.omit({ properties: true }).extend({ properties: z.array(listingSchema).optional() }), {
        method: "PATCH",
        body: JSON.stringify(input),
    });
}

// Add a listing by its canonical slug--id identifier.
export async function addListingToCollection(collectionId: string, slug: string) {
    return requestCollectionAction(`${collectionsPath}/${encodeURIComponent(collectionId)}`, {
        method: "POST",
        body: JSON.stringify({ slug }),
    });
}

// Remove a listing by its canonical slug--id identifier.
export async function removeListingFromCollection(collectionId: string, slug: string) {
    const query = new URLSearchParams({ slug });
    return requestCollectionAction(`${collectionsPath}/${encodeURIComponent(collectionId)}?${query}`, {
        method: "DELETE",
    });
}
