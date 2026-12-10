import { getAuthenticatedMeData } from '@/services/auth/me';
import { getManageLayoutPermissionState } from '@/services/permissions';
import { ManageLayoutClient } from './layout.client';
import Link from 'next/link';
import identity from '@base/identity.json';

// Load management permissions and profile data for the client layout.
export default async function ManageLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const {
    canDashboard,
    canAnalytics,
    canIntelListings,
    canListingView,
    canRootListingsView,
    canCollectionView,
    canLeadsHomeView,
    canLeadsBaseView,
    canLeadsMyView,
    canLeadsSharedView,
    canLeadsAlertsView,
    canReviewsView,
    canNotificationView,
  } = await getManageLayoutPermissionState();
  const user = await getAuthenticatedMeData();
  const brand = (
    <Link href="/home" className="flex min-w-0 items-center gap-2 font-semibold text-foreground" aria-label={`${identity.name} home`}>
      <img src="https://cdn.neupgroup.com/neupestate/logo.png" alt="" className="h-9 w-9 shrink-0 object-contain" />
      <span className="truncate">{identity.name}</span>
    </Link>
  );

  const permissions = {
    '/manage': canDashboard,
    '/manage/analytics': canAnalytics,
    '/manage/intelligence': canIntelListings,
    '/manage/intelligence/listings': canIntelListings,
    '/manage/intelligence/updates': canIntelListings,
    '/manage/intelligence/criterias': canIntelListings,
    '/manage/competitors': canIntelListings,
    '/manage/competitors/listings': canIntelListings,
    '/manage/competitors/sales': canIntelListings,
    '/manage/competitors/activity': canIntelListings,
    '/manage/search/cache': canIntelListings,
    '/manage/listings': canListingView || canRootListingsView,
    '/manage/collection': canCollectionView,
    '/manage/collections': canCollectionView,
    '/manage/leads': canLeadsHomeView,
    '/manage/leads/add': canLeadsHomeView,
    '/manage/leads/base': canLeadsBaseView,
    '/manage/leads/my': canLeadsMyView,
    '/manage/leads/shared': canLeadsSharedView,
    '/manage/leads/alerts': canLeadsAlertsView,
    '/manage/reviews': canReviewsView,
    '/manage/notifications': canNotificationView,
  };

  return (
    <ManageLayoutClient
      permissions={permissions}
      brand={brand}
      profile={{
        displayName: user?.displayName ?? null,
        displayImage: user?.displayImage ?? null,
        neupId: user?.neupId ?? null,
        workingProfile: user?.workingProfile ?? null,
      }}
    >
      {children}
    </ManageLayoutClient>
  );
}
