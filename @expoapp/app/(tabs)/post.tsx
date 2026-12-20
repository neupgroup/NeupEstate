import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { StatusBar } from 'expo-status-bar';
import { Animated, NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';

import { Text } from '@neup/components/ui/text';
import theme from '@base/theme.json';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { BaseIcon, type BaseIconName } from '@/components/elements/base-icon';
import { HeaderFloating, HeaderStatic } from '@neup/components/ui/header';
import { CardGroup, CardGroupItem } from '@/components/elements/card-group';
import { useTabReselect } from '@/data/tab-reselect';
const headingDescriptionGap = theme.spacing.headingDescriptionGap;

function PostCard({ icon, title, description, accent = false, onPress }: { icon: BaseIconName; title: string; description?: string; accent?: boolean; onPress?: () => void }) {
  const { colors } = useAppTheme();
  return (
    <CardGroupItem style={styles.cardSurface}>
      <TouchableOpacity onPress={onPress} activeOpacity={0.86} style={styles.card}>
        <View style={[styles.iconWrap, { backgroundColor: accent ? colors['accent--subtle'] : colors['primary--subtle'] }]}><BaseIcon name={icon} size={24} color={colors.accent} /></View>
        <View style={styles.cardCopy}><View style={styles.titleRow}><Text name="title3" color={colors.text} style={styles.cardTitle}>{title}</Text><BaseIcon name="arrow-left" rotation={180} size={16} color={colors.muted} /></View>{description ? <Text name="regular" color={colors.muted} style={styles.cardDescription}>{description}{accent ? <Text name="regular" color={colors['accent--text']}> Secured by Neup.Protect.</Text> : null}</Text> : null}</View>
      </TouchableOpacity>
    </CardGroupItem>
  );
}

export default function Post() {
  const { colors, isDark } = useAppTheme();
  const router = useRouter();
  const [headerHeight, setHeaderHeight] = useState(0);
  const scrollY = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);
  useTabReselect('post', () => scrollRef.current?.scrollTo({ y: 0, animated: true }));

  // Keep the shared floating header synchronized with Post scrolling.
  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.setValue(Math.max(0, event.nativeEvent.contentOffset.y));
  }

  return <View style={[styles.page, { backgroundColor: colors.background }]}><StatusBar style={isDark ? 'light' : 'dark'} />
    <HeaderFloating scrollY={scrollY} headerHeight={headerHeight} style={{ backgroundColor: colors.background, borderBottomColor: colors.border }}><Text name="title2" color={colors.text} size={20} lineHeight={27}>Post</Text></HeaderFloating>
    <Animated.ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} onScroll={handleScroll} scrollEventThrottle={16}>
    <HeaderStatic onHeightChange={setHeaderHeight} style={styles.intro}>
      <Text name="postHeading" color={colors.text}>What would you like to post?</Text>
      <Text name="postSubtitle" color={colors.muted} style={styles.subtitle}>Share a property, tell us what you’re looking for, or earn from a lead.</Text>
    </HeaderStatic>
    <CardGroup style={styles.cards}>
      <PostCard icon="home" title="Post Property" description="List a home, land, or commercial property for sale or rent." onPress={() => router.push('/listings/canvas')} />
      <PostCard icon="search" title="Post Requirement" description="Tell us what you’re looking for and find the right property." />
      <PostCard icon="referrer" title="Post a Lead" description="Earn royalties from your leads that sell or buy." accent onPress={() => router.push('/referrals/create')} />
    </CardGroup>
  </Animated.ScrollView></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  header: { paddingHorizontal: theme.spacing.space20, paddingTop: theme.spacing.space20, paddingBottom: theme.spacing.space16, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space14 },
  content: { paddingHorizontal: theme.spacing.space20, paddingBottom: theme.spacing.space40 },
  intro: { marginHorizontal: -theme.spacing.space20, marginBottom: theme.spacing.space30 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.8, marginBottom: theme.spacing.space12 }, heading: { fontSize: 29, fontWeight: '800', lineHeight: 35, maxWidth: 320 },
  subtitle: { fontSize: 14, lineHeight: 21, marginTop: headingDescriptionGap, maxWidth: 330 }, cards: { gap: 4 },
  cardSurface: { padding: 0 }, card: { minHeight: 116, padding: theme.spacing.space16, flexDirection: 'row', alignItems: 'flex-start' },
  iconWrap: { width: 54, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginRight: theme.spacing.space16 }, cardCopy: { flex: 1, alignItems: 'flex-start' }, titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch' }, cardTitle: {}, cardDescription: { marginTop: theme.spacing.space1 }, secured: {},
  brand: { flexDirection: 'row', alignItems: 'center' },
});
