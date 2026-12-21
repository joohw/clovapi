#!/usr/bin/env bash
set -euo pipefail

# Run on macOS from any directory. The release tag supplies the app version.
version=${1:?usage: package-macos.sh VERSION ARCH}
version=${version#v}
arch=${2:?usage: package-macos.sh VERSION ARCH}
case "$arch" in
  amd64|arm64) ;;
  *) echo "Unsupported architecture: $arch" >&2; exit 1 ;;
esac
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+([+-][0-9A-Za-z.-]+)?$ ]]; then
  echo "Invalid release version: $version" >&2
  exit 1
fi

root=$(cd "$(dirname "$0")/.." && pwd)
out="$root/core/dist/macos"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
app="$stage/Clovapi.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$out"

commit=$(git -C "$root" rev-parse HEAD)
date=$(git -C "$root" show -s --format=%cI HEAD)
ldflags="-s -w -X github.com/clovapi/switcher/internal/buildinfo.Version=$version -X github.com/clovapi/switcher/internal/buildinfo.Commit=$commit -X github.com/clovapi/switcher/internal/buildinfo.Date=$date"
(cd "$root/core" && CGO_ENABLED=0 GOOS=darwin GOARCH="$arch" go build -ldflags "$ldflags" -o "$app/Contents/MacOS/clovapi" ./cmd)

# Apple bundle versions must be numeric; retain the full version for display.
bundle_version=${version%%[+-]*}
cat > "$app/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>com.clovapi.app</string>
  <key>CFBundleName</key><string>Clovapi</string>
  <key>CFBundleExecutable</key><string>clovapi</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$bundle_version</string>
  <key>CFBundleVersion</key><string>$bundle_version</string>
  <key>CFBundleGetInfoString</key><string>Clovapi $version</string>
  <key>CFBundleIconFile</key><string>Clovapi</string>
  <key>LSUIElement</key><true/>
</dict></plist>
EOF

iconset="$stage/Clovapi.iconset"
mkdir -p "$iconset"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$root/core/internal/tray/assets/icon.png" --out "$iconset/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z "$double" "$double" "$root/core/internal/tray/assets/icon.png" --out "$iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$iconset" -o "$app/Contents/Resources/Clovapi.icns"
rm -rf "$iconset"
codesign --force --deep --sign - "$app"
ln -s /Applications "$stage/Applications"
hdiutil create -volname "Clovapi $version" -srcfolder "$stage" -ov -format UDZO "$out/clovapi_${version}_darwin_${arch}.dmg"
