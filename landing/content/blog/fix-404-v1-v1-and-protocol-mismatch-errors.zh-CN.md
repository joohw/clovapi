---
title: "为什么自建或第三方接口总报 404 (/v1/v1) 或 400？一文搞懂 /v1 拼接与四协议桥接"
description: "排查 AI 客户端最常见的 404 /v1/v1/messages、Responses vs Chat 协议不匹配与模型前缀找不到问题，并给出本地网关修复方案。"
date: "2026-10-07"
---

把 DeepSeek、Gemini 或自建接口接进 Claude Code、Codex CLI、OpenCode 或 IDE 插件时，十有八九的初次报错不是密钥错了，而是下面三种“低级但高频”的兼容问题：路径拼出 `/v1/v1/messages` 导致 404、客户端发的是 `/v1/responses` 而上游只认 `/v1/chat/completions` 导致 400，或者模型 ID 少写了厂商前缀。

## 解决了什么痛点

- **终结 `/v1` 加不加的反复试错**：不同客户端有的自己拼 `/v1/messages`，有的自己拼 `/chat/completions`。搞清每类客户端的拼接规则，同时利用网关的 `/v1/v1/` 自动折叠兜底。
- **消除“客户端协议 ≠ 上游协议”的 400 报错**：Codex CLI 只发 `/v1/responses`，Claude Code 只发 `/v1/messages`，很多便宜 API 或本地服务只提供 `/v1/chat/completions`。通过本地共享 IR 双向转换，让客户端和上游不再互相挑食。
- **快速定位模型名与路径拼写问题**：用本地调用日志和轻量调试接口，一眼看清客户端实际发出的是什么路径和请求体。

## 三类高频报错与排查对照

| 现象 / HTTP 状态码 | 常见真实原因 | 正确配置或本地网关处理方式 |
| --- | --- | --- |
| **404 Not Found**（日志显示 `/v1/v1/messages`） | 给 Claude Code 或 Anthropic SDK 填 `ANTHROPIC_BASE_URL` 时末尾多加了 `/v1` | 应填根地址 `http://127.0.0.1:27483`；若客户端不慎传出 `/v1/v1/...`，clovapi 也会在解析入口自动折叠为 `/v1/...` |
| **404 Not Found**（OpenAI 客户端） | 给 OpenAI SDK / Cline / Roo Code 填地址时漏掉了 `/v1` | OpenAI 兼容客户端（除 Cherry Studio 等少数会自动补 `/v1` 的工具外）统一填写 `http://127.0.0.1:27483/v1` |
| **400 / 404**（Codex CLI 调用第三方） | `config.toml` 里填了只支持 Chat Completions 的地址，或使用了已废弃的 `wire_api = "chat"` | 将 `base_url` 指向 `http://127.0.0.1:27483/v1` 并保持 `wire_api = "responses"`，由网关在本地把 Responses 转为上游 Chat/Messages/Gemini |
| **400 Bad Request**（模型未解析） | 传入了未启用的模型名，或把 `openrouter/anthropic/claude-sonnet-4` 写错前缀 | 调用 `GET http://127.0.0.1:27483/v1/models` 核对完整 ID |

## 可执行排查命令

当客户端报错时，按下面三步在 30 秒内定位是路径问题、协议问题还是上游密钥问题：

```bash
# 1. 查看本地网关最近收到的真实入站路径与状态码
clovapi proxy logs list --limit 10

# 2. 查看某条失败调用的完整详情（含入站 URL、转换后上游路径与报错原文）
clovapi proxy logs read <CALL_ID>

# 3. 脱离客户端单独验证供应商与模型是否畅通
clovapi profiles test --provider deepseek --model deepseek-chat --json
```

如果你想在不动业务代码的情况下，验证一段 Anthropic `/v1/messages` 请求体会被网关如何转换成 OpenAI `/v1/responses` 或 `/v1/chat/completions`，可直接请求本地预览端点（不消耗任何上游额度）：

```bash
curl -X POST http://127.0.0.1:27483/__debug/transform-request \
  -H "Content-Type: application/json" \
  -d '{
    "ingress_style": "claude",
    "egress_style": "chat",
    "upstream": { "model": "deepseek-chat" },
    "ingress_body": {
      "model": "deepseek/deepseek-chat",
      "max_tokens": 256,
      "messages": [{ "role": "user", "content": "Hello" }]
    }
  }'
```

## 注意事项与边界

- **POST 请求必须携带 JSON Content-Type**：若代理请求的 `Content-Type` 不是 JSON（例如误传 `text/plain`），网关会返回 HTTP 415 提示修正请求头。
- **区分客户端报错与未进网关**：如果在 `clovapi proxy logs list` 中完全看不到该次请求，说明客户端根本没有连上 `127.0.0.1:27483`（常见于代理软件拦截或环境变量未生效）。
- **Scoped 兼容路径仍然有效**：如果某个老旧客户端强制拼接单供应商格式，也可以改用 `http://127.0.0.1:27483/{providerId}/v1` 进行隔离。
