import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors } from "../../lib/auth.js";
import { getDb } from "../../lib/rag.js";
import { enforceRateLimit, getClientIpHash } from "../../lib/rateLimit.js";
import { DAILY_LIMIT, ensureUsersTable, getTodayIstDate, normalizeUsername, signSessionToken, verifyPassword } from "../../lib/users.js";

const DUMMY_HASH = "00000000000000000000000000000000:" + "0".repeat(128);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const ipHash = getClientIpHash(req);
    if (!(await enforceRateLimit(res, `login:${ipHash}`, 10, 15 * 60))) return;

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

    if (!username || !password) {
      return res.status(401).json({ error: "Invalid username or password." });
    }
    if (password.length > 128) {
      return res.status(400).json({ error: "Password must be 128 characters or fewer." });
    }

    await ensureUsersTable();
    const db = getDb();
    const resDb = await db.execute({
      sql: "SELECT id, username, password_hash, is_unlimited, daily_count, daily_date FROM users WHERE username = ?",
      args: [username],
    });
    const row = resDb.rows[0];
    if (!row) {
      verifyPassword(password, DUMMY_HASH);
      return res.status(401).json({ error: "Invalid username or password." });
    }
    if (!verifyPassword(password, String(row.password_hash))) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    const id = String(row.id);
    const uname = String(row.username);
    const isUnlimited = Number(row.is_unlimited) === 1;
    const today = getTodayIstDate();
    const count = String(row.daily_date) === today ? Number(row.daily_count) : 0;
    const dailyRemaining = isUnlimited ? null : Math.max(0, DAILY_LIMIT - count);

    const token = signSessionToken(id, uname);
    return res.status(200).json({
      token,
      user: { id, username: uname, isUnlimited, dailyRemaining },
    });
  } catch {
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
