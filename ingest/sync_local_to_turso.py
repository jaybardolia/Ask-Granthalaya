"""Sync local Ollama bge-m3 embeddings.sqlite3 into Turso (libSQL).

Optimized for fast bulk upload:
- Drops chunks_vector_idx before bulk insert, rebuilds once at the end.
- Inserts raw 4,096-byte F32_BLOB(1024) directly (no text vector32 parsing).
- Uploads pending documents concurrently (5 workers, batch size 75).

Usage:
  python ingest/sync_local_to_turso.py --reset --limit 2
  python ingest/sync_local_to_turso.py
"""

from __future__ import annotations

import argparse
import os
import queue
import sqlite3
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
from dotenv import load_dotenv

from turso_http import TursoHTTPClient, ensure_schema

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_LOCAL_DB = ROOT_DIR / "rag_ready_embeddings_bge_m3" / "embeddings.sqlite3"
CHECKPOINT_DB = Path(__file__).resolve().parent / "checkpoints" / "turso_sync_state.db"
EMBED_DIM = 1024
BATCH_SIZE = 75
MAX_WORKERS = 5


def execute_with_retry(turso: TursoHTTPClient, stmts: list[tuple[str, list]], max_retries: int = 4):
    for attempt in range(max_retries):
        try:
            return turso.execute_batch(stmts)
        except (httpx.ReadTimeout, httpx.ConnectTimeout, httpx.ConnectError, httpx.RemoteProtocolError) as exc:
            if attempt == max_retries - 1:
                raise
            wait = 3 * (2 ** attempt)
            print(f"  [Turso retry {attempt + 1}/{max_retries}] {type(exc).__name__} -> sleeping {wait}s", flush=True)
            time.sleep(wait)


def open_checkpoint(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS synced_files (
            rel_path TEXT PRIMARY KEY,
            sha256 TEXT NOT NULL,
            chunk_count INTEGER NOT NULL,
            synced_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
        """
    )
    conn.commit()
    return conn


def reset_turso(turso: TursoHTTPClient) -> None:
    print("Dropping existing Turso tables (chunks_fts, chunks, documents)...", flush=True)
    execute_with_retry(
        turso,
        [
            ("DROP TABLE IF EXISTS chunks_fts", []),
            ("DROP TABLE IF EXISTS chunks", []),
            ("DROP TABLE IF EXISTS documents", []),
        ],
    )
    ensure_schema(turso, embed_dim=EMBED_DIM)


def sync_document(
    turso: TursoHTTPClient,
    doc: tuple[str, str, str, str, str, str],
    chunks: list[tuple[int, str, str, str, str, bytes]],
) -> None:
    rel_path, title, category, source, tier, sha256 = doc

    execute_with_retry(
        turso,
        [
            (
                """
                INSERT INTO documents (rel_path, category, title, tier, source, sha256, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
                ON CONFLICT(rel_path) DO UPDATE SET
                    category = excluded.category,
                    title = excluded.title,
                    tier = excluded.tier,
                    source = excluded.source,
                    sha256 = excluded.sha256,
                    updated_at = datetime('now')
                """,
                [rel_path, category, title, tier or "", source or "", sha256],
            )
        ],
    )

    doc_res = execute_with_retry(turso, [("SELECT id FROM documents WHERE rel_path = ?", [rel_path])])[0]
    doc_id = int(doc_res["rows"][0][0]["value"])

    # Clean any existing chunks/FTS for this doc_id before re-inserting
    execute_with_retry(
        turso,
        [
            ("DELETE FROM chunks_fts WHERE rowid IN (SELECT id FROM chunks WHERE doc_id = ?)", [doc_id]),
            ("DELETE FROM chunks WHERE doc_id = ?", [doc_id]),
        ],
    )

    for start in range(0, len(chunks), BATCH_SIZE):
        batch = chunks[start : start + BATCH_SIZE]
        insert_stmts = [
            (
                """
                INSERT INTO chunks (
                    doc_id, chunk_index, category, book_title, section_heading,
                    content, char_count, embedding
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    doc_id,
                    chunk_index,
                    cat,
                    book_title,
                    section_heading or "",
                    content,
                    len(content),
                    bytes(emb_blob),
                ],
            )
            for chunk_index, cat, book_title, section_heading, content, emb_blob in batch
        ]
        execute_with_retry(turso, insert_stmts)

    # Populate FTS5 for this document
    execute_with_retry(
        turso,
        [
            (
                """
                INSERT INTO chunks_fts(rowid, content, book_title, section_heading)
                SELECT id, content, book_title, section_heading
                FROM chunks
                WHERE doc_id = ?
                """,
                [doc_id],
            )
        ],
    )


def main() -> int:
    load_dotenv(ROOT_DIR / ".env")

    parser = argparse.ArgumentParser(description="Sync local bge-m3 SQLite embeddings to Turso.")
    parser.add_argument("--source", default=str(DEFAULT_LOCAL_DB), help="Path to local embeddings.sqlite3")
    parser.add_argument("--reset", action="store_true", help="Drop and recreate Turso tables before syncing")
    parser.add_argument("--limit", type=int, default=0, help="Max number of documents to sync")
    args = parser.parse_args()

    local_db_path = Path(args.source)
    if not local_db_path.exists():
        print(f"Local DB not found: {local_db_path}", file=sys.stderr)
        return 1

    turso_url = os.getenv("TURSO_DATABASE_URL", "").strip()
    turso_token = os.getenv("TURSO_AUTH_TOKEN", "").strip()
    if not turso_url or not turso_token:
        print("Missing TURSO_DATABASE_URL / TURSO_AUTH_TOKEN in d:\\LLM\\.env", file=sys.stderr)
        return 1

    setup_turso = TursoHTTPClient(turso_url, turso_token, timeout=60.0)
    if args.reset:
        reset_turso(setup_turso)
        if CHECKPOINT_DB.exists():
            CHECKPOINT_DB.unlink()
    else:
        ensure_schema(setup_turso, embed_dim=EMBED_DIM)

    ckpt = open_checkpoint(CHECKPOINT_DB)
    src = sqlite3.connect(local_db_path)

    try:
        docs = src.execute(
            "SELECT rel_path, title, category, COALESCE(source, ''), COALESCE(tier, ''), sha256 FROM documents ORDER BY rel_path"
        ).fetchall()

        pending: list[tuple[tuple[str, str, str, str, str, str], list[tuple[int, str, str, str, str, bytes]]]] = []
        for doc in docs:
            rel_path, _title, _cat, _source, _tier, sha256 = doc
            row = ckpt.execute("SELECT sha256 FROM synced_files WHERE rel_path = ?", (rel_path,)).fetchone()
            if row and row[0] == sha256:
                continue
            chunks = src.execute(
                """
                SELECT chunk_index, category, book_title, section_heading, content, embedding
                FROM chunks
                WHERE rel_path = ?
                ORDER BY chunk_index
                """,
                (rel_path,),
            ).fetchall()
            pending.append((doc, chunks))
            if args.limit and len(pending) >= args.limit:
                break
    finally:
        src.close()

    total_pending_chunks = sum(len(c) for _, c in pending)
    print(f"Pending docs: {len(pending)} ({total_pending_chunks:,} chunks) | workers={MAX_WORKERS}, batch={BATCH_SIZE}", flush=True)

    if not pending:
        ckpt.close()
        setup_turso.close()
        print("Nothing to sync.")
        return 0

    print("Dropping chunks_vector_idx for fast bulk upload...", flush=True)
    execute_with_retry(setup_turso, [("DROP INDEX IF EXISTS chunks_vector_idx", [])])
    setup_turso.close()

    work_q: queue.Queue[tuple[tuple[str, str, str, str, str, str], list[tuple[int, str, str, str, str, bytes]]]] = queue.Queue()
    for item in pending:
        work_q.put(item)

    lock = threading.Lock()
    synced_docs = 0
    synced_chunks = 0
    t0 = time.perf_counter()

    def worker(worker_id: int) -> None:
        nonlocal synced_docs, synced_chunks
        turso = TursoHTTPClient(turso_url, turso_token, timeout=60.0)
        try:
            while True:
                try:
                    doc, chunks = work_q.get_nowait()
                except queue.Empty:
                    return
                rel_path, _t, _c, _s, _tier, sha256 = doc
                try:
                    sync_document(turso, doc, chunks)
                    with lock:
                        ckpt.execute(
                            """
                            INSERT INTO synced_files (rel_path, sha256, chunk_count)
                            VALUES (?, ?, ?)
                            ON CONFLICT(rel_path) DO UPDATE SET
                                sha256 = excluded.sha256,
                                chunk_count = excluded.chunk_count,
                                synced_at = datetime('now')
                            """,
                            (rel_path, sha256, len(chunks)),
                        )
                        ckpt.commit()
                        synced_docs += 1
                        synced_chunks += len(chunks)
                        elapsed = time.perf_counter() - t0
                        rate = synced_chunks / elapsed if elapsed > 0 else 0
                        print(f"[W{worker_id}] {rel_path} ({len(chunks)} chunks) | total: {synced_docs}/{len(pending)} docs, {rate:.1f} chunks/s", flush=True)
                finally:
                    work_q.task_done()
        finally:
            turso.close()

    try:
        with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
            futures = [pool.submit(worker, i + 1) for i in range(MAX_WORKERS)]
            for fut in futures:
                fut.result()
    finally:
        ckpt.close()

    elapsed = time.perf_counter() - t0
    rate = synced_chunks / elapsed if elapsed > 0 else 0
    print(f"Bulk upload complete: {synced_docs} docs, {synced_chunks:,} chunks in {elapsed:.1f}s ({rate:.1f} chunks/s).", flush=True)

    print("Rebuilding chunks_vector_idx on Turso...", flush=True)
    idx_turso = TursoHTTPClient(turso_url, turso_token, timeout=300.0)
    try:
        execute_with_retry(
            idx_turso,
            [("CREATE INDEX IF NOT EXISTS chunks_vector_idx ON chunks (libsql_vector_idx(embedding, 'metric=cosine'))", [])],
        )
    finally:
        idx_turso.close()

    print("Done! chunks_vector_idx rebuilt.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
