import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors } from "../../lib/auth.js";
import { getDb } from "../../lib/rag.js";
import { DAILY_LIMIT, ensureUsersTable, getTodayIstDate, normalizeUsername, signSessionToken, verifyPassword } from "../../lib/users.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const username = normalizeUsername(String(body.username || ""));
    const password = String(body.password || "");

    if (!username || !password) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    await ensureUsersTable();
    const db = getDb();
    const resDb = await db.execute({
      sql: "SELECT id, username, password_hash, is_unlimited, daily_count, daily_date FROM users WHERE username = ?",
      args: [username],
    });
    const row = resDb.rows[0];
    if (!row || !verifyPassword(password, String(row.password_hash))) {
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
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to sign in";
    return res.status(500).json({ error: message });
  }
}
