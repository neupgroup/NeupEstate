import { prisma } from '@neup/core/database/prisma';
import { getCanvasListing, saveCanvasPayload, saveCanvasSection } from '@/services/listings/canvas';

const nonCanvasSections = ['documents', 'listing-copy'] as const;

// Authorize a staged listing and split a complete payload across its owning section services.
export async function saveStagedListingPayload(input: { slug: string; accountId: string; data: unknown }) {
  const listing = await getCanvasListing({ slug: input.slug, accountId: input.accountId });
  const context = { listingId: listing.id, accountId: input.accountId };
  const result: Record<string, unknown> = { ...(await saveCanvasPayload(context, input.data)) };
  if (input.data && typeof input.data === 'object' && !Array.isArray(input.data)) {
    const payload = input.data as Record<string, unknown>;
    const listingCopy = payload.listingCopy ?? payload['listing-copy'];
    if (listingCopy !== undefined) {
      result['listing-copy'] = await saveStagedListingSection({
        slug: input.slug,
        accountId: input.accountId,
        section: 'listing-copy',
        data: listingCopy,
      });
    }
    if (payload.documents !== undefined) {
      result.documents = await saveStagedListingSection({
        slug: input.slug,
        accountId: input.accountId,
        section: 'documents',
        data: payload.documents,
      });
    }
  }
  return { slug: input.slug, result };
}

// Authorize a staged listing and delegate each canvas section to its owning service.
export async function saveStagedListingSection(input: { slug: string; accountId: string; section: string; data: unknown }) {
  const listing = await getCanvasListing({ slug: input.slug, accountId: input.accountId });
  if (nonCanvasSections.includes(input.section as typeof nonCanvasSections[number])) {
    if (!input.data || typeof input.data !== 'object' || Array.isArray(input.data)) {
      throw Object.assign(new Error('Section data must be an object.'), {
        code: 'invalid_data',
        status: 400,
      });
    }

    const data = input.data as Record<string, unknown>;
    if (input.section === 'listing-copy') {
      if (data.title !== undefined && (typeof data.title !== 'string' || data.title.length > 255)) {
        throw Object.assign(new Error('Listing title must be text up to 255 characters.'), {
          code: 'invalid_title',
          status: 400,
        });
      }
      if (data.description !== undefined && typeof data.description !== 'string') {
        throw Object.assign(new Error('Listing description must be text.'), {
          code: 'invalid_description',
          status: 400,
        });
      }

      await prisma.listing.update({
        where: { id: listing.id },
        data: {
          ...(typeof data.title === 'string' ? { title: data.title } : {}),
          ...(typeof data.description === 'string' ? { description: data.description } : {}),
        },
      });
    } else {
      const current = await prisma.listing.findUnique({
        where: { id: listing.id },
        select: { details: true },
      });
      const details = current?.details && typeof current.details === 'object' && !Array.isArray(current.details)
        ? current.details as Record<string, unknown>
        : {};

      await prisma.listing.update({
        where: { id: listing.id },
        data: { details: { ...details, ...data } as never },
      });
    }
  } else {
    await saveCanvasSection({ listingId: listing.id, accountId: input.accountId }, input.section, input.data);
  }
  return { slug: input.slug, section: input.section };
}
