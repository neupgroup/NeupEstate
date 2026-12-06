/*
::neup.documentation::bridge-switchable-accounts
::api GET /bridge/api.v1/accounts/switchable

Returns the authenticated account and agency profiles it can access. Requires
a valid Neup auth token in the `x-auth` header.

::end
*/
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@neup/core/database/prisma';
import { logica } from '@neup/logica';
import { isAgencyLikeAccountType } from '@/services/accounts/type';
import { getBrandAccounts } from '@/services/neupid/get-brand-accounts';

export const dynamic = 'force-dynamic';

// Verify the mobile auth token and return its account ID.
async function getActorAccountId(request: NextRequest): Promise<string | null> {
  const token = request.headers.get('x-auth')?.trim();
  if (!token) return null;

  try {
    const verification = await logica.account.auth.verify(token);
    const accountId = verification?.payload?.aid;
    return verification?.valid && typeof accountId === 'string' && accountId.trim()
      ? accountId.trim()
      : null;
  } catch {
    return null;
  }
}

// List the signed-in account and its linked or NeupID-connected agency profiles.
export async function GET(request: NextRequest) {
  const accountId = await getActorAccountId(request);
  if (!accountId) {
    console.error('[switchable-accounts] Authentication failed: missing or invalid x-auth token.');
    return NextResponse.json({ success: false, error: { code: 'unauthorized', description: 'A valid x-auth token is required.' } }, { status: 401 });
  }

  try {
    const [account, agencyMappings, brandAccountsResult] = await Promise.all([
      prisma.account.findUnique({
        where: { id: accountId },
        select: { id: true, displayName: true, displayImage: true, accountType: true, neupId: true },
      }),
      prisma.agencyMap.findMany({
        where: { accountId },
        select: { agencyAccountId: true },
        orderBy: { agencyAccountId: 'asc' },
      }),
      getBrandAccounts(request.headers.get('x-auth')?.trim()),
    ]);

    const agencyIds = new Set([
      ...agencyMappings.map(({ agencyAccountId }) => agencyAccountId),
      ...(brandAccountsResult.success ? brandAccountsResult.accounts.map(({ id }) => id) : []),
    ]);
    if (!account) {
      console.error('[switchable-accounts] Authenticated account is not present in the local account table.', { accountId });
    }
    if (!brandAccountsResult.success) {
      console.error('[switchable-accounts] Failed to load NeupID connected accounts.', { accountId, error: brandAccountsResult.error });
    }
    const agencyAccounts = agencyIds.size
      ? await prisma.account.findMany({
          where: { id: { in: [...agencyIds] } },
          select: { id: true, displayName: true, displayImage: true, accountType: true, neupId: true },
          orderBy: { displayName: 'asc' },
        })
      : [];

    return NextResponse.json({
      success: true,
      account: {
        id: account?.id ?? accountId,
        name: account?.displayName?.trim() || account?.neupId || accountId,
        image: account?.displayImage ?? null,
        type: account?.accountType ?? 'Account',
      },
      agencies: agencyAccounts
        .filter((agency) => isAgencyLikeAccountType(agency.accountType))
        .map((agency) => ({
          id: agency.id,
          name: agency.displayName?.trim() || agency.neupId || agency.id,
          image: agency.displayImage,
          type: agency.accountType,
        })),
      ...(brandAccountsResult.success ? {} : { warning: brandAccountsResult.error }),
    });
  } catch (error) {
    console.error('[switchable-accounts] Failed to load switchable accounts.', { accountId, error });
    return NextResponse.json({ success: false, error: { code: 'internal_error', description: 'Unable to load switchable accounts.' } }, { status: 500 });
  }
}
