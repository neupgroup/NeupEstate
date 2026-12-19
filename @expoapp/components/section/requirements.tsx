import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { Text } from '@neup/components/ui/text';
import theme from '@base/theme.json';
import { BaseIcon } from '@/components/elements/base-icon';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';

const betweenSectionsGap = theme.spacing.betweenSections;
const beforeItemGap = theme.spacing.beforeItem;

export function RequirementsSection() {
  const router = useRouter();
  const { colors } = useAppTheme();

  return (
    <View style={styles.section}>
      <Text name="title2" color={colors.text}>
        Your Requirements
      </Text>
      <Text name="caption" color={colors.muted}>
        Help us understand your requirements, We'll show you the best deals!
      </Text>

      <TouchableOpacity activeOpacity={0.85} style={[styles.card, { backgroundColor: colors['background-card'], borderColor: colors.border }]} onPress={() => router.push('/profile/requirements')}>
        <View style={[styles.cardIcon, { backgroundColor: colors['background--lvl2'] }]}>
          <BaseIcon name="home" size={22} color={colors.accent} />
        </View>
        <View style={styles.cardCopy}>
          <Text name="title3" color={colors.text}>Tell us what you’re looking for</Text>
          <Text name="regular" color={colors.muted}>Share your preferences and find better matches.</Text>
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: betweenSectionsGap,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: theme.spacing.space12,
    marginTop: beforeItemGap,
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardCopy: {
    flex: 1,
    marginLeft: theme.spacing.space12,
    marginRight: theme.spacing.space8,
  },
});
