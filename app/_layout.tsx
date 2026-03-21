import 'react-native-gesture-handler';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack, useRouter, type ErrorBoundaryProps } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Linking from 'expo-linking';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useCallback, useState, useRef } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, LogBox, AppState, type AppStateStatus } from 'react-native';
import * as Clipboard from 'expo-clipboard';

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
import { PaymentCaptureProvider, usePaymentCapture } from '@/contexts/PaymentCaptureContext';
import AuthScreen from '@/components/AuthScreen';
import TourOverlay from '@/components/TourOverlay';
import AnimatedSplash from '@/components/AnimatedSplash';
import PaymentCaptureModal from '@/components/PaymentCaptureModal';
import { suggestTransactionFromSms } from '@/lib/mpesaSmsParser';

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
              <PaymentCaptureProvider>
                <RootLayoutNav />
              </PaymentCaptureProvider>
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
  const { setPending } = usePaymentCapture();

  const [showSplash, setShowSplash] = useState(true);
  const [splashReady, setSplashReady] = useState(false);

  // ── Clipboard detection ──────────────────────────────────────────────────
  const lastClipboardRef = useRef<string>('');
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  const checkClipboard = useCallback(async () => {
    if (!session) return;
    try {
      const text = await Clipboard.getStringAsync();
      if (!text || text === lastClipboardRef.current || text.length > 2000) return;
      lastClipboardRef.current = text;
      const sug = suggestTransactionFromSms('clipboard-0', text, Date.now());
      if (!sug) return;
      setPending({ suggestion: sug, source: 'clipboard' });
    } catch {
      // clipboard unavailable — ignore silently
    }
  }, [session, setPending]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      const prev = appStateRef.current;
      appStateRef.current = next;
      if (prev.match(/inactive|background/) && next === 'active') {
        checkClipboard();
      }
    });
    return () => sub.remove();
  }, [checkClipboard]);

  // Also check clipboard once when user first logs in (cold start with something in clipboard)
  useEffect(() => {
    if (session) {
      const timer = setTimeout(checkClipboard, 1500);
      return () => clearTimeout(timer);
    }
  }, [!!session]); // eslint-disable-line react-hooks/exhaustive-deps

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
      const parsed = Linking.parse(url);
      if (parsed.path === 'payment-complete') {
        await refreshSubscription();
        router.replace('/(tabs)');
        return;
      }
      // Android share intent: aifinancialmgt://share?text=<encoded text>
      if (parsed.path === 'share' && parsed.queryParams?.text) {
        const sharedText = decodeURIComponent(String(parsed.queryParams.text));
        const sug = suggestTransactionFromSms('share-0', sharedText, Date.now());
        if (sug) {
          setPending({ suggestion: sug, source: 'share' });
        }
        return;
      }
    },
    [router, refreshSubscription, handleAuthCallback, setPending]
  );

  // Cold-start share intent (app launched via Share sheet)
  useEffect(() => {
    Linking.getInitialURL().then((url) => {
      if (!url) return;
      if (isAuthCallbackUrl(url)) {
        handleAuthCallback(url);
        return;
      }
      const parsed = Linking.parse(url);
      if (parsed.path === 'share' && parsed.queryParams?.text) {
        const sharedText = decodeURIComponent(String(parsed.queryParams.text));
        const sug = suggestTransactionFromSms('share-cold-0', sharedText, Date.now());
        if (sug) setPending({ suggestion: sug, source: 'share' });
      }
    });
  }, [handleAuthCallback, setPending]);

  useEffect(() => {
    const sub = Linking.addEventListener('url', handleDeepLink);
    return () => sub.remove();
  }, [handleDeepLink]);

  // Note: cold-start URL handled inside handleDeepLink above (consolidated)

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
        {session && <PaymentCaptureModal />}
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
