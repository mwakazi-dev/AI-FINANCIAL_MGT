import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  StyleSheet,
  TextInput,
  Pressable,
  Alert,
  Modal,
  FlatList,
  SafeAreaView,
  ScrollView,
} from 'react-native';
import { View, Text } from '@/components/Themed';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

const CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar', flag: '🇺🇸' },
  { code: 'EUR', symbol: '€', name: 'Euro', flag: '🇪🇺' },
  { code: 'GBP', symbol: '£', name: 'British Pound', flag: '🇬🇧' },
  { code: 'KES', symbol: 'KSh', name: 'Kenyan Shilling', flag: '🇰🇪' },
  { code: 'UGX', symbol: 'USh', name: 'Ugandan Shilling', flag: '🇺🇬' },
  { code: 'TZS', symbol: 'TSh', name: 'Tanzanian Shilling', flag: '🇹🇿' },
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', flag: '🇳🇬' },
  { code: 'GHS', symbol: '₵', name: 'Ghanaian Cedi', flag: '🇬🇭' },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand', flag: '🇿🇦' },
  { code: 'EGP', symbol: 'E£', name: 'Egyptian Pound', flag: '🇪🇬' },
  { code: 'ETB', symbol: 'Br', name: 'Ethiopian Birr', flag: '🇪🇹' },
  { code: 'RWF', symbol: 'FRw', name: 'Rwandan Franc', flag: '🇷🇼' },
  { code: 'XOF', symbol: 'CFA', name: 'West African CFA Franc', flag: '🌍' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', flag: '🇯🇵' },
  { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', flag: '🇨🇳' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', flag: '🇮🇳' },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', flag: '🇦🇪' },
  { code: 'SAR', symbol: '﷼', name: 'Saudi Riyal', flag: '🇸🇦' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', flag: '🇨🇦' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', flag: '🇦🇺' },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian Real', flag: '🇧🇷' },
  { code: 'MXN', symbol: 'MX$', name: 'Mexican Peso', flag: '🇲🇽' },
  { code: 'CHF', symbol: 'Fr', name: 'Swiss Franc', flag: '🇨🇭' },
  { code: 'SEK', symbol: 'kr', name: 'Swedish Krona', flag: '🇸🇪' },
  { code: 'NOK', symbol: 'kr', name: 'Norwegian Krone', flag: '🇳🇴' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', flag: '🇸🇬' },
  { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar', flag: '🇭🇰' },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', flag: '🇲🇾' },
  { code: 'PKR', symbol: '₨', name: 'Pakistani Rupee', flag: '🇵🇰' },
  { code: 'BDT', symbol: '৳', name: 'Bangladeshi Taka', flag: '🇧🇩' },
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

  const selectedCurrency = CURRENCIES.find((c) => c.code === currency);

  const filteredCurrencies = CURRENCIES.filter(
    (c) =>
      c.code.toLowerCase().includes(search.toLowerCase()) ||
      c.name.toLowerCase().includes(search.toLowerCase())
  );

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
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: colors.text }]}>Settings</Text>
        {user?.email && (
          <Text style={[styles.email, { color: colors.textSecondary }]}>{user.email}</Text>
        )}

        <Text style={[styles.label, { color: colors.textSecondary }]}>Monthly income</Text>
        <TextInput
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
          placeholder="0"
          placeholderTextColor={colors.textSecondary}
          value={income}
          onChangeText={setIncome}
          keyboardType="decimal-pad"
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>Currency</Text>
        <Pressable
          style={[styles.currencyBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
          onPress={() => { setSearch(''); setPickerVisible(true); }}>
          <Text style={[styles.currencyFlag]}>
            {selectedCurrency?.flag ?? '🌐'}
          </Text>
          <View style={styles.currencyInfo}>
            <Text style={[styles.currencyCode, { color: colors.text }]}>
              {selectedCurrency?.code ?? currency}
            </Text>
            <Text style={[styles.currencyName, { color: colors.textSecondary }]}>
              {selectedCurrency?.name ?? 'Select currency'}
            </Text>
          </View>
          <Text style={[styles.currencySymbol, { color: colors.tint }]}>
            {selectedCurrency?.symbol ?? ''}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 18, marginLeft: 8 }}>›</Text>
        </Pressable>

        <Pressable
          style={[styles.btn, { backgroundColor: saving ? colors.border : colors.tint }]}
          onPress={save}
          disabled={saving}>
          <Text style={styles.btnText}>{saving ? 'Saving…' : 'Save changes'}</Text>
        </Pressable>

        <Pressable
          style={[styles.signOutBtn, { borderColor: colors.border }]}
          onPress={handleSignOut}>
          <Text style={[styles.signOutText, { color: colors.negative }]}>Sign out</Text>
        </Pressable>
      </ScrollView>

      {/* Currency Picker Modal */}
      <Modal
        visible={pickerVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPickerVisible(false)}>
        <SafeAreaView style={[styles.pickerContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.pickerHeader, { backgroundColor: colors.background, borderBottomColor: colors.border }]}>
            <Text style={[styles.pickerTitle, { color: colors.text }]}>Select Currency</Text>
            <Pressable onPress={() => setPickerVisible(false)}>
              <Text style={[styles.pickerClose, { color: colors.tint }]}>Done</Text>
            </Pressable>
          </View>

          <View style={[styles.searchContainer, { backgroundColor: colors.background }]}>
            <TextInput
              style={[styles.searchInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
              placeholder="Search currency…"
              placeholderTextColor={colors.textSecondary}
              value={search}
              onChangeText={setSearch}
              autoFocus
            />
          </View>

          <FlatList
            data={filteredCurrencies}
            keyExtractor={(item) => item.code}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const isSelected = item.code === currency;
              return (
                <Pressable
                  style={[
                    styles.currencyRow,
                    { borderBottomColor: colors.border },
                    isSelected && { backgroundColor: colors.tint + '18' },
                  ]}
                  onPress={() => {
                    setCurrency(item.code);
                    setPickerVisible(false);
                  }}>
                  <Text style={styles.rowFlag}>{item.flag}</Text>
                  <View style={styles.rowInfo}>
                    <Text style={[styles.rowCode, { color: colors.text }]}>{item.code}</Text>
                    <Text style={[styles.rowName, { color: colors.textSecondary }]}>{item.name}</Text>
                  </View>
                  <Text style={[styles.rowSymbol, { color: colors.textSecondary }]}>{item.symbol}</Text>
                  {isSelected && (
                    <Text style={[styles.rowCheck, { color: colors.tint }]}>✓</Text>
                  )}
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
  container: { flex: 1, padding: 24 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 8 },
  email: { fontSize: 14, marginBottom: 24 },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    marginBottom: 24,
  },
  currencyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 32,
    gap: 12,
  },
  currencyFlag: { fontSize: 28 },
  currencyInfo: { flex: 1, backgroundColor: 'transparent' },
  currencyCode: { fontSize: 16, fontWeight: '600' },
  currencyName: { fontSize: 13, marginTop: 2 },
  currencySymbol: { fontSize: 18, fontWeight: '600' },
  btn: {
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  signOutBtn: {
    marginTop: 20,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
  },
  signOutText: { fontSize: 16, fontWeight: '600' },

  // Picker modal
  pickerContainer: { flex: 1 },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  pickerTitle: { fontSize: 18, fontWeight: '700' },
  pickerClose: { fontSize: 16, fontWeight: '600' },
  searchContainer: { padding: 16 },
  searchInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
  },
  currencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 14,
  },
  rowFlag: { fontSize: 26 },
  rowInfo: { flex: 1 },
  rowCode: { fontSize: 16, fontWeight: '600' },
  rowName: { fontSize: 13, marginTop: 2 },
  rowSymbol: { fontSize: 16, fontWeight: '500', minWidth: 32, textAlign: 'right' },
  rowCheck: { fontSize: 20, fontWeight: '700', marginLeft: 8 },
});
