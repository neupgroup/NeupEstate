import { prisma } from '@neup/core/database/prisma';

export type ListingLocationResponse = {
  id: string;
  type: string;
  title: string;
  parent: { id: string; type: string; title: string } | null;
};

// Convert a stored location hierarchy record into the public listing response shape.
function toListingLocationResponse(location: { id: string; title: string; type: string; parent: { id: string; title: string; type: string } | null }): ListingLocationResponse {
  return {
    id: location.id,
    type: getPublicLocationType(location.type, location.parent?.type) ?? location.type,
    title: location.title,
    parent: location.parent ? {
      id: location.parent.id,
      type: getPublicLocationType(location.parent.type) ?? location.parent.type,
      title: location.parent.title,
    } : null,
  };
}

// Map stored administrative types to the location API vocabulary.
function getPublicLocationType(type: string, parentType?: string | null): string | null {
  if (type === 'area') return parentType === 'province' ? 'district' : 'area';
  if (type === 'municipality' || type === 'ruralMunicipality') return 'municipality';
  if (type === 'subMetropolitanCity' || type === 'metropolitanCity') return 'city';
  return null;
}

// Resolve active location records by ID; missing or inactive records are omitted.
export async function getListingLocationsById(locationIds: Array<string | null | undefined>): Promise<Map<string, ListingLocationResponse>> {
  const ids = [...new Set(locationIds.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  if (!ids.length) return new Map();

  const locations = await prisma.location.findMany({
    where: { id: { in: ids }, status: 'active' },
    select: {
      id: true,
      title: true,
      type: true,
      parent: { select: { id: true, title: true, type: true } },
    },
  });
  return new Map(locations.map((location) => [location.id, toListingLocationResponse(location)]));
}
