---
title: "Use One Python or TypeScript OpenAI SDK Client for GPT, Claude, Gemini 4, and DeepSeek"
description: "Point the official OpenAI Python or Node/TypeScript SDK at http://127.0.0.1:27483/v1 to call Chat Completions, Responses, Claude, Gemini 4, and Ollama without rewriting client code."
date: "2026-11-11"
---

When building automation scripts, internal tools, or prompt evaluation harnesses in Python or TypeScript, keeping a single **OpenAI SDK** (`openai`) is far cleaner than maintaining separate adapters for Anthropic Messages, Google GenAI, and local Ollama servers. By pointing `base_url` at a local unified gateway (`http://127.0.0.1:27483/v1`), changing the `model` string is all it takes to switch across providers and protocols.

## What problem this solves

- **One SDK dependency**: Keep standard OpenAI `chat.completions.create` or `responses.create` calls everywhere—no per-vendor response parsers needed.
- **Seamless streaming and tool calls**: Function calling schemas, `tool_calls` IDs, and SSE delta chunks are translated bidirectionally on localhost.
- **Zero-code migration for existing scripts**: Export `OPENAI_BASE_URL` and `OPENAI_API_KEY` to route existing OpenAI scripts through your local provider pool immediately.

## Python OpenAI SDK example

Start the gateway and list your configured models:

```bash
clovapi proxy start
clovapi profiles models
```

Then install `openai` (`pip install openai`) and point `base_url` to `http://127.0.0.1:27483/v1`:

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:27483/v1",
    api_key="clovapi",  # non-empty placeholder; real keys stay in clovapi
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
    )
    print(f"=== {model_id} ===")
    print(resp.choices[0].message.content)
```

For **Responses API streaming** against a Codex subscription or Gemini 4 Carbon:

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

## TypeScript / Node.js example with tool calling

```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://127.0.0.1:27483/v1",
  apiKey: "clovapi",
});

const completion = await client.chat.completions.create({
  model: "gemini/gemini-4-carbon",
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

Or route an unmodified script with shell environment variables:

```bash
export OPENAI_BASE_URL=http://127.0.0.1:27483/v1
export OPENAI_API_KEY=clovapi
python your_existing_script.py
```

## Caveats and boundaries

- **Non-empty placeholder key**: The official OpenAI SDK validates that `api_key` is non-empty locally; any placeholder such as `"clovapi"` works while real secrets stay inside `profiles.json`.
- **Failover with bare model IDs**: Pass a bare model name (like `"claude-sonnet-4-5"`) instead of a prefixed one whenever you want automatic priority fallback on 429s or failures.
- **Multimodal `image_url` parts**: Base64 `data:image/...` payloads in Chat Completions are translated cleanly into Anthropic and Gemini image blocks as well.
