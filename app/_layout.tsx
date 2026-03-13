import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useCallback } from 'react';
import 'react-native-reanimated';

import { useColorScheme } from '@/components/useColorScheme';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { LanguageProvider, useLanguage } from '@/contexts/LanguageContext';
import { SubscriptionProvider, useSubscription } from '@/contexts/SubscriptionContext';
import { TourProvider, useTour } from '@/contexts/TourContext';
import AuthScreen from '@/components/AuthScreen';
import TourOverlay from '@/components/TourOverlay';

export {
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  if (!loaded) {
    return null;
  }

  return (
    <LanguageProvider>
      <AuthProvider>
        <SubscriptionProvider>
          <TourProvider>
            <RootLayoutNav />
          </TourProvider>
        </SubscriptionProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { session, loading } = useAuth();
  const router = useRouter();
  const { t } = useLanguage();
  const { refreshSubscription } = useSubscription();
  const { completed, tourEnabled, startTour } = useTour();

  // Hide native splash once auth state is ready (session loaded or confirmed no session)
  useEffect(() => {
    if (!loading) {
      SplashScreen.hideAsync();
    }
  }, [loading]);

  const handleDeepLink = useCallback(
    async (event: { url: string }) => {
      const { path } = Linking.parse(event.url);
      if (path === 'payment-complete') {
        await refreshSubscription();
        router.replace('/(tabs)');
      }
    },
    [router, refreshSubscription]
  );

  useEffect(() => {
    const sub = Linking.addEventListener('url', handleDeepLink);
    return () => sub.remove();
  }, [handleDeepLink]);

  if (!loading && !session) {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <AuthScreen />
      </ThemeProvider>
    );
  }

  useEffect(() => {
    if (!loading && session && !completed && tourEnabled) {
      const t = setTimeout(() => startTour(), 800);
      return () => clearTimeout(t);
    }
  }, [loading, session, completed, tourEnabled, startTour]);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="modal" options={{ title: t('settings'), presentation: 'modal' }} />
        <Stack.Screen name="terms" options={{ headerShown: false }} />
      </Stack>
      {session && <TourOverlay />}
    </ThemeProvider>
  );
}
