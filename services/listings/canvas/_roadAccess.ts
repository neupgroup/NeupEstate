import { prisma } from '@neup/core/database/prisma';
import type { Prisma } from '@/prisma/client';
import { RoadTypeSchema } from '@/types/listing';
import type { CanvasContext } from './_shared';
import { requireIdentity } from '@/services/listings/action-helpers';
import { requirePermission } from '@/services/permissions';
import { PERMISSIONS } from '@/services/permission-names';
import { randomUUID } from 'node:crypto';

type RoadAccessRow = {
  listingId: string;
  width: number | null;
  type: string | null;
  directionFromProperty: string | null;
};

// Return each road entry from either an array or a section object.
function getRoadAccessEntries(input: unknown): unknown[] {
  if (Array.isArray(input)) return input;
  if (!input || typeof input !== 'object') {
    throw Object.assign(new Error('Road access data must be an object or array.'), {
      code: 'invalid_data',
      status: 400,
    });
  }

  const outer = input as Record<string, unknown>;
  return Array.isArray(outer.roadAccess) ? outer.roadAccess : [outer];
}

// Validate and normalize one road access row before saving it.
function normalizeRoadAccessEntry(context: CanvasContext, value: unknown): RoadAccessRow {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw Object.assign(new Error('Each road access entry must be an object.'), {
      code: 'invalid_road_access',
      status: 400,
    });
  }

  const row = value as Record<string, unknown>;
  const width = row.width;
  const type = row.type;
  const direction = row.directionFromProperty;

  if (width != null && (typeof width !== 'number' || !Number.isFinite(width) || width < 0)) {
    throw Object.assign(new Error('Road width must be a non-negative number.'), {
      code: 'invalid_road_width',
      status: 400,
    });
  }

  if (type != null && !RoadTypeSchema.safeParse(type).success) {
    throw Object.assign(new Error('Road type must be Blacktop, Gravel, or Dirt.'), {
      code: 'invalid_road_type',
      status: 400,
    });
  }

  if (direction != null && typeof direction !== 'string') {
    throw Object.assign(new Error('Road direction must be text.'), {
      code: 'invalid_road_direction',
      status: 400,
    });
  }

  return {
    listingId: context.listingId,
    width: typeof width === 'number' ? width : null,
    type: typeof type === 'string' ? type : null,
    directionFromProperty: typeof direction === 'string' ? direction : null,
  };
}

// Validate road entries and replace every road access row for the listing.
export async function saveRoadAccess(context: CanvasContext, input: unknown) {
  const rows = getRoadAccessEntries(input)
    .map((entry) => normalizeRoadAccessEntry(context, entry))
    .filter((row) => row.width != null || row.type != null || row.directionFromProperty != null);

  await prisma.$transaction(async (transaction) => {
    await transaction.listingRoad.deleteMany({
      where: { listingId: context.listingId },
    });

    if (rows.length) {
      await transaction.listingRoad.createMany({ data: rows });
    }
  });

  return {
    listingId: context.listingId,
    roadAccess: rows,
  };
}

// Compare the requested road list with saved rows and request only additions or drops.
export async function requestUpdateRoadAccess(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const requestedRows = getRoadAccessEntries(input)
    .map((entry) => normalizeRoadAccessEntry(context, entry))
    .filter((row) => row.width != null || row.type != null || row.directionFromProperty != null);
  const savedRows = await prisma.listingRoad.findMany({
    where: { listingId: context.listingId },
    select: { id: true, width: true, type: true, directionFromProperty: true },
  });
  const rowKey = (row: { width: unknown; type: unknown; directionFromProperty: unknown }) => JSON.stringify([
    row.width == null ? null : Number(row.width),
    row.type,
    row.directionFromProperty,
  ]);
  const unmatchedSaved = [...savedRows];
  const additions: typeof requestedRows = [];
  for (const requested of requestedRows) {
    const matchIndex = unmatchedSaved.findIndex((saved) => rowKey(saved) === rowKey(requested));
    if (matchIndex >= 0) unmatchedSaved.splice(matchIndex, 1);
    else additions.push(requested);
  }

  const requests: unknown[] = [];
  for (const row of additions) requests.push(await requestAddRoadAccess(context, row));
  for (const row of unmatchedSaved) requests.push(await requestDropRoadAccess(context, row.id));
  return { listingId: context.listingId, requests };
}

// Request a road access addition and keep it pending on the listing change log.
export async function requestAddRoadAccess(context: CanvasContext, input: unknown) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  const row = normalizeRoadAccessEntry(context, input);
  if (row.width == null && row.type == null && row.directionFromProperty == null) {
    throw Object.assign(new Error('Provide at least one road access value.'), { code: 'invalid_road_access', status: 400 });
  }
  return requestRoadAccessOperation(context, { operationId: randomUUID(), action: 'add', row });
}

// Request removal of a saved road access row and keep it pending on the change log.
export async function requestDropRoadAccess(context: CanvasContext, roadAccessId: string) {
  await requirePermission(PERMISSIONS.estate.listings.edit);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roadAccessId)) {
    throw Object.assign(new Error('Provide a valid road access identifier.'), { code: 'invalid_road_access_id', status: 400 });
  }
  const row = await prisma.listingRoad.findFirst({
    where: { id: roadAccessId, listingId: context.listingId },
    select: { id: true, width: true, type: true, directionFromProperty: true },
  });
  if (!row) throw Object.assign(new Error('Road access row was not found.'), { code: 'road_access_not_found', status: 404 });
  return requestRoadAccessOperation(context, { operationId: randomUUID(), action: 'drop', row });
}

// Approve one pending road access addition and create its row.
export async function approveAddRoadAccess(changeId: string, operationId: string) {
  return approveRoadAccessOperation(changeId, operationId, 'add');
}

// Approve one pending road access removal and delete its row.
export async function approveDropRoadAccess(changeId: string, operationId: string) {
  return approveRoadAccessOperation(changeId, operationId, 'drop');
}

// Reject one pending road access addition without creating a row.
export async function rejectAddRoadAccess(changeId: string, operationId: string) {
  return rejectRoadAccessOperation(changeId, operationId, 'add');
}

// Reject one pending road access removal without deleting a row.
export async function rejectDropRoadAccess(changeId: string, operationId: string) {
  return rejectRoadAccessOperation(changeId, operationId, 'drop');
}

// Add a pending road access operation to the caller's creation change log.
async function requestRoadAccessOperation(
  context: CanvasContext,
  operation: { operationId: string; action: 'add' | 'drop'; row: Record<string, unknown> },
) {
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
  if (!change) throw Object.assign(new Error('Pending listing creation change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const operations = Array.isArray(data.roadAccessOperations) ? data.roadAccessOperations : [];
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, roadAccessOperations: [...operations, operation] } as Prisma.InputJsonValue,
      modifiedOn: new Date(),
    },
  });
  return { listingId: context.listingId, changeId: change.id, ...operation };
}

// Approve and apply one road access operation from a pending change log.
async function approveRoadAccessOperation(changeId: string, operationId: string, action: 'add' | 'drop') {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending road access change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const operations = Array.isArray(data.roadAccessOperations)
    ? data.roadAccessOperations as Array<Record<string, unknown>>
    : [];
  const index = operations.findIndex((operation) => operation.operationId === operationId && operation.action === action && operation.status == null);
  if (index < 0) throw Object.assign(new Error('Pending road access operation was not found.'), { code: 'road_access_operation_not_found', status: 404 });
  const operation = operations[index];
  const row = operation.row && typeof operation.row === 'object' && !Array.isArray(operation.row)
    ? operation.row as Record<string, unknown>
    : {};

  if (action === 'add') {
    await prisma.listingRoad.create({
      data: {
        listingId: change.propertyId,
        width: typeof row.width === 'number' ? row.width : null,
        type: typeof row.type === 'string' ? row.type : null,
        directionFromProperty: typeof row.directionFromProperty === 'string' ? row.directionFromProperty : null,
      },
    });
  } else {
    const roadAccessId = typeof row.id === 'string' ? row.id : '';
    const deleted = await prisma.listingRoad.deleteMany({ where: { id: roadAccessId, listingId: change.propertyId } });
    if (!deleted.count) throw Object.assign(new Error('Road access row was not found.'), { code: 'road_access_not_found', status: 404 });
  }

  operations[index] = { ...operation, status: 'approved' };
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, roadAccessOperations: operations } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });
  return { listingId: change.propertyId, changeId: change.id, operationId, action, approved: true };
}

// Reject one pending road access operation without changing the road access rows.
async function rejectRoadAccessOperation(changeId: string, operationId: string, action: 'add' | 'drop') {
  await requirePermission(PERMISSIONS.estate.listings.approvalUpdate);
  const reviewerId = await requireIdentity();
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, isApproved: null },
    select: { id: true, propertyId: true, data: true },
  });
  if (!change) throw Object.assign(new Error('Pending road access change was not found.'), { code: 'change_not_found', status: 404 });
  const data = change.data && typeof change.data === 'object' && !Array.isArray(change.data)
    ? change.data as Record<string, unknown>
    : {};
  const operations = Array.isArray(data.roadAccessOperations)
    ? data.roadAccessOperations as Array<Record<string, unknown>>
    : [];
  const index = operations.findIndex((operation) => operation.operationId === operationId && operation.action === action && operation.status == null);
  if (index < 0) throw Object.assign(new Error('Pending road access operation was not found.'), { code: 'road_access_operation_not_found', status: 404 });
  operations[index] = { ...operations[index], status: 'rejected' };
  await prisma.listingChange.update({
    where: { id: change.id },
    data: {
      data: { ...data, roadAccessOperations: operations } as Prisma.InputJsonValue,
      approvedBy: reviewerId,
      approvedOn: new Date(),
      modifiedOn: new Date(),
    },
  });
  return { listingId: change.propertyId, changeId: change.id, operationId, action, rejected: true };
}
