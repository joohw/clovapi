---
title: "怎么用 Anthropic SDK 或 Google GenAI SDK 调用 DeepSeek、GLM 和本地 Ollama"
description: "不用重写基于 @anthropic-ai/sdk 或 @google/genai 的现有项目，把 baseUrl 指向 http://127.0.0.1:27483 即可复用任何模型后端。"
date: "2026-11-18"
---

并不是所有项目都基于 OpenAI SDK 开发的。大量 Agent 框架和内部服务一开始就用官方 **Anthropic SDK**（`anthropic` / `@anthropic-ai/sdk`）编写了 `tool_use` 循环，或者用 **Google GenAI SDK**（`google-genai` / `@google/genai`）接入了文档与多模态工作流。当预算需要切换到 DeepSeek、智谱 GLM、OpenCode Go 甚至离线 Ollama 时，完全没必要重写业务代码——只需把这两个官方 SDK 的 `baseURL` 指到本地统一网关根地址即可。

## 解决了什么痛点

- **现有 Anthropic / Gemini 代码零改动**：保留 `client.messages.create` 或 `client.models.generate_content` 调用签名、`system` 提示词与工具回调逻辑。
- **跨协议实时互转**：入站 `/v1/messages` 或 `/v1beta/models/{model}:generateContent` 请求会在本机转换为目标后端所需的 OpenAI Chat 或 Responses 格式，返回时再按原 SDK 结构还原。
- **快速切换对照实验**：同一套 Anthropic Agent 评测脚本，只需把 `model` 从 `claude-code/claude-sonnet-4-5` 改成 `deepseek/deepseek-chat` 或 `gemini/gemini-4-carbon`，即可横向对比效果与成本。

## Anthropic 官方 SDK 接入示例

注意 Anthropic SDK 会自动在 `base_url` 后拼接 `/v1/messages`，因此应填写网关根地址 **`http://127.0.0.1:27483`**（不带 `/v1`）：

### Python (`pip install anthropic`)

```python
from anthropic import Anthropic

client = Anthropic(
    base_url="http://127.0.0.1:27483",
    api_key="clovapi",
)

msg = client.messages.create(
    model="deepseek/deepseek-chat",  # 或 glm-coding/glm-4.7、ollama/qwen2.5-coder:14b
    max_tokens=512,
    system="You are a concise Go code reviewer.",
    messages=[
        {"role": "user", "content": "Why should http.Client set timeouts in Go?"}
    ],
)

print(msg.content[0].text)
```

### TypeScript (`npm install @anthropic-ai/sdk`)

```ts
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({
  baseURL: "http://127.0.0.1:27483",
  apiKey: "clovapi",
});

const stream = client.messages.stream({
  model: "gemini/gemini-4-hydrogen",
  max_tokens: 512,
  messages: [{ role: "user", content: "Summarize three benefits of SQLite WAL mode." }],
});

for await (const event of stream) {
  if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
    process.stdout.write(event.delta.text);
  }
}
```

## Google GenAI SDK 接入示例

使用新版 Google GenAI SDK（`google-genai` / `@google/genai`）时，同样通过 `base_url` 指向根地址 **`http://127.0.0.1:27483`**，SDK 会自动请求 `/v1beta/models/{model}:generateContent`：

### Python (`pip install google-genai`)

```python
from google import genai
from google.genai import types

client = genai.Client(
    api_key="clovapi",
    http_options=types.HttpOptions(base_url="http://127.0.0.1:27483"),
)

# 直接调用 Gemini 4 Carbon
resp = client.models.generate_content(
    model="gemini/gemini-4-carbon",
    contents="List 3 edge cases when parsing URLs with nested slashes.",
)
print(resp.text)

# 同一套 Google GenAI SDK 代码直接调用本地 Ollama 或 DeepSeek
resp_ds = client.models.generate_content(
    model="deepseek/deepseek-chat",
    contents="Write a minimal systemd service unit for a Go binary.",
)
print(resp_ds.text)
```

## 注意事项与边界

- **Anthropic 与 Google SDK 均不带 `/v1`**：两款官方 SDK 各自会拼出 `/v1/messages` 和 `/v1beta/models/...`；即便不小心给 Anthropic 填了 `http://127.0.0.1:27483/v1`，clovapi 也会自动折叠重复的 `/v1/v1/`。
- **使用环境变量免改代码**：对于已经上线或不便改源码的工具，Anthropic SDK 可设置 `ANTHROPIC_BASE_URL=http://127.0.0.1:27483` 与 `ANTHROPIC_API_KEY=clovapi`；Google GenAI SDK / Gemini CLI 可设置 `GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:27483` 与 `GEMINI_API_KEY=clovapi`。
- **检查调用记录**：运行 `clovapi proxy logs list --limit 10` 可查看每一次转换后的入站协议、命中模型与实际消耗 Token。
