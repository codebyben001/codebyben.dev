#!/usr/bin/env python3
"""Reproducible benchmark harness for ai-slop-lint.
Measures stripped binary size, process spawn-to-exit wall time (p50/p95),
and single-thread Markdown/plain-text scan throughput.
"""

import os
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BIN = ROOT / "target" / "release" / "ai-slop-lint"
CORPUS = ROOT / "eval" / "human-corpus.md"


def measure_cmd(cmd, runs=100, warmup=10):
    for _ in range(warmup):
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    samples_ms = []
    for _ in range(runs):
        t0 = time.perf_counter()
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        samples_ms.append((time.perf_counter() - t0) * 1000.0)
    samples_ms.sort()
    p50 = statistics.median(samples_ms)
    p95 = samples_ms[int(len(samples_ms) * 0.95)]
    return min(samples_ms), p50, p95


def main():
    if not BIN.exists():
        print(f"error: {BIN} not found; run `cargo build --release` first", file=sys.stderr)
        sys.exit(2)

    size_bytes = BIN.stat().st_size
    print(f"Binary size: {size_bytes:,} bytes ({size_bytes / 1024:.1f} KiB)")

    # Build a ~10 KB Markdown fixture by repeating human-corpus.md
    base = CORPUS.read_text()
    draft_10k = (base + "\n\n") * max(1, (10_240 // len(base)) + 1)
    draft_10k = draft_10k[:10_240]

    with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False) as tf:
        tf.write(draft_10k)
        tmp_path = tf.name

    try:
        t_min, t_p50, t_p95 = measure_cmd(["/usr/bin/true"])
        print(f"Baseline `/usr/bin/true` (100 runs): min={t_min:.2f} ms  p50={t_p50:.2f} ms  p95={t_p95:.2f} ms")

        c_min, c_p50, c_p95 = measure_cmd([str(BIN), "check", tmp_path])
        print(f"CLI check 10 KB MD text (100 runs): min={c_min:.2f} ms  p50={c_p50:.2f} ms  p95={c_p95:.2f} ms")

        j_min, j_p50, j_p95 = measure_cmd([str(BIN), "check", tmp_path, "--json"])
        print(f"CLI check 10 KB MD JSON (100 runs): min={j_min:.2f} ms  p50={j_p50:.2f} ms  p95={j_p95:.2f} ms")

        print()
        subprocess.run([str(BIN), "bench", tmp_path, "--iters", "2000"], check=True)
        subprocess.run([str(BIN), "bench", tmp_path, "--iters", "2000", "--plain"], check=True)
    finally:
        os.unlink(tmp_path)


if __name__ == "__main__":
    main()
