import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Text } from '@neup/components/ui/text';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import theme from '@base/theme.json';

export const REFRESH_STATUS_MINIMUM_MS = 2000;

// Keep the refresh card on screen briefly after fast requests so updates remain visible.
export async function waitForRefreshStatusMinimum(startedAt: number | null) {
  if (startedAt === null) return;
  const remaining = REFRESH_STATUS_MINIMUM_MS - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}

// Show refresh progress as a themed card while the current content stays visible.
export function RefreshStatusCard({ message }: { message: string }) {
  const { colors } = useAppTheme();
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(shimmer, { toValue: 1, duration: 700, useNativeDriver: false }),
      Animated.timing(shimmer, { toValue: 0, duration: 700, useNativeDriver: false }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [shimmer]);

  const highlight = shimmer.interpolate({ inputRange: [0, 1], outputRange: [colors['background--lvl1'], colors['background--lvl2']] });
  return (
    <View style={[styles.card, { backgroundColor: colors['background-card'], borderColor: colors.border }]}>
      <Animated.View style={[styles.shimmerBar, { backgroundColor: highlight }]} />
      <Text name="caption" color={colors.muted}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { minHeight: 54, marginHorizontal: theme.spacing.space20, marginVertical: theme.spacing.space8, paddingHorizontal: theme.spacing.space14, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space10, borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  shimmerBar: { width: 26, height: 26, borderRadius: 8 },
});
