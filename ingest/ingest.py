"""Incremental ingestion pipeline for Ask Granthalaya.

Reads clean Markdown / text / PDF files from `d:\\LLM\\rag_ready` (by default),
chunks along headings and paragraphs, embeds with Voyage AI,
and upserts vectors + FTS5 entries into Turso while keeping a local SQLite
checkpoint so dataset updates only re-process changed or new files.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import queue
import re
import sqlite3
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

from dotenv import load_dotenv
import pymupdf

from turso_http import TursoHTTPClient, ensure_schema

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_SOURCE = ROOT_DIR / "rag_ready"
CHECKPOINT_DB = Path(__file__).resolve().parent / "checkpoints" / "ingest_state.db"

CHUNK_MAX_CHARS = 1000
CHUNK_OVERLAP = 150
EMBED_BATCH_SIZE = 64


@dataclass
class ParsedDoc:
    rel_path: str
    category: str
    title: str
    tier: str
    source: str
    sha256: str
    sections: list[tuple[str, str]]  # (section_heading, body_text)


@dataclass
class TextChunk:
    chunk_index: int
    category: str
    book_title: str
    section_heading: str
    content: str


def extract_file_text(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in (".md", ".txt"):
        return path.read_text(encoding="utf-8", errors="replace")
    if ext == ".pdf":
        doc = pymupdf.open(path)
        pages = [page.get_text() for page in doc]
        doc.close()
        return "\n\n".join(pages)
    return ""


def parse_markdown_doc(path: Path, base_dir: Path) -> ParsedDoc | None:
    raw = extract_file_text(path)
    if not raw.strip():
        return None

    rel_path = path.relative_to(base_dir).as_posix()
    if rel_path.upper() == "CORPUS_INDEX.MD":
        return None

    parts = path.relative_to(base_dir).parts
    category = parts[0] if len(parts) > 1 else "General"

    sha256 = hashlib.sha256(raw.encode("utf-8", errors="ignore")).hexdigest()
    title = path.stem.replace("_", " ")
    tier = ""
    source = ""
    body = raw

    # Parse metadata header block written by build_rag_ready.py
    if "\n---\n" in raw[:2500]:
        head, rest = raw.split("\n---\n", 1)
        body = rest
        for line in head.splitlines():
            s = line.strip()
            if s.startswith("# "):
                title = s[2:].strip()
            elif s.startswith("- **Tier:**"):
                tier = s.split("**Tier:**", 1)[1].strip()
            elif s.startswith("- **Source:**"):
                source = s.split("**Source:**", 1)[1].strip()

    sections: list[tuple[str, str]] = []
    current_heading = ""
    buf: list[str] = []

    for line in body.splitlines():
        if re.match(r"^#{1,4}\s+", line):
            if buf:
                text = "\n".join(buf).strip()
                if text:
                    sections.append((current_heading, text))
                buf = []
            current_heading = re.sub(r"^#{1,4}\s+", "", line).strip()
        else:
            buf.append(line)

    if buf:
        text = "\n".join(buf).strip()
        if text:
            sections.append((current_heading, text))

    if not sections and body.strip():
        sections.append(("", body.strip()))

    return ParsedDoc(
        rel_path=rel_path,
        category=category,
        title=title,
        tier=tier,
        source=source,
        sha256=sha256,
        sections=sections,
    )


def chunk_sections(doc: ParsedDoc) -> list[TextChunk]:
    chunks: list[TextChunk] = []
    idx = 0

    for heading, body in doc.sections:
        paragraphs = [p.strip() for p in re.split(r"\n\s*\n", body) if p.strip()]
        current = ""

        def flush_piece(text: str) -> None:
            nonlocal idx
            cleaned = text.strip()
            if not cleaned:
                return
            prefix = f"[{doc.title}"
            if heading:
                prefix += f" — {heading}"
            prefix += "]\n"
            chunks.append(
                TextChunk(
                    chunk_index=idx,
                    category=doc.category,
                    book_title=doc.title,
                    section_heading=heading,
                    content=prefix + cleaned,
                )
            )
            idx += 1

        for para in paragraphs:
            if len(para) > CHUNK_MAX_CHARS:
                if current:
                    flush_piece(current)
                    current = ""
                # Split oversized single paragraph with overlap
                start = 0
                step = max(200, CHUNK_MAX_CHARS - CHUNK_OVERLAP)
                while start < len(para):
                    flush_piece(para[start : start + CHUNK_MAX_CHARS])
                    start += step
                continue

            candidate = f"{current}\n\n{para}" if current else para
            if len(candidate) <= CHUNK_MAX_CHARS:
                current = candidate
            else:
                flush_piece(current)
                tail = current[-CHUNK_OVERLAP:].strip() if CHUNK_OVERLAP > 0 else ""
                current = f"{tail}\n\n{para}".strip() if tail and len(tail) + len(para) + 2 <= CHUNK_MAX_CHARS else para

        if current:
            flush_piece(current)

    return chunks


def collect_files(source_dir: Path) -> list[Path]:
    files: list[Path] = []
    for p in sorted(source_dir.rglob("*")):
        if not p.is_file():
            continue
        if p.suffix.lower() in (".md", ".txt", ".pdf"):
            files.append(p)
    return files


def open_checkpoint(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS ingested_files (
            rel_path TEXT PRIMARY KEY,
            sha256 TEXT NOT NULL,
            chunk_count INTEGER NOT NULL,
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
        """
    )
    conn.commit()
    return conn


def embed_batch_with_retry(
    client,
    model: str,
    texts: list[str],
    output_dim: int,
    max_retries: int = 6,
) -> list[list[float]]:
    delay = 2.0
    for attempt in range(max_retries):
        try:
            resp = client.embed(
                texts,
                model=model,
                input_type="document",
                output_dimension=output_dim,
            )
            vectors = [list(vector) for vector in resp.embeddings]
            if len(vectors) != len(texts) or any(len(vector) != output_dim for vector in vectors):
                raise RuntimeError("Voyage returned an unexpected number or dimension of embeddings.")
            return vectors
        except Exception as exc:
            response = getattr(exc, "response", None)
            status = (
                getattr(exc, "http_status", None)
                or getattr(exc, "status_code", None)
                or getattr(response, "status_code", None)
            )
            headers = getattr(exc, "headers", None) or getattr(response, "headers", None)
            retry_after = 0.0
            if headers:
                try:
                    retry_after = float(headers.get("Retry-After", 0))
                except (TypeError, ValueError):
                    retry_after = 0.0
            retryable = status == 429 or (isinstance(status, int) and status >= 500)
            if not retryable or attempt == max_retries - 1:
                raise
            wait = max(retry_after, min(60.0, delay * (2 ** attempt)))
            print(f"  [retry {attempt + 1}/{max_retries}] Voyage HTTP {status}; waiting {wait:.0f}s", flush=True)
            time.sleep(wait)
    raise RuntimeError("Unreachable")


def upsert_doc_to_turso(
    turso: TursoHTTPClient,
    doc: ParsedDoc,
    chunks: list[TextChunk],
    vectors: list[list[float]],
) -> None:
    # Delete previous document rows if updating an existing file
    existing = turso.execute("SELECT id FROM documents WHERE rel_path = ?", [doc.rel_path])
    rows = existing.get("rows", [])
    if rows:
        old_doc_id = int(rows[0][0]["value"])
        turso.execute_batch(
            [
                ("DELETE FROM chunks_fts WHERE rowid IN (SELECT id FROM chunks WHERE doc_id = ?)", [old_doc_id]),
                ("DELETE FROM chunks WHERE doc_id = ?", [old_doc_id]),
                ("DELETE FROM documents WHERE id = ?", [old_doc_id]),
            ]
        )

    ins = turso.execute(
        """
        INSERT INTO documents (rel_path, category, title, tier, source, sha256)
        VALUES (?, ?, ?, ?, ?, ?)
        RETURNING id
        """,
        [doc.rel_path, doc.category, doc.title, doc.tier, doc.source, doc.sha256],
    )
    doc_id = int(ins["rows"][0][0]["value"])

    # Insert chunks and sync FTS5
    for i in range(0, len(chunks), 25):
        batch_chunks = chunks[i : i + 25]
        batch_vecs = vectors[i : i + 25]
        stmts = []
        for ch, vec in zip(batch_chunks, batch_vecs):
            vec_str = "[" + ",".join(f"{x:.6f}" for x in vec) + "]"
            stmts.append(
                (
                    """
                    INSERT INTO chunks (doc_id, chunk_index, category, book_title, section_heading, content, char_count, embedding)
                    VALUES (?, ?, ?, ?, ?, ?, ?, vector32(?))
                    """,
                    [
                        doc_id,
                        ch.chunk_index,
                        ch.category,
                        ch.book_title,
                        ch.section_heading,
                        ch.content,
                        len(ch.content),
                        vec_str,
                    ],
                )
            )
        turso.execute_batch(stmts)

    turso.execute(
        """
        INSERT INTO chunks_fts (rowid, content, book_title, section_heading)
        SELECT id, content, book_title, section_heading FROM chunks WHERE doc_id = ?
        """,
        [doc_id],
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Ingest Bhairav Sadhna corpus into Turso + Gemini embeddings.")
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE, help="Path to corpus folder (default: ../rag_ready)")
    parser.add_argument("--dry-run", action="store_true", help="Scan and chunk locally without calling APIs or writing to Turso.")
    parser.add_argument("--category", type=str, default="", help="Optional subfolder prefix filter, e.g. 04_Stotras_With_Meaning")
    parser.add_argument("--limit", type=int, default=0, help="Process at most N changed files (0 = all).")
    args = parser.parse_args()

    load_dotenv(ROOT_DIR / ".env")
    source_dir: Path = args.source.resolve()
    if not source_dir.exists():
        print(f"Source directory not found: {source_dir}", file=sys.stderr)
        return 1

    files = collect_files(source_dir)
    if args.category:
        files = [f for f in files if f.relative_to(source_dir).as_posix().startswith(args.category)]

    parsed_docs: list[tuple[ParsedDoc, list[TextChunk]]] = []
    skipped_empty: list[str] = []

    for f in files:
        doc = parse_markdown_doc(f, source_dir)
        if not doc:
            if f.name.upper() != "CORPUS_INDEX.MD":
                skipped_empty.append(f.relative_to(source_dir).as_posix())
            continue
        chunks = chunk_sections(doc)
        if not chunks:
            skipped_empty.append(doc.rel_path)
            continue
        parsed_docs.append((doc, chunks))

    total_chunks = sum(len(c) for _, c in parsed_docs)
    total_chars = sum(len(ch.content) for _, cs in parsed_docs for ch in cs)

    print(f"Source directory : {source_dir}")
    print(f"Parsed documents : {len(parsed_docs)}")
    print(f"Total chunks     : {total_chunks:,}")
    print(f"Total chars      : {total_chars:,} (~{total_chars // 4:,} tokens)")
    if skipped_empty:
        print(f"Skipped empty    : {len(skipped_empty)} -> {skipped_empty[:5]}")

    if args.dry_run:
        by_cat: dict[str, tuple[int, int]] = {}
        for doc, cs in parsed_docs:
            d_cnt, c_cnt = by_cat.get(doc.category, (0, 0))
            by_cat[doc.category] = (d_cnt + 1, c_cnt + len(cs))
        print("\nBy category:")
        for cat, (d_cnt, c_cnt) in sorted(by_cat.items()):
            print(f"  {cat:<40} {d_cnt:>3} docs | {c_cnt:>5} chunks")
        return 0

    voyage_api_key = os.getenv("VOYAGE_API_KEY", "").strip()
    embed_model = os.getenv("VOYAGE_EMBED_MODEL", "voyage-4-large").strip()
    embed_dim = int(os.getenv("EMBEDDING_DIM", "1024"))
    turso_url = os.getenv("TURSO_DATABASE_URL", "").strip()
    turso_token = os.getenv("TURSO_AUTH_TOKEN", "").strip()

    if not voyage_api_key or voyage_api_key.startswith("your_"):
        print("Missing VOYAGE_API_KEY in d:\\LLM\\.env", file=sys.stderr)
        return 1
    if not turso_url or not turso_token or turso_token.startswith("your_"):
        print("Missing TURSO_DATABASE_URL / TURSO_AUTH_TOKEN in d:\\LLM\\.env", file=sys.stderr)
        return 1

    import voyageai

    setup_turso = TursoHTTPClient(turso_url, turso_token)
    ensure_schema(setup_turso, embed_dim=embed_dim)
    setup_turso.close()

    ckpt = open_checkpoint(CHECKPOINT_DB)
    pending: list[tuple[ParsedDoc, list[TextChunk]]] = []
    for doc, chunks in parsed_docs:
        row = ckpt.execute(
            "SELECT sha256 FROM ingested_files WHERE rel_path = ?",
            (doc.rel_path,),
        ).fetchone()
        if row and row[0] == doc.sha256:
            continue
        pending.append((doc, chunks))
        if args.limit and len(pending) >= args.limit:
            break

    pending_chunks = sum(len(chunks) for _, chunks in pending)
    print(f"Pending docs     : {len(pending)} (Voyage {embed_model}, batch {EMBED_BATCH_SIZE})", flush=True)
    print(f"Pending chunks   : {pending_chunks:,}", flush=True)
    if not pending:
        ckpt.close()
        print("Done. Newly ingested/updated files: 0")
        return 0

    work_q: queue.Queue[tuple[ParsedDoc, list[TextChunk]]] = queue.Queue()
    for item in pending:
        work_q.put(item)

    lock = threading.Lock()
    processed = 0
    processed_chunks = 0
    started_at = time.monotonic()

    def worker(worker_idx: int, key: str) -> None:
        nonlocal processed, processed_chunks
        client = voyageai.Client(api_key=key)
        turso = TursoHTTPClient(turso_url, turso_token)
        try:
            while True:
                try:
                    doc, chunks = work_q.get_nowait()
                except queue.Empty:
                    return
                try:
                    with lock:
                        print(f"[W{worker_idx}] {doc.rel_path} ({len(chunks)} chunks)...", flush=True)
                    vectors: list[list[float]] = []
                    for i in range(0, len(chunks), EMBED_BATCH_SIZE):
                        batch_texts = [c.content for c in chunks[i : i + EMBED_BATCH_SIZE]]
                        print(f"[W{worker_idx}] {doc.rel_path}: embedding {min(i + len(batch_texts), len(chunks))}/{len(chunks)} chunks", flush=True)
                        vecs = embed_batch_with_retry(client, embed_model, batch_texts, embed_dim)
                        vectors.extend(vecs)

                    upsert_doc_to_turso(turso, doc, chunks, vectors)
                    with lock:
                        ckpt.execute(
                            """
                            INSERT INTO ingested_files (rel_path, sha256, chunk_count)
                            VALUES (?, ?, ?)
                            ON CONFLICT(rel_path) DO UPDATE SET
                                sha256 = excluded.sha256,
                                chunk_count = excluded.chunk_count,
                                updated_at = datetime('now')
                            """,
                            (doc.rel_path, doc.sha256, len(chunks)),
                        )
                        ckpt.commit()
                        processed += 1
                        processed_chunks += len(chunks)
                        elapsed = time.monotonic() - started_at
                        print(f"[Progress] {processed}/{len(pending)} docs; {processed_chunks:,}/{pending_chunks:,} chunks committed; {elapsed / 60:.1f} min elapsed", flush=True)
                except Exception as exc:
                    with lock:
                        print(f"[W{worker_idx}] Stopping on {doc.rel_path}: {exc}", file=sys.stderr, flush=True)
                    return
                finally:
                    work_q.task_done()
        finally:
            turso.close()

    try:
        with ThreadPoolExecutor(max_workers=1) as pool:
            futures = [pool.submit(worker, 1, voyage_api_key)]
            for fut in futures:
                fut.result()
    finally:
        ckpt.close()

    print(f"Done. Newly ingested/updated files: {processed}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
