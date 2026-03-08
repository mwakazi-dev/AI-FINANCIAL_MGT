import React, { useState } from 'react';
import {
  StyleSheet, View, Text, TextInput, Pressable, Modal,
  ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator,
} from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';
import TermsContent from '@/components/TermsContent';

type Mode = 'login' | 'signup';

export default function AuthScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { t } = useLanguage();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [agreeToTerms, setAgreeToTerms] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const clearMessage = () => setMessage(null);

  const handleLogin = async () => {
    if (!email.trim() || !password) { setMessage({ type: 'error', text: 'Please enter email and password.' }); return; }
    setLoading(true); setMessage(null);
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (error) { setMessage({ type: 'error', text: error.message }); return; }
    if (data.session) setMessage({ type: 'success', text: 'Signed in.' });
  };

  const handleSignUp = async () => {
    if (!email.trim() || !password) { setMessage({ type: 'error', text: 'Please enter email and password.' }); return; }
    if (password.length < 6) { setMessage({ type: 'error', text: 'Password must be at least 6 characters.' }); return; }
    if (password !== confirmPassword) { setMessage({ type: 'error', text: 'Passwords do not match.' }); return; }
    if (!agreeToTerms) { setMessage({ type: 'error', text: t('terms_agree_required') }); return; }
    setLoading(true); setMessage(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(), password,
      options: { data: fullName.trim() ? { full_name: fullName.trim() } : undefined },
    });
    setLoading(false);
    if (error) { setMessage({ type: 'error', text: error.message }); return; }
    if (data.user && !data.session) {
      setMessage({ type: 'success', text: 'Account created! Check your email for a verification link, then log in.' });
      setMode('login'); return;
    }
    if (data.session) setMessage({ type: 'success', text: 'Welcome! Account created.' });
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) { setMessage({ type: 'error', text: 'Enter your email above first.' }); return; }
    setLoading(true); setMessage(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    setLoading(false);
    if (error) setMessage({ type: 'error', text: error.message });
    else setMessage({ type: 'success', text: 'Reset link sent to your email.' });
  };

  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>

        {/* Brand header */}
        <View style={styles.brand}>
          <View style={[styles.brandIcon, { backgroundColor: colors.tint }]}>
            <Text style={styles.brandIconText}>₣</Text>
          </View>
          <Text style={[styles.brandName, { color: colors.text }]}>FinanceAI</Text>
          <Text style={[styles.brandTagline, { color: colors.textSecondary }]}>
            Your AI-powered money manager
          </Text>
        </View>

        {/* Mode tabs */}
        <View style={[styles.tabs, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {(['login', 'signup'] as Mode[]).map((m) => (
            <Pressable key={m} style={[styles.tab, mode === m && { backgroundColor: colors.tint }]}
              onPress={() => { setMode(m); setMessage(null); if (m === 'signup') setAgreeToTerms(false); }}>
              <Text style={[styles.tabText, { color: mode === m ? '#fff' : colors.textSecondary }]}>
                {m === 'login' ? t('auth_login') : t('auth_signup')}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Form card */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>

          {message && (
            <View style={[styles.msgBox, {
              backgroundColor: message.type === 'error' ? colors.negativeMuted : colors.positiveMuted,
            }]}>
              <Text style={[styles.msgText, {
                color: message.type === 'error' ? colors.negative : colors.positive,
              }]}>
                {message.type === 'error' ? '✕ ' : '✓ '}{message.text}
              </Text>
            </View>
          )}

          {mode === 'signup' && (
            <>
              <Text style={[styles.label, { color: colors.textSecondary }]}>{t('auth_name')}</Text>
              <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                placeholder="e.g. Johnson Mwakazi" placeholderTextColor={colors.textSecondary}
                value={fullName} onChangeText={setFullName} />
            </>
          )}

          <Text style={[styles.label, { color: colors.textSecondary }]}>{t('auth_email')}</Text>
          <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
            placeholder="you@example.com" placeholderTextColor={colors.textSecondary}
            value={email} onChangeText={(t) => { setEmail(t); clearMessage(); }}
            keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />

          <Text style={[styles.label, { color: colors.textSecondary }]}>{t('auth_password')}</Text>
          <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
            placeholder="••••••••" placeholderTextColor={colors.textSecondary}
            value={password} onChangeText={(t) => { setPassword(t); clearMessage(); }}
            secureTextEntry />

          {mode === 'signup' && (
            <>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Confirm password</Text>
              <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                placeholder="••••••••" placeholderTextColor={colors.textSecondary}
                value={confirmPassword} onChangeText={(t) => { setConfirmPassword(t); clearMessage(); }}
                secureTextEntry />
              <View style={styles.termsRow}>
                <Pressable onPress={() => setAgreeToTerms((v) => !v)} style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}>
                  <View style={[styles.checkbox, { borderColor: agreeToTerms ? colors.tint : colors.border, backgroundColor: agreeToTerms ? colors.tint : 'transparent' }]}>
                    {agreeToTerms && <Text style={styles.checkmark}>✓</Text>}
                  </View>
                </Pressable>
                <Text style={[styles.termsLabel, { color: colors.text }]}>
                  {t('agree_to_terms_1')}{' '}
                  <Text style={{ color: colors.tint, fontWeight: '600' }} onPress={() => setShowTermsModal(true)}>
                    {t('terms_and_conditions')}
                  </Text>
                  {t('agree_to_terms_2') ? ` ${t('agree_to_terms_2')}` : ''}
                </Text>
              </View>
              <View style={[styles.verifyNotice, { backgroundColor: colors.tintMuted }]}>
                <Text style={[styles.verifyText, { color: colors.tint }]}>
                  📧 {t('auth_verify_body')}
                </Text>
              </View>
            </>
          )}

          <Pressable style={[styles.primaryBtn, { backgroundColor: loading ? colors.border : colors.tint }]}
            onPress={mode === 'login' ? handleLogin : handleSignUp} disabled={loading}>
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={styles.primaryBtnText}>{mode === 'login' ? t('auth_login_btn') : t('auth_signup_btn')}</Text>}
          </Pressable>

          {mode === 'login' && (
            <Pressable style={styles.forgotWrap} onPress={handleForgotPassword}>
              <Text style={[styles.forgotText, { color: colors.textSecondary }]}>Forgot password?</Text>
            </Pressable>
          )}
        </View>

        <Text style={[styles.switchHint, { color: colors.textSecondary }]}>
          {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
          <Text style={{ color: colors.tint, fontWeight: '700' }}
            onPress={() => { setMode(mode === 'login' ? 'signup' : 'login'); setMessage(null); }}>
            {mode === 'login' ? t('auth_signup') : t('auth_login')}
          </Text>
        </Text>

        <Pressable style={styles.termsLinkWrap} onPress={() => setShowTermsModal(true)}>
          <Text style={[styles.termsLink, { color: colors.textSecondary }]}>{t('terms_and_conditions')}</Text>
        </Pressable>
      </ScrollView>

      <Modal visible={showTermsModal} animationType="slide" presentationStyle="pageSheet">
        <View style={[styles.modalSafe, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>{t('terms_title')}</Text>
            <Pressable onPress={() => setShowTermsModal(false)} style={styles.modalClose}>
              <Text style={[styles.modalCloseText, { color: colors.tint }]}>{t('close')}</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.modalScroll} showsVerticalScrollIndicator={false}>
            <TermsContent />
          </ScrollView>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 48 },

  brand: { alignItems: 'center', marginBottom: 32, gap: 8 },
  brandIcon: { width: 72, height: 72, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  brandIconText: { color: '#fff', fontSize: 38, fontWeight: '800' },
  brandName: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  brandTagline: { fontSize: 14 },

  tabs: {
    flexDirection: 'row', borderRadius: 16, borderWidth: 1,
    padding: 4, marginBottom: 20,
  },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center' },
  tabText: { fontSize: 15, fontWeight: '600' },

  card: { borderRadius: 24, borderWidth: 1, padding: 24, marginBottom: 20, gap: 2 },

  msgBox: { borderRadius: 12, padding: 14, marginBottom: 12 },
  msgText: { fontSize: 14, fontWeight: '500', lineHeight: 20 },

  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8, marginTop: 12 },
  input: {
    borderWidth: 1, borderRadius: 14,
    paddingHorizontal: 16, paddingVertical: 14, fontSize: 16,
  },

  verifyNotice: { borderRadius: 12, padding: 12, marginTop: 12 },
  verifyText: { fontSize: 13, lineHeight: 20 },

  termsRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 16, gap: 12 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  checkmark: { color: '#fff', fontSize: 14, fontWeight: '700' },
  termsLabel: { flex: 1, fontSize: 14, lineHeight: 20 },

  primaryBtn: { borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginTop: 20 },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  forgotWrap: { alignItems: 'center', marginTop: 16 },
  forgotText: { fontSize: 14 },

  switchHint: { textAlign: 'center', fontSize: 14, marginTop: 8 },
  termsLinkWrap: { alignItems: 'center', marginTop: 24, marginBottom: 16 },
  termsLink: { fontSize: 13 },

  modalSafe: { flex: 1 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  modalTitle: { fontSize: 17, fontWeight: '600' },
  modalClose: { padding: 8 },
  modalCloseText: { fontSize: 16, fontWeight: '600' },
  modalScroll: { padding: 24, paddingBottom: 48 },
});
