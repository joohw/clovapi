#!/usr/bin/env bash
set -euo pipefail
tag=${1:?usage: publish-r2.sh vX.Y.Z}
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
version=${tag#v}
cd "$(dirname "$0")/../build/release"
prefix=${R2_ARTIFACT_PREFIX:-clovapi}
prefix=${prefix%/}
[[ "$prefix" == clovapi ]] || { echo "Unexpected R2 prefix for downloads.clovapi.com" >&2; exit 1; }
public=https://downloads.clovapi.com/clovapi
: "${R2_ACCOUNT_ID:?}" "${R2_BUCKET:?}" "${AWS_ACCESS_KEY_ID:?}" "${AWS_SECRET_ACCESS_KEY:?}"
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required
r2() {
  aws --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com" s3api "$@"
}

assets=()
for arch in amd64 arm64; do
  base=clovapi_${version}
  assets+=("${base}_windows_${arch}_setup.exe" "${base}_darwin_${arch}.dmg"
           "${base}_darwin_${arch}.tar.gz" "${base}_linux_${arch}.tar.gz")
done
for file in "${assets[@]}"; do test -s "$file"; done
sha256sum "${assets[@]}" > checksums.txt

# Never advance the marker before the public endpoint serves the complete set.
current=$(curl --fail --silent --show-error --retry 3 "$public/latest.txt")
[[ "$current" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ "$(printf '%s\n' "$current" "$tag" | sort -V | tail -1)" == "$tag" ]] || { echo "Refusing to downgrade $current"; exit 1; }
if [[ "$current" == "$tag" ]]; then
  curl -fsS "$public/$tag/checksums.txt" | cmp - checksums.txt
  echo "Already published $tag"
  exit 0
fi
for file in "${assets[@]}" checksums.txt; do
  echo "Uploading $file"
  r2 put-object --bucket "$R2_BUCKET" --key "$prefix/$tag/$file" --body "$file" \
    --content-type application/octet-stream --content-disposition "attachment; filename=\"$file\"" \
    --cache-control 'public, max-age=31536000, immutable' >/dev/null
done
verify=$(mktemp -d)
trap 'rm -rf -- "$verify"' EXIT
for file in "${assets[@]}" checksums.txt; do
  curl -fsS --retry 3 "$public/$tag/$file" -o "$verify/$file"
  cmp "$file" "$verify/$file"
  echo "Verified $file"
done
printf '%s' "$tag" > latest.txt
r2 put-object --bucket "$R2_BUCKET" --key "$prefix/latest.txt" --body latest.txt \
  --content-type text/plain --cache-control 'no-store' >/dev/null
curl -fsS --retry 3 "$public/latest.txt" | cmp - latest.txt
echo "Published $tag on R2"
