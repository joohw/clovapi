---
title: "Fixing 502 and Timeout Errors Behind Clash or Surge: 3-Tier Outbound Proxies and Loopback Bypass"
description: "Why Clash, mihomo, or Surge TUN mode hijacks 127.0.0.1 requests with 502 errors, and how to combine bypass rules with per-provider and per-account outbound proxies."
date: "2026-09-30"
---

One of the most frustrating local setup issues happens when your local gateway is running fine, yet turning on Clash, mihomo, or Surge (especially in system-proxy or TUN mode) causes Claude Code or Codex CLI to fail with `502 Bad Gateway` or timeouts—or causes local Ollama (`11434`) and direct regional APIs to route through an external proxy unexpectedly.

There are two separate network hops involved. Once you separate them, both issues disappear cleanly.

## What problem this solves

- **Hop 1 (Client → Local Gateway)**: Stop Clash, mihomo, or Surge from intercepting `127.0.0.1:27483` traffic before it ever reaches the gateway.
- **Hop 2 (Local Gateway → Upstream)**: Give each provider or OAuth subscription account its own outbound route (`http`, `https`, `socks5`, `socks5h`, or `direct`) instead of flipping shell `HTTPS_PROXY` variables all day.
- **Keep local models untouched**: Loopback targets (`localhost`, `127.0.0.1`, `::1`) automatically bypass every outbound proxy.

## Hop 1: Ensure your proxy app leaves `127.0.0.1` direct

If a coding agent sends requests to `http://127.0.0.1:27483` and nothing shows up in `clovapi proxy logs list`, your proxy client intercepted localhost traffic before it hit port `27483`. Place loopback `DIRECT` rules at the top of your Clash / mihomo / Surge ruleset:

```yaml
rules:
  - IP-CIDR,127.0.0.0/8,DIRECT,no-resolve
  - IP-CIDR6,::1/128,DIRECT,no-resolve
```

Also verify `127.0.0.1`, `localhost`, and `::1` are in your system proxy bypass (`skip-proxy`) list.

## Hop 2: 3-tier outbound proxies with OS fallback

For gateway-to-upstream traffic, clovapi resolves outbound proxies in strict precedence order:

```text
Single Account outbound_proxy  >  Provider outbound_proxy  >  Global proxy.outbound_proxy  >  Env (HTTP_PROXY/HTTPS_PROXY) / OS System Proxy  >  Direct
```

Supported values:
- `http://...`, `https://...`
- `socks5://...`, `socks5h://...` (remote DNS resolution via proxy)
- `direct` (force direct connection even when a global or OS proxy is active)
- `""` (auto mode: checks environment variables, then reads Windows `Internet Settings` registry or macOS `scutil --proxy` automatically)

Loopback addresses (`localhost`, `127.0.0.1`, `::1`) and self-referencing proxy ports (`27483`) are always bypassed automatically so Ollama and LM Studio never traverse an external proxy.

## Practical configuration example

You can configure each tier in the **Settings → Outbound proxy** panel or per provider/account in `clovapi serve` (`http://127.0.0.1:27484`), or set them in `profiles.json`:

```json
{
  "proxy": {
    "enabled": true,
    "host": "0.0.0.0",
    "port": 27483,
    "outbound_proxy": ""
  },
  "profiles": [
    {
      "name": "DeepSeek",
      "kind": "api",
      "api_style": "chat",
      "base_url": "https://api.deepseek.com/v1",
      "api_key": "sk-deepseek",
      "outbound_proxy": "direct"
    },
    {
      "name": "Google Gemini",
      "kind": "api",
      "api_style": "gemini",
      "base_url": "https://generativelanguage.googleapis.com/v1beta",
      "api_key": "AIza...",
      "outbound_proxy": "socks5h://127.0.0.1:7890"
    }
  ],
  "subscriptions": [
    {
      "id": "codex-work",
      "provider_id": "codex",
      "label": "Codex US",
      "credential_ref": "subscription/codex-work.json",
      "outbound_proxy": "http://127.0.0.1:7891"
    }
  ]
}
```

Verify active settings and upstream reachability:

```bash
clovapi proxy config
clovapi profiles test --provider deepseek --model deepseek-chat --json
```

## Caveats and boundaries

- **Per-account isolation**: If you keep two Codex accounts on separate proxy ports (`7891` and `7892`), each account uses its own `outbound_proxy` without affecting other providers.
- **Proxy authentication**: Authenticated proxies follow standard URL syntax (`socks5h://user:pass@127.0.0.1:1080`).
- **Auto-restart on global change**: Updating the global outbound proxy in the Settings UI restarts the running gateway so pooled HTTP transports pick up the new proxy immediately.
