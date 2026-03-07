import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  StyleSheet, TextInput, Pressable, Alert, Modal,
  FlatList, SafeAreaView, ScrollView, View, Text,
} from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

const CURRENCIES = [
  { code: 'KES', symbol: 'KSh', name: 'Kenyan Shilling',       flag: '🇰🇪' },
  { code: 'USD', symbol: '$',   name: 'US Dollar',             flag: '🇺🇸' },
  { code: 'EUR', symbol: '€',   name: 'Euro',                  flag: '🇪🇺' },
  { code: 'GBP', symbol: '£',   name: 'British Pound',         flag: '🇬🇧' },
  { code: 'UGX', symbol: 'USh', name: 'Ugandan Shilling',      flag: '🇺🇬' },
  { code: 'TZS', symbol: 'TSh', name: 'Tanzanian Shilling',    flag: '🇹🇿' },
  { code: 'NGN', symbol: '₦',   name: 'Nigerian Naira',        flag: '🇳🇬' },
  { code: 'GHS', symbol: '₵',   name: 'Ghanaian Cedi',         flag: '🇬🇭' },
  { code: 'ZAR', symbol: 'R',   name: 'South African Rand',    flag: '🇿🇦' },
  { code: 'EGP', symbol: 'E£',  name: 'Egyptian Pound',        flag: '🇪🇬' },
  { code: 'INR', symbol: '₹',   name: 'Indian Rupee',          flag: '🇮🇳' },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham',            flag: '🇦🇪' },
  { code: 'JPY', symbol: '¥',   name: 'Japanese Yen',          flag: '🇯🇵' },
  { code: 'CNY', symbol: '¥',   name: 'Chinese Yuan',          flag: '🇨🇳' },
  { code: 'CAD', symbol: 'C$',  name: 'Canadian Dollar',       flag: '🇨🇦' },
  { code: 'AUD', symbol: 'A$',  name: 'Australian Dollar',     flag: '🇦🇺' },
  { code: 'BRL', symbol: 'R$',  name: 'Brazilian Real',        flag: '🇧🇷' },
  { code: 'CHF', symbol: 'Fr',  name: 'Swiss Franc',           flag: '🇨🇭' },
  { code: 'SGD', symbol: 'S$',  name: 'Singapore Dollar',      flag: '🇸🇬' },
  { code: 'SAR', symbol: '﷼',   name: 'Saudi Riyal',           flag: '🇸🇦' },
];

export default function ModalScreen() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const { user, profile, refreshProfile, signOut } = useAuth();
  const router = useRouter();

  const [income, setIncome] = useState(String(profile?.monthly_income ?? ''));
  const [currency, setCurrency] = useState(profile?.currency ?? 'USD');
  const [saving, setSaving] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [search, setSearch] = useState('');

  const selected = CURRENCIES.find((c) => c.code === currency);
  const filtered = CURRENCIES.filter(
    (c) => c.code.toLowerCase().includes(search.toLowerCase()) ||
           c.name.toLowerCase().includes(search.toLowerCase())
  );

  const save = async () => {
    if (!user?.id) return;
    setSaving(true);
    const num = parseFloat(income);
    const { error } = await (supabase.from('profiles') as any)
      .update({ monthly_income: isNaN(num) ? 0 : num, currency: currency.trim() || 'USD' })
      .eq('id', user.id);
    setSaving(false);
    if (error) Alert.alert('Error', error.message);
    else { await refreshProfile(); router.back(); }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>

        {/* Profile section */}
        <View style={[styles.profileCard, { backgroundColor: colors.hero }]}>
          <View style={styles.avatarRow}>
            <View style={[styles.avatar, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
              <Text style={styles.avatarText}>
                {(profile?.full_name || user?.email || 'U')[0].toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.profileName, { color: colors.heroText }]}>
                {profile?.full_name || 'Your profile'}
              </Text>
              <Text style={[styles.profileEmail, { color: colors.heroText, opacity: 0.75 }]}>
                {user?.email}
              </Text>
            </View>
          </View>
        </View>

        {/* Settings section */}
        <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>Finances</Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>

          {/* Monthly income row */}
          <View style={[styles.settingsRow, { borderBottomColor: colors.border }]}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.positiveMuted }]}>
                <Text style={styles.settingsEmoji}>💰</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>Monthly income</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>Used for budget planning</Text>
              </View>
            </View>
            <TextInput
              style={[styles.settingsInput, { color: colors.text, borderColor: colors.border }]}
              placeholder="0"
              placeholderTextColor={colors.textSecondary}
              value={income}
              onChangeText={setIncome}
              keyboardType="decimal-pad"
            />
          </View>

          {/* Currency row */}
          <Pressable style={styles.settingsRow} onPress={() => { setSearch(''); setPickerVisible(true); }}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.tintMuted }]}>
                <Text style={styles.settingsEmoji}>💱</Text>
              </View>
              <View>
                <Text style={[styles.settingsLabel, { color: colors.text }]}>Currency</Text>
                <Text style={[styles.settingsHint, { color: colors.textSecondary }]}>
                  {selected?.flag} {selected?.name ?? currency}
                </Text>
              </View>
            </View>
            <View style={styles.settingsChevronRow}>
              <Text style={[styles.settingsCurrencyCode, { color: colors.tint }]}>{currency}</Text>
              <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>
            </View>
          </Pressable>
        </View>

        <Pressable style={[styles.saveBtn, { backgroundColor: saving ? colors.border : colors.tint }]}
          onPress={save} disabled={saving}>
          <Text style={styles.saveBtnText}>{saving ? 'Saving…' : 'Save changes'}</Text>
        </Pressable>

        <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>Account</Text>
        <View style={[styles.settingsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Pressable style={styles.settingsRow} onPress={() => { router.back(); signOut(); }}>
            <View style={styles.settingsRowLeft}>
              <View style={[styles.settingsIcon, { backgroundColor: colors.negativeMuted }]}>
                <Text style={styles.settingsEmoji}>🚪</Text>
              </View>
              <Text style={[styles.settingsLabel, { color: colors.negative }]}>Sign out</Text>
            </View>
            <Text style={[styles.settingsChevron, { color: colors.textSecondary }]}>›</Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Currency picker modal */}
      <Modal visible={pickerVisible} animationType="slide" presentationStyle="pageSheet"
        onRequestClose={() => setPickerVisible(false)}>
        <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.pickerHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.pickerTitle, { color: colors.text }]}>Select Currency</Text>
            <Pressable onPress={() => setPickerVisible(false)}>
              <Text style={[styles.pickerDone, { color: colors.tint }]}>Done</Text>
            </Pressable>
          </View>
          <View style={{ padding: 16 }}>
            <TextInput
              style={[styles.searchInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder="Search…" placeholderTextColor={colors.textSecondary}
              value={search} onChangeText={setSearch} autoFocus
            />
          </View>
          <FlatList data={filtered} keyExtractor={(i) => i.code} keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const sel = item.code === currency;
              return (
                <Pressable style={[styles.currencyRow, { borderBottomColor: colors.border },
                  sel && { backgroundColor: colors.tint + '12' }]}
                  onPress={() => { setCurrency(item.code); setPickerVisible(false); }}>
                  <Text style={styles.currencyFlag}>{item.flag}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.currencyCode, { color: colors.text }]}>{item.code}</Text>
                    <Text style={[styles.currencyName, { color: colors.textSecondary }]}>{item.name}</Text>
                  </View>
                  <Text style={[styles.currencySymbol, { color: colors.textSecondary }]}>{item.symbol}</Text>
                  {sel && <Text style={[styles.currencyCheck, { color: colors.tint }]}>✓</Text>}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: 48 },

  profileCard: { padding: 24, marginBottom: 28 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 24, fontWeight: '800' },
  profileName: { fontSize: 18, fontWeight: '700' },
  profileEmail: { fontSize: 13, marginTop: 2 },

  sectionHeader: {
    fontSize: 12, fontWeight: '700', textTransform: 'uppercase',
    letterSpacing: 0.8, paddingHorizontal: 20, marginBottom: 8, marginTop: 4,
  },
  settingsCard: {
    marginHorizontal: 20, borderRadius: 20, borderWidth: 1,
    overflow: 'hidden', marginBottom: 20,
  },
  settingsRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 16, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  settingsRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  settingsIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  settingsEmoji: { fontSize: 18 },
  settingsLabel: { fontSize: 15, fontWeight: '600' },
  settingsHint: { fontSize: 12, marginTop: 2 },
  settingsInput: {
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8,
    fontSize: 15, width: 100, textAlign: 'right',
  },
  settingsChevronRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  settingsCurrencyCode: { fontSize: 14, fontWeight: '700' },
  settingsChevron: { fontSize: 22, fontWeight: '300' },

  saveBtn: { marginHorizontal: 20, borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginBottom: 28 },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },

  pickerContainer: { flex: 1 },
  pickerHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1,
  },
  pickerTitle: { fontSize: 18, fontWeight: '700' },
  pickerDone: { fontSize: 16, fontWeight: '600' },
  searchInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16 },
  currencyRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20,
    paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, gap: 14,
  },
  currencyFlag: { fontSize: 26 },
  currencyCode: { fontSize: 16, fontWeight: '600' },
  currencyName: { fontSize: 13, marginTop: 2 },
  currencySymbol: { fontSize: 16, fontWeight: '500', minWidth: 32, textAlign: 'right' },
  currencyCheck: { fontSize: 18, fontWeight: '700', marginLeft: 8 },
});
