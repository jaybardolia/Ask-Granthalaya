import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors, requirePin } from "../lib/auth.js";
import { askGranthalaya, type ChatTurn } from "../lib/rag.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!requirePin(req, res)) return;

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

    const result = await askGranthalaya(question, category, history);
    return res.status(200).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to answer question";
    const status = message.includes("429") || message.toLowerCase().includes("quota") ? 429 : 500;
    return res.status(status).json({ error: message });
  }
}
