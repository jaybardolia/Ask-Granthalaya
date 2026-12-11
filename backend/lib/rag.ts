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

function buildSafeFtsQuery(question: string): string {
  // Keep alphanumeric/Devanagari/IAST-friendly word tokens >= 2 chars, join with OR for broad recall
  const tokens = question
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .slice(0, 10);

  if (tokens.length === 0) return "";
  return tokens.map((t) => `"${t.replace(/"/g, "")}"`).join(" OR ");
}

async function retrieveHybridChunks(
  db: Client,
  question: string,
  category?: string
): Promise<RawChunk[]> {
  const apiKey = (process.env.VOYAGE_API_KEY || "").trim();
  if (!apiKey) throw new Error("VOYAGE_API_KEY must be configured.");
  const embedDim = Number(process.env.EMBEDDING_DIM || "1024");
  const response = await fetch("https://api.voyageai.com/v1/embeddings", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      input: [question],
      model: "voyage-4-lite",
      input_type: "query",
      output_dimension: embedDim,
    }),
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Voyage query embedding failed (${response.status}): ${message.slice(0, 400)}`);
  }
  const embResp = await response.json() as { data?: Array<{ embedding?: number[] }> };
  const vectorValues = embResp.data?.[0]?.embedding;
  if (!vectorValues || vectorValues.length === 0) {
    throw new Error("Failed to generate query embedding.");
  }
  const vecString = `[${vectorValues.map((v) => v.toFixed(6)).join(",")}]`;

  const hasCat = Boolean(category && category !== "ALL");
  const candidatePool = hasCat ? 24 : 12;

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
  const vecRes = await db.execute({ sql: vectorSql, args: vectorArgs });

  const ftsQuery = buildSafeFtsQuery(question);
  let ftsRows: RawChunk[] = [];
  if (ftsQuery) {
    const ftsSql = hasCat
      ? `
        SELECT c.id, c.doc_id, c.category, c.book_title, c.section_heading, c.content
        FROM chunks_fts
        JOIN chunks c ON c.id = chunks_fts.rowid
        WHERE chunks_fts MATCH ? AND c.category = ?
        ORDER BY bm25(chunks_fts)
        LIMIT 10
      `
      : `
        SELECT c.id, c.doc_id, c.category, c.book_title, c.section_heading, c.content
        FROM chunks_fts
        JOIN chunks c ON c.id = chunks_fts.rowid
        WHERE chunks_fts MATCH ?
        ORDER BY bm25(chunks_fts)
        LIMIT 10
      `;
    try {
      const ftsRes = await db.execute({
        sql: ftsSql,
        args: hasCat ? [ftsQuery, category!] : [ftsQuery],
      });
      ftsRows = ftsRes.rows.map(mapRow);
    } catch {
      // Fallback gracefully to vector-only if FTS query syntax fails on edge characters
      ftsRows = [];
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
    if (count >= 3) continue;
    perBookCount.set(key, count + 1);
    selected.push(item.chunk);
    if (selected.length >= 8) break;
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

export async function askGranthalaya(
  question: string,
  category?: string,
  history: ChatTurn[] = []
): Promise<AskResult> {
  const ai = getGenAI();
  const db = getDb();
  const chatModel = (process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite").trim();

  const chunks = await retrieveHybridChunks(db, question, category);

  if (chunks.length === 0) {
    return {
      answer: "I don't find this in your uploaded texts.",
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

  const response = await ai.models.generateContent({
    model: chatModel,
    contents: promptParts.join("\n\n"),
    config: {
      systemInstruction: SYSTEM_PROMPT,
      temperature: 0.3,
      maxOutputTokens: 1400,
    },
  });

  const answer = (response.text || "").trim() || "I don't find this in your uploaded texts.";

  const sources: SourceExcerpt[] = chunks.map((ch) => ({
    id: ch.id,
    category: ch.category,
    book_title: ch.book_title,
    section_heading: ch.section_heading,
    excerpt: ch.content.length > 360 ? `${ch.content.slice(0, 360)}...` : ch.content,
  }));

  return { answer, sources, model: chatModel };
}
