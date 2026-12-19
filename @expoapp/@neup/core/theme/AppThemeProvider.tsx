import * as SecureStore from 'expo-secure-store';
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

export type ThemePreference = 'Dark' | 'Light' | 'System';

const palettes = {
  light: {
    background: '#EEEEEE', 'background--lvl1': '#E8E8E8', 'background--lvl2': '#E9EEF6', 'background-card': '#F9F9F9', 'background-card--lvl1': '#F8FAFD', 'background-card--lvl2': '#F0F4F9', 'background-card--active': '#E2E2E2', navigation: '#E8E8E8', navigationActive: '#1B1B1B', navigationActiveBackground: '#D4D4D4', text: '#172B4D', muted: '#718096', border: '#D8E1ED', subtle: '#EAF2FF',
    primary: '#2563EB', 'primary--foreground': '#FFFFFF', 'primary--hover': '#1D4ED8', 'primary--active': '#1E40AF', 'primary--subtle': '#EFF6FF', 'primary--subtle-hover': '#DBEAFE', 'primary--subtle-active': '#BFDBFE', 'primary--text': '#1E3A8A', 'primary--border': '#60A5FA',
    secondary: '#52525B', 'secondary--foreground': '#FFFFFF', 'secondary--hover': '#3F3F46', 'secondary--active': '#27272A', 'secondary--subtle': '#F4F4F5', 'secondary--subtle-hover': '#E4E4E7', 'secondary--subtle-active': '#D4D4D8', 'secondary--text': '#27272A', 'secondary--border': '#71717A',
    accent: '#2563EB', 'accent--foreground': '#FFFFFF', 'accent--hover': '#1D4ED8', 'accent--active': '#1E40AF', 'accent--subtle': '#EFF6FF', 'accent--subtle-hover': '#DBEAFE', 'accent--subtle-active': '#BFDBFE', 'accent--text': '#1E3A8A', 'accent--border': '#60A5FA',
    success: '#15803D', 'success--foreground': '#FFFFFF', 'success--hover': '#166534', 'success--active': '#14532D', 'success--subtle': '#F0FDF4', 'success--subtle-hover': '#DCFCE7', 'success--subtle-active': '#BBF7D0', 'success--text': '#166534', 'success--border': '#4D9A66',
    warning: '#A16207', 'warning--foreground': '#FFFFFF', 'warning--hover': '#854D0E', 'warning--active': '#713F12', 'warning--subtle': '#FFFBEB', 'warning--subtle-hover': '#FEF3C7', 'warning--subtle-active': '#FDE68A', 'warning--text': '#854D0E', 'warning--border': '#CA8A04',
    danger: '#B91C1C', 'danger--foreground': '#FFFFFF', 'danger--hover': '#991B1B', 'danger--active': '#7F1D1D', 'danger--subtle': '#FEF2F2', 'danger--subtle-hover': '#FEE2E2', 'danger--subtle-active': '#FECACA', 'danger--text': '#991B1B', 'danger--border': '#DC6B6B',
    info: '#0369A1', 'info--foreground': '#FFFFFF', 'info--hover': '#075985', 'info--active': '#0C4A6E', 'info--subtle': '#F0F9FF', 'info--subtle-hover': '#E0F2FE', 'info--subtle-active': '#BAE6FD', 'info--text': '#075985', 'info--border': '#38A3D1',
    disabled: '#E5E5E5', 'disabled--foreground': '#737373', 'disabled--border': '#D4D4D4', ring: '#525252', 'ring--offset': '#FFFFFF',
  },
  dark: {
    background: '#131314', 'background--lvl1': '#1B1B1D', 'background--lvl2': '#282A2C', 'background-card': '#1E1F20', 'background-card--lvl1': '#282A2C', 'background-card--lvl2': '#333537', 'background-card--active': '#333537', navigation: '#131314', navigationActive: '#FFFFFF', navigationActiveBackground: '#282A2C', text: '#EDF4FF', muted: '#A6B5C8', border: '#34445B', subtle: '#24344D',
    primary: '#60A5FA', 'primary--foreground': '#0A0A0A', 'primary--hover': '#93C5FD', 'primary--active': '#BFDBFE', 'primary--subtle': '#172554', 'primary--subtle-hover': '#1E3A8A', 'primary--subtle-active': '#1E40AF', 'primary--text': '#DBEAFE', 'primary--border': '#3B82F6',
    secondary: '#D4D4D8', 'secondary--foreground': '#18181B', 'secondary--hover': '#E4E4E7', 'secondary--active': '#F4F4F5', 'secondary--subtle': '#27272A', 'secondary--subtle-hover': '#3F3F46', 'secondary--subtle-active': '#52525B', 'secondary--text': '#F4F4F5', 'secondary--border': '#A1A1AA',
    accent: '#60A5FA', 'accent--foreground': '#0A0A0A', 'accent--hover': '#93C5FD', 'accent--active': '#BFDBFE', 'accent--subtle': '#172554', 'accent--subtle-hover': '#1E3A8A', 'accent--subtle-active': '#1E40AF', 'accent--text': '#DBEAFE', 'accent--border': '#3B82F6',
    success: '#4ADE80', 'success--foreground': '#052E16', 'success--hover': '#86EFAC', 'success--active': '#BBF7D0', 'success--subtle': '#052E16', 'success--subtle-hover': '#14532D', 'success--subtle-active': '#166534', 'success--text': '#86EFAC', 'success--border': '#22C55E',
    warning: '#FACC15', 'warning--foreground': '#422006', 'warning--hover': '#FDE047', 'warning--active': '#FEF08A', 'warning--subtle': '#422006', 'warning--subtle-hover': '#713F12', 'warning--subtle-active': '#854D0E', 'warning--text': '#FDE047', 'warning--border': '#EAB308',
    danger: '#F87171', 'danger--foreground': '#450A0A', 'danger--hover': '#FCA5A5', 'danger--active': '#FECACA', 'danger--subtle': '#450A0A', 'danger--subtle-hover': '#7F1D1D', 'danger--subtle-active': '#991B1B', 'danger--text': '#FCA5A5', 'danger--border': '#EF4444',
    info: '#38BDF8', 'info--foreground': '#082F49', 'info--hover': '#7DD3FC', 'info--active': '#BAE6FD', 'info--subtle': '#082F49', 'info--subtle-hover': '#0C4A6E', 'info--subtle-active': '#075985', 'info--text': '#7DD3FC', 'info--border': '#0EA5E9',
    disabled: '#303030', 'disabled--foreground': '#858585', 'disabled--border': '#525252', ring: '#A3A3A3', 'ring--offset': '#101815',
  },
} as const;

type Palette = typeof palettes.light;
type ThemeContextValue = { preference: ThemePreference; isDark: boolean; colors: Palette; setPreference: (value: ThemePreference) => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);

// Provide the selected palette and persisted theme preference to the app tree.
export function AppThemeProvider({ children }: PropsWithChildren) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('System');

  useEffect(() => {
    void SecureStore.getItemAsync('settings.theme').then((saved) => {
      if (saved === 'Dark' || saved === 'Light' || saved === 'System') setPreferenceState(saved);
    }).catch((error) => {});
  }, []);

  const setPreference = useCallback((value: ThemePreference) => {
    setPreferenceState(value);
    void SecureStore.setItemAsync('settings.theme', value).catch((error) => {});
  }, []);

  const isDark = preference === 'Dark' || (preference === 'System' && systemScheme === 'dark');
  const value = useMemo(() => ({ preference, isDark, colors: isDark ? palettes.dark : palettes.light, setPreference }), [preference, isDark, setPreference]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

// Read the active theme context from a component inside AppThemeProvider.
export function useAppTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useAppTheme must be used inside AppThemeProvider');
  return context;
}
