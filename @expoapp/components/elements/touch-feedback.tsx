import { useState } from 'react';
import { Pressable, StyleSheet, View, type PressableProps, Platform } from 'react-native';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';

type TouchFeedbackProps = PressableProps & { activeOpacity?: number; scaleContentOnPress?: boolean };

export function AppPressable({ activeOpacity = 0.9, scaleContentOnPress = false, style, android_ripple, onHoverIn, onHoverOut, children, ...props }: TouchFeedbackProps) {
  const { colors } = useAppTheme();
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      {...props}
      android_ripple={android_ripple ?? { color: '#173d3526', borderless: false, foreground: true }}
      onHoverIn={(event) => { setHovered(true); onHoverIn?.(event); }}
      onHoverOut={(event) => { setHovered(false); onHoverOut?.(event); }}
      style={(state) => [
        { overflow: 'hidden' },
        typeof style === 'function' ? style(state) : style,
        Platform.OS === 'ios' && state.pressed && !scaleContentOnPress
          ? { opacity: Math.min(activeOpacity, 0.94), transform: [{ scale: 0.985 }] }
          : null,
      ]}
    >
      {(state) => <>
        {scaleContentOnPress ? (
          <View style={state.pressed ? styles.scaledContent : undefined}>
            {typeof children === 'function' ? children(state) : children}
          </View>
        ) : typeof children === 'function' ? children(state) : children}
        {hovered || state.pressed ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors['background-card--active'], opacity: state.pressed ? 0.18 : 0.12 }]} /> : null}
      </>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scaledContent: { transform: [{ scale: 0.985 }] },
});
