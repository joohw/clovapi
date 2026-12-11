---
title: "如何在编码 Agent 中混用 xAI Grok、Qwen3-Coder、MiniMax M2.5 与 DeepSeek"
description: "结合 xAI Grok、阿里云百炼 Qwen3-Coder、MiniMax M2.5 与 DeepSeek 的各自强项，在同一网关下按任务角色自由切换模型。"
date: "2027-01-06"
---

日常编码并不是只有一两个旗舰模型能打：**xAI Grok**（`grok-3`）在快速问答与工具推理上表现稳定，**通义千问 Qwen3-Coder**（`qwen3-coder-plus`）对中文工程语境与代码重构非常顺手，**MiniMax M2.5** 在 Coding Plan 与长上下文代码生成中性价比极高，而 **DeepSeek** 则是很多团队的日常主力底座。如果这些模型散落在四个不同的后台和接口格式里，你很难在同一个编码会话里随时切换。

## 解决了什么痛点

- **在一个模型下拉列表里同时用上四家强项**：无需来回切 Base URL，把四家预设全部纳管进本地网关即可用 `xai/`、`qwen/`、`minimax/`（或 `minimax-code/`）、`deepseek/` 前缀随意调度。
- **自动抹平 MiniMax Code 与其他三家的协议差异**：MiniMax Code 套餐默认走 Anthropic `/anthropic` 端点，而 xAI、Qwen 与 DeepSeek 默认走 OpenAI Chat 端点；通过统一入口调用时，本地网关自动完成协议转换。
- **支持国内与海外接口同时直连/代理分流**：给 `xai` 配独立代理，给 `qwen`、`deepseek`、`minimax` 保持直连。

## 快速配置四家模型预设

可以运行 `clovapi serve`（`http://127.0.0.1:27484`）从预设卡片点选添加，或用 CLI 一次配置好并自动验证连通性：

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

# 3. MiniMax（如使用 Coding Plan 可改用 https://api.minimaxi.com/anthropic + --api-style message）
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

如果你手头用的是阿里云百炼 Token Plan（`bailian-plan`）或 MiniMax Coding Plan（`minimax-code`），同样可以在预设里直接选用对应套餐端点。

## 在客户端与脚本里混用调用

配置完成后，所有客户端（OpenAI SDK、Claude Code、Codex、OpenClaw、Cline）都可以通过各自习惯的协议混用这四个模型：

```bash
# 1) 调用 xAI Grok
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"xai/grok-3","messages":[{"role":"user","content":"Review this Go middleware for race conditions"}]}'

# 2) 调用 Qwen3-Coder Plus
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"qwen/qwen3-coder-plus","messages":[{"role":"user","content":"Refactor this table component to reduce re-renders"}]}'

# 3) 在 Claude Code 中调用 MiniMax M2.5 或 DeepSeek
ANTHROPIC_BASE_URL=http://127.0.0.1:27483 \
ANTHROPIC_AUTH_TOKEN=clovapi \
ANTHROPIC_MODEL=minimax/MiniMax-M2.5 \
claude
```

## 注意事项与边界

- **区分 MiniMax 国内站与国际站**：国内版为 `https://api.minimaxi.com/v1`（Coding Plan 为 `/anthropic`），国际版为 `https://api.minimax.io/v1`（Coding Plan 为 `/anthropic`），Key 不可混用。
- **阿里云百炼普通按量 vs Token Plan**：普通按量端点为 `https://dashscope.aliyuncs.com/compatible-mode/v1`（预设 `qwen`），百炼 Token Plan 为 `https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`（预设 `bailian-plan`）。
- **xAI 出口代理**：若本地网络直连 `api.x.ai` 延迟较高，可在控制台为 `xai` 单独设置 `outbound_proxy` 而不影响国内三家直连速度。
