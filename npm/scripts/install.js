const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const pkg = require("../package.json");
const {
  cliBinDir,
  cliBinPath,
  cliInstallLockPath,
  cliVersionMetaPath,
  vendorBinPath,
} = require("./paths");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withInstallLock(fn) {
  fs.mkdirSync(cliBinDir(), { recursive: true });
  const lockPath = cliInstallLockPath();
  let fd = null;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      fd = fs.openSync(lockPath, "wx");
      break;
    } catch (error) {
      if (error && error.code === "EEXIST") {
        await sleep(100);
        continue;
      }
      throw error;
    }
  }
  if (fd == null) {
    throw new Error(`timed out waiting for install lock: ${lockPath}`);
  }
  try {
    return await fn();
  } finally {
    fs.closeSync(fd);
    try {
      fs.unlinkSync(lockPath);
    } catch {
      // Best-effort cleanup; a future install will retry until the file disappears.
    }
  }
}

function installBinary(sourcePath, targetPath) {
  const staged = path.join(cliBinDir(), `.clovapi-install-${process.pid}`);
  const previous = targetPath + ".previous";
  fs.copyFileSync(sourcePath, staged);
  let moved = false;
  try {
    fs.chmodSync(staged, 0o755);
    // A running Windows image can be renamed, but cannot be overwritten.
    // The new clovapi process verifies and takes over the old listener on start.
    if (process.platform === "win32" && fs.existsSync(targetPath)) {
      fs.renameSync(targetPath, previous);
      moved = true;
    }
    fs.renameSync(staged, targetPath);
  } catch (error) {
    if (moved) fs.renameSync(previous, targetPath);
    fs.rmSync(staged, { force: true });
    throw error;
  }
  if (moved) {
    try {
      fs.rmSync(previous, { force: true });
    } catch (error) {
      if (error.code !== "EPERM" && error.code !== "EBUSY") throw error;
    }
  }
}

function writeVersionMeta(version) {
  fs.writeFileSync(cliVersionMetaPath(), `${String(version || "").trim()}\n`, { mode: 0o600 });
}

function installUserService() {
  if (process.env.CI || process.env.CLOVAPI_SKIP_SERVICE_INSTALL === "1") {
    return;
  }
  const binPath = cliBinPath();
  if (!fs.existsSync(binPath)) {
    return;
  }
  try {
    execFileSync(binPath, ["service", "install"], {
      stdio: "inherit",
      timeout: 20000,
      windowsHide: true,
    });
  } catch (error) {
    console.warn(`[clovapi install] skipped background service setup: ${error.message}`);
  }
}

async function main() {
  const source = vendorBinPath();
  if (!fs.existsSync(source)) {
    throw new Error(`missing bundled clovapi for ${process.platform}/${process.arch}`);
  }
  await withInstallLock(async () => {
    installBinary(source, cliBinPath());
    writeVersionMeta(pkg.version);
  });
  console.log(`[clovapi install] installed ${cliBinPath()} (${pkg.version})`);
  installUserService();
}

main().catch((err) => {
  console.error(`[clovapi install] ${err.message}`);
  process.exitCode = 1;
});
