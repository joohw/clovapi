---
title: "Prevent Mid-Session Failures on Long Agent Runs: Building a Multi-Provider Fallback Chain"
description: "Combine logical model aliases, bare-model priority ordering, and 90%-quota deprioritization so long coding agent runs fail over automatically across providers."
date: "2027-01-13"
---

Nothing kills momentum during a multi-file refactor in Claude Code, Codex, OpenClaw, or Roo Code quite like hitting a 5-hour quota cap, a 429 rate limit, or a transient 502 on step 15. Instead of watching your agent abort and manually editing configs mid-session, you can define a multi-provider fallback chain locally behind a single bare model name.

## What problem this solves

- **Keep long sessions alive**: When a primary backend hits rate limits or errors before streaming begins, the local gateway rolls straight to the next healthy candidate.
- **Drain subscriptions before pay-as-you-go credits**: Order subscriptions and Coding Plans ahead of OpenRouter or direct pay-as-you-go APIs so paid balances act purely as safety nets.
- **Cross-protocol continuity**: Backups can speak completely different wire formats (for example, failing over from Anthropic Messages to OpenAI Chat) without client changes.

## Designing a 3-tier fallback stack

Organize backends by `priority` (lower numbers run first; default is `100`):

1. **Tier 1 (Priority 10–20): OAuth subscriptions & Coding Plans**
   - Multiple `claude-code` or `codex` accounts plus Coding Plans (`glm-coding`, `kimi-code`, `minimax-code`, `opencode-go`).
   - Background usage polling checks utilization every 2 minutes and automatically moves accounts above **90%** utilization behind healthier peers.
2. **Tier 2 (Priority 50): Direct vendor APIs**
   - Official Anthropic, Google Gemini 4, or DeepSeek keys.
3. **Tier 3 (Priority 80–100): Aggregator safety net**
   - OpenRouter or SiliconFlow mapped to the same bare alias.

## Configuration and route verification

The key pattern is assigning the same local `id` (such as `coding-main`) across multiple providers while keeping each provider's actual upstream `model` string intact:

```json
{
  "profiles": [
    {
      "name": "Claude Backup API",
      "kind": "api",
      "api_style": "message",
      "base_url": "https://api.anthropic.com",
      "api_key": "sk-ant-...",
      "models": [
        { "id": "coding-main", "model": "claude-sonnet-4-5" }
      ]
    },
    {
      "name": "OpenRouter",
      "kind": "api",
      "api_style": "chat",
      "base_url": "https://openrouter.ai/api/v1",
      "api_key": "sk-or-...",
      "models": [
        { "id": "coding-main", "model": "anthropic/claude-sonnet-4" }
      ]
    }
  ]
}
```

Then configure your coding agent to call the bare model name `coding-main`:

```bash
# Inspect all candidate backends for coding-main
curl "http://127.0.0.1:27483/__debug/routes?model_id=coding-main"

# Preview which primary backend resolves right now
curl "http://127.0.0.1:27483/__debug/resolve-route?model_id=coding-main&ingress_style=chat"

# Send a live request with automatic priority failover
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"coding-main","messages":[{"role":"user","content":"Check test coverage gaps"}]}'
```

## Caveats and boundaries

- **Bare model IDs enable failover; `provider/model` disables it**: Prefixing `deepseek/deepseek-chat` pins traffic strictly to `deepseek`. Omit the provider prefix whenever you want failover enabled.
- **Keep fallback models in the same capability tier**: Because your coding agent sends full conversation history on every turn, backups pick up seamlessly—just pair comparable models (such as `claude-sonnet-4-5`, `gemini-4-carbon`, and `deepseek-chat`) so tool-calling behavior stays consistent.
- **Check whether failover triggered**: Inspect `route.attempt_count` via `clovapi proxy logs read <CALL_ID>` (`> 1` confirms a backup handled the turn).
