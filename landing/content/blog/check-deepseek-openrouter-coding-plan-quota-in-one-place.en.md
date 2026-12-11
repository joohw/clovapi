---
title: "How to Track DeepSeek, OpenRouter, SiliconFlow, and Coding Plan Quotas in One Place"
description: "Automatically poll balances and rolling 5h/weekly quota windows for DeepSeek, OpenRouter, SiliconFlow, Kimi Code, GLM, MiniMax Code, Claude, and Codex silently in one view."
date: "2026-10-21"
---

Juggling three or four AI providers usually means keeping half a dozen billing dashboards open: DeepSeek in one tab, OpenRouter credits in another, SiliconFlow or StepFun in a third, plus 5-hour/weekly resets for Kimi Code, GLM Coding Plan, MiniMax Code, Claude, and Codex. Waiting until a request fails to discover an empty balance interrupts coding sessions unnecessarily.

## What problem this solves

- **Silent background polling**: Supported API providers, Coding Plans, and OAuth subscriptions are polled quietly every 2 minutes, displaying a clean summary directly underneath each provider title—with zero intrusive popups or toast spam.
- **Three billing models unified**:
  - **Pay-as-you-go balance**: DeepSeek, OpenRouter, SiliconFlow (`.cn` and `.com`), StepFun, and Novita AI.
  - **Coding Plan rolling limits**: Kimi Code, Zhipu GLM Coding Plan, and MiniMax Code (`minimaxi.com` and `minimax.io`).
  - **OAuth subscriptions**: Claude Code (`5h`, `7d`, Opus/Sonnet tiers) and Codex (`5h` and `7d` rate windows).
- **Feeds directly into failover routing**: Depleted or heavily loaded backends are automatically deprioritized when resolving bare-model requests.

## Built-in quota & balance detection

clovapi matches each provider's `base_url` automatically (or uses an explicit `usage_query.template_type` of `auto`, `balance`, or `token_plan` in `profiles.json`):

| Category | Supported providers | Displayed metrics |
| --- | --- | --- |
| Account balance | DeepSeek, OpenRouter, SiliconFlow, StepFun, Novita AI | Remaining credits (`USD` / `CNY`) and validity |
| Coding Plans | Kimi Code, GLM Coding Plan, MiniMax Code | `5h` window % + reset countdown, `weekly` % + reset date |
| OAuth subscriptions | Claude Subscription, Codex Subscription | `5h` and `7d` utilization % and reset timestamps |

## Runnable checks (Web UI and CLI)

### Option 1: View silently in the Web UI

```bash
clovapi serve
```

Open `http://127.0.0.1:27484`. Under **Providers**, any supported provider or subscription account displays its balance or rolling quota line right below its heading.

### Option 2: Query from CLI or HTTP endpoint

```bash
# Query one provider directly
clovapi profiles usage --vendor "DeepSeek"
clovapi profiles usage --vendor "OpenRouter"
clovapi profiles usage --vendor "Kimi Code"

# JSON output for scripts
clovapi profiles usage --vendor "DeepSeek" --json
```

Or read the gateway's aggregated cache across all configured providers:

```bash
# Cached usage snapshot
curl http://127.0.0.1:27483/usage

# Force an immediate refresh across all supported upstreams
curl "http://127.0.0.1:27483/usage?refresh=1"
```

## Caveats and boundaries

- **Unsupported custom relays stay clean**: If a custom base URL has no built-in balance endpoint, clovapi keeps the card clean without showing noisy errors.
- **Restricted API keys**: If an upstream key has inference permission only and rejects balance endpoints with HTTP 401/403, you can leave usage polling disabled in `profiles.json` (`usage_query.enabled: false`).
- **Direct local queries only**: Usage checks go straight from your machine to each vendor's official endpoint with no third-party telemetry.
