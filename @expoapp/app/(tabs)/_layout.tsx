import { NativeTabs } from 'expo-router/native-tabs';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { notifyTabReselect } from '@/data/tab-reselect';

export default function TabLayout() {
  const { colors } = useAppTheme();
  return (
    <NativeTabs
      backgroundColor={colors.navigation}
      iconColor={{ default: colors.muted, selected: colors.navigationActive }}
      rippleColor={`${colors.accent}26`}
      indicatorColor={colors.navigationActiveBackground}
      labelVisibilityMode="labeled"
      labelStyle={{
        default: {
          color: colors.muted,
          fontFamily: 'outfit.medium.ttf',
          fontSize: 13,
        },
        selected: {
          color: colors.navigationActive,
          fontFamily: 'outfit.medium.ttf',
          fontSize: 13,
        },
      }}
    >
      <NativeTabs.Trigger name="home" listeners={({ navigation }) => ({ tabPress: () => { if (navigation.isFocused()) notifyTabReselect('home'); } })}>
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="post" listeners={({ navigation }) => ({ tabPress: () => { if (navigation.isFocused()) notifyTabReselect('post'); } })}>
        <NativeTabs.Trigger.Label>Post</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'plus', selected: 'plus.circle.fill' }} md="add_circle" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="updates" listeners={({ navigation }) => ({ tabPress: () => { if (navigation.isFocused()) notifyTabReselect('updates'); } })}>
        <NativeTabs.Trigger.Label>Updates</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'bell', selected: 'bell.fill' }} md="notifications" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="explore" listeners={({ navigation }) => ({ tabPress: () => { if (navigation.isFocused()) notifyTabReselect('explore'); } })}>
        <NativeTabs.Trigger.Label>Explore</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile" listeners={({ navigation }) => ({ tabPress: () => { if (navigation.isFocused()) notifyTabReselect('profile'); } })}>
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="person" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
