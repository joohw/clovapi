---
title: "AI API 遇到 429 限流或额度用尽怎么办？前缀精确路由与裸模型自动故障转移实践"
description: "解析本地统一网关如何处理首斜杠切分、嵌套模型 ID、裸模型优先级排序与额度感知故障转移。"
date: "2026-09-02"
---

当本地同时配置了直连供应商、聚合平台和 OAuth 订阅时，客户端往往面临两难：有些场景需要精确锁定某一家后端（例如调试特定供应商的定价或模型版本），另一些场景则希望只写一个通用模型名，在遇到限流（HTTP 429）、上游故障或套餐额度耗尽时自动切换到备用通道。clovapi 在统一网关入口（`http://127.0.0.1:27483`）同时提供了精确路由与裸模型优先级故障转移两套语义。

## 解决了什么痛点

- **嵌套斜杠模型 ID 被截断**：像 OpenRouter 上的 `anthropic/claude-sonnet-4` 或 Together AI 上的 `meta-llama/Llama-3.3-70B-Instruct-Turbo` 本身就包含 `/`，简单按斜杠拆分会破坏上游模型名。
- **跨协议、跨账号手动改配置**：主通道限流或 5xx 时，不再需要逐个修改编辑器或脚本里的 `base_url` 与 `model`。
- **静默额度耗尽**：结合本地静默额度轮询，高利用率或已耗尽的账号会自动降级或跳过，减少无效重试。

## 核心机制：首斜杠切分与 `route_backends` 优先级

clovapi 对入站请求的 `model` 字段采用“首斜杠切分（`strings.Cut(requested, "/")`）”策略：

1. **精确路由（`provider/model`）**：只有前缀匹配已配置的供应商 slug（如 `deepseek`、`openrouter`、`codex`、`claude-code`、`opencode-go`）时，网关才剥离第一个 `/` 之前的供应商标识，把剩余部分完整保留为上游模型 ID。因此 `openrouter/anthropic/claude-sonnet-4` 会命中 `openrouter`，上游收到的 `model` 依然是 `anthropic/claude-sonnet-4`。
2. **裸模型故障转移（`model`）**：当 `model` 不带有效供应商前缀时，网关会在所有已启用的供应商、自定义模型和 OAuth 订阅账号中检索匹配项，并按 `profiles.json` 中的 `route_backends` 顺序（`priority`、`weight`、`enabled`）以及当前额度健康状态排序。若主后端返回非预期错误或 429，网关会自动顺延尝试下一条可用路径——即使前后两个后端的上游协议不同（例如从 OpenAI Chat 切换到 Anthropic Messages）。
3. **作用域兼容路径**：如果旧工具只认单供应商固定路径，仍可使用 `http://127.0.0.1:27483/{providerId}/v1/...`。

## 可执行命令与验证示例

先启动网关并查看已聚合的统一模型列表：

```bash
clovapi proxy start
curl http://127.0.0.1:27483/v1/models
```

查看派生路由表与优先级顺序（`__debug/routes` 支持按 `provider_id` 或 `model_id` 过滤）：

```bash
curl "http://127.0.0.1:27483/__debug/routes?model_id=claude-sonnet-4"
```

在正式发请求前，可用 `__debug/resolve-route` 预演最终命中的主路由和上游地址：

```bash
# 精确路由到 OpenRouter（保留嵌套斜杠模型名）
curl "http://127.0.0.1:27483/__debug/resolve-route?model_id=openrouter/anthropic/claude-sonnet-4&ingress_style=chat"

# 裸模型名路由（返回匹配到的候选路由数量与首选后端）
curl "http://127.0.0.1:27483/__debug/resolve-route?model_id=claude-sonnet-4&ingress_style=chat"
```

实际发起精确路由调用与裸模型自动故障转移调用：

```bash
# 1) 精确锁定 DeepSeek
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"deepseek/deepseek-chat","messages":[{"role":"user","content":"Review this SQL query"}]}'

# 2) 裸模型名按优先级自动故障转移
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"claude-sonnet-4","messages":[{"role":"user","content":"Summarize changes"}]}'
```

## 注意事项与边界

- **前缀优先匹配已配置供应商**：只有 `/` 前缀能匹配到已加载的供应商 ID 时才执行精确路由；若本身是带 `/` 的裸模型名且前缀不是本地供应商 ID，网关会按完整模型 ID 匹配。
- **额度感知避让**：当某个订阅或 Coding Plan 账号利用率接近上限（默认阈值 90%）时，路由排序会自动把低占用账号前置；若所有候选均已耗尽，网关会直接返回 HTTP 503（`all route backends are unavailable: usage exhausted`）。
- **流式传输已落盘后不再重切**：故障转移发生在读取上游响应头或非流式错误阶段；一旦流式 SSE 已经开始向下游写出数据，不会在半截响应里切换另一个模型。
