import type { VercelRequest, VercelResponse } from "@vercel/node";
import { applyCors, authenticateRequest } from "../../lib/auth.js";
import { checkUserUsage } from "../../lib/users.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const auth = authenticateRequest(req, res);
  if (!auth) return;
  if (auth.type !== "user") {
    return res.status(401).json({ error: "User session required." });
  }

  try {
    const usage = await checkUserUsage(auth.userId);
    if (!usage.exists) {
      return res.status(401).json({ error: "User account not found." });
    }
    return res.status(200).json({
      user: {
        id: auth.userId,
        username: auth.username,
        isUnlimited: usage.unlimited,
        dailyRemaining: usage.remaining,
      },
    });
  } catch {
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
