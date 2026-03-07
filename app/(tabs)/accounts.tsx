import React, { useCallback, useState } from 'react';
import {
  StyleSheet, ScrollView, View, Text, Pressable,
  TextInput, Alert, ActivityIndicator, Modal, SafeAreaView,
} from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase, ensureSession } from '@/lib/supabase';
import type { BankAccount } from '@/types/database';
import { useFocusEffect } from 'expo-router';

const ACCOUNT_TYPES: { value: BankAccount['account_type']; label: string; emoji: string }[] = [
  { value: 'checking',   label: 'Checking',   emoji: '💳' },
  { value: 'savings',    label: 'Savings',    emoji: '🏦' },
  { value: 'credit',     label: 'Credit',     emoji: '💰' },
  { value: 'investment', label: 'Investment', emoji: '📈' },
  { value: 'other',      label: 'Other',      emoji: '📋' },
];

const ACCOUNT_BG = ['#0D9488', '#7C3AED', '#2563EB', '#D97706', '#059669'];

export default function AccountsScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile, session } = useAuth();
  const { t } = useLanguage();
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
    if (!user?.id) { setAccounts([]); setLoading(false); return; }
    const { data } = await (supabase as any).from('bank_accounts').select('*')
      .eq('user_id', user.id).order('created_at', { ascending: true });
    setAccounts((data ?? []) as BankAccount[]);
    setLoading(false);
  }, [user?.id]);

  useFocusEffect(useCallback(() => { setLoading(true); loadAccounts(); }, [loadAccounts]));

  const openAdd = () => {
    setEditingId(null); setName(''); setAccountType('checking');
    setBalance(''); setCurrency(profile?.currency ?? 'USD'); setShowForm(true);
  };

  const openEdit = (a: BankAccount) => {
    setEditingId(a.id); setName(a.name);
    setAccountType(a.account_type ?? 'checking');
    setBalance(String(a.balance)); setCurrency(a.currency); setShowForm(true);
  };

  const closeForm = () => { setShowForm(false); setEditingId(null); };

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
        .update({ name: trimmedName, account_type: accountType, balance: numBalance, currency: currency.trim() || 'USD' })
        .eq('id', editingId).eq('user_id', user.id);
      if (error) Alert.alert('Error', error.message);
      else { closeForm(); loadAccounts(); }
    } else {
      const { error } = await (supabase.from('bank_accounts') as any)
        .insert({ user_id: user.id, name: trimmedName, account_type: accountType, balance: numBalance, currency: currency.trim() || 'USD' });
      if (error) Alert.alert('Error', error.message);
      else { closeForm(); loadAccounts(); }
    }
    setSaving(false);
  };

  const remove = (id: string) => {
    Alert.alert('Remove account', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        await supabase.from('bank_accounts').delete().eq('id', id).eq('user_id', user?.id ?? '');
        if (editingId === id) closeForm();
        loadAccounts();
      }},
    ]);
  };

  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);
  const defaultCurrency = profile?.currency ?? 'USD';

  if (!user?.id) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Text style={styles.centeredEmoji}>🏦</Text>
        <Text style={[styles.centeredTitle, { color: colors.text }]}>{t('accounts_title')}</Text>
        <Text style={[styles.centeredSub, { color: colors.textSecondary }]}>{t('sign_out')}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

        {/* Header */}
        <View style={styles.pageHeader}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>{t('accounts_title')}</Text>
          <Pressable style={[styles.addBtn, { backgroundColor: colors.tint }]} onPress={openAdd}>
            <Text style={styles.addBtnText}>+ {t('add')}</Text>
          </Pressable>
        </View>

        {/* Total balance hero */}
        <View style={[styles.heroCard, { backgroundColor: colors.hero }]}>
          <Text style={[styles.heroLabel, { color: colors.heroText, opacity: 0.75 }]}>{t('accounts_total')}</Text>
          <Text style={[styles.heroAmount, { color: colors.heroText }]}>
            {defaultCurrency} {totalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Text>
          <Text style={[styles.heroSub, { color: colors.heroText, opacity: 0.65 }]}>
            {accounts.length} account{accounts.length !== 1 ? 's' : ''}
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.tint} style={{ marginTop: 32 }} />
        ) : accounts.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={styles.emptyEmoji}>🏦</Text>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('accounts_empty')}</Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              {t('accounts_add')}
            </Text>
            <Pressable style={[styles.primaryBtn, { backgroundColor: colors.tint }]} onPress={openAdd}>
              <Text style={styles.primaryBtnText}>{t('accounts_add')}</Text>
            </Pressable>
          </View>
        ) : (
          accounts.map((a, idx) => {
            const typeInfo = ACCOUNT_TYPES.find((t) => t.value === a.account_type) ?? ACCOUNT_TYPES[0];
            const cardBg = ACCOUNT_BG[idx % ACCOUNT_BG.length];
            const balPct = totalBalance > 0 ? (a.balance / totalBalance) * 100 : 0;
            return (
              <Pressable key={a.id} style={[styles.accountCard, { backgroundColor: cardBg }]}
                onPress={() => openEdit(a)}>
                <View style={styles.accountCardTop}>
                  <View style={styles.accountCardLeft}>
                    <Text style={styles.accountEmoji}>{typeInfo.emoji}</Text>
                    <View>
                      <Text style={styles.accountName}>{a.name}</Text>
                      <Text style={styles.accountTypeLabel}>{typeInfo.label}</Text>
                    </View>
                  </View>
                  <Pressable style={styles.accountEditBtn} onPress={() => remove(a.id)} hitSlop={12}>
                    <Text style={styles.accountEditText}>✕</Text>
                  </Pressable>
                </View>
                <Text style={styles.accountBalance}>
                  {a.currency} {Number(a.balance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>
                <View style={styles.accountCardBottom}>
                  <View style={styles.accountBarTrack}>
                    <View style={[styles.accountBarFill, { width: `${balPct}%` as any }]} />
                  </View>
                  <Text style={styles.accountPct}>{balPct.toFixed(0)}% of total</Text>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {/* Add/Edit bottom sheet modal */}
      <Modal visible={showForm} animationType="slide" presentationStyle="pageSheet" onRequestClose={closeForm}>
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {editingId ? t('edit') : t('accounts_add')}
            </Text>
            <Pressable onPress={closeForm}>
              <Text style={[styles.modalClose, { color: colors.tint }]}>{t('cancel')}</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('accounts_name')}</Text>
            <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder="e.g. NCBA Savings" placeholderTextColor={colors.textSecondary}
              value={name} onChangeText={setName} />

            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('accounts_type')}</Text>
            <View style={styles.typeGrid}>
              {ACCOUNT_TYPES.map((acType) => {
                const sel = accountType === acType.value;
                return (
                  <Pressable key={acType.value}
                    style={[styles.typeTile, {
                      backgroundColor: sel ? colors.tint + '15' : colors.card,
                      borderColor: sel ? colors.tint : colors.border, borderWidth: sel ? 2 : 1,
                    }]}
                    onPress={() => setAccountType(acType.value)}>
                    <Text style={styles.typeEmoji}>{acType.emoji}</Text>
                    <Text style={[styles.typeLabel, { color: sel ? colors.tint : colors.text }]}>{acType.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('accounts_balance')}</Text>
            <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder="0.00" placeholderTextColor={colors.textSecondary}
              value={balance} onChangeText={setBalance} keyboardType="decimal-pad" />

            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('currency')}</Text>
            <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder="USD" placeholderTextColor={colors.textSecondary}
              value={currency} onChangeText={setCurrency} autoCapitalize="characters" />

            <Pressable style={[styles.saveBtn, { backgroundColor: colors.tint }]}
              onPress={save} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>{t('save')}</Text>}
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: 48 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  centeredEmoji: { fontSize: 40, marginBottom: 8 },
  centeredTitle: { fontSize: 20, fontWeight: '700' },
  centeredSub: { fontSize: 14, textAlign: 'center' },

  pageHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20,
  },
  pageTitle: { fontSize: 28, fontWeight: '800' },
  addBtn: { paddingVertical: 8, paddingHorizontal: 18, borderRadius: 20 },
  addBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },

  heroCard: {
    marginHorizontal: 20, borderRadius: 24, padding: 24, marginBottom: 24,
  },
  heroLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  heroAmount: { fontSize: 36, fontWeight: '800', letterSpacing: -1, marginBottom: 6 },
  heroSub: { fontSize: 13 },

  emptyCard: {
    margin: 20, borderRadius: 24, borderWidth: 1, padding: 32, alignItems: 'center', gap: 8,
  },
  emptyEmoji: { fontSize: 40, marginBottom: 8 },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  emptySub: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primaryBtn: { borderRadius: 14, paddingVertical: 14, paddingHorizontal: 24, alignItems: 'center', marginTop: 8 },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },

  accountCard: {
    marginHorizontal: 20, marginBottom: 16, borderRadius: 24, padding: 20,
  },
  accountCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  accountCardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  accountEmoji: { fontSize: 28, width: 40, textAlign: 'center' },
  accountName: { fontSize: 16, fontWeight: '700', color: '#fff' },
  accountTypeLabel: { fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  accountEditBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  accountEditText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  accountBalance: { fontSize: 28, fontWeight: '800', color: '#fff', letterSpacing: -0.5, marginBottom: 16 },
  accountCardBottom: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  accountBarTrack: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
  accountBarFill: { height: 4, borderRadius: 2, backgroundColor: '#fff' },
  accountPct: { fontSize: 12, color: 'rgba(255,255,255,0.7)', minWidth: 60, textAlign: 'right' },

  // Modal
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 20, fontWeight: '700' },
  modalClose: { fontSize: 16, fontWeight: '600' },
  modalContent: { padding: 20, gap: 4, paddingBottom: 40 },
  inputLabel: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8, marginTop: 8 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, marginBottom: 4 },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  typeTile: {
    width: '30%', flexGrow: 1, borderRadius: 14, padding: 12,
    alignItems: 'center', gap: 4,
  },
  typeEmoji: { fontSize: 24 },
  typeLabel: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  saveBtn: { borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginTop: 20 },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
