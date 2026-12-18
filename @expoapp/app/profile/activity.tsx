import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { PageHeader } from '@/components/elements/page-header';
import { useAppTheme } from '@/components/theme/AppThemeProvider';
import { estateDatabase } from '@neup/core/database/estate';
import { Text } from '@neup/components/ui/text';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import theme from '@base/theme.json';

type ActivityRecord = {
  id: string;
  coordinates: string;
  recorded_at: string;
  sent_at: string | null;
};

// Load recent location samples saved by this device's background tracker.
function loadActivityRecords() {
  return estateDatabase.getAllSync<ActivityRecord>(
    'SELECT id, coordinates, recorded_at, sent_at FROM movement_history ORDER BY recorded_at DESC LIMIT 100',
  );
}

// Format stored ISO timestamps for the activity list.
function formatRecordedAt(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function ActivityPage() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [records, setRecords] = useState<ActivityRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshRecords = useCallback(() => {
    try {
      setRecords(loadActivityRecords());
    } catch {
      setRecords([]);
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
        <Text name="regular" style={[styles.description, { color: colors.muted }]}>Recent location records saved on this device.</Text>
        {loading ? <ActivitySkeleton colors={colors} /> : records.length ? records.map((record) => (
          <View key={record.id} style={[styles.record, { backgroundColor: colors['background-card'], borderColor: colors.border }]}>
            <Text name="title3" style={{ color: colors.text }}>{formatRecordedAt(record.recorded_at)}</Text>
            <Text name="caption" style={[styles.coordinates, { color: colors.muted }]}>{record.coordinates}</Text>
            <Text name="caption" style={{ color: colors.muted }}>{record.sent_at ? 'Synced' : 'Waiting to sync'}</Text>
          </View>
        )) : (
          <View style={[styles.empty, { backgroundColor: colors['background-card'], borderColor: colors.border }]}>
            <Text name="title3" style={{ color: colors.text }}>No activity yet</Text>
            <Text name="regular" style={[styles.emptyDescription, { color: colors.muted }]}>Location records will appear here while location sharing is enabled.</Text>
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
  title: { marginHorizontal: theme.spacing.space20 },
  description: { marginHorizontal: theme.spacing.space20, marginTop: theme.spacing.headingDescriptionGap, marginBottom: theme.spacing.space18 },
  record: { marginHorizontal: theme.spacing.space20, marginBottom: theme.spacing.space10, padding: theme.spacing.space16, borderRadius: 16, borderWidth: 1 },
  coordinates: { marginTop: theme.spacing.space6, marginBottom: theme.spacing.space4 },
  empty: { marginHorizontal: theme.spacing.space20, padding: theme.spacing.space16, borderRadius: 16, borderWidth: 1 },
  emptyDescription: { marginTop: theme.spacing.space6 },
  skeletonList: { marginHorizontal: theme.spacing.space20, gap: theme.spacing.space10 },
  skeleton: { height: 96, borderRadius: 16, borderWidth: 1 },
});
