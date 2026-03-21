/**
 * Global payment capture context.
 * Holds a single "pending suggestion" produced by:
 *  - iOS/Android clipboard detection (copy bank SMS → open Valmo)
 *  - Android share-sheet intent (share text → Valmo)
 * The PaymentCaptureModal listens to this and shows when there is a pending suggestion.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useState,
} from 'react';
import type { SmsTxSuggestion } from '@/lib/mpesaSmsParser';

export interface PendingCapture {
  suggestion: SmsTxSuggestion;
  /** 'clipboard' | 'share' — shown in UI copy */
  source: 'clipboard' | 'share';
}

interface PaymentCaptureContextValue {
  pending: PendingCapture | null;
  setPending: (p: PendingCapture | null) => void;
  dismiss: () => void;
}

const PaymentCaptureContext = createContext<PaymentCaptureContextValue>({
  pending: null,
  setPending: () => {},
  dismiss: () => {},
});

export function PaymentCaptureProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [pending, setPendingState] = useState<PendingCapture | null>(null);

  const setPending = useCallback((p: PendingCapture | null) => {
    setPendingState(p);
  }, []);

  const dismiss = useCallback(() => setPendingState(null), []);

  return (
    <PaymentCaptureContext.Provider value={{ pending, setPending, dismiss }}>
      {children}
    </PaymentCaptureContext.Provider>
  );
}

export function usePaymentCapture() {
  return useContext(PaymentCaptureContext);
}
