import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { PageHeader } from '@/components/elements/page-header';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { Text } from '@neup/components/ui/text';
import { useRouter } from 'expo-router';
import { AppPressable } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { listAccountActivities, type AccountActivity } from '@/services/activities/list';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import theme from '@base/theme.json';

// Format an activity timestamp for the account activity list.
function formatRecordedAt(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

// Present stored activity keys as readable labels.
function formatActivityTitle(value: string) {
  return value.split('.').map((part) => part.replaceAll('_', ' ')).join(' · ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// Read optional page and listing context from a stored activity details object.
function activityDescription(details: unknown) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return '';
  const values = details as Record<string, unknown>;
  const page = typeof values.page === 'string' ? values.page : '';
  const propertyId = typeof values.propertyId === 'string' ? values.propertyId : '';
  return [page, propertyId ? `Listing ${propertyId}` : ''].filter(Boolean).join(' · ');
}

export default function ActivityPage() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [records, setRecords] = useState<AccountActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refreshRecords = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setRecords(await listAccountActivities());
    } catch {
      setRecords([]);
      setError('Activity is unavailable right now. Pull down to try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshRecords();
  }, [refreshRecords]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refreshRecords} tintColor={colors.accent} />}
      >
        <PageHeader onBack={() => router.back()} />
        <Text name="title" style={[styles.title, { color: colors.text }]}>Activity</Text>
        <Text name="regular" style={[styles.description, { color: colors.muted }]}>Recent activity recorded for your account.</Text>
        <AppPressable style={[styles.locationActivityCard, { backgroundColor: colors['background-card'], borderColor: colors.border }]} accessibilityRole="button" onPress={() => router.push('/activity/location')}>
          <View style={[styles.locationActivityIcon, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name="location" size={19} color={colors.accent} /></View>
          <View style={styles.locationActivityCopy}><Text name="title3" color={colors.text}>Location Activity</Text><Text name="caption" color={colors.muted}>View location activity from this device and your account.</Text></View>
          <BaseIcon name="arrow-left" rotation={180} size={16} color={colors.accent} />
        </AppPressable>
        {error ? <Text name="caption" style={[styles.error, { color: colors.accent }]}>{error}</Text> : null}
        {loading ? <ActivitySkeleton colors={colors} /> : records.length ? records.map((record) => (
          <View key={record.id} style={[styles.record, { backgroundColor: colors['background-card'], borderColor: colors.border }]}>
            <Text name="title3" style={{ color: colors.text }}>{formatActivityTitle(record.title)}</Text>
            <Text name="caption" style={[styles.coordinates, { color: colors.muted }]}>{formatRecordedAt(record.activityOn)}</Text>
            {activityDescription(record.details) ? <Text name="caption" style={{ color: colors.muted }}>{activityDescription(record.details)}</Text> : null}
          </View>
        )) : (
          <View style={[styles.empty, { backgroundColor: colors['background-card'], borderColor: colors.border }]}>
            <Text name="title3" style={{ color: colors.text }}>No activity yet</Text>
            <Text name="regular" style={[styles.emptyDescription, { color: colors.muted }]}>Your account activity will appear here as you use the app.</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// Keep list placeholders visually consistent while the local query initializes.
function ActivitySkeleton({ colors }: { colors: ReturnType<typeof useAppTheme>['colors'] }) {
  return <View accessibilityLabel="Loading activity" style={styles.skeletonList}>
    {Array.from({ length: 4 }, (_, index) => <View key={index} style={[styles.skeleton, { backgroundColor: colors.subtle, borderColor: colors.border }]} />)}
  </View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingBottom: theme.spacing.space35 },
  locationActivityCard: { marginHorizontal: theme.spacing.space20, marginBottom: theme.spacing.space18, padding: theme.spacing.space14, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 },
  locationActivityIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  locationActivityCopy: { flex: 1, gap: theme.spacing.space3 },
  title: { marginHorizontal: theme.spacing.space20 },
  description: { marginHorizontal: theme.spacing.space20, marginTop: theme.spacing.headingDescriptionGap, marginBottom: theme.spacing.space18 },
  record: { marginHorizontal: theme.spacing.space20, marginBottom: theme.spacing.space10, padding: theme.spacing.space16, borderRadius: 16, borderWidth: 1 },
  coordinates: { marginTop: theme.spacing.space6, marginBottom: theme.spacing.space4 },
  empty: { marginHorizontal: theme.spacing.space20, padding: theme.spacing.space16, borderRadius: 16, borderWidth: 1 },
  emptyDescription: { marginTop: theme.spacing.space6 },
  error: { marginHorizontal: theme.spacing.space20, marginBottom: theme.spacing.space12 },
  skeletonList: { marginHorizontal: theme.spacing.space20, gap: theme.spacing.space10 },
  skeleton: { height: 96, borderRadius: 16, borderWidth: 1 },
});
