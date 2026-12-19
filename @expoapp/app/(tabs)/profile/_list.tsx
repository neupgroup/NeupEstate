import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import { useRouter } from 'expo-router';
import { PageHeader } from '@/components/elements/page-header';
import { LocationIcon } from '@/components/elements/location-icon';
import { BaseIcon } from '@/components/elements/base-icon';
import theme from '@base/theme.json';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
const headingDescriptionGap = theme.spacing.headingDescriptionGap;

const data = {
  recents: { title: 'Recently viewed', subtitle: 'Homes you’ve looked at lately', items: [['A quiet modern retreat in the heart of the city.', 'Austin, Texas', '$1,240,000', 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=700&q=85'], ['Sunlight, space, and room to make it yours.', 'Scottsdale, Arizona', '$895,000', 'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=700&q=85']] },
  saved: { title: 'Saved homes', subtitle: 'Your shortlist, all in one place', items: [['A warm, thoughtful home made for slow mornings.', 'Nashville, Tennessee', '$760,000', 'https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?w=700&q=85'], ['A quiet modern retreat in the heart of the city.', 'Austin, Texas', '$1,240,000', 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=700&q=85']] },
  visits: { title: 'Your visits', subtitle: 'Upcoming and past property tours', items: [['1801 Vista Lane', 'Tomorrow · 10:30 AM', 'Confirmed', 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=700&q=85'], ['Maple Street bungalow', 'Aug 24 · 2:00 PM', 'Completed', 'https://images.unsplash.com/photo-1494526585095-c41746248156?w=700&q=85']] },
};

export default function ProfileList({ type }: { type: keyof typeof data }) {
  const { colors } = useAppTheme();
  const router = useRouter(); const page = data[type];
  return <View style={[s.page, { backgroundColor: colors.background }]}><ScrollView contentContainerStyle={s.content}><PageHeader onBack={() => router.back()} /><Text name="title" color={colors.text} style={s.title}>{page.title}</Text><Text name="regular" color={colors.muted} style={s.subtitle}>{page.subtitle}</Text>{page.items.map((item) => <TouchableOpacity key={item[0]} style={[s.card, { backgroundColor: colors['background-card'], borderColor: colors.border }]}><Image source={{ uri: item[3] }} style={s.image} /><View style={s.info}><Text name="title2" color={colors.text} style={s.itemTitle}>{item[0]}</Text><View style={s.locationRow}><LocationIcon /><Text name="caption" color={colors.muted} style={s.location}>{item[1]}</Text></View><Text name="title2" color={type === 'visits' ? colors.success : colors.text} style={[s.value, type === 'visits' && s.confirmed]}>{item[2]}</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} style={s.chevron} /></TouchableOpacity>)}{page.items.length === 0 && <Text name="regular" color={colors.muted} style={s.empty}>Nothing here yet.</Text>}</ScrollView></View>;
}

const s = StyleSheet.create({ page: { flex: 1 }, title: { marginHorizontal: theme.spacing.space20 }, subtitle: { marginHorizontal: theme.spacing.space20, marginTop: headingDescriptionGap }, content: { paddingHorizontal: theme.spacing.space20, paddingTop: theme.spacing.space20, paddingBottom: theme.spacing.space35 }, card: { borderWidth: 1, borderRadius: 24, marginBottom: theme.spacing.space12, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', padding: theme.spacing.space12 }, image: { width: 110, height: 110, borderRadius: 16 }, info: { flex: 1, padding: theme.spacing.space12 }, itemTitle: {}, locationRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space4, marginTop: theme.spacing.space7 }, location: { flex: 1 }, value: { marginTop: theme.spacing.space9 }, confirmed: {}, chevron: { marginRight: theme.spacing.space3 }, empty: { textAlign: 'center', marginTop: theme.spacing.space60 } });
