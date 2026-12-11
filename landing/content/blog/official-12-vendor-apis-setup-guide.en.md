---
title: "Setup Cheat Sheet for 12 Official AI APIs: OpenAI, Anthropic, Gemini, DeepSeek, Kimi, GLM, Qwen, and Grok"
description: "Reference table of base URLs, default API styles, model IDs, and auto-discovered environment variables for all 12 built-in official vendor presets."
date: "2026-11-25"
---

Every time you wire up a new vendor API from scratch, you end up double-checking subtle URL quirks: does Zhipu GLM use `/api/paas/v4` or `/v1`? Does Volcengine Ark use `/api/v3`? Does DashScope require `/compatible-mode/v1`? Does MiniMax CN use `minimaxi.com` while Global uses `minimax.io`? This reference puts all 12 built-in official vendor presets in one place.

## What problem this solves

- **One verified URL & protocol table**: Skip hunting through twelve developer portals for base URLs and default model names.
- **Auto-discovery mapping**: Any standard vendor key exported in your shell (`OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, `DASHSCOPE_API_KEY`, etc.) maps straight to these presets via `clovapi profiles scan`.
- **Clean separation from Coding Plans**: Keeps pay-as-you-go official URLs distinct from Coding Plan endpoints (`kimi-code`, `glm-coding`, `minimax-code`, `ark-coding`, `bailian-plan`).

## Reference table: 12 built-in official presets

| Preset ID | Vendor | Base URL | API Style | Default model | Auto-scanned env var |
| --- | --- | --- | --- | --- | --- |
| `openai` | OpenAI | `https://api.openai.com/v1` | `responses` | `gpt-4.1` | `OPENAI_API_KEY` |
| `anthropic` | Anthropic | `https://api.anthropic.com` | `message` | `claude-sonnet-4-5` | `ANTHROPIC_API_KEY` |
| `gemini` | Google Gemini | `https://generativelanguage.googleapis.com/v1beta` | `gemini` | `gemini-2.5-pro` (also `gemini-4-hydrogen` / `carbon` / `neon`) | `GEMINI_API_KEY` |
| `deepseek` | DeepSeek | `https://api.deepseek.com/v1` | `chat` | `deepseek-chat` | `DEEPSEEK_API_KEY` |
| `kimi` | Kimi (Moonshot) | `https://api.moonshot.cn/v1` | `chat` | `kimi-k2.5` | `MOONSHOT_API_KEY` |
| `glm` | Zhipu GLM | `https://open.bigmodel.cn/api/paas/v4` | `chat` | `glm-4.7` | `ZHIPU_API_KEY` |
| `ark` | Volcengine Ark | `https://ark.cn-beijing.volces.com/api/v3` | `chat` | `doubao-seed-1-6` | `ARK_API_KEY` |
| `qwen` | Qwen (DashScope) | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `chat` | `qwen3-coder-plus` | `DASHSCOPE_API_KEY` |
| `minimax` | MiniMax | `https://api.minimaxi.com/v1` (Global: `https://api.minimax.io/v1`) | `chat` | `MiniMax-M2.5` | `MINIMAX_API_KEY` |
| `xai` | xAI Grok | `https://api.x.ai/v1` | `chat` | `grok-3` | `XAI_API_KEY` |
| `mistral` | Mistral | `https://api.mistral.ai/v1` | `chat` | `mistral-large-latest` | `MISTRAL_API_KEY` |
| `stepfun` | StepFun | `https://api.stepfun.com/v1` | `chat` | `step-2-16k` | `STEPFUN_API_KEY` |

## Runnable setup and verification

Pick presets visually in `clovapi serve` (`http://127.0.0.1:27484`), or add and test via CLI:

```bash
# Add DeepSeek and Qwen via CLI (connectivity verified before save)
clovapi add \
  --name deepseek \
  --api-style chat \
  --base-url https://api.deepseek.com/v1 \
  --api-key YOUR_DEEPSEEK_KEY \
  --model deepseek-chat

clovapi add \
  --name qwen \
  --api-style chat \
  --base-url https://dashscope.aliyuncs.com/compatible-mode/v1 \
  --api-key YOUR_DASHSCOPE_KEY \
  --model qwen3-coder-plus

# Or auto-import any API keys already exported in your environment
clovapi profiles scan
clovapi profiles import
```

Verify connectivity anytime:

```bash
clovapi profiles test --provider deepseek --model deepseek-chat --json
clovapi profiles test --provider qwen --model qwen3-coder-plus --json
```

## Common pitfalls and boundaries

- **Volcengine Ark endpoint IDs**: Standard Ark accounts often require your provisioned inference endpoint ID (`ep-...`) as the model string—add it to the `ark` model list if you created custom endpoints.
- **MiniMax CN vs. Global**: Mainland China keys use `https://api.minimaxi.com/v1`, while international accounts use `https://api.minimax.io/v1` (and Coding Plan keys belong on the `minimax-code` preset).
- **No `/v1` on Anthropic**: The official Anthropic preset base URL is `https://api.anthropic.com`; adding `/v1` causes double `/v1/v1` segments upstream.
