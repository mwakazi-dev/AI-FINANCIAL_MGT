/**
 * Receipt capture: photo → extract amount + category via OpenAI Vision.
 */
import * as ImagePicker from 'expo-image-picker';
import { suggestCategoryForNote } from '@/lib/categoryLearning';

const OPENAI_API_KEY = process.env.EXPO_PUBLIC_OPENAI_API_KEY ?? '';

export type ReceiptExtraction = {
  amount: number;
  currency: string;
  merchant: string;
  note: string;
  date: string | null;
  suggestedCategoryId?: string;
  suggestedCategoryName?: string;
  suggestedCategoryReason?: string;
};

/** Pick image from library */
export async function pickReceiptImage(): Promise<string | null> {
  const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (status !== 'granted') return null;

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    allowsEditing: true,
    aspect: [4, 3],
    quality: 0.8,
    base64: true,
  });

  if (result.canceled || !result.assets?.[0]?.base64) return null;
  return result.assets[0].base64;
}

/** Capture receipt from camera (returns null on simulator - use pickReceiptImage instead) */
export function captureReceiptPhoto(): Promise<string | null> {
  return new Promise((resolve) => {
    const run = async (): Promise<void> => {
      try {
        const perm = await ImagePicker.requestCameraPermissionsAsync().catch(() => null);
        if (!perm || perm.status !== 'granted') { resolve(null); return; }

        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: true,
          aspect: [4, 3],
          quality: 0.8,
          base64: true,
        }).catch(() => ({ canceled: true } as { canceled: boolean; assets?: { base64?: string }[] }));

        if (result.canceled || !result.assets?.[0]?.base64) { resolve(null); return; }
        resolve(result.assets[0].base64);
      } catch {
        resolve(null);
      }
    };
    run().catch(() => resolve(null));
  });
}

/** Extract amount, merchant, date from receipt image via OpenAI Vision */
export async function extractReceiptData(
  base64Image: string,
  userId: string
): Promise<ReceiptExtraction | null> {
  if (!OPENAI_API_KEY) return null;

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      max_tokens: 300,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `Extract receipt data from this image. Return ONLY a JSON object (no markdown) with these exact keys:
- amount (number, e.g. 25.99)
- currency (string, e.g. USD, KES)
- merchant (string, store/restaurant name)
- note (string, short description for the transaction, e.g. "Groceries at Walmart")
- date (string YYYY-MM-DD if visible, else null)`,
            },
            {
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${base64Image}` },
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) return null;
  const json = await res.json();
  const content = json?.choices?.[0]?.message?.content;
  if (!content) return null;

  try {
    const cleaned = content.replace(/```json?\s*/g, '').replace(/```\s*$/g, '').trim();
    const parsed = JSON.parse(cleaned) as { amount?: number; currency?: string; merchant?: string; note?: string; date?: string | null };
    const amount = typeof parsed.amount === 'number' ? parsed.amount : parseFloat(String(parsed.amount ?? '0'));
    if (isNaN(amount) || amount <= 0) return null;

    const note = parsed.note ?? parsed.merchant ?? 'Receipt';
    const suggested = await suggestCategoryForNote(userId, note);

    return {
      amount,
      currency: parsed.currency ?? 'USD',
      merchant: parsed.merchant ?? '',
      note,
      date: parsed.date ?? null,
      suggestedCategoryId: suggested?.budget_category_id,
      suggestedCategoryName: suggested?.category_name,
      suggestedCategoryReason: suggested?.reason,
    };
  } catch {
    return null;
  }
}
