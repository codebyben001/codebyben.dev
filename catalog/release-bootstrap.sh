# Internal helper. Source from a trusted maintainer shell/CI runner.
# PATH entries identify a trusted, already installed toolchain, not a sandbox.
release_directory_identity() {
  /usr/bin/stat -c '%d:%i' "$1" 2>/dev/null || /usr/bin/stat -f '%d:%i' "$1"
}

release_bootstrap_init() {
  local entry candidate
  local -a entries
  RELEASE_CLEAN_PATH=""
  IFS=: read -r -a entries <<< "${PATH:-}"
  for entry in "${entries[@]}"; do
    [[ "$entry" == /* && -d "$entry" ]] || continue
    candidate="$(cd -- "$entry" && pwd -P)" || return 1
    case ":$RELEASE_CLEAN_PATH:" in
      *":$candidate:"*) continue ;;
    esac
    RELEASE_CLEAN_PATH="${RELEASE_CLEAN_PATH:+$RELEASE_CLEAN_PATH:}$candidate"
  done
  [[ -n "$RELEASE_CLEAN_PATH" ]] || { echo "No trusted absolute toolchain PATH entries" >&2; return 1; }

  RELEASE_PRIVATE_ROOT="$(/usr/bin/mktemp -d "$(cd /tmp && pwd -P)/codebyben-release-bootstrap.XXXXXX")" || return 1
  RELEASE_PRIVATE_ID="$(release_directory_identity "$RELEASE_PRIVATE_ROOT")" || return 1
  trap release_bootstrap_cleanup EXIT
  /bin/chmod 700 "$RELEASE_PRIVATE_ROOT"
  /bin/mkdir -m 700 "$RELEASE_PRIVATE_ROOT/home" "$RELEASE_PRIVATE_ROOT/tmp"
}

release_bootstrap_cleanup() {
  local status=$?
  trap - EXIT
  if [[ -d "$RELEASE_PRIVATE_ROOT" && ! -L "$RELEASE_PRIVATE_ROOT" && -O "$RELEASE_PRIVATE_ROOT" ]] &&
     [[ "$(release_directory_identity "$RELEASE_PRIVATE_ROOT")" == "$RELEASE_PRIVATE_ID" ]]; then
    /bin/rm -rf -- "$RELEASE_PRIVATE_ROOT" || status=1
  else
    echo "Private release temporary directory changed; refused cleanup" >&2
    status=1
  fi
  exit "$status"
}

release_tool() {
  local candidate
  candidate="$(PATH="$RELEASE_CLEAN_PATH" type -P "$1")" ||
    { echo "Use an already installed trusted $1; this helper does not install toolchains" >&2; return 1; }
  [[ "$candidate" == /* && -x "$candidate" ]] ||
    { echo "Trusted executable unavailable: $1" >&2; return 1; }
  printf '%s\n' "$candidate"
}

release_run_clean() {
  local dir="$1"
  shift
  (
    cd -- "$dir"
    /usr/bin/env -i \
      PATH="$RELEASE_CLEAN_PATH" \
      HOME="$RELEASE_PRIVATE_ROOT/home" \
      TMPDIR="$RELEASE_PRIVATE_ROOT/tmp" \
      TMP="$RELEASE_PRIVATE_ROOT/tmp" \
      TEMP="$RELEASE_PRIVATE_ROOT/tmp" \
      LANG=C.UTF-8 LC_ALL=C.UTF-8 TZ=UTC NO_COLOR=1 FORCE_COLOR=0 \
      PYTHONNOUSERSITE=1 PYTHONDONTWRITEBYTECODE=1 \
      COREPACK_ENABLE_DOWNLOAD_PROMPT=0 COREPACK_ENABLE_NETWORK=0 COREPACK_ENABLE_AUTO_PIN=0 \
      npm_config_update_notifier=false \
      "$@"
  )
}

# Only the trusted coordinator needs the selected checkout root. Dependency
# installers and sibling subprocesses do not receive that host path variable.
release_run_coordinator() {
  local dir="$1"
  shift
  release_run_clean "$dir" /usr/bin/env CODEBYBEN_REPOS="$RELEASE_REPOS" "$@"
}
