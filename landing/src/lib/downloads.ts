// The Worker resolves the current R2 tag at click time, including for old open tabs.
export const desktopDownloads = {
  macArm64: "/download/darwin-arm64",
  macAmd64: "/download/darwin-amd64",
  windowsAmd64: "/download/windows-amd64",
  windowsArm64: "/download/windows-arm64",
  installScript: "/install.sh",
} as const;
