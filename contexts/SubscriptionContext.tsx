import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getSubscriptionStatus, type SubscriptionTier } from '@/lib/subscription';

interface SubscriptionContextValue {
  isPremium: boolean;
  tier: SubscriptionTier;
  refreshSubscription: () => Promise<void>;
}

const SubscriptionContext = createContext<SubscriptionContextValue>({
  isPremium: false,
  tier: 'free',
  refreshSubscription: async () => {},
});

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [tier, setTier] = useState<SubscriptionTier>('free');

  const refreshSubscription = useCallback(async () => {
    if (!user?.id) return;
    const status = await getSubscriptionStatus(user.id);
    setTier(status.tier);
  }, [user?.id]);

  useEffect(() => {
    refreshSubscription();
  }, [refreshSubscription]);

  return (
    <SubscriptionContext.Provider
      value={{ isPremium: tier === 'premium', tier, refreshSubscription }}>
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription() {
  return useContext(SubscriptionContext);
}
