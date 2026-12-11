import { ASK_TIMEOUT_MS, DEFAULT_API_BASE_URL, HEALTH_TIMEOUT_MS, MAX_HISTORY_TURNS } from "./config";
import { formatCategoryLabel, type AuthUser, type CategoryOption, type ChatMessage, type SourceExcerpt } from "./types";

export interface HealthResponse {
  ok: boolean;
  documents?: number;
  chunks?: number;
  chatModel?: string;
  error?: string;
}

export interface AskResponse {
  answer: string;
  sources: SourceExcerpt[];
  model: string;
  dailyRemaining?: number | null;
  isUnlimited?: boolean;
}

export class ApiError extends Error {
  status?: number;
  code?: string;
  retryAfterMs?: number;
  timeout = false;

  constructor(message: string, options?: { status?: number; code?: string; retryAfterMs?: number; timeout?: boolean }) {
    super(message);
    this.name = "ApiError";
    this.status = options?.status;
    this.code = options?.code;
    this.retryAfterMs = options?.retryAfterMs;
    this.timeout = options?.timeout ?? false;
  }
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

function headersFor(pin: string): Record<string, string> {
  return { "Content-Type": "application/json", "x-app-pin": pin.trim() };
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiError("The library took too long to respond. Please try again.", { timeout: true });
    }
    throw new ApiError("You appear to be offline or the library could not be reached.");
  } finally {
    clearTimeout(timer);
  }
}

async function responseJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function objectValue(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export async function checkBackendHealth(baseUrl: string, pin: string): Promise<HealthResponse> {
  const clean = normalizeBaseUrl(baseUrl);
  if (!clean) return { ok: false, error: "Enter the secure backend URL first." };
  try {
    const response = await fetchWithTimeout(`${clean}/api/health`, {
      method: "GET",
      headers: headersFor(pin),
    }, HEALTH_TIMEOUT_MS);
    const data = objectValue(await responseJson(response));
    if (!response.ok) {
      return { ok: false, error: response.status === 401 ? "That PIN was not accepted." : "The library could not be reached." };
    }
    return {
      ok: data?.ok === true,
      documents: typeof data?.documents === "number" ? data.documents : undefined,
      chunks: typeof data?.chunks === "number" ? data.chunks : undefined,
      chatModel: typeof data?.chatModel === "string" ? data.chatModel : undefined,
      error: data?.ok === true ? undefined : "The library is not ready yet.",
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unable to reach the library." };
  }
}

export async function fetchCategories(baseUrl: string, pin: string): Promise<CategoryOption[]> {
  const clean = normalizeBaseUrl(baseUrl);
  if (!clean) throw new ApiError("Backend URL is not configured.");
  const response = await fetchWithTimeout(`${clean}/api/categories`, {
    method: "GET",
    headers: headersFor(pin),
  }, HEALTH_TIMEOUT_MS);
  if (!response.ok) {
    if (response.status === 401) throw new ApiError("That PIN was not accepted.", { status: 401 });
    throw new ApiError("Categories are unavailable right now.", { status: response.status });
  }

  const payload = await responseJson(response);
  const root = objectValue(payload);
  const rawItems = Array.isArray(payload)
    ? payload
    : Array.isArray(root?.categories)
      ? root.categories
      : [];
  const parsed: CategoryOption[] = [];
  for (const item of rawItems) {
    if (typeof item === "string" && item.trim()) {
      parsed.push({ id: item, label: formatCategoryLabel(item) });
      continue;
    }
    const record = objectValue(item);
    if (!record) continue;
    const id = typeof record.id === "string" ? record.id : typeof record.name === "string" ? record.name : "";
    const label = typeof record.label === "string" ? record.label : formatCategoryLabel(id);
    if (id.trim() && label.trim()) parsed.push({ id, label });
  }
  return parsed.filter((item, index) => item.id !== "ALL" && parsed.findIndex((other) => other.id === item.id) === index);
}

function retryAfterMilliseconds(response: Response): number | undefined {
  const value = response.headers.get("Retry-After");
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

function authHeadersFor(token: string): Record<string, string> {
  return { "Content-Type": "application/json", Authorization: `Bearer ${token.trim()}` };
}

export async function signupUser(username: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const response = await fetchWithTimeout(`${DEFAULT_API_BASE_URL}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  }, HEALTH_TIMEOUT_MS);
  const data = objectValue(await responseJson(response));
  if (!response.ok || typeof data?.token !== "string" || !objectValue(data?.user)) {
    throw new ApiError(typeof data?.error === "string" ? data.error : "Could not create account.", { status: response.status });
  }
  return { token: data.token, user: data.user as unknown as AuthUser };
}

export async function loginUser(username: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const response = await fetchWithTimeout(`${DEFAULT_API_BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  }, HEALTH_TIMEOUT_MS);
  const data = objectValue(await responseJson(response));
  if (!response.ok || typeof data?.token !== "string" || !objectValue(data?.user)) {
    throw new ApiError(typeof data?.error === "string" ? data.error : "Invalid username or password.", { status: response.status });
  }
  return { token: data.token, user: data.user as unknown as AuthUser };
}

export async function fetchMe(token: string): Promise<AuthUser> {
  const response = await fetchWithTimeout(`${DEFAULT_API_BASE_URL}/api/auth/me`, {
    method: "GET",
    headers: authHeadersFor(token),
  }, HEALTH_TIMEOUT_MS);
  const data = objectValue(await responseJson(response));
  if (!response.ok || !objectValue(data?.user)) {
    throw new ApiError(typeof data?.error === "string" ? data.error : "Session expired.", { status: response.status });
  }
  return data!.user as unknown as AuthUser;
}

export async function redeemAccessCode(token: string, code: string): Promise<boolean> {
  const response = await fetchWithTimeout(`${DEFAULT_API_BASE_URL}/api/auth/redeem`, {
    method: "POST",
    headers: authHeadersFor(token),
    body: JSON.stringify({ code }),
  }, HEALTH_TIMEOUT_MS);
  const data = objectValue(await responseJson(response));
  if (!response.ok) {
    throw new ApiError(typeof data?.error === "string" ? data.error : "Invalid access code.", { status: response.status });
  }
  return data?.isUnlimited === true;
}

export async function askBackend(
  token: string,
  question: string,
  category: string,
  history: ChatMessage[]
): Promise<AskResponse> {
  const prior = history
    .filter((message) => message.includeInHistory !== false && message.kind !== "notice")
    .slice(-(MAX_HISTORY_TURNS * 2))
    .map((message) => ({ role: message.role, content: message.content }));
  const response = await fetchWithTimeout(`${DEFAULT_API_BASE_URL}/api/ask`, {
    method: "POST",
    headers: authHeadersFor(token),
    body: JSON.stringify({
      question,
      category: category === "ALL" ? undefined : category,
      history: prior,
    }),
  }, ASK_TIMEOUT_MS);

  const data = objectValue(await responseJson(response));
  if (!response.ok) {
    if (response.status === 401) throw new ApiError("Your session expired. Please sign in again.", { status: 401 });
    if (response.status === 429) {
      const code = typeof data?.code === "string" ? data.code : undefined;
      const msg = typeof data?.error === "string" ? data.error : "That is a lot of questions for now. Please try again in a little while.";
      throw new ApiError(msg, {
        status: 429,
        code,
        retryAfterMs: retryAfterMilliseconds(response),
      });
    }
    throw new ApiError("The library could not complete that request. Please try again.", { status: response.status });
  }
  if (typeof data?.answer !== "string" || !data.answer.trim() || !Array.isArray(data.sources)) {
    throw new ApiError("The library returned an incomplete answer. Please try again.");
  }
  return {
    answer: data.answer.trim(),
    sources: data.sources as SourceExcerpt[],
    model: typeof data.model === "string" ? data.model : "",
    dailyRemaining: typeof data.dailyRemaining === "number" ? data.dailyRemaining : data.dailyRemaining === null ? null : undefined,
    isUnlimited: typeof data.isUnlimited === "boolean" ? data.isUnlimited : undefined,
  };
}
