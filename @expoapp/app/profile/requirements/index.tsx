import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useCallback, useRef, useState } from 'react';
import logica from '@neup/logica';

import { Text } from '@neup/components/ui/text';
import { PageHeader } from '@/components/elements/page-header';
import theme from '@base/theme.json';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { formatNumber } from '@neup/numbering-system';
import { useNumberingSystem } from '@/components/numbering/NumberingSystemProvider';
import { CardGroup, CardGroupItem } from '@/components/elements/card-group';
const headingDescriptionGap = theme.spacing.headingDescriptionGap;

export default function Requirements() {
  const { colors } = useAppTheme();
  const { numberingSystem } = useNumberingSystem();
  const router = useRouter();
  const { refresh: refreshKey } = useLocalSearchParams<{ refresh?: string }>();
  const [requirements, setRequirements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const hasRequirements = useRef(false);
  const hasLoaded = useRef(false);
  const loadedRefreshKey = useRef<string | undefined>(undefined);

  useFocusEffect(useCallback(() => {
    if (hasLoaded.current && loadedRefreshKey.current === refreshKey) return;
    let active = true;
    hasRequirements.current = false;
    setRequirements([]);
    setLoading(true);
    setError('');
    void logica.estate.requirement.my.list({ limit: 50, offset: 0 })
      .then((response) => {
        if (!active) return;
        const body = response.body as any;
        const items = Array.isArray(body) ? body : body?.requirements ?? body?.data?.requirements ?? body?.data;
        const failed = !response.ok || body?.success === false;
        if (!failed && Array.isArray(items)) {
          hasRequirements.current = items.length > 0;
          setRequirements(items);
        }
        if (failed) {
          setError('We couldn’t load your requirements. Please try again.');
        }
      })
      .catch(() => {
        if (active) setError('We couldn’t load your requirements. Please try again.');
      })
      .finally(() => {
        if (active) {
          hasLoaded.current = true;
          loadedRefreshKey.current = refreshKey;
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [refreshKey]));

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.background }]} edges={['top']}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <PageHeader onBack={() => router.back()} backLabel="Back" />
        <View style={styles.body}>
        <Text name="title2">Your Requirements</Text>
        <Text name="regular" color={colors.muted} style={styles.intro}>
          Tell us what you need and we’ll find the best deals for you.
        </Text>

        <TouchableOpacity style={[styles.addCard, { backgroundColor: colors['accent--subtle'], borderColor: colors['accent--border'] }]} onPress={() => router.push('/profile/requirements/new')}>
          <View style={[styles.addIcon, { backgroundColor: colors.accent }]}><Text style={[styles.addIconText, { color: colors['accent--foreground'] }]}>+</Text></View>
          <View style={styles.cardCopy}>
            <Text name="title3" color={colors.text} style={styles.cardTitle}>Add a requirement</Text>
            <Text name="regular" color={colors.muted} style={styles.cardSubtitle}>Tell us what kind of property you need.</Text>
          </View>
        </TouchableOpacity>

        {loading && requirements.length === 0 && <View accessibilityLabel="Loading requirements" style={styles.skeletonList}>
          {[0, 1, 2].map((item) => <View key={item} style={[styles.requirementSkeleton, { backgroundColor: colors['background-card'], borderColor: colors.border }]}>
            <View style={[styles.skeletonLine, styles.skeletonEyebrow, { backgroundColor: colors['background--lvl2'] }]} />
            <View style={[styles.skeletonLine, styles.skeletonTitle, { backgroundColor: colors['background--lvl2'] }]} />
            <View style={[styles.skeletonLine, styles.skeletonDetails, { backgroundColor: colors['background--lvl1'] }]} />
          </View>)}
        </View>}
        {!!error && <Text name="regular" color={colors.danger} style={styles.message}>{error}</Text>}
        {!loading && !error && requirements.length === 0 && <Text name="regular" color={colors.muted} style={styles.message}>You haven’t added any requirements yet.</Text>}
        {!loading && requirements.length > 0 && <CardGroup style={styles.requirementsGroup}>{requirements.map((item) => {
          const id = item.id ?? item.requirementId ?? item._id;
          const purpose = String(item.purpose ?? 'Requirement');
          const location = typeof item.location === 'string' ? item.location : item.location?.name;
          const propertyTypes = Array.isArray(item.propertyType) ? item.propertyType.join(', ') : item.propertyType;
          const budget = [item.minBudget, item.maxBudget].filter((value) => value != null).map((value) => `NPR ${formatNumber(Number(value), numberingSystem)}`).join('–');
          const details = [propertyTypes, budget].filter(Boolean).join(' · ');
          return <CardGroupItem key={String(id)} style={styles.requirementCard}><TouchableOpacity style={styles.requirementPressable} onPress={() => router.push(`/profile/requirements/${id}`)}>
            <Text name="caption" color={colors.accent} style={styles.cardEyebrow}>{purpose.toUpperCase()}</Text>
            <Text name="title3" color={colors.text} style={styles.cardTitle}>{location ? `Property in ${location}` : 'Property requirement'}</Text>
            {!!details && <Text name="regular" color={colors.muted} style={styles.cardSubtitle}>{details}</Text>}
          </TouchableOpacity></CardGroupItem>;
        })}</CardGroup>}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  header: { paddingHorizontal: theme.spacing.space20, paddingTop: theme.spacing.space20, paddingBottom: theme.spacing.space16, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space14 },
  backButton: { width: 36, height: 36, justifyContent: 'center' },
  back: { fontSize: 35, lineHeight: 35 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space9 },
  logo: { width: 36, height: 36, borderRadius: 9 },
  headerSpace: { width: 36 },
  content: { paddingBottom: theme.spacing.space40 },
  body: { paddingHorizontal: theme.spacing.space20, paddingTop: theme.spacing.space20 },
  intro: { marginTop: headingDescriptionGap },
  addCard: { borderWidth: 1, borderRadius: 14, padding: theme.spacing.space12, marginTop: theme.spacing.space24, flexDirection: 'row', alignItems: 'center' },
  addIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  addIconText: { fontSize: 28, lineHeight: 30 },
  cardCopy: { marginLeft: theme.spacing.space12 },
  requirementsGroup: { marginTop: theme.spacing.space12 },
  requirementCard: { padding: 0 },
  requirementPressable: { padding: theme.spacing.space16 },
  cardEyebrow: {},
  cardTitle: { marginTop: theme.spacing.space5 },
  cardSubtitle: { marginTop: theme.spacing.space5 },
  skeletonList: { marginTop: theme.spacing.space12 },
  requirementSkeleton: { borderWidth: 1, borderRadius: 24, padding: theme.spacing.space16, marginTop: theme.spacing.space12 },
  skeletonLine: { height: 13, borderRadius: 7 },
  skeletonEyebrow: { width: 66, height: 10 },
  skeletonTitle: { width: '74%', height: 18, marginTop: theme.spacing.space10 },
  skeletonDetails: { width: '54%', height: 13, marginTop: theme.spacing.space8 },
  message: { marginTop: theme.spacing.space20 },
});
