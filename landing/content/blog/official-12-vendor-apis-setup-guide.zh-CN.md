---
title: "DeepSeek、Kimi、智谱 GLM、火山方舟与 Qwen 等 12 家官方 API 接入地址与踩坑速查表"
description: "汇总 OpenAI、Anthropic、Gemini、DeepSeek、Kimi、GLM、Volcengine Ark、Qwen、MiniMax、xAI Grok、Mistral 与 StepFun 的标准 Base URL、默认协议与自动扫描环境变量。"
date: "2026-11-25"
---

自己手工对接各家官方大模型 API 时，最常浪费时间的就是翻文档核对细节：智谱 GLM 的版本路径是 `/api/paas/v4` 还是 `/v1`？火山方舟是 `/api/v3` 吗？阿里云百炼 DashScope 兼容模式是 `compatible-mode/v1` 吗？MiniMax 国内站和国际站域名差一个 `i` 字母？本文整理了 12 家官方直连供应商的标准接入地址、协议类型以及对应的环境变量自动扫描规则。

## 解决了什么痛点

- **一表查清 12 家官方预设 Base URL 与协议**：不用每次换新电脑或写新脚本就去翻 12 份开放平台文档。
- **搞清“官方按量 API”与“Coding Plan 专用端点”的区别**：避免把普通按量 Key 填到 Coding 端点（或反过来）导致鉴权报错。
- **配合环境变量一键扫描纳管**：只要 Shell 里导出过对应官方环境变量，运行 `clovapi profiles scan && clovapi profiles import` 即可直接生成可调用条目。

## 12 家官方 API 预设速查表

| 预设 ID | 供应商名称 | 默认 Base URL | 协议 (`apiStyle`) | 默认模型 | 自动扫描环境变量 |
| --- | --- | --- | --- | --- | --- |
| `openai` | OpenAI | `https://api.openai.com/v1` | `responses` | `gpt-4.1` | `OPENAI_API_KEY` |
| `anthropic` | Anthropic | `https://api.anthropic.com` | `message` | `claude-sonnet-4-5` | `ANTHROPIC_API_KEY` |
| `gemini` | Google Gemini | `https://generativelanguage.googleapis.com/v1beta` | `gemini` | `gemini-2.5-pro`（支持 `gemini-4-hydrogen` / `carbon` / `neon`） | `GEMINI_API_KEY` |
| `deepseek` | DeepSeek | `https://api.deepseek.com/v1` | `chat` | `deepseek-chat` | `DEEPSEEK_API_KEY` |
| `kimi` | Kimi (Moonshot) | `https://api.moonshot.cn/v1` | `chat` | `kimi-k2.5` | `MOONSHOT_API_KEY` |
| `glm` | Zhipu GLM | `https://open.bigmodel.cn/api/paas/v4` | `chat` | `glm-4.7` | `ZHIPU_API_KEY` |
| `ark` | Volcengine Ark | `https://ark.cn-beijing.volces.com/api/v3` | `chat` | `doubao-seed-1-6` | `ARK_API_KEY` |
| `qwen` | Qwen (DashScope) | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `chat` | `qwen3-coder-plus` | `DASHSCOPE_API_KEY` |
| `minimax` | MiniMax | `https://api.minimaxi.com/v1`（国际站：`https://api.minimax.io/v1`） | `chat` | `MiniMax-M2.5` | `MINIMAX_API_KEY` |
| `xai` | xAI Grok | `https://api.x.ai/v1` | `chat` | `grok-3` | `XAI_API_KEY` |
| `mistral` | Mistral | `https://api.mistral.ai/v1` | `chat` | `mistral-large-latest` | `MISTRAL_API_KEY` |
| `stepfun` | StepFun | `https://api.stepfun.com/v1` | `chat` | `step-2-16k` | `STEPFUN_API_KEY` |

## 可执行配置与批量测试命令

如果你在浏览器中配置，运行 `clovapi serve`（`http://127.0.0.1:27484`）在「供应商」页点选预设填入 API Key 即可；如果你习惯用命令行或脚本批量添加：

```bash
# 示例：添加 DeepSeek 与 Qwen 官方直连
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

# 如果环境变量里已经配过一批 Key，可以直接扫描并导入
clovapi profiles scan
clovapi profiles import
```

验证任意官方预设的真实连通性：

```bash
clovapi profiles test --provider deepseek --model deepseek-chat --json
clovapi profiles test --provider qwen --model qwen3-coder-plus --json
```

## 常见踩坑与边界

- **Volcengine Ark 模型接入点（Endpoint）**：火山方舟直连通常使用推理接入点 ID（如 `ep-...`）或预设模型名；如果在控制台新建了自定义推理接入点，记得在模型列表里把对应 `ep-...` ID 加进去。
- **MiniMax 国内站 vs 国际站**：国内平台密钥使用 `https://api.minimaxi.com/v1`，海外平台使用 `https://api.minimax.io/v1`；如果是 Coding Plan 套餐，则应使用专用预设 `minimax-code`（`/anthropic` 根路径）。
- **Anthropic 官方地址不带 `/v1`**：预设中 Anthropic 的 `baseUrl` 为 `https://api.anthropic.com`，不要额外加 `/v1`，避免请求时出现双 `/v1`。
