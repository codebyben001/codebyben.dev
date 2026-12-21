#!/usr/bin/env bash
set -euo pipefail

owned_url="https://github.com/codebyben001/factory.git"
owned_norm="https://github.com/codebyben001/factory"
ref="${FACTORY_REF:-main}"

die() {
  printf "%s\n" "$1" >&2
  exit 1
}

leave_alone() {
  printf "%s\n" "$1" >&2
  printf "Left %s unchanged. Inspect that directory and move it aside before cloning %s again.\n" "$cache" "$owned_url" >&2
  exit 1
}

if [ -z "${XDG_CACHE_HOME:-}" ] && [ -z "${HOME:-}" ]; then
  die "HOME or XDG_CACHE_HOME must be set."
fi

cache="${XDG_CACHE_HOME:-$HOME/.cache}/codebyben-factory"

case "$ref" in
  ""|-*|*..*|*" "*|*"~"*|*"^"*|*":"*|*"?"*|*"*"*|*"["*|*"\\"*)
    die "FACTORY_REF is not a safe revision name."
    ;;
esac

normalize_origin() {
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

verify_checkout() {
  local dir="$1"
  local cli="$dir/bin/factory.mjs"
  if [ -L "$dir" ]; then
    leave_alone "Factory cache is a symlink."
  fi
  if [ ! -d "$dir" ]; then
    leave_alone "Factory cache path exists and is not a directory."
  fi
  if [ ! -e "$dir/.git" ]; then
    leave_alone "Factory cache is incomplete."
  fi
  if [ ! -f "$cli" ] || [ -L "$cli" ]; then
    leave_alone "Factory cache is incomplete."
  fi
  local origin head requested dirty
  origin="$(git -C "$dir" config --get remote.origin.url 2>/dev/null)" || leave_alone "Factory cache has no origin remote."
  if [ "$(normalize_origin "$origin")" != "$owned_norm" ]; then
    leave_alone "Factory cache origin is not $owned_url."
  fi
  dirty="$(git -C "$dir" status --porcelain --untracked-files=all)" || leave_alone "Factory cache could not be inspected."
  if [ -n "$dirty" ]; then
    leave_alone "Factory cache has local changes."
  fi
  head="$(git -C "$dir" rev-parse HEAD)" || leave_alone "Factory cache revision could not be read."
  if [ -n "${FACTORY_REF+x}" ]; then
    requested="$(git -C "$dir" rev-parse --verify "${ref}^{commit}" 2>/dev/null)" || leave_alone "Factory cache does not contain the requested ref."
    if [ "$head" != "$requested" ]; then
      leave_alone "Factory cache is not at the requested ref."
    fi
  fi
  printf "%s\n" "$head"
}

run_cli() {
  exec node "$1/bin/factory.mjs" init "${@:2}"
}

if [ -e "$cache" ] || [ -L "$cache" ]; then
  rev="$(verify_checkout "$cache")"
  printf "Reusing Factory checkout at %s\n" "$rev" >&2
  run_cli "$cache" "$@"
fi

parent="${cache%/*}"
if [ "$parent" = "$cache" ]; then
  die "Factory cache path is not usable."
fi
mkdir -p "$parent"
tmp="$(mktemp -d "$parent/.codebyben-factory.XXXXXX")"
if ! git clone --depth 1 --branch "$ref" "$owned_url" "$tmp/checkout"; then
  rm -rf "$tmp"
  die "Could not clone $owned_url. Cache path $cache was left absent."
fi
if ! origin="$(git -C "$tmp/checkout" config --get remote.origin.url 2>/dev/null)" || [ "$(normalize_origin "$origin")" != "$owned_norm" ]; then
  rm -rf "$tmp"
  die "Fresh Factory clone did not come from $owned_url. Cache path $cache was left absent."
fi
if [ ! -f "$tmp/checkout/bin/factory.mjs" ] || [ -L "$tmp/checkout/bin/factory.mjs" ]; then
  rm -rf "$tmp"
  die "Fresh Factory clone is incomplete. Cache path $cache was left absent."
fi
if [ -e "$cache" ] || [ -L "$cache" ]; then
  rm -rf "$tmp"
  leave_alone "Factory cache appeared during clone."
fi
mv "$tmp/checkout" "$cache"
rm -rf "$tmp"
run_cli "$cache" "$@"
