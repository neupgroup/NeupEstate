'use server';

import { prisma } from '@neup/core/database/prisma';
import { Prisma } from '@/prisma/client';
import { parseListingSlugId } from '@/services/listings/slug';

const ROOM_NAMES = ['bedrooms', 'bathrooms', 'kitchens', 'livingRooms', 'diningRooms', 'attachedBathrooms', 'homeOffices', 'libraries', 'studyRooms', 'meetingRooms', 'guestRooms', 'workersCabins', 'poojaRooms', 'storeRooms'] as const;

// Find apartment detail data by public slug.
async function findApartment(slug: string) {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return null;
  return prisma.listing.findFirst({ where: { id: parsed.id, slug: parsed.slug, type: 'APARTMENT' }, select: { id: true, details: true, apartmentDetail: true } });
}

// Preserve existing apartment metadata while updating JSON-backed room fields.
async function updateApartmentDetails(slug: string, patch: Record<string, unknown>) {
  const listing = await findApartment(slug);
  if (!listing) throw new Error('Apartment listing was not found.');
  const details = listing.details && typeof listing.details === 'object' && !Array.isArray(listing.details) ? listing.details as Record<string, unknown> : {};
  await prisma.listing.update({ where: { id: listing.id }, data: { details: { ...details, ...patch } as Prisma.InputJsonValue } });
  return { slug };
}

// Update the apartment area total in square metres.
export async function updateTotalArea(slug: string, value: number) {
  if (!Number.isFinite(value) || value < 0) throw new Error('Area must be a non-negative finite number.');
  const listing = await findApartment(slug);
  if (!listing?.apartmentDetail) throw new Error('Apartment details were not found.');
  await prisma.listingApartment.update({ where: { listingsId: listing.id }, data: { superArea: value } });
  return { slug };
}

// Update an apartment room count by its supported field name.
export async function updateRoomCount(slug: string, name: string, value: number) {
  if (!(ROOM_NAMES as readonly string[]).includes(name)) throw new Error('Choose a supported room name.');
  if (!Number.isInteger(value) || value < 0) throw new Error('Room count must be a non-negative integer.');
  const listing = await findApartment(slug);
  if (!listing?.apartmentDetail) throw new Error('Apartment details were not found.');
  const field = name as typeof ROOM_NAMES[number];
  const detailField = field === 'homeOffices' || field === 'libraries' || field === 'studyRooms' || field === 'meetingRooms' || field === 'guestRooms' || field === 'workersCabins' || field === 'poojaRooms' || field === 'storeRooms' ? null : field;
  if (detailField && detailField in listing.apartmentDetail) await prisma.listingApartment.update({ where: { listingsId: listing.id }, data: { [detailField]: value } });
  return updateApartmentDetails(slug, { [field]: value });
}

// Add or replace a custom apartment room count in listing details.
export async function addCustomRoom(slug: string, name: string, value: number) {
  const normalizedName = name.trim();
  if (!normalizedName || (ROOM_NAMES as readonly string[]).includes(normalizedName)) throw new Error('Provide a new custom room name.');
  if (!Number.isInteger(value) || value < 0) throw new Error('Room count must be a non-negative integer.');
  const listing = await findApartment(slug);
  if (!listing) throw new Error('Apartment listing was not found.');
  const details = listing.details && typeof listing.details === 'object' && !Array.isArray(listing.details) ? listing.details as Record<string, unknown> : {};
  const customRooms = details.customRooms && typeof details.customRooms === 'object' && !Array.isArray(details.customRooms) ? details.customRooms as Record<string, number> : {};
  return updateApartmentDetails(slug, { customRooms: { ...customRooms, [normalizedName]: value } });
}

// Update the apartment car parking count.
export async function updateCarParkingSpots(slug: string, value: number) { return updateParking(slug, 'carParkingSpots', value); }
// Update the apartment bike parking count.
export async function updateBikeParkingSpots(slug: string, value: number) { return updateParking(slug, 'bikeParkingSpots', value); }

// Persist a validated parking count in the apartment relational detail record.
async function updateParking(slug: string, field: 'carParkingSpots' | 'bikeParkingSpots', value: number) {
  if (!Number.isInteger(value) || value < 0) throw new Error('Parking count must be a non-negative integer.');
  const listing = await findApartment(slug);
  if (!listing?.apartmentDetail) throw new Error('Apartment details were not found.');
  await prisma.listingApartment.update({ where: { listingsId: listing.id }, data: { [field]: value } });
  return { slug };
}
