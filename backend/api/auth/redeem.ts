import crypto from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors, authenticateRequest } from "../../lib/auth.js";
import { getDb } from "../../lib/rag.js";
import { enforceRateLimit } from "../../lib/rateLimit.js";
import { ensureUsersTable } from "../../lib/users.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const auth = authenticateRequest(req, res);
  if (!auth) return;
  if (auth.type !== "user") {
    return res.status(401).json({ error: "User session required." });
  }

  try {
    if (!(await enforceRateLimit(res, `redeem:${auth.userId}`, 5, 24 * 60 * 60))) return;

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

    if (typeof body.code !== "string") {
      return res.status(400).json({ error: "Access code must be a string." });
    }
    const code = body.code.trim();
    const expected = (process.env.UNLIMITED_ACCESS_CODE || "").trim();

    if (!expected || !code) {
      return res.status(400).json({ error: "Invalid access code." });
    }

    const a = Buffer.from(code, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(400).json({ error: "Invalid access code." });
    }

    await ensureUsersTable();
    const db = getDb();
    const upd = await db.execute({
      sql: "UPDATE users SET is_unlimited = 1 WHERE id = ?",
      args: [auth.userId],
    });
    if ((upd.rowsAffected ?? 0) === 0) {
      return res.status(401).json({ error: "User account not found." });
    }

    return res.status(200).json({ ok: true, isUnlimited: true });
  } catch {
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
