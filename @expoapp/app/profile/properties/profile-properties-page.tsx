import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useAuthSession } from '@neup/auth/AuthSessionProvider';
import { useUserInfo } from '@neup/auth/auth';
import { getListing, listAccountListings, listSavedListings, normalizeListing } from '@/data/listings';
import { getStoredProperty } from '@neup/core/database/estate';
import { ProfilePropertiesList } from '@/components/elements/profile-properties-list';
import type { ProfileProperty } from '@/components/elements/profile-property-card';
import { listingPath } from '@/components/elements/listing-route';

type PropertyKind = 'listed' | 'mine' | 'saved';
type PropertyRecord = Record<string, any> & { id: string };
const PAGE_SIZE = 15;

// Extract listing records from the supported saved-list response envelopes.
function collectionRecords(body: any): any[] | null {
  const candidates = [body?.data, body?.saved, body?.savedProperties, body?.properties, body?.data?.saved, body?.data?.savedProperties, body?.data?.properties];
  return candidates.find(Array.isArray) ?? null;
}

// Resolve a saved record to its embedded or canonical listing details.
async function resolveSavedProperty(record: any): Promise<PropertyRecord | null> {
  const identifier = record.slug ?? record.propertyId ?? record.property_id ?? record.property?.slug;
  if (identifier == null) return null;
  const embeddedProperty = record.property && typeof record.property === 'object' ? record.property : null;
  if (embeddedProperty) return { ...embeddedProperty, id: String(embeddedProperty.id ?? identifier) } as PropertyRecord;
  try {
    const listingSlug = String(identifier);
    const response = await getListing(listingSlug);
    const body = response.body as any;
    const property = body?.property ?? body?.listing ?? body?.data?.property ?? body?.data?.listing ?? body?.data;
    if (response.ok && property && typeof property === 'object' && property.slug) return normalizeListing(property) as PropertyRecord;
  } catch {
    // A saved identifier may still resolve from the local listing cache.
  }
  const storedId = String(identifier).split('--').pop() ?? String(identifier);
  const stored = getStoredProperty(storedId);
  return stored ? { ...stored, id: String(stored.id), slug: String(identifier) } as PropertyRecord : null;
}

// Validate and format saved-list API records for the property cards.
async function loadSavedProperties(offset: number) {
  const response = await listSavedListings({ limit: PAGE_SIZE, offset });
  const body = response.body as any;
  const rows = response.ok && body?.success !== false ? collectionRecords(body) : null;
  if (!rows) throw new Error(body?.error || 'Unable to load saved properties.');
  const loaded = await Promise.all(rows.map(resolveSavedProperty));
  return {
    properties: loaded.filter((property): property is PropertyRecord => Boolean(property)),
    nextOffset: offset + rows.length,
    hasMore: typeof body?.pagination?.hasMore === 'boolean' ? body.pagination.hasMore : rows.length === PAGE_SIZE,
  };
}

// Validate and format account-owned or listed records for the property cards.
async function loadAccountProperties(accountId: string, kind: Exclude<PropertyKind, 'saved'>, offset: number) {
  const response = await listAccountListings(accountId, kind === 'mine' ? 'owned' : 'listed', { limit: PAGE_SIZE, offset });
  const rows = response.ok && Array.isArray(response.body?.listings) ? response.body.listings as PropertyRecord[] : null;
  if (!rows) throw new Error(response.body?.error || `Unable to load ${kind} properties.`);
  const properties = rows.filter((item) => item?.slug || item?.id).map(normalizeListing) as PropertyRecord[];
  return { properties, nextOffset: offset + properties.length, hasMore: properties.length === PAGE_SIZE };
}

// Own profile property loading and pagination, then pass display-ready state to the list component.
export function ProfilePropertiesPage({ kind }: { kind: PropertyKind }) {
  const router = useRouter();
  const user = useUserInfo();
  const { loading: accountLoading } = useAuthSession();
  const accountId = user.isAuthenticated ? user.account.id : null;
  const [properties, setProperties] = useState<ProfileProperty[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offset = useRef(0);
  const hasMore = useRef(true);
  const requestActive = useRef(false);

  const load = useCallback(async (refresh = false) => {
    if (requestActive.current || accountLoading) return;
    if (!accountId) {
      setProperties([]);
      setError(null);
      setLoading(false);
      return;
    }
    if (!refresh && !hasMore.current) return;
    requestActive.current = true;
    if (refresh) {
      setRefreshing(true);
      offset.current = 0;
      hasMore.current = true;
    } else if (offset.current > 0) setLoadingMore(true);
    else setLoading(true);
    setError(null);

    try {
      const requestOffset = refresh ? 0 : offset.current;
      const result = kind === 'saved'
        ? await loadSavedProperties(requestOffset)
        : await loadAccountProperties(accountId, kind, requestOffset);
      setProperties((current) => refresh || requestOffset === 0 ? result.properties : [...current, ...result.properties]);
      offset.current = result.nextOffset;
      hasMore.current = result.hasMore;
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load properties.');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
      requestActive.current = false;
    }
  }, [accountId, accountLoading, kind]);

  // Load the selected collection after authentication resolves or the route kind changes.
  useEffect(() => {
    if (!accountLoading) void load(true);
  }, [accountLoading, kind, load]);

  // Request the next page when the list reaches its end.
  const loadNextPage = () => {
    if (hasMore.current && !requestActive.current) void load(false);
  };

  return (
    <ProfilePropertiesList
      kind={kind}
      properties={properties}
      loading={loading || accountLoading}
      refreshing={refreshing}
      loadingMore={loadingMore}
      error={error}
      isAuthenticated={Boolean(accountId)}
      onBack={() => router.back()}
      onRefresh={() => void load(true)}
      onLoadMore={loadNextPage}
      onSelect={(property) => router.push({ pathname: listingPath(property), params: kind === 'listed' ? { source: 'profile.properties.listed' } : undefined })}
    />
  );
}
