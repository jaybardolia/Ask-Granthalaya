import os, sys, time
from dotenv import load_dotenv

load_dotenv(r"D:\LLM\.env")
sys.path.insert(0, r"D:\LLM\ingest")
from turso_http import TursoHTTPClient

BATCH = 500
URL = os.getenv("TURSO_DATABASE_URL")
TOKEN = os.getenv("TURSO_AUTH_TOKEN")
c = TursoHTTPClient(URL, TOKEN, timeout=120)

def run_retry(sql, args=None):
    global c
    for attempt in range(6):
        try:
            return c.execute(sql, args)
        except Exception as e:
            if attempt == 5:
                raise
            wait = 2 * (attempt + 1)
            print(f"  [retry {attempt+1}/6] {str(e)[:90]} -> sleeping {wait}s", flush=True)
            time.sleep(wait)
            try: c.close()
            except Exception: pass
            c = TursoHTTPClient(URL, TOKEN, timeout=120)

total = int(run_retry("SELECT COUNT(*) FROM chunks").get("rows")[0][0]["value"])
row = run_retry("SELECT COALESCE(MAX(id), 0), COUNT(*) FROM chunks_new").get("rows")[0]
last_id = int(row[0]["value"])
done = int(row[1]["value"])
print(f"Resuming from id={last_id} ({done:,}/{total:,} already indexed)", flush=True)

t0 = time.time()
session_done = 0

while done < total:
    run_retry(
        """
        INSERT OR IGNORE INTO chunks_new (id, doc_id, chunk_index, category, book_title, section_heading, content, char_count, embedding)
        SELECT id, doc_id, chunk_index, category, book_title, section_heading, content, char_count, embedding
        FROM chunks
        WHERE id > ?
        ORDER BY id ASC
        LIMIT ?
        """,
        [last_id, BATCH],
    )
    row = run_retry("SELECT COALESCE(MAX(id), 0), COUNT(*) FROM chunks_new").get("rows")[0]
    new_last_id = int(row[0]["value"])
    new_done = int(row[1]["value"])
    if new_done == done:
        break
    session_done += (new_done - done)
    last_id, done = new_last_id, new_done

    elapsed = max(0.1, time.time() - t0)
    rate = session_done / elapsed
    eta_sec = int((total - done) / rate) if rate > 0 else 0
    pct = (done / total) * 100
    print(f"  [{done:,} / {total:,}] {pct:5.1f}% | {rate:5.1f} rows/s | ETA {eta_sec//60}m {eta_sec%60:02d}s", flush=True)

if done == total:
    print("Swapping chunks_new -> chunks...", flush=True)
    run_retry("DROP TABLE chunks")
    run_retry("ALTER TABLE chunks_new RENAME TO chunks")
    run_retry("CREATE INDEX IF NOT EXISTS idx_chunks_doc_id ON chunks(doc_id)")
    run_retry("CREATE INDEX IF NOT EXISTS idx_chunks_category ON chunks(category)")
    shadow = run_retry("SELECT COUNT(*) FROM chunks_vector_idx_shadow").get("rows")[0][0]["value"]
    print(f"DONE! chunks={done:,}, vector_index_shadow={shadow}", flush=True)
else:
    print(f"Paused at {done:,}/{total:,}. Re-run to resume.", flush=True)

c.close()
