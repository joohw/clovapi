#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tag=${1:?usage: build-release.sh vX.Y.Z}
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
version=${tag#v}
[[ "$version" == "$(node -p "require('./npm/package.json').version")" ]]
grep -Fq "Version = \"$version\"" core/internal/buildinfo/buildinfo.go
test -s core/internal/webui/dist/index.html
commit=$(git rev-parse HEAD)
date=$(git show -s --format=%cI HEAD)
pkg=github.com/clovapi/switcher/internal/buildinfo
flags="-s -w -X $pkg.Version=$version -X $pkg.Commit=$commit -X $pkg.Date=$date"
mkdir -p build/release
for os in linux darwin windows; do
  for arch in amd64 arm64; do
    dir="npm/vendor/$os-$arch"
    name=clovapi
    ldflags="$flags"
    if [[ $os == windows ]]; then
      name=clovapi.exe
      ldflags+=" -H=windowsgui"
    fi
    mkdir -p "$dir"
    echo "Building $os/$arch"
    CGO_ENABLED=0 GOOS=$os GOARCH=$arch go -C core build -trimpath -ldflags "$ldflags" -o "../$dir/$name" ./cmd
    if [[ $os != windows ]]; then
      tar -czf "build/release/clovapi_${version}_${os}_${arch}.tar.gz" -C "$dir" "$name"
    fi
  done
done
# Preserve executable modes across CI jobs and keep the npm payload separate from R2.
tar -cf build/vendor.tar -C npm vendor
