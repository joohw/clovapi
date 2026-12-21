#!/usr/bin/env sh
set -eu

DEFAULT_R2_BASE_ROOT="https://downloads.clovapi.com/clovapi"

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
  raw="$(printf '%s' "$1" | tr -d '\r')"
  version="${raw#v}"
  printf '%s\n' "$version" | awk 'NR != 1 || !/^[0-9]+\.[0-9]+\.[0-9]+$/ {exit 1}' || fail "invalid release version"
  printf 'v%s' "$version"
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

main() {
  need_cmd curl
  need_cmd awk
  need_cmd tar

  os_name="$(detect_os)"
  arch_name="$(detect_arch)"
  root="$(trim_trailing_slash "${CLOVAPI_CLI_BASE_URL:-${CLOVAPI_R2_BASE_ROOT:-$DEFAULT_R2_BASE_ROOT}}")"
  version="${CLOVAPI_VERSION:-}"
  if [ -z "$version" ]; then
    version="$(curl -fsSL "${CLOVAPI_CLI_LATEST_URL:-$root/latest.txt}")" || fail "cannot read latest release"
  fi
  version_tag="$(normalize_tag "$version")"
  artifact_version="${version_tag#v}"
  archive_name="clovapi_${artifact_version}_${os_name}_${arch_name}.tar.gz"

  temp_dir="$(mktemp -d 2>/dev/null || mktemp -d -t clovapi-install)"
  trap 'rm -rf "$temp_dir"' EXIT INT TERM

  checksum_file="$temp_dir/checksums.txt"
  archive_file="$temp_dir/$archive_name"

  base="$root/$version_tag"
  log "downloading $archive_name from $base"
  curl -fsSL "$base/checksums.txt" -o "$checksum_file"
  curl -fsSL "$base/$archive_name" -o "$archive_file"

  expected_sha="$(awk -v n="$archive_name" '$2==n || $2=="*"n {print $1}' "$checksum_file")"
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
