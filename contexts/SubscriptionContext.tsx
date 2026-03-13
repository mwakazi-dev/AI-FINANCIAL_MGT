import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getSubscriptionStatus, type SubscriptionTier, type SubscriptionInterval } from '@/lib/subscription';

interface SubscriptionContextValue {
  isPremium: boolean;
  tier: SubscriptionTier;
  interval: SubscriptionInterval;
  refreshSubscription: () => Promise<void>;
}

const SubscriptionContext = createContext<SubscriptionContextValue>({
  isPremium: false,
  tier: 'free',
  interval: null,
  refreshSubscription: async () => {},
});

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [tier, setTier] = useState<SubscriptionTier>('free');
  const [interval, setInterval] = useState<SubscriptionInterval>(null);

  const refreshSubscription = useCallback(async () => {
    if (!user?.id) return;
    try {
      const status = await getSubscriptionStatus(user.id);
      setTier(status.tier);
      setInterval(status.interval);
    } catch (e) {
      console.warn('Subscription refresh error:', e);
    }
  }, [user?.id]);

  useEffect(() => {
    refreshSubscription();
  }, [refreshSubscription]);

  return (
    <SubscriptionContext.Provider
      value={{ isPremium: tier === 'premium', tier, interval, refreshSubscription }}>
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription() {
  return useContext(SubscriptionContext);
}
