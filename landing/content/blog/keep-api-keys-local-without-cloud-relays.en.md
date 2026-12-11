---
title: "Keep API Keys Strictly Local: Managing Multi-Provider Credentials Without Third-Party Cloud Relays"
description: "Keep all API keys and OAuth sessions strictly inside local profiles.json, use harmless placeholders in editor configs, and tighten localhost bind settings."
date: "2027-02-03"
---

When wiring Claude Code, Codex CLI, VS Code extensions, and scripts across multiple AI providers, many developers hesitate to paste raw keys into hosted relay panels or cloud-synced dashboards. The risks are straightforward: keys leaving your disk, duplicate OAuth token copies drifting out of sync, or real API keys accidentally getting committed inside `.env` or editor workspace configs.

Keeping the unified gateway strictly local shrinks your entire trust boundary back to your own machine.

## What problem this solves

- **No cloud accounts or remote control planes**: There are no platform API keys, no account registration, and no remote sync—every key, base URL, and OAuth reference lives on your disk.
- **Harmless placeholders inside client & workspace configs**: Configure editors, plugins, and scripts with `apiKey: "clovapi"`. Even if a workspace config gets shared or committed by mistake, zero real vendor secrets leak.
- **Non-destructive native OAuth links**: Native `~/.claude/.credentials.json` and `~/.codex/auth.json` files are referenced by path without copying, and unlinking them never deletes the original CLI files.

## Where local state lives and how it is bounded

1. **Single local configuration store**
   - **macOS / Linux**: `~/.config/clovapi/profiles.json` (or `$XDG_CONFIG_HOME/clovapi/profiles.json`)
   - **Windows**: `%APPDATA%\clovapi\profiles.json`
2. **Direct machine-to-vendor connections**
   - Outbound calls connect straight from your machine (or your explicitly configured HTTP/SOCKS5 proxy) to the upstream URL using standard Go TLS, passing through only safe non-sensitive headers (`User-Agent`, `X-Request-Id`, `HTTP-Referer`, `X-Title`).
3. **Loopback-only management console**
   - `clovapi serve` listens exclusively on `127.0.0.1:27484` so no one on your LAN can view or edit your provider list.

## Practical security hygiene commands

```bash
# 1. Inspect stored paths and verify native OAuth credentials are referenced in place
clovapi profiles load --json

# 2. Locate or wipe local SQLite call logs when needed
clovapi proxy logs path
clovapi proxy logs clear
```

If you want to disable automatic scanning of shell environment variables and CLI directories on a shared machine:

```bash
export CLOVAPI_DISABLE_LOCAL_DISCOVERY=1
clovapi proxy start
```

## Caveats and boundaries

- **Tighten `proxy.host` on untrusted networks**: Check **Settings → Local proxy** in `clovapi serve` (or `clovapi proxy config`). If `host` is set to `0.0.0.0` and you do not need LAN/container access on public Wi-Fi, change it to `127.0.0.1:27483`.
- **Call logs capture prompts and replies**: `call-logs.sqlite` and exported `call-logs.jsonl` store request/response bodies locally—always review and redact sensitive code before sharing debug exports.
- **Simple encrypted backup**: To move setups between machines, back up only your local config directory (`profiles.json` and any non-native `subscription/*.json` files).
