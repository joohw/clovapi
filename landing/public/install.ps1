$ErrorActionPreference = "Stop"

$Root = "https://downloads.clovapi.com/clovapi"

function Write-Log {
  param([string]$Message)
  Write-Host "[clovapi install] $Message"
}

function Get-TargetArch {
  $arch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
  switch ($arch) {
    "x64" { return "amd64" }
    "arm64" { return "arm64" }
    default {
      $envArch = "$env:PROCESSOR_ARCHITECTURE".ToLowerInvariant()
      if ($envArch -eq "arm64") { return "arm64" }
      if ($envArch -eq "amd64") { return "amd64" }
      throw "Unsupported Windows architecture: $arch ($envArch)"
    }
  }
}

function Resolve-VersionTag {
  $version = $env:CLOVAPI_VERSION
  if (-not $version) {
    $url = $env:CLOVAPI_CLI_LATEST_URL
    if (-not $url) { $url = "$Root/latest.txt" }
    $version = (Invoke-RestMethod -Uri $url -TimeoutSec 15).Trim()
  }
  if ($version -cnotmatch '^v?([0-9]+\.[0-9]+\.[0-9]+)$') { throw "Invalid release version" }
  return "v$($Matches[1])"
}

function Ensure-UserPath {
  param([string]$BinDir)
  $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
  $entries = @()
  if ($userPath) {
    $entries = $userPath.Split(";", [System.StringSplitOptions]::RemoveEmptyEntries)
  }
  $exists = $entries | Where-Object { $_.TrimEnd("\") -ieq $BinDir.TrimEnd("\") }
  if (-not $exists) {
    $newUserPath = if ($userPath) { "$($userPath.TrimEnd(';'));$BinDir" } else { $BinDir }
    [Environment]::SetEnvironmentVariable("Path", $newUserPath, "User")
    Write-Log "Added $BinDir to user PATH (restart your terminal to pick it up)"
  }
  if (-not ($env:Path.Split(";") | Where-Object { $_.TrimEnd("\") -ieq $BinDir.TrimEnd("\") })) {
    $env:Path = "$BinDir;$env:Path"
  }
}

$archName = Get-TargetArch
$versionTag = Resolve-VersionTag
$artifactVersion = $versionTag.TrimStart("v")
$assetName = "clovapi_${artifactVersion}_windows_${archName}_setup.exe"
$base = "$Root/$versionTag"
if ($env:CLOVAPI_R2_BASE_URL) { $base = $env:CLOVAPI_R2_BASE_URL.TrimEnd("/") }
if ($env:CLOVAPI_CLI_BASE_URL) { $base = $env:CLOVAPI_CLI_BASE_URL.TrimEnd("/") }
$tmpDir = Join-Path ([IO.Path]::GetTempPath()) ("clovapi-install-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tmpDir | Out-Null
try {
  $setup = Join-Path $tmpDir $assetName
  $sums = Join-Path $tmpDir "checksums.txt"
  Write-Log "Downloading $assetName from $base"
  Invoke-WebRequest -Uri "$base/checksums.txt" -OutFile $sums -UseBasicParsing -TimeoutSec 20
  $pattern = '^([a-fA-F0-9]{64})\s+\*?' + [regex]::Escape($assetName) + '$'
  $entry = Select-String -LiteralPath $sums -Pattern $pattern
  if (@($entry).Count -ne 1) { throw "Missing or duplicate checksum for $assetName" }
  Invoke-WebRequest -Uri "$base/$assetName" -OutFile $setup -UseBasicParsing -TimeoutSec 120
  if ((Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash -ne $entry.Matches[0].Groups[1].Value) {
    throw "SHA256 mismatch for $assetName"
  }
  $process = Start-Process -FilePath $setup -ArgumentList "/S" -WindowStyle Hidden -Wait -PassThru
  if ($process.ExitCode -ne 0) { throw "clovapi setup failed ($($process.ExitCode))" }
  $binDir = Join-Path $env:APPDATA "clovapi\bin"
  Ensure-UserPath -BinDir $binDir
  Write-Log "Installed clovapi $versionTag. Run clovapi or open it from the Start menu."
} finally {
  Remove-Item -LiteralPath $tmpDir -Recurse -Force
}
