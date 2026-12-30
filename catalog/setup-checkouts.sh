#!/usr/bin/env bash

codebyben_normalize_origin() {
  local url="$1"
  while [ "${url%/}" != "$url" ]; do
    url="${url%/}"
  done
  case "$url" in
    https://*@*|http://*)
      return 1
      ;;
    ssh://git@github.com/*) url="https://github.com/${url#ssh://git@github.com/}" ;;
    git@github.com:*) url="https://github.com/${url#git@github.com:}" ;;
  esac
  url="${url%.git}"
  printf "%s\n" "$url"
}

codebyben_release_pin() {
  case "$1" in
    ctxpack) printf "%s\n" "023dc3bfc62bb98383c6bea5f290a3477762e8e0" ;;
    runcard) printf "%s\n" "e13298b8fe3e1b145364b7c5be2445c7b2b9d5ea" ;;
    baton) printf "%s\n" "840b1022f65521be5920a6777b9fefcc83b279f9" ;;
    foundry) printf "%s\n" "67dab0e3f17db55a8c0c7ceaaaef276fc2450a0c" ;;
    agentscope) printf "%s\n" "159951edb8b17ed136a82cdf94e22090008bb838" ;;
    plugkit) printf "%s\n" "c349b86d3cf3de1c3573ea5df633696877ba669f" ;;
    redline) printf "%s\n" "a407c72d87dd385c52998de55c4678e2d8431215" ;;
    tracecanvas) printf "%s\n" "fef82b342fee9b636fe5e8d3e23801a5b0f81344" ;;
    casequay) printf "%s\n" "11f34e824df4001a73f21dd564b5ffd7864bc283" ;;
    hold) printf "%s\n" "c0447cd32dc1dcd5f4a44978c302023a0a95c3f1" ;;
    evalbench) printf "%s\n" "f7546d047600957eb2ced90df2b4bff11654cca2" ;;
  esac
}

codebyben_setup_main() {
  local all=0
  local root=""
  local arg
  for arg in "$@"; do
    case "$arg" in
      --all) all=1 ;;
      --*)
        printf "Unknown flag: %s\n" "$arg" >&2
        return 1
        ;;
      *)
        if [ -n "$root" ]; then
          printf "Unexpected argument: %s\n" "$arg" >&2
          return 1
        fi
        root="$arg"
        ;;
    esac
  done

  root="${root:-${CODEBYBEN_SETUP:-$PWD/codebyben}}"
  mkdir -p "$root" || return 1
  root="$(cd "$root" && pwd)" || return 1

  local repos=(
    codebyben.dev
    ctxpack
    runcard
    baton
    foundry
    agentscope
    plugkit
    redline
    tracecanvas
    casequay
    hold
    evalbench
  )
  if [ "$all" -eq 1 ]; then
    repos+=(factory docket hitch)
  fi

  local repo dest expected origin normalized pin head
  for repo in "${repos[@]}"; do
    dest="$root/$repo"
    expected="https://github.com/codebyben001/${repo}"
    pin="$(codebyben_release_pin "$repo")"
    if [ -e "$dest" ] || [ -L "$dest" ]; then
      if [ -L "$dest" ] || [ ! -d "$dest" ]; then
        printf "Existing path is not a git checkout: %s\n" "$dest" >&2
        return 1
      fi
      if ! git -C "$dest" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
        printf "Existing path is not a git checkout: %s\n" "$dest" >&2
        return 1
      fi
      origin="$(git -C "$dest" config --get remote.origin.url 2>/dev/null || true)"
      if ! normalized="$(codebyben_normalize_origin "$origin")" || [ "$normalized" != "$expected" ]; then
        printf "Refusing %s: origin is not the expected https://github.com/codebyben001/%s.git (URL redacted)\n" "$dest" "$repo" >&2
        return 1
      fi
      if [ -n "$pin" ]; then
        head="$(git -C "$dest" rev-parse --verify --quiet HEAD 2>/dev/null || true)"
        if [ "$head" != "$pin" ]; then
          printf "Left %s unchanged. It is not at the reviewed release commit. To use that commit in a fresh dedicated checkout, run:\n" "$dest" >&2
          printf "  git -C %q checkout --detach %s\n" "$dest" "$pin" >&2
        fi
      fi
      continue
    fi
    if ! git clone "https://github.com/codebyben001/${repo}.git" "$dest"; then
      printf "Could not clone https://github.com/codebyben001/%s.git\n" "$repo" >&2
      return 1
    fi
    origin="$(git -C "$dest" config --get remote.origin.url 2>/dev/null || true)"
    if ! normalized="$(codebyben_normalize_origin "$origin")" || [ "$normalized" != "$expected" ]; then
      printf "Cloned %s from an unexpected origin (URL redacted).\n" "$dest" >&2
      return 1
    fi
    if [ -n "$pin" ] && ! git -C "$dest" checkout --quiet --detach "$pin"; then
      printf "Could not check out reviewed commit %s for %s\n" "$pin" "$repo" >&2
      return 1
    fi
  done

  export CODEBYBEN_REPOS="$root"
  printf "CODEBYBEN_REPOS=%s\n" "$CODEBYBEN_REPOS" >&2
  printf "From %s/codebyben.dev run:\n" "$root" >&2
  printf "  bash catalog/prepare-release-path.sh\n" >&2
  printf "  bash catalog/run-release-path.sh path\n" >&2
  printf "  bash catalog/run-release-path.sh benchmark\n" >&2
}

if (return 0 2>/dev/null); then
  codebyben_setup_main "$@"
  codebyben_setup_status=$?
  unset -f codebyben_normalize_origin codebyben_release_pin codebyben_setup_main
  if [ "$codebyben_setup_status" -eq 0 ]; then
    unset codebyben_setup_status
    return 0
  fi
  unset codebyben_setup_status
  return 1
else
  set -euo pipefail
  codebyben_setup_main "$@"
fi
