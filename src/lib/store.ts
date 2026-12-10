// On-device state: allergy profile, history, compare tray, flags. localStorage with an in-memory
// fallback (private mode). Nothing here ever leaves the device.
import { useEffect, useRef, useState } from "preact/hooks";
import { clearOffCache } from "./cache";
import type { AllergenId, OffProduct, UserProfile } from "../types";

const K = {
  profile: "manna.profile.v1",
  history: "manna.history.v1",
  compare: "manna.compare.v1",
  setup: "manna.setupDone.v1",
  installDismissed: "manna.installBanner.dismissed.v1",
  scanned: "manna.firstScan.v1",
} as const;

export const MAX_HISTORY = 60;
export const MAX_COMPARE = 4;

/** What History keeps of a product: enough to show a row and recompute the verdict. */
export interface HistoryEntry {
  code: string;
  name: string;
  brand?: string;
  image?: string;
  at: number;
  allergens_tags?: string[];
  traces_tags?: string[];
  hasIngredients: boolean;
}

export interface AppState {
  profile: UserProfile;
  history: HistoryEntry[];
  compare: string[];
  setupDone: boolean;
  setupOpen: boolean;
  installDismissed: boolean;
  firstScanDone: boolean;
}

let storageOk = true;
const mem = new Map<string, string>();

function read(key: string): string | null {
  try {
    const v = localStorage.getItem(key);
    return v ?? mem.get(key) ?? null;
  } catch {
    storageOk = false;
    return mem.get(key) ?? null;
  }
}
function write(key: string, value: string): void {
  mem.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    storageOk = false;
  }
}
function parse<T>(key: string, fallback: T): T {
  const raw = read(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function load(): AppState {
  const profile = parse<UserProfile>(K.profile, { allergens: [] });
  const history = parse<HistoryEntry[]>(K.history, []);
  const compare = parse<string[]>(K.compare, []);
  return {
    profile: { ...profile, allergens: Array.isArray(profile.allergens) ? profile.allergens : [] },
    history: Array.isArray(history) ? history : [],
    compare: Array.isArray(compare) ? compare.slice(0, MAX_COMPARE) : [],
    setupDone: read(K.setup) !== null,
    setupOpen: false,
    installDismissed: read(K.installDismissed) !== null,
    firstScanDone: read(K.scanned) !== null,
  };
}

let state: AppState = load();
const listeners = new Set<() => void>();
const set = (patch: Partial<AppState>) => {
  state = { ...state, ...patch };
  for (const l of [...listeners]) l();
};

export const getState = () => state;
export const isStorageAvailable = () => {
  try {
    localStorage.setItem("manna.probe", "1");
    localStorage.removeItem("manna.probe");
    return storageOk;
  } catch {
    return false;
  }
};

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Re-render when the store changes. */
export function useStore(): AppState {
  const [, bump] = useState(0);
  const seen = useRef(state);
  seen.current = state;
  useEffect(() => {
    const unsub = subscribe(() => bump((n) => n + 1));
    // The store may have changed between render and subscribe (e.g. a sibling's effect ran first).
    if (seen.current !== state) bump((n) => n + 1);
    return unsub;
  }, []);
  return state;
}

// ---- Profile ---------------------------------------------------------------
export function setProfile(profile: UserProfile): void {
  write(K.profile, JSON.stringify(profile));
  set({ profile });
}
export function toggleAllergen(id: AllergenId): void {
  const has = state.profile.allergens.includes(id);
  const allergens = has ? state.profile.allergens.filter((a) => a !== id) : [...state.profile.allergens, id];
  setProfile({ ...state.profile, allergens });
}
export function setDiet(key: "vegan" | "vegetarian", value: boolean): void {
  setProfile({ ...state.profile, [key]: value });
}
export function markSetupDone(): void {
  write(K.setup, String(Date.now()));
  set({ setupDone: true, setupOpen: false });
}
export function setSetupOpen(open: boolean): void {
  set({ setupOpen: open });
}

// ---- History ---------------------------------------------------------------
export function entryFromProduct(p: OffProduct, at = Date.now()): HistoryEntry {
  return {
    code: p.code,
    name: p.product_name?.trim() || "",
    brand: p.brands?.split(",")[0]?.trim() || undefined,
    image: p.image_front_small_url,
    at,
    allergens_tags: p.allergens_tags,
    traces_tags: p.traces_tags,
    hasIngredients: !!p.ingredients_text?.trim(),
  };
}
/** A minimal product the allergy checker can run on. */
export function productFromEntry(e: HistoryEntry): OffProduct {
  return {
    code: e.code,
    allergens_tags: e.allergens_tags,
    traces_tags: e.traces_tags,
    ingredients_text: e.hasIngredients ? "…" : undefined,
  };
}
export function addHistory(p: OffProduct): void {
  const history = [entryFromProduct(p), ...state.history.filter((h) => h.code !== p.code)].slice(0, MAX_HISTORY);
  write(K.history, JSON.stringify(history));
  set({ history });
}
/** Wipe the IndexedDB product cache and the service-worker OFF caches. Never throws. */
export async function clearDeviceCaches(): Promise<void> {
  try {
    await clearOffCache();
  } catch {
    /* best-effort */
  }
  try {
    if (typeof self !== "undefined" && "caches" in self) {
      await Promise.all(["off-products", "off-images", "off-search"].map((n) => self.caches.delete(n).catch(() => false)));
    }
  } catch {
    /* best-effort */
  }
}

export function clearHistory(): void {
  write(K.history, "[]");
  set({ history: [] });
  void clearDeviceCaches();
}

// ---- Compare ---------------------------------------------------------------
function setCompare(compare: string[]): void {
  write(K.compare, JSON.stringify(compare));
  set({ compare });
}
export const inCompare = (code: string) => state.compare.includes(code);
export function addCompare(code: string): boolean {
  if (state.compare.includes(code)) return true;
  if (state.compare.length >= MAX_COMPARE) return false;
  setCompare([...state.compare, code]);
  return true;
}
export function removeCompare(code: string): void {
  setCompare(state.compare.filter((c) => c !== code));
}
export function toggleCompare(code: string): boolean {
  if (inCompare(code)) {
    removeCompare(code);
    return true;
  }
  return addCompare(code);
}

// ---- Flags -----------------------------------------------------------------
export function markFirstScan(): void {
  if (state.firstScanDone) return;
  write(K.scanned, String(Date.now()));
  set({ firstScanDone: true });
}
export function dismissInstall(): void {
  write(K.installDismissed, String(Date.now()));
  set({ installDismissed: true });
}

export function resetAll(): void {
  for (const k of Object.values(K)) {
    mem.delete(k);
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  }
  state = { ...load(), setupDone: true };
  write(K.setup, String(Date.now()));
  set({});
  void clearDeviceCaches();
}

/** Test seam: reload from storage. */
export function __reloadStore(): void {
  mem.clear();
  state = load();
  for (const l of [...listeners]) l();
}
