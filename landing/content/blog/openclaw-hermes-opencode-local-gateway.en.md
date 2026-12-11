---
title: "How to Share One Model Pool Across OpenClaw, OpenCode, and Hermes Agent"
description: "Copy-paste configurations for ~/.openclaw/openclaw.json, opencode.json, and ~/.hermes/config.yaml so all three coding agents share one local gateway."
date: "2026-09-09"
---

If you switch between OpenCode for interactive work, OpenClaw for background agent runs, and Hermes Agent for multi-step CLI tasks, maintaining separate keys and base URLs across JSON5, JSON, and YAML config files gets tedious fast. Pointing all three at a single local gateway (`http://127.0.0.1:27483/v1`) lets you manage every API key, Coding Plan, OAuth subscription, and fallback chain in one place.

## What problem this solves

- **One model pool for every agent**: Configure DeepSeek, Gemini 4, OpenCode Go, MiniMax Code, Codex, and Ollama once instead of duplicating keys in three config formats.
- **Zero-copy reuse of existing OpenCode credentials**: If you already entered keys in `opencode.json` or `~/.local/share/opencode/auth.json`, clovapi discovers them read-only so you do not have to hunt them down again.
- **Access non-OpenAI backends from OpenAI-speaking agents**: OpenClaw (`openai-completions`) and Hermes (`custom`) can invoke Anthropic-style MiniMax Code, native Gemini 4, or local Ollama models with local protocol translation.

## Ready-to-use configurations

First verify your local gateway is running and check available model IDs:

```bash
clovapi profiles scan
clovapi profiles import
clovapi proxy start
clovapi profiles models
```

### 1. OpenClaw (`~/.openclaw/openclaw.json`)

Add a provider block under `models.providers` using `api: "openai-completions"`:

```json5
{
  agents: {
    defaults: {
      model: { primary: "clovapi/gemini/gemini-4-hydrogen" },
    },
  },
  models: {
    mode: "merge",
    providers: {
      clovapi: {
        baseUrl: "http://127.0.0.1:27483/v1",
        apiKey: "clovapi",
        api: "openai-completions",
        models: [
          { id: "gemini/gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
          { id: "deepseek/deepseek-chat", name: "DeepSeek Chat" },
          { id: "opencode-go/glm-5", name: "OpenCode Go GLM-5" },
        ],
      },
    },
  },
}
```

### 2. OpenCode (`~/.config/opencode/opencode.json`)

Configure `@ai-sdk/openai-compatible` pointing to localhost:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "clovapi": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "Local Unified Gateway",
      "options": {
        "baseURL": "http://127.0.0.1:27483/v1",
        "apiKey": "clovapi"
      },
      "models": {
        "gemini/gemini-4-carbon": { "name": "Gemini 4 Carbon" },
        "minimax-code/MiniMax-M2.5": { "name": "MiniMax M2.5 (Code)" },
        "codex/gpt-5.4": { "name": "Codex Subscription" }
      }
    }
  }
}
```

### 3. Hermes Agent (`~/.hermes/config.yaml`)

Point Hermes's custom provider block at `http://127.0.0.1:27483/v1`:

```yaml
model:
  default: gemini/gemini-4-hydrogen
  provider: custom
  base_url: http://127.0.0.1:27483/v1
  api_key: clovapi
```

Inside a Hermes session, switch models anytime with `/model custom:deepseek/deepseek-chat`.

## Caveats and boundaries

- **Keep the `/v1` suffix**: OpenClaw (`openai-completions`), OpenCode, and Hermes append `/chat/completions` to the configured URL, so use `http://127.0.0.1:27483/v1`.
- **Self-gateway loop protection**: Once `opencode.json` points to `127.0.0.1:27483`, clovapi's local scanner detects the gateway port and skips re-importing it as an upstream provider.
- **Placeholder keys in client files**: The `"clovapi"` token in these client configs is only a non-empty placeholder—real upstream credentials stay inside `profiles.json` and your native OAuth files.
