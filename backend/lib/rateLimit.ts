import crypto from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getDb } from "./rag.js";

let rateLimitTableReady = false;

async function ensureRateLimitTable(): Promise<void> {
  if (rateLimitTableReady) return;
  const db = getDb();
  await db.execute(`
    CREATE TABLE IF NOT EXISTS ip_rate_limits (
      bucket_key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    )
  `);
  rateLimitTableReady = true;
}

export function getClientIpHash(req: VercelRequest): string {
  const vercelFwd = req.headers["x-vercel-forwarded-for"];
  const realIp = req.headers["x-real-ip"];
  const fwd = req.headers["x-forwarded-for"];
  const pick = (h: string | string[] | undefined) => (Array.isArray(h) ? h[0] : h || "").split(",")[0].trim();
  const rawIp = pick(vercelFwd) || pick(realIp) || pick(fwd) || req.socket?.remoteAddress || "unknown";
  const salt = (process.env.JWT_SECRET || "granthalaya-ip-salt").trim();
  return crypto.createHash("sha256").update(`${salt}:${rawIp}`).digest("hex").slice(0, 32);
}

export async function enforceRateLimit(
  res: VercelResponse,
  bucketKey: string,
  limit: number,
  windowSec: number
): Promise<boolean> {
  await ensureRateLimitTable();
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  const nextReset = now + windowSec;

  const result = await db.execute({
    sql: `
      INSERT INTO ip_rate_limits (bucket_key, count, reset_at)
      VALUES (?, 1, ?)
      ON CONFLICT(bucket_key) DO UPDATE SET
        count = CASE WHEN ip_rate_limits.reset_at <= ? THEN 1 ELSE ip_rate_limits.count + 1 END,
        reset_at = CASE WHEN ip_rate_limits.reset_at <= ? THEN ? ELSE ip_rate_limits.reset_at END
      RETURNING count, reset_at
    `,
    args: [bucketKey, nextReset, now, now, nextReset],
  });

  const row = result.rows[0];
  const count = Number(row?.count ?? 1);
  const resetAt = Number(row?.reset_at ?? nextReset);

  if (Math.random() < 0.02) {
    await db.execute({ sql: "DELETE FROM ip_rate_limits WHERE reset_at < ?", args: [now] }).catch(() => undefined);
  }

  if (count > limit) {
    const retryAfter = Math.max(1, resetAt - now);
    res.setHeader("Retry-After", String(retryAfter));
    res.status(429).json({
      error: "Too many requests. Please try again later.",
      retryAfterSeconds: retryAfter,
    });
    return false;
  }

  return true;
}
