---
title: "同一份 Python / TypeScript OpenAI SDK 代码如何无缝切换 GPT、Claude、Gemini 4 与 DeepSeek"
description: "无需引入多家第三方 SDK 或重改消息解析逻辑，把官方 OpenAI SDK 指向 http://127.0.0.1:27483/v1 即可统一调用全平台模型、流式输出与工具调用。"
date: "2026-11-11"
---

写 Python 自动化脚本、TypeScript 后端或内部评测工具时，团队通常只想维护一套 **OpenAI 官方 SDK**（`openai` 包）。可一旦想对比 `gemini-4-carbon`、`claude-sonnet-4-5`、`deepseek-chat` 和本地 `ollama/qwen2.5-coder:14b` 的效果，传统做法就得引入 `anthropic`、`google-genai` 三四套依赖，还要分别写三套流式 SSE 解析和 Function Calling 回调。把官方 OpenAI SDK 指向本地统一网关，只需改一行 `model` 字符串就能跑通全部模型。

## 解决了什么痛点

- **零额外依赖成本**：项目里只保留 `openai` 一个 SDK，不再为 Anthropic Messages 和 Google Gemini 各自封装 Adapter。
- **同时兼容 Chat Completions 与 Responses API**：无论你习惯写 `client.chat.completions.create` 还是新版 `client.responses.create`，本地网关都会双向转译成上游后端所需格式。
- **流式输出与 `tools` 函数调用开箱即用**：tool schema、`tool_calls` ID 与流式增量分片均会在本地网关自动对齐还原。

## Python OpenAI SDK 完整示例

先启动本地网关并确认模型名称：

```bash
clovapi proxy start
clovapi profiles models
```

安装官方 Python SDK（`pip install openai`），将 `base_url` 设为 `http://127.0.0.1:27483/v1`：

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:27483/v1",
    api_key="clovapi",  # 任意非空占位符，真实密钥由本地网关注入
)

models_to_compare = [
    "deepseek/deepseek-chat",
    "gemini/gemini-4-hydrogen",
    "anthropic/claude-sonnet-4-5",
    "ollama/qwen2.5-coder:14b",
]

for model_id in models_to_compare:
    resp = client.chat.completions.create(
        model=model_id,
        messages=[
            {"role": "system", "content": "Answer concisely in 2 sentences."},
            {"role": "user", "content": "When should I use SQLite WAL mode?"},
        ],
        stream=False,
    )
    print(f"=== {model_id} ===")
    print(resp.choices[0].message.content)
```

如果你使用 **Responses API + 流式输出** 调 Codex 订阅或 Gemini 4 Carbon：

```python
stream = client.responses.create(
    model="codex/gpt-5.4",
    input="Write a bash one-liner to find the largest 10 files in the current directory.",
    stream=True,
)
for event in stream:
    if event.type == "response.output_text.delta":
        print(event.delta, end="", flush=True)
```

## TypeScript / Node.js OpenAI SDK 示例（含 Tool Calling）

安装 `npm install openai` 后，同样只需配置 `baseURL`：

```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://127.0.0.1:27483/v1",
  apiKey: "clovapi",
});

const completion = await client.chat.completions.create({
  model: "gemini/gemini-4-carbon", // 换成 deepseek/deepseek-chat 或 claude-code/claude-sonnet-4-5 均可
  messages: [{ role: "user", content: "Check weather in Tokyo" }],
  tools: [
    {
      type: "function",
      function: {
        name: "get_weather",
        description: "Get current weather by city name",
        parameters: {
          type: "object",
          properties: { city: { type: "string" } },
          required: ["city"],
        },
      },
    },
  ],
});

console.log(completion.choices[0].message.tool_calls);
```

你甚至可以通过环境变量免改现有脚本代码直接接入：

```bash
export OPENAI_BASE_URL=http://127.0.0.1:27483/v1
export OPENAI_API_KEY=clovapi
python your_existing_script.py
```

## 注意事项与边界

- **占位 `api_key` 不可为空**：官方 OpenAI SDK 在客户端校验 `api_key` 非空；传入 `"clovapi"` 或其他占位字符串即可，真实密钥不会离开本机。
- **使用裸模型名触发兜底**：在评测或生产脚手架中，如果想在主通道限流时自动切换备用供应商，直接把 `model` 设为裸模型名（如 `"claude-sonnet-4-5"`）即可。
- **多模态图片输入**：通过 `image_url`（支持 `data:image/...;base64,...`）传入图片时，网关同样会自动转换为 Anthropic 或 Gemini 的图像内容块格式。
