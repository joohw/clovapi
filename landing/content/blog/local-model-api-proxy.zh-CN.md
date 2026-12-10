---
title: "为什么需要本地统一 AI API 网关"
description: "将 12+ 供应商预设、OAuth 订阅、本地 Ollama 与四种协议收敛到一个极简高速的本地网关。"
date: "2026-07-08"
---

模型 API 的配置常常散落在编辑器、CLI 工具和业务脚本里：一处填 Base URL，一处填密钥，换一家供应商又要切另一套请求格式。clovapi 的设计思路是把所有差异收敛在本地一个极简、高速的统一网关里。

## 一个统一本地入口

本地统一网关默认监听 `http://127.0.0.1:27483`：

- OpenAI 兼容客户端指向 `http://127.0.0.1:27483/v1`（`/v1/models`、`/v1/chat/completions`、`/v1/responses`）
- Anthropic 与 Gemini 客户端指向 `http://127.0.0.1:27483`（`/v1/messages`、`/v1beta/models/{model}:generateContent`）

传入 `provider/model`（如 `deepseek/deepseek-chat`、`openrouter/anthropic/claude-sonnet-4`）即可精确路由；只传裸模型名时，网关会按你在本地配置的优先级顺序自动故障转移。旧版 `/{providerId}/v1/...` 作用域路径也继续兼容。

## 聚合全部本地与云端供给

clovapi 内置 12+ 常用供应商预设（OpenAI、Anthropic、Google Gemini、DeepSeek、Kimi、智谱 GLM、火山方舟、Qwen、OpenRouter、SiliconFlow、Groq、xAI），同时支持自定义 API 端点、Claude / Codex OAuth 订阅以及本机 Ollama（`127.0.0.1:11434`）。

所有配置与凭据保存在 `~/.config/clovapi/profiles.json`（Windows 为 `%APPDATA%\clovapi\profiles.json`），没有任何云端中转或外部平台接口。

## 四协议双向无损转换

客户端只需保留自己习惯的请求格式：

- OpenAI Chat Completions
- OpenAI Responses
- Anthropic Messages
- Google Gemini

clovapi 在本地 Go 网关边界完成四者之间的双向转换，完整处理流式 SSE 分片、tool calls、推理字段与 token 用量，并通过 `clovapi serve`（`http://127.0.0.1:27484`）的四栏 Web 界面或「Clov API代理」桌面端集中管理。
