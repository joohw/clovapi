---
title: "如何在 Claude Code 与 Codex 中接入本地 Ollama 和 LM Studio 离线模型"
description: "通过 11434 与 1234 端口自动发现本机模型，实现本地优先、云端兜底以及自动绕过出站代理的混合架构。"
date: "2026-08-19"
---

本地大模型（Ollama、LM Studio）适合隐私敏感代码、离线补全或低成本高频批处理，而复杂推理或长上下文任务仍常依赖云端 API。如果客户端需要在本地和云端之间来回切 Base URL，工作流会非常割裂。clovapi 内置了对 Ollama 与 LM Studio 的自动探测和统一路由，让本地模型像云端供应商一样出现在同一个 `/v1/models` 列表里。

## 解决了什么痛点

- **无需手动逐个录入本地模型名**：启动探测会自动查询 Ollama（`11434`）与 LM Studio（`1234`）当前已拉取或已加载的模型清单。
- **避免本机代理软件劫持回环流量**：很多开发者本机开着系统代理（如 `127.0.0.1:7890`），若网关在访问 `127.0.0.1:11434` 时误走全局代理会导致连接失败。clovapi 在 `internal/netproxy` 中强制对 `localhost` / `127.0.0.1` / `::1` 等回环地址绕过所有出站代理。
- **一套工具通吃本地与云端**：Claude Code（`/v1/messages`）或 OpenAI Responses 客户端可以直接通过 `ollama/<model>` 调用本地开源模型，无需额外适配层。

## 探测机制与路由结构

clovapi 对两类常见本地推理引擎采用不同的探测与存储映射：

1. **Ollama（默认 `http://127.0.0.1:11434/v1`）**
   - 探测地址：`GET http://127.0.0.1:11434/api/tags`（800ms 超时）。
   - 存储方式：`kind: "local"`、`local_provider: "ollama"`、`model_adapter: "ollama"`、`api_style: "chat"`。
   - 统一模型前缀：`ollama/<model_name>`（例如 `ollama/qwen2.5-coder:14b`）。
2. **LM Studio（默认 `http://127.0.0.1:1234/v1`）**
   - 探测地址：`GET http://127.0.0.1:1234/v1/models`（800ms 超时）。
   - 存储方式：自动导入为 `LM Studio`（provider ID `lm-studio`，`api_style: "chat"`，附带占位 key `lm-studio`）。
   - 统一模型前缀：`lm-studio/<model_id>`。

## 可执行命令与混合调用示例

先确认 Ollama 或 LM Studio 已经运行并加载了模型，然后让 clovapi 扫描并导入：

```bash
# 扫描本机来源（包含 Ollama 与 LM Studio）
clovapi profiles scan

# 一键导入发现的本地运行时与新模型
clovapi profiles import

# 查看已聚合到统一网关的所有模型
clovapi profiles models
```

启动网关后，直接通过统一入口验证模型列表和推理调用：

```bash
clovapi proxy start

# 查看是否已包含 ollama/... 或 lm-studio/...
curl http://127.0.0.1:27483/v1/models

# 精确调用本地 Ollama 模型
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"ollama/qwen2.5-coder:14b","messages":[{"role":"user","content":"Write a Makefile target for Go tests"}]}'

# 用 Anthropic Messages 客户端（例如 Claude Code）调用本地 LM Studio 模型
curl http://127.0.0.1:27483/v1/messages \
  -H "Content-Type: application/json" \
  -H "x-api-key: clovapi" \
  -H "anthropic-version: 2023-06-01" \
  -d '{"model":"lm-studio/qwen2.5-coder-7b-instruct","max_tokens":256,"messages":[{"role":"user","content":"Explain TCP TIME_WAIT"}]}'
```

## 注意事项与边界

- **本地服务未运行时的静默跳过**：若 `11434` 或 `1234` 端口未监听或返回模型列表为空，发现阶段会静默跳过，不会报错也不会阻塞 `clovapi serve` 启动。
- **不与云端混淆凭据**：Ollama 的 `local` 类型不要求真实 API Key；如果你需要连接局域网内另一台机器的 Ollama（非 `127.0.0.1`），可在 Web 控制台「供应商」页手动添加自定义供应商并填写对应内网 IP，且必要时将该供应商的出站代理设为 `direct`。
- **模型标签同步**：当你在 Ollama 新拉取了模型（`ollama pull ...`）后，在 Web 控制台点击刷新或重新执行 `clovapi profiles import --id local:ollama` 即可将新模型合并进已有列表。
