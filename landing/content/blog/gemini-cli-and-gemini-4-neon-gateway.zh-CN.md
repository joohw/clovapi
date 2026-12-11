---
title: "Gemini CLI 与 Gemini 4 Neon 怎么接入多供应商：用 GOOGLE_GEMINI_BASE_URL 连到本地网关"
description: "通过 GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:27483 让 Gemini CLI 支持 Gemini 4 Neon/Hydrogen/Carbon 与跨供应商故障转移。"
date: "2026-09-16"
---

Google 官方的 **Gemini CLI** 以及低延迟编码主力 **Gemini 4 Neon**（`gemini-4-neon`）在日常终端编程里非常顺手，但它默认只认 Google 原生的 `/v1beta/models/{model}:generateContent` 协议，并且只能直连官方服务器。如果你想在保留 Gemini CLI 原生体验的同时，实现：遇到官方限流时自动切到备用 Key、通过独立出站代理访问 Google，甚至在 Gemini CLI 里直接调 DeepSeek 或 Claude，只需用 `GOOGLE_GEMINI_BASE_URL` 把流量导向本地统一网关。

## 解决了什么痛点

- **绕开 `/v1beta` 路径拼接坑**：Gemini CLI 会在 `GOOGLE_GEMINI_BASE_URL` 后面自己拼 `/v1beta/models/...:generateContent`。很多人习惯填成 `.../v1` 或 `.../v1beta`，结果拼出 404。本地统一网关的根地址 `http://127.0.0.1:27483` 正好原生承接 `/v1beta/models/...` 请求。
- **在 Gemini CLI 中跨协议调用任意模型**：即使你的备用额度是 DeepSeek、OpenRouter 或 Claude 订阅，本地网关也会自动把入站 Gemini `generateContent`（含流式 SSE 与工具调用）双向转换成目标供应商协议。
- **记录每一次调用上下文与耗时**：Gemini CLI 本身的终端输出不留完整请求体，经由本地网关后，每次对话、Tool Call 与 Token 消耗都会保留在本地调用日志中。

## 接入步骤与可执行命令

### 1. 配置 Google Gemini 预设并添加 Gemini 4 Neon / Hydrogen

通过 CLI 添加 Gemini 预设（或运行 `clovapi serve` 在「供应商」页选择 **Google Gemini**）：

```bash
clovapi add \
  --name gemini \
  --api-style gemini \
  --base-url https://generativelanguage.googleapis.com/v1beta \
  --api-key YOUR_GEMINI_API_KEY \
  --model gemini-4-neon

clovapi proxy start
```

### 2. 配置 Gemini CLI 环境变量

注意 `GOOGLE_GEMINI_BASE_URL` 填根地址（**不要加 `/v1` 或 `/v1beta`**），`GEMINI_API_KEY` 可填任意非空占位值：

```bash
# macOS / Linux (bash / zsh)
export GOOGLE_GEMINI_BASE_URL="http://127.0.0.1:27483"
export GEMINI_API_KEY="clovapi"

# 启动 Gemini CLI 并指定 Gemini 4 Neon（或 Carbon / Hydrogen）
gemini -m gemini/gemini-4-neon
```

Windows PowerShell 下：

```powershell
$env:GOOGLE_GEMINI_BASE_URL = "http://127.0.0.1:27483"
$env:GEMINI_API_KEY = "clovapi"

gemini -m gemini/gemini-4-neon
```

### 3. 直接用 `curl` 验证 `/v1beta` 通道（含跨协议测试）

```bash
# 调用 Gemini 4 Neon
curl "http://127.0.0.1:27483/v1beta/models/gemini/gemini-4-neon:generateContent" \
  -H "Content-Type: application/json" \
  -d '{
    "contents": [{"role": "user", "parts": [{"text": "Write a concise regex to match semantic versions."}]}]
  }'

# 用同样的 Gemini v1beta 格式调用 DeepSeek（网关自动转译为 OpenAI Chat）
curl "http://127.0.0.1:27483/v1beta/models/deepseek/deepseek-chat:generateContent" \
  -H "Content-Type: application/json" \
  -d '{
    "contents": [{"role": "user", "parts": [{"text": "Summarize the difference between TCP and UDP."}]}]
  }'
```

## 注意事项与边界

- **模型前缀编码**：当通过 URL 路径传 `gemini/gemini-4-neon` 时，如某些 SDK 对斜杠进行了 URL 转义（`gemini%2Fgemini-4-neon`），本地网关也会正确解码识别；如果不带 `gemini/` 前缀而直接传裸名 `gemini-4-neon`，则会按优先级自动匹配已启用的供应商进行故障转移。
- **使用 `http://127.0.0.1:27483` 的安全性**：Gemini CLI 要求自定义 Base URL 使用 HTTPS，但对 `127.0.0.1`、`localhost` 和 `[::1]` 例外允许使用纯本地 HTTP。
- **国内访问出站代理**：如果直连 `generativelanguage.googleapis.com` 不通，可在 Web 控制台设置 → 全局出站代理或 `gemini` 供应商详情中单独配置 HTTP/SOCKS5 代理。
