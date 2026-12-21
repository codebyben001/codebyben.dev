#!/usr/bin/env bash
set -euo pipefail
cache="${XDG_CACHE_HOME:-$HOME/.cache}/codebyben-factory"
if [ ! -f "$cache/bin/factory.mjs" ]; then
  rm -rf "$cache"
  git clone --depth 1 https://github.com/codebyben001/factory.git "$cache"
fi
exec node "$cache/bin/factory.mjs" init "$@"
