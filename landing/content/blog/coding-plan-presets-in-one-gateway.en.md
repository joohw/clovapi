---
title: "How to Pool OpenCode Go, MiniMax Code, Kimi Code, and GLM Coding Plans Behind One Endpoint"
description: "Organize OpenCode Go/Zen, MiniMax Code, Kimi Code, GLM Coding Plan, Ark Coding Plan, and Bailian Token Plan behind one local gateway."
date: "2026-08-12"
---

Subscription-style Coding Plans and token plans have become popular for daily agentic coding, but every vendor exposes a different base URL, wire protocol, and quota window. Some use OpenAI Chat endpoints, others expect Anthropic Messages, and dedicated coding plan URLs differ from pay-as-you-go API paths. clovapi ships seven dedicated Coding Plan presets so you can keep one local gateway URL across all editors and scripts.

## What problem this solves

- **Mismatched coding endpoints**: Dedicated coding plan paths (such as `/api/coding/paas/v4` or `/api/coding/v3`) are easy to confuse with standard pay-as-you-go API URLs.
- **Mixed protocols**: MiniMax Code defaults to an Anthropic-compatible root (`https://api.minimaxi.com/anthropic`), whereas OpenCode Go/Zen, Kimi Code, GLM Coding, Ark Coding, and Bailian Token Plan use OpenAI Chat—clovapi handles the transcoding locally.
- **Scattered 5-hour and weekly limits**: Built-in silent polling reads Kimi, GLM, and MiniMax coding-plan usage directly and shows remaining windows under each provider heading.

## The 7 built-in Coding Plan presets

From `internal/provider/registry.go`:

| Preset ID | Name | Default Base URL | API Style | Default Model |
| --- | --- | --- | --- | --- |
| `opencode-go` | OpenCode Go | `https://opencode.ai/inference/go/openai/v1` (Anthropic root: `https://opencode.ai/inference/go/anthropic`) | `chat` | `glm-5` |
| `opencode-zen` | OpenCode Zen | `https://opencode.ai/zen/v1` | `chat` | `big-pickle` |
| `minimax-code` | MiniMax Code | `https://api.minimaxi.com/anthropic` (Global: `https://api.minimax.io/anthropic`) | `message` (Claude) | `MiniMax-M2.5` |
| `kimi-code` | Kimi Code | `https://api.kimi.com/coding/v1` (Global: `https://api.kimi.ai/coding/v1`) | `chat` | `kimi-for-coding` |
| `glm-coding` | GLM Coding Plan | `https://open.bigmodel.cn/api/coding/paas/v4` | `chat` | `glm-4.7` |
| `ark-coding` | Ark Coding Plan | `https://ark.cn-beijing.volces.com/api/coding/v3` | `chat` | `ark-code-latest` |
| `bailian-plan` | Bailian Token Plan | `https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1` | `chat` | `qwen3-coder-plus` |

## Runnable setup and quota checks

Select any preset from the **Providers** tab in `clovapi serve` (`http://127.0.0.1:27484`), or add via CLI:

```bash
# Add MiniMax Code (Anthropic-compatible endpoint)
clovapi add \
  --name "MiniMax Code" \
  --api-style message \
  --base-url https://api.minimaxi.com/anthropic \
  --api-key YOUR_MINIMAX_CODE_KEY \
  --model MiniMax-M2.5

# Add OpenCode Go
clovapi add \
  --name "OpenCode Go" \
  --api-style chat \
  --base-url https://opencode.ai/inference/go/openai/v1 \
  --api-key YOUR_OPENCODE_KEY \
  --model glm-5
```

If you already configured OpenCode locally (`~/.local/share/opencode/auth.json`), clovapi's local discovery automatically maps `opencode-go`, `opencode`, `minimax-coding-plan`, `kimi-code-plan-cn`, `zhipuai-coding-plan`, `volcengine-coding-plan`, and `alibaba-token-plan-cn` to these presets.

Call any plan through the unified endpoint and check quota via CLI:

```bash
# Call MiniMax Code using OpenAI Chat format (transcoded locally)
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"minimax-code/MiniMax-M2.5","messages":[{"role":"user","content":"Refactor this function"}]}'

# Query token-plan utilization from CLI
clovapi profiles usage --vendor "Kimi Code"
```

## Caveats and boundaries

- **Keep coding and pay-as-you-go URLs separate**: For example, Zhipu standard API is `/api/paas/v4` while GLM Coding Plan is `/api/coding/paas/v4`; Volcengine Ark is `/api/v3` while Ark Coding Plan is `/api/coding/v3`.
- **Supported silent quota endpoints**: Built-in `token_plan` quota polling covers Kimi Code, Zhipu/GLM Coding Plan, and MiniMax Code (CN and Global), refreshing every 2 minutes in the background.
- **OpenCode client headers**: Requests targeting `opencode.ai` automatically set `User-Agent: opencode/1.0` and `x-opencode-client: cli`.
