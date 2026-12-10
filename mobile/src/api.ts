import type { ChatMessage, SourceExcerpt } from "./types";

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
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 35000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function checkBackendHealth(baseUrl: string): Promise<HealthResponse> {
  const clean = normalizeBaseUrl(baseUrl);
  if (!clean) {
    return { ok: false, error: "Please enter your Vercel backend URL first." };
  }
  try {
    const resp = await fetchWithTimeout(`${clean}/api/health`, { method: "GET" }, 15000);
    const data = await resp.json();
    if (!resp.ok) {
      return { ok: false, error: data.error || `HTTP ${resp.status}` };
    }
    return data as HealthResponse;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Unable to reach backend.",
    };
  }
}

export async function askBackend(
  baseUrl: string,
  pin: string,
  question: string,
  category: string,
  history: ChatMessage[]
): Promise<AskResponse> {
  const clean = normalizeBaseUrl(baseUrl);
  if (!clean) {
    throw new Error("Backend URL is not configured. Tap Settings (top-right) to add your Vercel URL.");
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (pin.trim()) {
    headers["x-app-pin"] = pin.trim();
  }

  const recentHistory = history.slice(-6).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const resp = await fetchWithTimeout(
    `${clean}/api/ask`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        question,
        category: category === "ALL" ? undefined : category,
        history: recentHistory,
      }),
    },
    40000
  );

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    if (resp.status === 401) {
      throw new Error("Access PIN is incorrect or missing. Update it in Settings.");
    }
    if (resp.status === 429) {
      throw new Error("Gemini free-tier rate limit reached for a moment. Please wait ~30 seconds and try again.");
    }
    throw new Error(data.error || `Server error (${resp.status})`);
  }

  return data as AskResponse;
}
