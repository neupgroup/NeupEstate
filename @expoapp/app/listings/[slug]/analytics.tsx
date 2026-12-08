import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppButton as Button } from '@/components/elements/app-button';
import { Text } from '@neup/components/ui/text';
import { getListingAnalytics } from '@/services/listings';
import type { ListingAnalytics, ListingAnalyticsInterval } from '@/data/listings';

const METRICS = [
  { key: 'views', label: 'Views', description: 'Listing page views' },
  { key: 'inquiries', label: 'Leads and inquiries', description: 'People who contacted you' },
  { key: 'visitRequests', label: 'Visit requests', description: 'Requests to see the property' },
  { key: 'saves', label: 'Saves', description: 'Times people saved this listing' },
  { key: 'shares', label: 'Shares', description: 'Times people shared this listing' },
] as const;

// Render an analytics value with its recent-period comparison.
function MetricCard({ label, description, value }: { label: string; description: string; value: number }) {
  return <View style={styles.metricCard}>
    <Text name="caption" style={styles.metricLabel}>{label}</Text>
    <Text name="title" style={styles.metricValue}>{value.toLocaleString()}</Text>
    <Text name="caption" style={styles.metricDescription}>{description}</Text>
  </View>;
}

export default function ListingAnalytics() {
  const router = useRouter();
  const params = useLocalSearchParams<{ slug: string | string[] }>();
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug ?? '';
  const [analytics, setAnalytics] = useState<ListingAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [appliedInterval, setAppliedInterval] = useState<ListingAnalyticsInterval>({});

  // Fetch listing analytics for one interval and expose a retry path.
  const loadAnalytics = useCallback(async (interval: ListingAnalyticsInterval = {}) => {
    if (!slug) return;
    setError('');
    try {
      setAnalytics(await getListingAnalytics(slug, interval));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load listing analytics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [slug]);

  useEffect(() => { void loadAnalytics({}); }, [loadAnalytics]);

  // Re-fetch the currently selected date range after a pull gesture.
  function refreshAnalytics() {
    setRefreshing(true);
    void loadAnalytics(appliedInterval);
  }

  // Apply the optional date bounds with inclusive calendar-day semantics.
  function applyInterval() {
    const interval = { ...(fromDate.trim() ? { from: fromDate.trim() } : {}), ...(toDate.trim() ? { to: toDate.trim() } : {}) };
    setAppliedInterval(interval);
    setLoading(true);
    void loadAnalytics(interval);
  }

  function intervalDescription(interval: ListingAnalytics['interval']): string {
    if (appliedInterval.from && appliedInterval.to) return `${interval.from} through ${interval.to}`;
    if (appliedInterval.from) return `${interval.from} through today (${interval.to})`;
    if (appliedInterval.to) return `Beginning through ${interval.to}`;
    return `Beginning through today (${interval.to})`;
  }

  return <SafeAreaView style={styles.page} edges={['top']}>
    <StatusBar style="dark" />
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAnalytics} tintColor="#557d54" />}>
      <Button variant="outlined" style={styles.backButton} onPress={() => router.back()}><Text name="title3">‹ Back</Text></Button>
      <Text name="pageTitle" style={styles.title}>Listing analytics</Text>
      <Text name="regular" style={styles.subtitle}>{analytics?.listing.title ?? 'Track views, leads, and other activity for this listing.'}</Text>
      <View style={styles.filterCard}>
        <Text name="title3" style={styles.sectionTitle}>Date interval</Text>
        <Text name="caption" style={styles.metricDescription}>Enter dates as YYYY-MM-DD. Leave either field blank to use the interval rules.</Text>
        <View style={styles.dateFields}>
          <View style={styles.dateField}><Text name="caption" style={styles.metricLabel}>From</Text><TextInput value={fromDate} onChangeText={setFromDate} placeholder="YYYY-MM-DD" placeholderTextColor="#899792" autoCapitalize="none" style={styles.dateInput} /></View>
          <View style={styles.dateField}><Text name="caption" style={styles.metricLabel}>To</Text><TextInput value={toDate} onChangeText={setToDate} placeholder="YYYY-MM-DD" placeholderTextColor="#899792" autoCapitalize="none" style={styles.dateInput} /></View>
        </View>
        <Button variant="solid" style={styles.applyButton} disabled={loading} onPress={applyInterval}><Text name="title3" color="#d8f36a">Apply interval</Text></Button>
      </View>
      {loading ? <View style={styles.loading}><ActivityIndicator color="#557d54" /></View> : error ? <View style={styles.messageCard}><Text name="regular" style={styles.error}>{error}</Text><Button variant="outlined" style={styles.retryButton} onPress={() => { setLoading(true); void loadAnalytics(appliedInterval); }}><Text name="title3">Try again</Text></Button></View> : analytics ? <>
        <Text name="title3" style={styles.sectionTitle}>Activity · {intervalDescription(analytics.interval)}</Text>
        <View style={styles.metrics}>
          {METRICS.map(({ key, label, description }) => <MetricCard key={key} label={label} description={description} value={analytics.metrics[key]} />)}
        </View>
        <Text name="caption" style={styles.footnote}>Leads and inquiries are counted from listing inquiries. Date bounds include the full selected days.</Text>
      </> : null}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f7f9f5' },
  content: { padding: 20, paddingBottom: 40, gap: 16 },
  backButton: { alignSelf: 'flex-start' },
  title: { color: '#173d35' },
  subtitle: { color: '#70817c', lineHeight: 21 },
  sectionTitle: { color: '#173d35', marginTop: 8 },
  filterCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e9e2', borderRadius: 18, padding: 16, gap: 12 },
  dateFields: { flexDirection: 'row', gap: 12 },
  dateField: { flex: 1, gap: 6 },
  dateInput: { minHeight: 46, borderWidth: 1, borderColor: '#dce4dd', borderRadius: 11, paddingHorizontal: 10, color: '#173d35' },
  applyButton: { minHeight: 48 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metricCard: { width: '48%', minHeight: 156, flexGrow: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e9e2', borderRadius: 18, padding: 16 },
  metricLabel: { color: '#557d54', fontWeight: '700' },
  metricValue: { color: '#173d35', marginTop: 10 },
  metricDescription: { color: '#70817c', lineHeight: 18, marginTop: 4 },
  loading: { minHeight: 200, alignItems: 'center', justifyContent: 'center' },
  messageCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e9e2', borderRadius: 18, padding: 18, gap: 14 },
  error: { color: '#9b3e35' },
  retryButton: { alignSelf: 'flex-start' },
  footnote: { color: '#70817c', lineHeight: 18 },
});
