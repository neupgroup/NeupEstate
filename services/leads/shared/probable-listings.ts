import { prisma } from '@neup/core/database/prisma';

export type ProbableLeadFilters = {
  leadType?: string;
  priority?: string;
};

type Requirement = {
  propertyType?: string[];
  purpose?: string;
  minBudget?: number;
  maxBudget?: number;
  minBedrooms?: number;
  minBathrooms?: number;
  location?: string;
};

function readRequirement(value: unknown): Requirement | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  return {
    propertyType: Array.isArray(data.propertyType) ? data.propertyType.filter((item): item is string => typeof item === 'string') : [],
    purpose: typeof data.purpose === 'string' ? data.purpose : undefined,
    minBudget: typeof data.minBudget === 'number' ? data.minBudget : undefined,
    maxBudget: typeof data.maxBudget === 'number' ? data.maxBudget : undefined,
    minBedrooms: typeof data.minBedrooms === 'number' ? data.minBedrooms : undefined,
    minBathrooms: typeof data.minBathrooms === 'number' ? data.minBathrooms : undefined,
    location: typeof data.location === 'string' ? data.location : undefined,
  };
}

function matchesListing(requirement: Requirement, listing: { category?: string | null; purpose?: string | null; priceListed?: number | null; location?: string | null; bedrooms?: number | null; bathrooms?: number | null }, filters: ProbableLeadFilters) {
  if (requirement.propertyType?.length && listing.category && !requirement.propertyType.some((type) => type.toLowerCase() === listing.category?.toLowerCase())) return false;
  if (requirement.purpose && listing.purpose && requirement.purpose.toLowerCase() !== listing.purpose.toLowerCase()) return false;
  if (requirement.minBudget != null && listing.priceListed != null && listing.priceListed < requirement.minBudget) return false;
  if (requirement.maxBudget != null && listing.priceListed != null && listing.priceListed > requirement.maxBudget) return false;
  if (requirement.location && listing.location && !listing.location.toLowerCase().includes(requirement.location.toLowerCase())) return false;
  if (requirement.minBedrooms != null && listing.bedrooms != null && listing.bedrooms < requirement.minBedrooms) return false;
  if (requirement.minBathrooms != null && listing.bathrooms != null && listing.bathrooms < requirement.minBathrooms) return false;
  return true;
}

// Find shared leads whose saved requirements are compatible with this listing and requested filters.
export async function getProbableLeads(listingId: string, filters: ProbableLeadFilters = {}) {
  const [listing, leads] = await Promise.all([
    prisma.listing.findUnique({ where: { id: listingId }, select: { id: true, type: true, purpose: true, priceListed: true, details: true } }),
    prisma.leadsAssigned.findMany({
      where: { type: { in: ['BUYER', 'TENANT'] } },
      include: { baseLead: { select: { firstName: true, lastName: true, contact: true } } },
      orderBy: { updatedAt: 'desc' },
    }),
  ]);
  if (!listing) return null;
  const details = listing.details && typeof listing.details === 'object' && !Array.isArray(listing.details) ? listing.details as Record<string, unknown> : {};
  const structured = details.structuredLocation && typeof details.structuredLocation === 'object' ? details.structuredLocation as Record<string, unknown> : {};
  const listingData = {
    category: listing.type?.toLowerCase(),
    purpose: listing.purpose?.toLowerCase(),
    priceListed: listing.priceListed == null ? null : Number(listing.priceListed),
    location: [structured.street, structured.municipality, structured.district, structured.province].filter((item) => typeof item === 'string').join(', '),
    bedrooms: typeof details.bedrooms === 'number' ? details.bedrooms : null,
    bathrooms: typeof details.bathrooms === 'number' ? details.bathrooms : null,
  };
  return leads.flatMap((lead) => {
    const requirement = readRequirement(lead.requirements);
    if (!requirement || !matchesListing(requirement, listingData, filters)) return [];
    if (filters.leadType && lead.type !== filters.leadType) return [];
    if (filters.priority && lead.priority !== filters.priority) return [];
    const contact = lead.baseLead.contact && typeof lead.baseLead.contact === 'object' ? lead.baseLead.contact as Record<string, unknown> : {};
    return [{ id: lead.id, name: `${lead.baseLead.firstName} ${lead.baseLead.lastName}`.trim(), type: lead.type, priority: lead.priority, requirements: requirement, email: typeof contact.email === 'string' ? contact.email : null, phone: typeof contact.phone === 'string' ? contact.phone : null }];
  });
}
