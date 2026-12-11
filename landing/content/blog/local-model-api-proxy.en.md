---
title: "Why use a local unified AI API gateway"
description: "Consolidate 12+ provider presets, OAuth subscriptions, local Ollama, and four API protocols behind one fast localhost gateway."
date: "2026-07-08"
---

Model API settings tend to scatter across editors, coding agents, and scripts—each expecting a different base URL, auth mechanism, and payload shape. clovapi collapses that fragmentation into one minimalist, high-speed local unified gateway.

## One unified local entry point

The gateway listens on `http://127.0.0.1:27483` by default:

- OpenAI-compatible clients use `http://127.0.0.1:27483/v1` (`/v1/models`, `/v1/chat/completions`, `/v1/responses`)
- Anthropic and Gemini clients use `http://127.0.0.1:27483` (`/v1/messages`, `/v1beta/models/{model}:generateContent`)

Pass a prefixed `provider/model` ID (such as `deepseek/deepseek-chat` or `openrouter/anthropic/claude-sonnet-4`) for deterministic routing, or pass a bare model name for priority-ordered failover across enabled backends. Provider-scoped `/{providerId}/v1/...` routes remain supported.

## Every backend in one local store

clovapi ships with 12+ built-in presets (OpenAI, Anthropic, Google Gemini, DeepSeek, Kimi, Zhipu GLM, Volcengine Ark, Qwen, OpenRouter, SiliconFlow, Groq, xAI) alongside Custom APIs, Claude / Codex OAuth subscriptions, and local Ollama (`127.0.0.1:11434`).

All profiles stay strictly on your machine in `~/.config/clovapi/profiles.json` (`%APPDATA%\clovapi\profiles.json` on Windows), with zero cloud relay.

## Four-protocol bidirectional bridge

Clients keep speaking whichever protocol they prefer:

- OpenAI Chat Completions
- OpenAI Responses
- Anthropic Messages
- Google Gemini

clovapi translates requests and responses bidirectionally in Go—preserving SSE streaming, tool calls, reasoning, and token usage—with management via the four-tab `clovapi serve` Web UI (`http://127.0.0.1:27484`) or the Clov API Proxy desktop app.
