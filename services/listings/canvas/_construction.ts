import { prisma } from '@neup/core/database/prisma';
import type { Prisma } from '@/prisma/client';
import type { CanvasContext } from './_shared';
import { sectionData } from './_shared';
import { requireIdentity } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';

type DatePrecision = 'YYYY' | 'YYYYMM' | 'YYYYMMDD';
type ParsedConstructionDate = {
  date: Date;
  type: DatePrecision;
  value: number;
};

// Create a section validation error with its API status and code.
function constructionError(message: string) {
  return Object.assign(new Error(message), {
    code: 'invalid_construction',
    status: 400,
  });
}

// Parse a construction date while retaining the precision supplied by the caller.
function parseDate(value: unknown, requestedType: unknown): ParsedConstructionDate | null {
  if (value == null || value === '') return null;

  if (typeof value !== 'string' && typeof value !== 'number') {
    throw constructionError('Construction dates must use YYYY, YYYYMM, or YYYYMMDD.');
  }

  const digits = String(value).replaceAll('-', '');
  const inferredType: DatePrecision | null = digits.length === 4
    ? 'YYYY'
    : digits.length === 6
      ? 'YYYYMM'
      : digits.length === 8
        ? 'YYYYMMDD'
        : null;
  const type = requestedType ?? inferredType;
  const hasValidFormat = /^\d{4}(\d{2}(\d{2})?)?$/.test(digits);

  if (!inferredType || type !== inferredType || !hasValidFormat) {
    throw constructionError('Construction date precision must match its value (YYYY, YYYYMM, or YYYYMMDD).');
  }

  const year = Number(digits.slice(0, 4));
  const month = type === 'YYYY' ? 1 : Number(digits.slice(4, 6));
  const day = type === 'YYYYMMDD' ? Number(digits.slice(6, 8)) : 1;
  const date = new Date(Date.UTC(year, month - 1, day));
  const isValidDate = year > 0 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;

  if (!isValidDate) {
    throw constructionError('Construction date is not a valid calendar date.');
  }

  return {
    date,
    type: type as DatePrecision,
    value: Number(digits),
  };
}

// Read existing construction details so partial updates preserve omitted values.
async function getConstructionDetails(context: CanvasContext) {
  const [construction, listing] = await Promise.all([
    prisma.listingConstructions.findUnique({
      where: { listingId: context.listingId },
    }),
    prisma.listing.findUnique({
      where: { id: context.listingId },
      select: { details: true },
    }),
  ]);
  const details = listing?.details && typeof listing.details === 'object' && !Array.isArray(listing.details)
    ? listing.details as Record<string, unknown>
    : {};

  return { construction, details };
}

// Save parsed start and end values with their database dates and original precision.
async function saveConstructionDates(
  context: CanvasContext,
  dates: {
    startedOn: Date | null;
    startedOnType: DatePrecision | null;
    endedOn: Date | null;
    endedOnType: DatePrecision | null;
  },
) {
  await prisma.listingConstructions.upsert({
    where: { listingId: context.listingId },
    create: {
      listingId: context.listingId,
      ...dates,
    },
    update: dates,
  });
}

// Validate and save construction start and end values with their original precision.
export async function saveConstruction(context: CanvasContext, input: unknown) {
  const data = sectionData(input, 'construction');
  const startedProvided = Object.hasOwn(data, 'startedOn') || Object.hasOwn(data, 'buildStart');
  const endedProvided = Object.hasOwn(data, 'endedOn') || Object.hasOwn(data, 'buildCompleted');
  const started = parseDate(data.startedOn ?? data.buildStart, data.startedOnType);
  const ended = parseDate(data.endedOn ?? data.buildCompleted, data.endedOnType);
  const current = await getConstructionDetails(context);

  const persistedDates = {
    startedOn: startedProvided ? started?.date ?? null : current.construction?.startedOn ?? null,
    startedOnType: startedProvided ? started?.type ?? null : current.construction?.startedOnType ?? null,
    endedOn: endedProvided ? ended?.date ?? null : current.construction?.endedOn ?? null,
    endedOnType: endedProvided ? ended?.type ?? null : current.construction?.endedOnType ?? null,
  };

  if (startedProvided || endedProvided) {
    await saveConstructionDates(context, persistedDates);
  }

  const constructionDetails = current.details.construction &&
    typeof current.details.construction === 'object' &&
    !Array.isArray(current.details.construction)
    ? current.details.construction as Record<string, unknown>
    : {};
  const construction = {
    ...constructionDetails,
    ...(startedProvided
      ? { startedOn: started?.value ?? null, startedOnType: started?.type ?? null }
      : {}),
    ...(endedProvided
      ? { endedOn: ended?.value ?? null, endedOnType: ended?.type ?? null }
      : {}),
  };

  await prisma.listing.update({
    where: { id: context.listingId },
    data: {
      details: { ...current.details, construction } as never,
    },
  });

  return {
    listingId: context.listingId,
    construction,
  };
}

// Validate construction precision and save the requested values to the draft change log.
export async function requestConstructionUpdate(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const data = sectionData(input, 'construction');
  const construction: Record<string, unknown> = {};

  for (const [dateKey, typeKey, legacyKey] of [
    ['startedOn', 'startedOnType', 'buildStart'],
    ['endedOn', 'endedOnType', 'buildCompleted'],
  ] as const) {
    const hasDate = Object.hasOwn(data, dateKey) || Object.hasOwn(data, legacyKey);
    const hasType = Object.hasOwn(data, typeKey);
    if (!hasDate && !hasType) continue;

    const parsed = parseDate(data[dateKey] ?? data[legacyKey], data[typeKey]);
    construction[dateKey] = parsed?.value ?? null;
    construction[typeKey] = parsed?.type ?? null;
  }

  if (Object.keys(construction).length === 0) {
    throw constructionError('Provide startedOn, startedOnType, endedOn, or endedOnType.');
  }

  const change = await prisma.listingChange.findFirst({
    where: {
      propertyId: context.listingId,
      accountId: context.accountId,
      isApproved: null,
      status: { in: ['creation_draft', 'creation_pending', 'creating'] },
    },
    orderBy: { modifiedOn: 'desc' },
    select: { id: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending listing creation change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }

  const changeData = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const existingConstruction = changeData.construction && typeof changeData.construction === 'object' && !Array.isArray(changeData.construction)
    ? changeData.construction as Record<string, unknown>
    : {};

  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: {
        ...changeData,
        construction: { ...existingConstruction, ...construction },
        constructionApproved: false,
      } as Prisma.InputJsonValue,
      modifiedOn: new Date(),
    },
  });

  return { listingId: context.listingId, changeId: change.id, construction: { ...existingConstruction, ...construction } };
}

// Approve and apply the construction values stored on a pending change log.
export async function approveConstructionUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, accountId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending construction change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }

  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!data.construction || typeof data.construction !== 'object' || Array.isArray(data.construction)) {
    throw Object.assign(new Error('The change log does not contain a construction update.'), {
      code: 'construction_update_not_found',
      status: 400,
    });
  }

  const construction = data.construction as Record<string, unknown>;
  await saveConstruction({ listingId: change.propertyId, accountId: change.accountId ?? reviewerId }, construction);
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, constructionApproved: true, constructionRejected: false } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, construction, approved: true };
}

// Reject the construction portion of a pending change without applying it.
export async function rejectConstructionUpdate(changeId: string) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) {
    throw Object.assign(new Error('Pending construction change was not found.'), {
      code: 'change_not_found',
      status: 404,
    });
  }

  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  if (!data.construction || typeof data.construction !== 'object' || Array.isArray(data.construction)) {
    throw Object.assign(new Error('The change log does not contain a construction update.'), {
      code: 'construction_update_not_found',
      status: 400,
    });
  }

  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, constructionApproved: false, constructionRejected: true } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });

  return { listingId: change.propertyId, changeId: change.id, rejected: true };
}

// Request a construction start date while retaining its declared precision.
export async function requestUpdateConstructionStart(context: CanvasContext, type: DatePrecision, value: string | number | null) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const result = await requestConstructionUpdate(context, { startedOn: value, startedOnType: type });
  const change = await prisma.listingChange.findUnique({ where: { id: result.changeId }, select: { data: true } });
  const data = change?.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  await prisma.listingChange.update({
    where: { id: result.changeId },
    data: { data: { ...data, constructionStartApproved: false } as Prisma.InputJsonValue },
  });
  return result;
}

// Request a construction end date while retaining its declared precision.
export async function requestUpdateConstructionEnd(context: CanvasContext, type: DatePrecision, value: string | number | null) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const result = await requestConstructionUpdate(context, { endedOn: value, endedOnType: type });
  const change = await prisma.listingChange.findUnique({ where: { id: result.changeId }, select: { data: true } });
  const data = change?.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  await prisma.listingChange.update({
    where: { id: result.changeId },
    data: { data: { ...data, constructionEndApproved: false } as Prisma.InputJsonValue },
  });
  return result;
}

// Approve only the requested construction start date.
export async function approveUpdateConstructionStart(changeId: string) {
  return approveConstructionDate(changeId, 'startedOn', 'startedOnType', 'constructionStartApproved');
}

// Reject only the requested construction start date.
export async function rejectUpdateConstructionStart(changeId: string) {
  return rejectConstructionDate(changeId, 'startedOn', 'constructionStartRejected');
}

// Approve only the requested construction end date.
export async function approveUpdateConstructionEnd(changeId: string) {
  return approveConstructionDate(changeId, 'endedOn', 'endedOnType', 'constructionEndApproved');
}

// Reject only the requested construction end date.
export async function rejectUpdateConstructionEnd(changeId: string) {
  return rejectConstructionDate(changeId, 'endedOn', 'constructionEndRejected');
}

// Split a construction section into separate start and end date requests.
export async function requestUpdateConstruction(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const data = sectionData(input, 'construction');
  const requests: unknown[] = [];
  if (Object.hasOwn(data, 'startedOn')) {
    requests.push(await requestUpdateConstructionStart(
      context,
      data.startedOnType as DatePrecision,
      data.startedOn as string | number | null,
    ));
  }
  if (Object.hasOwn(data, 'endedOn')) {
    requests.push(await requestUpdateConstructionEnd(
      context,
      data.endedOnType as DatePrecision,
      data.endedOn as string | number | null,
    ));
  }
  if (!requests.length) throw constructionError('Provide startedOn or endedOn.');
  return { listingId: context.listingId, requests };
}

// Apply one construction date field and mark that field approved on the change log.
async function approveConstructionDate(
  changeId: string,
  valueKey: 'startedOn' | 'endedOn',
  typeKey: 'startedOnType' | 'endedOnType',
  approvalKey: 'constructionStartApproved' | 'constructionEndApproved',
) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, accountId: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending construction change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const construction = data.construction && typeof data.construction === 'object' && !Array.isArray(data.construction)
    ? data.construction as Record<string, unknown>
    : {};
  if (!Object.hasOwn(construction, valueKey)) {
    throw Object.assign(new Error('The change log does not contain this construction date.'), { code: 'construction_update_not_found', status: 400 });
  }

  await saveConstruction({ listingId: change.propertyId, accountId: change.accountId ?? reviewerId }, {
    [valueKey]: construction[valueKey],
    [typeKey]: construction[typeKey],
  });
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, [approvalKey]: true, [approvalKey.replace('Approved', 'Rejected')]: false } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });
  return { listingId: change.propertyId, changeId: change.id, approved: true };
}

// Reject one construction date field without changing the listing.
async function rejectConstructionDate(
  changeId: string,
  valueKey: 'startedOn' | 'endedOn',
  rejectedKey: 'constructionStartRejected' | 'constructionEndRejected',
) {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending construction change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const construction = data.construction && typeof data.construction === 'object' && !Array.isArray(data.construction)
    ? data.construction as Record<string, unknown>
    : {};
  if (!Object.hasOwn(construction, valueKey)) {
    throw Object.assign(new Error('The change log does not contain this construction date.'), { code: 'construction_update_not_found', status: 400 });
  }

  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, [rejectedKey]: true } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });
  return { listingId: change.propertyId, changeId: change.id, rejected: true };
}
