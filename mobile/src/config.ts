export const DEFAULT_API_BASE_URL = "https://ask-granthalaya.vercel.app";
export const ASK_TIMEOUT_MS = 45_000;
export const HEALTH_TIMEOUT_MS = 15_000;
export const QUESTION_MIN_LENGTH = 3;
export const QUESTION_MAX_LENGTH = 500;
export const ANSWER_COOLDOWN_MS = 5_000;
export const DAILY_QUESTION_LIMIT = 20;
export const MAX_SAVED_CONVERSATIONS = 100;
export const MAX_HISTORY_TURNS = 6;
export const SNIPPET_PREVIEW_LINES = 4;

export const FONT_SCALE: Record<"small" | "medium" | "large" | "extraLarge", number> = {
  small: 0.92,
  medium: 1,
  large: 1.14,
  extraLarge: 1.3,
};
