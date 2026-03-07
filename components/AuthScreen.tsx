import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { supabase } from '@/lib/supabase';

type Mode = 'login' | 'signup';

export default function AuthScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const clearMessage = () => setMessage(null);

  const handleLogin = async () => {
    const e = email.trim();
    const p = password;
    if (!e || !p) {
      setMessage({ type: 'error', text: 'Please enter email and password.' });
      return;
    }
    setLoading(true);
    setMessage(null);
    const { data, error } = await supabase.auth.signInWithPassword({ email: e, password: p });
    setLoading(false);
    if (error) {
      setMessage({ type: 'error', text: error.message || 'Login failed.' });
      return;
    }
    if (data.session) {
      setMessage({ type: 'success', text: 'Signed in.' });
    }
  };

  const handleSignUp = async () => {
    const e = email.trim();
    const p = password;
    const cp = confirmPassword;
    if (!e || !p) {
      setMessage({ type: 'error', text: 'Please enter email and password.' });
      return;
    }
    if (p.length < 6) {
      setMessage({ type: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }
    if (p !== cp) {
      setMessage({ type: 'error', text: 'Passwords do not match.' });
      return;
    }
    setLoading(true);
    setMessage(null);
    const { data, error } = await supabase.auth.signUp({
      email: e,
      password: p,
      options: {
        data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
        emailRedirectTo: undefined,
      },
    });
    setLoading(false);
    if (error) {
      setMessage({ type: 'error', text: error.message || 'Sign up failed.' });
      return;
    }
    // With Supabase "Confirm email" enabled, session is null until the user verifies.
    if (data.user && !data.session) {
      setMessage({
        type: 'success',
        text: 'Account created. We sent a verification link to your email. Open it to verify your account, then log in below.',
      });
      setMode('login');
      return;
    }
    if (data.session) {
      // Email confirmation is disabled in Supabase; user is signed in.
      setMessage({ type: 'success', text: 'Account created. You are signed in.' });
    }
  };

  const handleForgotPassword = async () => {
    const e = email.trim();
    if (!e) {
      setMessage({ type: 'error', text: 'Enter your email above, then tap Forgot password.' });
      return;
    }
    setLoading(true);
    setMessage(null);
    const { error } = await supabase.auth.resetPasswordForEmail(e, {
      redirectTo: undefined,
    });
    setLoading(false);
    if (error) {
      setMessage({ type: 'error', text: error.message || 'Failed to send reset email.' });
      return;
    }
    setMessage({ type: 'success', text: 'Check your email for a password reset link.' });
  };

  const onSubmit = () => {
    if (mode === 'login') handleLogin();
    else handleSignUp();
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.text }]}>
            {mode === 'login' ? 'Log in' : 'Create account'}
          </Text>
          {mode === 'signup' && (
            <Text style={[styles.verifyHint, { color: colors.textSecondary }]}>
              You’ll need to verify your email before you can log in.
            </Text>
          )}

          {message && (
            <View
              style={[
                styles.messageBox,
                { backgroundColor: message.type === 'error' ? colors.negative + '20' : colors.positive + '20' },
              ]}>
              <Text
                style={[
                  styles.messageText,
                  { color: message.type === 'error' ? colors.negative : colors.positive },
                ]}>
                {message.text}
              </Text>
            </View>
          )}

          <TextInput
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            placeholder="Email"
            placeholderTextColor={colors.textSecondary}
            value={email}
            onChangeText={(t) => { setEmail(t); clearMessage(); }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TextInput
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            placeholder="Password"
            placeholderTextColor={colors.textSecondary}
            value={password}
            onChangeText={(t) => { setPassword(t); clearMessage(); }}
            secureTextEntry
          />
          {mode === 'signup' && (
            <>
              <TextInput
                style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                placeholder="Confirm password"
                placeholderTextColor={colors.textSecondary}
                value={confirmPassword}
                onChangeText={(t) => { setConfirmPassword(t); clearMessage(); }}
                secureTextEntry
              />
              <TextInput
                style={[styles.input, { color: colors.text, borderColor: colors.border }]}
                placeholder="Full name (optional)"
                placeholderTextColor={colors.textSecondary}
                value={fullName}
                onChangeText={setFullName}
              />
            </>
          )}

          <Pressable
            style={[styles.primaryBtn, { backgroundColor: colors.tint }]}
            onPress={onSubmit}
            disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {mode === 'login' ? 'Log in' : 'Create account'}
              </Text>
            )}
          </Pressable>

          {mode === 'login' && (
            <Pressable onPress={handleForgotPassword} style={styles.linkWrap}>
              <Text style={[styles.link, { color: colors.tint }]}>Forgot password?</Text>
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setMessage(null);
            }}
            style={styles.linkWrap}>
            <Text style={[styles.link, { color: colors.tint }]}>
              {mode === 'login'
                ? "Don't have an account? Sign up"
                : 'Already have an account? Log in'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingVertical: 48 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
  },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 8, textAlign: 'center' },
  verifyHint: { fontSize: 13, textAlign: 'center', marginBottom: 16 },
  messageBox: { padding: 12, borderRadius: 12, marginBottom: 16 },
  messageText: { fontSize: 14 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    marginBottom: 12,
  },
  primaryBtn: {
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  linkWrap: { alignItems: 'center', marginTop: 16 },
  link: { fontSize: 15 },
});
