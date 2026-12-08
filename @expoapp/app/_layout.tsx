import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AuthSessionProvider } from '@neup/auth/AuthSessionProvider';
import { AuthDatabaseSync } from '@neup/auth/AuthDatabaseSync';
import { SignoutDataCleanup } from '@/components/SignoutDataCleanup';
import { initializeEstateDatabase } from '@neup/core/database/estate';
import outfitFonts from '@base/fonts/outfitfonts';
import { AppThemeProvider } from '@/components/theme/AppThemeProvider';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NumberingSystemProvider } from '@/components/numbering/NumberingSystemProvider';

import OutfitBold from '@base/fonts/outfit.bold.ttf';
import OutfitMedium from '@base/fonts/outfit.medium.ttf';
import OutfitRegular from '@base/fonts/outfit.regular.ttf';
import OutfitSemiBold from '@base/fonts/outfit.semibold.ttf';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    [outfitFonts.regular]: OutfitRegular,
    [outfitFonts.medium]: OutfitMedium,
    [outfitFonts.semiBold]: OutfitSemiBold,
    [outfitFonts.bold]: OutfitBold,
  });

  useEffect(() => {
    initializeEstateDatabase();
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <SafeAreaProvider>
      <AppThemeProvider>
        <NumberingSystemProvider>
          <AuthSessionProvider successRoute="/(tabs)/home">
            <AuthDatabaseSync />
            <SignoutDataCleanup />
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="onboarding" />
              <Stack.Screen name="assist/message" options={{ headerShown: false }} />
              <Stack.Screen name="listings/[slug]" options={{ headerShown: false }} />
              <Stack.Screen name="listings/[slug]/edit" options={{ headerShown: false }} />
              <Stack.Screen name="listings/[slug]/analytics" options={{ headerShown: false }} />
              <Stack.Screen name="listings/[slug]/gallery" options={{ headerShown: false }} />
              <Stack.Screen name="listings/[slug]/viewer" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }} />
              <Stack.Screen name="listings/new" options={{ headerShown: false }} />
              <Stack.Screen name="listings/new/[step]" options={{ headerShown: false }} />
            </Stack>
          </AuthSessionProvider>
        </NumberingSystemProvider>
      </AppThemeProvider>
    </SafeAreaProvider>
  );
}
