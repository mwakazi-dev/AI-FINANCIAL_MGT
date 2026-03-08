import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';

const TERMS_SECTIONS = [
  {
    title: '1. Acceptance',
    body: 'By creating an account or using FinanceAI ("the App"), you agree to these Terms and Conditions. If you do not agree, do not use the App.',
  },
  {
    title: '2. Use of the Service',
    body: 'The App provides personal finance management, budgeting, and AI-assisted insights. You must use it only for lawful purposes and in line with your local laws. You are responsible for the accuracy of the data you enter and for keeping your account secure.',
  },
  {
    title: '3. Subscription and Payment',
    body: 'Free and Premium plans are available. Payment for Premium is processed by our payment provider (e.g. Paystack). Fees are as shown at the time of purchase. Refunds are subject to the provider\'s and our refund policy.',
  },
  {
    title: '4. Data and Privacy',
    body: 'Your data is stored securely. We use it to provide the service, improve the product, and as described in our Privacy Policy. Do not share your password or leave your device unlocked.',
  },
  {
    title: '5. No Professional Advice',
    body: 'Budget and investment suggestions in the App are for information only and do not constitute financial, tax, or legal advice. For important decisions, consult a qualified professional.',
  },
  {
    title: '6. Changes',
    body: 'We may update these Terms from time to time. Continued use of the App after changes means you accept the updated Terms. We will notify you of material changes where required.',
  },
  {
    title: '7. Contact',
    body: 'For questions about these Terms, contact us through the App settings or the support channel provided in the App.',
  },
];

export default function TermsContent() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];

  return (
    <View style={styles.container}>
      {TERMS_SECTIONS.map((section, i) => (
        <View key={i} style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>{section.title}</Text>
          <Text style={[styles.sectionBody, { color: colors.textSecondary }]}>{section.body}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingVertical: 8 },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  sectionBody: { fontSize: 15, lineHeight: 22 },
});
