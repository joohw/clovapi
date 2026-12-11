---
title: "How to Debug Failed Tool Calls and Slow Responses in Claude Code and Codex Using Local Logs"
description: "Pinpoint 400 validation errors, broken tool loops, 429 failovers, and slow upstream latency using the Call Logs UI and clovapi proxy logs commands."
date: "2026-12-02"
---

When Claude Code, Codex CLI, Roo Code, or OpenClaw hits an unexpected error or stalls for ten seconds mid-task, the client usually surfaces a generic `API Error` or `Tool call failed` message. Is your editor hitting the wrong path, did a primary provider stall before failing over, did Gemini 4 Carbon reject a parameter with HTTP 400, or did a tool schema get dropped? Looking directly at the recorded call log turns guesswork into a 60-second check.

## What problem this solves

- **Full visibility into every hop**: Every request passing through `http://127.0.0.1:27483` records inbound URL, matched `route`, upstream HTTP status, `tool_call_count`, token breakdown, and `duration_ms` in local `call-logs.sqlite`.
- **Instant isolation**: Seeing whether a failing prompt appears in the log immediately tells you whether the client reached localhost or got hijacked before port `27483`.
- **Non-intrusive single-row checks**: In the Web UI, probing a single model updates status inline on that model row with zero noisy popups.

## 3-step debugging workflow

### Step 1: Verify the gateway and list recent calls

```bash
# Check gateway health and local response latency
clovapi proxy health --json

# List the 10 most recent requests (ID, timestamp, method/URL, upstream status, duration)
clovapi proxy logs list --limit 10
```

Or open the **Call Logs** view in `clovapi serve` (`http://127.0.0.1:27484`) to filter and click into any failed or slow call visually.

### Step 2: Inspect the full JSON for a failed call

```bash
clovapi proxy logs read <CALL_ID>
```

Check these four sections first:
1. `request.url` and `request.body`: Verify the exact path and payload sent by your coding agent.
2. `route`: Check which `provider_id` / `backend_id` handled the request and look at `attempt_count` (`> 1` means the primary backend failed or timed out and failed over to a backup).
3. `upstream.status` and `upstream.body`: Read the raw upstream error (e.g., `429`, `400`, or `401`).
4. `tool_call_count`: Confirm whether the upstream emitted structured tool calls or fell back to plain text.

### Step 3: Cross-check System Logs and run an isolated probe

```bash
# Check gateway start/stop, config reloads, and OAuth refresh events
clovapi proxy syslogs list --limit 20

# Probe the target provider/model outside your coding agent
clovapi profiles test --provider gemini --model gemini-4-carbon --json
```

## Caveats and boundaries

- **Where logs live on disk**: Both `call-logs.sqlite` and `system-logs.sqlite` reside locally inside your config directory's `logs/` folder (run `clovapi proxy logs path` to print the exact location).
- **Resetting for a clean trace**: Run `clovapi proxy logs clear -y` before reproducing a tricky bug if you want a clean log window.
- **Sanitize before sharing**: Call logs store full prompts and responses; review and redact any proprietary code or secrets before sharing exported snippets.
