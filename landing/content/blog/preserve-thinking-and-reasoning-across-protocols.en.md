---
title: "Why Thinking and Reasoning Outputs Disappear Across Models—and How Local Bridging Preserves Them"
description: "Understand how Anthropic thinking blocks, OpenAI reasoning_content/effort, and Gemini thinkingConfig map across protocols and how reasoning_tokens are tracked locally."
date: "2027-01-20"
---

When switching models inside Claude Code, Codex CLI, or custom SDK scripts, reasoning features often break in two frustrating ways: either the thinking process vanishes silently, or the upstream rejects incompatible parameters (`thinking` vs. `reasoning.effort` vs. `thinkingConfig`) with HTTP 400. On top of that, reasoning tokens often get lumped into total output without telling you how much thinking actually cost.

## What problem this solves

- **Every protocol expresses thinking differently**:
  - OpenAI Chat / DeepSeek uses `reasoning_content`;
  - OpenAI Responses uses `reasoning.effort` and reasoning output items;
  - Anthropic Messages uses `thinking` content blocks;
  - Gemini 4 uses `generationConfig.thinkingConfig` (`thinking_level`).
- **Local IR preserves thinking segments**: Bridging requests through a shared intermediate representation keeps reasoning chunks intact instead of stripping them during translation.
- **Dedicated `reasoning_tokens` tracking**: Every call records `reasoning_tokens` separately in `call-logs.sqlite` alongside `input_tokens`, `output_tokens`, and `cache_read_tokens`.

## Verifying reasoning models across protocols

### 1. Call Gemini 4 Carbon from an Anthropic `/v1/messages` client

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

### 2. Pass `reasoning.effort` through `/v1/responses`

```bash
curl http://127.0.0.1:27483/v1/responses \
  -H "Content-Type: application/json" \
  -d '{
    "model": "codex/gpt-5.4",
    "reasoning": { "effort": "medium" },
    "input": "Analyze time complexity of this recursive parser."
  }'
```

### 3. Inspect `reasoning_tokens` in local logs

```bash
clovapi proxy logs list --limit 5
clovapi proxy logs read <CALL_ID>
```

Check `token_usage` in the JSON output to see `reasoning_tokens` broken out clearly from standard answer tokens.

## Caveats and boundaries

- **Respect model-specific thinking limits**: For example, `gemini-4-carbon` only accepts `LOW`, `MEDIUM`, or `HIGH` thinking levels and rejects `thinking_budget` or `MINIMAL` with HTTP 400.
- **Client UI visibility**: Some editor UIs only render expandable thinking blocks for specific hardcoded model names even when reasoning text is present in the stream—check `call-logs` to confirm whether reasoning arrived from upstream.
- **Claude OAuth signature preservation**: When routing Anthropic `/v1/messages` directly to a Claude OAuth subscription, clovapi preserves raw thinking blocks and signatures so multi-turn tool-use validation never breaks.
