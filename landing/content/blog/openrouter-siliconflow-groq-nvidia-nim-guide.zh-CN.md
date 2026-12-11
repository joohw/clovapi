---
title: "OpenRouter、SiliconFlow、Groq 与 NVIDIA NIM 怎么一起用？7 大聚合平台统一路由指南"
description: "梳理 OpenRouter、SiliconFlow、Groq、Together AI、Fireworks、NVIDIA NIM 与 ModelScope 七大聚合平台预设，用统一入口实现混用与限流自动切换。"
date: "2026-11-04"
---

很多开发者手头不只一家 API 聚合平台：需要闭源旗舰与多厂商对比时用 **OpenRouter**，跑超低延迟开源小模型时用 **Groq** 或 **Fireworks**，国内低延迟调用开源模型或免费额度时用 **SiliconFlow**、**ModelScope（魔搭）**，偶尔还会用 **Together AI** 或 **NVIDIA NIM** 的免费开发配额。但每家聚合平台的 Base URL、模型命名（有的带多层斜杠如 `accounts/fireworks/models/deepseek-v3`）都不一致，在各编辑器里切来切去极易出错。

## 解决了什么痛点

- **保留多层斜杠的模型 ID 不被截断**：聚合平台的模型名普遍自带 `/`（例如 `anthropic/claude-sonnet-4`、`meta-llama/Llama-3.3-70B-Instruct-Turbo`、`accounts/fireworks/models/deepseek-v3`）。clovapi 只剥离第一段供应商前缀（如 `openrouter/`、`fireworks/`），把后面的完整模型名原样送到上游。
- **速度、价格与免费配额混编**：用 `groq/` 跑高频草稿和自动补全，用 `openrouter/` 跑复杂代码审查，用 `siliconflow/` 或 `modelscope/` 跑中文与 Qwen/DeepSeek 任务，全部共用同一个 `http://127.0.0.1:27483/v1` 地址。
- **跨聚合平台自动故障转移**：当主平台返回 429 限流或余额不足时，使用裸模型名即可按本地优先级顺延切换到下一家聚合平台或直连官方 API。

## 7 大聚合平台内置预设一览

在 `clovapi serve` 的「供应商 → 聚合平台」分类中可直接选用以下 7 项预设：

| 预设 ID | 名称 | Base URL | 默认模型示例 | 余额自动轮询 |
| --- | --- | --- | --- | --- |
| `openrouter` | OpenRouter | `https://openrouter.ai/api/v1` | `anthropic/claude-sonnet-4` | 支持（`/api/v1/credits`） |
| `siliconflow` | SiliconFlow | `https://api.siliconflow.cn/v1` | `deepseek-ai/DeepSeek-V3` | 支持（`.cn` 与 `.com` 均支持） |
| `groq` | Groq | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | — |
| `together` | Together AI | `https://api.together.xyz/v1` | `meta-llama/Llama-3.3-70B-Instruct-Turbo` | — |
| `fireworks` | Fireworks | `https://api.fireworks.ai/inference/v1` | `accounts/fireworks/models/deepseek-v3` | — |
| `nvidia` | NVIDIA NIM | `https://integrate.api.nvidia.com/v1` | `deepseek-ai/deepseek-v3` | — |
| `modelscope` | ModelScope | `https://api-inference.modelscope.cn/v1` | `Qwen/Qwen2.5-Coder-32B-Instruct` | — |

## 可执行添加与调用示例

如果你在 Shell 中已经配置过 `OPENROUTER_API_KEY`、`SILICONFLOW_API_KEY`、`GROQ_API_KEY`、`TOGETHER_API_KEY`、`FIREWORKS_API_KEY` 或 `NVIDIA_API_KEY`，可直接一键扫描导入：

```bash
clovapi profiles scan
clovapi profiles import
```

也可以通过 CLI 显式添加（以 OpenRouter 与 Fireworks 为例，保存前会自动做连通性探测）：

```bash
clovapi add \
  --name openrouter \
  --api-style chat \
  --base-url https://openrouter.ai/api/v1 \
  --api-key YOUR_OPENROUTER_KEY \
  --model anthropic/claude-sonnet-4

clovapi add \
  --name fireworks \
  --api-style chat \
  --base-url https://api.fireworks.ai/inference/v1 \
  --api-key YOUR_FIREWORKS_KEY \
  --model accounts/fireworks/models/deepseek-v3

clovapi proxy start
```

通过统一入口分别调用不同聚合平台上的多层斜杠模型：

```bash
# 调用 OpenRouter（上游收到 model: "anthropic/claude-sonnet-4"）
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"openrouter/anthropic/claude-sonnet-4","messages":[{"role":"user","content":"Review this PR diff"}]}'

# 调用 Fireworks（上游收到 model: "accounts/fireworks/models/deepseek-v3"）
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"fireworks/accounts/fireworks/models/deepseek-v3","messages":[{"role":"user","content":"Generate unit tests"}]}'
```

## 注意事项与边界

- **OpenRouter 来源透传头**：如果客户端发请求时带了 `HTTP-Referer` 或 `X-Title`，clovapi 会在常规 API 转发时安全透传这两个标识头，方便你在 OpenRouter 控制台查看应用归因统计。
- **SiliconFlow 国际版域名**：内置预设默认使用国内站 `https://api.siliconflow.cn/v1`；如果你使用的是国际站 Key，在添加时把 Base URL 改为 `https://api.siliconflow.com/v1`，余额查询同样会自动适配 USD 账单。
- **各家模型 ID 大小写敏感**：部分聚合平台（如 Together AI 与 ModelScope）严格区分模型 ID 大小写，建议先在控制台拉取列表或调用 `GET http://127.0.0.1:27483/v1/models` 复制精确 ID。
