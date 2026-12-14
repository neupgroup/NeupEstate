import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import logica from '@neup/logica';
import { useAuthSession } from '@neup/auth/AuthSessionProvider';
import { Text } from '@neup/components/ui/text';
import { AppPressable as Pressable } from '@/components/elements/touch-feedback';
import { BaseIcon } from '@/components/elements/base-icon';
import { HeaderStatic } from '@neup/components/ui/header';
import { getListing } from '@/data/listings';
import { useAppTheme } from '@/components/theme/AppThemeProvider';

type Lead = Record<string, any>;

// Extract lead rows from supported list response envelopes.
function leadRows(body: any): Lead[] {
  const candidates = [body?.data, body?.leads, body?.items, body?.data?.leads, body?.data?.items, body?.data?.results];
  return candidates.find(Array.isArray) ?? [];
}

// Resolve a lead's saved property criteria across current response shapes.
function leadRequirements(lead: Lead): Lead {
  const candidate = lead.requirements ?? lead.requirement ?? lead.propertyRequirements ?? lead.criteria;
  if (Array.isArray(candidate)) return candidate[0] ?? {};
  return candidate && typeof candidate === 'object' ? candidate : {};
}

// Return whether requirement criteria are compatible with the current listing.
function matchesListing(lead: Lead, listing: Lead) {
  const requirement = leadRequirements(lead);
  const listingType = String(listing.category ?? listing.type ?? '').toLowerCase();
  const wantedTypes = Array.isArray(requirement.propertyType) ? requirement.propertyType.map((value: unknown) => String(value).toLowerCase()) : [String(requirement.propertyType ?? '').toLowerCase()];
  if (wantedTypes[0] && listingType && !wantedTypes.some((value: string) => value === listingType || listingType.includes(value))) return false;
  const listingPurpose = String(Array.isArray(listing.purpose) ? listing.purpose[0] : listing.purpose ?? '').toLowerCase();
  if (requirement.purpose && listingPurpose && String(requirement.purpose).toLowerCase() !== listingPurpose) return false;
  const price = Number(listing.price?.amount ?? listing.price?.listed ?? listing.priceListed ?? listing.price);
  if (Number.isFinite(price) && requirement.minBudget != null && price < Number(requirement.minBudget)) return false;
  if (Number.isFinite(price) && requirement.maxBudget != null && price > Number(requirement.maxBudget)) return false;
  const location = JSON.stringify(listing.location ?? '').toLowerCase();
  if (requirement.location && !location.includes(String(requirement.location).toLowerCase())) return false;
  return true;
}

// Show filterable shared leads whose saved requirements fit the selected listing.
export default function ProbableLeadsPage() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { authenticated } = useAuthSession();
  const params = useLocalSearchParams<{ slug?: string | string[] }>();
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug ?? '';
  const [listing, setListing] = useState<Lead | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [leadType, setLeadType] = useState('');
  const [priority, setPriority] = useState('');
  const matches = useMemo(() => listing ? leads.filter((lead) => matchesListing(lead, listing)
    && (!leadType || String(lead.type ?? '').toUpperCase() === leadType)
    && (!priority || String(lead.priority ?? '').toUpperCase() === priority)) : [], [leads, listing, leadType, priority]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [listingResponse, leadsResponse] = await Promise.all([
          getListing(slug),
          authenticated ? logica.estate.lead.shared.list({ limit: 100, offset: 0 }) : Promise.resolve(null),
        ]);
        if (!active) return;
        const body = listingResponse.body as any;
        setListing(body?.listing ?? body?.property ?? null);
        setLeads(leadsResponse?.ok ? leadRows(leadsResponse.body) : []);
      } catch {
        if (active) { setListing(null); setLeads([]); }
      } finally {
        if (active) setLoading(false);
      }
    }
    if (slug) void load();
    return () => { active = false; };
  }, [slug, authenticated]);

  return <View style={[styles.page, { backgroundColor: colors.background }]}>
    <HeaderStatic><Pressable onPress={() => router.back()} style={styles.back}><BaseIcon name="arrow-left" size={18} color="#173d35" /><Text name="caption">Back to listing</Text></Pressable></HeaderStatic>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text name="title">Probable Leads</Text>
      <Text name="caption" style={styles.description}>Leads whose saved requirements may fit {listing?.title ?? 'this listing'}.</Text>
      {!authenticated ? <Text name="regular">Sign in to view leads for this listing.</Text> : <>
        <View style={styles.filters}>
          <Text name="caption">Additional filters (optional)</Text>
          <View style={styles.filterRow}>{[['All lead types', ''], ['Buyer', 'BUYER'], ['Tenant', 'TENANT']].map(([label, value]) => <Pressable key={value || 'all-types'} onPress={() => setLeadType(value)} style={[styles.filterChip, { borderColor: colors.border, backgroundColor: leadType === value ? colors.subtle : colors['background-card'] }]}><Text name="caption">{label}</Text></Pressable>)}</View>
          <View style={styles.filterRow}>{[['All priorities', ''], ['Low', 'LOW'], ['Medium', 'MEDIUM'], ['High', 'HIGH'], ['Urgent', 'URGENT']].map(([label, value]) => <Pressable key={value || 'all-priorities'} onPress={() => setPriority(value)} style={[styles.filterChip, { borderColor: colors.border, backgroundColor: priority === value ? colors.subtle : colors['background-card'] }]}><Text name="caption">{label}</Text></Pressable>)}</View>
        </View>
        <Text name="caption">{matches.length} matching {matches.length === 1 ? 'lead' : 'leads'}</Text>
        {loading ? <ActivityIndicator color={colors.primary} /> : matches.length ? matches.map((lead, index) => {
          const id = String(lead.id ?? lead.leadId ?? lead._id ?? index);
          const requirements = leadRequirements(lead);
          const name = `${lead.client?.firstName ?? lead.firstName ?? ''} ${lead.client?.lastName ?? lead.lastName ?? ''}`.trim() || lead.name || 'Lead';
          return <Pressable key={id} style={[styles.card, { backgroundColor: colors['background-card'], borderColor: colors.border }]} onPress={() => router.push(`/profile/leads/shared/${encodeURIComponent(id)}`)}>
            <Text name="title3">{name}</Text>
            <Text name="caption">{String(lead.type ?? 'Lead').toLowerCase()} · {String(lead.priority ?? 'medium').toLowerCase()} priority</Text>
            <Text name="regular">{[Array.isArray(requirements.propertyType) ? requirements.propertyType.join(', ') : requirements.propertyType, requirements.purpose, requirements.location, requirements.minBudget != null || requirements.maxBudget != null ? `Budget ${requirements.minBudget ?? '—'}–${requirements.maxBudget ?? '—'}` : null].filter(Boolean).join(' · ')}</Text>
          </Pressable>;
        }) : loading ? <View accessibilityLabel="Loading probable leads" style={styles.skeletonList}>{[0, 1, 2].map((item) => <View key={item} style={[styles.skeletonCard, { backgroundColor: colors['background-card'], borderColor: colors.border }]}><View style={[styles.skeletonLine, styles.skeletonName, { backgroundColor: colors.subtle }]} /><View style={[styles.skeletonLine, { backgroundColor: colors.subtle }]} /><View style={[styles.skeletonLine, styles.skeletonDetail, { backgroundColor: colors.subtle }]} /></View>)}</View> : <Text name="caption">No leads match this listing and filter set.</Text>}
      </>}
    </ScrollView>
  </View>;
}

// Keep probable-lead controls and result cards readable across device sizes.
const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { paddingTop: 20, paddingHorizontal: 20, gap: 14, paddingBottom: 40 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
  description: { marginTop: -8 },
  filters: { gap: 10, marginVertical: 4 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, paddingVertical: 8, paddingHorizontal: 12 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 16, gap: 6, marginTop: 2 },
  skeletonList: { gap: 10 },
  skeletonCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 16, gap: 10 },
  skeletonLine: { height: 12, width: '55%', borderRadius: 6 },
  skeletonName: { width: '40%', height: 18 },
  skeletonDetail: { width: '75%' },
});
