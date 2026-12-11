---
title: "Debug local model API calls with SQLite logs"
description: "Inspect call logs and system logs in local SQLite to diagnose routing, protocol transcoding, and upstream errors."
date: "2026-07-08"
---

When debugging model API calls, most failures trace back to endpoint paths, `provider/model` routing, auth state, or protocol shape rather than application code. clovapi records every proxied request and system event in local SQLite databases so nothing is hidden.

## Two local SQLite log stores

Under the `logs/` directory next to `profiles.json`, clovapi persists:

- **`call-logs.sqlite`**: Inbound method and path, resolved provider and model, protocol transcoding details, upstream HTTP status, response chunks, tool calls, token usage, and latency.
- **`system-logs.sqlite`**: Gateway start/stop lifecycle, profile saves, OAuth session refreshes, and priority failover events.

## Inspect in the Web UI or Desktop app

Run `clovapi serve` and open `http://127.0.0.1:27484` (or open the Clov API Proxy desktop app) to switch between the four tabs—Providers, Call Logs, System Logs, and Settings—and inspect full request details.

## Inspect and export from the CLI

```bash
# List the 20 most recent calls
clovapi proxy logs list --limit 20

# Inspect one call record as JSON
clovapi proxy logs read CALL_ID

# Export all call logs as JSONL
clovapi proxy logs export --out call-logs.jsonl

# Read persisted system events
clovapi proxy syslogs list
```

## Recommended debugging order

1. Run `clovapi proxy health --json` to confirm the gateway is listening on `127.0.0.1:27483`.
2. Verify the inbound path in Call Logs (`/v1/chat/completions`, `/v1/responses`, `/v1/messages`, or `/v1beta/models/...:generateContent`).
3. Confirm `provider/model` resolution or probe one backend directly with `clovapi profiles test --provider <id> --model <model>`.
