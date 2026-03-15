/**
 * Holds the current list of external (GNews) articles so the detail screen
 * can show full content without passing long params.
 * Also holds pendingInitialMessage for "Akili, summarize this" to avoid [object Object] from URL params.
 */
import React, { createContext, useContext, useState, useCallback } from 'react';
import type { ExternalArticle } from '@/lib/externalNews';

type ExternalBlogContextType = {
  externalArticles: ExternalArticle[];
  setExternalArticles: (list: ExternalArticle[]) => void;
  pendingInitialMessage: string | null;
  setPendingInitialMessage: (msg: string | null) => void;
  consumePendingInitialMessage: () => string | null;
};

const ExternalBlogContext = createContext<ExternalBlogContextType | undefined>(undefined);

export function ExternalBlogProvider({ children }: { children: React.ReactNode }) {
  const [externalArticles, setExternalArticles] = useState<ExternalArticle[]>([]);
  const [pendingInitialMessage, setPendingInitialMessage] = useState<string | null>(null);

  const consumePendingInitialMessage = useCallback(() => {
    const msg = pendingInitialMessage;
    setPendingInitialMessage(null);
    return msg;
  }, [pendingInitialMessage]);

  return (
    <ExternalBlogContext.Provider value={{
      externalArticles,
      setExternalArticles,
      pendingInitialMessage,
      setPendingInitialMessage,
      consumePendingInitialMessage,
    }}>
      {children}
    </ExternalBlogContext.Provider>
  );
}

export function useExternalBlog() {
  const ctx = useContext(ExternalBlogContext);
  if (!ctx) throw new Error('useExternalBlog must be used within ExternalBlogProvider');
  return ctx;
}
