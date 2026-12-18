# AGENTS.md - Project Conventions for clovapi

## Overview

clovapi is a lightweight, minimalist local unified AI API gateway and provider manager. It aggregates multiple upstream API providers (with built-in presets and custom endpoints), OAuth subscriptions (Claude / Codex), and local Ollama models behind one unified local gateway (`/v1/...`) with cross-protocol transcoding and priority failover.

## Repository Layout

| Directory | Role |
| --- | --- |
| `core/` | Go CLI, unified local gateway, protocol bridge, and embedded webadmin server |
| `npm/` | npm launcher package (`@clovapi/cli`) that installs/calls the core binary |
| `web/` | Browser management UI (React + Vite), embedded and served by Go |

## Tech Stack

- CLI / unified gateway / protocol bridge: Go 1.22+ (`core/`)
- Browser UI: React, Vite (`web/`); Go management server (`core/internal/webadmin/`)

## Architecture

```text
client -> unified gateway (/v1/*, /v1beta/*) -> proxyresolve -> protocol bridge -> configured upstream
       -> compat scoped (/{providerId}/v1/*)
```

- Profiles: `~/.config/clovapi/profiles.json` or `%APPDATA%\clovapi\profiles.json` on Windows
- Provider registry & presets: `core/internal/provider/`
- Protocol bridge: `core/internal/protocol/`
- Proxy resolve: `core/internal/proxyresolve/`
- Gateway server: `core/internal/proxy/`
- System logs: `core/internal/syslog/` (proxy requests are not logged)

## Rules

### JSON in core

Core code uses standard `encoding/json`. There is no shared `common/json.go` wrapper in this repo.

### Frontend & Core Builds

- `web/`: follow `web/README.md`.
- Build distributables with `npm run build` from the repository root (Vite assets before Go embedding).
- `core/`: use `go build` and `go test ./...` from `core/` (or `npm run check:core` from root).

### Core version updates only on release

The core build version lives in `core/internal/buildinfo/buildinfo.go`. Do not increment this version on routine local development or feature commits; only update it when cutting a release (or when explicitly requested).

### Branches

Long-lived branches are only `dev` and `main`.

- `dev` integrates features. Commit and merge feature work here, and keep that detailed history on `dev`.
- `main` publishes versions. Bring `dev` into `main` when cutting a release, and put release-only commits here (version bump, release notes, release fixes). Do not land feature work directly on `main`.
- Do not create extra long-lived branches. Do not force-push `main`.
- Cut version tags (`v*`) from `main`.
