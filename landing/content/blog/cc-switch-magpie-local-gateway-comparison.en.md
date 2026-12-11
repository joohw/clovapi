---
title: "CC Switch vs. Magpie vs. a Minimal Local Gateway: Config Switching or Unified Proxy?"
description: "Compare config-rewriting switchers (CC Switch), full agent managers (Magpie), and a minimal Go local unified gateway (clovapi) across protocol bridging, OAuth safety, proxies, and SQLite logs."
date: "2026-07-22"
---

When your workstation runs Claude Code, Codex CLI, OpenCode, OpenClaw, and Ollama side by side, every tool keeps its own config format and wire protocol. Over the past year, several distinct local approaches have emerged: **CC Switch** (focused on patching client config files with optional routing), **Magpie** (an all-in-one menu-bar/TUI gateway and agent manager), and **clovapi** (a minimal Go local unified gateway + embedded Web UI + Electron desktop app).

## What problem this comparison clarifies

- **Config rewriting vs. unified ingress**: Knowing when patching `settings.json` or `config.toml` is enough versus when you want one localhost endpoint handling protocol translation and failover.
- **Protecting native CLI credentials**: Avoiding tools that copy, overwrite, or delete `~/.claude/.credentials.json` or `~/.codex/auth.json` when switching backends.
- **Inspectable debugging**: Having structured local logs and dry-run endpoints when a tool call or cross-protocol stream misbehaves.

## Architecture comparison

| Dimension | CC Switch | Magpie | clovapi |
| --- | --- | --- | --- |
| **Primary model** | Desktop config switcher (`Direct`, `Routing`, and `Aggregation` modes) plus MCP/Skills management | Menu-bar/TUI/CLI gateway (`127.0.0.1:3425`) managing per-agent configs, groups, and optional privacy masking | **Minimal Go local unified gateway** (`127.0.0.1:27483`) + embedded 4-tab Web UI (`127.0.0.1:27484`) + Desktop app |
| **Client config footprint** | Direct mode rewrites client config fields in place | Writes gateway/model entries into each agent's config file | **Read-only discovery**: scans native CLI configs without modifying them; native OAuth files are referenced in place and never deleted on unlink |
| **4-protocol transcoding** | Active in Routing mode | Translates OpenAI Chat / Responses / Anthropic / Gemini | Shared IR bidirectional transcoding across all four protocols, including `/__debug/transform-request` dry-run inspection |
| **Outbound proxy granularity** | App/proxy settings | Global proxy flags & documented Clash/Surge bypass rules | **Global → Provider → Single Account** 3-tier proxy (`http`, `https`, `socks5`, `socks5h`, `direct`), Windows registry / macOS `scutil` fallback, automatic loopback bypass |
| **Local auditability** | Usage and status views | Routing monitor and quota command | Dual SQLite stores (`call-logs.sqlite` and `system-logs.sqlite`) with `clovapi proxy logs export --out call-logs.jsonl` |

## When a minimal unified local gateway fits best

1. **You want your CLI configs untouched**: If you maintain custom hooks, MCP servers, or WSL scripts in `~/.claude` and `~/.codex`, pointing tools at `http://127.0.0.1:27483` keeps everything working without repeated config rewrites.
2. **Scripts and IDEs share the same backend pool**: Call `deepseek/deepseek-chat`, `gemini/gemini-4-hydrogen`, `minimax-code/MiniMax-M2.5`, and `ollama/qwen2.5-coder:14b` from one OpenAI or Anthropic endpoint.
3. **Explicit transport boundaries**: clovapi performs **no TLS/JA3 fingerprint spoofing**—it uses standard Go TLS transport paired with application-layer header normalization only where upstream subscriptions or Coding Plans require it (Codex, Claude OAuth, OpenCode).

## Quick local verification without disturbing existing tools

clovapi's default ports (`27483` for the gateway and `27484` for the Web UI) do not collide with CC Switch (`15721`) or Magpie (`3425`), so you can evaluate it side by side:

```bash
npm i -g @clovapi/cli

# Read-only scan of existing Claude, Codex, OpenCode, Ollama, and env vars
clovapi profiles scan

# Import references and start the local gateway
clovapi profiles import
clovapi proxy start

# Open the embedded Web UI for Quick Start snippets and SQLite call logs
clovapi serve
```

## Caveats and boundaries

- **Clients still need to point at localhost**: Because clovapi does not forcibly overwrite external CLI configs on startup, you decide which clients use `http://127.0.0.1:27483` (or `.../v1`) via environment variables or the **Quick start** snippets.
- **Strictly single-machine**: There is no shared relay network, cloud control plane, or external account server—every key, OAuth reference, and SQLite log remains on your machine.
