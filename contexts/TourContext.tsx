/**
 * In-app tour: step-by-step walkthrough. Persists completion in AsyncStorage.
 */
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'app_tour_completed';
const TOUR_ENABLED_KEY = 'app_tour_enabled';

export type TourStepId =
  | 'welcome'
  | 'home'
  | 'budget'
  | 'invest'
  | 'accounts'
  | 'goals'
  | 'reports'
  | 'blogs'
  | 'akili'
  | 'settings';

export interface TourStep {
  id: TourStepId;
  titleKey: string;
  bodyKey: string;
}

export const TOUR_STEPS: TourStep[] = [
  { id: 'welcome',   titleKey: 'tour_welcome_title',   bodyKey: 'tour_welcome_body' },
  { id: 'home',      titleKey: 'tour_home_title',     bodyKey: 'tour_home_body' },
  { id: 'budget',    titleKey: 'tour_budget_title',   bodyKey: 'tour_budget_body' },
  { id: 'invest',    titleKey: 'tour_invest_title',   bodyKey: 'tour_invest_body' },
  { id: 'accounts',  titleKey: 'tour_accounts_title', bodyKey: 'tour_accounts_body' },
  { id: 'goals',     titleKey: 'tour_goals_title',    bodyKey: 'tour_goals_body' },
  { id: 'reports',   titleKey: 'tour_reports_title',  bodyKey: 'tour_reports_body' },
  { id: 'blogs',     titleKey: 'tour_blogs_title',    bodyKey: 'tour_blogs_body' },
  { id: 'akili',     titleKey: 'tour_akili_title',    bodyKey: 'tour_akili_body' },
  { id: 'settings',  titleKey: 'tour_settings_title', bodyKey: 'tour_settings_body' },
];

export type TourTargetLayout = { x: number; y: number; width: number; height: number };

type TourContextType = {
  completed: boolean;
  visible: boolean;
  tourEnabled: boolean;
  setTourEnabled: (enabled: boolean) => void;
  stepIndex: number;
  currentStep: TourStep | null;
  targetLayout: TourTargetLayout | null;
  setTargetLayout: (layout: TourTargetLayout | null) => void;
  startTour: () => void;
  nextStep: () => void;
  finishTour: () => void;
  skipTour: () => void;
  resetTour: () => void;
};

const TourContext = createContext<TourContextType | undefined>(undefined);

/** Route for each step so the overlay can navigate to the right tab */
export const TOUR_STEP_ROUTES: Record<TourStepId, string> = {
  welcome: '/(tabs)',
  home: '/(tabs)',
  budget: '/(tabs)/budget',
  invest: '/(tabs)/invest',
  accounts: '/(tabs)/accounts',
  goals: '/(tabs)/goals',
  reports: '/(tabs)/reports',
  blogs: '/(tabs)/blogs',
  akili: '/(tabs)/chat',
  settings: '/(tabs)',
};

export function TourProvider({ children }: { children: React.ReactNode }) {
  const [completed, setCompleted] = useState(true);
  const [visible, setVisible] = useState(false);
  const [tourEnabled, setTourEnabledState] = useState(true);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetLayout, setTargetLayout] = useState<TourTargetLayout | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((value) => {
      setCompleted(value === 'true');
    });
    AsyncStorage.getItem(TOUR_ENABLED_KEY).then((value) => {
      setTourEnabledState(value !== 'false');
    });
  }, []);

  const setTourEnabled = useCallback((enabled: boolean) => {
    setTourEnabledState(enabled);
    AsyncStorage.setItem(TOUR_ENABLED_KEY, enabled ? 'true' : 'false');
  }, []);

  const startTour = useCallback(() => {
    setStepIndex(0);
    setVisible(true);
  }, []);

  const nextStep = useCallback(() => {
    setTargetLayout(null);
    setStepIndex((i) => {
      if (i >= TOUR_STEPS.length - 1) {
        setVisible(false);
        setCompleted(true);
        AsyncStorage.setItem(STORAGE_KEY, 'true');
        return 0;
      }
      return i + 1;
    });
  }, []);

  const finishTour = useCallback(() => {
    setTargetLayout(null);
    setVisible(false);
    setCompleted(true);
    AsyncStorage.setItem(STORAGE_KEY, 'true');
    setStepIndex(0);
  }, []);

  const skipTour = useCallback(() => {
    setTargetLayout(null);
    setVisible(false);
    setCompleted(true);
    AsyncStorage.setItem(STORAGE_KEY, 'true');
    setStepIndex(0);
  }, []);

  const resetTour = useCallback(() => {
    setTargetLayout(null);
    AsyncStorage.setItem(STORAGE_KEY, 'false');
    setCompleted(false);
    setStepIndex(0);
    setVisible(true);
  }, []);

  const currentStep = visible ? TOUR_STEPS[stepIndex] ?? null : null;

  return (
    <TourContext.Provider
      value={{
        completed,
        visible,
        tourEnabled,
        setTourEnabled,
        stepIndex,
        currentStep,
        targetLayout,
        setTargetLayout,
        startTour,
        nextStep,
        finishTour,
        skipTour,
        resetTour,
      }}
    >
      {children}
    </TourContext.Provider>
  );
}

export function useTour() {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error('useTour must be used within TourProvider');
  return ctx;
}

/** Call from a screen to register a ref as the spotlight target for a given step */
export function useTourTarget(
  stepId: TourStepId,
  ref: React.RefObject<{ measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null>
) {
  const { visible, currentStep, setTargetLayout } = useTour();
  React.useEffect(() => {
    if (!visible || currentStep?.id !== stepId || !ref?.current) return;
    const t = setTimeout(() => {
      try {
        const node = ref.current;
        if (node && typeof node.measureInWindow === 'function') {
          node.measureInWindow((x, y, width, height) => {
            setTargetLayout({ x, y, width, height });
          });
        } else {
          setTargetLayout(null);
        }
      } catch {
        setTargetLayout(null);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [visible, currentStep?.id, stepId, setTargetLayout, ref]);
}
