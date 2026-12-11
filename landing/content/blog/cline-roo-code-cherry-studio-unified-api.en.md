---
title: "How to Connect Cline, Roo Code, and Cherry Studio to One Local API Without Repeating Keys"
description: "Exact Base URL and protocol settings for Cline, Roo Code, and Cherry Studio against one local gateway so you never duplicate API keys across tools."
date: "2026-09-23"
---

Many developers write code with **Cline** or **Roo Code** inside VS Code while keeping **Cherry Studio** open for side-by-side chat and model comparisons. Pasting separate API keys into every extension and desktop client means updating multiple settings screens whenever a key rotates, a Coding Plan changes, or you want to try a local Ollama model. Pointing all of them at one local gateway keeps credentials and routing rules in a single place.

## What problem this solves

- **Zero duplicated API keys**: Put a dummy placeholder (`clovapi`) into Cline, Roo Code, and Cherry Studio while keeping real keys in one local store.
- **No more `/v1` guesswork**: Each client appends path segments differently. Using the exact URL below prevents 404 path-mismatch errors.
- **One shared model catalog**: `GET /v1/models` exposes every enabled provider (`deepseek/deepseek-chat`, `gemini/gemini-4-hydrogen`, `minimax-code/MiniMax-M2.5`, `ollama/qwen2.5-coder:14b`) to every client automatically.

## Client configuration reference

Start the local gateway and confirm your aggregated model list first:

```bash
clovapi proxy start
curl http://127.0.0.1:27483/v1/models
```

| Client | Provider Type | Base URL | API Key | Notes |
| --- | --- | --- | --- | --- |
| **Cline** (OpenAI Compatible) | `OpenAI Compatible` | `http://127.0.0.1:27483/v1` | `clovapi` | Enter `provider/model` (e.g. `deepseek/deepseek-chat`) |
| **Roo Code** (OpenAI Compatible) | `OpenAI Compatible` | `http://127.0.0.1:27483/v1` | `clovapi` | Assign different `provider/model` IDs per agent mode |
| **Roo Code / Cline** (Anthropic mode) | `Anthropic` | `http://127.0.0.1:27483` (no `/v1`) | `clovapi` | Client appends `/v1/messages`; transcoded locally to any backend |
| **Cherry Studio** (OpenAI) | `OpenAI` | `http://127.0.0.1:27483` (Cherry Studio appends `/v1`) | `clovapi` | Fetch models directly from `/v1/models` |
| **Cherry Studio** (Anthropic / Gemini) | `Anthropic` or `Gemini` | `http://127.0.0.1:27483` | `clovapi` | Omit `/v1`; Cherry Studio appends the matching protocol path |

## Practical workflow: mixing models by role in Roo Code or Cline

Once connected to the unified endpoint, assign each mode to the best-fit backend without switching accounts:

- **Architect mode**: `gemini/gemini-4-carbon` or `claude-code/claude-sonnet-4-5`
- **Code mode**: `opencode-go/glm-5`, `minimax-code/MiniMax-M2.5`, or `deepseek/deepseek-chat`
- **Ask / offline lookup**: `ollama/qwen2.5-coder:14b`

Using a bare model ID (such as `claude-sonnet-4-5`) triggers automatic priority failover across your enabled backends if the primary hits rate limits.

## Caveats and boundaries

- **Cherry Studio's automatic `/v1` append**: Cherry Studio appends `/v1` to OpenAI-type base URLs automatically. If you want to verify the exact inbound URL a client sends, watch the **Call Logs** view in `clovapi serve` (`http://127.0.0.1:27484`); clovapi also collapses accidental `/v1/v1/` prefixes automatically.
- **Refreshing newly added models**: After adding a new provider or pulling an Ollama model, click refresh in your client's model fetcher (or type the `provider/model` string directly).
- **Isolating failures**: If a client fails to connect, run `clovapi profiles test --provider <id> --model <model> --json` to verify upstream credentials independently of the IDE plugin.
