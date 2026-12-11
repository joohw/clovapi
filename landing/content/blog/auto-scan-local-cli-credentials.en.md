---
title: "How to Reuse Local ~/.claude, ~/.codex, and OpenCode Credentials Without Copying Secrets"
description: "Discover ~/.claude, ~/.codex, OpenCode, local runtimes, and env vars read-only, reference native OAuth files in place, and respect removals."
date: "2026-08-26"
---

Before installing a unified local gateway, most developers already have credentials scattered across Claude Code, Codex CLI, OpenCode, shell environment variables, or local runtimes such as Ollama and LM Studio. Re-entering keys manually or duplicating OAuth tokens creates drift as soon as a token refreshes. clovapi includes a read-only local discovery pass at startup and profile load to reuse existing credentials safely.

## What problem this solves

- **Zero-friction onboarding**: Running `clovapi serve` or `clovapi proxy start` picks up existing CLI logins, environment keys, and local models automatically.
- **No duplicated OAuth files**: Native Claude and Codex OAuth sessions are linked via `credential_ref` rather than copied. Removing them in clovapi unlinks the reference only and never deletes the original CLI file.
- **Removed items stay removed**: If you delete an auto-imported source, clovapi records its ID in `ignored_discovery_ids` so subsequent startups do not re-add it behind your back.

## What gets scanned and safety boundaries

The local discovery scanner (`internal/discovery`) reads well-known local paths and automatically skips any `base_url` pointing back at clovapi's own proxy port (such as `127.0.0.1:27483`) to prevent routing loops:

| Category | Scanned paths / variables | Import behavior |
| --- | --- | --- |
| Claude Code | `~/.claude/.credentials.json` (`CLAUDE_CONFIG_DIR`), `settings.json` | OAuth linked via `credential_ref`; API endpoints in `settings.json` imported |
| Codex CLI | `~/.codex/auth.json`, `config.toml` (`CODEX_HOME`) | OAuth `tokens` linked via `credential_ref`; `OPENAI_API_KEY` & `base_url` imported |
| OpenCode | `~/.config/opencode/opencode.json`, `~/.local/share/opencode/auth.json` | Maps built-in presets and custom providers (skips `{env:...}` placeholders) |
| Local runtimes | `http://127.0.0.1:11434/api/tags` (Ollama), `http://127.0.0.1:1234/v1/models` (LM Studio) | Discovers loaded local models automatically |
| Env vars | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, `OPENROUTER_API_KEY`, `MOONSHOT_API_KEY`, `ZHIPU_API_KEY`, `ARK_API_KEY`, `DASHSCOPE_API_KEY`, `SILICONFLOW_API_KEY`, `GROQ_API_KEY`, `XAI_API_KEY`, `MINIMAX_API_KEY`, `MISTRAL_API_KEY`, `STEPFUN_API_KEY`, `TOGETHER_API_KEY`, `FIREWORKS_API_KEY`, `NVIDIA_API_KEY` | Maps to matching official presets (respecting `OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL`) |

Key lifecycle guarantees:
- When `credential_ref` points to a native CLI file such as `~/.claude/.credentials.json` or `~/.codex/auth.json`, it is flagged as `nativeCredential`. Deleting it in the UI unlinks it from `profiles.json` and **never deletes the native file on disk**.
- After saving edits in the Web UI or via `clovapi profiles save`, `ReconcileAfterUserSave` compares `auto_imported_ids` against the saved state and moves any user-deleted source ID into `ignored_discovery_ids`.

## Runnable CLI examples

Inspect everything discovered on the current machine without modifying `profiles.json`:

```bash
clovapi profiles scan
# Full machine-readable output
clovapi profiles scan --json
```

Import all non-ignored sources or pick specific IDs:

```bash
# Import all unadded, non-ignored sources
clovapi profiles import

# Import specific source IDs only
clovapi profiles import --id local:ollama --id api:env:deepseek
```

To disable automatic local discovery in headless servers or isolated test environments:

```bash
export CLOVAPI_DISABLE_LOCAL_DISCOVERY=1
clovapi proxy start
```

## Caveats and boundaries

- **Free Claude web sessions are excluded**: `.credentials.json` entries whose `subscriptionType` is empty, `claude_ai`, or contains `free` are skipped.
- **Re-importing an ignored source**: Explicitly running `clovapi profiles import --id <source_id>` imports the source and clears its ID from `ignored_discovery_ids`.
- **Fast local probes**: HTTP probes against Ollama (`11434`) and LM Studio (`1234`) use an 800ms timeout so inactive local runtimes never slow down startup.
