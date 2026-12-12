import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import theme from '@base/theme.json';
import { CardGroup, CardGroupItem } from '@/components/elements/card-group';
import { useAppTheme } from '@/components/theme/AppThemeProvider';

// Render one title, metadata, and arrow placeholder matching a collection card.
export function CollectionLoadingCard() {
  const { colors } = useAppTheme();
  return <View style={s.collectionRow}>
    <View style={s.collectionCopy}>
      <View style={[s.collectionTitle, { backgroundColor: colors['background--lvl2'] }]} />
      <View style={[s.collectionMeta, { backgroundColor: colors['background--lvl1'] }]} />
    </View>
    <View style={[s.collectionArrow, { backgroundColor: colors['background--lvl1'] }]} />
  </View>;
}

// Render a small stack of property placeholders matching the collection list layout.
export function CollectionLoadingCards({ count = 3 }: { count?: number }) {
  return <CardGroup style={s.list}>{Array.from({ length: count }, (_, index) => <CardGroupItem key={index} style={s.cardItem}><CollectionLoadingCard /></CardGroupItem>)}</CardGroup>;
}

// Match the property rows shown inside a collection or its selection screen.
export function CollectionPropertyLoadingCards({ count = 3, imageSize = 72, action = 'remove', style }: { count?: number; imageSize?: number; action?: 'remove' | 'select'; style?: StyleProp<ViewStyle> }) {
  const { colors } = useAppTheme();
  return <View style={style}>{Array.from({ length: count }, (_, index) => <View key={index} style={[s.propertyCard, { borderColor: colors.border, backgroundColor: colors['background-card'] }]}>
    <View style={[s.propertyImage, { width: imageSize, height: imageSize, backgroundColor: colors['background--lvl2'] }]} />
    <View style={s.propertyCopy}><View style={[s.propertyTitle, { backgroundColor: colors['background--lvl2'] }]} /><View style={[s.propertySubtitle, { backgroundColor: colors['background--lvl1'] }]} /></View>
    <View style={[action === 'remove' ? s.removeAction : s.selectAction, { backgroundColor: colors['background--lvl1'] }]} />
  </View>)}</View>;
}

// Match the labels, input fields, and submit action on the collection edit form.
export function CollectionEditLoadingSkeleton() {
  const { colors } = useAppTheme();
  return <View style={s.editForm}>
    <View style={[s.formLabel, { backgroundColor: colors['background--lvl2'] }]} />
    <View style={[s.formInput, { borderColor: colors.border, backgroundColor: colors['background-card'] }]} />
    <View style={[s.formLabel, { backgroundColor: colors['background--lvl2'] }]} />
    <View style={s.formOptions}>{Array.from({ length: 3 }, (_, index) => <View key={index} style={[s.formOption, { borderColor: colors.border, backgroundColor: colors['background-card--lvl1'] }]} />)}</View>
    <View style={[s.formSubmit, { backgroundColor: colors['background--lvl2'] }]} />
  </View>;
}

const s = StyleSheet.create({ list: { width: undefined }, cardItem: { padding: theme.spacing.space16 }, collectionRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center' }, collectionCopy: { flex: 1, gap: theme.spacing.space5 }, collectionTitle: { height: 18, width: '54%', borderRadius: 7 }, collectionMeta: { height: 13, width: '42%', borderRadius: 6 }, collectionArrow: { width: 24, height: 24, borderRadius: 12 }, propertyCard: { minHeight: 88, marginBottom: theme.spacing.space10, padding: theme.spacing.space10, borderWidth: 1, borderRadius: 14, flexDirection: 'row', alignItems: 'center' }, propertyImage: { borderRadius: 10 }, propertyCopy: { flex: 1, paddingHorizontal: theme.spacing.space10, gap: theme.spacing.space10 }, propertyTitle: { width: '74%', height: 13, borderRadius: 7 }, propertySubtitle: { width: '52%', height: 10, borderRadius: 6 }, removeAction: { width: 48, height: 18, borderRadius: 6 }, selectAction: { width: 30, height: 30, borderRadius: 15 }, editForm: { gap: theme.spacing.space12 }, formLabel: { width: 92, height: 14, borderRadius: 7, marginTop: theme.spacing.space13 }, formInput: { minHeight: 50, borderWidth: 1, borderRadius: 12 }, formOptions: { flexDirection: 'row', gap: theme.spacing.space8 }, formOption: { width: 78, height: 38, borderWidth: 1, borderRadius: 999 }, formSubmit: { width: '100%', height: 52, borderRadius: 13, marginTop: theme.spacing.space13 } });
