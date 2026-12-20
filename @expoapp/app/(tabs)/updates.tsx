import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { StatusBar } from 'expo-status-bar';
import { Animated, NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '@neup/components/ui/text';
import { useAuthSession } from '@neup/auth/AuthSessionProvider';
import { runApi } from '@neup/core/infrastructure/api';
import { getErrorMessage } from '@neup/core/error-messages';
import { useEffect, useRef, useState } from 'react';
import theme from '@base/theme.json';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { BaseIcon, type BaseIconName } from '@/components/elements/base-icon';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import { SignInPromptCard } from '@/components/elements/sign-in-prompt-card';
import { CardGroup, CardGroupItem, useCardGroupItemStyle } from '@/components/elements/card-group';
import { useTabReselect } from '@/data/tab-reselect';

const updatesPath = '/bridge/api.v1/notification/me';

type Update = { id: string; title: string; message: string; type: string; read: boolean; createdAt: string; detail: string | null };
type UpdatesResponse = { success?: boolean; notifications?: unknown[] };

// Keep each server notification represented by one card.
function uniqueUpdates(updates: Update[]): Update[] {
  const seenIds = new Set<string>();
  return updates.filter((update) => {
    if (seenIds.has(update.id)) return false;
    seenIds.add(update.id);
    return true;
  });
}

// Convert API notification values to safe display strings before rendering them.
function displayText(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const fields = value as Record<string, unknown>;
    for (const key of ['message', 'description', 'title', 'text']) {
      if (typeof fields[key] === 'string') return fields[key] as string;
    }
  }
  return null;
}

// Normalize loosely shaped notification data into the card's display model.
function normalizeUpdate(value: unknown, index: number): Update | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  const text = (field: unknown, fallback: string) => displayText(field) ?? fallback;
  const id = displayText(item.id ?? item.notificationId);
  return {
    id: id ?? `notification-${index}`,
    title: text(item.title, 'Account update'),
    message: text(item.message, ''),
    type: text(item.type, 'update'),
    read: item.read === true,
    createdAt: text(item.createdAt, ''),
    detail: displayText(item.detail),
  };
}

// Show account activity and mark an update as read when selected.
export default function Updates() {
  const { colors } = useAppTheme();
  const { token, authenticated, loading: accountLoading } = useAuthSession();
  const [headerHeight, setHeaderHeight] = useState(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);
  useTabReselect('updates', () => scrollRef.current?.scrollTo({ y: 0, animated: true }));
  const accountToken = authenticated && !accountLoading ? token : null;
  const currentAccountToken = useRef(accountToken);
  currentAccountToken.current = accountToken;
  const [updates, setUpdates] = useState<Update[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setUpdates([]);
    setError(null);
    setLoading(accountLoading || Boolean(accountToken));
    if (!accountToken) return () => { active = false; };

    void runApi<UpdatesResponse>({
      baseUrl: 'https://neupgroup.com/account',
      path: updatesPath,
      headers: { 'x-auth': accountToken },
    }).then((result) => {
      if (!active) return;
      if (!result.ok || result.body?.success === false) {
        setError(getErrorMessage((result.body as { error?: string })?.error, `Updates request failed (${result.status}).`));
      } else {
        setUpdates(uniqueUpdates((result.body?.notifications ?? []).map(normalizeUpdate).filter((item): item is Update => item !== null)));
      }
    }).catch(() => {
      if (active) setError('Unable to load updates.');
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [accountToken, accountLoading]);

  // Mark a selected update as read and update the local row after success.
  async function markAsRead(update: Update) {
    if (update.read || !accountToken) return;
    const requestToken = accountToken;
    try {
      const result = await runApi({
        baseUrl: 'https://neupgroup.com/account',
        path: updatesPath,
        method: 'PATCH',
        headers: { 'x-auth': requestToken },
        body: { notificationId: update.id },
      });
      if (currentAccountToken.current !== requestToken) return;
      if (!result.ok) {
        setError(getErrorMessage((result.body as { error?: string })?.error, `Updates request failed (${result.status}).`));
        return;
      }
      setUpdates((current) => current.map((item) => item.id === update.id ? { ...item, read: true } : item));
    } catch {
      setError('Unable to update this item.');
    }
  }

  const groups = groupByDay(updates);
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.setValue(Math.max(0, event.nativeEvent.contentOffset.y));
  }

  return <SafeAreaView edges={['left', 'right', 'top']} style={[s.safe, { backgroundColor: colors.background }]}> 
    <StatusBar style={colors.background === '#101815' ? 'light' : 'dark'} />
    <HeaderFloating scrollY={scrollY} headerHeight={headerHeight}><Text name="title2" size={20} lineHeight={27}>Updates</Text></HeaderFloating>
    <Animated.ScrollView ref={scrollRef} style={[s.scroll, { backgroundColor: colors.background }]} contentContainerStyle={[s.content, { backgroundColor: colors.background }]} showsVerticalScrollIndicator={false} onScroll={handleScroll} scrollEventThrottle={16}>
      <HeaderStatic onHeightChange={setHeaderHeight} style={s.pageHeader}>
        <Text name="title">Updates</Text>
        <Text name="homeSubtitle" style={s.subtitle}>Stay up to date with your account activity.</Text>
      </HeaderStatic>
      {loading && <SkeletonSet colors={colors} />}
      {error && <Text name="propertyError" style={s.error}>{error}</Text>}
      {!accountLoading && !authenticated && <SignInPromptCard title="Sign In/Up to view updates." description="Sign In/Up to stay updated with your account." />}
      {!loading && !error && authenticated && updates.length === 0 && <Text name="regular" color={colors.muted} style={s.muted}>You have no updates.</Text>}
      {groups.map(([day, items]) => <View key={day} style={s.cardSet}>
        <Text name="caption" color={colors.muted} style={s.dayLabel}>{day}</Text>
        <CardGroup>
          {items.map((update) => <CardGroupItem key={update.id} style={s.cardSurface}>
            <UpdateCardPressable update={update} onPress={() => void markAsRead(update)}>
              <View style={s.cardTopRow}>
                <View style={[s.typeIcon, { backgroundColor: colors['accent--subtle'] }]}>
                  <BaseIcon name={getUpdateIcon(update.type)} size={18} color={colors.accent} />
                </View>
                <View style={s.cardCopy}>
                  <View style={s.titleRow}>
                    <Text name="title3" color={colors.text} style={s.cardTitle}>{update.title}</Text>
                    {!update.read && <View style={[s.unreadDot, { backgroundColor: colors.accent }]} />}
                  </View>
                  <Text name="medium" color={colors.text} style={s.message}>{update.message}</Text>
                  {update.detail && <Text name="requirementsCardSubtitle" color={colors.muted} style={s.detail}>{update.detail}</Text>}
                </View>
              </View>
            </UpdateCardPressable>
          </CardGroupItem>)}
        </CardGroup>
      </View>)}
    </Animated.ScrollView>
  </SafeAreaView>;
}

// Apply press feedback within the current card's rounded surface.
function UpdateCardPressable({ update, onPress, children }: { update: Update; onPress: () => void; children: React.ReactNode }) {
  const cardStyle = useCardGroupItemStyle();
  return <TouchableOpacity style={[s.cardPressable, cardStyle]} activeOpacity={0.8} onPress={onPress}>{children}</TouchableOpacity>;
}

// Choose a familiar symbol for common account update types.
function getUpdateIcon(type: string): BaseIconName {
  const normalizedType = type.toLowerCase();
  if (normalizedType.includes('property')) return 'home';
  if (normalizedType.includes('message') || normalizedType.includes('inquiry')) return 'comments';
  if (normalizedType.includes('visit') || normalizedType.includes('viewing')) return 'location';
  if (normalizedType.includes('save') || normalizedType.includes('favorite')) return 'love';
  return 'bell';
}

// Keep card timestamps brief while retaining the full date and time.
function formatUpdateDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

// Group account updates by their local calendar day.
function groupByDay(items: Update[]) {
  const groups = new Map<string, Update[]>();
  items.forEach((item) => {
    const date = new Date(item.createdAt);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    const key = date.toDateString() === today.toDateString()
      ? 'Today'
      : date.toDateString() === yesterday.toDateString()
        ? 'Yesterday'
        : date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    groups.set(key, [...(groups.get(key) ?? []), item]);
  });
  return Array.from(groups.entries());
}

// Render placeholder cards while the account updates request is pending.
function SkeletonSet({ colors }: { colors: ReturnType<typeof useAppTheme>['colors'] }) {
  return <View style={s.skeletonSet}>{[1, 2, 3].map((item) => <View key={item} style={[s.skeletonCard, { backgroundColor: colors['background-card'], borderColor: colors.border }]}>
    <View style={[s.skeletonTitle, { backgroundColor: colors['background--lvl2'] }]} />
    <View style={[s.skeletonLine, { backgroundColor: colors['background--lvl2'] }]} />
    <View style={[s.skeletonShortLine, { backgroundColor: colors.background }]} />
  </View>)}</View>;
}

const s = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space20 },
  pageHeader: { marginHorizontal: -theme.spacing.space20, marginBottom: theme.spacing.space20 },
  subtitle: { marginTop: theme.spacing.headingDescriptionGap },
  muted: { fontSize: 14, marginTop: theme.spacing.space28 },
  error: { color: '#a23b35', fontSize: 14, marginTop: theme.spacing.space20 },
  cardSet: { marginTop: theme.spacing.space16 },
  dayLabel: { marginBottom: theme.spacing.space8 },
  cardSurface: { padding: 0 },
  cardPressable: { width: '100%', alignSelf: 'stretch', padding: theme.spacing.space16, overflow: 'hidden' },
  cardTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.space10 },
  typeIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardCopy: { flex: 1, alignSelf: 'flex-start' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.space7 },
  cardTitle: { flex: 1 },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  message: { fontSize: 14, lineHeight: 19, marginTop: theme.spacing.space3 },
  detail: { fontSize: 12, lineHeight: 16, marginTop: theme.spacing.space3 },
  date: { fontSize: 11, marginTop: theme.spacing.space2 },
  skeletonSet: { marginTop: theme.spacing.space24 },
  skeletonCard: { borderWidth: 1, borderRadius: 16, padding: theme.spacing.space12, marginBottom: theme.spacing.space8 },
  skeletonTitle: { width: '48%', height: 16, borderRadius: 6 },
  skeletonLine: { width: '88%', height: 12, borderRadius: 6, marginTop: theme.spacing.space14 },
  skeletonShortLine: { width: '35%', height: 10, borderRadius: 5, marginTop: theme.spacing.space12 },
});
