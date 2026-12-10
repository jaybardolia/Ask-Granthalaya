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
    const result = await db.execute(`
      SELECT category, COUNT(*) AS doc_count
      FROM documents
      GROUP BY category
      ORDER BY category ASC
    `);
    return res.status(200).json({
      categories: result.rows.map((r) => ({
        name: String(r.category),
        docCount: Number(r.doc_count),
      })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load categories";
    return res.status(500).json({ error: message });
  }
}
