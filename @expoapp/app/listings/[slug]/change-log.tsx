import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppButton as Button } from '@/components/elements/app-button';
import { BaseIcon } from '@/components/elements/base-icon';
import { Text } from '@neup/components/ui/text';
import { getListingChangeLog } from '@/services/listings';
import type { ListingChangeLogEntry } from '@/data/listings';

// Render one historical request or approved listing update.
function ChangeLogCard({ entry, index, count }: { entry: ListingChangeLogEntry; index: number; count: number }) {
  const status = changeStatus(entry);
  const fields = entry.fields.map(humanizeField);
  return <View style={[styles.entryCard, cardPositionStyle(index, count)]}>
    <View style={styles.entryHeader}>
      <View style={styles.entryHeading}><View style={styles.entryIcon}><BaseIcon name="comments" size={18} color="#557d54" /></View><Text name="title3" style={styles.entryTitle}>{status.label}</Text></View>
      <Text name="caption" style={[styles.status, status.style]}>{status.label}</Text>
    </View>
    <Text name="caption" style={styles.meta}>{formatDate(entry.modifiedOn || entry.createdOn)}{entry.requestedBy ? ` · ${entry.requestedBy}` : ''}</Text>
    {fields.length ? <Text name="regular" style={styles.fields}>{fields.slice(0, 6).join(' · ')}{fields.length > 6 ? ` · +${fields.length - 6} more` : ''}</Text> : <Text name="caption" style={styles.fields}>No field summary is available.</Text>}
  </View>;
}

// Show loading placeholders shaped like the change log entries.
function ChangeLogSkeleton() {
  return <View style={styles.entries}>{[0, 1, 2].map((item) => <View key={item} style={[styles.entryCard, cardPositionStyle(item, 3)]}>
    <View style={styles.skeletonHeading}><View style={styles.skeletonIcon} /><View style={styles.skeletonTitle} /><View style={styles.skeletonStatus} /></View>
    <View style={styles.skeletonMeta} /><View style={styles.skeletonFields} />
  </View>)}</View>;
}

// Display the authenticated viewer's permitted listing change history.
export default function ListingChangeLogPage() {
  const router = useRouter();
  const { slug: routeSlug } = useLocalSearchParams<{ slug?: string | string[] }>();
  const slug = Array.isArray(routeSlug) ? routeSlug[0] : routeSlug ?? '';
  const [entries, setEntries] = useState<ListingChangeLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Fetch the current change history and provide retry support on failure.
  const loadChangeLog = useCallback(async () => {
    if (!slug) {
      setError('A listing identifier is required.');
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setError('');
    try {
      setEntries(await getListingChangeLog(slug));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load listing change history.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [slug]);

  useEffect(() => { void loadChangeLog(); }, [loadChangeLog]);

  // Refresh the history after a pull gesture.
  function refreshChangeLog() {
    setRefreshing(true);
    void loadChangeLog();
  }

  return <SafeAreaView style={styles.page} edges={['top']}>
    <StatusBar style="dark" />
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshChangeLog} tintColor="#557d54" />}>
      <Button variant="outlined" style={styles.backButton} onPress={() => router.back()}><Text name="title3">‹ Back</Text></Button>
      <Text name="pageTitle" style={styles.title}>Change Log</Text>
      <Text name="regular" style={styles.subtitle}>Review submitted requests and recorded updates for this listing.</Text>
      {loading ? <ChangeLogSkeleton /> : error ? <View style={styles.messageCard}>
        <Text name="regular" style={styles.error}>{error}</Text>
        <Button variant="outlined" style={styles.retryButton} onPress={() => { setLoading(true); void loadChangeLog(); }}><Text name="title3">Try again</Text></Button>
      </View> : entries.length ? <View style={styles.entries}>{entries.map((entry, index) => <ChangeLogCard key={entry.id} entry={entry} index={index} count={entries.length} />)}</View> : <View style={styles.emptyCard}>
        <View style={styles.emptyIcon}><BaseIcon name="comments" size={22} color="#557d54" /></View>
        <Text name="title3" style={styles.entryTitle}>No changes recorded yet</Text>
        <Text name="caption" style={styles.meta}>Submitted changes and approved updates will appear here.</Text>
      </View>}
    </ScrollView>
  </SafeAreaView>;
}

// Convert stored status fields into a clear label and display treatment.
function changeStatus(entry: ListingChangeLogEntry): { label: string; style: object } {
  if (entry.isApproved === true || ['approved', 'accepted'].includes(entry.status.toLowerCase())) return { label: 'Approved', style: styles.approved };
  if (entry.isApproved === false) return { label: 'Declined', style: styles.declined };
  const labels: Record<string, string> = { changing: 'Pending review', deleting: 'Deletion pending', creation_pending: 'Pending review', creating: 'Pending review', creation_draft: 'Draft' };
  return { label: labels[entry.status.toLowerCase()] ?? 'Pending review', style: styles.pending };
}

// Format an ISO timestamp for a readable change history entry.
function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

// Convert stored field keys into readable labels.
function humanizeField(field: string): string {
  return field.replace(/[._]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

// Apply grouped card corner geometry based on each entry's position.
function cardPositionStyle(index: number, count: number) {
  if (count === 1) return { borderRadius: 24 };
  if (index === 0) return { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomLeftRadius: 6, borderBottomRightRadius: 6 };
  if (index === count - 1) return { borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 };
  return { borderRadius: 6 };
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f7f9f5' },
  content: { padding: 20, paddingBottom: 40, gap: 16 },
  backButton: { alignSelf: 'flex-start' },
  title: { color: '#173d35' },
  subtitle: { color: '#70817c', lineHeight: 21 },
  entries: { gap: 4 },
  entryCard: { backgroundColor: '#fff', padding: 16, gap: 10 },
  entryHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  entryHeading: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  entryIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#eff4e9', alignItems: 'center', justifyContent: 'center' },
  entryTitle: { color: '#173d35' },
  status: { overflow: 'hidden', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  approved: { color: '#35644d', backgroundColor: '#e5f1e4' },
  declined: { color: '#9b3e35', backgroundColor: '#f8e9e5' },
  pending: { color: '#856b2a', backgroundColor: '#f6f0da' },
  meta: { color: '#70817c', lineHeight: 18 },
  fields: { color: '#173d35', lineHeight: 21 },
  messageCard: { backgroundColor: '#fff', borderRadius: 24, padding: 18, gap: 14 },
  error: { color: '#9b3e35' },
  retryButton: { alignSelf: 'flex-start' },
  emptyCard: { backgroundColor: '#fff', borderRadius: 24, padding: 20, alignItems: 'flex-start', gap: 10 },
  emptyIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#eff4e9', alignItems: 'center', justifyContent: 'center' },
  skeletonHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  skeletonIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#e5ebe5' },
  skeletonTitle: { width: '42%', height: 17, borderRadius: 8, backgroundColor: '#e5ebe5', flex: 1 },
  skeletonStatus: { width: 84, height: 26, borderRadius: 13, backgroundColor: '#e5ebe5' },
  skeletonMeta: { width: '48%', height: 13, borderRadius: 7, backgroundColor: '#e5ebe5' },
  skeletonFields: { width: '76%', height: 16, borderRadius: 8, backgroundColor: '#e5ebe5' },
});
