#!/usr/bin/env bash
# Install and build the checkouts the release path runs. Safe to rerun.
set -euo pipefail

root="${CODEBYBEN_REPOS:-$(cd "$(dirname "$0")/../.." && pwd)}"
site="$(cd "$(dirname "$0")/.." && pwd)"

need() {
  if [ ! -d "$root/$1" ]; then
    echo "Missing $1 checkout at $root/$1" >&2
    exit 1
  fi
}

for name in hold runcard baton foundry agentscope tracecanvas casequay evalbench plugkit redline ctxpack; do
  need "$name"
done

corepack enable >/dev/null 2>&1 || true

(
  cd "$site"
  pnpm install --frozen-lockfile
)
(
  cd "$root/agentscope"
  pnpm install --frozen-lockfile
)
(
  cd "$root/evalbench"
  pnpm install --frozen-lockfile
)
(
  cd "$root/foundry"
  pnpm install --frozen-lockfile
  pnpm run build
)
(
  cd "$root/baton"
  npm ci
  npm run build
)
(
  cd "$root/ctxpack"
  pnpm install --frozen-lockfile
  pnpm build
)
(
  cd "$root/redline"
  pnpm install --frozen-lockfile
  pnpm build
)
