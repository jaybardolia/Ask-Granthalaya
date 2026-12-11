import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors, authenticateRequest } from "../lib/auth.js";
import { askGranthalaya, type ChatTurn } from "../lib/rag.js";
import { enforceRateLimit, getClientIpHash } from "../lib/rateLimit.js";
import { refundDailyQuota, reserveDailyQuota } from "../lib/users.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const auth = authenticateRequest(req, res);
  if (!auth) return;

  try {
    const ipHash = getClientIpHash(req);
    if (!(await enforceRateLimit(res, `ask:${ipHash}`, 15, 60))) return;

    let body: Record<string, unknown>;
    try {
      const parsed = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return res.status(400).json({ error: "Invalid request body." });
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return res.status(400).json({ error: "Invalid request body." });
    }

    if (typeof body.question !== "string") {
      return res.status(400).json({ error: "Question must be a string." });
    }
    const question = body.question.trim();
    const category = body.category ? String(body.category).trim() : undefined;
    const rawHistory: ChatTurn[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (m: unknown): m is ChatTurn =>
              typeof m === "object" &&
              m !== null &&
              ((m as ChatTurn).role === "user" || (m as ChatTurn).role === "assistant") &&
              typeof (m as ChatTurn).content === "string"
          )
          .slice(-6)
          .map((m) => ({ role: m.role, content: m.content.slice(0, 1000) }))
      : [];

    let totalHistChars = 0;
    const history: ChatTurn[] = [];
    for (let i = rawHistory.length - 1; i >= 0; i--) {
      if (totalHistChars + rawHistory[i].content.length > 4000) break;
      totalHistChars += rawHistory[i].content.length;
      history.unshift(rawHistory[i]);
    }

    if (!question) {
      return res.status(400).json({ error: "Question cannot be empty." });
    }
    if (question.length > 2000) {
      return res.status(400).json({ error: "Question is too long (max 2000 chars)." });
    }

    let dailyRemaining: number | null = null;
    let isUnlimited = true;
    let reserved = false;

    if (auth.type === "user") {
      const reservation = await reserveDailyQuota(auth.userId);
      if (!reservation.exists) {
        return res.status(401).json({ error: "User account not found." });
      }
      if (!reservation.allowed) {
        return res.status(429).json({
          error: "Daily limit of 30 messages reached. Enter an access code in Settings to unlock unlimited access.",
          code: "DAILY_LIMIT_REACHED",
          dailyRemaining: 0,
        });
      }
      dailyRemaining = reservation.remaining;
      isUnlimited = reservation.unlimited;
      reserved = !reservation.unlimited;
    }

    try {
      const result = await askGranthalaya(question, category, history);
      return res.status(200).json({ ...result, dailyRemaining, isUnlimited });
    } catch (err) {
      if (reserved && auth.type === "user") {
        await refundDailyQuota(auth.userId).catch(() => undefined);
      }
      const message = err instanceof Error ? err.message : "";
      if (message.includes("429") || message.toLowerCase().includes("quota")) {
        return res.status(429).json({ error: "The library is busy right now. Please try again in a moment." });
      }
      return res.status(500).json({ error: "Something went wrong. Please try again." });
    }
  } catch {
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
