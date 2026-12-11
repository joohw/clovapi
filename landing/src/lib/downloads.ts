export const RELEASE_VERSION = "0.2.24";
export const RELEASE_TAG = `v${RELEASE_VERSION}`;

const GITHUB_RELEASE_BASE = `https://github.com/joohw/clovapi/releases/download/${RELEASE_TAG}`;

export type DesktopDownloadUrls = {
  macArm64: string;
  macAmd64: string;
  windowsAmd64: string;
  windowsArm64: string;
  linuxAmd64: string;
  linuxArm64: string;
  installScript: string;
  mac: string;
  windows: string;
  linux: string;
};

export function getDesktopDownloadUrls(): DesktopDownloadUrls {
  const macArm64 = `${GITHUB_RELEASE_BASE}/clovapi_${RELEASE_VERSION}_darwin_arm64.tar.gz`;
  const macAmd64 = `${GITHUB_RELEASE_BASE}/clovapi_${RELEASE_VERSION}_darwin_amd64.tar.gz`;
  const windowsAmd64 = `${GITHUB_RELEASE_BASE}/clovapi_${RELEASE_VERSION}_windows_amd64.zip`;
  const windowsArm64 = `${GITHUB_RELEASE_BASE}/clovapi_${RELEASE_VERSION}_windows_arm64.zip`;
  const linuxAmd64 = `${GITHUB_RELEASE_BASE}/clovapi_${RELEASE_VERSION}_linux_amd64.tar.gz`;
  const linuxArm64 = `${GITHUB_RELEASE_BASE}/clovapi_${RELEASE_VERSION}_linux_arm64.tar.gz`;

  return {
    macArm64,
    macAmd64,
    windowsAmd64,
    windowsArm64,
    linuxAmd64,
    linuxArm64,
    installScript: "/install.sh",
    mac: macArm64,
    windows: windowsAmd64,
    linux: "/install.sh",
  };
}
