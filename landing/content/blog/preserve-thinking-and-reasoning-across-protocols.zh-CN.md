---
title: "为什么切模型后“思考过程（Thinking / Reasoning）”没了？跨协议推理字段兼容指南"
description: "解析 Claude thinking、OpenAI reasoning 与 Gemini 4 thinkingConfig 在跨协议调用中的映射逻辑，以及如何在调用日志中单独统计 reasoning_tokens。"
date: "2027-01-20"
---

很多开发者在把 Claude Code、Codex 或第三方客户端切到其他模型时，会遇到两个让人困惑的问题：一是明明选了带推理能力的模型（如 `gemini-4-carbon`、`deepseek-reasoner`、`claude-sonnet-4-5` 或 `gpt-5.4`），界面上却看不到思考过程，或者直接因为传了上游不认的 `thinking` / `reasoning_effort` 参数而报 400；二是想统计推理过程到底烧了多少 Token，却发现被混在总输出里算不清。

## 解决了什么痛点

- **四家协议的思考字段各自不同，容易互相报错**：
  - OpenAI Chat / DeepSeek 常见 `reasoning_content`；
  - OpenAI Responses 使用 `reasoning.effort` 与推理输出项；
  - Anthropic Messages 使用 `thinking` 内容块（以及 `thinking.budget_tokens`）；
  - Google Gemini 4 使用 `generationConfig.thinkingConfig`（以及 `thinking_level`）。
- **通过本地网关双向桥接思考内容**：跨协议转发时，网关的共享 IR 会保留思考配置和推理文本片段，防止在协议翻译过程中被静默丢弃或引发字段冲突。
- **独立记录 `reasoning_tokens`**：所有协议返回的推理 Token 都会单独提取存入 `call-logs.sqlite` 的 `reasoning_tokens` 列，方便你评估“思考”本身占了多少成本。

## 常见推理参数兼容对比与验证方法

在切换不同推理模型前，可以用下面的方式验证实际转换与返回效果：

### 1. 用 Anthropic `/v1/messages` 客户端调用 Gemini 4 Carbon / DeepSeek Reasoner

即使你的客户端是 Claude Code 或 Anthropic SDK，发出带思考要求的请求后，网关也会在本地将结果里的推理内容还原为对应响应结构，并把 `reasoning_tokens` 记入日志：

```bash
curl http://127.0.0.1:27483/v1/messages \
  -H "Content-Type: application/json" \
  -H "x-api-key: clovapi" \
  -H "anthropic-version: 2023-06-01" \
  -d '{
    "model": "gemini/gemini-4-carbon",
    "max_tokens": 4096,
    "messages": [{"role": "user", "content": "Prove why lock ordering prevents deadlocks."}]
  }'
```

### 2. 用 OpenAI Responses 接口调用思考模型

```bash
curl http://127.0.0.1:27483/v1/responses \
  -H "Content-Type: application/json" \
  -d '{
    "model": "codex/gpt-5.4",
    "reasoning": { "effort": "medium" },
    "input": "Analyze time complexity of this recursive parser."
  }'
```

### 3. 查看推理过程消耗了多少 `reasoning_tokens`

请求完成后，从本地日志读取精确的 Token 拆分（或导出 JSONL 批量分析）：

```bash
clovapi proxy logs list --limit 5
clovapi proxy logs read <CALL_ID>
```

在返回 JSON 的 `token_usage` 中可以清晰看到 `input_tokens`、`output_tokens`、`reasoning_tokens`、`cache_read_tokens` 四个维度。

## 注意事项与边界

- **留意具体模型的参数硬约束**：例如 `gemini-4-carbon` 仅支持 `LOW` / `MEDIUM` / `HIGH` 思考等级，不能强行传 `thinking_budget` 或 `MINIMAL`（上游会直接报 HTTP 400）。
- **部分客户端 UI 默认折叠思考块**：如果 `call-logs` 中已经能看到完整的 `reasoning_tokens` 和上游返回的推理片段，但编辑器界面没展开，通常是该客户端 UI 自身默认隐藏或仅对特定模型名渲染思考折叠面板。
- **Claude OAuth 直通保留原生思考签名**：使用 Claude 官方 OAuth 订阅接入 Claude Code 时，网关会走原生兼容编码路径，完整保留思维链签名与缓存控制块，避免多轮工具调用时出现 signature 校验错误。
