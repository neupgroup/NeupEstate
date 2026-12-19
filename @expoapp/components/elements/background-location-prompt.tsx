import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { isMovementTrackingActive, startMovementTracking } from '@/services/movement-tracking';
import { Text } from '@neup/components/ui/text';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import theme from '@base/theme.json';

// Offer background tracking only when there is at least one item to keep updated.
export function BackgroundLocationPrompt({ accountId, itemCount, variant = 'default' }: { accountId: string | null; itemCount: number; variant?: 'default' | 'home' }) {
  const { colors } = useAppTheme();
  const [trackingActive, setTrackingActive] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    void isMovementTrackingActive().then((active) => { if (mounted) setTrackingActive(active); }).catch(() => undefined);
    return () => { mounted = false; };
  }, []);

  async function enableBackgroundLocation() {
    if (!accountId || requesting) return;
    setRequesting(true);
    setMessage(null);
    try {
      await startMovementTracking(accountId);
      setTrackingActive(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to enable background location.');
    } finally {
      setRequesting(false);
    }
  }

  if (itemCount < 1 || !accountId || trackingActive) return null;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={variant === 'home' ? 'Enable location to view personalized listings near you' : 'Enable background location to allow automatic updates on the leads and visits'}
      onPress={() => void enableBackgroundLocation()}
      style={[styles.card, variant === 'home' && styles.homeCard, { backgroundColor: colors['background-card'], borderColor: colors.border }]}
    >
      <View style={[styles.icon, { backgroundColor: colors['accent--subtle'] }]}>
        <Text name="title3" color={colors.accent}>⌖</Text>
      </View>
      <View style={styles.copy}>
        <Text name="title3" color={colors.text}>{variant === 'home' ? 'Enable location' : 'Enable background location to allow automatic updates on the leads and visits.'}</Text>
        <Text name="caption" color={message ? colors.accent : colors.muted} style={styles.description}>
          {requesting ? (variant === 'home' ? 'Requesting location permission…' : 'Requesting background location permission…') : message ?? (variant === 'home' ? 'To view personalized listings near you.' : 'Tap to enable location tracking while the app is in the background.')}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: theme.spacing.space20, marginVertical: theme.spacing.space10, padding: theme.spacing.space14, borderWidth: 1, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space12 },
  homeCard: { marginHorizontal: 0, paddingVertical: theme.spacing.space14, paddingHorizontal: theme.spacing.space20 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, alignItems: 'flex-start' },
  description: { marginTop: theme.spacing.space4 },
});
