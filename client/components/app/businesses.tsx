"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { companiesApi } from "@/lib/api";
import type { CompanySummary } from "@/lib/api";

type BusinessesState = {
  /** null until the first load finishes. */
  businesses: CompanySummary[] | null;
  /** Loads the list again, e.g. after creating a business. */
  reload: () => Promise<void>;
};

const BusinessesContext = createContext<BusinessesState>({
  businesses: null,
  reload: async () => undefined,
});

export function BusinessesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [businesses, setBusinesses] = useState<CompanySummary[] | null>(null);

  const reload = useCallback(async () => {
    setBusinesses(await companiesApi.list());
  }, []);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) => {
      companiesApi.list().then(
        (result) => {
          if (active) setBusinesses(result);
        },
        () => {
          if (!active) return;
          const delay = Math.min(30_000, 1000 * 2 ** attempt);
          timer = setTimeout(() => load(attempt + 1), delay);
        },
      );
    };
    load(0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  return (
    <BusinessesContext.Provider value={{ businesses, reload }}>
      {children}
    </BusinessesContext.Provider>
  );
}

export function useBusinesses(): BusinessesState {
  return useContext(BusinessesContext);
}
