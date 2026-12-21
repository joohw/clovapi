#!/usr/bin/env sh
set -eu

REPO_SLUG="joohw/clovapi"
GITHUB_DOWNLOAD_ROOT="https://github.com/$REPO_SLUG/releases/download"
DEFAULT_R2_BASE_ROOT="https://downloads.clovapi.com/clovapi"
FALLBACK_VERSION_TAG="v0.2.24"

log() {
  printf '%s\n' "[clovapi install] $*" >&2
}

fail() {
  printf '%s\n' "[clovapi install] error: $*" >&2
  exit 1
}

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || fail "missing required command: $1"
}

trim_trailing_slash() {
  printf '%s' "$1" | sed 's:/*$::'
}

normalize_tag() {
  cleaned="$(printf '%s' "$1" | tr -d '\r\n' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
  case "$cleaned" in
    "") return 1 ;;
    v*) printf '%s' "$cleaned" ;;
    *) printf 'v%s' "$cleaned" ;;
  esac
}

detect_os() {
  os_name="$(uname -s | tr '[:upper:]' '[:lower:]')"
  case "$os_name" in
    linux*) printf '%s' "linux" ;;
    darwin*) printf '%s' "darwin" ;;
    *) fail "unsupported OS: $os_name" ;;
  esac
}

detect_arch() {
  arch_name="$(uname -m)"
  case "$arch_name" in
    x86_64|amd64) printf '%s' "amd64" ;;
    arm64|aarch64) printf '%s' "arm64" ;;
    *) fail "unsupported arch: $arch_name" ;;
  esac
}

sha256_of_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
    return
  fi
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
    return
  fi
  if command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "$1" | awk '{print $2}'
    return
  fi
  fail "no sha256 tool found (need sha256sum/shasum/openssl)"
}

resolve_github_latest_tag() {
  effective_url="$(curl -fsSL -o /dev/null -w '%{url_effective}' "https://github.com/$REPO_SLUG/releases/latest" 2>/dev/null || true)"
  case "$effective_url" in
    */releases/tag/*)
      redirect_tag="${effective_url##*/releases/tag/}"
      if normalize_tag "$redirect_tag"; then
        return 0
      fi
      ;;
  esac

  api_tag="$(curl -fsSL "https://api.github.com/repos/$REPO_SLUG/releases/latest" 2>/dev/null | sed -n 's/.*"tag_name":[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1 || true)"
  if [ -n "$api_tag" ] && normalize_tag "$api_tag"; then
    return 0
  fi

  return 1
}

resolve_version_tag() {
  if [ -n "${CLOVAPI_VERSION:-}" ]; then
    normalize_tag "$CLOVAPI_VERSION" || fail "invalid CLOVAPI_VERSION: $CLOVAPI_VERSION"
    return
  fi

  if [ -n "${1:-}" ]; then
    latest_url="$1/latest.txt"
    log "resolving latest version from $latest_url"
    latest_value="$(curl -fsSL "$latest_url" 2>/dev/null || true)"
    if [ -n "$latest_value" ] && normalize_tag "$latest_value"; then
      return
    fi
  fi

  log "resolving latest release from GitHub ($REPO_SLUG)"
  if gh_tag="$(resolve_github_latest_tag)"; then
    printf '%s' "$gh_tag"
    return
  fi

  log "falling back to release $FALLBACK_VERSION_TAG"
  printf '%s' "$FALLBACK_VERSION_TAG"
}

main() {
  need_cmd curl
  need_cmd awk
  need_cmd tar

  os_name="$(detect_os)"
  arch_name="$(detect_arch)"

  custom_base="${CLOVAPI_CLI_BASE_URL:-}"
  custom_r2_root="${CLOVAPI_R2_BASE_ROOT:-}"

  if [ -n "$custom_base" ]; then
    trimmed_custom="$(trim_trailing_slash "$custom_base")"
    version_tag="$(resolve_version_tag "$trimmed_custom")"
    source_bases="$trimmed_custom"
  else
    version_tag="$(resolve_version_tag "")"
    if [ -n "$custom_r2_root" ]; then
      source_bases="$(trim_trailing_slash "$custom_r2_root") $GITHUB_DOWNLOAD_ROOT"
    else
      source_bases="$GITHUB_DOWNLOAD_ROOT $DEFAULT_R2_BASE_ROOT"
    fi
  fi

  artifact_version="${version_tag#v}"
  archive_name="clovapi_${artifact_version}_${os_name}_${arch_name}.tar.gz"

  temp_dir="$(mktemp -d 2>/dev/null || mktemp -d -t clovapi-install)"
  trap 'rm -rf "$temp_dir"' EXIT INT TERM

  checksum_file="$temp_dir/checksums.txt"
  archive_file="$temp_dir/$archive_name"

  downloaded=""
  for base_root in $source_bases; do
    selected_base="$base_root/$version_tag"
    checksum_url="$selected_base/checksums.txt"
    archive_url="$selected_base/$archive_name"

    log "downloading checksums from $checksum_url"
    if ! curl -fsSL "$checksum_url" -o "$checksum_file"; then
      log "source failed for $checksum_url, trying next source"
      continue
    fi

    log "downloading archive from $archive_url"
    if ! curl -fsSL "$archive_url" -o "$archive_file"; then
      log "source failed for $archive_url, trying next source"
      continue
    fi

    downloaded="$selected_base"
    break
  done

  [ -n "$downloaded" ] || fail "failed to download $archive_name for $version_tag from configured sources"

  expected_sha="$(awk -v n="$archive_name" '$2==n {print $1}' "$checksum_file")"
  [ -n "$expected_sha" ] || fail "checksum entry not found for $archive_name"

  actual_sha="$(sha256_of_file "$archive_file")"
  [ "$expected_sha" = "$actual_sha" ] || fail "checksum mismatch for $archive_name"

  tar -xzf "$archive_file" -C "$temp_dir" || fail "failed to extract archive"
  [ -f "$temp_dir/clovapi" ] || fail "binary not found in archive"
  chmod +x "$temp_dir/clovapi"

  install_dir="${CLOVAPI_INSTALL_DIR:-}"
  if [ -z "$install_dir" ]; then
    if [ -w "/usr/local/bin" ]; then
      install_dir="/usr/local/bin"
    else
      install_dir="$HOME/.local/bin"
    fi
  fi
  mkdir -p "$install_dir"
  cp "$temp_dir/clovapi" "$install_dir/clovapi"
  chmod +x "$install_dir/clovapi"

  case ":$PATH:" in
    *":$install_dir:"*) ;;
    *)
      log "installed to $install_dir/clovapi"
      log "add to PATH if needed: export PATH=\"$install_dir:\$PATH\""
      ;;
  esac

  log "install complete ($("$install_dir/clovapi" version 2>/dev/null || true))"
}

main "$@"
