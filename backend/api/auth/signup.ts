import crypto from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors } from "../../lib/auth.js";
import { getDb } from "../../lib/rag.js";
import { enforceRateLimit, getClientIpHash } from "../../lib/rateLimit.js";
import { DAILY_LIMIT, ensureUsersTable, hashPassword, normalizeUsername, signSessionToken } from "../../lib/users.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const ipHash = getClientIpHash(req);
    if (!(await enforceRateLimit(res, `signup:${ipHash}`, 3, 24 * 60 * 60))) return;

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

    if (typeof body.username !== "string" || typeof body.password !== "string") {
      return res.status(400).json({ error: "Username and password must be strings." });
    }
    const username = normalizeUsername(body.username);
    const password = body.password;

    if (!username) {
      return res.status(400).json({ error: "Username must be 3–30 characters (letters, numbers, ., _, -)." });
    }
    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: "Password must be between 6 and 128 characters." });
    }

    await ensureUsersTable();
    const db = getDb();
    const existing = await db.execute({
      sql: "SELECT id FROM users WHERE username = ?",
      args: [username],
    });
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: "That username is already taken." });
    }

    const id = crypto.randomUUID();
    const passwordHash = hashPassword(password);
    const createdAt = Math.floor(Date.now() / 1000);

    await db.execute({
      sql: "INSERT INTO users (id, username, password_hash, is_unlimited, daily_count, daily_date, created_at) VALUES (?, ?, ?, 0, 0, '', ?)",
      args: [id, username, passwordHash, createdAt],
    });

    const token = signSessionToken(id, username);
    return res.status(201).json({
      token,
      user: { id, username, isUnlimited: false, dailyRemaining: DAILY_LIMIT },
    });
  } catch {
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
