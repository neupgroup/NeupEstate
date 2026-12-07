import { StyleSheet, View } from 'react-native';
import theme from '@base/theme.json';

// Render one property-shaped placeholder while collection data is loading.
export function CollectionLoadingCard() {
  return <View style={s.card}><View style={s.image} /><View style={s.copy}><View style={s.title} /><View style={s.subtitle} /></View><View style={s.action} /></View>;
}

// Render a small stack of property placeholders matching the collection list layout.
export function CollectionLoadingCards({ count = 3 }: { count?: number }) {
  return <View style={s.list}>{Array.from({ length: count }, (_, index) => <CollectionLoadingCard key={index} />)}</View>;
}

const s = StyleSheet.create({ list: { gap: theme.spacing.space10 }, card: { minHeight: 88, padding: theme.spacing.space10, borderWidth: 1, borderColor: '#e3ebe6', borderRadius: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff' }, image: { width: 68, height: 68, borderRadius: 10, backgroundColor: '#e8edeb' }, copy: { flex: 1, paddingHorizontal: theme.spacing.space10, gap: theme.spacing.space10 }, title: { height: 13, width: '76%', borderRadius: 7, backgroundColor: '#e8edeb' }, subtitle: { height: 10, width: '48%', borderRadius: 6, backgroundColor: '#f0f3f1' }, action: { width: 25, height: 25, borderRadius: 13, backgroundColor: '#f0f3f1' } });
