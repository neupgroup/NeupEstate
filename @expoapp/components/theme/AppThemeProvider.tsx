import * as SecureStore from 'expo-secure-store';
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

export type ThemePreference = 'Dark' | 'Light' | 'System';

const palettes = {
  light: { background: '#f5f7f5', 'background--lvl1': '#eef2ef', 'background--lvl2': '#e3ebe6', 'background-card': '#ffffff', 'background-card--lvl1': '#f8faf8', 'background-card--lvl2': '#f0f4f1', navigation: '#f1f3f5', text: '#173d35', muted: '#71817b', border: '#e3ebe6', subtle: '#eaf2e3', accent: '#4c7953' },
  dark: { background: '#101815', 'background--lvl1': '#19211d', 'background--lvl2': '#29392f', 'background-card': '#19231e', 'background-card--lvl1': '#202c25', 'background-card--lvl2': '#29392f', navigation: '#19211d', text: '#edf5ee', muted: '#a6b5ad', border: '#34443b', subtle: '#29392f', accent: '#b3d49f' },
} as const;

type Palette = { background: string; 'background--lvl1': string; 'background--lvl2': string; 'background-card': string; 'background-card--lvl1': string; 'background-card--lvl2': string; navigation: string; text: string; muted: string; border: string; subtle: string; accent: string };
type ThemeContextValue = { preference: ThemePreference; isDark: boolean; colors: Palette; setPreference: (value: ThemePreference) => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);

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

export function useAppTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useAppTheme must be used inside AppThemeProvider');
  return context;
}
