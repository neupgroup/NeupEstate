import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useUserInfo } from '@neup/auth/auth';
import { Text } from '@neup/components/ui/text';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { AppPressable } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { CardGroup, CardGroupItem } from '@/components/elements/card-group';
import { PageHeader } from '@/components/elements/page-header';
import { deleteMovementHistory, getMovementHistory, type MovementHistoryEntry } from '@/data/movement-history';
import { deleteServerMovementHistory, listMovementHistory } from '@/services/movement-history/list';
import theme from '@base/theme.json';

type LocationRecord = MovementHistoryEntry & { source: 'device' | 'server' };

// Format one recorded timestamp for the user's activity list.
function formatTimestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

// Load device-local and server-synced location records for the active profile.
export default function LocationActivityPage() {
  const router = useRouter();
  const user = useUserInfo();
  const ownerId = user.isAuthenticated ? user.account.id : '';
  const { colors } = useAppTheme();
  const [records, setRecords] = useState<LocationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refreshRecords = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const localRecords = ownerId ? getMovementHistory(ownerId) : [];
      const serverRecords = ownerId ? await listMovementHistory(ownerId) : [];
      const byId = new Map<string, LocationRecord>();
      localRecords.forEach((record) => byId.set(record.id, { ...record, source: 'device' }));
      serverRecords.forEach((record) => byId.set(record.id, {
        id: record.id, account_id: ownerId, owner_id: record.ownerId, device_id: record.deviceId,
        coordinates: record.coordinates, positional_info: '[]', activity: '[]', device_info: '[]',
        recorded_at: record.recordedAt, sent_at: record.receivedAt, source: 'server',
      }));
      setRecords([...byId.values()].sort((first, second) => second.recorded_at.localeCompare(first.recorded_at)));
    } catch {
      setRecords(ownerId ? getMovementHistory(ownerId).map((record) => ({ ...record, source: 'device' })) : []);
      setError('Server activity could not be loaded. Showing records saved on this device.');
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => { void refreshRecords(); }, [refreshRecords]);

  // Remove the server copy first, then clear its device cache.
  async function removeRecord(record: LocationRecord) {
    try {
      if (record.sent_at) await deleteServerMovementHistory(record.id);
      deleteMovementHistory(record.id);
      setRecords((current) => current.filter(({ id }) => id !== record.id));
    } catch {
      setError('Could not remove this location record from the server.');
    }
  }

  return <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]} edges={['top']}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refreshRecords()} tintColor={colors.accent} />}>
      <PageHeader onBack={() => router.back()} />
      <Text name="title" style={[styles.title, { color: colors.text }]}>Location Activity</Text>
      <Text name="regular" style={[styles.description, { color: colors.muted }]}>Location records saved on this device and synced to your account.</Text>
      <CardGroup style={styles.cards} padding={0}>
        <CardGroupItem style={styles.cardItem}><AppPressable style={styles.categoryCard} accessibilityRole="button" onPress={() => router.push('/maps')}>
          <View style={[styles.categoryIcon, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name="location" size={19} color={colors.accent} /></View>
          <View style={styles.categoryCopy}><Text name="title3" color={colors.text}>View activity in Maps</Text><Text name="caption" color={colors.muted}>See your recorded locations on a map.</Text></View>
          <BaseIcon name="arrow-left" rotation={180} size={16} color={colors.accent} />
        </AppPressable></CardGroupItem>
        {error ? <CardGroupItem style={styles.errorCard}><Text name="caption" style={{ color: colors.accent }}>{error}</Text></CardGroupItem> : null}
        {loading ? [0, 1, 2].map((key) => <CardGroupItem key={key} style={styles.skeleton}><View style={[styles.skeletonTitle, { backgroundColor: colors.subtle }]} /><View style={[styles.skeletonMeta, { backgroundColor: colors.subtle }]} /></CardGroupItem>) : records.length ? records.map((record) => <CardGroupItem key={record.id} style={styles.record}>
          <View style={styles.recordCopy}><Text name="title3" color={colors.text}>{formatTimestamp(record.recorded_at)}</Text><Text name="caption" color={colors.muted}>{record.coordinates} · {record.sent_at ? 'Synced' : 'On this device'}</Text></View>
          <AppPressable style={styles.removeButton} accessibilityRole="button" accessibilityLabel="Remove location activity" onPress={() => void removeRecord(record)}><Text name="caption" color={colors.accent}>Remove</Text></AppPressable>
        </CardGroupItem>) : <CardGroupItem style={styles.empty}><Text name="title3" color={colors.text}>No location activity yet</Text><Text name="caption" color={colors.muted}>Recorded locations will appear here.</Text></CardGroupItem>}
      </CardGroup>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1 }, content: { paddingBottom: theme.spacing.space35 }, title: { marginHorizontal: theme.spacing.space20 },
  description: { marginHorizontal: theme.spacing.space20, marginTop: theme.spacing.headingDescriptionGap, marginBottom: theme.spacing.space18 },
  cards: { marginHorizontal: theme.spacing.space20 }, cardItem: { padding: 0 },
  categoryCard: { padding: theme.spacing.space14, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 },
  categoryIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }, categoryCopy: { flex: 1, gap: theme.spacing.space3 },
  record: { padding: theme.spacing.space14, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space10 },
  recordCopy: { flex: 1, gap: theme.spacing.space5 }, removeButton: { padding: theme.spacing.space8 }, empty: { padding: theme.spacing.space16, gap: theme.spacing.space6 },
  skeleton: { height: 72, justifyContent: 'center', gap: theme.spacing.space10 }, skeletonTitle: { width: '48%', height: 14, borderRadius: 7 }, skeletonMeta: { width: '30%', height: 10, borderRadius: 5 },
  errorCard: { paddingHorizontal: theme.spacing.space14, paddingVertical: theme.spacing.space8 },
});
