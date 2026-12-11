---
title: "How to Export Local AI Call Logs as JSONL for Token Audits, Cost Tracking, and Prompt Evals"
description: "Export call-logs.sqlite to JSONL with one command to audit input/output/cache tokens, latency per provider, and build real-world prompt evaluation datasets."
date: "2026-12-09"
---

After running a unified local gateway across Claude Code, Codex CLI, OpenClaw, and custom scripts for a few weeks, your machine holds a goldmine of real traffic data: which models get called most, how many input/output/reasoning/cache tokens each project consumes, and which prompts trigger slow responses or errors. With a single export command, you can turn local `call-logs.sqlite` into standard **JSONL** for audits or eval datasets.

## What problem this solves

- **Unified token audit across every tool**: Instead of reconciling separate dashboards for OpenRouter, DeepSeek, Anthropic, and Gemini, export one normalized log stream across every client.
- **Standard JSONL ready for Python, jq, or eval pipelines**: Every line includes normalized `token_usage` (`input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens`, `reasoning_tokens`), `tool_call_count`, `duration_ms`, `route`, and raw payloads.
- **100% offline processing**: Nothing leaves your workstation.

## Exporting JSONL and inspecting metrics

Run the built-in export command to write chronologically ordered JSONL entries:

```bash
clovapi proxy logs export --out call-logs.jsonl
```

### Summarize tokens, cache hits, and average latency in Python

```python
import json
from collections import defaultdict

stats = defaultdict(lambda: {"calls": 0, "in": 0, "out": 0, "cache_read": 0, "ms": 0})

with open("call-logs.jsonl", "r", encoding="utf-8") as f:
    for line in f:
        row = json.loads(line)
        route = row.get("route") or {}
        key = route.get("backend_id") or row.get("request", {}).get("url", "unknown")
        usage = row.get("token_usage") or {}
        s = stats[key]
        s["calls"] += 1
        s["in"] += usage.get("input_tokens", 0)
        s["out"] += usage.get("output_tokens", 0)
        s["cache_read"] += usage.get("cache_read_tokens", 0)
        s["ms"] += row.get("duration_ms", 0)

for k, s in sorted(stats.items(), key=lambda x: x[1]["calls"], reverse=True):
    avg_ms = s["ms"] // max(s["calls"], 1)
    print(f"{k:45s} calls={s['calls']:4d} in={s['in']:8d} out={s['out']:7d} cache={s['cache_read']:8d} avg={avg_ms}ms")
```

### Filter slow calls or build tool-calling eval sets with `jq`

```bash
# Find requests slower than 10 seconds
jq -c 'select(.duration_ms > 10000) | {id, started_at, duration_ms, status, route}' call-logs.jsonl

# Extract successful tool-calling turns into an eval fixture file
jq -c 'select(.status == 200 and .tool_call_count > 0) | {request: .request.body, upstream: .upstream.body}' call-logs.jsonl > tool-evals.jsonl
```

## Caveats and boundaries

- **Normalized token fields across protocols**: OpenAI `prompt_tokens`, Anthropic `input_tokens`, and Gemini `usageMetadata` are normalized into `token_usage` when written to SQLite so cross-provider totals add up cleanly.
- **Disk size over long runs**: High-volume agent sessions store full request and response bodies; archive exports periodically and run `clovapi proxy logs clear` when you want to trim disk usage.
- **Redact before sharing**: Exported JSONL files contain prompts and model outputs—scrub secrets or proprietary source files before sharing eval datasets with external systems.
