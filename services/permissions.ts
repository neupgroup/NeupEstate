/*
::neup.documentation::service-permissions
::title Service-Owned Permission API

Reads the current app's synced authz data and answers permission checks for the
current authenticated account.

::public

Use this service instead of `@/logica/auth/*` inside this app. It resolves the
current app id, reads permission data from `authz_role` and `authz_account_access_grant`,
and exposes permission checks for pages, layouts, and server actions.

::public end

::private

Permission names are normalized so older prefixed role payloads like
`NeupEstate.660724c77.manage-dashboard-view` still match the canonical dotted
names used by the app.

::private end

::end
*/

'use server';

import { notFound } from 'next/navigation';
import { prisma } from '@neup/core/database/prisma';
import { getAuthenticatedAccount } from '@/services/auth/account';
import { PERMISSIONS, type PermissionName } from '@/services/permission-names';;

type ManageLayoutPermissionState = {
  canAnalytics: boolean;
  canIntelListings: boolean;
  canListingView: boolean;
  canListingCreate: boolean;
  canListingViewOwners: boolean;
  canListingViewLeads: boolean;
  canListingViewLog: boolean;
  canListingEdit: boolean;
  canListingEditOwners: boolean;
  canListingEditRepresentatives: boolean;
  canListingTransfer: boolean;
  canRootListingsView: boolean;
  canCollectionView: boolean;
  canAccountsView: boolean;
  canLeadsHomeView: boolean;
  canLeadsBaseView: boolean;
  canLeadsMyView: boolean;
  canLeadsSharedView: boolean;
  canLeadsAlertsView: boolean;
  canReviewsView: boolean;
  canAgentMapView: boolean;
  canNotificationView: boolean;
};

const PLATFORM_WIDE_PERMISSIONS = new Set<string>([
  PERMISSIONS.crm.lead.view,
  PERMISSIONS.crm.lead.activityAdd,
]);

const LEGACY_PERMISSION_ALIASES: Record<string, string> = {
  'account.view': PERMISSIONS.manage.accountView,
  'account.update': PERMISSIONS.manage.accountUpdate,
  'account.update.delete': PERMISSIONS.manage.accountUpdateDelete,
  'account.update.deactivate': PERMISSIONS.manage.accountUpdateDeactivate,
  'analytics.view': PERMISSIONS.manage.analyticsView,
  'manage.agent_map.view': PERMISSIONS.manage.agentMapView,
  'manage.analytics.view': PERMISSIONS.manage.analyticsView,
  'manage.intelligence.listings.view': PERMISSIONS.manage.intelligenceListingsView,
  'manage.notification.view': PERMISSIONS.manage.notificationView,
  'manage.locations.manage': PERMISSIONS.manage.locationsManage,
  'manage.property_collection.self.view': PERMISSIONS.manage.propertyCollectionSelfView,
  'manage.self.reviews.view': PERMISSIONS.manage.selfReviewsView,
};

function getCurrentAppId(): string {
  const appId = process.env.NEUP_APP_ID?.trim();
  if (!appId) {
    throw new Error('NEUP_APP_ID is required.');
  }
  return appId;
}

function normalizePermissionName(permission: string, appId: string): string {
  const trimmed = permission.trim();
  if (!trimmed) return '';

  const withoutPrefix = trimmed.startsWith(`${appId}.`)
    ? trimmed.slice(appId.length + 1)
    : trimmed;

  const normalized = withoutPrefix.replace(/-/g, '.');
  return LEGACY_PERMISSION_ALIASES[normalized] ?? normalized;
}

function coercePermissionList(value: unknown, appId: string): string[] {
  const entries = Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : value && typeof value === 'object'
      ? Object.entries(value as Record<string, unknown>).filter(([, allowed]) => allowed === true).map(([name]) => name)
      : [];

  return entries
    .map((entry) => normalizePermissionName(entry, appId))
    .filter(Boolean);
}

function toPermissionSet(values: string[]): Set<string> {
  return new Set(values.filter(Boolean));
}

async function getCurrentAccountId(): Promise<string | null> {
  const authResult = await getAuthenticatedAccount();
  if (!authResult.success || !authResult.account.aid) return null;
  return authResult.account.aid;
}

export async function getCurrentAppPermissionNames(): Promise<string[]> {
  const appId = getCurrentAppId();

  const roles = (await prisma.authzRole.findMany({
    where: { appId },
    select: { permissions: true },
  })) as Array<{ permissions: unknown }>;

  const permissions: string[] = [];
  for (const role of roles) {
    permissions.push(...coercePermissionList(role.permissions, appId));
  }

  return Array.from(toPermissionSet(permissions)).sort();
}

export async function getCurrentAccountPermissionNames(): Promise<string[]> {
  const appId = getCurrentAppId();
  const accountId = await getCurrentAccountId();
  if (!accountId) return [];

  const accessRows = await prisma.authzAccountAccessGrant.findMany({
    where: {
      ownerAccountId: accountId,
      targetAccountId: accountId,
    },
    select: { roleId: true },
  });

  const roleIds = [...new Set(accessRows.map((row) => row.roleId))];
  if (roleIds.length === 0) return [];
  const roles = await prisma.authzRole.findMany({
    where: { id: { in: roleIds }, appId },
    select: { permissions: true },
  });
  const permissions = roles.flatMap((role) => coercePermissionList(role.permissions, appId));

  return Array.from(toPermissionSet(permissions)).sort();
}

export async function hasPermission(permission: PermissionName | string): Promise<boolean> {
  const appId = getCurrentAppId();
  const requestedPermission = normalizePermissionName(permission, appId);
  if (!requestedPermission) return false;
  if (PLATFORM_WIDE_PERMISSIONS.has(requestedPermission)) return true;

  const [currentAppPermissions, currentAccountPermissions] = await Promise.all([
    getCurrentAppPermissionNames(),
    getCurrentAccountPermissionNames(),
  ]);

  const currentAppPermissionSet = toPermissionSet(currentAppPermissions);
  if (!currentAppPermissionSet.has(requestedPermission)) {
    return false;
  }

  return toPermissionSet(currentAccountPermissions).has(requestedPermission);
}

export async function requirePermission(permission: PermissionName | string): Promise<void> {
  const allowed = await hasPermission(permission);
  if (!allowed) {
    throw new Error(`Permission denied: ${permission}`);
  }
}

export async function requirePagePermission(permission: PermissionName | string): Promise<void> {
  const allowed = await hasPermission(permission);
  if (!allowed) {
    notFound();
  }
}

export async function canShowManagePanelLink(): Promise<boolean> {
  const [currentAppPermissions, currentAccountPermissions] = await Promise.all([
    getCurrentAppPermissionNames(),
    getCurrentAccountPermissionNames(),
  ]);

  const currentAppPermissionSet = toPermissionSet(currentAppPermissions);
  const currentAccountPermissionSet = toPermissionSet(currentAccountPermissions);

  for (const permission of currentAppPermissionSet) {
    if ((permission.startsWith('estate.') || permission.startsWith('manage.') || permission.startsWith('root.')) && currentAccountPermissionSet.has(permission)) {
      return true;
    }
  }

  return false;
}

export async function getManageLayoutPermissionState(): Promise<ManageLayoutPermissionState> {
  const currentAccountPermissionSet = toPermissionSet(await getCurrentAccountPermissionNames());
  const has = (permission: string) => currentAccountPermissionSet.has(permission);

  return {
    canAnalytics: has(PERMISSIONS.manage.analyticsView),
    canIntelListings: has(PERMISSIONS.manage.intelligenceListingsView),
    canListingView: has(PERMISSIONS.estate.listings.view),
    canListingCreate: has(PERMISSIONS.estate.listings.create),
    canListingViewOwners: has(PERMISSIONS.estate.listings.viewOwners),
    canListingViewLeads: has(PERMISSIONS.estate.listings.viewLeads),
    canListingViewLog: has(PERMISSIONS.estate.listings.viewLog),
    canListingEdit: has(PERMISSIONS.estate.listings.edit),
    canListingEditOwners: has(PERMISSIONS.estate.listings.editOwner),
    canListingEditRepresentatives: has(PERMISSIONS.estate.listings.editRepresentatives),
    canListingTransfer: has(PERMISSIONS.estate.listings.transfer),
    canRootListingsView: has(PERMISSIONS.root.listingsView),
    canCollectionView: has(PERMISSIONS.manage.propertyCollectionSelfView),
    canAccountsView: has(PERMISSIONS.manage.accountView),
    canLeadsHomeView: has(PERMISSIONS.crm.lead.view),
    canLeadsBaseView: has(PERMISSIONS.crm.lead.view),
    canLeadsMyView: has(PERMISSIONS.crm.lead.view),
    canLeadsSharedView: has(PERMISSIONS.crm.lead.view),
    canLeadsAlertsView: has(PERMISSIONS.crm.lead.view),
    canReviewsView: has(PERMISSIONS.manage.selfReviewsView),
    canAgentMapView: has(PERMISSIONS.manage.agentMapView),
    canNotificationView: has(PERMISSIONS.manage.notificationView),
  };
}
