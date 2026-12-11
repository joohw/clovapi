---
title: "Use Official Anthropic or Google GenAI SDKs to Call DeepSeek, GLM, and Local Ollama"
description: "Keep your existing @anthropic-ai/sdk or @google/genai codebase intact and point baseURL to http://127.0.0.1:27483 to route across DeepSeek, GLM, Coding Plans, and Ollama."
date: "2026-11-18"
---

Not every codebase starts on the OpenAI SDK. Many agent loops rely directly on the official **Anthropic SDK** (`anthropic` / `@anthropic-ai/sdk`) for `tool_use` turns, or the **Google GenAI SDK** (`google-genai` / `@google/genai`) for Gemini workflows. When you want to run those same codebases against DeepSeek, Zhipu GLM, Coding Plans, or local Ollama models, you do not need to rewrite your client layer—just point `base_url` at the local gateway root.

## What problem this solves

- **Zero rewrite of existing agent code**: Keep `client.messages.create` and `client.models.generate_content` calls, system prompts, and tool loops intact.
- **Transparent local transcoding**: Inbound `/v1/messages` and `/v1beta/models/{model}:generateContent` payloads are converted locally to OpenAI Chat or Responses when required by the target provider.
- **Side-by-side model swaps**: Switch a single `model` parameter from `claude-code/claude-sonnet-4-5` to `deepseek/deepseek-chat` or `gemini/gemini-4-carbon` to benchmark quality and cost.

## Anthropic SDK examples

Remember that Anthropic SDKs append `/v1/messages` themselves, so set `base_url` to **`http://127.0.0.1:27483`** (without `/v1`):

### Python (`pip install anthropic`)

```python
from anthropic import Anthropic

client = Anthropic(
    base_url="http://127.0.0.1:27483",
    api_key="clovapi",
)

msg = client.messages.create(
    model="deepseek/deepseek-chat",  # or glm-coding/glm-4.7, ollama/qwen2.5-coder:14b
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

## Google GenAI SDK example

The Google GenAI SDK (`pip install google-genai`) appends `/v1beta/models/...:generateContent` automatically when `http_options.base_url` points to **`http://127.0.0.1:27483`**:

```python
from google import genai
from google.genai import types

client = genai.Client(
    api_key="clovapi",
    http_options=types.HttpOptions(base_url="http://127.0.0.1:27483"),
)

# Call Gemini 4 Carbon
resp = client.models.generate_content(
    model="gemini/gemini-4-carbon",
    contents="List 3 edge cases when parsing URLs with nested slashes.",
)
print(resp.text)

# Use the exact same Google GenAI SDK call against DeepSeek or Ollama
resp_ds = client.models.generate_content(
    model="deepseek/deepseek-chat",
    contents="Write a minimal systemd service unit for a Go binary.",
)
print(resp_ds.text)
```

## Caveats and boundaries

- **Omit `/v1` on both SDKs**: Both official SDKs append their own versioned paths (`/v1/messages` or `/v1beta/models/...`). If `/v1` is accidentally included on an Anthropic URL, clovapi still collapses `/v1/v1/` automatically.
- **Environment variable overrides**: When you cannot touch source code, set `ANTHROPIC_BASE_URL=http://127.0.0.1:27483` + `ANTHROPIC_API_KEY=clovapi` for Anthropic tools, or `GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:27483` + `GEMINI_API_KEY=clovapi` for Gemini tools.
- **Inspect translated calls**: Check `clovapi proxy logs list --limit 10` to verify inbound style, routed backend, and token usage.
