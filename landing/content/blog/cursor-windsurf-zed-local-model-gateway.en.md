---
title: "How to Connect Zed, Continue, and Aider to One Local Gateway for Claude, DeepSeek, and Gemini 4"
description: "Copy-paste configurations for Zed settings.json, Continue config.yaml, and Aider CLI so all three coding tools share one local AI gateway."
date: "2026-12-30"
---

Beyond Claude Code and Codex CLI, many engineers write code in **Zed**, use **Continue** inside VS Code or JetBrains, and run **Aider** from the terminal for multi-file edits. Wiring API keys separately into all three tools means rotating credentials three times and losing unified usage visibility. Pointing all three at `http://127.0.0.1:27483/v1` lets them share one local provider pool and automatic failover.

## What problem this solves

- **Configure providers once**: Add DeepSeek, Gemini 4, Coding Plans, Claude/Codex OAuth, and local Ollama in one place and use them in Zed, Continue, and Aider immediately.
- **No prefix confusion in Aider**: Clarifies how Aider's `openai/` driver prefix pairs cleanly with `provider/model` routing.
- **Unified local logging**: Every edit session across all three tools lands in one local SQLite log.

## Configurations for each tool

Start the local gateway and check available models first:

```bash
clovapi proxy start
clovapi profiles models
```

### 1. Zed (`~/.config/zed/settings.json`)

Add an `openai_compatible` block under `language_models` pointing to `http://127.0.0.1:27483/v1`:

```json
{
  "language_models": {
    "openai_compatible": {
      "clovapi": {
        "api_url": "http://127.0.0.1:27483/v1",
        "available_models": [
          {
            "name": "gemini/gemini-4-carbon",
            "display_name": "Gemini 4 Carbon",
            "max_tokens": 65536
          },
          {
            "name": "deepseek/deepseek-chat",
            "display_name": "DeepSeek Chat",
            "max_tokens": 65536
          },
          {
            "name": "ollama/qwen2.5-coder:14b",
            "display_name": "Ollama Qwen2.5 Coder 14B",
            "max_tokens": 32768
          }
        ]
      }
    }
  }
}
```

Use any non-empty placeholder API key (such as `clovapi`) when Zed prompts for the provider key.

### 2. Continue (`~/.continue/config.yaml`)

Point `apiBase` at `http://127.0.0.1:27483/v1` using `provider: openai`:

```yaml
name: Local Gateway Stack
version: 1.0.0
schema: v1
models:
  - name: Gemini 4 Hydrogen
    provider: openai
    model: gemini/gemini-4-hydrogen
    apiBase: http://127.0.0.1:27483/v1
    apiKey: clovapi
  - name: MiniMax M2.5 (Code)
    provider: openai
    model: minimax-code/MiniMax-M2.5
    apiBase: http://127.0.0.1:27483/v1
    apiKey: clovapi
  - name: Local Ollama
    provider: openai
    model: ollama/qwen2.5-coder:14b
    apiBase: http://127.0.0.1:27483/v1
    apiKey: clovapi
```

### 3. Aider CLI

Aider uses a leading `openai/` driver prefix to send requests to a custom OpenAI-compatible `OPENAI_API_BASE`. It strips `openai/` before sending the JSON payload, so `openai/gemini/gemini-4-carbon` delivers `"model": "gemini/gemini-4-carbon"` to clovapi cleanly:

```bash
export OPENAI_API_BASE=http://127.0.0.1:27483/v1
export OPENAI_API_KEY=clovapi

# Call DeepSeek
aider --model openai/deepseek/deepseek-chat

# Call Gemini 4 Carbon
aider --model openai/gemini/gemini-4-carbon

# Call Claude OAuth subscription
aider --model openai/claude-code/claude-sonnet-4-5
```

## Caveats and boundaries

- **Zed Anthropic mode**: If you configure an Anthropic-compatible block in Zed instead of `openai_compatible`, set `api_url` to `http://127.0.0.1:27483` without `/v1`.
- **Inspecting failed edits**: If a model call fails inside any editor, run `clovapi proxy logs list --limit 10` to check the exact model ID and upstream response.
