---
title: "How to Use DeepSeek, Zhipu GLM, and Kimi Inside Claude Code with Tool Calls Intact"
description: "Point Claude Code at http://127.0.0.1:27483 so you can switch seamlessly between Claude OAuth, Coding Plans, DeepSeek, GLM, and Kimi."
date: "2026-07-29"
---

Claude Code speaks the Anthropic Messages protocol and normally reads credentials from `~/.claude/settings.json` or environment variables. If you want to route Claude Code sessions across your Claude subscription, OpenCode Go, MiniMax Code, GLM Coding Plan, Kimi Code, or DeepSeek without rewriting configuration files every time, point `ANTHROPIC_BASE_URL` at clovapi's unified local gateway.

## What problem this solves

- **Stable local endpoint**: Keep `ANTHROPIC_BASE_URL` fixed at `http://127.0.0.1:27483` and switch backends simply by changing `ANTHROPIC_MODEL` or adjusting priorities in clovapi.
- **Automatic protocol translation**: Inbound `/v1/messages` requests are transcoded locally to OpenAI Chat Completions or Responses when the target backend requires it, keeping streaming SSE and `tool_use`/`tool_result` blocks intact.
- **Full local observability**: Every tool loop is logged in `call-logs.sqlite` with inbound/outbound latency, status codes, tool call counts, and token breakdown.

## Configuration and runnable setup

Ensure the gateway is running and check your available unified model IDs (you can also copy these snippets directly from the **Quick start** tab in `clovapi serve`):

```bash
clovapi proxy start
clovapi profiles models
```

Launch Claude Code pointing at the local gateway (`ANTHROPIC_AUTH_TOKEN` can be any non-empty placeholder such as `clovapi`; real credentials stay inside clovapi):

```bash
# macOS / Linux (bash / zsh)
export ANTHROPIC_BASE_URL=http://127.0.0.1:27483
export ANTHROPIC_AUTH_TOKEN=clovapi
export ANTHROPIC_MODEL=deepseek/deepseek-chat

claude
```

On Windows PowerShell:

```powershell
$env:ANTHROPIC_BASE_URL = "http://127.0.0.1:27483"
$env:ANTHROPIC_AUTH_TOKEN = "clovapi"
$env:ANTHROPIC_MODEL = "glm-coding/glm-4.7"

claude
```

You can also pair `ANTHROPIC_MODEL` with `ANTHROPIC_SMALL_FAST_MODEL` across different providers:

```bash
export ANTHROPIC_BASE_URL=http://127.0.0.1:27483
export ANTHROPIC_AUTH_TOKEN=clovapi
export ANTHROPIC_MODEL=minimax-code/MiniMax-M2.5
export ANTHROPIC_SMALL_FAST_MODEL=opencode-go/glm-5
claude
```

## Verifying traffic in local logs

After sending a prompt in Claude Code, confirm the request hit the gateway and inspect the transcoded call:

```bash
clovapi proxy logs list --limit 5
```

Pass any call ID to `clovapi proxy logs read <CALL_ID>` to inspect route selection, upstream status, and normalized token usage.

## Caveats and boundaries

- **Use the root URL**: Claude Code appends `/v1/messages`, so use `http://127.0.0.1:27483`. If `/v1` is accidentally included, clovapi normalizes `/v1/v1/messages` automatically.
- **Loopback discovery protection**: When scanning `~/.claude/settings.json`, clovapi skips any `ANTHROPIC_BASE_URL` pointing to its own proxy port (`27483`) to avoid self-proxying loops.
- **Driving Codex through Claude Code**: Setting `ANTHROPIC_MODEL=codex/gpt-5.4` bridges `/v1/messages` requests into your Codex OAuth subscription's `/codex/responses` endpoint locally.
