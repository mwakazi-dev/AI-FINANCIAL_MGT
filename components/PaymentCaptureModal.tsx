/**
 * Global confirm modal for quick-capture transactions.
 * Shown when a payment is detected via:
 *  - iOS / Android clipboard (user copied bank SMS, then opened Valmo)
 *  - Android share sheet (user shared text directly to Valmo)
 *
 * User can pick which account to save to, edit fields, then confirm.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  SafeAreaView,
  View,
  Text,
  Pressable,
  TextInput,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Alert,
} from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { usePaymentCapture } from '@/contexts/PaymentCaptureContext';
import { addAccountTransaction } from '@/lib/accountTransactions';
import { checkTransactionLimit } from '@/lib/subscription';
import { supabase, ensureSession } from '@/lib/supabase';
import type { BankAccount } from '@/types/database';
import type { SmsTxSuggestion } from '@/lib/mpesaSmsParser';
import { matchBankAccountToSms } from '@/lib/smsAccountMatch';
import UpgradeModal from '@/components/UpgradeModal';

export default function PaymentCaptureModal() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { t } = useLanguage();
  const { user, profile, session } = useAuth();
  const { pending, dismiss } = usePaymentCapture();

  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [reference, setReference] = useState('');
  const [txDate, setTxDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);

  const loadAccountsForSuggestion = useCallback(
    async (s: SmsTxSuggestion) => {
      if (!user?.id) return;
      const { data } = await (supabase as any)
        .from('bank_accounts')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });
      const list = (data ?? []) as BankAccount[];
      setAccounts(list);
      if (list.length === 0) {
        setSelectedAccountId(null);
        return;
      }
      const route = matchBankAccountToSms(list, s.rawBody, s.senderAddress ?? '');
      setSelectedAccountId(route?.accountId ?? list[0].id);
    },
    [user?.id]
  );

  // Pre-fill fields whenever a new suggestion arrives
  useEffect(() => {
    if (!pending) return;
    const s = pending.suggestion;
    setAmount(String(s.amount));
    setNote(s.note ?? '');
    setReference(s.reference ?? '');
    setTxDate(s.transaction_date);
    void loadAccountsForSuggestion(s);
  }, [pending, loadAccountsForSuggestion]);

  const handleSave = async () => {
    if (!user?.id || !selectedAccountId) return;
    const parsed = parseFloat(amount);
    if (isNaN(parsed) || parsed <= 0) {
      Alert.alert(t('error'), 'Enter a valid amount');
      return;
    }
    const limitCheck = await checkTransactionLimit(user.id);
    if (!limitCheck.allowed) {
      setShowUpgrade(true);
      return;
    }
    setSaving(true);
    await ensureSession(session);
    const result = await addAccountTransaction(user.id, {
      bank_account_id: selectedAccountId,
      type: pending!.suggestion.type,
      amount: parsed,
      reference: reference.trim() || null,
      note: note.trim() || null,
      transaction_date: txDate,
    });
    setSaving(false);
    if (result.success) {
      dismiss();
      Alert.alert(t('done'), t('capture_saved'));
    } else {
      Alert.alert(t('error'), result.error ?? 'Save failed');
    }
  };

  if (!pending) return null;

  const sug = pending.suggestion;
  const isDeposit = sug.type === 'deposit';
  const titleKey = pending.source === 'clipboard' ? 'capture_title_clipboard' : 'capture_title_share';
  const subtitleKey = pending.source === 'clipboard' ? 'capture_subtitle_clipboard' : 'capture_subtitle_share';
  const amountColor = isDeposit ? colors.positive : colors.negative;

  return (
    <>
      <Modal
        visible
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={dismiss}>
        <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]}>
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View style={styles.headerLeft}>
              <Text style={styles.headerEmoji}>{isDeposit ? '📥' : '📤'}</Text>
              <View>
                <Text style={[styles.headerTitle, { color: colors.text }]}>{t(titleKey)}</Text>
                <Text style={[styles.headerSub, { color: colors.textSecondary }]}>{t(subtitleKey)}</Text>
              </View>
            </View>
            <Pressable onPress={dismiss} hitSlop={12}>
              <Text style={[styles.dismissText, { color: colors.textSecondary }]}>{t('capture_dismiss')}</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {/* Parsed amount pill */}
            <View style={[styles.amountPill, { backgroundColor: isDeposit ? colors.positiveMuted : colors.negativeMuted }]}>
              <Text style={[styles.amountPillSign, { color: amountColor }]}>{isDeposit ? '+' : '−'}</Text>
              <TextInput
                style={[styles.amountInput, { color: amountColor }]}
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                selectTextOnFocus
              />
            </View>

            {/* Source text preview */}
            <View style={[styles.previewCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.previewLabel, { color: colors.textSecondary }]}>Parsed from</Text>
              <Text style={[styles.previewText, { color: colors.text }]} numberOfLines={4}>
                {sug.preview}
              </Text>
            </View>

            {/* Account picker */}
            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('capture_select_account')}</Text>
            {accounts.length === 0 ? (
              <Text style={[styles.noAccounts, { color: colors.textSecondary }]}>{t('capture_no_accounts')}</Text>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.accountScroll}
                contentContainerStyle={styles.accountScrollContent}>
                {accounts.map((acc) => {
                  const sel = selectedAccountId === acc.id;
                  return (
                    <Pressable
                      key={acc.id}
                      onPress={() => setSelectedAccountId(acc.id)}
                      style={[
                        styles.accountChip,
                        {
                          backgroundColor: sel ? colors.tint : colors.card,
                          borderColor: sel ? colors.tint : colors.border,
                        },
                      ]}>
                      <Text style={[styles.accountChipText, { color: sel ? '#fff' : colors.text }]} numberOfLines={1}>
                        {acc.name}
                      </Text>
                      <Text style={[styles.accountChipBal, { color: sel ? 'rgba(255,255,255,0.8)' : colors.textSecondary }]}>
                        {acc.currency} {Number(acc.balance).toLocaleString()}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            {/* Editable fields */}
            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('tx_reference')}</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              value={reference}
              onChangeText={setReference}
              placeholder="e.g. M-Pesa ref"
              placeholderTextColor={colors.textSecondary}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('tx_note')}</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              value={note}
              onChangeText={setNote}
              placeholder="Optional"
              placeholderTextColor={colors.textSecondary}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('tx_date')}</Text>
            <TextInput
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              value={txDate}
              onChangeText={setTxDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textSecondary}
            />

            {/* Actions */}
            <View style={styles.actions}>
              <Pressable
                style={[styles.cancelBtn, { borderColor: colors.border }]}
                onPress={dismiss}>
                <Text style={[styles.cancelText, { color: colors.textSecondary }]}>{t('cancel')}</Text>
              </Pressable>
              <Pressable
                style={[styles.saveBtn, { backgroundColor: colors.tint, opacity: accounts.length === 0 ? 0.4 : 1 }]}
                onPress={handleSave}
                disabled={saving || accounts.length === 0}>
                {saving
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={styles.saveBtnText}>{t('capture_save')}</Text>}
              </Pressable>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <UpgradeModal visible={showUpgrade} onClose={() => setShowUpgrade(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  headerEmoji: { fontSize: 32 },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  headerSub: { fontSize: 12, marginTop: 2, lineHeight: 16 },
  dismissText: { fontSize: 15, fontWeight: '600' },
  body: { padding: 20, paddingBottom: 48, gap: 4 },
  amountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 24,
    marginBottom: 16,
  },
  amountPillSign: { fontSize: 28, fontWeight: '800', marginRight: 4 },
  amountInput: { fontSize: 36, fontWeight: '800', minWidth: 80, textAlign: 'center' },
  previewCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 20,
  },
  previewLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  previewText: { fontSize: 13, lineHeight: 19 },
  label: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 16, marginBottom: 6 },
  noAccounts: { fontSize: 14, marginBottom: 16 },
  accountScroll: { marginBottom: 8 },
  accountScrollContent: { gap: 10, paddingRight: 4 },
  accountChip: {
    borderRadius: 14,
    borderWidth: 1.5,
    paddingVertical: 10,
    paddingHorizontal: 16,
    minWidth: 120,
  },
  accountChipText: { fontSize: 14, fontWeight: '700' },
  accountChipBal: { fontSize: 12, marginTop: 2 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 4,
  },
  actions: { flexDirection: 'row', gap: 12, marginTop: 28 },
  cancelBtn: { flex: 1, borderRadius: 14, borderWidth: 1, paddingVertical: 14, alignItems: 'center' },
  cancelText: { fontWeight: '700', fontSize: 15 },
  saveBtn: { flex: 2, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
