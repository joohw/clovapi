---
title: "如何使用 Gemini 4 Carbon 与 Gemini 4 Hydrogen：API 接入、思考等级与在 Claude Code 中调用"
description: "对比 gemini-4-carbon 与 gemini-4-hydrogen 的适用场景与思考参数边界，并演示如何通过本地统一网关在 OpenAI SDK、Claude Code 与原生 v1beta 接口中无缝调用。"
date: "2026-07-15"
---

随着 Google Gemini 4 系列发布，越来越多开发者开始在日常编码与复杂推理任务中混用 `gemini-4-hydrogen` 与 `gemini-4-carbon`：前者主打高速度、低成本和 1M 统一上下文（适合日常编码、Agent 工具循环与多模态分析），后者面向复杂工程、科学推理与长程验证。但直接接入时常见两个卡点：一是原生 `v1beta` 接口与 OpenAI / Anthropic 客户端格式不兼容；二是 Carbon 的 `thinking_level` 参数一旦传入不兼容字段就会返回 HTTP 400。

## 解决了什么痛点

- **区分 `gemini-4-hydrogen` 与 `gemini-4-carbon` 的定位与参数边界**：避免把 `thinking_budget` 或 `MINIMAL` 误传给 Carbon 导致 400 校验失败，也避免把高频简单工具调用全部打到高成本旗舰模型上。
- **一套本地入口同时支持三种调用方式**：无需为原生 Google GenAI SDK、OpenAI SDK 和 Claude Code 分别维护不同中转脚本，通过 clovapi 本地网关（`http://127.0.0.1:27483`）即可在 Google 原生 `/v1beta` 与 OpenAI / Anthropic 协议间双向转换。
- **保留现有本地配置与代理环境**：国内/受限网络环境下，可直接在供应商层为 Gemini 单独绑定 HTTP/SOCKS5 出站代理，而不影响 DeepSeek、GLM 或本地 Ollama 的直连路由。

## Gemini 4 Hydrogen 与 Carbon 核心参数对比

| 模型 ID | 定位与典型场景 | 统一上下文窗口 | 思考配置与常见边界 |
| --- | --- | --- | --- |
| `gemini-4-hydrogen` | 日常高频编码、Agent 工具调用、快速多模态解析 | 1,048,576 tokens（输入+输出+思考共享） | 支持 `low` / `medium` / `high` / `xhigh` 思考等级；同步默认最大输出 65,536 tokens |
| `gemini-4-carbon` | 复杂架构设计、困难 Bug 根因定位、长程验证 | 1,048,576 tokens（输入+输出+思考共享） | 仅支持 `LOW` / `MEDIUM` / `HIGH` 思考等级；**传入 `thinking_budget` 或 `MINIMAL` 会直接返回 HTTP 400**，且会忽略自定义 `temperature`、`top_p`、`top_k` |

## 配置步骤与可执行命令

### 1. 在本地网关中添加 Google Gemini 预设

通过 CLI 一键添加并完成连通性测试（也支持在 `clovapi serve` 控制台的「供应商」页选择 **Google Gemini** 预设可视化填写，并按需配置该供应商独立的出站代理）：

```bash
clovapi add \
  --name gemini \
  --api-style gemini \
  --base-url https://generativelanguage.googleapis.com/v1beta \
  --api-key YOUR_GEMINI_API_KEY \
  --model gemini-4-hydrogen

clovapi proxy start
```

### 2. 原生 Gemini `v1beta` 格式直接调用

本地网关完整保留 `/v1beta/models/{model}:generateContent` 入口，将模型前缀写作 `gemini/gemini-4-hydrogen` 或 `gemini/gemini-4-carbon`：

```bash
curl "http://127.0.0.1:27483/v1beta/models/gemini/gemini-4-hydrogen:generateContent" \
  -H "Content-Type: application/json" \
  -d '{
    "contents": [{"role": "user", "parts": [{"text": "Explain Go interface nil trap in 4 lines."}]}]
  }'
```

### 3. 用 OpenAI Chat Completions 客户端调用 Gemini 4

如果你的脚本或 IDE 插件只支持 OpenAI `/v1/chat/completions`，无需修改客户端格式，网关会在本地完成协议转换：

```bash
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gemini/gemini-4-carbon",
    "messages": [{"role": "user", "content": "Audit this lock ordering for potential deadlocks."}]
  }'
```

### 4. 在 Claude Code 中直接切换使用 Gemini 4

把 Claude Code 的 `ANTHROPIC_BASE_URL` 指向本地根地址，主模型使用 `gemini-4-carbon` 处理复杂规划，辅助轻量模型使用 `gemini-4-hydrogen`：

```bash
export ANTHROPIC_BASE_URL=http://127.0.0.1:27483
export ANTHROPIC_AUTH_TOKEN=clovapi
export ANTHROPIC_MODEL=gemini/gemini-4-carbon
export ANTHROPIC_SMALL_FAST_MODEL=gemini/gemini-4-hydrogen

claude
```

## 注意事项与边界

- **共享 1M 上下文额度**：Gemini 4 的 `1,048,576` tokens 是输入、思考与输出合并计算上限，而不是“1M 输入 + 1M 输出”。长输出场景需留意总预算。
- **Carbon 采样参数与思考字段限制**：向 `gemini-4-carbon` 传参时不要硬编码 `thinking_budget` 或 `MINIMAL` 思考等级；若在多供应商间做裸模型故障转移，建议先用 `clovapi profiles test --provider gemini --model gemini-4-carbon --json` 验证参数兼容性。
- **密钥与代理隔离**：如需通过特定区域代理访问 `generativelanguage.googleapis.com`，在 `profiles.json` 中为 `gemini` 单独设置 `outbound_proxy`（如 `socks5h://127.0.0.1:7890`）即可，不会拖慢其他国内直连模型。
