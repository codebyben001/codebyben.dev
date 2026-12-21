#!/usr/bin/env python3
"""Serve catalog/public with extensionless paths, for local review."""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "public"


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path: str) -> str:
        raw = path.split("?", 1)[0]
        rel = raw.lstrip("/")
        candidate = ROOT / rel
        if candidate.is_dir() and (candidate / "index.html").exists():
            return str(candidate / "index.html")
        if raw != "/" and not candidate.exists() and (ROOT / f"{rel}.html").exists():
            return str(ROOT / f"{rel}.html")
        if raw.endswith("/") and (ROOT / rel / "index.html").exists():
            return str(ROOT / rel / "index.html")
        if not rel:
            return str(ROOT / "index.html")
        return str(candidate)

    def log_message(self, format: str, *args: object) -> None:
        return


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 4177), Handler).serve_forever()
