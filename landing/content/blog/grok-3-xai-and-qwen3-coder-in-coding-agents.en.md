---
title: "How to Mix xAI Grok, Qwen3-Coder, MiniMax M2.5, and DeepSeek in Daily Coding Workflows"
description: "Configure xAI Grok, Qwen3-Coder, MiniMax M2.5, and DeepSeek side by side behind one local endpoint and route across them without changing client configs."
date: "2027-01-06"
---

Modern coding workflows rarely rely on a single model. Developers often pair **xAI Grok** (`grok-3`) for fast reasoning, **Qwen3-Coder** (`qwen3-coder-plus`) for refactoring and bilingual codebases, **MiniMax M2.5** for high-throughput coding plans, and **DeepSeek** (`deepseek-chat`) as a dependable daily workhorse. Keeping all four configured inside separate tools or env files wastes time—putting them behind one local gateway makes switching instant.

## What problem this solves

- **One endpoint for four vendor styles**: Call `xai/grok-3`, `qwen/qwen3-coder-plus`, `minimax/MiniMax-M2.5`, and `deepseek/deepseek-chat` from the same `http://127.0.0.1:27483/v1` URL.
- **Bridge MiniMax Code's Anthropic surface seamlessly**: MiniMax Code uses an Anthropic-compatible root while xAI, Qwen, and DeepSeek speak OpenAI Chat—your local gateway handles translation automatically.
- **Independent network paths**: Route `xai` through an outbound proxy if needed while keeping domestic endpoints direct.

## Quick setup via CLI or Web UI

Add them visually under **Providers** in `clovapi serve` (`http://127.0.0.1:27484`), or run `clovapi add` (each command tests connectivity before saving):

```bash
# 1. xAI Grok
clovapi add \
  --name xai \
  --api-style chat \
  --base-url https://api.x.ai/v1 \
  --api-key YOUR_XAI_KEY \
  --model grok-3

# 2. Qwen (DashScope)
clovapi add \
  --name qwen \
  --api-style chat \
  --base-url https://dashscope.aliyuncs.com/compatible-mode/v1 \
  --api-key YOUR_DASHSCOPE_KEY \
  --model qwen3-coder-plus

# 3. MiniMax (for Coding Plan use https://api.minimaxi.com/anthropic with --api-style message)
clovapi add \
  --name minimax \
  --api-style chat \
  --base-url https://api.minimaxi.com/v1 \
  --api-key YOUR_MINIMAX_KEY \
  --model MiniMax-M2.5

# 4. DeepSeek
clovapi add \
  --name deepseek \
  --api-style chat \
  --base-url https://api.deepseek.com/v1 \
  --api-key YOUR_DEEPSEEK_KEY \
  --model deepseek-chat

clovapi proxy start
```

## Calling all four from one client

```bash
# 1) Call xAI Grok
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"xai/grok-3","messages":[{"role":"user","content":"Review this Go middleware for race conditions"}]}'

# 2) Call Qwen3-Coder Plus
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"qwen/qwen3-coder-plus","messages":[{"role":"user","content":"Refactor this table component to reduce re-renders"}]}'

# 3) Drive MiniMax M2.5 inside Claude Code
ANTHROPIC_BASE_URL=http://127.0.0.1:27483 \
ANTHROPIC_AUTH_TOKEN=clovapi \
ANTHROPIC_MODEL=minimax/MiniMax-M2.5 \
claude
```

## Caveats and boundaries

- **MiniMax CN vs. Global domains**: Mainland China keys use `https://api.minimaxi.com/v1` (or `/anthropic` for Coding Plan), while international accounts use `https://api.minimax.io/v1` (or `/anthropic`).
- **DashScope pay-as-you-go vs. Bailian Token Plan**: Standard Qwen API keys use `qwen` (`dashscope.aliyuncs.com/compatible-mode/v1`), whereas Token Plan subscriptions use `bailian-plan` (`token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`).
- **Per-provider proxy override**: Assign `outbound_proxy` to `xai` alone if needed without slowing down regional endpoints.
