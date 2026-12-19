import { StyleSheet, View } from 'react-native';
import theme from '@base/theme.json';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { useCardGroupItemStyle } from '@/components/elements/card-group';

export function PropertyCardSkeleton() {
  const { colors } = useAppTheme();
  const groupStyle = useCardGroupItemStyle();
  return (
    <View style={[styles.card, groupStyle]} accessibilityLabel="Loading property">
      <View style={[styles.imageContainer, { borderTopLeftRadius: groupStyle.borderTopLeftRadius, borderTopRightRadius: groupStyle.borderTopRightRadius }]}>
        <View style={[styles.image, { backgroundColor: colors['background--lvl2'] }]} />
        <View style={[styles.saveButtonSkeleton, { backgroundColor: colors['background-card--lvl1'] }]} />
      </View>
      <View style={styles.content}>
        <View style={[styles.line, styles.title, { backgroundColor: colors['background--lvl2'] }]} />
        <View style={[styles.line, styles.titleShort, { backgroundColor: colors['background--lvl2'] }]} />
        <View style={[styles.line, styles.summary, { backgroundColor: colors['background--lvl1'] }]} />
        <View style={[styles.line, styles.price, { backgroundColor: colors['background--lvl2'] }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: 'hidden',
  },
  imageContainer: {
    position: 'relative',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: 190,
  },
  saveButtonSkeleton: {
    position: 'absolute',
    top: theme.spacing.space10,
    right: theme.spacing.space10,
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  content: {
    marginTop: theme.spacing.space12,
    paddingHorizontal: theme.spacing.space16,
  },
  line: {
    borderRadius: 5,
  },
  title: {
    width: '94%',
    height: 14,
    marginBottom: theme.spacing.space8,
  },
  titleShort: {
    width: '72%',
    height: 14,
    marginBottom: theme.spacing.space8,
  },
  summary: {
    width: '80%',
    height: 12,
    marginBottom: theme.spacing.space8,
  },
  price: {
    width: '38%',
    height: 18,
    marginTop: theme.spacing.space2,
  },
});

