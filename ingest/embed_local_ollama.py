from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
import struct
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

sys.path.insert(0, r"D:\LLM\ingest")
from ingest import CHUNK_MAX_CHARS, CHUNK_OVERLAP, chunk_sections, collect_files, parse_markdown_doc

SOURCE = Path(r"D:\LLM\rag_ready")
OUT = Path(r"D:\LLM\rag_ready_embeddings_bge_m3")
DB = OUT / "embeddings.sqlite3"
MODEL = "bge-m3:latest"
DIM = 1024
URL = "http://127.0.0.1:11434/api/embed"
BATCH = 32
RATE_PAUSE_SECONDS = 0.0


def connect():
    OUT.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB, timeout=60)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=NORMAL")
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript("""
    CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS documents(
      rel_path TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL,
      source TEXT, tier TEXT, sha256 TEXT NOT NULL, chunk_count INTEGER NOT NULL,
      updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS chunks(
      id INTEGER PRIMARY KEY, rel_path TEXT NOT NULL REFERENCES documents(rel_path) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL, category TEXT NOT NULL, book_title TEXT NOT NULL,
      section_heading TEXT NOT NULL, content TEXT NOT NULL, embedding BLOB NOT NULL,
      UNIQUE(rel_path, chunk_index));
    CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
      content, book_title, category, section_heading, rel_path UNINDEXED,
      tokenize='unicode61 remove_diacritics 2');
    CREATE TABLE IF NOT EXISTS checkpoints(
      rel_path TEXT PRIMARY KEY, sha256 TEXT NOT NULL, chunk_count INTEGER NOT NULL,
      completed_at TEXT NOT NULL);
    """)
    expected = {"model": MODEL, "dimensions": str(DIM), "source": str(SOURCE)}
    for k, v in expected.items():
        row = db.execute("SELECT value FROM metadata WHERE key=?", (k,)).fetchone()
        if row and row[0] != v:
            raise RuntimeError(f"Existing database metadata mismatch for {k}: {row[0]} != {v}")
        db.execute("INSERT OR REPLACE INTO metadata(key,value) VALUES(?,?)", (k, v))
    db.commit()
    return db


def embed(texts):
    payload = json.dumps({"model": MODEL, "input": texts, "dimensions": DIM}).encode()
    req = urllib.request.Request(URL, data=payload, headers={"Content-Type": "application/json"}, method="POST")
    delay = 2
    for attempt in range(8):
        try:
            with urllib.request.urlopen(req, timeout=300) as resp:
                data = json.loads(resp.read())
            vectors = data["embeddings"]
            if len(vectors) != len(texts) or any(len(v) != DIM for v in vectors):
                raise RuntimeError(f"Bad response shape: {len(vectors)} vectors; dimensions {[len(v) for v in vectors[:3]]}")
            return vectors
        except urllib.error.HTTPError as e:
            body = e.read().decode(errors="replace")
            if e.code not in (429, 500, 502, 503, 504) or attempt == 7:
                raise RuntimeError(f"Ollama HTTP {e.code}: {body}") from e
            wait = min(60, delay * (2 ** attempt))
            print(f"  Ollama HTTP {e.code}; retry in {wait}s", flush=True)
            time.sleep(wait)
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt == 7:
                raise
            wait = min(60, delay * (2 ** attempt))
            print(f"  Ollama connection issue ({e}); retry in {wait}s", flush=True)
            time.sleep(wait)


def f32_blob(vector):
    return struct.pack("<" + "f" * DIM, *vector)


def process_doc(db, path):
    doc = parse_markdown_doc(path, SOURCE)
    if doc is None:
        return 0
    chunks = chunk_sections(doc)
    if not chunks:
        return 0
    # Remove old rows and FTS entries before replacing a changed file, inside one document transaction.
    db.execute("BEGIN IMMEDIATE")
    try:
        db.execute("DELETE FROM chunks_fts WHERE rel_path=?", (doc.rel_path,))
        db.execute("DELETE FROM documents WHERE rel_path=?", (doc.rel_path,))
        db.execute("INSERT INTO documents VALUES(?,?,?,?,?,?,?,?)", (
            doc.rel_path, doc.title, doc.category, doc.source, doc.tier, doc.sha256,
            len(chunks), datetime.now(timezone.utc).isoformat()))
        for start in range(0, len(chunks), BATCH):
            group = chunks[start:start+BATCH]
            vectors = embed([c.content for c in group])
            for chunk, vec in zip(group, vectors):
                db.execute("INSERT INTO chunks(rel_path,chunk_index,category,book_title,section_heading,content,embedding) VALUES(?,?,?,?,?,?,?)",
                           (doc.rel_path, chunk.chunk_index, chunk.category, chunk.book_title,
                            chunk.section_heading, chunk.content, f32_blob(vec)))
                db.execute("INSERT INTO chunks_fts(content,book_title,category,section_heading,rel_path) VALUES(?,?,?,?,?)",
                           (chunk.content, chunk.book_title, chunk.category, chunk.section_heading, doc.rel_path))
            # Ease sustained GPU load between inference batches. At the measured
            # batch latency this lowers overall throughput by roughly one quarter.
            if start + BATCH < len(chunks):
                time.sleep(RATE_PAUSE_SECONDS)
        db.execute("INSERT OR REPLACE INTO checkpoints VALUES(?,?,?,?)",
                   (doc.rel_path, doc.sha256, len(chunks), datetime.now(timezone.utc).isoformat()))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return len(chunks)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int)
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    if not SOURCE.is_dir():
        raise SystemExit(f"Source folder not found: {SOURCE}")
    db = connect()
    files = collect_files(SOURCE)
    todo = []
    for path in files:
        doc = parse_markdown_doc(path, SOURCE)
        if doc is None:
            continue
        done = db.execute("SELECT sha256 FROM checkpoints WHERE rel_path=?", (doc.rel_path,)).fetchone()
        if args.force or not done or done[0] != doc.sha256:
            todo.append((path, doc.rel_path))
    if args.limit is not None:
        todo = todo[:args.limit]
    total_docs, total_chunks = len(todo), 0
    print(f"LOCAL ONLY: Ollama {MODEL} ({DIM} dims), endpoint 127.0.0.1; source={SOURCE}; output={DB}", flush=True)
    print(f"Found {len(files)} supported files; {total_docs} files need embedding; batches of {BATCH} chunks with a {RATE_PAUSE_SECONDS:.1f}s pause.", flush=True)
    for n, (path, rel) in enumerate(todo, 1):
        parsed = parse_markdown_doc(path, SOURCE)
        count = len(chunk_sections(parsed)) if parsed else 0
        print(f"[{n}/{total_docs}] START {rel} ({count} chunks)", flush=True)
        embedded = process_doc(db, path)
        total_chunks += embedded
        print(f"[{n}/{total_docs}] DONE {rel} ({embedded} chunks); total={total_chunks}", flush=True)
    docs, chunks = db.execute("SELECT COUNT(*),(SELECT COUNT(*) FROM chunks) FROM documents").fetchone()
    fts = db.execute("SELECT COUNT(*) FROM chunks_fts").fetchone()[0]
    width = db.execute("SELECT length(embedding) FROM chunks LIMIT 1").fetchone()
    print(f"COMPLETE this run: {total_docs} documents, {total_chunks} chunks embedded. Database totals: {docs} docs, {chunks} chunks, {fts} FTS rows; vector bytes={width[0] if width else 0} (expected {DIM*4}).", flush=True)
    db.close()


if __name__ == "__main__":
    main()
