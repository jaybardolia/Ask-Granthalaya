import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifySessionToken } from "./users.js";

export type AuthContext =
  | { type: "user"; userId: string; username: string }
  | { type: "admin" };

export function applyCors(res: VercelResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-app-pin");
}

export function authenticateRequest(req: VercelRequest, res: VercelResponse): AuthContext | null {
  const authHeader = req.headers["authorization"];
  const bearer = (Array.isArray(authHeader) ? authHeader[0] : authHeader || "").trim();
  if (bearer.toLowerCase().startsWith("bearer ")) {
    const token = bearer.slice(7).trim();
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: "Session expired or invalid. Please sign in again." });
      return null;
    }
    return { type: "user", userId: payload.sub, username: payload.username };
  }

  const expected = (process.env.APP_ACCESS_PIN || "").trim();
  const rawPin = req.headers["x-app-pin"];
  const providedPin = (Array.isArray(rawPin) ? rawPin[0] : rawPin || "").trim();
  if (!expected || providedPin === expected) {
    return { type: "admin" };
  }

  res.status(401).json({ error: "Authentication required." });
  return null;
}

export function requirePin(req: VercelRequest, res: VercelResponse): boolean {
  return authenticateRequest(req, res) !== null;
}
