import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors, authenticateRequest } from "../lib/auth.js";
import { askGranthalaya, type ChatTurn } from "../lib/rag.js";
import { checkAndIncrementUsage, checkUserUsage } from "../lib/users.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const auth = authenticateRequest(req, res);
  if (!auth) return;

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const question = String(body.question || "").trim();
    const category = body.category ? String(body.category).trim() : undefined;
    const history: ChatTurn[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (m: unknown): m is ChatTurn =>
              typeof m === "object" &&
              m !== null &&
              ((m as ChatTurn).role === "user" || (m as ChatTurn).role === "assistant") &&
              typeof (m as ChatTurn).content === "string"
          )
          .slice(-6)
      : [];

    if (!question) {
      return res.status(400).json({ error: "Question cannot be empty." });
    }
    if (question.length > 2000) {
      return res.status(400).json({ error: "Question is too long (max 2000 chars)." });
    }

    if (auth.type === "user") {
      const preCheck = await checkUserUsage(auth.userId);
      if (!preCheck.allowed) {
        return res.status(429).json({
          error: "Daily limit of 30 messages reached. Enter an access code in Settings to unlock unlimited access.",
          code: "DAILY_LIMIT_REACHED",
          dailyRemaining: 0,
        });
      }
    }

    const result = await askGranthalaya(question, category, history);

    let dailyRemaining: number | null = null;
    let isUnlimited = true;
    if (auth.type === "user") {
      const usage = await checkAndIncrementUsage(auth.userId);
      dailyRemaining = usage.remaining;
      isUnlimited = usage.unlimited;
    }

    return res.status(200).json({ ...result, dailyRemaining, isUnlimited });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to answer question";
    const status = message.includes("429") || message.toLowerCase().includes("quota") ? 429 : 500;
    return res.status(status).json({ error: message });
  }
}
