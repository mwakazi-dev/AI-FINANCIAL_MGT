import 'react-native-gesture-handler';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack, useRouter, type ErrorBoundaryProps } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Linking from 'expo-linking';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, LogBox } from 'react-native';

// Suppress "Camera not available on simulator" - we handle it gracefully in receipt capture
LogBox.ignoreLogs(['Camera not available']);
import 'react-native-reanimated';

import { useColorScheme } from '@/components/useColorScheme';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ThemeProvider as AppThemeProvider } from '@/contexts/ThemeContext';
import { LanguageProvider, useLanguage } from '@/contexts/LanguageContext';
import {
  isAuthCallbackUrl,
  parseAuthResponseFromUrl,
} from '@/lib/authRedirect';
import { supabase } from '@/lib/supabase';
import { SubscriptionProvider, useSubscription } from '@/contexts/SubscriptionContext';
import { TourProvider, useTour } from '@/contexts/TourContext';
import AuthScreen from '@/components/AuthScreen';
import TourOverlay from '@/components/TourOverlay';
import AnimatedSplash from '@/components/AnimatedSplash';

/** Shown when the app crashes so you can screenshot the error (no USB/adb needed). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.errorRoot}>
      <Text style={styles.errorTitle}>Something went wrong</Text>
      <Text style={styles.errorSubtitle}>Screenshot this screen and share it to debug</Text>
      <ScrollView style={styles.errorScroll} contentContainerStyle={styles.errorScrollContent}>
        <Text style={styles.errorLabel}>Error:</Text>
        <Text style={styles.errorMessage} selectable>
          {error.message}
        </Text>
        {error.stack && (
          <>
            <Text style={styles.errorLabel}>Stack:</Text>
            <Text style={styles.errorStack} selectable>
              {error.stack}
            </Text>
          </>
        )}
      </ScrollView>
      <Pressable style={styles.retryBtn} onPress={retry}>
        <Text style={styles.retryBtnText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  errorRoot: { flex: 1, backgroundColor: '#1a1a1a', padding: 16, paddingTop: 48 },
  errorTitle: { fontSize: 20, fontWeight: '600', color: '#fff', marginBottom: 4 },
  errorSubtitle: { fontSize: 14, color: '#888', marginBottom: 16 },
  errorScroll: { flex: 1 },
  errorScrollContent: { paddingBottom: 24 },
  errorLabel: { fontSize: 12, color: '#0D9488', marginTop: 12, marginBottom: 4 },
  errorMessage: { fontSize: 14, color: '#ff6b6b', fontFamily: 'monospace' },
  errorStack: { fontSize: 11, color: '#aaa', fontFamily: 'monospace' },
  retryBtn: { backgroundColor: '#0D9488', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 16 },
  retryBtnText: { color: '#fff', fontWeight: '600' },
});

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

try {
  SplashScreen.preventAutoHideAsync();
} catch {
  // ignore if native module not ready
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  // Don't crash on font load error; allow app to render with system font fallback
  useEffect(() => {
    if (error) console.warn('Font load error:', error);
  }, [error]);

  useEffect(() => {
    if (loaded || error) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [loaded, error]);

  if (!loaded && !error) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <LanguageProvider>
      <AppThemeProvider>
        <AuthProvider>
          <SubscriptionProvider>
            <TourProvider>
              <RootLayoutNav />
            </TourProvider>
          </SubscriptionProvider>
        </AuthProvider>
      </AppThemeProvider>
    </LanguageProvider>
    </GestureHandlerRootView>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { session, loading, pendingPasswordReset, setPendingPasswordReset } = useAuth();
  const router = useRouter();
  const { t } = useLanguage();
  const { refreshSubscription } = useSubscription();
  const { completed, tourEnabled, startTour } = useTour();

  const [showSplash, setShowSplash] = useState(true);
  const [splashReady, setSplashReady] = useState(false);

  // When auth is ready, wait 1.2s then signal splash to exit
  useEffect(() => {
    if (loading) return;
    const t = setTimeout(() => setSplashReady(true), 1200);
    return () => clearTimeout(t);
  }, [loading]);

  const handleAuthCallback = useCallback(
    async (url: string) => {
      const params = parseAuthResponseFromUrl(url);
      if (!params) return;
      const { error } = await supabase.auth.setSession({
        access_token: params.access_token,
        refresh_token: params.refresh_token,
      });
      if (error) {
        console.warn('Auth callback setSession error:', error.message);
        return;
      }
      if (params.type === 'recovery') {
        setPendingPasswordReset(true);
      }
    },
    [setPendingPasswordReset]
  );

  const handleDeepLink = useCallback(
    async (event: { url: string }) => {
      const url = event?.url ?? '';
      if (isAuthCallbackUrl(url)) {
        await handleAuthCallback(url);
        return;
      }
      const { path } = Linking.parse(url);
      if (path === 'payment-complete') {
        await refreshSubscription();
        router.replace('/(tabs)');
      }
    },
    [router, refreshSubscription, handleAuthCallback]
  );

  useEffect(() => {
    const sub = Linking.addEventListener('url', handleDeepLink);
    return () => sub.remove();
  }, [handleDeepLink]);

  // Handle app opened from email link (cold start)
  useEffect(() => {
    Linking.getInitialURL().then((url) => {
      if (url && isAuthCallbackUrl(url)) {
        handleAuthCallback(url);
      }
    });
  }, [handleAuthCallback]);

  useEffect(() => {
    if (!loading && session && !completed && tourEnabled) {
      const t = setTimeout(() => startTour(), 800);
      return () => clearTimeout(t);
    }
  }, [loading, session, completed, tourEnabled, startTour]);

  if (showSplash) {
    return (
      <AnimatedSplash
        ready={splashReady}
        onComplete={() => setShowSplash(false)}
      />
    );
  }

  if (!loading && (!session || pendingPasswordReset)) {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <AuthScreen />
      </ThemeProvider>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="modal" options={{ title: t('settings'), presentation: 'modal' }} />
        <Stack.Screen name="terms" options={{ headerShown: false }} />
        </Stack>
        {session && <TourOverlay />}
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
