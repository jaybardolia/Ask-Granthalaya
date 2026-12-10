import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AppSettings, ConversationThread } from "./types";

const SETTINGS_KEY = "ask_granthalaya_settings_v1";
const THREADS_KEY = "ask_granthalaya_threads_v1";

export const DEFAULT_SETTINGS: AppSettings = {
  apiBaseUrl: "",
  accessPin: "",
  selectedCategory: "ALL",
};

export async function loadSettings(): Promise<AppSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export async function loadThreads(): Promise<ConversationThread[]> {
  try {
    const raw = await AsyncStorage.getItem(THREADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveThreads(threads: ConversationThread[]): Promise<void> {
  await AsyncStorage.setItem(THREADS_KEY, JSON.stringify(threads.slice(0, 40)));
}
