/*
::neup.documentation::inapp-database-adapters
::title In-App Database Adapters

::public

Maps application-facing property values to Prisma enum values and back.

::public end

::private

These adapters keep database enum conversion out of the Prisma client module.

::private end

::end
*/

export const PROPERTY_PURPOSE = {
  SALE: 'SALE',
  RENT: 'RENT',
  LEASE: 'LEASE',
} as const;

export type PropertyPurpose = typeof PROPERTY_PURPOSE[keyof typeof PROPERTY_PURPOSE];

export const PROPERTY_TYPE = {
  HOUSE: 'HOUSE',
  APARTMENT: 'APARTMENT',
  LAND: 'LAND',
  COMMERCIAL: 'COMMERCIAL',
} as const;

export type PropertyType = typeof PROPERTY_TYPE[keyof typeof PROPERTY_TYPE];

export const PROPERTY_STATUS = {
  DRAFTING: 'drafting',
  PENDING: 'pending',
  ACTIVE: 'active',
  SOLD: 'sold',
  ON_HOLD: 'on_hold',
  ARCHIEVED: 'archieved',
  INACTIVE: 'inactive',
  REJECTED: 'rejected',
  DELETED: 'deleted',
} as const;

export type PropertyStatus = typeof PROPERTY_STATUS[keyof typeof PROPERTY_STATUS];

export function mapPurposeToEnum(value?: string | null): PropertyPurpose {
  switch (value?.trim().toLowerCase()) {
    case 'rent':
      return PROPERTY_PURPOSE.RENT;
    case 'lease':
      return PROPERTY_PURPOSE.LEASE;
    case 'sale':
    case 'sell':
    default:
      return PROPERTY_PURPOSE.SALE;
  }
}

export function mapPurposeFromEnum(value?: PropertyPurpose | string | null): string {
  switch (value) {
    case PROPERTY_PURPOSE.RENT:
      return 'Rent';
    case PROPERTY_PURPOSE.LEASE:
      return 'Lease';
    case PROPERTY_PURPOSE.SALE:
    default:
      return 'Sale';
  }
}

export function mapTypeToEnum(value?: string | null): PropertyType {
  switch (value?.trim().toLowerCase()) {
    case 'apartment':
    case 'flat':
    case 'penthouse':
      return PROPERTY_TYPE.APARTMENT;
    case 'land':
      return PROPERTY_TYPE.LAND;
    case 'commercial':
    case 'space':
    case 'commercial space':
    case 'shop space':
      return PROPERTY_TYPE.COMMERCIAL;
    case 'house':
    case 'bungalow':
    case 'villa':
    case 'multiplex':
    default:
      return PROPERTY_TYPE.HOUSE;
  }
}

export function mapTypeFromEnum(value?: PropertyType | string | null): string {
  switch (value) {
    case PROPERTY_TYPE.APARTMENT:
      return 'Apartment';
    case PROPERTY_TYPE.LAND:
      return 'Land';
    case PROPERTY_TYPE.COMMERCIAL:
      return 'Commercial Space';
    case PROPERTY_TYPE.HOUSE:
    default:
      return 'House';
  }
}

export function mapStatusToEnum(value?: string | null): PropertyStatus {
  switch (value?.trim().toLowerCase().replace(/[\s-]+/g, '_')) {
    case 'pendingcreation':
    case 'pending_creation':
    case 'awaiting_creation':
    case 'drafting':
      return PROPERTY_STATUS.DRAFTING;
    case 'awaiting_deletion':
      return PROPERTY_STATUS.PENDING;
    case 'on_hold':
      return PROPERTY_STATUS.ON_HOLD;
    case 'archieved':
    case 'archived':
      return PROPERTY_STATUS.ARCHIEVED;
    case 'inactive':
      return PROPERTY_STATUS.INACTIVE;
    case 'rejected':
      return PROPERTY_STATUS.REJECTED;
    case 'deleted':
      return PROPERTY_STATUS.DELETED;
    case 'active':
    case 'approved':
    case 'live':
    case 'published':
      return PROPERTY_STATUS.ACTIVE;
    case 'sold':
      return PROPERTY_STATUS.SOLD;
    case 'rented':
      return PROPERTY_STATUS.SOLD;
    case 'pending':
      return PROPERTY_STATUS.PENDING;
    default:
      return PROPERTY_STATUS.PENDING;
  }
}

export function mapStatusFromEnum(value?: PropertyStatus | string | null): string {
  switch (value) {
    case PROPERTY_STATUS.DRAFTING:
      return 'Drafting';
    case PROPERTY_STATUS.ACTIVE:
      return 'Active';
    case PROPERTY_STATUS.SOLD:
      return 'Sold';
    case PROPERTY_STATUS.ON_HOLD:
      return 'On Hold';
    case PROPERTY_STATUS.ARCHIEVED:
      return 'Archieved';
    case PROPERTY_STATUS.INACTIVE:
      return 'Inactive';
    case PROPERTY_STATUS.REJECTED:
      return 'Rejected';
    case PROPERTY_STATUS.DELETED:
      return 'Deleted';
    case PROPERTY_STATUS.PENDING:
    default:
      return 'Pending';
  }
}
