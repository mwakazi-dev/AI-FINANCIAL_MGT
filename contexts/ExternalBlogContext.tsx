/**
 * Holds the current list of external (GNews) articles so the detail screen
 * can show full content without passing long params.
 */
import React, { createContext, useContext, useState, useCallback } from 'react';
import type { ExternalArticle } from '@/lib/externalNews';

type ExternalBlogContextType = {
  externalArticles: ExternalArticle[];
  setExternalArticles: (list: ExternalArticle[]) => void;
};

const ExternalBlogContext = createContext<ExternalBlogContextType | undefined>(undefined);

export function ExternalBlogProvider({ children }: { children: React.ReactNode }) {
  const [externalArticles, setExternalArticles] = useState<ExternalArticle[]>([]);
  return (
    <ExternalBlogContext.Provider value={{ externalArticles, setExternalArticles }}>
      {children}
    </ExternalBlogContext.Provider>
  );
}

export function useExternalBlog() {
  const ctx = useContext(ExternalBlogContext);
  if (!ctx) throw new Error('useExternalBlog must be used within ExternalBlogProvider');
  return ctx;
}
