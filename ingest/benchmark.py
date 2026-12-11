"""Run the 35-question Bhairav Sadhna benchmark suite against the RAG API."""

from __future__ import annotations

import argparse
import os
import re
import time
from pathlib import Path

import httpx
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_SUITE = ROOT_DIR / "test_questions" / "03_rag_benchmark_test_suite.md"
DEFAULT_OUT = Path(__file__).resolve().parent / "out" / "benchmark_report.md"


def parse_questions(md_path: Path) -> list[tuple[int, str]]:
    text = md_path.read_text(encoding="utf-8", errors="replace")
    questions: list[tuple[int, str]] = []
    for line in text.splitlines():
        m = re.match(r"^(\d+)\.\s+(.*)$", line.strip())
        if m:
            num = int(m.group(1))
            q = m.group(2).strip()
            q = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", q)
            q = re.sub(r"\*{1,2}([^*]+)\*{1,2}", r"\1", q)
            q = re.sub(r"\s*\*\([^)]*\)\*\s*$", "", q)
            q = re.sub(r"\s*\((?:`r/[^`]+`|Quora|Hinduism Stack Exchange|Source inspiration:[^)]+)\)\s*$", "", q, flags=re.IGNORECASE).strip()
            if q.lower().startswith("common recurring") or len(q) < 6:
                continue
            questions.append((num, q))
    return questions


def main() -> int:
    parser = argparse.ArgumentParser(description="Benchmark Ask Granthalaya RAG backend.")
    parser.add_argument("--api", default="http://localhost:3000/api/ask", help="Backend /api/ask URL")
    parser.add_argument("--suite", type=Path, default=DEFAULT_SUITE)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--limit", type=int, default=0, help="Run only first N questions (0 = all)")
    parser.add_argument("--sleep", type=float, default=6.0, help="Seconds between calls for free-tier RPM")
    args = parser.parse_args()

    load_dotenv(ROOT_DIR / ".env")
    pin = os.getenv("APP_ACCESS_PIN", "").strip()

    if not args.suite.exists():
        raise FileNotFoundError(f"Benchmark suite not found: {args.suite}")

    questions = parse_questions(args.suite)
    if args.limit:
        questions = questions[: args.limit]

    args.out.parent.mkdir(parents=True, exist_ok=True)
    headers = {"Content-Type": "application/json"}
    if pin:
        headers["x-app-pin"] = pin

    report_lines = [
        "# Ask Granthalaya — Benchmark Report",
        "",
        f"- API: `{args.api}`",
        f"- Questions run: {len(questions)}",
        "",
        "---",
        "",
    ]

    latencies: list[int] = []
    with httpx.Client(timeout=60.0) as client:
        for num, q in questions:
            print(f"[{num}/{len(questions)}] {q[:80]}...", flush=True)
            t0 = time.perf_counter()
            try:
                resp = client.post(args.api, json={"question": q}, headers=headers)
                if resp.status_code == 429:
                    print("  [429] Rate limited -> sleeping 20s and retrying once...", flush=True)
                    time.sleep(20)
                    t0 = time.perf_counter()
                    resp = client.post(args.api, json={"question": q}, headers=headers)
                elif resp.status_code >= 500:
                    print(f"  [{resp.status_code}] Server error -> sleeping 2s and retrying once...", flush=True)
                    time.sleep(2)
                    t0 = time.perf_counter()
                    resp = client.post(args.api, json={"question": q}, headers=headers)
                resp.raise_for_status()
            except (httpx.RemoteProtocolError, httpx.ReadTimeout, httpx.ConnectTimeout) as exc:
                print(f"  [{type(exc).__name__}] -> sleeping 2s and retrying once...", flush=True)
                time.sleep(2)
                t0 = time.perf_counter()
                resp = client.post(args.api, json={"question": q}, headers=headers)
                resp.raise_for_status()
            try:
                elapsed_ms = int((time.perf_counter() - t0) * 1000)
                latencies.append(elapsed_ms)
                data = resp.json()
                answer = data.get("answer", "").strip()
                sources = data.get("sources", [])
                src_list = ", ".join(f"{s.get('book_title')} ({s.get('category')})" for s in sources)
                print(f"  -> {elapsed_ms}ms | {len(sources)} sources", flush=True)
            except Exception as exc:
                elapsed_ms = int((time.perf_counter() - t0) * 1000)
                answer = f"[ERROR] {exc}"
                src_list = "None"
                print(f"  -> ERROR ({elapsed_ms}ms): {exc}", flush=True)

            report_lines += [
                f"## Q{num}",
                f"**Question:** {q}",
                "",
                f"**Latency:** {elapsed_ms} ms",
                f"**Sources:** {src_list or 'None'}",
                "",
                answer,
                "",
                "---",
                "",
            ]
            time.sleep(args.sleep)

    if latencies:
        avg_ms = int(sum(latencies) / len(latencies))
        report_lines.insert(4, f"- Average latency: {avg_ms} ms ({len(latencies)}/{len(questions)} succeeded)")

    args.out.write_text("\n".join(report_lines), encoding="utf-8")
    print(f"Saved report to {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
