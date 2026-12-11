import { GoogleGenAI } from "@google/genai";
import { createClient, type Client } from "@libsql/client";
import { SYSTEM_PROMPT } from "./prompts.js";

export interface SourceExcerpt {
  id: number;
  category: string;
  book_title: string;
  section_heading: string;
  excerpt: string;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AskResult {
  answer: string;
  sources: SourceExcerpt[];
  model: string;
}

let cachedDb: Client | null = null;

export function getDb(): Client {
  if (cachedDb) return cachedDb;
  const url = (process.env.TURSO_DATABASE_URL || "").trim();
  const authToken = (process.env.TURSO_AUTH_TOKEN || "").trim();
  if (!url || !authToken) {
    throw new Error("TURSO_DATABASE_URL and TURSO_AUTH_TOKEN must be configured.");
  }
  cachedDb = createClient({ url, authToken });
  return cachedDb;
}

function getGenAI(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY must be configured.");
  }
  return new GoogleGenAI({ apiKey });
}

interface RawChunk {
  id: number;
  doc_id: number;
  category: string;
  book_title: string;
  section_heading: string;
  content: string;
}

const FTS_STOPWORDS = new Set([
  "what", "is", "the", "of", "in", "to", "a", "an", "and", "or", "for",
  "about", "how", "do", "does", "are", "with", "from", "this", "that",
  "on", "at", "by", "as", "be",
]);

function buildSafeFtsQuery(question: string, operator: "AND" | "OR" = "OR"): string {
  // Keep alphanumeric/Devanagari/IAST-friendly word tokens >= 2 chars, filter stopwords, join with operator
  const tokens = question
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !FTS_STOPWORDS.has(t.toLowerCase()))
    .slice(0, 10);

  if (tokens.length === 0) return "";
  return tokens.map((t) => `"${t.replace(/"/g, "")}"`).join(` ${operator} `);
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  const delays = [1000, 2000];
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      const retryable = /\b(429|500|502|503|504)\b|timeout|timed out|network|fetch failed|econnreset|socket/i.test(msg);
      if (!retryable || attempt === delays.length) throw err;
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
  throw lastErr;
}

function buildRetrievalQuery(question: string, history: ChatTurn[] = []): string {
  const trimmed = question.trim();
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const referential = /\b(some|more|examples?|detail|elaborate|full|list them|this|it|that|them|those|above)\b/i.test(trimmed);
  if (wordCount <= 5 || referential) {
    const lastUserTurn = [...history].reverse().find((t) => t.role === "user" && t.content.trim());
    if (lastUserTurn) {
      return `${lastUserTurn.content.trim()} ${trimmed}`;
    }
  }
  return trimmed;
}

async function retrieveHybridChunks(
  db: Client,
  question: string,
  category?: string
): Promise<RawChunk[]> {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || "").trim();
  if (!accountId || !apiToken) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be configured.");
  }
  const response = await withRetry(async () => {
    const r = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/baai/bge-m3`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ text: [question] }),
      }
    );
    if (!r.ok) {
      const message = await r.text();
      throw new Error(`Cloudflare query embedding failed (${r.status}): ${message.slice(0, 400)}`);
    }
    return r;
  });
  const embResp = (await response.json()) as { result?: { data?: number[][] } };
  const vectorValues = embResp.result?.data?.[0];
  if (!vectorValues || vectorValues.length !== 1024) {
    throw new Error(`Failed to generate 1024-dim query embedding (got ${vectorValues?.length ?? 0}).`);
  }
  const vecString = `[${vectorValues.map((v) => v.toFixed(6)).join(",")}]`;

  const hasCat = Boolean(category && category !== "ALL");
  const candidatePool = hasCat ? 40 : 30;

  const vectorSql = hasCat
    ? `
      SELECT c.id, c.doc_id, c.category, c.book_title, c.section_heading, c.content
      FROM vector_top_k('chunks_vector_idx', vector32(?), ?) AS v
      JOIN chunks c ON c.rowid = v.id
      WHERE c.category = ?
      LIMIT 12
    `
    : `
      SELECT c.id, c.doc_id, c.category, c.book_title, c.section_heading, c.content
      FROM vector_top_k('chunks_vector_idx', vector32(?), ?) AS v
      JOIN chunks c ON c.rowid = v.id
    `;

  const vectorArgs = hasCat ? [vecString, candidatePool, category!] : [vecString, candidatePool];
  const vecRes = await withRetry(() => db.execute({ sql: vectorSql, args: vectorArgs }));

  const runFts = async (ftsQuery: string): Promise<RawChunk[]> => {
    if (!ftsQuery) return [];
    const ftsSql = hasCat
      ? `
        SELECT c.id, c.doc_id, c.category, c.book_title, c.section_heading, c.content
        FROM chunks_fts
        JOIN chunks c ON c.id = chunks_fts.rowid
        WHERE chunks_fts MATCH ? AND c.category = ?
        ORDER BY bm25(chunks_fts)
        LIMIT 12
      `
      : `
        SELECT c.id, c.doc_id, c.category, c.book_title, c.section_heading, c.content
        FROM chunks_fts
        JOIN chunks c ON c.id = chunks_fts.rowid
        WHERE chunks_fts MATCH ?
        ORDER BY bm25(chunks_fts)
        LIMIT 12
      `;
    try {
      const ftsRes = await withRetry(() =>
        db.execute({
          sql: ftsSql,
          args: hasCat ? [ftsQuery, category!] : [ftsQuery],
        })
      );
      return ftsRes.rows.map(mapRow);
    } catch {
      return [];
    }
  };

  let ftsRows = await runFts(buildSafeFtsQuery(question, "AND"));
  if (ftsRows.length < 4) {
    const orRows = await runFts(buildSafeFtsQuery(question, "OR"));
    if (orRows.length > ftsRows.length) {
      ftsRows = orRows;
    }
  }

  const vecRows = vecRes.rows.map(mapRow);

  // Reciprocal Rank Fusion (RRF) + cap max 3 chunks per book for source diversity
  const scores = new Map<number, { chunk: RawChunk; score: number }>();
  const addRanked = (list: RawChunk[]) => {
    list.forEach((chunk, idx) => {
      const rrf = 1 / (60 + idx + 1);
      const prev = scores.get(chunk.id);
      if (prev) {
        prev.score += rrf;
      } else {
        scores.set(chunk.id, { chunk, score: rrf });
      }
    });
  };
  addRanked(vecRows);
  addRanked(ftsRows);

  const sorted = [...scores.values()].sort((a, b) => b.score - a.score);
  const perBookCount = new Map<string, number>();
  const selected: RawChunk[] = [];

  for (const item of sorted) {
    const key = item.chunk.book_title;
    const count = perBookCount.get(key) || 0;
    if (count >= 8) continue;
    perBookCount.set(key, count + 1);
    selected.push(item.chunk);
    if (selected.length >= 12) break;
  }

  return selected;
}

function mapRow(row: Record<string, unknown>): RawChunk {
  return {
    id: Number(row.id),
    doc_id: Number(row.doc_id),
    category: String(row.category ?? ""),
    book_title: String(row.book_title ?? ""),
    section_heading: String(row.section_heading ?? ""),
    content: String(row.content ?? ""),
  };
}

function cleanAnswerText(raw: string): string {
  let text = raw
    // Strip backticked `[...]` or double-bracketed `[[...]]` or `[Source ...]` / `[Title — Section]` or `[Title (Author)]`
    .replace(/`\[[^\]]+\]`/g, "")
    .replace(/\[\[[^\]]+\]\]/g, "")
    .replace(/\[(?:Source\s*\d*[^\]]*|[^\]]{4,}\s*[—–-]\s*[^\]]+)\]/gi, "")
    .replace(/\[[A-Za-z0-9][^\]\n]{8,}\([^\]]+\)\]/g, "")
    // Normalize spaces before punctuation and collapse extra spaces
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  // Move guru disclaimer to the very end if it appears mid-response (or strip if not-found)
  const disclaimerRe = /\s*Please check pronunciation and practice against the original text or with your guru\.?/gi;
  if (disclaimerRe.test(text)) {
    text = text.replace(disclaimerRe, "").trim();
    if (!text.toLowerCase().startsWith("i don't find this in your library")) {
      text = `${text}\n\nPlease check pronunciation and practice against the original text or with your guru.`;
    }
  }

  return text;
}

export async function askGranthalaya(
  question: string,
  category?: string,
  history: ChatTurn[] = []
): Promise<AskResult> {
  const ai = getGenAI();
  const db = getDb();
  const chatModel = (process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite").trim();

  const retrievalQuery = buildRetrievalQuery(question, history);
  const chunks = await retrieveHybridChunks(db, retrievalQuery, category);

  if (chunks.length === 0) {
    return {
      answer: "I don't find this in your library.",
      sources: [],
      model: chatModel,
    };
  }

  const contextBlock = chunks
    .map((ch, idx) => {
      const heading = ch.section_heading ? ` | Section: ${ch.section_heading}` : "";
      return `[Source ${idx + 1}: ${ch.book_title}${heading} | Category: ${ch.category}]\n${ch.content}`;
    })
    .join("\n\n---\n\n");

  const recentHistory = history
    .slice(-4)
    .map((t) => `${t.role === "user" ? "User" : "Companion"}: ${t.content}`)
    .join("\n");

  const promptParts = [
    "RETRIEVED SOURCE EXCERPTS:",
    contextBlock,
    recentHistory ? `\nRECENT CONVERSATION:\n${recentHistory}` : "",
    `\nUSER QUESTION:\n${question}`,
  ].filter(Boolean);

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: chatModel,
      contents: promptParts.join("\n\n"),
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0.3,
        maxOutputTokens: 2500,
      },
    })
  );

  let answer = cleanAnswerText((response.text || "").trim()) || "I don't find this in your library.";

  if (answer === "OFF_TOPIC") {
    return {
      answer: "I can only answer questions about the texts in your Granthalaya library.",
      sources: [],
      model: chatModel,
    };
  }

  if (answer.toLowerCase().startsWith("i don't find this in your library")) {
    return {
      answer,
      sources: [],
      model: chatModel,
    };
  }

  const sources: SourceExcerpt[] = chunks.map((ch) => ({
    id: ch.id,
    category: ch.category,
    book_title: ch.book_title,
    section_heading: ch.section_heading,
    excerpt: ch.content.length > 360 ? `${ch.content.slice(0, 360)}...` : ch.content,
  }));

  return { answer, sources, model: chatModel };
}
