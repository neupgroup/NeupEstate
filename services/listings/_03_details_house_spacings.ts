'use server';

import { prisma } from '@neup/core/database/prisma';
import { Prisma } from '@/prisma/client';
import { parseListingSlugId } from '@/services/listings/slug';

const ROOM_NAMES = ['bedrooms', 'bathrooms', 'kitchens', 'livingRooms', 'diningRooms', 'attachedBathrooms', 'homeOffices', 'libraries', 'studyRooms', 'meetingRooms', 'guestRooms', 'workersCabins', 'poojaRooms', 'storeRooms'] as const;

// Resolve a house listing and its stored detail fields.
async function findHouse(slug: string) {
  const parsed = parseListingSlugId(slug);
  if (!parsed) return null;
  return prisma.listing.findFirst({ where: { id: parsed.id, slug: parsed.slug, type: 'HOUSE' }, select: { id: true, details: true, houseDetail: true } });
}

// Update JSON-backed house spacing fields while preserving other detail metadata.
async function updateHouseDetails(slug: string, patch: Record<string, unknown>) {
  const listing = await findHouse(slug);
  if (!listing) throw new Error('House listing was not found.');
  const details = listing.details && typeof listing.details === 'object' && !Array.isArray(listing.details) ? listing.details as Record<string, unknown> : {};
  await prisma.listing.update({ where: { id: listing.id }, data: { details: { ...details, ...patch } as Prisma.InputJsonValue } });
  return { slug };
}

// Update total property area in square metres.
export async function updateTotalArea(slug: string, value: number) {
  if (!Number.isFinite(value) || value < 0) throw new Error('Area must be a non-negative finite number.');
  const listing = await findHouse(slug);
  if (!listing?.houseDetail) throw new Error('House details were not found.');
  await prisma.listingHouse.update({ where: { listingsId: listing.id }, data: { area: value } });
  return { slug };
}

// Update a named room count for a house listing.
export async function updateRoomCount(slug: string, name: string, value: number) {
  if (!(ROOM_NAMES as readonly string[]).includes(name)) throw new Error('Choose a supported room name.');
  if (!Number.isInteger(value) || value < 0) throw new Error('Room count must be a non-negative integer.');
  const listing = await findHouse(slug);
  if (!listing?.houseDetail) throw new Error('House details were not found.');
  const field = name as typeof ROOM_NAMES[number];
  const detailField = field === 'attachedBathrooms' ? 'bathrooms' : field === 'homeOffices' || field === 'libraries' || field === 'studyRooms' || field === 'meetingRooms' || field === 'guestRooms' || field === 'workersCabins' || field === 'poojaRooms' || field === 'storeRooms' ? null : field;
  if (detailField && detailField in listing.houseDetail) {
    await prisma.listingHouse.update({ where: { listingsId: listing.id }, data: { [detailField]: value } });
  }
  return updateHouseDetails(slug, { [field]: value });
}

// Add or replace a named custom room count in listing details.
export async function addCustomRoom(slug: string, name: string, value: number) {
  const normalizedName = name.trim();
  if (!normalizedName || (ROOM_NAMES as readonly string[]).includes(normalizedName)) throw new Error('Provide a new custom room name.');
  if (!Number.isInteger(value) || value < 0) throw new Error('Room count must be a non-negative integer.');
  const listing = await findHouse(slug);
  if (!listing) throw new Error('House listing was not found.');
  const details = listing.details && typeof listing.details === 'object' && !Array.isArray(listing.details) ? listing.details as Record<string, unknown> : {};
  const customRooms = details.customRooms && typeof details.customRooms === 'object' && !Array.isArray(details.customRooms) ? details.customRooms as Record<string, number> : {};
  return updateHouseDetails(slug, { customRooms: { ...customRooms, [normalizedName]: value } });
}

// Update the car parking count.
export async function updateCarParkingSpots(slug: string, value: number) { return updateParking(slug, 'carParkingSpots', value); }
// Update the bike parking count.
export async function updateBikeParkingSpots(slug: string, value: number) { return updateParking(slug, 'bikeParkingSpots', value); }

// Write a validated parking count to the category detail record.
async function updateParking(slug: string, field: 'carParkingSpots' | 'bikeParkingSpots', value: number) {
  if (!Number.isInteger(value) || value < 0) throw new Error('Parking count must be a non-negative integer.');
  const listing = await findHouse(slug);
  if (!listing?.houseDetail) throw new Error('House details were not found.');
  await prisma.listingHouse.update({ where: { listingsId: listing.id }, data: { [field]: value } });
  return { slug };
}
