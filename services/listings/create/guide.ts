import { getAuthenticatedAccount } from '@/services/auth/account';
import { updateGuidedListingCreation } from '@/services/listings/create/addinfo';
import { LISTING_CREATION_STEPS, type ListingCreationStep } from '@/services/listings/create/initialize';

type GuidedCreationInput = {
  body?: Record<string, unknown>;
  query?: Record<string, string>;
  headers?: Record<string, string | null>;
};

type GuidedCreationResult = {
  status: number;
  body: Record<string, unknown>;
};

// Resolve the authenticated actor and apply a guided creation request.
export async function handleGuidedListingCreation(input: GuidedCreationInput): Promise<GuidedCreationResult> {
  try {
    const authResult = await getAuthenticatedAccount();
    if (!authResult.success || !authResult.account.aid.trim()) {
      return { status: 401, body: { success: false, error: { code: 'unauthenticated', description: 'The x-auth token or auth cookie is invalid or expired.' } } };
    }

    const body = input.body ?? {};
    const workingProfileId = readText(body.workingProfileId)
      ?? readText(body.workingProfile)
      ?? readText(input.query?.workingProfile)
      ?? readText(input.headers?.workingProfileId)
      ?? readText(input.headers?.workingProfile);
    const creationId = readText(body.id)
      ?? readText(body.creationId)
      ?? readText(input.query?.id)
      ?? readText(input.query?.creation);
    const step = readGuidedStep(body.step);
    const source = isRecord(body.data) ? body.data : isRecord(body.listing) ? body.listing : body;
    const bodyPatch = Object.fromEntries(Object.entries(source).filter(([key]) => ![
      'mode', 'id', 'creation', 'creationId', 'accountId', 'workingProfileId', 'postingAgencyId', 'data', 'listing', 'step',
    ].includes(key)));
    const metadata = new Set(['mode', 'id', 'creation', 'creationId', 'accountId', 'workingProfileId', 'workingProfile', 'postingAgencyId', 'step']);
    const queryPatch = Object.fromEntries(Object.entries(input.query ?? {}).filter(([key]) => !metadata.has(key)).map(([key, value]) => [
      key,
      ['types', 'images'].includes(key) ? value.split(',').map((item) => item.trim()).filter(Boolean) : value,
    ]));
    const patch = { ...queryPatch, ...bodyPatch };
    const response = await updateGuidedListingCreation({
      actorAccountId: authResult.account.aid,
      workingProfileId,
      creationId,
      step,
      patch,
    });
    return {
      status: creationId ? 200 : 201,
      body: { success: true, response: { ...response, requiredKeys: response.required.map(({ fieldCode, key }) => fieldCode ?? key) } },
    };
  } catch (error) {
    const failure = error as Error & { status?: number; code?: string; details?: unknown };
    const status = failure.status ?? (failure.message.includes('not found') ? 404 : 400);
    return {
      status,
      body: {
        success: false,
        error: {
          code: failure.code ?? 'listing_creation_failed',
          description: failure.message || 'Failed to create property draft.',
          ...(failure.details ? { details: failure.details } : {}),
        },
      },
    };
  }
}

// Accept only the guided creation stages supported by the listing form.
function readGuidedStep(value: unknown): ListingCreationStep | undefined {
  return typeof value === 'string' && (LISTING_CREATION_STEPS as readonly string[]).includes(value)
    ? value as ListingCreationStep
    : undefined;
}

// Read a trimmed string from an untyped request value.
function readText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

// Check whether a request value is a plain object payload.
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
