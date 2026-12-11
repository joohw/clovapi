---
title: "如何让 Codex CLI 调用 Claude、DeepSeek 与 Gemini 4：Responses API 本地桥接指南"
description: "通过 ~/.codex/config.toml 与 /v1/responses 统一入口，把 Codex CLI 和兼容客户端接入多供应商与多账号池。"
date: "2026-08-05"
---

OpenAI Responses API（`/v1/responses`）与 Codex CLI 的默认配置通常绑定在单一官方通道上。当你需要同时在多个 Codex 订阅账号间排序调度、把 Responses 请求转接到 Claude / DeepSeek / Coding Plan，或者保留所有调用记录以便事后检索时，可以把 Codex CLI 的 `model_provider` 指向 clovapi 本地统一网关。

## 解决了什么痛点

- **单一配置切换任意后端**：无需每次手改 `OPENAI_API_KEY` 或删改环境变量，在 `config.toml` 中保留一个 `clovapi` provider 即可。
- **让 Responses 客户端用上非 Responses 后端**：即使某个上游只提供 Chat Completions 或 Anthropic Messages，clovapi 也能把入站 `/v1/responses` 的 `input`、`instructions` 与 `function_call` 转译后发送。
- **多 Codex 账号与代理隔离**：如果你在 clovapi 中配置了多个 Codex 订阅账号并分别指定了独立出站代理，网关会统一管理令牌、刷新与请求头规范化。

## 配置结构：`~/.codex/config.toml` 与网关端点

在 clovapi Web 控制台（`clovapi serve`）的「快速使用」Tab 中已内置标准配置片段。编辑 `~/.codex/config.toml`（Windows 下位于 `%USERPROFILE%\.codex\config.toml`）：

```toml
model_provider = "clovapi"
model = "codex/gpt-5.4"

[model_providers.clovapi]
name = "clovapi"
base_url = "http://127.0.0.1:27483/v1"
wire_api = "responses"
```

如果你只想用裸模型名（如 `gpt-5.4`）触发多账号优先级调度，也可以把 `model` 设为 `gpt-5.4`。

确保本地网关已启动：

```bash
clovapi proxy start
clovapi auth status
```

如果不通过 Codex CLI，而是自己用 `curl` 或脚本调用 `/v1/responses`：

```bash
# 调用 Codex OAuth 订阅后端
curl http://127.0.0.1:27483/v1/responses \
  -H "Content-Type: application/json" \
  -d '{
    "model": "codex/gpt-5.4",
    "input": "List three common causes of Go goroutine leaks."
  }'

# 用同一个 /v1/responses 接口跨协议调用 DeepSeek
curl http://127.0.0.1:27483/v1/responses \
  -H "Content-Type: application/json" \
  -d '{
    "model": "deepseek/deepseek-chat",
    "input": "Write a minimal Go HTTP health handler."
  }'
```

## 上游请求头与流式处理细节

针对不同的上游目标，clovapi 在转发 `/v1/responses` 时会自动处理差异：
- 命中 `subscription:codex` 时，自动附带 `Authorization: Bearer ...`、`chatgpt-account-id`、`Originator: codex_cli_rs`、`User-Agent: codex_cli_rs/0.104.0` 与 `Accept: text/event-stream`，请求 `/codex/responses`；若调用方未开启 `stream: true`，网关会在本地聚合上游 SSE 事件后再返回完整 JSON。
- 命中常规 OpenAI Responses API 时，注入 `OpenAI-Beta: responses=experimental` 并安全透传非敏感头（如 `X-Request-Id`）。

## 注意事项与边界

- **本地扫描自环防护**：clovapi 扫描 `~/.codex/config.toml` 时，若发现 `base_url` 指向自身网关端口（如 `http://127.0.0.1:27483/v1`），会自动跳过导入该 API 条目，而仍正常复用 `~/.codex/auth.json` 中的原生 OAuth 订阅凭据。
- **使用占位密钥**：在 `clovapi` 本地统一入口中，客户端仅需提供任意非空 API Key（或通过 `OPENAI_API_KEY=clovapi` 传入），真实上游认证始终由网关从本地状态注入。
- **查看转换明细**：如遇到字段不兼容，可运行 `clovapi proxy logs list --limit 10` 查看完整入站与上游 JSON。
