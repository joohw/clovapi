$ErrorActionPreference = "Stop"

$RepoSlug = "joohw/clovapi"
$GitHubDownloadRoot = "https://github.com/$RepoSlug/releases/download"
$DefaultR2BaseRoot = "https://downloads.clovapi.com/clovapi"
$FallbackVersionTag = "v0.2.24"

function Write-Log {
  param([string]$Message)
  Write-Host "[clovapi install] $Message"
}

function Normalize-Tag {
  param([string]$Raw)
  $cleaned = ($Raw | Out-String).Trim()
  if ([string]::IsNullOrWhiteSpace($cleaned)) { return $null }
  if ($cleaned.StartsWith("v")) { return $cleaned }
  return "v$cleaned"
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
  if ($env:CLOVAPI_VERSION) {
    $tag = Normalize-Tag $env:CLOVAPI_VERSION
    if ($tag) { return $tag }
  }

  $latestUrls = @()
  if ($env:CLOVAPI_CLI_LATEST_URL) {
    $latestUrls += $env:CLOVAPI_CLI_LATEST_URL
  } else {
    $latestUrls += "$DefaultR2BaseRoot/latest.txt"
  }

  foreach ($url in $latestUrls) {
    try {
      $resp = Invoke-RestMethod -Uri $url -TimeoutSec 10
      $tag = Normalize-Tag $resp
      if ($tag) { return $tag }
    } catch {
      # Try next source
    }
  }

  try {
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$RepoSlug/releases/latest" -Headers @{ "User-Agent" = "clovapi-install" } -TimeoutSec 10
    $tag = Normalize-Tag $release.tag_name
    if ($tag) { return $tag }
  } catch {
    # Fallback below
  }

  return $FallbackVersionTag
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
$assetName = "clovapi_${artifactVersion}_windows_${archName}.exe"

$baseUrls = @()
if ($env:CLOVAPI_CLI_BASE_URL) {
  $baseUrls += $env:CLOVAPI_CLI_BASE_URL.TrimEnd("/")
} else {
  if ($env:CLOVAPI_R2_BASE_URL) {
    $baseUrls += $env:CLOVAPI_R2_BASE_URL.TrimEnd("/")
  } else {
    $baseUrls += "$DefaultR2BaseRoot/$versionTag"
  }
  $baseUrls += "$GitHubDownloadRoot/$versionTag"
}

$tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("clovapi-install-" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null

try {
  $downloadedPath = Join-Path $tmpDir $assetName
  $checksumPath = Join-Path $tmpDir "checksums.txt"
  $downloaded = $false

  foreach ($base in $baseUrls) {
    try {
      Write-Log "Trying $base"
      Invoke-WebRequest -Uri "$base/checksums.txt" -OutFile $checksumPath -UseBasicParsing -TimeoutSec 20
      Invoke-WebRequest -Uri "$base/$assetName" -OutFile $downloadedPath -UseBasicParsing -TimeoutSec 120

      $checksumLines = Get-Content -Path $checksumPath
      $matchLine = $checksumLines | Where-Object { $_.Trim().EndsWith(" $assetName") } | Select-Object -First 1
      if (-not $matchLine) {
        throw "Checksum not found for $assetName"
      }
      $expectedHash = ($matchLine.Trim() -split "\s+")[0].ToLowerInvariant()
      $actualHash = (Get-FileHash -Path $downloadedPath -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($expectedHash -ne $actualHash) {
        throw "SHA256 mismatch for $assetName (expected $expectedHash, got $actualHash)"
      }
      $downloaded = $true
      break
    } catch {
      Write-Log "Source failed ($base): $($_.Exception.Message)"
    }
  }

  if (-not $downloaded) {
    throw "Failed to download $assetName from all sources."
  }

  $binDir = Join-Path $env:APPDATA "clovapi\bin"
  New-Item -ItemType Directory -Path $binDir -Force | Out-Null
  $targetPath = Join-Path $binDir "clovapi.exe"

  Get-Process -Name "clovapi" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Copy-Item -Path $downloadedPath -Destination $targetPath -Force
  Set-Content -Path (Join-Path (Split-Path $binDir -Parent) "cli-version") -Value $artifactVersion -NoNewline

  Ensure-UserPath -BinDir $binDir
  Write-Log "Installed $targetPath ($versionTag)"
  Write-Log "Run 'clovapi --help' in a new terminal, or double-click clovapi.exe to start the tray."
} finally {
  Remove-Item -Path $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
}
