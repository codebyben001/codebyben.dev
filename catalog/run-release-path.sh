#!/usr/bin/env bash
# Trusted maintainer shell entrypoint; clears ambient environment before Node starts.
set -euo pipefail
script_dir="$(cd -- "${BASH_SOURCE[0]%/*}" && pwd -P)"
site="$(cd -- "$script_dir/.." && pwd -P)"
RELEASE_REPOS="${CODEBYBEN_REPOS:-$(cd -- "$site/.." && pwd -P)}"
physical_root="$(cd -- "$RELEASE_REPOS" && pwd -P)"
[[ "$RELEASE_REPOS" == "$physical_root" ]] || { echo "Use a physical absolute CODEBYBEN_REPOS" >&2; exit 1; }
source "$script_dir/release-bootstrap.sh"

mode="${1:-}"
[[ -n "$mode" ]] || { echo "Use path | benchmark | benchmark-check" >&2; exit 1; }
shift
release_bootstrap_init
node_bin="$(release_tool node)"
release_run_coordinator "$site" "$node_bin" catalog/release-preflight.mjs run
case "$mode" in
  path)
    release_run_coordinator "$site" "$node_bin" catalog/release-path.mjs "$@"
    ;;
  benchmark)
    release_run_coordinator "$site" "$node_bin" catalog/benchmark.mjs "$@"
    ;;
  benchmark-check)
    [[ "$#" -eq 0 ]] || { echo "benchmark-check takes no arguments" >&2; exit 1; }
    report="$RELEASE_PRIVATE_ROOT/tmp/benchmarks.json"
    release_run_coordinator "$site" "$node_bin" catalog/benchmark.mjs > "$report"
    release_run_clean "$site" "$node_bin" -e 'const fs=require("fs"); const a=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const b=JSON.parse(fs.readFileSync("catalog/public/benchmarks.json","utf8")); if (JSON.stringify(a)!==JSON.stringify(b)) { console.error("benchmark drifted"); process.exit(1); } console.log("benchmark matches");' "$report"
    ;;
  *) echo "Use path | benchmark | benchmark-check" >&2; exit 1 ;;
esac
