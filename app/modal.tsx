import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, Pressable, Alert } from 'react-native';
import { View, Text } from '@/components/Themed';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

export default function ModalScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile, refreshProfile, signOut } = useAuth();
  const router = useRouter();
  const [income, setIncome] = useState(String(profile?.monthly_income ?? ''));
  const [currency, setCurrency] = useState(profile?.currency ?? 'USD');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!user?.id) return;
    setSaving(true);
    const num = parseFloat(income);
    const { error } = await (supabase.from('profiles') as any)
      .update({
        monthly_income: isNaN(num) ? 0 : num,
        currency: currency.trim() || 'USD',
      })
      .eq('id', user.id);
    setSaving(false);
    if (error) Alert.alert('Error', error.message);
    else {
      await refreshProfile();
      router.back();
    }
  };

  const handleSignOut = () => {
    router.back();
    signOut();
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.title, { color: colors.text }]}>Settings</Text>
      {user?.email && (
        <Text style={[styles.email, { color: colors.textSecondary }]}>{user.email}</Text>
      )}
      <Text style={[styles.label, { color: colors.textSecondary }]}>Monthly income</Text>
      <TextInput
        style={[styles.input, { color: colors.text, borderColor: colors.border }]}
        placeholder="0"
        placeholderTextColor={colors.textSecondary}
        value={income}
        onChangeText={setIncome}
        keyboardType="decimal-pad"
      />
      <Text style={[styles.label, { color: colors.textSecondary }]}>Currency</Text>
      <TextInput
        style={[styles.input, { color: colors.text, borderColor: colors.border }]}
        placeholder="USD"
        placeholderTextColor={colors.textSecondary}
        value={currency}
        onChangeText={setCurrency}
      />
      <Pressable
        style={[styles.btn, { backgroundColor: colors.tint }]}
        onPress={save}
        disabled={saving}>
        <Text style={styles.btnText}>Save</Text>
      </Pressable>
      <Pressable
        style={[styles.signOutBtn, { borderColor: colors.border }]}
        onPress={handleSignOut}>
        <Text style={[styles.signOutText, { color: colors.negative }]}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 8 },
  email: { fontSize: 14, marginBottom: 20 },
  label: { fontSize: 14, marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    marginBottom: 20,
  },
  btn: {
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  signOutBtn: {
    marginTop: 24,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
  },
  signOutText: { fontSize: 16, fontWeight: '600' },
});
