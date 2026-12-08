import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import { PageHeader } from '@/components/elements/page-header';
import { ProfilePropertyCard, ProfilePropertySkeletonCard, type ProfileProperty } from '@/components/elements/profile-property-card';
import { SignInPromptCard } from '@/components/elements/sign-in-prompt-card';
import theme from '@base/theme.json';
const headingDescriptionGap = theme.spacing.headingDescriptionGap;

type ProfilePropertiesListProps = {
  kind: 'listed' | 'mine' | 'saved';
  properties: ProfileProperty[];
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: string | null;
  isAuthenticated: boolean;
  onBack: () => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onSelect: (property: ProfileProperty) => void;
};

// Render profile listing data supplied by the route without loading or transforming it.
export function ProfilePropertiesList({
  kind,
  properties,
  loading,
  refreshing,
  loadingMore,
  error,
  isAuthenticated,
  onBack,
  onRefresh,
  onLoadMore,
  onSelect,
}: ProfilePropertiesListProps) {
  const title = kind === 'listed' ? 'Listed properties' : kind === 'mine' ? 'My properties' : 'Saved properties';
  const subtitle = kind === 'listed' ? 'Properties you have listed' : kind === 'mine' ? 'Properties you own' : 'Your shortlist, all in one place';
  const emptyMessage = kind === 'listed' ? 'You have not listed any properties yet.' : kind === 'mine' ? 'You do not have any owner-listed properties yet.' : 'You have no saved properties yet.';
  const signInTitle = kind === 'listed' ? 'Sign In/Up to view listed properties.' : kind === 'mine' ? 'Sign In/Up to view your properties.' : 'Sign In/Up to view saved properties.';

  return (
    <View style={styles.page}>
      <PageHeader onBack={onBack} />
      <Text name="title" style={styles.title}>{title}</Text>
      <Text name="regular" style={styles.subtitle}>{subtitle}</Text>
      {loading && properties.length === 0 ? (
        <View style={styles.skeletonList}>{Array.from({ length: 3 }, (_, index) => <ProfilePropertySkeletonCard key={index} />)}</View>
      ) : !isAuthenticated ? (
        <SignInPromptCard title={signInTitle} description="Sign In/Up to manage your properties and saved homes." />
      ) : error && properties.length === 0 ? (
        <View style={styles.center}><Text name="regular" style={styles.emptyText}>{error}</Text></View>
      ) : (
        <FlatList
          data={properties}
          keyExtractor={(property) => property.id}
          contentContainerStyle={[styles.list, properties.length === 0 && styles.emptyList]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          onEndReached={onLoadMore}
          onEndReachedThreshold={0.45}
          ListEmptyComponent={<Text name="regular" style={styles.emptyText}>{error || emptyMessage}</Text>}
          ListFooterComponent={loadingMore ? <ProfilePropertySkeletonCard /> : undefined}
          renderItem={({ item }) => <ProfilePropertyCard property={item} onPress={() => onSelect(item)} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#ffffff' },
  title: { marginHorizontal: theme.spacing.space20 },
  subtitle: { marginHorizontal: theme.spacing.space20, marginTop: headingDescriptionGap, color: '#71817b' },
  list: { padding: theme.spacing.space20, paddingTop: theme.spacing.space20, paddingBottom: theme.spacing.space35 },
  emptyList: { flexGrow: 1, justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.space24 },
  skeletonList: { padding: theme.spacing.space20, paddingTop: theme.spacing.space20, paddingBottom: theme.spacing.space35 },
  emptyText: { color: '#87958f', textAlign: 'center' },
});
