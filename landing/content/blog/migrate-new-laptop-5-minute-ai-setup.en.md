---
title: "New Laptop Setup in 5 Minutes: Auto-Scan, Import, and Verify Every AI Provider via CLI"
description: "A repeatable 5-step CLI checklist to scan existing CLI credentials, env vars, and Ollama models, import them cleanly, and verify connectivity on a fresh machine."
date: "2027-02-10"
---

Setting up a fresh laptop or workstation is rarely blocked by Git or your editor—it is reconnecting every AI tool afterwards: hunting down API keys across dotfiles, re-linking Claude Code, Codex CLI, and OpenCode, probing local Ollama tags, and verifying which endpoints actually work behind your network. With a short CLI checklist, you can bring the whole stack up in five minutes.

## What problem this solves

- **Inventory everything on the machine in seconds**: Read-only scanning spots `~/.claude`, `~/.codex`, OpenCode configs, running Ollama/LM Studio instances, and exported `*_API_KEY` environment variables at once.
- **Verify endpoints before opening your IDE**: Catch expired keys or proxy issues up front using built-in test probes instead of failing mid-session later.
- **Scriptable `--json` output**: Easy to embed in personal dotfiles or onboarding scripts.

## 5-minute workstation checklist

### Step 1: Install the CLI (or Desktop app)

```bash
npm i -g @clovapi/cli
clovapi --help
```

### Step 2: Scan existing local credentials and runtimes (read-only)

```bash
clovapi profiles scan
```

This checks:
- `~/.claude/.credentials.json` & `settings.json`
- `~/.codex/auth.json` & `config.toml`
- `~/.config/opencode/opencode.json` & `~/.local/share/opencode/auth.json`
- Active Ollama (`11434`) and LM Studio (`1234`) runtimes
- 18 standard `*_API_KEY` environment variables

### Step 3: Import discovered sources and add any extra providers

```bash
# Import all newly discovered sources
clovapi profiles import

# Optionally add any additional API (tested before saving)
clovapi add \
  --name deepseek \
  --api-style chat \
  --base-url https://api.deepseek.com/v1 \
  --api-key YOUR_DEEPSEEK_KEY \
  --model deepseek-chat
```

### Step 4: Start the gateway and probe core models

```bash
clovapi proxy start
clovapi proxy health --json

# Inspect saved providers and unified model IDs
clovapi list
clovapi profiles models

# Verify upstream connectivity for primary models
clovapi profiles test --provider deepseek --model deepseek-chat --json
clovapi profiles test --provider gemini --model gemini-4-hydrogen --json
```

### Step 5: Copy client snippets from the Quick Start tab

```bash
clovapi serve
```

Open `http://127.0.0.1:27484`, switch to **Quick start**, and copy the pre-filled snippets for **Claude Code**, **Codex CLI**, **OpenAI SDK**, or **curl**.

## Caveats and boundaries

- **Missing OAuth logins on a brand-new machine**: If you have not logged into Claude or Codex CLI yet, run `clovapi auth login --provider codex` or `clovapi auth login --provider claude-code` directly.
- **Keep `ignored_discovery_ids` in mind when restoring backups**: If you copy an old `profiles.json` to a new laptop, any source IDs you previously deleted remain listed under `ignored_discovery_ids` unless re-imported explicitly with `clovapi profiles import --id <source_id>`.
- **Confirm your first live client call**: Run `clovapi proxy logs list --limit 5` after your first prompt to verify HTTP 200 across the end-to-end path.
