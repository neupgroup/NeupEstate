/*
::neup.documentation::bridge-movement-history
::api POST /bridge/api.v1/movement-history

Uploads up to 100 locally recorded movement samples for the authenticated,
non-guest account. The server derives account_id from the verified x-auth
header. Each owner_id must be the authenticated account or an available
switched agency profile. Uploads are idempotent by sample UUID.
::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { logica } from '@neup/logica';
import { prisma, Prisma } from '@neup/core/database/prisma';
import { getBrandAccounts } from '@/services/neupid/get-brand-accounts';

export const dynamic = 'force-dynamic';

const CoordinatesSchema = z.string().max(24)
  .regex(/^-?\d{1,3}(?:\.\d{1,6})?,-?\d{1,3}(?:\.\d{1,6})?$/)
  .refine((coordinates) => {
    const [latitude, longitude] = coordinates.split(',').map(Number);
    return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  }, 'Coordinates must contain a valid latitude and longitude.');
const JsonRecordOrArraySchema = z.union([z.record(z.string(), z.unknown()), z.array(z.unknown())]);
const MovementSampleSchema = z.object({
  id: z.string().uuid(),
  owner_id: z.string().min(1).max(255),
  device_id: z.string().uuid(),
  coordinates: CoordinatesSchema,
  positional_info: JsonRecordOrArraySchema,
  activity: z.array(z.unknown()),
  device_info: JsonRecordOrArraySchema,
  recorded_at: z.string().datetime({ offset: true }),
}).strict();
const MovementBatchSchema = z.array(MovementSampleSchema).min(1).max(100)
  .refine((samples) => new Set(samples.map(({ id }) => id)).size === samples.length, 'Each sample id must be unique in the batch.');
type MovementSample = z.infer<typeof MovementSampleSchema>;
type MovementBatchResult = { samples: MovementSample[]; error?: never } | { samples?: never; error: string };

// Return API errors in the project's standard envelope.
function errorResponse(code: string, description: string, status: number) {
  return NextResponse.json({ success: false, error: { code, description } }, { status });
}

// Verify the app token and reject guest sessions before accepting location data.
async function getSignedInAccountId(request: NextRequest): Promise<string | null> {
  const token = request.headers.get('x-auth')?.trim();
  if (!token) return null;

  try {
    const verification = await logica.account.auth.verify(token);
    const payload = verification?.payload;
    const accountId = payload?.aid;
    if (!verification?.valid || typeof accountId !== 'string' || !accountId.trim()) return null;
    if (payload?.guest === true || payload?.guest === 1 || payload?.accountType === 'guest') return null;
    return accountId.trim();
  } catch {
    return null;
  }
}

// Validate that every selected owner profile belongs to the signed-in account.
async function getAuthorizedOwnerIds(accountId: string, token: string, requestedOwnerIds: string[]) {
  const ownerIds = [...new Set(requestedOwnerIds)];
  const authorized = new Set(ownerIds.filter((ownerId) => ownerId === accountId));
  const agencyOwnerIds = ownerIds.filter((ownerId) => ownerId !== accountId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ownerId));

  if (agencyOwnerIds.length) {
    const [agencyMappings, brandAccounts] = await Promise.all([
      prisma.agencyMap.findMany({
        where: { accountId, agencyAccountId: { in: agencyOwnerIds } },
        select: { agencyAccountId: true },
      }),
      getBrandAccounts(token),
    ]);
    agencyMappings.forEach(({ agencyAccountId }) => authorized.add(agencyAccountId));
    if (brandAccounts.success) {
      const brandIds = new Set(brandAccounts.accounts.map(({ id }) => id));
      agencyOwnerIds.filter((ownerId) => brandIds.has(ownerId)).forEach((ownerId) => authorized.add(ownerId));
    }
  }

  return authorized;
}

// Read a bounded JSON request body so location uploads cannot consume unbounded memory.
async function readMovementBatch(request: NextRequest): Promise<MovementBatchResult> {
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > 1_000_000) return { error: 'The movement upload exceeds the 1 MB request limit.' };
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > 1_000_000) {
    return { error: 'The movement upload exceeds the 1 MB request limit.' } as const;
  }
  try {
    const parsedBody: unknown = JSON.parse(rawBody);
    const parsed = MovementBatchSchema.safeParse(parsedBody);
    return parsed.success
      ? { samples: parsed.data }
      : { error: parsed.error.issues[0]?.message ?? 'Invalid movement sample batch.' };
  } catch {
    return { error: 'Request body must be valid JSON.' };
  }
}

// Save idempotent samples under the verified account and return accepted sample IDs.
export async function POST(request: NextRequest) {
  const accountId = await getSignedInAccountId(request);
  if (!accountId) return errorResponse('unauthorized', 'Sign in to a non-guest account before uploading movement history.', 401);
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    return errorResponse('invalid_content_type', 'Content-Type must be application/json.', 415);
  }

  const batch = await readMovementBatch(request);
  if (!batch.samples) {
    const description = batch.error ?? 'Invalid movement sample batch.';
    return errorResponse('invalid_argument', description, description.includes('1 MB') ? 413 : 400);
  }

  try {
    const token = request.headers.get('x-auth')!.trim();
    const authorizedOwnerIds = await getAuthorizedOwnerIds(accountId, token, batch.samples.map(({ owner_id }) => owner_id));
    const unauthorizedOwner = batch.samples.find(({ owner_id }) => !authorizedOwnerIds.has(owner_id));
    if (unauthorizedOwner) {
      return errorResponse('forbidden', 'The selected owner profile is not available to the signed-in account.', 403);
    }

    const existingSamples = await prisma.movementHistory.findMany({
      where: { id: { in: batch.samples.map(({ id }) => id) } },
      select: { id: true, accountId: true },
    });
    if (existingSamples.some((sample) => sample.accountId !== accountId)) {
      return errorResponse('conflict', 'A movement sample identifier is already assigned to another account.', 409);
    }

    await prisma.movementHistory.createMany({
      data: batch.samples.map((sample) => ({
        id: sample.id,
        accountId,
        ownerId: sample.owner_id,
        deviceId: sample.device_id,
        coordinates: sample.coordinates,
        positionalInfo: sample.positional_info as Prisma.InputJsonValue,
        activity: sample.activity as Prisma.InputJsonValue,
        deviceInfo: sample.device_info as Prisma.InputJsonValue,
        recordedAt: new Date(sample.recorded_at),
      })),
      skipDuplicates: true,
    });

    return NextResponse.json({
      success: true,
      result: {
        accepted: batch.samples.length,
        ids: batch.samples.map(({ id }) => id),
        received_at: new Date().toISOString(),
      },
    }, { status: 202 });
  } catch (error) {
    console.error('[movement-history] Upload failed.', { accountId, error });
    return errorResponse('internal_error', 'Unable to save movement history.', 500);
  }
}

// Return movement records for the signed-in account's own or authorized working profile.
export async function GET(request: NextRequest) {
  const accountId = await getSignedInAccountId(request);
  if (!accountId) return errorResponse('unauthorized', 'Sign in to view movement history.', 401);
  const ownerId = request.nextUrl.searchParams.get('ownerId') || accountId;
  const token = request.headers.get('x-auth')!.trim();
  const authorized = await getAuthorizedOwnerIds(accountId, token, [ownerId]);
  if (!authorized.has(ownerId)) return errorResponse('forbidden', 'The selected owner profile is not available to the signed-in account.', 403);

  try {
    const records = await prisma.movementHistory.findMany({
      where: { accountId, ownerId },
      orderBy: { recordedAt: 'desc' },
      take: 5000,
      select: { id: true, ownerId: true, deviceId: true, coordinates: true, positionalInfo: true, activity: true, deviceInfo: true, recordedAt: true, receivedAt: true },
    });
    return NextResponse.json({ success: true, result: { records } });
  } catch (error) {
    console.error('[movement-history] Read failed.', { accountId, ownerId, error });
    return errorResponse('internal_error', 'Unable to load movement history.', 500);
  }
}

// Delete one server record only when it belongs to the signed-in account's authorized profile.
export async function DELETE(request: NextRequest) {
  const accountId = await getSignedInAccountId(request);
  if (!accountId) return errorResponse('unauthorized', 'Sign in to delete movement history.', 401);
  const id = request.nextUrl.searchParams.get('id');
  if (!id || !z.string().uuid().safeParse(id).success) return errorResponse('invalid_argument', 'A valid movement record id is required.', 400);

  try {
    const record = await prisma.movementHistory.findFirst({ where: { id, accountId }, select: { id: true, ownerId: true } });
    if (!record) return errorResponse('not_found', 'Movement record was not found.', 404);
    const token = request.headers.get('x-auth')!.trim();
    const authorized = await getAuthorizedOwnerIds(accountId, token, [record.ownerId]);
    if (!authorized.has(record.ownerId)) return errorResponse('forbidden', 'The selected owner profile is not available to the signed-in account.', 403);
    await prisma.movementHistory.delete({ where: { id } });
    return NextResponse.json({ success: true, result: { id } });
  } catch (error) {
    console.error('[movement-history] Delete failed.', { accountId, id, error });
    return errorResponse('internal_error', 'Unable to delete movement history.', 500);
  }
}
