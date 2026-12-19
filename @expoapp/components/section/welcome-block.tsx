import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { useRouter } from 'expo-router';
import { View, StyleSheet } from 'react-native';

import theme from '@base/theme.json';
import { Text as AppText } from '@neup/components/ui/text';
import { useUserInfo } from '@neup/auth/auth';
import { getFirstName } from '@neup/auth/user-info';
import { BaseIcon } from '@/components/elements/base-icon';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';

const beforeItemGap = theme.spacing.space8;

// Build the personalized greeting shown below the Home brand header.
export function getWelcomeCopy(user: ReturnType<typeof useUserInfo>) {
  const firstName = getFirstName(user) || 'there';
  return {
    firstName,
    title: `Hello ${firstName}!`,
    description: "Let's find the best deals for you today!",
  };
}

export function WelcomeBlock({ showGreeting = true }: { showGreeting?: boolean }) {
  const router = useRouter();
  const user = useUserInfo();
  const welcomeCopy = getWelcomeCopy(user);
  const { colors } = useAppTheme();

  return (
    <View style={styles.container}>
      {showGreeting ? <>
        <AppText name="title" color={colors.text} style={styles.heading}>{welcomeCopy.title}</AppText>
        <AppText name="homeSubtitle" color={colors.muted} style={styles.subtitle}>{welcomeCopy.description}</AppText>
      </> : null}
      <TouchableOpacity
        style={[styles.search, { backgroundColor: colors['background-card'], borderColor: colors.border }]}
        activeOpacity={0.8}
        onPress={() => router.push('/search')}
      >
        <BaseIcon name="search" size={18} color={colors.muted} style={styles.searchIcon} />
        <AppText name="regular" color={colors.muted} style={styles.placeholder}>Search city, neighborhood, or ZIP</AppText>
        <BaseIcon name="settings" size={18} color={colors.text} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', alignSelf: 'stretch' },
  heading: { marginTop: theme.spacing.space2 },
  subtitle: { marginTop: theme.spacing.space3 },
  search: {
    width: '100%',
    alignSelf: 'stretch',
    height: 51,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.space15,
    marginTop: beforeItemGap,
  },
  searchIcon: { marginRight: theme.spacing.space8 },
  placeholder: { flex: 1 },
});
