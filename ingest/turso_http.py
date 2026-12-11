"""Lightweight Turso HTTP (/v2/pipeline) client for Python ingestion."""

from __future__ import annotations

import base64
import json
from typing import Any

import httpx


def _to_http_url(db_url: str) -> str:
    url = db_url.strip().rstrip("/")
    if url.startswith("libsql://"):
        url = "https://" + url[len("libsql://") :]
    return f"{url}/v2/pipeline"


def _encode_arg(val: Any) -> dict[str, Any]:
    if val is None:
        return {"type": "null"}
    if isinstance(val, bool):
        return {"type": "integer", "value": "1" if val else "0"}
    if isinstance(val, int):
        return {"type": "integer", "value": str(val)}
    if isinstance(val, float):
        return {"type": "float", "value": repr(val)}
    if isinstance(val, (bytes, bytearray)):
        return {"type": "blob", "base64": base64.b64encode(bytes(val)).decode("ascii")}
    return {"type": "text", "value": str(val)}


class TursoHTTPClient:
    """Minimal synchronous Turso Hrana v2 pipeline client."""

    def __init__(self, db_url: str, auth_token: str, timeout: float = 30.0) -> None:
        if not db_url or not auth_token:
            raise ValueError("TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are required.")
        self.endpoint = _to_http_url(db_url)
        self.client = httpx.Client(
            timeout=timeout,
            headers={
                "Authorization": f"Bearer {auth_token}",
                "Content-Type": "application/json",
            },
        )

    def close(self) -> None:
        self.client.close()

    def execute_batch(self, statements: list[tuple[str, list[Any]]]) -> list[dict[str, Any]]:
        requests: list[dict[str, Any]] = [
            {
                "type": "execute",
                "stmt": {
                    "sql": sql,
                    "args": [_encode_arg(a) for a in args],
                },
            }
            for sql, args in statements
        ]
        requests.append({"type": "close"})

        resp = self.client.post(self.endpoint, content=json.dumps({"requests": requests}))
        resp.raise_for_status()
        data = resp.json()

        results: list[dict[str, Any]] = []
        for item in data.get("results", []):
            if item.get("type") == "error":
                raise RuntimeError(f"Turso SQL error: {item.get('error')}")
            if item.get("type") == "ok" and item.get("response", {}).get("type") == "execute":
                results.append(item["response"]["result"])
        return results

    def execute(self, sql: str, args: list[Any] | None = None) -> dict[str, Any]:
        res = self.execute_batch([(sql, args or [])])
        return res[0] if res else {}


def ensure_schema(turso: TursoHTTPClient, embed_dim: int = 1024) -> None:
    """Create documents, chunks, vector index, and FTS5 table in Turso."""
    stmts: list[tuple[str, list[Any]]] = [
        (
            """
            CREATE TABLE IF NOT EXISTS documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                rel_path TEXT NOT NULL UNIQUE,
                category TEXT NOT NULL,
                title TEXT NOT NULL,
                tier TEXT DEFAULT '',
                source TEXT DEFAULT '',
                sha256 TEXT NOT NULL,
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            )
            """,
            [],
        ),
        (
            f"""
            CREATE TABLE IF NOT EXISTS chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                doc_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                chunk_index INTEGER NOT NULL,
                category TEXT NOT NULL,
                book_title TEXT NOT NULL,
                section_heading TEXT DEFAULT '',
                content TEXT NOT NULL,
                char_count INTEGER NOT NULL,
                embedding F32_BLOB({embed_dim})
            )
            """,
            [],
        ),
        (
            "CREATE INDEX IF NOT EXISTS idx_chunks_doc_id ON chunks(doc_id)",
            [],
        ),
        (
            "CREATE INDEX IF NOT EXISTS idx_chunks_category ON chunks(category)",
            [],
        ),
        (
            """
            CREATE INDEX IF NOT EXISTS chunks_vector_idx
            ON chunks (libsql_vector_idx(embedding, 'metric=cosine'))
            """,
            [],
        ),
        (
            """
            CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts
            USING fts5(content, book_title, section_heading, tokenize='unicode61 remove_diacritics 2')
            """,
            [],
        ),
    ]
    turso.execute_batch(stmts)
