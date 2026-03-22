import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet, ScrollView, View, Text, Pressable,
  TextInput, Alert, ActivityIndicator, Modal, SafeAreaView,
  FlatList, Platform, Switch,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { useTourTarget } from '@/contexts/TourContext';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase, ensureSession } from '@/lib/supabase';
import type { BankAccount } from '@/types/database';
import type { AccountTransaction } from '@/types/database';
import type { Budget, BudgetCategory } from '@/types/database';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  fetchAllActivityForAccount,
  fetchReferenceKeysForAccount,
  addAccountTransaction,
  deleteAccountTransaction,
  type TransactionType,
} from '@/lib/accountTransactions';
import { checkAccountLimit, checkTransactionLimit } from '@/lib/subscription';
import UpgradeModal from '@/components/UpgradeModal';
import {
  listRecurringForAccount,
  createRecurringTransaction,
  deleteRecurringTransaction,
  suggestRecurringFromHistory,
  type RecurringTransaction,
  type RecurringTxInput,
} from '@/lib/recurringTransactions';
import { projectBalance } from '@/lib/balancePrediction';
import { learnCategory, suggestCategoryForNote } from '@/lib/categoryLearning';
import { pickReceiptImage, captureReceiptPhoto, extractReceiptData } from '@/lib/receiptCapture';
import {
  isAndroidSmsImportSupported,
  requestReadSmsPermission,
  listAllInboxSms,
} from '@/lib/androidSms';
import { suggestTransactionFromSms, isLikelyTrustedPaymentSender, type SmsTxSuggestion } from '@/lib/mpesaSmsParser';
import { getAccountNameById, matchBankAccountToSms } from '@/lib/smsAccountMatch';
import { normalizeTransactionRef } from '@/lib/transactionRefs';
import { parseTransactionCsv, type CsvTxSuggestion } from '@/lib/csvTransactionImport';

const ACCOUNT_TYPES: { value: BankAccount['account_type']; label: string; emoji: string }[] = [
  { value: 'checking',   label: 'Checking',   emoji: '💳' },
  { value: 'savings',    label: 'Savings',    emoji: '🏦' },
  { value: 'credit',     label: 'Credit',     emoji: '💰' },
  { value: 'investment', label: 'Investment', emoji: '📈' },
  { value: 'other',      label: 'Other',      emoji: '📋' },
];

/** Preset colors for account cards; user can pick one per account. */
const ACCOUNT_COLORS = ['#0D9488', '#7C3AED', '#2563EB', '#D97706', '#059669', '#DC2626', '#0891B2', '#4F46E5'];

function getAccountColor(account: BankAccount, index: number): string {
  return (account as BankAccount & { color?: string | null }).color ?? ACCOUNT_COLORS[index % ACCOUNT_COLORS.length];
}

const TX_TYPES: { value: TransactionType; labelKey: 'tx_deposit' | 'tx_withdrawal' | 'tx_transfer'; emoji: string }[] = [
  { value: 'deposit',    labelKey: 'tx_deposit',    emoji: '📥' },
  { value: 'withdrawal', labelKey: 'tx_withdrawal', emoji: '📤' },
  { value: 'transfer',  labelKey: 'tx_transfer',   emoji: '↔️' },
];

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
  const [accountColor, setAccountColor] = useState(ACCOUNT_COLORS[0]!);
  const [nickname, setNickname] = useState('');
  const [emoji, setEmoji] = useState('');
  const [saving, setSaving] = useState(false);

  // Account detail (activity) modal
  const [selectedAccount, setSelectedAccount] = useState<BankAccount | null>(null);
  const [transactions, setTransactions] = useState<AccountTransaction[]>([]);
  const [linkedBudgets, setLinkedBudgets] = useState<Budget[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);
  const [showTxForm, setShowTxForm] = useState(false);
  const [txType, setTxType] = useState<TransactionType>('deposit');
  const [txAmount, setTxAmount] = useState('');
  const [txReference, setTxReference] = useState('');
  const [txNote, setTxNote] = useState('');
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [txToAccountId, setTxToAccountId] = useState<string | null>(null);
  const [txBudgetCategoryId, setTxBudgetCategoryId] = useState<string | null>(null);
  const [txCategorySuggestionReason, setTxCategorySuggestionReason] = useState<string | null>(null);
  const [budgetCategoriesForTx, setBudgetCategoriesForTx] = useState<BudgetCategory[]>([]);
  const [budgetCategoryNameById, setBudgetCategoryNameById] = useState<Record<string, string>>({});
  const [savingTx, setSavingTx] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [recurringTx, setRecurringTx] = useState<RecurringTransaction[]>([]);
  const [recurringSuggestions, setRecurringSuggestions] = useState<Awaited<ReturnType<typeof suggestRecurringFromHistory>>>([]);
  const [balanceIn30Days, setBalanceIn30Days] = useState<number | null>(null);
  const [extractingReceipt, setExtractingReceipt] = useState(false);
  const [showSmsImport, setShowSmsImport] = useState(false);
  const [smsLoading, setSmsLoading] = useState(false);
  const [smsRows, setSmsRows] = useState<SmsTxSuggestion[]>([]);
  const [smsSelected, setSmsSelected] = useState<Record<string, boolean>>({});
  const [smsImporting, setSmsImporting] = useState(false);
  /** Off = parse every inbox SMS that looks like a payment (full scan). On = only trusted bank/M-Pesa senders. */
  const [smsStrictSenders, setSmsStrictSenders] = useState(false);
  const [smsScanMeta, setSmsScanMeta] = useState<string | null>(null);
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvRows, setCsvRows] = useState<CsvTxSuggestion[]>([]);
  const [csvSelected, setCsvSelected] = useState<Record<string, boolean>>({});
  const [csvLoading, setCsvLoading] = useState(false);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvParseInfo, setCsvParseInfo] = useState<string | null>(null);

  const tourRef = useRef<View>(null);
  useTourTarget('accounts', tourRef as any);

  const loadAccounts = useCallback(async (): Promise<BankAccount[]> => {
    if (!user?.id) { setAccounts([]); setLoading(false); return []; }
    const { data } = await (supabase as any).from('bank_accounts').select('*')
      .eq('user_id', user.id).order('created_at', { ascending: true });
    const list = (data ?? []) as BankAccount[];
    setAccounts(list);
    setLoading(false);
    return list;
  }, [user?.id]);

  const { open } = useLocalSearchParams<{ open?: string }>();

  useFocusEffect(useCallback(() => {
    setLoading(true);
    loadAccounts().then((list) => {
      if (open === 'record' && list && list.length > 0) {
        const first = list[0];
        setSelectedAccount(first);
        setTransactions([]);
        setShowTxForm(true);
        setTxType('withdrawal');
        setTxAmount('');
        setTxReference('');
        setTxNote('');
        setTxDate(new Date().toISOString().slice(0, 10));
        setTxToAccountId(null);
        setTxBudgetCategoryId(null);
      }
    });
  }, [loadAccounts, open]));

  const openDetail = (a: BankAccount) => {
    setSelectedAccount(a);
    setTransactions([]);
    setShowTxForm(false);
    setTxAmount(''); setTxReference(''); setTxNote('');
    setTxDate(new Date().toISOString().slice(0, 10));
    setTxToAccountId(null);
    setTxBudgetCategoryId(null);
  };

  const loadTransactions = useCallback(async () => {
    if (!selectedAccount?.id) return;
    setLoadingTx(true);
    const list = await fetchAllActivityForAccount(selectedAccount.id);
    setTransactions(list);
    setLoadingTx(false);
  }, [selectedAccount?.id]);

  const loadLinkedBudgets = useCallback(async () => {
    if (!selectedAccount?.id || !user?.id) return;
    const { data } = await (supabase as any).from('budgets').select('id, name').eq('bank_account_id', selectedAccount.id).eq('user_id', user.id);
    setLinkedBudgets((data ?? []) as Budget[]);
  }, [selectedAccount?.id, user?.id]);

  const loadBudgetCategoryNamesForSelectedAccount = useCallback(async () => {
    if (!selectedAccount?.id || !user?.id) {
      setBudgetCategoryNameById({});
      return;
    }
    // Fetch all budgets linked to this account, then all categories under those budgets.
    const { data: budgetRows } = await (supabase as any)
      .from('budgets')
      .select('id')
      .eq('user_id', user.id)
      .eq('bank_account_id', selectedAccount.id);
    const budgetIds = (budgetRows ?? []).map((b: { id: string }) => b.id).filter(Boolean);
    if (budgetIds.length === 0) {
      setBudgetCategoryNameById({});
      return;
    }
    const { data: catRows } = await (supabase as any)
      .from('budget_categories')
      .select('id, name')
      .in('budget_id', budgetIds);
    const map: Record<string, string> = {};
    for (const c of (catRows ?? []) as { id: string; name: string }[]) map[c.id] = c.name;
    setBudgetCategoryNameById(map);
  }, [selectedAccount?.id, user?.id]);

  /** Load budget categories for the transaction date (budget linked to account, covering txDate) */
  const loadBudgetCategoriesForTx = useCallback(async () => {
    if (!selectedAccount?.id || !user?.id || txType !== 'withdrawal') {
      setBudgetCategoriesForTx([]);
      return;
    }
    const { data: budgetRows } = await (supabase as any)
      .from('budgets')
      .select('id')
      .eq('user_id', user.id)
      .eq('bank_account_id', selectedAccount.id)
      .lte('start_date', txDate)
      .gte('end_date', txDate);
    const budget = (budgetRows ?? [])[0] as { id: string } | undefined;
    if (!budget) {
      setBudgetCategoriesForTx([]);
      setTxBudgetCategoryId(null);
      return;
    }
    const { data: catRows } = await supabase.from('budget_categories').select('*').eq('budget_id', budget.id).order('planned_amount', { ascending: false });
    setBudgetCategoriesForTx((catRows ?? []) as BudgetCategory[]);
    setTxBudgetCategoryId((prev) => {
      const stillValid = (catRows ?? []).some((c: { id: string }) => c.id === prev);
      return stillValid ? prev : null;
    });
  }, [selectedAccount?.id, user?.id, txType, txDate]);

  const loadRecurring = useCallback(async () => {
    if (!selectedAccount?.id || !user?.id) return;
    const list = await listRecurringForAccount(user.id, selectedAccount.id);
    setRecurringTx(list);
    const suggestions = await suggestRecurringFromHistory(user.id, selectedAccount.id);
    setRecurringSuggestions(suggestions);
  }, [selectedAccount?.id, user?.id]);

  const loadBalanceProjection = useCallback(async () => {
    if (!selectedAccount?.id || !user?.id) return;
    const proj = await projectBalance(user.id, selectedAccount.id, Number(selectedAccount.balance ?? 0), selectedAccount.currency ?? 'USD', 30);
    const last = proj[proj.length - 1];
    setBalanceIn30Days(last?.balance ?? null);
  }, [selectedAccount?.id, selectedAccount?.balance, selectedAccount?.currency, user?.id]);

  useEffect(() => {
    if (selectedAccount) {
      loadTransactions();
      loadLinkedBudgets();
      loadBudgetCategoryNamesForSelectedAccount();
      loadRecurring();
      loadBalanceProjection();
    } else {
      setLinkedBudgets([]);
      setRecurringTx([]);
      setRecurringSuggestions([]);
      setBalanceIn30Days(null);
      setBudgetCategoryNameById({});
    }
  }, [
    selectedAccount,
    loadTransactions,
    loadLinkedBudgets,
    loadBudgetCategoryNamesForSelectedAccount,
    loadRecurring,
    loadBalanceProjection,
  ]);

  useEffect(() => {
    if (showTxForm && selectedAccount && txType === 'withdrawal') {
      loadBudgetCategoriesForTx();
    } else if (txType !== 'withdrawal') {
      setBudgetCategoriesForTx([]);
      setTxBudgetCategoryId(null);
    }
  }, [showTxForm, selectedAccount?.id, txType, txDate, loadBudgetCategoriesForTx]);

  // Category auto-suggest when note changes (withdrawal only)
  useEffect(() => {
    if (txType !== 'withdrawal' || !txNote.trim() || !user?.id) return;
    const t = setTimeout(async () => {
      const s = await suggestCategoryForNote(user.id, txNote.trim());
      if (s && budgetCategoriesForTx.some((c) => c.id === s.budget_category_id)) {
        setTxBudgetCategoryId(s.budget_category_id);
        setTxCategorySuggestionReason(s.reason);
      } else {
        setTxCategorySuggestionReason(null);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [txNote, txType, user?.id, budgetCategoriesForTx.map((c) => c.id).join(',')]);

  const handleReceiptCapture = async (fromCamera: boolean) => {
    if (!selectedAccount || !user?.id) return;
    setExtractingReceipt(true);
    try {
      const base64 = fromCamera ? await captureReceiptPhoto() : await pickReceiptImage();
      if (!base64) {
        setExtractingReceipt(false);
        if (fromCamera) {
          Alert.alert(
            t('error'),
            "Camera isn't available (e.g. on simulator). Use 'From library' to pick a receipt photo instead."
          );
        }
        return;
      }
      const extracted = await extractReceiptData(base64, user.id);
      setExtractingReceipt(false);
      if (extracted) {
        setTxType('withdrawal');
        setTxAmount(String(extracted.amount));
        setTxNote(extracted.note || extracted.merchant);
        setTxDate(extracted.date ?? new Date().toISOString().slice(0, 10));
        if (extracted.suggestedCategoryId) {
          setTxBudgetCategoryId(extracted.suggestedCategoryId);
          setTxCategorySuggestionReason(extracted.suggestedCategoryReason ?? null);
        }
        loadBudgetCategoriesForTx();
      } else {
        Alert.alert(t('error'), 'Could not extract receipt data. Add OpenAI API key or enter manually.');
      }
    } catch (e) {
      setExtractingReceipt(false);
      const msg = (e as Error).message ?? '';
      if (msg.toLowerCase().includes('camera') || msg.toLowerCase().includes('simulator')) {
        Alert.alert(
          t('error'),
          "Camera isn't available (e.g. on simulator). Use 'From library' to pick a receipt photo instead."
        );
      } else {
        Alert.alert(t('error'), msg || 'Something went wrong. Try again or enter manually.');
      }
    }
  };

  const openSmsImport = () => {
    if (!selectedAccount) return;
    if (!isAndroidSmsImportSupported()) {
      Alert.alert(t('error'), t('sms_import_unavailable'));
      return;
    }
    setSmsRows([]);
    setSmsSelected({});
    setSmsScanMeta(null);
    setShowSmsImport(true);
  };

  const openCsvImport = () => {
    if (!selectedAccount) return;
    setCsvRows([]);
    setCsvSelected({});
    setCsvParseInfo(null);
    setShowCsvImport(true);
  };

  const scanSmsInbox = async () => {
    if (!selectedAccount) return;
    setSmsLoading(true);
    setSmsScanMeta(null);
    try {
      const granted = await requestReadSmsPermission();
      if (!granted) {
        Alert.alert(t('error'), t('sms_import_permission_denied'));
        return;
      }
      const existingRefs = await fetchReferenceKeysForAccount(selectedAccount.id);
      const raw = await listAllInboxSms();
      const seenIds = new Set<string>();
      const batchRefs = new Set<string>();
      const suggestions: SmsTxSuggestion[] = [];
      let excludedStrict = 0;
      let excludedDupDb = 0;
      let excludedDupBatch = 0;

      for (const row of raw) {
        const id = String(row._id);
        if (seenIds.has(id)) continue;
        const body = row.body ?? '';
        const addr = row.address ?? '';

        if (smsStrictSenders && !isLikelyTrustedPaymentSender(addr, body)) {
          excludedStrict += 1;
          continue;
        }

        const sug = suggestTransactionFromSms(id, body, row.date);
        if (!sug) continue;

        const withSender: SmsTxSuggestion = { ...sug, senderAddress: addr };

        const refKey = normalizeTransactionRef(sug.reference);
        if (refKey) {
          if (existingRefs.has(refKey)) {
            excludedDupDb += 1;
            continue;
          }
          if (batchRefs.has(refKey)) {
            excludedDupBatch += 1;
            continue;
          }
          batchRefs.add(refKey);
        }

        seenIds.add(id);
        suggestions.push(withSender);
      }

      suggestions.sort(
        (a, b) =>
          b.transaction_date.localeCompare(a.transaction_date) || String(b.smsId).localeCompare(String(a.smsId))
      );
      setSmsRows(suggestions);
      const init: Record<string, boolean> = {};
      for (const s of suggestions) init[String(s.smsId)] = true;
      setSmsSelected(init);

      const meta = t('sms_import_stats')
        .replace('{strict}', String(excludedStrict))
        .replace('{dupdb}', String(excludedDupDb))
        .replace('{dupinbox}', String(excludedDupBatch));
      if (excludedStrict + excludedDupDb + excludedDupBatch > 0) {
        setSmsScanMeta(meta);
      }

      if (suggestions.length === 0) {
        Alert.alert('', excludedStrict + excludedDupDb + excludedDupBatch > 0 ? meta : t('sms_import_none'));
      }
    } catch (e) {
      Alert.alert(t('error'), e instanceof Error ? e.message : String(e));
    } finally {
      setSmsLoading(false);
    }
  };

  const pickCsvFile = async () => {
    if (!selectedAccount) return;
    setCsvLoading(true);
    setCsvParseInfo(null);
    try {
      const pick = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'],
        copyToCacheDirectory: true,
      });
      if (pick.canceled) return;
      const uri = pick.assets?.[0]?.uri;
      if (!uri) {
        Alert.alert(t('error'), t('csv_import_need_file'));
        return;
      }
      const content = await FileSystem.readAsStringAsync(uri, { encoding: 'utf8' });
      const existingRefs = await fetchReferenceKeysForAccount(selectedAccount.id);
      const result = parseTransactionCsv(content, existingRefs);
      const summary = t('csv_import_summary')
        .replace('{ok}', String(result.rows.length))
        .replace('{dup}', String(result.skippedDuplicates))
        .replace('{bad}', String(result.skippedInvalid))
        .replace('{xfer}', String(result.skippedTransfers));
      const warn = result.warnings.length ? ` ${result.warnings.join(' ')}` : '';
      setCsvParseInfo(summary + warn);
      setCsvRows(result.rows);
      const init: Record<string, boolean> = {};
      for (const r of result.rows) init[String(r.rowId)] = true;
      setCsvSelected(init);
      if (result.rows.length === 0) {
        Alert.alert('', result.warnings[0] ?? t('csv_import_empty'));
      }
    } catch (e) {
      Alert.alert(t('error'), e instanceof Error ? e.message : String(e));
    } finally {
      setCsvLoading(false);
    }
  };

  const toggleCsvRow = (id: string) => {
    const key = String(id);
    setCsvSelected((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const csvImportSelectedCount = useMemo(
    () => csvRows.filter((r) => !!csvSelected[String(r.rowId)]).length,
    [csvRows, csvSelected]
  );

  const importSelectedCsv = async () => {
    if (!selectedAccount || !user?.id) return;
    const picked = csvRows.filter((r) => !!csvSelected[String(r.rowId)]);
    if (picked.length === 0) {
      Alert.alert(t('error'), t('sms_import_none_selected'));
      return;
    }
    const limit = await checkTransactionLimit(user.id);
    if (!limit.allowed) {
      setShowUpgrade(true);
      return;
    }
    const remaining =
      limit.tier === 'premium' ? picked.length : Math.max(0, limit.limit - limit.current);
    const toSave = picked.slice(0, remaining);
    if (toSave.length === 0) {
      setShowUpgrade(true);
      return;
    }
    if (toSave.length < picked.length) {
      Alert.alert(
        '',
        t('sms_import_limit').replace('{have}', String(toSave.length)).replace('{want}', String(picked.length))
      );
    }
    setCsvImporting(true);
    await ensureSession(session);
    let okCount = 0;
    let lastErr: string | null = null;
    for (const s of toSave) {
      const r = await addAccountTransaction(user.id, {
        bank_account_id: selectedAccount.id,
        type: s.type,
        amount: s.amount,
        reference: s.reference,
        note: s.note,
        transaction_date: s.transaction_date,
      });
      if (r.success) okCount += 1;
      else if (!lastErr) lastErr = r.error ?? null;
    }
    setCsvImporting(false);
    if (okCount === 0) {
      Alert.alert(t('error'), lastErr ?? t('error'));
      return;
    }
    setShowCsvImport(false);
    loadTransactions();
    const list = await loadAccounts();
    if (selectedAccount) {
      const updated = list.find((a) => a.id === selectedAccount.id);
      if (updated) setSelectedAccount(updated);
    }
    Alert.alert(t('done'), t('sms_import_saved').replace('{n}', String(okCount)));
  };

  const toggleSmsRow = (id: string) => {
    const key = String(id);
    setSmsSelected((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const smsImportSelectedCount = useMemo(
    () => smsRows.filter((r) => !!smsSelected[String(r.smsId)]).length,
    [smsRows, smsSelected]
  );

  const importSelectedSms = async () => {
    if (!selectedAccount || !user?.id) return;
    const picked = smsRows.filter((r) => !!smsSelected[String(r.smsId)]);
    if (picked.length === 0) {
      Alert.alert(t('error'), t('sms_import_none_selected'));
      return;
    }
    const limit = await checkTransactionLimit(user.id);
    if (!limit.allowed) {
      setShowUpgrade(true);
      return;
    }
    const remaining =
      limit.tier === 'premium' ? picked.length : Math.max(0, limit.limit - limit.current);
    const toSave = picked.slice(0, remaining);
    if (toSave.length === 0) {
      setShowUpgrade(true);
      return;
    }
    if (toSave.length < picked.length) {
      Alert.alert(
        '',
        t('sms_import_limit').replace('{have}', String(toSave.length)).replace('{want}', String(picked.length))
      );
    }
    setSmsImporting(true);
    await ensureSession(session);
    let okCount = 0;
    let lastErr: string | null = null;
    for (const s of toSave) {
      const route = matchBankAccountToSms(accounts, s.rawBody, s.senderAddress ?? '');
      const targetId = route?.accountId ?? selectedAccount.id;
      const r = await addAccountTransaction(user.id, {
        bank_account_id: targetId,
        type: s.type,
        amount: s.amount,
        reference: s.reference,
        note: s.note,
        transaction_date: s.transaction_date,
      });
      if (r.success) okCount += 1;
      else if (!lastErr) lastErr = r.error ?? null;
    }
    setSmsImporting(false);
    if (okCount === 0) {
      Alert.alert(t('error'), lastErr ?? t('error'));
      return;
    }
    setShowSmsImport(false);
    loadTransactions();
    const list = await loadAccounts();
    if (selectedAccount) {
      const updated = list.find((a) => a.id === selectedAccount.id);
      if (updated) setSelectedAccount(updated);
    }
    Alert.alert(t('done'), t('sms_import_saved').replace('{n}', String(okCount)));
  };

  const addRecurringFromSuggestion = async (s: Awaited<ReturnType<typeof suggestRecurringFromHistory>>[number]) => {
    if (!selectedAccount || !user?.id) return;
    const nextDue = new Date();
    nextDue.setMonth(nextDue.getMonth() + 1);
    nextDue.setDate(s.dayOfMonth ?? nextDue.getDate());
    try {
      await createRecurringTransaction(user.id, {
        bank_account_id: selectedAccount.id,
        type: s.type,
        amount: s.amount,
        note: s.note ?? null,
        recurrence: s.recurrence,
        day_of_month: s.dayOfMonth ?? null,
        next_due_date: nextDue.toISOString().slice(0, 10),
      });
      listRecurringForAccount(user.id, selectedAccount.id).then(setRecurringTx);
      setRecurringSuggestions((prev) => prev.filter((x) => x !== s));
    } catch (e) {
      Alert.alert(t('error'), (e as Error).message);
    }
  };

  const closeDetail = () => {
    setSelectedAccount(null);
    loadAccounts();
  };

  const openAdd = async () => {
    if (!user?.id) return;
    const limit = await checkAccountLimit(user.id);
    if (!limit.allowed) {
      setShowUpgrade(true);
      return;
    }
    setEditingId(null); setName(''); setAccountType('checking');
    setBalance(''); setCurrency(profile?.currency ?? 'USD');
    setAccountColor(ACCOUNT_COLORS[0]!); setNickname(''); setEmoji(''); setShowForm(true);
  };

  const openEdit = (a: BankAccount) => {
    const acc = a as BankAccount & { nickname?: string | null; emoji?: string | null };
    setEditingId(a.id); setName(a.name);
    setAccountType(a.account_type ?? 'checking');
    setBalance(String(a.balance)); setCurrency(a.currency);
    setAccountColor(getAccountColor(a, 0)); setNickname(acc.nickname ?? ''); setEmoji(acc.emoji ?? '');
    setShowForm(true);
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
        .update({ name: trimmedName, account_type: accountType, balance: numBalance, currency: currency.trim() || 'USD', color: accountColor, nickname: nickname.trim() || null, emoji: emoji.trim() || null })
        .eq('id', editingId).eq('user_id', user.id);
      if (error) Alert.alert(t('error'), error.message);
      else { closeForm(); loadAccounts(); }
    } else {
      const limit = await checkAccountLimit(user.id);
      if (!limit.allowed) {
        setSaving(false);
        setShowUpgrade(true);
        return;
      }
      const { error } = await (supabase.from('bank_accounts') as any)
        .insert({ user_id: user.id, name: trimmedName, account_type: accountType, balance: numBalance, currency: currency.trim() || 'USD', color: accountColor, nickname: nickname.trim() || null, emoji: emoji.trim() || null });
      if (error) Alert.alert(t('error'), error.message);
      else { closeForm(); loadAccounts(); }
    }
    setSaving(false);
  };

  const remove = (id: string) => {
    Alert.alert(t('delete'), 'Are you sure?', [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete'), style: 'destructive', onPress: async () => {
        await supabase.from('bank_accounts').delete().eq('id', id).eq('user_id', user?.id ?? '');
        if (editingId === id) closeForm();
        if (selectedAccount?.id === id) closeDetail();
        loadAccounts();
      }},
    ]);
  };

  const saveTransaction = async () => {
    if (!selectedAccount || !user?.id) return;
    const txLimit = await checkTransactionLimit(user.id);
    if (!txLimit.allowed) {
      setShowUpgrade(true);
      return;
    }
    const amount = parseFloat(txAmount);
    if (isNaN(amount) || amount <= 0) {
      Alert.alert(t('error'), 'Enter a valid amount');
      return;
    }
    if (txType === 'transfer' && !txToAccountId) {
      Alert.alert(t('error'), t('tx_to_account'));
      return;
    }
    setSavingTx(true);
    const result = await addAccountTransaction(user.id, {
      bank_account_id: selectedAccount.id,
      type: txType,
      amount,
      reference: txReference.trim() || null,
      note: txNote.trim() || null,
      transaction_date: txDate,
      transfer_to_account_id: txType === 'transfer' ? txToAccountId : null,
      budget_category_id: txType === 'withdrawal' ? txBudgetCategoryId : null,
    });
    setSavingTx(false);
    if (result.success) {
      if (txType === 'withdrawal' && txBudgetCategoryId && txNote.trim()) {
        learnCategory(user.id, txNote.trim(), txBudgetCategoryId).catch(() => {});
      }
      setShowTxForm(false);
      setTxAmount(''); setTxReference(''); setTxNote('');
      setTxDate(new Date().toISOString().slice(0, 10));
      setTxToAccountId(null);
      setTxBudgetCategoryId(null);
      const list = await loadAccounts();
      if (selectedAccount) {
        const updated = list.find((a) => a.id === selectedAccount.id);
        if (updated) setSelectedAccount(updated);
      }
      loadTransactions();
    } else {
      Alert.alert(t('error'), result.error);
    }
  };

  const removeTransaction = (tx: AccountTransaction) => {
    if (!user?.id) return;
    Alert.alert(t('delete'), 'Remove this transaction? Balance will be adjusted.', [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete'), style: 'destructive', onPress: async () => {
        const result = await deleteAccountTransaction(user.id, tx.id);
        if (result.success) {
          const list = await loadAccounts();
          if (selectedAccount) {
            const updated = list.find((a) => a.id === selectedAccount.id);
            if (updated) setSelectedAccount(updated);
          }
          loadTransactions();
        } else Alert.alert(t('error'), result.error);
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
    <View ref={tourRef} style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

        <View style={styles.pageHeader}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>{t('accounts_title')}</Text>
          <Pressable style={[styles.addBtn, { backgroundColor: colors.tint }]} onPress={openAdd}>
            <Text style={styles.addBtnText}>+ {t('add')}</Text>
          </Pressable>
        </View>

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
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>{t('accounts_add')}</Text>
            <Pressable style={[styles.primaryBtn, { backgroundColor: colors.tint }]} onPress={openAdd}>
              <Text style={styles.primaryBtnText}>{t('accounts_add')}</Text>
            </Pressable>
          </View>
        ) : (
          accounts.map((a, idx) => {
            const typeInfo = ACCOUNT_TYPES.find((x) => x.value === a.account_type) ?? ACCOUNT_TYPES[0];
            const cardBg = getAccountColor(a, idx);
            const balPct = totalBalance > 0 ? (a.balance / totalBalance) * 100 : 0;
            return (
              <Pressable key={a.id} style={[styles.accountCard, { backgroundColor: cardBg }]}
                onPress={() => openDetail(a)}>
                <View style={styles.accountCardTop}>
                  <View style={styles.accountCardLeft}>
                    <Text style={styles.accountEmoji}>{(a as BankAccount & { emoji?: string | null }).emoji || typeInfo.emoji}</Text>
                    <View style={styles.accountCardLeftText}>
                      <Text style={styles.accountName} numberOfLines={1} ellipsizeMode="tail">{(a as BankAccount & { nickname?: string | null }).nickname || a.name}</Text>
                      <Text style={styles.accountTypeLabel}>{typeInfo.label}</Text>
                    </View>
                  </View>
                  <Pressable style={styles.accountEditBtn} onPress={() => openEdit(a)} hitSlop={12}>
                    <Text style={styles.accountEditText}>✎</Text>
                  </Pressable>
                </View>
                <Text style={styles.accountBalance} numberOfLines={1} ellipsizeMode="tail">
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

      {/* Add/Edit account modal */}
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
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('accounts_nickname')}</Text>
            <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder={t('accounts_nickname_hint')} placeholderTextColor={colors.textSecondary}
              value={nickname} onChangeText={setNickname} />
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('accounts_emoji')}</Text>
            <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder="e.g. 🏦 💰" placeholderTextColor={colors.textSecondary}
              value={emoji} onChangeText={setEmoji} />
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
            <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('accounts_color')}</Text>
            <View style={styles.colorRow}>
              {ACCOUNT_COLORS.map((c) => (
                <Pressable key={c} style={[styles.colorDot, { backgroundColor: c }, accountColor === c && styles.colorDotSelected]}
                  onPress={() => setAccountColor(c)} />
              ))}
            </View>
            <Pressable style={[styles.saveBtn, { backgroundColor: colors.tint }]}
              onPress={save} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>{t('save')}</Text>}
            </Pressable>
            {editingId && (
              <Pressable
                style={[styles.saveBtn, { backgroundColor: colors.negative, marginTop: 12 }]}
                onPress={() => remove(editingId)}>
                <Text style={styles.saveBtnText}>{t('delete')} account</Text>
              </Pressable>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Account detail (activity + record transaction) modal */}
      <Modal visible={!!selectedAccount} animationType="slide" presentationStyle="pageSheet" onRequestClose={closeDetail}>
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]} numberOfLines={1}>
              {selectedAccount?.name}
            </Text>
            <Pressable onPress={closeDetail}>
              <Text style={[styles.modalClose, { color: colors.tint }]}>{t('done')}</Text>
            </Pressable>
          </View>

          {!showTxForm ? (
            <>
              <View style={[styles.detailBalanceCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.detailBalanceLabel, { color: colors.textSecondary }]}>{t('accounts_balance')}</Text>
                <Text style={[styles.detailBalanceAmount, { color: colors.text }]}>
                  {selectedAccount?.currency} {Number(selectedAccount?.balance ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>
              </View>
              {balanceIn30Days != null && (
                <View style={[styles.detailBalanceCard, { backgroundColor: colors.tintMuted, borderColor: colors.tint, marginHorizontal: 20, marginTop: 8 }]}>
                  <Text style={[styles.detailBalanceLabel, { color: colors.textSecondary }]}>{t('balance_in_days')?.replace('{days}', '30') ?? 'Expected balance in 30 days'}</Text>
                  <Text style={[styles.detailBalanceAmount, { color: colors.tint }]}>
                    {selectedAccount?.currency} {balanceIn30Days.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Text>
                </View>
              )}
              {recurringTx.length > 0 && (
                <View style={[styles.linkedBudgetsWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.linkedBudgetsLabel, { color: colors.textSecondary }]}>{t('recurring_title')}</Text>
                  {recurringTx.map((r) => (
                    <View key={r.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                      <Text style={[styles.linkedBudgetsNames, { color: colors.text }]} numberOfLines={1}>{r.note || r.type} · {selectedAccount?.currency} {r.amount.toLocaleString()} ({r.recurrence})</Text>
                      <Pressable onPress={() => deleteRecurringTransaction(user!.id, r.id).then(() => loadRecurring())} hitSlop={8}>
                        <Text style={{ color: colors.negative, fontSize: 12 }}>{t('delete')}</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
              {recurringSuggestions.length > 0 && (
                <View style={[styles.linkedBudgetsWrap, { backgroundColor: colors.tintMuted + '40', borderColor: colors.tint }]}>
                  <Text style={[styles.linkedBudgetsLabel, { color: colors.textSecondary }]}>{t('recurring_suggest')}</Text>
                  {recurringSuggestions.slice(0, 3).map((s, i) => (
                    <Pressable key={i} style={{ marginTop: 8, padding: 8, backgroundColor: colors.card, borderRadius: 8 }} onPress={() => addRecurringFromSuggestion(s)}>
                      <Text style={[styles.linkedBudgetsNames, { color: colors.text }]}>{s.note || s.type} · {selectedAccount?.currency} {s.amount.toLocaleString()} ({s.recurrence}) · {s.count}x</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {linkedBudgets.length > 0 && (
                <View style={[styles.linkedBudgetsWrap, { backgroundColor: colors.tintMuted, borderColor: colors.tint }]}>
                  <Text style={[styles.linkedBudgetsLabel, { color: colors.textSecondary }]}>{t('accounts_linked_budgets')}</Text>
                  <Text style={[styles.linkedBudgetsNames, { color: colors.tint }]} numberOfLines={2} ellipsizeMode="tail">
                    {linkedBudgets.map((b) => b.name).join(', ')}
                  </Text>
                </View>
              )}
              <View style={styles.detailSection}>
                <View style={styles.detailSectionHeader}>
                  <Text style={[styles.detailSectionTitle, { color: colors.text }]}>{t('tx_activity')}</Text>
                  <View style={styles.detailHeaderActions}>
                    <Pressable
                      style={[styles.recordTxBtn, styles.smsOutlineBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
                      onPress={openCsvImport}>
                      <Text style={[styles.recordTxBtnText, { color: colors.tint, fontSize: 12 }]}>{t('csv_import')}</Text>
                    </Pressable>
                    {Platform.OS === 'android' && (
                      <Pressable
                        style={[styles.recordTxBtn, styles.smsOutlineBtn, { borderColor: colors.tint, backgroundColor: colors.card }]}
                        onPress={openSmsImport}>
                        <Text style={[styles.recordTxBtnText, { color: colors.tint, fontSize: 12 }]}>{t('sms_import')}</Text>
                      </Pressable>
                    )}
                    <Pressable style={[styles.recordTxBtn, { backgroundColor: colors.tint }]} onPress={() => setShowTxForm(true)}>
                      <Text style={styles.recordTxBtnText}>+ {t('tx_add_record')}</Text>
                    </Pressable>
                  </View>
                </View>
                {loadingTx ? (
                  <ActivityIndicator color={colors.tint} style={{ marginVertical: 24 }} />
                ) : transactions.length === 0 ? (
                  <View style={[styles.txEmpty, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Text style={styles.txEmptyEmoji}>📋</Text>
                    <Text style={[styles.txEmptyText, { color: colors.text }]}>{t('tx_empty')}</Text>
                    <Text style={[styles.txEmptyHint, { color: colors.textSecondary }]}>{t('tx_empty_hint')}</Text>
                  </View>
                ) : (
                  <FlatList
                    data={transactions}
                    keyExtractor={(item) => item.id}
                    scrollEnabled={false}
                    renderItem={({ item }) => {
                      const isIn = item.type === 'deposit' || (item.type === 'transfer' && item.transfer_to_account_id === selectedAccount?.id);
                      const isOut = item.type === 'withdrawal' || (item.type === 'transfer' && item.bank_account_id === selectedAccount?.id);
                      const sign = isIn ? '+' : (isOut ? '−' : '');
                      const amountColor = isIn ? colors.positive : colors.negative;
                      const desc = item.type === 'deposit' ? t('tx_deposit')
                        : item.type === 'withdrawal' ? t('tx_withdrawal')
                        : item.bank_account_id === selectedAccount?.id ? `→ ${accounts.find(x => x.id === item.transfer_to_account_id)?.name ?? t('tx_transfer')}`
                        : `← ${accounts.find(x => x.id === item.bank_account_id)?.name ?? t('tx_transfer')}`;
                      return (
                        <Pressable
                          style={[styles.txRow, { borderBottomColor: colors.border }]}
                          onLongPress={() => removeTransaction(item)}>
                          <View style={styles.txRowLeft}>
                            <Text style={styles.txRowDesc} numberOfLines={1} ellipsizeMode="tail">{desc}</Text>
                            <Text style={[styles.txRowMeta, { color: colors.textSecondary }]} numberOfLines={1} ellipsizeMode="tail">
                              {item.transaction_date}
                              {item.reference ? ` · ${item.reference}` : ''}
                              {item.budget_category_id && budgetCategoryNameById[item.budget_category_id]
                                ? ` · ${budgetCategoryNameById[item.budget_category_id]}`
                                : ''}
                            </Text>
                          </View>
                          <Text style={[styles.txRowAmount, { color: amountColor }]} numberOfLines={1} ellipsizeMode="tail">
                            {sign}{item.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </Text>
                        </Pressable>
                      );
                    }}
                  />
                )}
              </View>
              {selectedAccount && (
                <Pressable style={styles.deleteAccountWrap} onPress={() => remove(selectedAccount.id)}>
                  <Text style={[styles.deleteAccountText, { color: colors.negative }]}>{t('delete')} account</Text>
                </Pressable>
              )}
            </>
          ) : (
            <ScrollView contentContainerStyle={styles.txFormContent} keyboardShouldPersistTaps="handled">
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                <Pressable
                  style={[styles.recordTxBtn, { flex: 1, backgroundColor: colors.tintMuted }]}
                  onPress={() => handleReceiptCapture(false)}
                  disabled={extractingReceipt}>
                  {extractingReceipt ? <ActivityIndicator size="small" color={colors.tint} /> : <Text style={[styles.recordTxBtnText, { color: colors.tint }]}>{t('receipt_from_library')}</Text>}
                </Pressable>
                <Pressable
                  style={[styles.recordTxBtn, { flex: 1, backgroundColor: colors.tint }]}
                  onPress={() => handleReceiptCapture(true)}
                  disabled={extractingReceipt}>
                  {extractingReceipt ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.recordTxBtnText}>{t('receipt_from_photo')}</Text>}
                </Pressable>
              </View>
              <Pressable
                style={[styles.recordTxBtn, { width: '100%', marginBottom: 8, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }]}
                onPress={openCsvImport}>
                <Text style={[styles.recordTxBtnText, { color: colors.tint }]}>{t('csv_import')}</Text>
              </Pressable>
              {Platform.OS === 'android' && (
                <Pressable
                  style={[styles.recordTxBtn, { width: '100%', marginBottom: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }]}
                  onPress={openSmsImport}>
                  <Text style={[styles.recordTxBtnText, { color: colors.tint }]}>{t('sms_import')}</Text>
                </Pressable>
              )}
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('tx_add_record')}</Text>
              <View style={styles.txTypeRow}>
                {TX_TYPES.map((opt) => (
                  <Pressable
                    key={opt.value}
                    style={[styles.txTypeTile, {
                      backgroundColor: txType === opt.value ? colors.tint + '20' : colors.card,
                      borderColor: txType === opt.value ? colors.tint : colors.border,
                    }]}
                    onPress={() => setTxType(opt.value)}>
                    <Text style={styles.txTypeEmoji}>{opt.emoji}</Text>
                    <Text style={[styles.txTypeLabel, { color: txType === opt.value ? colors.tint : colors.text }]}>{t(opt.labelKey)}</Text>
                  </Pressable>
                ))}
              </View>
              {txType === 'withdrawal' && budgetCategoriesForTx.length > 0 && (
                <>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Budget category (optional)</Text>
                  <View style={styles.transferAccountList}>
                    <Pressable
                      style={[styles.transferAccountItem, {
                        backgroundColor: !txBudgetCategoryId ? colors.tint + '15' : colors.card,
                        borderColor: !txBudgetCategoryId ? colors.tint : colors.border,
                      }]}
                      onPress={() => { setTxBudgetCategoryId(null); setTxCategorySuggestionReason(null); }}>
                      <Text style={[styles.transferAccountName, { color: colors.text }]}>None</Text>
                    </Pressable>
                    {budgetCategoriesForTx.map((cat) => (
                      <Pressable
                        key={cat.id}
                        style={[styles.transferAccountItem, {
                          backgroundColor: txBudgetCategoryId === cat.id ? colors.tint + '15' : colors.card,
                          borderColor: txBudgetCategoryId === cat.id ? colors.tint : colors.border,
                        }]}
                        onPress={() => { setTxBudgetCategoryId(cat.id); setTxCategorySuggestionReason(null); }}>
                        <Text style={[styles.transferAccountName, { color: colors.text }]} numberOfLines={1} ellipsizeMode="tail">{cat.name}</Text>
                        <Text style={[styles.transferAccountBal, { color: colors.textSecondary }]}>
                          {selectedAccount?.currency ?? profile?.currency ?? 'USD'}{' '}{Number(cat.planned_amount).toLocaleString()}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
              {txType === 'transfer' && (
                <>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('tx_to_account')}</Text>
                  <View style={styles.transferAccountList}>
                    {accounts.filter((x) => x.id !== selectedAccount?.id).map((acc) => (
                      <Pressable
                        key={acc.id}
                        style={[styles.transferAccountItem, {
                          backgroundColor: txToAccountId === acc.id ? colors.tint + '15' : colors.card,
                          borderColor: txToAccountId === acc.id ? colors.tint : colors.border,
                        }]}
                        onPress={() => setTxToAccountId(acc.id)}>
                        <Text style={[styles.transferAccountName, { color: colors.text }]}>{acc.name}</Text>
                        <Text style={[styles.transferAccountBal, { color: colors.textSecondary }]}>
                          {acc.currency} {Number(acc.balance).toLocaleString()}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
              {txType === 'withdrawal' && budgetCategoriesForTx.length > 0 && (
                <>
                  <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Budget category (optional)</Text>
                  <View style={styles.transferAccountList}>
                    <Pressable
                      style={[styles.transferAccountItem, {
                        backgroundColor: !txBudgetCategoryId ? colors.tint + '15' : colors.card,
                        borderColor: !txBudgetCategoryId ? colors.tint : colors.border,
                      }]}
                      onPress={() => { setTxBudgetCategoryId(null); setTxCategorySuggestionReason(null); }}>
                      <Text style={[styles.transferAccountName, { color: colors.text }]}>None</Text>
                    </Pressable>
                    {budgetCategoriesForTx.map((cat) => (
                      <Pressable
                        key={cat.id}
                        style={[styles.transferAccountItem, {
                          backgroundColor: txBudgetCategoryId === cat.id ? colors.tint + '15' : colors.card,
                          borderColor: txBudgetCategoryId === cat.id ? colors.tint : colors.border,
                        }]}
                        onPress={() => { setTxBudgetCategoryId(cat.id); setTxCategorySuggestionReason(null); }}>
                        <Text style={[styles.transferAccountName, { color: colors.text }]}>{cat.name}</Text>
                        <Text style={[styles.transferAccountBal, { color: colors.textSecondary }]}>
                          {selectedAccount?.currency ?? profile?.currency ?? 'USD'}{' '}{Number(cat.planned_amount).toLocaleString()}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
              {!!txCategorySuggestionReason && !!txBudgetCategoryId && (
                <Text style={[styles.suggestionReason, { color: colors.textSecondary }]}>
                  Why this category: {txCategorySuggestionReason}
                </Text>
              )}
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Amount</Text>
              <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                placeholder="0.00" placeholderTextColor={colors.textSecondary}
                value={txAmount} onChangeText={setTxAmount} keyboardType="decimal-pad" />
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('tx_reference')}</Text>
              <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                placeholder="e.g. M-Pesa ref, Cheque #" placeholderTextColor={colors.textSecondary}
                value={txReference} onChangeText={setTxReference} />
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('tx_note')}</Text>
              <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                placeholder="Optional" placeholderTextColor={colors.textSecondary}
                value={txNote} onChangeText={setTxNote} />
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>{t('tx_date')}</Text>
              <TextInput style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                value={txDate} onChangeText={setTxDate} placeholder="YYYY-MM-DD" placeholderTextColor={colors.textSecondary} />
              <View style={styles.txFormActions}>
                <Pressable style={[styles.txFormCancel, { borderColor: colors.border }]} onPress={() => setShowTxForm(false)}>
                  <Text style={[styles.txFormCancelText, { color: colors.textSecondary }]}>{t('cancel')}</Text>
                </Pressable>
                <Pressable style={[styles.txFormSave, { backgroundColor: colors.tint }]} onPress={saveTransaction} disabled={savingTx}>
                  {savingTx ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.txFormSaveText}>{t('save')}</Text>}
                </Pressable>
              </View>
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>

      <Modal
        visible={showSmsImport}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          const picked = smsRows.filter((r) => !!smsSelected[String(r.smsId)]);
          if (picked.length > 0) void importSelectedSms();
          else setShowSmsImport(false);
        }}>
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>{t('sms_import_title')}</Text>
            <Pressable
              onPress={() => {
                const picked = smsRows.filter((r) => !!smsSelected[String(r.smsId)]);
                if (picked.length > 0) void importSelectedSms();
                else setShowSmsImport(false);
              }}>
              <Text style={[styles.modalClose, { color: colors.tint }]}>{t('done')}</Text>
            </Pressable>
          </View>
          <Text style={[styles.smsHint, { color: colors.textSecondary }]}>
            {selectedAccount?.name ? `${selectedAccount.name} · ` : ''}
            {t('sms_import_hint')}
          </Text>
          {smsRows.length > 0 && (
            <Text style={[styles.smsMultiselectHint, { color: colors.text }]}>
              {t('sms_import_multiselect_hint')}
            </Text>
          )}
          <View style={[styles.smsStrictRow, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[styles.smsStrictTitle, { color: colors.text }]}>{t('sms_strict_senders')}</Text>
              <Text style={[styles.smsStrictSub, { color: colors.textSecondary }]}>{t('sms_strict_senders_hint')}</Text>
            </View>
            <Switch
              value={smsStrictSenders}
              onValueChange={setSmsStrictSenders}
              trackColor={{ false: colors.border, true: colors.tintMuted }}
              thumbColor={smsStrictSenders ? colors.tint : colors.textSecondary}
            />
          </View>
          {!!smsScanMeta && (
            <Text style={[styles.smsScanMeta, { color: colors.textSecondary }]}>{smsScanMeta}</Text>
          )}
          <Pressable
            style={[styles.saveBtn, { backgroundColor: colors.tint, marginHorizontal: 20, marginBottom: 12 }]}
            onPress={scanSmsInbox}
            disabled={smsLoading || smsImporting}>
            {smsLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>{t('sms_import_scan')}</Text>}
          </Pressable>
          {smsRows.length > 0 && (
            <View style={styles.smsSelectRow}>
              <Pressable onPress={() => {
                const all: Record<string, boolean> = {};
                for (const s of smsRows) all[String(s.smsId)] = true;
                setSmsSelected(all);
              }}>
                <Text style={{ color: colors.tint, fontWeight: '700' }}>{t('sms_import_select_all')}</Text>
              </Pressable>
              <Pressable onPress={() => {
                const none: Record<string, boolean> = {};
                for (const s of smsRows) none[String(s.smsId)] = false;
                setSmsSelected(none);
              }}>
                <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>{t('sms_import_clear')}</Text>
              </Pressable>
              <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600' }}>
                {t('sms_import_selected_count').replace('{n}', String(smsImportSelectedCount))}
              </Text>
            </View>
          )}
          <FlatList
            style={{ flex: 1 }}
            data={smsRows}
            keyExtractor={(item) => String(item.smsId)}
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
            ListEmptyComponent={
              smsLoading ? (
                <Text style={{ textAlign: 'center', color: colors.textSecondary, marginTop: 24 }}>{t('sms_import_loading')}</Text>
              ) : null
            }
            renderItem={({ item }) => {
              const key = String(item.smsId);
              const on = !!smsSelected[key];
              return (
                <Pressable
                  onPress={() => toggleSmsRow(key)}
                  style={[
                    styles.smsCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: on ? colors.tint : colors.border,
                      borderWidth: on ? 2 : 1,
                    },
                  ]}>
                  <View style={styles.smsCardRow}>
                    <View style={[styles.smsCheckbox, { borderColor: on ? colors.tint : colors.border, backgroundColor: on ? colors.tint : 'transparent' }]}>
                      {on ? <Text style={styles.smsCheckboxMark}>✓</Text> : null}
                    </View>
                    <View style={styles.smsCardBody}>
                  <View style={styles.smsCardTop}>
                    <Text style={[styles.smsCardAmount, { color: item.type === 'deposit' ? colors.positive : colors.negative }]}>
                      {item.type === 'deposit' ? '+' : '−'}
                      {selectedAccount?.currency ?? profile?.currency ?? 'USD'}{' '}
                      {item.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </Text>
                    <Text style={[styles.smsCardType, { color: colors.textSecondary }]}>
                      {item.type === 'deposit' ? t('tx_deposit') : t('tx_withdrawal')} · {item.transaction_date}
                    </Text>
                  </View>
                  {item.reference ? (
                    <Text style={[styles.smsCardRef, { color: colors.text }]} numberOfLines={1}>
                      {item.reference}
                    </Text>
                  ) : null}
                  <Text style={[styles.smsCardPreview, { color: colors.textSecondary }]} numberOfLines={3}>
                    {item.preview}
                  </Text>
                  {(() => {
                    const route = matchBankAccountToSms(accounts, item.rawBody, item.senderAddress ?? '');
                    const name = route ? getAccountNameById(accounts, route.accountId) : null;
                    if (!name) return null;
                    return (
                      <Text style={{ color: colors.tint, fontSize: 12, fontWeight: '600', marginTop: 6 }} numberOfLines={1}>
                        {t('sms_import_route_account').replace('{name}', name)}
                      </Text>
                    );
                  })()}
                    </View>
                  </View>
                </Pressable>
              );
            }}
          />
          {smsRows.length > 0 && (
            <View style={[styles.smsFooter, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
              <Pressable
                style={[styles.saveBtn, { backgroundColor: colors.tint, flex: 1, opacity: smsImportSelectedCount === 0 ? 0.5 : 1 }]}
                onPress={importSelectedSms}
                disabled={smsImporting || smsImportSelectedCount === 0}>
                {smsImporting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>
                    {t('sms_import_save_count').replace('{n}', String(smsImportSelectedCount))}
                  </Text>
                )}
              </Pressable>
            </View>
          )}
        </SafeAreaView>
      </Modal>

      <Modal
        visible={showCsvImport}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          const picked = csvRows.filter((r) => !!csvSelected[String(r.rowId)]);
          if (picked.length > 0) void importSelectedCsv();
          else setShowCsvImport(false);
        }}>
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>{t('csv_import_title')}</Text>
            <Pressable
              onPress={() => {
                const picked = csvRows.filter((r) => !!csvSelected[String(r.rowId)]);
                if (picked.length > 0) void importSelectedCsv();
                else setShowCsvImport(false);
              }}>
              <Text style={[styles.modalClose, { color: colors.tint }]}>{t('done')}</Text>
            </Pressable>
          </View>
          <Text style={[styles.smsHint, { color: colors.textSecondary }]}>
            {selectedAccount?.name ? `${selectedAccount.name} · ` : ''}
            {t('csv_import_hint')}
          </Text>
          {csvRows.length > 0 && (
            <Text style={[styles.smsMultiselectHint, { color: colors.text }]}>
              {t('sms_import_multiselect_hint')}
            </Text>
          )}
          <Pressable
            style={[styles.saveBtn, { backgroundColor: colors.tint, marginHorizontal: 20, marginBottom: 12 }]}
            onPress={pickCsvFile}
            disabled={csvLoading || csvImporting}>
            {csvLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>{t('csv_import_pick')}</Text>}
          </Pressable>
          {!!csvParseInfo && (
            <Text style={[styles.smsScanMeta, { color: colors.textSecondary, marginBottom: 8 }]}>{csvParseInfo}</Text>
          )}
          {csvRows.length > 0 && (
            <View style={styles.smsSelectRow}>
              <Pressable
                onPress={() => {
                  const all: Record<string, boolean> = {};
                  for (const s of csvRows) all[String(s.rowId)] = true;
                  setCsvSelected(all);
                }}>
                <Text style={{ color: colors.tint, fontWeight: '700' }}>{t('sms_import_select_all')}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  const none: Record<string, boolean> = {};
                  for (const s of csvRows) none[String(s.rowId)] = false;
                  setCsvSelected(none);
                }}>
                <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>{t('sms_import_clear')}</Text>
              </Pressable>
              <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600' }}>
                {t('sms_import_selected_count').replace('{n}', String(csvImportSelectedCount))}
              </Text>
            </View>
          )}
          <FlatList
            style={{ flex: 1 }}
            data={csvRows}
            keyExtractor={(item) => String(item.rowId)}
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
            ListEmptyComponent={
              csvLoading ? (
                <Text style={{ textAlign: 'center', color: colors.textSecondary, marginTop: 24 }}>{t('loading')}</Text>
              ) : null
            }
            renderItem={({ item }) => {
              const key = String(item.rowId);
              const on = !!csvSelected[key];
              return (
                <Pressable
                  onPress={() => toggleCsvRow(key)}
                  style={[
                    styles.smsCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: on ? colors.tint : colors.border,
                      borderWidth: on ? 2 : 1,
                    },
                  ]}>
                  <View style={styles.smsCardRow}>
                    <View style={[styles.smsCheckbox, { borderColor: on ? colors.tint : colors.border, backgroundColor: on ? colors.tint : 'transparent' }]}>
                      {on ? <Text style={styles.smsCheckboxMark}>✓</Text> : null}
                    </View>
                    <View style={styles.smsCardBody}>
                  <View style={styles.smsCardTop}>
                    <Text style={[styles.smsCardAmount, { color: item.type === 'deposit' ? colors.positive : colors.negative }]}>
                      {item.type === 'deposit' ? '+' : '−'}
                      {selectedAccount?.currency ?? profile?.currency ?? 'USD'}{' '}
                      {item.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </Text>
                    <Text style={[styles.smsCardType, { color: colors.textSecondary }]}>
                      {item.type === 'deposit' ? t('tx_deposit') : t('tx_withdrawal')} · {item.transaction_date}
                    </Text>
                  </View>
                  {item.reference ? (
                    <Text style={[styles.smsCardRef, { color: colors.text }]} numberOfLines={1}>
                      {item.reference}
                    </Text>
                  ) : null}
                  <Text style={[styles.smsCardPreview, { color: colors.textSecondary }]} numberOfLines={3}>
                    {item.preview}
                  </Text>
                    </View>
                  </View>
                </Pressable>
              );
            }}
          />
          {csvRows.length > 0 && (
            <View style={[styles.smsFooter, { backgroundColor: colors.background, borderTopColor: colors.border }]}>
              <Pressable
                style={[styles.saveBtn, { backgroundColor: colors.tint, flex: 1, opacity: csvImportSelectedCount === 0 ? 0.5 : 1 }]}
                onPress={importSelectedCsv}
                disabled={csvImporting || csvImportSelectedCount === 0}>
                {csvImporting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>
                    {t('sms_import_save_count').replace('{n}', String(csvImportSelectedCount))}
                  </Text>
                )}
              </Pressable>
            </View>
          )}
        </SafeAreaView>
      </Modal>

      <UpgradeModal visible={showUpgrade} onClose={() => setShowUpgrade(false)} />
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
    overflow: 'hidden',
  },
  heroLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  heroAmount: { fontSize: 30, fontWeight: '800', letterSpacing: -1, marginBottom: 6 },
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
    overflow: 'hidden',
  },
  accountCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, minWidth: 0 },
  accountCardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  accountCardLeftText: { flex: 1, minWidth: 0 },
  accountEmoji: { fontSize: 28, width: 40, textAlign: 'center' },
  accountName: { fontSize: 16, fontWeight: '700', color: '#fff' },
  accountTypeLabel: { fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  accountEditBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  accountEditText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  accountBalance: { fontSize: 24, fontWeight: '800', color: '#fff', letterSpacing: -0.5, marginBottom: 16 },
  accountCardBottom: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  accountBarTrack: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
  accountBarFill: { height: 4, borderRadius: 2, backgroundColor: '#fff' },
  accountPct: { fontSize: 12, color: 'rgba(255,255,255,0.7)', minWidth: 60, textAlign: 'right' },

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
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 4 },
  colorDot: { width: 36, height: 36, borderRadius: 18 },
  colorDotSelected: { borderWidth: 3, borderColor: '#fff', transform: [{ scale: 1.1 }] },
  saveBtn: { borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginTop: 20 },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },

  detailBalanceCard: { marginHorizontal: 20, marginTop: 16, marginBottom: 8, borderRadius: 16, borderWidth: 1, padding: 20, overflow: 'hidden' },
  detailBalanceLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  detailBalanceAmount: { fontSize: 24, fontWeight: '800' },
  linkedBudgetsWrap: { marginHorizontal: 20, marginBottom: 12, borderRadius: 14, borderWidth: 1, padding: 12, overflow: 'hidden' },
  linkedBudgetsLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  linkedBudgetsNames: { fontSize: 14, fontWeight: '600' },
  detailSection: { flex: 1, paddingHorizontal: 20, paddingTop: 16 },
  detailSectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 },
  detailHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, flexWrap: 'wrap', justifyContent: 'flex-end' },
  detailSectionTitle: { fontSize: 18, fontWeight: '700', flexShrink: 1 },
  recordTxBtn: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 14 },
  smsOutlineBtn: { borderWidth: 1 },
  recordTxBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  txEmpty: { borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', padding: 24, alignItems: 'center', gap: 6 },
  txEmptyEmoji: { fontSize: 32 },
  txEmptyText: { fontSize: 16, fontWeight: '600' },
  txEmptyHint: { fontSize: 13, textAlign: 'center' },
  txRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, minWidth: 0 },
  txRowLeft: { flex: 1, minWidth: 0, marginRight: 12 },
  txRowDesc: { fontSize: 15, fontWeight: '600' },
  txRowMeta: { fontSize: 12, marginTop: 2 },
  txRowAmount: { fontSize: 15, fontWeight: '700', flexShrink: 0 },
  txFormContent: { padding: 20, paddingBottom: 40 },
  txTypeRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  txTypeTile: { flex: 1, borderRadius: 14, borderWidth: 1, padding: 14, alignItems: 'center', gap: 4 },
  txTypeEmoji: { fontSize: 26 },
  txTypeLabel: { fontSize: 13, fontWeight: '700' },
  transferAccountList: { gap: 8, marginBottom: 16 },
  transferAccountItem: { borderRadius: 14, borderWidth: 1, padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  transferAccountName: { fontSize: 15, fontWeight: '600' },
  transferAccountBal: { fontSize: 13 },
  suggestionReason: { fontSize: 13, fontWeight: '600', marginBottom: 8 },
  txFormActions: { flexDirection: 'row', gap: 12, marginTop: 24 },
  txFormCancel: { flex: 1, paddingVertical: 14, borderRadius: 14, borderWidth: 1, alignItems: 'center' },
  txFormCancelText: { fontWeight: '700', fontSize: 15 },
  txFormSave: { flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  txFormSaveText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  deleteAccountWrap: { paddingVertical: 16, paddingHorizontal: 20, alignItems: 'center', marginTop: 8 },
  deleteAccountText: { fontSize: 14, fontWeight: '600' },
  smsHint: { fontSize: 13, lineHeight: 19, marginHorizontal: 20, marginBottom: 16 },
  smsStrictRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  smsStrictTitle: { fontSize: 14, fontWeight: '700' },
  smsStrictSub: { fontSize: 11, lineHeight: 15, marginTop: 4 },
  smsScanMeta: { fontSize: 11, lineHeight: 16, marginHorizontal: 20, marginBottom: 8 },
  smsSelectRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 12 },
  smsCard: { borderRadius: 14, padding: 14, marginBottom: 10 },
  smsMultiselectHint: { fontSize: 13, fontWeight: '600', marginHorizontal: 20, marginBottom: 10, lineHeight: 18 },
  smsCardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  smsCheckbox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
    flexShrink: 0,
  },
  smsCheckboxMark: { color: '#fff', fontSize: 14, fontWeight: '800' },
  smsCardBody: { flex: 1, minWidth: 0 },
  smsCardTop: { marginBottom: 6 },
  smsCardAmount: { fontSize: 18, fontWeight: '800' },
  smsCardType: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  smsCardRef: { fontSize: 13, fontWeight: '700', marginBottom: 4 },
  smsCardPreview: { fontSize: 12, lineHeight: 17 },
  smsFooter: { paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: StyleSheet.hairlineWidth },
});
