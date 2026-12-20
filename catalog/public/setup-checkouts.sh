#!/usr/bin/env bash
set -euo pipefail

root="${1:-${CODEBYBEN_SETUP:-$PWD/codebyben}}"
mkdir -p "$root"
root="$(cd "$root" && pwd)"

clone_one() {
  local repo="$1"
  if [ -d "$root/$repo/.git" ]; then
    return 0
  fi
  if [ -e "$root/$repo" ]; then
    echo "Missing git checkout at $root/$repo" >&2
    return 1
  fi
  git clone "https://github.com/codebyben001/${repo}.git" "$root/$repo"
}

clone_one codebyben.dev
for name in ctxpack runcard baton foundry agentscope plugkit redline tracecanvas casequay hold evalbench; do
  clone_one "$name"
done

export CODEBYBEN_REPOS="$root"
echo "CODEBYBEN_REPOS=$CODEBYBEN_REPOS" >&2
echo "From $root/codebyben.dev run:" >&2
echo "  bash catalog/prepare-release-path.sh" >&2
echo "  node catalog/release-path.mjs" >&2
echo "  node catalog/benchmark.mjs" >&2
