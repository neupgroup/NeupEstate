import { AppPressable } from '@/components/elements/touch-feedback';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { estateDatabase, getStoredProperty } from '@neup/core/database/estate';
import { Text } from '@neup/components/ui/text';
import { PageHeader } from '@/components/elements/page-header';
import { ProfilePropertyCard } from '@/components/elements/profile-property-card';
import theme from '@base/theme.json';
import { useAppTheme } from '@/components/theme/AppThemeProvider';
import { listingPath } from '@/components/elements/listing-route';

type RecentProperty = Record<string, any> & { id: string };
type RecentView = { activity_on: string };
const RECENT_LISTING_LIMIT = 30;

// Read distinct recently viewed listing IDs in the order they were viewed.
function getRecentListingIds(): string[] {
  const views = estateDatabase.getAllSync<RecentView>(
    `SELECT activity_on FROM activities
     WHERE activity_type = 'property.view'
     ORDER BY rowid DESC`,
  );
  return [...new Set(views.map((view) => view.activity_on).filter(Boolean))].slice(0, RECENT_LISTING_LIMIT);
}

// Resolve recent listing IDs from the local cache written by the listing screen.
function loadRecentProperties(): RecentProperty[] {
  return getRecentListingIds()
    .map((listingId) => getStoredProperty(listingId))
    .filter((property): property is Record<string, any> => property !== null)
    .map((property) => ({ ...property, id: String(property.id) }));
}

export default function Recents() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [properties, setProperties] = useState<RecentProperty[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load recent views and support pull-to-refresh.
  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setProperties(loadRecentProperties());
    } catch {
      setError('Unable to load recently viewed listings.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <View style={[styles.page, { backgroundColor: colors.background }]}>
      <PageHeader onBack={() => router.back()} />
      <Text name="title" style={styles.title}>Recently viewed</Text>
      <Text name="regular" style={styles.subtitle}>Homes you’ve looked at lately</Text>
      {loading && properties.length === 0 ? (
        <View style={styles.center}><ActivityIndicator size="small" color="#173d35" /></View>
      ) : (
        <FlatList
          data={properties}
          keyExtractor={(property) => property.id}
          contentContainerStyle={[styles.list, properties.length === 0 && styles.emptyList]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
          ListEmptyComponent={<Text name="regular" style={styles.emptyText}>{error || 'You have not viewed any listings yet.'}</Text>}
          renderItem={({ item }) => (
            <AppPressable accessibilityRole="button" onPress={() => router.push(listingPath(item))}>
              <ProfilePropertyCard property={item} onPress={() => router.push(listingPath(item))} />
            </AppPressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  title: { marginHorizontal: theme.spacing.space20 },
  subtitle: { marginHorizontal: theme.spacing.space20, marginTop: theme.spacing.headingDescriptionGap, color: '#71817b' },
  list: { padding: theme.spacing.space20, paddingTop: theme.spacing.space20, paddingBottom: theme.spacing.space35 },
  emptyList: { flexGrow: 1, justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.space24 },
  emptyText: { color: '#87958f', textAlign: 'center' },
});
