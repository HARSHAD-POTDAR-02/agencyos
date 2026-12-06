"use client";

import { useEffect, useRef } from "react";

/**
 * Lightweight visibility-aware live refresh hook.
 * Polls `onRefresh` at `intervalMs` while the tab is visible and refreshes
 * immediately when the user returns to the tab.
 */
export function useLiveRefresh(
  onRefresh: () => void | Promise<void>,
  intervalMs = 120000,
  enabled = true
) {
  const callbackRef = useRef(onRefresh);
  callbackRef.current = onRefresh;

  useEffect(() => {
    if (!enabled) return;

    const tick = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void callbackRef.current();
      }
    };

    const id = window.setInterval(tick, intervalMs);
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void callbackRef.current();
      }
    };

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [intervalMs, enabled]);
}
