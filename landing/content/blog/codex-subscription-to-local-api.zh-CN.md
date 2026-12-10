---
title: "把 Codex 与 Claude 订阅接成本地统一 API"
description: "用 clovapi 将 OAuth 订阅通过 http://127.0.0.1:27483/v1 暴露为统一接口，支持跨协议转换与故障转移。"
date: "2026-07-08"
---

Codex 与 Claude 官方 OAuth 订阅适合交互式编码，但大量编辑器、脚本和 Agent 工具更希望直接连接一个稳定的本地 API 地址。clovapi 将登录态管理与请求转发留在本地：一次登录，即可通过统一网关调用。

## 基本流程

```bash
npm i -g @clovapi/cli
clovapi auth login --provider codex
clovapi auth login --provider claude-code
clovapi proxy start
```

网关启动后，OpenAI 兼容客户端直接指向：

```text
http://127.0.0.1:27483/v1
```

通过 `provider/model` 前缀即可精确路由到订阅后端：

```bash
curl http://127.0.0.1:27483/v1/responses \
  -H "Content-Type: application/json" \
  -d '{"model":"codex/gpt-5.4","input":"Summarize the staged diff"}'
```

OAuth 凭证只保存在本机 `~/.config/clovapi/profiles.json`（Windows 为 `%APPDATA%\clovapi\profiles.json`），网关在转发时自动附带并刷新认证信息。

## 为什么接入统一本地网关

- **客户端配置零变更**：所有工具只需指向 `http://127.0.0.1:27483/v1`（Anthropic 与 Gemini 客户端指向 `http://127.0.0.1:27483`）。
- **四协议双向转换**：即使客户端只发 OpenAI Chat Completions 或 Anthropic Messages，clovapi 也能在本机完成流式 SSE、工具调用与推理字段的双向桥接。
- **优先级故障转移**：传入裸模型名时，可与 DeepSeek、OpenRouter 或其他已配置供应商按优先级自动切换。
- **兼容独立入口**：若旧客户端需要单供应商作用域路径，也继续支持 `http://127.0.0.1:27483/codex/v1/responses`。

## 调试建议

如果请求失败，可运行 `clovapi serve` 打开内置四栏 Web 控制台（`http://127.0.0.1:27484`），或使用 CLI 快速定位：

```bash
clovapi proxy status --json
clovapi auth status
clovapi proxy logs list --limit 10
```

在「调用日志」面板中可以直接看到入站协议、上游状态码、转换后响应片段与错误信息。
