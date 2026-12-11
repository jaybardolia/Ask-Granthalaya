import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors, requirePin } from "../lib/auth.js";
import { getDb } from "../lib/rag.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!requirePin(req, res)) return;

  try {
    const db = getDb();
    const docRes = await db.execute("SELECT COUNT(*) AS cnt FROM documents");
    const chunkRes = await db.execute("SELECT COUNT(*) AS cnt FROM chunks");
    return res.status(200).json({
      ok: true,
      documents: Number(docRes.rows[0]?.cnt ?? 0),
      chunks: Number(chunkRes.rows[0]?.cnt ?? 0),
      chatModel: process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Health check failed";
    return res.status(500).json({ ok: false, error: message });
  }
}
