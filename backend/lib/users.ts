import crypto from "node:crypto";
import { getDb } from "./rag.js";

export const DAILY_LIMIT = 30;
const TOKEN_TTL_SEC = 30 * 24 * 60 * 60;

let usersTableReady = false;

export async function ensureUsersTable(): Promise<void> {
  if (usersTableReady) return;
  const db = getDb();
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      is_unlimited INTEGER NOT NULL DEFAULT 0,
      daily_count INTEGER NOT NULL DEFAULT 0,
      daily_date TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    )
  `);
  usersTableReady = true;
}

export function normalizeUsername(raw: string): string | null {
  const clean = raw.trim().toLowerCase();
  if (clean.length < 3 || clean.length > 30) return null;
  if (!/^[a-z0-9._-]+$/.test(clean)) return null;
  return clean;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function getJwtSecret(): string {
  const secret = (process.env.JWT_SECRET || "").trim();
  if (secret.length < 16) {
    throw new Error("JWT_SECRET must be configured (min 16 characters).");
  }
  return secret;
}

export interface SessionPayload {
  sub: string;
  username: string;
  exp: number;
}

export function signSessionToken(userId: string, username: string): string {
  const payload: SessionPayload = {
    sub: userId,
    username,
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SEC,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getJwtSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac("sha256", getJwtSecret()).update(body).digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (!payload.sub || !payload.username || typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function getTodayIstDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export interface UsageCheckResult {
  exists: boolean;
  allowed: boolean;
  unlimited: boolean;
  remaining: number | null;
}

export async function checkUserUsage(userId: string): Promise<UsageCheckResult> {
  await ensureUsersTable();
  const db = getDb();
  const res = await db.execute({
    sql: "SELECT is_unlimited, daily_count, daily_date FROM users WHERE id = ?",
    args: [userId],
  });
  const row = res.rows[0];
  if (!row) return { exists: false, allowed: false, unlimited: false, remaining: 0 };
  if (Number(row.is_unlimited) === 1) {
    return { exists: true, allowed: true, unlimited: true, remaining: null };
  }
  const today = getTodayIstDate();
  const count = String(row.daily_date) === today ? Number(row.daily_count) : 0;
  if (count >= DAILY_LIMIT) {
    return { exists: true, allowed: false, unlimited: false, remaining: 0 };
  }
  return { exists: true, allowed: true, unlimited: false, remaining: DAILY_LIMIT - count };
}

export async function reserveDailyQuota(userId: string): Promise<UsageCheckResult> {
  await ensureUsersTable();
  const db = getDb();
  const today = getTodayIstDate();
  const res = await db.execute({
    sql: `
      UPDATE users
      SET daily_count = CASE WHEN daily_date = ? THEN daily_count + 1 ELSE 1 END,
          daily_date = ?
      WHERE id = ? AND (is_unlimited = 1 OR daily_date != ? OR daily_count < ?)
      RETURNING is_unlimited, daily_count
    `,
    args: [today, today, userId, today, DAILY_LIMIT],
  });
  const row = res.rows[0];
  if (!row) {
    const check = await db.execute({ sql: "SELECT id FROM users WHERE id = ?", args: [userId] });
    if (check.rows.length === 0) {
      return { exists: false, allowed: false, unlimited: false, remaining: 0 };
    }
    return { exists: true, allowed: false, unlimited: false, remaining: 0 };
  }
  const unlimited = Number(row.is_unlimited) === 1;
  const count = Number(row.daily_count);
  return {
    exists: true,
    allowed: true,
    unlimited,
    remaining: unlimited ? null : Math.max(0, DAILY_LIMIT - count),
  };
}

export async function refundDailyQuota(userId: string): Promise<void> {
  await ensureUsersTable();
  const db = getDb();
  const today = getTodayIstDate();
  await db.execute({
    sql: `
      UPDATE users
      SET daily_count = CASE WHEN daily_count > 0 THEN daily_count - 1 ELSE 0 END
      WHERE id = ? AND is_unlimited = 0 AND daily_date = ?
    `,
    args: [userId, today],
  });
}
