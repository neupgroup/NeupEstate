'use server';

import { prisma } from '@neup/core/database/prisma';
import { parseListingSlugId } from '@/services/listings/slug';

export type ListingMedia = { type: string; url: string; alt: string; meta?: unknown };
type ListingMediaResult = { success: true; result: { media: ListingMedia[] } } | {
  success: false;
  error: { code: string; description: string };
};

// Resolve a listing from its public slug and load its ordered media records.
async function findListingMedia(slug: string) {
  const parsedSlug = parseListingSlugId(slug);
  if (!parsedSlug) return null;
  const listing = await prisma.listing.findFirst({
    where: { id: parsedSlug.id, slug: parsedSlug.slug },
    select: { id: true, media: true },
  });
  if (listing || parsedSlug.slug !== '') return listing;
  return prisma.listing.findFirst({ where: { id: parsedSlug.id, slug: null }, select: { id: true, media: true } });
}

// Normalize legacy string media and current media objects into a stable ordered array.
function normalizeMedia(value: unknown): ListingMedia[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): ListingMedia[] => {
    if (typeof item === 'string' && item.trim()) return [{ type: 'image', url: item.trim(), alt: '' }];
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const record = item as Record<string, unknown>;
    if (typeof record.url !== 'string' || !record.url.trim()) return [];
    return [{
      type: typeof record.type === 'string' && record.type.trim() ? record.type.trim() : 'image',
      url: record.url.trim(),
      alt: typeof record.alt === 'string' ? record.alt : '',
      ...(record.meta !== undefined ? { meta: record.meta } : {}),
    }];
  });
}

// Replace media for trusted listing persistence operations that already resolved the listing row.
export async function replaceListingMediaById(listingId: string, images: unknown): Promise<void> {
  const media = typeof images === 'string'
    ? images.split(',').map((url) => url.trim()).filter(Boolean).map((url) => ({ type: 'image', url, alt: '' }))
    : Array.isArray(images)
      ? images.flatMap((image): ListingMedia[] => typeof image === 'string' && image.trim()
        ? [{ type: 'image', url: image.trim(), alt: '' }]
        : normalizeMedia([image]))
      : [];
  await prisma.listing.update({ where: { id: listingId }, data: { media } });
}

// Save an ordered media array and return its current ordering.
async function saveMedia(listingId: string, media: ListingMedia[]): Promise<ListingMediaResult> {
  const updated = await prisma.listing.update({ where: { id: listingId }, data: { media: media as unknown as import('@/prisma/client').Prisma.InputJsonValue }, select: { media: true } });
  return { success: true, result: { media: normalizeMedia(updated.media) } };
}

// Return all listing media in display order.
export async function getMedia(slug: string): Promise<ListingMediaResult> {
  const listing = await findListingMedia(slug);
  if (!listing) return mediaError('listing_not_found', 'Listing was not found.');
  return { success: true, result: { media: normalizeMedia(listing.media) } };
}

// Return the first media item, or null when no cover image is set.
export async function getCoverImage(slug: string): Promise<{ success: true; result: { coverImage: ListingMedia | null } } | Extract<ListingMediaResult, { success: false }>> {
  const result = await getMedia(slug);
  if (!result.success) return result;
  return { success: true, result: { coverImage: result.result.media[0] ?? null } };
}

// Accept one uploaded image URL and append it to the listing media. Binary uploads must be performed by the app's storage provider.
export async function uploadMedia(slug: string, uploadedUrl: string, alt = ''): Promise<ListingMediaResult> {
  if (!isAllowedMediaUrl(uploadedUrl)) return mediaError('invalid_media_url', 'Provide a valid image URL from an approved media host.');
  const listing = await findListingMedia(slug);
  if (!listing) return mediaError('listing_not_found', 'Listing was not found.');
  const media = normalizeMedia(listing.media);
  media.push({ type: 'image', url: uploadedUrl.trim(), alt });
  return saveMedia(listing.id, media);
}

// Append one or more uploaded image URLs while preserving their input order.
export async function addMedia(slug: string, items: Array<string | ListingMedia>): Promise<ListingMediaResult> {
  const additions = normalizeMedia(items);
  if (additions.length !== items.length || additions.some((item) => !isAllowedMediaUrl(item.url))) {
    return mediaError('invalid_media', 'Every media item must have a valid image URL from an approved media host.');
  }
  const listing = await findListingMedia(slug);
  if (!listing) return mediaError('listing_not_found', 'Listing was not found.');
  return saveMedia(listing.id, [...normalizeMedia(listing.media), ...additions]);
}

// Remove a media item by its current zero-based display index.
export async function removeMedia(slug: string, index: number): Promise<ListingMediaResult> {
  if (!Number.isInteger(index) || index < 0) return mediaError('invalid_media_index', 'Media index must be a non-negative integer.');
  const listing = await findListingMedia(slug);
  if (!listing) return mediaError('listing_not_found', 'Listing was not found.');
  const media = normalizeMedia(listing.media);
  if (index >= media.length) return mediaError('media_not_found', 'No media item exists at that index.');
  media.splice(index, 1);
  return saveMedia(listing.id, media);
}

// Replace the complete media order using unique zero-based indexes that cover every existing item.
export async function updateMedia(slug: string, order: number[]): Promise<ListingMediaResult> {
  const listing = await findListingMedia(slug);
  if (!listing) return mediaError('listing_not_found', 'Listing was not found.');
  const current = normalizeMedia(listing.media);
  if (order.length !== current.length || order.some((index) => !Number.isInteger(index) || index < 0 || index >= current.length) || new Set(order).size !== current.length) {
    return mediaError('invalid_media_order', 'Order must contain each current media index exactly once.');
  }
  return saveMedia(listing.id, order.map((index) => current[index]));
}

// Validate image URLs against the approved media hosts used by listing creation.
function isAllowedMediaUrl(value: string): boolean {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && (host === 'lalpurjanepal.com.np' || host === 'neupgroup.com' || host.endsWith('.neupgroup.com'));
  } catch {
    return false;
  }
}

// Create a consistent service error result.
function mediaError(code: string, description: string): Extract<ListingMediaResult, { success: false }> {
  return { success: false, error: { code, description } };
}
