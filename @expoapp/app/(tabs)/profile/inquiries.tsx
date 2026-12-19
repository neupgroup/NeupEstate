import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppPressable as Pressable } from '@/components/elements/touch-feedback';
import { PageHeader } from '@/components/elements/page-header';
import { BaseIcon } from '@/components/elements/base-icon';
import { CardGroup, CardGroupItem } from '@/components/elements/card-group';
import { Text } from '@neup/components/ui/text';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { getAccountInquiries } from '@/services/inquiries';
import type { AccountInquiry } from '@/data/inquiries';

// Display inquiry details in one grouped profile card.
function InquiryCard({ inquiry }: { inquiry: AccountInquiry }) {
  const { colors } = useAppTheme();
  return <CardGroupItem style={styles.inquiryCard}>
    <View style={styles.header}>
      <View style={[styles.icon, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name="comments" size={19} color={colors.accent} /></View>
      <View style={styles.headerText}>
        <Text name="title3" color={colors.text} style={styles.propertyTitle}>{inquiry.propertyTitle || 'Property inquiry'}</Text>
        <Text name="caption" color={colors.muted} style={styles.meta}>{inquiry.name} · {formatDate(inquiry.createdAt)}</Text>
      </View>
      <Text name="caption" style={[styles.status, inquiry.status.toLowerCase() === 'new' ? [styles.newStatus, { backgroundColor: colors['warning--subtle'], color: colors['warning--text'] }] : [styles.otherStatus, { backgroundColor: colors['success--subtle'], color: colors['success--text'] }]]}>{inquiry.status}</Text>
    </View>
    <Text name="regular" color={colors.text} style={styles.question}>{inquiry.question || 'No message provided.'}</Text>
    <View style={styles.contactRow}>
      {inquiry.email ? <Text name="caption" color={colors.accent} style={styles.contact}>{inquiry.email}</Text> : null}
      {inquiry.phone ? <Text name="caption" color={colors.accent} style={styles.contact}>{inquiry.phone}</Text> : null}
    </View>
  </CardGroupItem>;
}

// Show inquiry row placeholders using the same layout as loaded inquiry cards.
function InquirySkeleton() {
  const { colors } = useAppTheme();
  return <CardGroupItem style={styles.inquiryCard}>
    <View style={styles.header}><View style={[styles.skeletonIcon, { backgroundColor: colors['background--lvl2'] }]} /><View style={styles.headerText}><View style={[styles.skeletonTitle, { backgroundColor: colors['background--lvl2'] }]} /><View style={[styles.skeletonMeta, { backgroundColor: colors['background--lvl1'] }]} /></View><View style={[styles.skeletonStatus, { backgroundColor: colors['background--lvl2'] }]} /></View>
    <View style={[styles.skeletonQuestion, { backgroundColor: colors['background--lvl2'] }]} /><View style={[styles.skeletonContact, { backgroundColor: colors['background--lvl1'] }]} />
  </CardGroupItem>;
}

// Load and render inquiries received for the signed-in user's listings.
export default function ProfileInquiries() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [inquiries, setInquiries] = useState<AccountInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Request the account's latest inquiries and keep errors retryable.
  const loadInquiries = useCallback(async () => {
    setError('');
    try {
      setInquiries(await getAccountInquiries());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load inquiries.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void loadInquiries(); }, [loadInquiries]);

  // Refresh the inquiry list after a pull gesture.
  function refreshInquiries() {
    setRefreshing(true);
    void loadInquiries();
  }

  return <View style={[styles.page, { backgroundColor: colors.background }]}>
    <PageHeader onBack={() => router.back()} />
    <Text name="title" color={colors.text} style={styles.title}>Inquiries</Text>
    <Text name="regular" color={colors.muted} style={styles.subtitle}>Messages received about properties you represent.</Text>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshInquiries} tintColor={colors.accent} />}>
      {loading ? <CardGroup>{[0, 1, 2].map((item) => <InquirySkeleton key={item} />)}</CardGroup> : error ? <View style={[styles.messageCard, { backgroundColor: colors['background-card'], borderColor: colors.border }]}>
        <Text name="regular" color={colors.danger} style={styles.error}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={() => { setLoading(true); void loadInquiries(); }} style={styles.retry}><Text name="title3">Try again</Text></Pressable>
      </View> : inquiries.length ? <CardGroup>{inquiries.map((inquiry) => <InquiryCard key={inquiry.id} inquiry={inquiry} />)}</CardGroup> : <View style={[styles.emptyCard, { backgroundColor: colors['background-card'], borderColor: colors.border }]}>
        <View style={[styles.icon, { backgroundColor: colors['accent--subtle'] }]}><BaseIcon name="comments" size={20} color={colors.accent} /></View>
        <Text name="title3" color={colors.text} style={styles.propertyTitle}>No inquiries yet</Text>
        <Text name="caption" color={colors.muted} style={styles.meta}>Inquiries for your listings will appear here.</Text>
      </View>}
    </ScrollView>
  </View>;
}

// Format inquiry timestamps consistently for profile list rows.
function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  title: { marginHorizontal: 20 },
  subtitle: { marginHorizontal: 20, marginTop: 6, lineHeight: 21 },
  content: { padding: 20, paddingBottom: 36 },
  inquiryCard: { padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, gap: 4 },
  propertyTitle: {},
  meta: { lineHeight: 18 },
  status: { overflow: 'hidden', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, textTransform: 'capitalize' },
  newStatus: {},
  otherStatus: {},
  question: { lineHeight: 21 },
  contactRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  contact: {},
  skeletonIcon: { width: 40, height: 40, borderRadius: 20 },
  skeletonTitle: { width: '72%', height: 16, borderRadius: 8 },
  skeletonMeta: { width: '56%', height: 12, borderRadius: 6 },
  skeletonStatus: { width: 54, height: 24, borderRadius: 12 },
  skeletonQuestion: { width: '92%', height: 15, borderRadius: 8 },
  skeletonContact: { width: '48%', height: 12, borderRadius: 6 },
  messageCard: { borderWidth: 1, borderRadius: 24, padding: 18, gap: 14 },
  error: {},
  retry: { alignSelf: 'flex-start', paddingVertical: 8 },
  emptyCard: { borderWidth: 1, borderRadius: 24, padding: 20, gap: 10 },
});
