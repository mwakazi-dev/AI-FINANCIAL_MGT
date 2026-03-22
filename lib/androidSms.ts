/**
 * Android-only: read inbox SMS via react-native-get-sms-android.
 * Not available in Expo Go — use EAS / dev client builds.
 */
import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

export type InboxSmsRow = {
  _id: string;
  body: string;
  address: string;
  date: number;
  read?: number;
};

export function isAndroidSmsImportSupported(): boolean {
  return Platform.OS === 'android' && NativeModules.Sms != null;
}

export async function requestReadSmsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.READ_SMS,
      {
        title: 'Read SMS',
        message:
          'Valmo can read recent inbox messages on this device to suggest transactions. Nothing is saved until you confirm each one.',
        buttonPositive: 'Allow',
        buttonNegative: 'Cancel',
      }
    );
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

const PAGE_SIZE = 500;
/** Safety cap: ~25k messages max (50 pages × 500) — avoids runaway memory on huge inboxes */
const MAX_SMS_PAGES = 50;

function listInboxSmsPage(
  indexFrom: number,
  maxCount: number,
  minDateMs?: number
): Promise<InboxSmsRow[]> {
  return new Promise((resolve, reject) => {
    if (Platform.OS !== 'android') {
      resolve([]);
      return;
    }
    const Sms = NativeModules.Sms as
      | { list: (filter: string, fail: (e: string) => void, ok: (count: number, list: string) => void) => void }
      | undefined;
    if (!Sms?.list) {
      reject(
        new Error(
          'SMS is not available in this build. Install a Valmo Android build (EAS or dev client), not Expo Go.'
        )
      );
      return;
    }

    const filter: Record<string, string | number> = {
      box: 'inbox',
      maxCount,
      indexFrom,
    };
    if (minDateMs != null) filter.minDate = minDateMs;

    Sms.list(
      JSON.stringify(filter),
      (err: string) => reject(new Error(err || 'Could not read SMS')),
      (_count: number, smsList: string) => {
        try {
          const arr = JSON.parse(smsList) as InboxSmsRow[];
          resolve(Array.isArray(arr) ? arr : []);
        } catch (e) {
          reject(e instanceof Error ? e : new Error('Invalid SMS data'));
        }
      }
    );
  });
}

/**
 * Load a slice of inbox SMS (newest first per native implementation).
 * @param maxCount max rows in this request
 * @param minDateMs optional lower bound on message date (omit for entire history)
 * @param indexFrom pagination offset (default 0)
 */
export function listInboxSms(
  maxCount: number,
  minDateMs?: number,
  indexFrom = 0
): Promise<InboxSmsRow[]> {
  return listInboxSmsPage(indexFrom, maxCount, minDateMs);
}

/**
 * Load **all** inbox messages by paginating until no more rows (no date filter).
 * Deduplicates by `_id`. Stops after MAX_SMS_PAGES pages for safety.
 */
export async function listAllInboxSms(): Promise<InboxSmsRow[]> {
  if (Platform.OS !== 'android') return [];

  const all: InboxSmsRow[] = [];
  const seen = new Set<string>();

  for (let page = 0; page < MAX_SMS_PAGES; page++) {
    const indexFrom = page * PAGE_SIZE;
    const batch = await listInboxSmsPage(indexFrom, PAGE_SIZE);
    if (batch.length === 0) break;

    for (const row of batch) {
      const id = String(row._id);
      if (seen.has(id)) continue;
      seen.add(id);
      all.push(row);
    }

    if (batch.length < PAGE_SIZE) break;
  }

  return all;
}
