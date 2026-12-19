import { notFound } from 'next/navigation';
import { Badge } from '@neup/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@neup/components/ui/card';
import { prisma } from '@neup/core/database/prisma';
import { getAccountById } from '@/services/accounts/id/get';
import { getRequirementByUserId } from '@/services/requirements/get';
import { getSavedListings, getPaginatedListings } from '@/services/listings';
import { isAgencyLikeAccountType } from '@/services/accounts/type';
import { AdminListingRow } from '@/components/manage/property-row';
import { Link } from '@neup/components/ui/link';
import { Activity, Bookmark, Home, Shield, Target } from 'lucide-react';
import { AccountRefreshButton } from '@/components/manage/account-refresh-button';
import { DeleteAccountButton } from '@/components/manage/delete-account-button';
import { fetchApplicationUsers } from "@/services/neupid/application-users";
import { DisplayCurrency, DisplayNumber } from '@/components/display-preferences';
import { AccountMovementMap } from '@/components/manage/account-movement-map';

type RolePermissionMap = Record<string, unknown>;

function normalizePermissions(raw: unknown): string[] {
  if (!raw) return [];

  if (Array.isArray(raw)) {
    return raw.filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
  }

  if (typeof raw === 'object') {
    return Object.entries(raw as RolePermissionMap)
      .filter(([, value]) => value === true)
      .map(([key]) => key)
      .filter((permission) => permission.trim().length > 0);
  }

  return [];
}

function isAgentAccountType(accountType?: string | null): boolean {
  return accountType?.trim().toLowerCase() === 'individual.agent';
}

export default async function ManageAccountPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ account?: string | string[] }>;
}) {
  const { id: accountId } = await params;
  const query = (await searchParams) ?? {};
  const queryAccount = Array.isArray(query.account) ? query.account[0] : query.account;
  const workingAccountId = queryAccount?.trim() || accountId;
  const account = await getAccountById(accountId);
  if (!account) notFound();
  const isBrandAccount = isAgencyLikeAccountType(account.account_type);
  const propertiesHref = isBrandAccount
    ? `/manage/listings?brand=${encodeURIComponent(accountId)}`
    : `/manage/listings?account=${encodeURIComponent(accountId)}`;
  const accountRoleGrants = await prisma.authzAccountAccessGrant.findMany({
    where: { ownerAccountId: accountId, targetAccountId: accountId },
    select: { roleId: true },
    orderBy: { roleId: 'asc' },
  });
  const assignedRoleIds = [...new Set(accountRoleGrants.map((grant) => grant.roleId))];
  const roles = assignedRoleIds.length > 0
    ? await prisma.authzRole.findMany({
        where: { id: { in: assignedRoleIds } },
        select: { id: true, name: true, description: true, scope: true, permissions: true, updatedOn: true },
        orderBy: { id: 'asc' },
      })
    : [];
  const permissions = [...new Set(roles.flatMap((role) => normalizePermissions(role.permissions)))];
  const roleIds = roles.map((role) => role.id);

  const [requirements, savedListings, ownedListings, recentActivity, movementHistory, remoteUsersResult] = await Promise.all([
    getRequirementByUserId(accountId),
    account?.registered ? getSavedListings(accountId) : Promise.resolve([]),
    getPaginatedListings(
      isBrandAccount
        ? { agencyIds: [accountId], includeInactive: true, limit: 4 }
        : isAgentAccountType(account.account_type)
          ? { agentAccountId: accountId, includeInactive: true, limit: 4 }
          : { ownerAccountId: accountId, includeInactive: true, limit: 4 },
    ),
    prisma.activity.findMany({
      where: { accountId },
      orderBy: { activityOn: 'desc' },
      take: 20,
    }),
    prisma.movementHistory.findMany({
      where: { ownerId: workingAccountId },
      orderBy: { recordedAt: 'asc' },
      take: 500,
      select: { id: true, coordinates: true, recordedAt: true, activity: true },
    }),
    fetchApplicationUsers({ offset: 0, limit: 200 }),
  ]);

  const movementPoints = movementHistory.flatMap((sample) => {
    const [latitude, longitude] = sample.coordinates.split(',').map(Number);
    const activities = Array.isArray(sample.activity) ? sample.activity : [];
    const activity = activities.find((item) => item && typeof item === 'object') as Record<string, unknown> | undefined;
    const rawSpeed = activity?.speed;
    const speedMetersPerSecond = typeof rawSpeed === 'number' && Number.isFinite(rawSpeed) ? rawSpeed : null;
    const rawType = activity?.type;
    const activityType = typeof rawType === 'string' ? rawType : null;
    return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
      ? [{ id: sample.id, latitude, longitude, recordedAt: sample.recordedAt.toISOString(), speedMetersPerSecond, activityType }]
      : [];
  });

  const isSynced = remoteUsersResult.success && remoteUsersResult.users.some(u => u.accountId === accountId);

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Role and Permissions</h3>
          <p className="text-xs text-muted-foreground">
            Access control assigned to this account in the authorization system.
          </p>
        </div>
        <Card className="management-card shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Shield className="h-4 w-4" />
              Current Roles
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {roles.length > 0 ? (
              <>
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-lg border bg-muted/20 px-4 py-3">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Assigned roles</p>
                    <p className="mt-1 font-medium">{roles.length}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Current app access rows linked to this account.
                    </p>
                  </div>
                  <div className="rounded-lg border bg-muted/20 px-4 py-3">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Permissions</p>
                    <p className="mt-1 font-medium">{permissions.length} assigned</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Permissions are unioned across all assigned roles.
                    </p>
                  </div>
                  <div className="rounded-lg border bg-muted/20 px-4 py-3">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Last role update</p>
                    <p className="mt-1 font-medium">
                      {new Date(
                        roles.reduce((latest, role) =>
                          role.updatedOn > latest ? role.updatedOn : latest,
                        roles[0].updatedOn)
                      ).toLocaleDateString('en-US', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Based on the most recently synced role definition.
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  <p className="text-sm font-medium">Assigned role list</p>
                  <div className="grid gap-3">
                    {roles.map((role) => (
                      <div key={role.id} className="rounded-lg border bg-muted/20 px-4 py-3">
                        <p className="font-medium">{role.name}</p>
                        <p className="mt-1 break-all text-xs text-muted-foreground">{role.id}</p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Scope: {role.scope ?? 'Global'}
                        </p>
                        {role.description ? (
                          <p className="mt-2 text-sm text-foreground/90">{role.description}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-medium">Permission list</p>
                  {permissions.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {permissions.map((permission) => (
                        <Badge key={permission} variant="secondary" className="font-mono text-[11px]">
                          {permission}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">This role does not currently have any permissions configured.</p>
                  )}
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
                No roles are assigned to this account yet.
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Activity</h3>
          <p className="text-xs text-muted-foreground">Latest interactions and events for this account.</p>
        </div>
        <Card className="management-card shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4" />
              Recent Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {recentActivity.length === 0 ? (
              <p className="text-sm text-muted-foreground">No activity recorded.</p>
            ) : (
              <div className="divide-y">
                {recentActivity.map((a) => (
                  <div key={a.id} className="flex items-start gap-3 py-2 text-sm">
                    <span className="shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">
                      {new Date(a.activityOn).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium">{a.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {typeof a.details === 'object' ? JSON.stringify(a.details) : String(a.details)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Movement history</h3>
          <p className="text-xs text-muted-foreground">
            Recorded locations for working account {workingAccountId} ({movementPoints.length} points).
          </p>
        </div>
        <Card className="management-card shadow-sm">
          <CardContent className="pt-6">
            {movementPoints.length === 0 ? (
              <p className="text-sm text-muted-foreground">No movement locations have been recorded for this account.</p>
            ) : (
              <AccountMovementMap points={movementPoints} />
            )}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Listings</h3>
          <p className="text-xs text-muted-foreground">Listings linked to this account.</p>
        </div>
        <Card className="management-card shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Home className="h-4 w-4" />
                Listings
                <span className="text-sm font-normal text-muted-foreground">
                  {ownedListings.totalCount} total
                </span>
              </CardTitle>
              <Link
                href={propertiesHref}
                className="text-sm font-medium text-primary hover:underline"
              >
                View all
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {ownedListings.listings.length === 0 ? (
              <p className="text-sm text-muted-foreground">No listings linked to this account.</p>
            ) : (
              <div className="divide-y overflow-hidden rounded-lg border">
                {ownedListings.listings.map((property) => (
                  <AdminListingRow key={property.id} property={property} />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Requirements</h3>
          <p className="text-xs text-muted-foreground">Saved preferences and needs.</p>
        </div>
        <Card className="management-card shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Target className="h-4 w-4" />
              Requirements
              <span className="ml-auto text-sm font-normal text-muted-foreground">
                <DisplayNumber value={requirements?.length ?? 0} maximumFractionDigits={0} /> total
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!requirements || requirements.length === 0 ? (
              <p className="text-sm text-muted-foreground">No requirements saved.</p>
            ) : (
              <div className="space-y-3">
                {requirements.map((r) => (
                  <div key={r.id} className="rounded-xl border p-4 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-muted-foreground">
                        {new Date(r.createdAt).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                      {r.purpose && (
                        <span className="rounded-full border px-2 py-0.5 text-xs capitalize text-muted-foreground">
                          {r.purpose}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {[
                        r.location && { label: 'Location', value: r.location },
                        r.minBudget != null && { label: 'Min budget', value: <DisplayCurrency amount={r.minBudget} sourceCurrency="NPR" /> },
                        r.maxBudget != null && { label: 'Max budget', value: <DisplayCurrency amount={r.maxBudget} sourceCurrency="NPR" /> },
                        r.urgency && { label: 'Urgency', value: r.urgency },
                        r.requiredTime && { label: 'Timeline', value: r.requiredTime },
                        r.loan && { label: 'Loan', value: 'Yes' },
                      ]
                        .filter(Boolean)
                        .map((item: any) => (
                          <div key={item.label} className="rounded-lg bg-muted/40 px-3 py-2">
                            <p className="mb-0.5 text-[11px] text-muted-foreground">{item.label}</p>
                            <p className="truncate text-sm font-medium">{item.value}</p>
                          </div>
                        ))}
                      {(r.propertyType?.length ?? 0) > 0 && (
                        <div className="col-span-2 rounded-lg bg-muted/40 px-3 py-2 sm:col-span-1">
                          <p className="mb-0.5 text-[11px] text-muted-foreground">Type</p>
                          <p className="truncate text-sm font-medium">{r.propertyType?.join(', ')}</p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Saved</h3>
          <p className="text-xs text-muted-foreground">Listings bookmarked by the account.</p>
        </div>
        <Card className="management-card shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bookmark className="h-4 w-4" />
              Saved Listings
            </CardTitle>
          </CardHeader>
          <CardContent>
            {savedListings.length === 0 ? (
              <p className="text-sm text-muted-foreground">No saved listings.</p>
            ) : (
              <div className="divide-y overflow-hidden rounded-lg border">
                {savedListings.map((property) => (
                  <AdminListingRow key={property.id} property={property} />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="pt-8 flex flex-wrap items-center gap-3">
        <AccountRefreshButton
          accountId={accountId}
          currentDisplayName={account?.display_name}
          currentRoleIds={roleIds}
          currentPermissions={permissions}
        />
        {!isSynced && (
          <DeleteAccountButton accountId={accountId} displayName={account?.display_name} />
        )}
      </section>
    </div>
  );
}
