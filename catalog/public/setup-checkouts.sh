#!/usr/bin/env bash

codebyben_normalize_origin() {
  local url="$1"
  while [ "${url%/}" != "$url" ]; do
    url="${url%/}"
  done
  case "$url" in
    https://*@github.com/*) url="https://github.com/${url#*@github.com/}" ;;
    http://*@github.com/*) url="https://github.com/${url#*@github.com/}" ;;
    ssh://git@github.com/*) url="https://github.com/${url#ssh://git@github.com/}" ;;
    git@github.com:*) url="https://github.com/${url#git@github.com:}" ;;
    http://github.com/*) url="https://github.com/${url#http://github.com/}" ;;
  esac
  url="${url%.git}"
  printf "%s\n" "$url"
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

  local repo dest expected origin
  for repo in "${repos[@]}"; do
    dest="$root/$repo"
    expected="https://github.com/codebyben001/${repo}"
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
      if [ "$(codebyben_normalize_origin "$origin")" != "$expected" ]; then
        printf "Refusing %s: origin is not https://github.com/codebyben001/%s.git\n" "$dest" "$repo" >&2
        return 1
      fi
      continue
    fi
    if ! git clone "https://github.com/codebyben001/${repo}.git" "$dest"; then
      printf "Could not clone https://github.com/codebyben001/%s.git\n" "$repo" >&2
      return 1
    fi
    origin="$(git -C "$dest" config --get remote.origin.url 2>/dev/null || true)"
    if [ "$(codebyben_normalize_origin "$origin")" != "$expected" ]; then
      printf "Cloned %s from an unexpected origin.\n" "$dest" >&2
      return 1
    fi
  done

  export CODEBYBEN_REPOS="$root"
  printf "CODEBYBEN_REPOS=%s\n" "$CODEBYBEN_REPOS" >&2
  printf "From %s/codebyben.dev run:\n" "$root" >&2
  printf "  bash catalog/prepare-release-path.sh\n" >&2
  printf "  node catalog/release-path.mjs\n" >&2
  printf "  node catalog/benchmark.mjs\n" >&2
}

if (return 0 2>/dev/null); then
  codebyben_setup_main "$@"
  codebyben_setup_status=$?
  unset -f codebyben_normalize_origin codebyben_setup_main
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
