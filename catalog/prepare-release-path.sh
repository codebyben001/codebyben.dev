#!/usr/bin/env bash
# Install and build reviewed release-path checkouts using an existing trusted toolchain.
# The invoking shell/runner is trusted; use a clean shell if its startup environment is not.
set -euo pipefail

script_dir="$(cd -- "${BASH_SOURCE[0]%/*}" && pwd -P)"
site="$(cd -- "$script_dir/.." && pwd -P)"
root="${CODEBYBEN_REPOS:-$(cd -- "$site/.." && pwd -P)}"
physical_root="$(cd -- "$root" && pwd -P)"
[[ "$root" == "$physical_root" ]] || { echo "Use a physical absolute CODEBYBEN_REPOS" >&2; exit 1; }
RELEASE_REPOS="$root"
source "$script_dir/release-bootstrap.sh"

need() {
  if [ ! -d "$root/$1" ]; then
    echo "Missing $1 checkout at $root/$1" >&2
    exit 1
  fi
}
for name in hold runcard baton foundry agentscope tracecanvas casequay evalbench plugkit redline ctxpack; do
  need "$name"
done

release_bootstrap_init
node_bin="$(release_tool node)"
release_run_coordinator "$site" "$node_bin" catalog/release-preflight.mjs prepare
pnpm_bin="$(release_tool pnpm)"
npm_bin="$(release_tool npm)"
# Do not install/enable a package-manager shim globally. Toolchains must already exist.
release_run_clean "$site" "$pnpm_bin" --version
release_run_clean "$site" "$npm_bin" --version

release_run_clean "$site" "$pnpm_bin" install --frozen-lockfile
release_run_clean "$root/agentscope" "$pnpm_bin" install --frozen-lockfile
release_run_clean "$root/evalbench" "$pnpm_bin" install --frozen-lockfile
release_run_clean "$root/foundry" "$pnpm_bin" install --frozen-lockfile
release_run_clean "$root/foundry" "$pnpm_bin" run build
release_run_clean "$root/baton" "$npm_bin" ci
release_run_clean "$root/baton" "$npm_bin" run build
release_run_clean "$root/ctxpack" "$pnpm_bin" install --frozen-lockfile
release_run_clean "$root/ctxpack" "$pnpm_bin" build
release_run_clean "$root/redline" "$pnpm_bin" install --frozen-lockfile
release_run_clean "$root/redline" "$pnpm_bin" build
