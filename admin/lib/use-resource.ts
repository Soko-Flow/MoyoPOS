"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type State<T> = { key: string; data?: T; error?: unknown };

/**
 * Loads data for `key` (null = don't load yet). Keeps the last data while the
 * next key loads, so lists don't flash when paging. `reload()` loads again.
 */
export function useResource<T>(key: string | null, load: () => Promise<T>) {
  const [state, setState] = useState<State<T>>({ key: "" });
  const [nonce, setNonce] = useState(0);
  const loadRef = useRef(load);

  useEffect(() => {
    loadRef.current = load;
  });

  const fullKey = key === null ? null : `${key}#${nonce}`;

  useEffect(() => {
    if (fullKey === null) return;
    let active = true;
    loadRef.current().then(
      (data) => {
        if (active) setState({ key: fullKey, data });
      },
      (error: unknown) => {
        if (active)
          setState((previous) => ({ key: fullKey, data: previous.data, error }));
      },
    );
    return () => {
      active = false;
    };
  }, [fullKey]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const loading = fullKey !== null && state.key !== fullKey;

  return {
    data: state.data,
    error: loading ? undefined : state.error,
    loading,
    reload,
  };
}
