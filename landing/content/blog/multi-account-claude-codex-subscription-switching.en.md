---
title: "Hitting 5-Hour or Weekly Limits on Claude and Codex? Multi-Account Ordering and Quota Routing"
description: "Configure multiple Claude and Codex OAuth accounts with ordered priority, per-account outbound proxies, and automatic 90%-utilization deprioritization."
date: "2026-10-14"
---

Heavy coding-agent sessions quickly bump into **5-hour rolling windows** or **7-day weekly limits** on Claude and Codex subscriptions. If you maintain both a personal and a work subscription—or pair subscriptions with pay-as-you-go backup APIs—logging out and back in inside the CLI interrupts your flow and risks overwriting local auth files.

## What problem this solves

- **Multiple OAuth accounts side by side**: Register multiple `claude-code` or `codex` accounts using distinct `credential_ref` files while keeping your native `~/.claude` and `~/.codex` logins intact.
- **Ordered failover without client changes**: Pass a bare model name (like `gpt-5.4` or `claude-sonnet-4-5`) and let the gateway route across accounts in priority order whenever one throttles or runs low.
- **Quota-aware deprioritization**: Background polling checks 5-hour and 7-day utilization silently every 2 minutes, displays usage under each heading, and automatically prefers accounts under 90% utilization.

## Multi-account setup via CLI and Web UI

### 1. Keep your native login and add a second OAuth account

Check currently linked subscription accounts first:

```bash
clovapi auth status
```

Pass `--credential-ref` to store a secondary account in its own credential file without overwriting existing tokens:

```bash
# Add a second Codex OAuth account
clovapi auth login --provider codex --credential-ref subscription/codex-backup.json

# Add a second Claude OAuth account
clovapi auth login --provider claude-code --credential-ref subscription/claude-backup.json
```

### 2. Order accounts and assign per-account proxies in the Web UI

Run `clovapi serve` and open `http://127.0.0.1:27484`:
1. Under **Providers**, each subscription account shows its silently polled 5-hour and weekly quota percentages and reset times directly below its title.
2. Adjust priority order or toggle individual accounts on/off.
3. Optionally assign a separate `outbound_proxy` to each account (for instance, keeping work and personal accounts on separate exit proxies).

### 3. Inspect derived route order and live usage snapshots

```bash
# Inspect ordered backends for Codex
curl "http://127.0.0.1:27483/__debug/routes?provider_id=codex"

# Read cached usage snapshots (?refresh=1 forces an immediate upstream poll)
curl "http://127.0.0.1:27483/usage?refresh=1"
```

## Caveats and boundaries

- **Native credential safety**: Accounts imported from `~/.claude/.credentials.json` or `~/.codex/auth.json` are referenced in place. Removing them in clovapi unlinks the entry in `profiles.json` and never deletes the native CLI file.
- **Explicit 503 when all accounts are depleted**: If every candidate backend reports 100% exhausted quota, the gateway returns HTTP 503 (`all route backends are unavailable: usage exhausted`).
- **Pair subscriptions with API backups**: Adding OpenRouter, DeepSeek, or a Coding Plan at a lower priority lets bare-model calls fall back cleanly even when every subscription window is exhausted.
