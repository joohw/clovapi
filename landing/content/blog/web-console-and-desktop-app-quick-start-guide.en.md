---
title: "Prefer a Visual UI? Set Up All Your AI Providers in 3 Minutes with the Web Console and Desktop App"
description: "Use clovapi serve (http://127.0.0.1:27484) or the Clov API Proxy desktop app to configure presets, copy Quick Start snippets, check silent quotas, and inspect call logs."
date: "2026-12-16"
---

You do not need to memorize CLI flags like `--base-url` and `--api-style` to run a local unified AI gateway. Launching the embedded browser Web UI (`clovapi serve`) or opening the **Clov API Proxy** Electron desktop app gives you the exact same visual control surface backed by the same `profiles.json` file.

## What problem this solves

- **Point-and-click setup for 26+ presets**: Add official APIs, Coding Plans, aggregators, Claude/Codex OAuth accounts, local Ollama, and Custom API models visually.
- **Dedicated Quick Start tab**: Copy ready-to-run `curl`, `OpenAI SDK / Env`, `Claude Code`, and `Codex CLI` snippets pre-filled with your active `provider/model` IDs—no `/v1` guesswork.
- **Quiet, non-intrusive status**: Balances and rolling 5h/weekly quotas update silently beneath provider headings, and per-model test probes display status inline on each model row without disruptive toast popups.

## Launch in one command (or open the Desktop app)

```bash
clovapi serve
```

Open **`http://127.0.0.1:27484`** in your browser (or launch the desktop app). The navigation organizes everything into five focused views:

1. **Providers**:
   - View auto-discovered and manually added API keys, Coding Plans, aggregators, OAuth subscriptions, Ollama, and Custom API entries.
   - Fetch remote model catalogs, configure per-model overrides or per-provider outbound proxies, test any model inline on its row, and check silent quota indicators beneath provider titles.
2. **Quick start**:
   - Copy the unified OpenAI Base URL (`http://127.0.0.1:27483/v1`) and Anthropic/Gemini Root URL (`http://127.0.0.1:27483`).
   - Switch tabs between `curl`, `OpenAI SDK / Env`, `Claude Code`, and `Codex CLI` to copy exact environment variables or `config.toml` blocks.
3. **Call Logs & System Logs**:
   - Inspect live requests, inbound paths, matched backends, HTTP status codes, latency, and full request/response details; review gateway start/stop and OAuth refresh events.
4. **Settings**:
   - Start, stop, or restart the local proxy, edit the listen host/port, configure the global outbound proxy (`Auto` / `Direct` / custom proxy URL), and switch language or theme.

## Running the UI without auto-starting the proxy

If you want to edit profiles before binding port `27483`—or use an alternate admin port:

```bash
clovapi serve --port 27490 --no-proxy
```

## Caveats and boundaries

- **Localhost-only admin binding**: The Web UI listener binds strictly to `127.0.0.1:27484` so your provider management UI is never exposed on a LAN interface.
- **Shared state with CLI**: Changes made in the Web UI, desktop app, or CLI (`clovapi add`, `clovapi auth login`) read and write the exact same `profiles.json` store.
- **Detached background gateway**: When you want the proxy to outlive a terminal session without keeping `clovapi serve` open, run `clovapi proxy start`.
