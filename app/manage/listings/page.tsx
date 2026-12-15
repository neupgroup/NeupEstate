
import { Suspense } from 'react';
import { getAwaitingReviewItems, getPaginatedListings } from "@/services/listings";
import { getListingDrafts } from "@/services/listings/list";
import { checkAuthenticationForWeb } from "@/services/neupid/check-auth-web";
import { FilePlus2 } from "lucide-react";
import { AdminListingDraftRow, AdminListingRow } from "@/components/manage/property-row";
import { Pagination } from "@/components/manage/pagination";
import { AdminListingSearch } from "@/components/manage/admin-property-search";
import { CardGroup, CardGroupItem } from "@/components/ui/card-group";
import { Skeleton } from '@neup/components/ui/skeleton';
import { parseAdminFilter } from "@/services/intelligence/parse-admin-filter-flow";
import type { ListingFilters } from "@/types";
import { Link } from "@neup/components/ui/link";
import { PERMISSIONS } from '@/services/permission-names';;
import { getIdentity } from "@/services/neupid/get-identity";
import { getAgencyAgentMapsByAgent } from "@/services/agencies/agent-maps/service";
import { hasPermission } from "@/services/permissions";
import { notFound } from "next/navigation";
import { resolveListingCreateContext } from '@/services/listings/create/context';

const PROPERTIES_PER_PAGE = 10;
const CREATION_DRAFT_STATUSES = new Set(['creation_draft', 'creation_pending']);
const CHANGE_DRAFT_STATUSES = new Set(['changing', 'deleting']);

// Keeps the listing creation action visible in both loading and loaded card groups.
function ListingCreationCard() {
  return (
    <CardGroupItem className="overflow-hidden border-2 border-transparent transition-colors hover:border-primary/20">
      <Link href="/manage/listings/create" className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/20">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-border bg-background transition-colors group-hover:border-primary">
          <FilePlus2 className="h-6 w-6 text-muted-foreground transition-colors group-hover:text-primary" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold leading-snug transition-colors group-hover:text-primary">List a Listing</p>
          <p className="text-xs text-muted-foreground">Add a new property to your listings</p>
        </div>
      </Link>
    </CardGroupItem>
  );
}

// Mirrors the database-backed listing results while retaining the create action.
async function ListingsResultsLoading() {
  const canCreateListing = await hasPermission(PERMISSIONS.estate.listings.create);
  return ListingsResultsLoadingWithCreate(canCreateListing);
}

function ListingsResultsLoadingWithCreate(canCreateListing: boolean) {
  return (
    <div className="space-y-6" aria-label="Loading listings" aria-busy="true">
      <CardGroup padding="0px">
        {canCreateListing && <ListingCreationCard />}
        {Array.from({ length: 6 }, (_, index) => (
          <CardGroupItem key={index} className="overflow-hidden p-0">
            <div className="flex items-center gap-4 px-5 py-4">
              <Skeleton className="h-14 w-14 shrink-0 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-3 w-40 max-w-full" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
          </CardGroupItem>
        ))}
      </CardGroup>
    </div>
  );
}

function normalizePurposeFilter(value: string | undefined): 'Sale' | 'Rent' | 'Lease' | '' {
  const normalized = value?.trim().toLowerCase() || '';
  if (normalized === 'sale') return 'Sale';
  if (normalized === 'rent') return 'Rent';
  if (normalized === 'lease') return 'Lease';
  return '';
}

function normalizeListingTypeFilter(value: string | undefined): string {
  const normalized = value?.trim().toLowerCase() || '';
  if (normalized === 'house') return 'House';
  if (normalized === 'land') return 'Land';
  if (normalized === 'apartment') return 'Apartment';
  return '';
}

/*
::neup.documentation::manage-properties-page-current-user-drafts

::private

The manage listings index reads the current account's in-progress creation
flow directly from `listings`, including partial step-by-step drafts. Review
queues use linked listing logs separately. Filtered views count and paginate
the same result set they render, so status tabs do not report broader listing totals.
Users with `manage.propertyReviewView` can open the pending queue across all
accounts even when they do not have the broader root listings permission.
The `brand=<accountId>` URL param scopes the feed to listings whose property
`agency` field matches that brand account. The `account=<accountId>` URL param
scopes the feed to listings whose property `agent` field matches that agent
account. Non-root users can only request brands they are mapped to or their own
account.
`scope=all` requires `root.listings.view` and removes account/brand listing
filters while retaining those URL parameters for account-management context.

::private end
::end
*/
// Renders the static page title and search controls before listing data loads.
export default function ManageListingsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold leading-none tracking-tight">Listings</h1>
      </div>
      <Suspense fallback={
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-7 w-20 rounded-full" />)}
          </div>
        </div>
      }>
        <ListingSearchControls searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<ListingsResultsLoading />}>
        <ManageListingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

// Build permission-aware scope tokens for the current working profile.
async function ListingSearchControls({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  await checkAuthenticationForWeb();
  const identity = await getIdentity();
  const params = await searchParams ?? {};
  const canViewOwnListings = await hasPermission(PERMISSIONS.estate.listings.view);
  const canViewAllListings = await hasPermission(PERMISSIONS.root.listingsView);
  const scopeTokens: { label: string; params: Record<string, string> }[] = [];

  if (identity.authenticated && (canViewOwnListings || canViewAllListings)) {
    const workingContext = await resolveListingCreateContext({
      actorAccountId: identity.account.accountId,
      requestedWorkingProfileId: params.workingProfile,
    });
    if (workingContext.effectiveProfileId !== identity.account.accountId) {
      scopeTokens.push({
        label: workingContext.profileType === 'agency' ? 'Agency listings' : 'Working account listings',
        params: workingContext.profileType === 'agency'
          ? { brand: workingContext.effectiveProfileId }
          : { account: workingContext.effectiveProfileId },
      });
    }
  }

  if (canViewAllListings) {
    scopeTokens.push({ label: 'All properties', params: { scope: 'all' } });
  }

  return <AdminListingSearch scopeTokens={scopeTokens} />;
}

// Loads permissions, filters, drafts, counts, and listing rows for the results area.
async function ManageListingsContent({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  await checkAuthenticationForWeb();
  const identity = await getIdentity();
  const currentAccountId = identity.authenticated ? identity.account.accountId : null;
  const sp = await searchParams ?? {};
  const canViewOwnListings = await hasPermission(PERMISSIONS.estate.listings.view);
  const canViewAllListings = await hasPermission(PERMISSIONS.root.listingsView);
  const canCreateListing = await hasPermission(PERMISSIONS.estate.listings.create);
  const canViewAllAwaitingReviews = await hasPermission(PERMISSIONS.estate.listings.approvalView);
  const workingContext = currentAccountId
    ? await resolveListingCreateContext({ actorAccountId: currentAccountId, requestedWorkingProfileId: sp.workingProfile })
    : null;

  const isAllListingsView = sp.scope === 'all';
  if (isAllListingsView && !canViewAllListings) notFound();
  const currentPage   = Number(sp.page) || 1;
  const query         = sp.q        || '';
  const statusParam   = sp.status   || '';
  const sellerTypeParam = sp.sellerType || '';
  const fromAgencyParam = sp.fromAgency || '';
  const brandParam    = isAllListingsView ? '' : sp.brand?.trim() || '';
  const accountParam  = isAllListingsView ? '' : sp.account?.trim() || '';
  const purposeParam  = normalizePurposeFilter(sp.purpose);
  const propertyTypeParam = normalizeListingTypeFilter(sp.propertyType);
  const locationParam = sp.location || '';
  const minPrice      = sp.minPrice    ? Number(sp.minPrice)    : undefined;
  const maxPrice      = sp.maxPrice    ? Number(sp.maxPrice)    : undefined;
  const minBedrooms   = sp.minBedrooms ? Number(sp.minBedrooms) : undefined;
  const minBathrooms  = sp.minBathrooms? Number(sp.minBathrooms): undefined;
  const isCreationDraftsView = statusParam === 'creation_drafts';
  const isChangeDraftsView = statusParam === 'changes_drafts';
  const isActiveView = statusParam === 'active';
  if (!canViewOwnListings && !canViewAllListings && !canViewAllAwaitingReviews) {
    notFound();
  }

  let filters: ListingFilters = {};
  if (isActiveView) filters.status = 'approved';
  if (sellerTypeParam === 'owner') filters.isOwnerListing = true;
  if (sellerTypeParam === 'representative') filters.isOwnerListing = false;
  if (fromAgencyParam === '0') filters.isOwnerListing = true;
  if (fromAgencyParam === '1') filters.isOwnerListing = false;
  if (purposeParam)  filters.purpose      = [purposeParam as any];
  if (propertyTypeParam) filters.category = [propertyTypeParam as any];
  if (locationParam) filters.location     = locationParam;
  if (minPrice)      filters.minPrice     = minPrice;
  if (maxPrice)      filters.maxPrice     = maxPrice;
  if (minBedrooms)   filters.minBedrooms  = minBedrooms;
  if (minBathrooms)  filters.minBathrooms = minBathrooms;

  if (query) {
    const isRecordId = /^c[a-z0-9]{24}@base/.test(query);
    if (isRecordId)      { filters.id = query; }
    else {
      try {
        const parsed = await parseAdminFilter({ query });
        filters = { ...parsed, ...filters };
      } catch (e) { }
    }
  }

  const userDrafts = currentAccountId
    ? await getListingDrafts(currentAccountId)
    : [];
  const creationFlowDrafts = userDrafts.filter((draft) => CREATION_DRAFT_STATUSES.has(draft.status));
  const changeFlowDrafts = userDrafts.filter((draft) => CHANGE_DRAFT_STATUSES.has(draft.status));
  const creationFlowDraftListingIds = new Set(
    creationFlowDrafts
      .map((draft) => draft.propertyId)
      .filter((id): id is string => Boolean(id)),
  );
  const changeFlowDraftListingIds = new Set(
    changeFlowDrafts
      .map((draft) => draft.propertyId)
      .filter((id): id is string => Boolean(id)),
  );

  if (isChangeDraftsView) {
    const changeDraftListingIds = Array.from(changeFlowDraftListingIds);
    filters.ids = changeDraftListingIds.length ? changeDraftListingIds : ["__no_results__"];
  }

  const hasBaseFilters = Object.keys(filters).length > 0;
  const isDefaultFeed = !hasBaseFilters && !query && !statusParam;
  const shouldIncludeAwaitingReviewFeed = canViewAllAwaitingReviews && (statusParam === 'pending' || isDefaultFeed);
  const canUseGlobalListingScope = canViewAllListings || shouldIncludeAwaitingReviewFeed;
  const agencyLinks = currentAccountId ? (await getAgencyAgentMapsByAgent(currentAccountId)).filter((link) => link.status === 'accepted') : [];
  const agencyIds = agencyLinks.map((link) => link.agencyId);
  const hasConflictingScopeParams = Boolean(brandParam && accountParam);
  const scopedAgencyIds = hasConflictingScopeParams
    ? ['__no_results__']
    : canUseGlobalListingScope
      ? (brandParam ? [brandParam] : undefined)
      : brandParam
        ? (agencyIds.includes(brandParam) || (workingContext?.profileType === 'agency' && workingContext.effectiveProfileId === brandParam) ? [brandParam] : ['__no_results__'])
        : agencyIds;
  const scopedAgentAccountId = hasConflictingScopeParams
    ? '__no_results__'
    : canUseGlobalListingScope
      ? accountParam || undefined
      : accountParam
        ? (accountParam === currentAccountId || (workingContext?.profileType === 'individual' && workingContext.effectiveProfileId === accountParam) ? accountParam : '__no_results__')
        : currentAccountId ?? undefined;
  const awaitingItems = shouldIncludeAwaitingReviewFeed
    ? await getAwaitingReviewItems(500, {
        accountId: currentAccountId,
        includeAll: canViewAllAwaitingReviews,
      })
    : [];
  const awaitingReviewIds = statusParam === 'pending'
    ? Array.from(new Set(awaitingItems.map((item) => item.propertyId).filter((id): id is string => Boolean(id))))
    : [];
  const awaitingDraftRows = awaitingItems
    .filter((item) => item.kind === 'draft' && (!item.propertyId || item.status === 'creation_pending' || item.status === 'creation_draft'))
    .map((item) => ({
      id: item.id,
      propertyId: item.propertyId,
      title: item.title,
      location: item.location,
      category: item.category,
      status: item.status as 'creation_draft' | 'creation_pending' | 'changing' | 'deleting',
      modifiedOn: item.modifiedOn,
    }));
  if (statusParam === 'pending') {
    filters.ids = awaitingReviewIds.length ? awaitingReviewIds : ["__no_results__"];
  }
  const hasFilters = Object.keys(filters).length > 0;

  const paginatedListings = await getPaginatedListings({
        page: currentPage,
        limit: PROPERTIES_PER_PAGE,
        filters: hasFilters ? filters : undefined,
        includeInactive: true,
        excludeArchived: true,
        agentAccountId: hasConflictingScopeParams ? '__no_results__' : brandParam ? undefined : scopedAgentAccountId,
        agencyIds: hasConflictingScopeParams ? undefined : accountParam ? undefined : scopedAgencyIds,
      });
  const listings = paginatedListings.listings;
  const draftKindsByListingId = new Map<string, 'creation_draft' | 'creation_pending' | 'changing' | 'deleting'>();
  for (const draft of userDrafts) {
    if (draft.propertyId) draftKindsByListingId.set(draft.propertyId, draft.status);
  }
  for (const item of awaitingItems) {
    if (item.propertyId && item.status) {
      draftKindsByListingId.set(item.propertyId, item.status as 'creation_draft' | 'creation_pending' | 'changing' | 'deleting');
    }
  }
  const defaultFeedDraftRows = isDefaultFeed
    ? Array.from(
        new Map(
          [...awaitingDraftRows, ...creationFlowDrafts].map((draft) => [draft.id, draft]),
        ).values(),
      )
    : [];
  const defaultFeedDraftListingIds = new Set(
    defaultFeedDraftRows
      .map((draft) => draft.propertyId)
      .filter((id): id is string => Boolean(id)),
  );
  const pendingDraftListingIds = new Set(
    awaitingDraftRows
      .map((draft) => draft.propertyId)
      .filter((id): id is string => Boolean(id)),
  );

  const draftRows = isCreationDraftsView
    ? creationFlowDrafts
    : isChangeDraftsView
      ? changeFlowDrafts
      : statusParam === 'pending'
        ? awaitingDraftRows
      : isDefaultFeed
        ? defaultFeedDraftRows
        : [];
  const filteredListings = isCreationDraftsView
    ? []
    : isChangeDraftsView
      ? []
      : statusParam === 'pending'
        ? listings.filter((property) => !pendingDraftListingIds.has(property.id))
        : isDefaultFeed
          ? listings.filter((property) => !defaultFeedDraftListingIds.has(property.id))
          : listings.filter((property) => !creationFlowDraftListingIds.has(property.id));
  const totalCount = isCreationDraftsView
    ? draftRows.length
    : isChangeDraftsView
      ? draftRows.length
      : statusParam === 'pending'
        ? paginatedListings.totalCount + awaitingDraftRows.length
      : isDefaultFeed
        ? paginatedListings.totalCount + defaultFeedDraftRows.length - defaultFeedDraftListingIds.size
        : paginatedListings.totalCount;
  const totalPages = Math.ceil(totalCount / PROPERTIES_PER_PAGE);
  const defaultPageItems = filteredListings;
  const hasAnyRows = defaultPageItems.length > 0;

  return (
    <div className="space-y-6">
      {/* List */}
      <CardGroup padding="0px">
        {canCreateListing && <ListingCreationCard />}

        {/* Property rows */}
        {draftRows.length > 0 && (
          draftRows.map((draft) => (
            <CardGroupItem key={draft.id} className="overflow-hidden border-2 border-transparent transition-colors hover:border-primary/20">
              <AdminListingDraftRow
                draft={{
                  id: draft.id,
                  propertyId: draft.propertyId,
                  title: draft.title,
                  location: draft.location,
                  category: draft.category,
                  status: (draft.status as 'creation_draft' | 'creation_pending' | 'changing' | 'deleting') ?? 'creation_draft',
                  modifiedOn: draft.modifiedOn ?? new Date().toISOString(),
                }}
              />
            </CardGroupItem>
          ))
        )}
        {defaultPageItems.length > 0 ? (
          defaultPageItems.map((property) => (
            <CardGroupItem key={property.id} className="overflow-hidden border-2 border-transparent transition-colors hover:border-primary/20">
              <AdminListingRow
                property={property}
                draftKind={draftKindsByListingId.get(property.id)}
              />
            </CardGroupItem>
          ))
        ) : !hasAnyRows && draftRows.length === 0 ? (
          <CardGroupItem className="overflow-hidden">
            <div className="px-5 py-8 text-center text-sm text-muted-foreground">
              {hasFilters || query
                ? "No properties match your filters."
                : "No properties yet. List your first one above."}
            </div>
          </CardGroupItem>
        ) : null}
      </CardGroup>

      {totalPages > 1 && <Pagination currentPage={currentPage} totalPages={totalPages} />}
    </div>
  );
}
