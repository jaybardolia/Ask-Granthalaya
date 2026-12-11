import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { DEFAULT_API_BASE_URL, MAX_SAVED_CONVERSATIONS } from "./config";
import type { AppSettings, ConversationThread, SavedAnswer } from "./types";

const SETTINGS_KEY = "ask_granthalaya_settings_v2";
const LEGACY_SETTINGS_KEY = "ask_granthalaya_settings_v1";
const PIN_FALLBACK_KEY = "ask_granthalaya_pin_fallback_v1";
const THREADS_KEY = "ask_granthalaya_threads_v1";
const SAVED_KEY = "ask_granthalaya_saved_v1";
const DAILY_KEY = "ask_granthalaya_daily_count_v1";

export const DEFAULT_SETTINGS: AppSettings = {
  apiBaseUrl: DEFAULT_API_BASE_URL,
  accessPin: "",
  selectedCategory: "ALL",
  theme: "system",
  fontSize: "medium",
  readingFont: "sans",
};

async function readPin(): Promise<string> {
  try {
    const pin = await SecureStore.getItemAsync("ask_granthalaya_app_pin");
    if (pin) return pin;
  } catch {
    // SecureStore is unavailable on some platforms; use the local fallback below.
  }
  try {
    return (await AsyncStorage.getItem(PIN_FALLBACK_KEY)) ?? "";
  } catch {
    return "";
  }
}

export async function storePin(pin: string): Promise<void> {
  try {
    await SecureStore.setItemAsync("ask_granthalaya_app_pin", pin);
    await AsyncStorage.removeItem(PIN_FALLBACK_KEY).catch(() => undefined);
    return;
  } catch {
    await AsyncStorage.setItem(PIN_FALLBACK_KEY, pin);
  }
}

export async function removePin(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync("ask_granthalaya_app_pin").catch(() => undefined),
    AsyncStorage.removeItem(PIN_FALLBACK_KEY).catch(() => undefined),
  ]);
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const [raw, legacyRaw, pin] = await Promise.all([
      AsyncStorage.getItem(SETTINGS_KEY),
      AsyncStorage.getItem(LEGACY_SETTINGS_KEY),
      readPin(),
    ]);
    const source = raw ?? legacyRaw;
    const parsed: Partial<AppSettings> & { accessPin?: string } = source ? JSON.parse(source) : {};
    const legacyPin = pin || parsed.accessPin || "";
    if (!pin && legacyPin) await storePin(legacyPin).catch(() => undefined);
    const settings: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      accessPin: legacyPin,
    };
    await saveSettings(settings);
    if (legacyRaw) await AsyncStorage.removeItem(LEGACY_SETTINGS_KEY).catch(() => undefined);
    return settings;
  } catch {
    return { ...DEFAULT_SETTINGS, accessPin: await readPin() };
  }
}

export async function saveSettings(settings: AppSettings): Promise<boolean> {
  try {
    const { accessPin, ...safeSettings } = settings;
    await Promise.all([
      AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(safeSettings)),
      storePin(accessPin),
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function loadThreads(): Promise<ConversationThread[]> {
  try {
    const raw = await AsyncStorage.getItem(THREADS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as ConversationThread[]).slice(0, MAX_SAVED_CONVERSATIONS) : [];
  } catch {
    return [];
  }
}

export async function saveThreads(threads: ConversationThread[]): Promise<boolean> {
  try {
    await AsyncStorage.setItem(THREADS_KEY, JSON.stringify(threads.slice(0, MAX_SAVED_CONVERSATIONS)));
    return true;
  } catch {
    return false;
  }
}

export async function loadSavedAnswers(): Promise<SavedAnswer[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as SavedAnswer[]) : [];
  } catch {
    return [];
  }
}

export async function saveSavedAnswers(items: SavedAnswer[]): Promise<boolean> {
  try {
    await AsyncStorage.setItem(SAVED_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export async function getDailyQuestionCount(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(DAILY_KEY);
    if (!raw) return 0;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return 0;
    const record = parsed as { day?: unknown; count?: unknown };
    if (record.day !== localDateKey(new Date())) return 0;
    return typeof record.count === "number" ? record.count : 0;
  } catch {
    return 0;
  }
}

export async function incrementDailyQuestionCount(): Promise<void> {
  try {
    const count = await getDailyQuestionCount();
    await AsyncStorage.setItem(DAILY_KEY, JSON.stringify({ day: localDateKey(new Date()), count: count + 1 }));
  } catch {
    // A local courtesy limit must never crash the reading experience.
  }
}

export async function clearThreads(): Promise<boolean> {
  try {
    await AsyncStorage.removeItem(THREADS_KEY);
    return true;
  } catch {
    return false;
  }
}

export async function clearSavedAnswers(): Promise<boolean> {
  try {
    await AsyncStorage.removeItem(SAVED_KEY);
    return true;
  } catch {
    return false;
  }
}

const AUTH_TOKEN_KEY = "ask_granthalaya_auth_token_v1";
const AUTH_USER_KEY = "ask_granthalaya_auth_user_v1";

export async function loadAuth(): Promise<{ token: string; user: import("./types").AuthUser } | null> {
  let token = "";
  try {
    token = (await SecureStore.getItemAsync(AUTH_TOKEN_KEY)) ?? "";
  } catch {
    token = (await AsyncStorage.getItem(AUTH_TOKEN_KEY).catch(() => "")) ?? "";
  }
  if (!token) return null;
  try {
    const rawUser = await AsyncStorage.getItem(AUTH_USER_KEY);
    if (!rawUser) return null;
    const user = JSON.parse(rawUser) as import("./types").AuthUser;
    if (!user?.id || !user?.username) return null;
    return { token, user };
  } catch {
    return null;
  }
}

export async function saveAuth(token: string, user: import("./types").AuthUser): Promise<void> {
  try {
    await SecureStore.setItemAsync(AUTH_TOKEN_KEY, token);
  } catch {
    await AsyncStorage.setItem(AUTH_TOKEN_KEY, token);
  }
  await AsyncStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
}

export async function clearAuth(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(AUTH_TOKEN_KEY).catch(() => undefined),
    AsyncStorage.removeItem(AUTH_TOKEN_KEY).catch(() => undefined),
    AsyncStorage.removeItem(AUTH_USER_KEY).catch(() => undefined),
  ]);
}

export async function loadUserThreads(userId: string): Promise<ConversationThread[]> {
  try {
    const raw = await AsyncStorage.getItem(`ask_granthalaya_threads_${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveUserThreads(userId: string, threads: ConversationThread[]): Promise<void> {
  await AsyncStorage.setItem(`ask_granthalaya_threads_${userId}`, JSON.stringify(threads.slice(0, MAX_SAVED_CONVERSATIONS)));
}

export async function clearUserThreads(userId: string): Promise<void> {
  await AsyncStorage.removeItem(`ask_granthalaya_threads_${userId}`);
}

export async function loadUserSavedAnswers(userId: string): Promise<SavedAnswer[]> {
  try {
    const raw = await AsyncStorage.getItem(`ask_granthalaya_saved_${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveUserSavedAnswers(userId: string, saved: SavedAnswer[]): Promise<void> {
  await AsyncStorage.setItem(`ask_granthalaya_saved_${userId}`, JSON.stringify(saved));
}

export async function clearUserSavedAnswers(userId: string): Promise<void> {
  await AsyncStorage.removeItem(`ask_granthalaya_saved_${userId}`);
}
