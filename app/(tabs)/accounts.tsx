import React, { useCallback, useState } from 'react';
import {
  StyleSheet,
  ScrollView,
  View,
  Text,
  Pressable,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { supabase, ensureSession } from '@/lib/supabase';
import type { BankAccount } from '@/types/database';
import { useFocusEffect } from 'expo-router';

const ACCOUNT_TYPES: { value: BankAccount['account_type']; label: string }[] = [
  { value: 'checking', label: 'Checking' },
  { value: 'savings', label: 'Savings' },
  { value: 'credit', label: 'Credit' },
  { value: 'investment', label: 'Investment' },
  { value: 'other', label: 'Other' },
];

export default function AccountsScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile, session } = useAuth();
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<BankAccount['account_type']>('checking');
  const [balance, setBalance] = useState('');
  const [currency, setCurrency] = useState(profile?.currency ?? 'USD');
  const [saving, setSaving] = useState(false);

  const loadAccounts = useCallback(async () => {
    if (!user?.id) {
      setAccounts([]);
      setLoading(false);
      return;
    }
    const { data } = await supabase
      .from('bank_accounts')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });
    setAccounts((data ?? []) as BankAccount[]);
    setLoading(false);
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      loadAccounts();
    }, [loadAccounts])
  );

  const openAdd = () => {
    setEditingId(null);
    setName('');
    setAccountType('checking');
    setBalance('');
    setCurrency(profile?.currency ?? 'USD');
    setShowForm(true);
  };

  const openEdit = (a: BankAccount) => {
    setEditingId(a.id);
    setName(a.name);
    setAccountType(a.account_type ?? 'checking');
    setBalance(String(a.balance));
    setCurrency(a.currency);
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
  };

  const save = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const numBalance = parseFloat(balance);
    if (isNaN(numBalance)) return;
    if (!user?.id) return;
    setSaving(true);
    await ensureSession(session);
    if (editingId) {
      const { error } = await (supabase.from('bank_accounts') as any)
        .update({
          name: trimmedName,
          account_type: accountType,
          balance: numBalance,
          currency: currency.trim() || 'USD',
        })
        .eq('id', editingId)
        .eq('user_id', user.id);
      if (error) Alert.alert('Error', error.message);
      else {
        closeForm();
        loadAccounts();
      }
    } else {
      const { error } = await (supabase.from('bank_accounts') as any).insert({
        user_id: user.id,
        name: trimmedName,
        account_type: accountType,
        balance: numBalance,
        currency: currency.trim() || 'USD',
      });
      if (error) Alert.alert('Error', error.message);
      else {
        closeForm();
        loadAccounts();
      }
    }
    setSaving(false);
  };

  const remove = (id: string) => {
    Alert.alert('Remove account', 'Remove this bank account?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await supabase.from('bank_accounts').delete().eq('id', id).eq('user_id', user?.id ?? '');
          if (editingId === id) closeForm();
          loadAccounts();
        },
      },
    ]);
  };

  const totalBalance = accounts.reduce((sum, a) => sum + a.balance, 0);
  const defaultCurrency = profile?.currency ?? 'USD';

  if (!user?.id) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>Bank accounts</Text>
        <Text style={[styles.hint, { color: colors.textSecondary }]}>
          Sign in or set up Supabase to add and track bank accounts.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled">
      <View style={[styles.totalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.totalLabel, { color: colors.textSecondary }]}>Total balance</Text>
        <Text style={[styles.totalAmount, { color: colors.text }]}>
          {defaultCurrency} {totalBalance.toLocaleString()}
        </Text>
      </View>

      {showForm && (
        <View style={[styles.formCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.formTitle, { color: colors.text }]}>
            {editingId ? 'Edit account' : 'Add account'}
          </Text>
          <TextInput
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            placeholder="Account name (e.g. Main Checking)"
            placeholderTextColor={colors.textSecondary}
            value={name}
            onChangeText={setName}
          />
          <View style={styles.typeRow}>
            {ACCOUNT_TYPES.map((t) => (
              <Pressable
                key={t.value}
                style={[
                  styles.typeChip,
                  {
                    backgroundColor: accountType === t.value ? colors.tint + '25' : colors.background,
                    borderColor: accountType === t.value ? colors.tint : colors.border,
                  },
                ]}
                onPress={() => setAccountType(t.value)}>
                <Text
                  style={[
                    styles.typeChipText,
                    { color: accountType === t.value ? colors.tint : colors.text },
                  ]}>
                  {t.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            placeholder="Balance"
            placeholderTextColor={colors.textSecondary}
            value={balance}
            onChangeText={setBalance}
            keyboardType="decimal-pad"
          />
          <TextInput
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            placeholder="Currency (e.g. USD)"
            placeholderTextColor={colors.textSecondary}
            value={currency}
            onChangeText={setCurrency}
          />
          <View style={styles.formActions}>
            <Pressable style={[styles.cancelBtn, { borderColor: colors.border }]} onPress={closeForm}>
              <Text style={[styles.cancelBtnText, { color: colors.text }]}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.saveBtn, { backgroundColor: colors.tint }]}
              onPress={save}
              disabled={saving}>
              {saving ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.saveBtnText}>Save</Text>
              )}
            </Pressable>
          </View>
        </View>
      )}

      {loading ? (
        <ActivityIndicator color={colors.tint} style={styles.loader} />
      ) : (
        <>
          {!showForm && (
            <Pressable
              style={[styles.addBtn, { backgroundColor: colors.tint }]}
              onPress={openAdd}>
              <SymbolView
                name={{ ios: 'plus.circle.fill', android: 'add', web: 'add' }}
                tintColor="#fff"
                size={22}
              />
              <Text style={styles.addBtnText}>Add bank account</Text>
            </Pressable>
          )}
          {accounts.map((a) => (
            <Pressable
              key={a.id}
              style={[styles.accountCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => openEdit(a)}>
              <View style={styles.accountRow}>
                <View>
                  <Text style={[styles.accountName, { color: colors.text }]}>{a.name}</Text>
                  <Text style={[styles.accountType, { color: colors.textSecondary }]}>
                    {ACCOUNT_TYPES.find((t) => t.value === a.account_type)?.label ?? 'Other'}
                  </Text>
                </View>
                <Text style={[styles.accountBalance, { color: colors.text }]}>
                  {a.currency} {a.balance.toLocaleString()}
                </Text>
              </View>
              <Pressable
                style={styles.deleteWrap}
                onPress={() => remove(a.id)}
                hitSlop={8}>
                <Text style={[styles.deleteText, { color: colors.negative }]}>Remove</Text>
              </Pressable>
            </Pressable>
          ))}
          {accounts.length === 0 && !showForm && (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No accounts yet. Tap "Add bank account" to add one.
            </Text>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 40 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  emptyTitle: { fontSize: 18, fontWeight: '600', marginBottom: 8 },
  hint: { fontSize: 14, textAlign: 'center' },
  totalCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    marginBottom: 20,
  },
  totalLabel: { fontSize: 14, marginBottom: 4 },
  totalAmount: { fontSize: 28, fontWeight: '700' },
  formCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    marginBottom: 20,
  },
  formTitle: { fontSize: 18, fontWeight: '600', marginBottom: 16 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 12,
  },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  typeChip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 2,
  },
  typeChipText: { fontSize: 13, fontWeight: '600' },
  formActions: { flexDirection: 'row', gap: 12, marginTop: 8 },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
  },
  cancelBtnText: { fontSize: 16, fontWeight: '600' },
  saveBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 12,
    marginBottom: 16,
  },
  addBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  loader: { marginVertical: 24 },
  accountCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  accountRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  accountName: { fontSize: 17, fontWeight: '600' },
  accountType: { fontSize: 13, marginTop: 2 },
  accountBalance: { fontSize: 18, fontWeight: '600' },
  deleteWrap: { marginTop: 12 },
  deleteText: { fontSize: 14 },
  emptyText: { fontSize: 14, textAlign: 'center', marginTop: 8 },
});
