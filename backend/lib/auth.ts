import type { VercelRequest, VercelResponse } from "@vercel/node";

export function applyCors(res: VercelResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-app-pin");
}

export function requirePin(req: VercelRequest, res: VercelResponse): boolean {
  const expected = (process.env.APP_ACCESS_PIN || "").trim();
  if (!expected) {
    return true;
  }
  const raw = req.headers["x-app-pin"];
  const provided = (Array.isArray(raw) ? raw[0] : raw || "").trim();
  if (provided !== expected) {
    res.status(401).json({ error: "Invalid or missing access PIN." });
    return false;
  }
  return true;
}
