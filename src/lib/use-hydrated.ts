"use client";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * False during SSR and before hydration, true afterwards. Used to keep JS-driven submit
 * buttons disabled until their handlers are attached, so a pre-hydration click never falls
 * back to a native form submission (which would reload the page or leak field values into the URL).
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
