import { Children, createContext, isValidElement, useContext, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';

type CardGroupConfig = { outerRadius: number; innerRadius: number; padding: number; surfaceColor: string; isFirst: boolean; isLast: boolean; isDetached: boolean; gap: number; separationGap: number; topRadius: number; bottomRadius: number };
const CardGroupContext = createContext<CardGroupConfig | null>(null);

// Provide the active card's surface geometry to nested pressable content.
export function useCardGroupItemStyle() {
  const group = useContext(CardGroupContext);
  return {
    backgroundColor: group?.surfaceColor,
    borderTopLeftRadius: group?.topRadius,
    borderTopRightRadius: group?.topRadius,
    borderBottomLeftRadius: group?.bottomRadius,
    borderBottomRightRadius: group?.bottomRadius,
  };
}

type CardGroupProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  outerRadius?: number;
  innerRadius?: number;
  gap?: number;
  separationGap?: number;
  detachedIndexes?: number[];
  padding?: number;
};

// Render cards as a position-aware group using the shared Neup radius and spacing tokens.
export function CardGroup({ children, style, outerRadius = 24, innerRadius = 6, gap = 4, separationGap = 12, detachedIndexes = [], padding = 16 }: CardGroupProps) {
  const { colors } = useAppTheme();
  const items = Children.toArray(children);
  return <View style={[styles.group, styles.groupSpacing, style]}>
    {items.map((child, index) => {
      const isDetached = detachedIndexes.includes(index);
      const isFirst = isDetached || index === 0 || detachedIndexes.includes(index - 1);
      const isLast = isDetached || index === items.length - 1 || detachedIndexes.includes(index + 1);
      const nextIsDetached = detachedIndexes.includes(index + 1);
      const marginBottom = index === items.length - 1 ? 0 : isDetached || nextIsDetached ? separationGap : gap;
      const key = isValidElement(child) && child.key != null ? String(child.key) : `card-group-item-${index}`;
      return <View key={key} style={[styles.itemWrapper, { marginBottom }]}>
        <CardGroupContext.Provider value={{ outerRadius, innerRadius, padding, surfaceColor: colors['background-card'], isFirst, isLast, isDetached, gap, separationGap, topRadius: isDetached || isFirst ? outerRadius : innerRadius, bottomRadius: isDetached || isLast ? outerRadius : innerRadius }}>{child}</CardGroupContext.Provider>
      </View>;
    })}
  </View>;
}

type CardGroupItemProps = { children: ReactNode; style?: StyleProp<ViewStyle>; onLayout?: (event: LayoutChangeEvent) => void };

// Render one borderless card with its corner shape derived from its group position.
export function CardGroupItem({ children, style, ...props }: CardGroupItemProps) {
  const group = useContext(CardGroupContext);
  const { colors } = useAppTheme();
  const outerRadius = group?.outerRadius ?? 24;
  const innerRadius = group?.innerRadius ?? 6;
  const topRadius = group?.topRadius ?? (group?.isDetached || group?.isFirst ? outerRadius : innerRadius);
  const bottomRadius = group?.bottomRadius ?? (group?.isDetached || group?.isLast ? outerRadius : innerRadius);
  return <View {...props} style={[styles.card, {
    padding: group?.padding ?? 16,
    backgroundColor: group?.surfaceColor ?? colors['background-card'],
    borderTopLeftRadius: topRadius,
    borderTopRightRadius: topRadius,
    borderBottomLeftRadius: bottomRadius,
    borderBottomRightRadius: bottomRadius,
    overflow: 'hidden',
  }, style]}>{children}</View>;
}

export function CardGroupVirtualItem({ children, index, count, style }: { children: ReactNode; index: number; count: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useAppTheme();
  const isFirst = index === 0;
  const isLast = index === count - 1;
  const gap = 4;
  return <View style={[styles.itemWrapper, { marginBottom: isLast ? 0 : gap }, style]}>
    <CardGroupContext.Provider value={{ outerRadius: 24, innerRadius: 6, padding: 16, surfaceColor: colors['background-card'], isFirst, isLast, isDetached: false, gap, separationGap: 12, topRadius: isFirst ? 24 : 6, bottomRadius: isLast ? 24 : 6 }}>{children}</CardGroupContext.Provider>
  </View>;
}

const styles = StyleSheet.create({
  group: { minWidth: 0, alignSelf: 'stretch' },
  groupSpacing: { rowGap: 0 },
  itemWrapper: { minWidth: 0, alignSelf: 'stretch' },
  card: { width: '100%', minWidth: 0, maxWidth: '100%', alignSelf: 'stretch', flexShrink: 1 },
});
