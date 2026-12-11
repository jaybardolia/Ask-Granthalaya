import crypto from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifySessionToken } from "./users.js";

export type AuthContext =
  | { type: "user"; userId: string; username: string }
  | { type: "admin" };

export function applyCors(res: VercelResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-app-pin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function authenticateRequest(req: VercelRequest, res: VercelResponse): AuthContext | null {
  const authHeader = req.headers["authorization"];
  const bearer = (Array.isArray(authHeader) ? authHeader[0] : authHeader || "").trim();
  if (bearer.toLowerCase().startsWith("bearer ")) {
    const token = bearer.slice(7).trim();
    let payload = null;
    try {
      payload = verifySessionToken(token);
    } catch {
      res.status(401).json({ error: "Session expired or invalid. Please sign in again." });
      return null;
    }
    if (!payload) {
      res.status(401).json({ error: "Session expired or invalid. Please sign in again." });
      return null;
    }
    return { type: "user", userId: payload.sub, username: payload.username };
  }

  const expected = (process.env.APP_ACCESS_PIN || "").trim();
  const rawPin = req.headers["x-app-pin"];
  const providedPin = (Array.isArray(rawPin) ? rawPin[0] : rawPin || "").trim();
  if (expected.length > 0 && providedPin.length > 0 && safeEqual(providedPin, expected)) {
    return { type: "admin" };
  }

  res.status(401).json({ error: "Authentication required." });
  return null;
}

export function requirePin(req: VercelRequest, res: VercelResponse): boolean {
  return authenticateRequest(req, res) !== null;
}
