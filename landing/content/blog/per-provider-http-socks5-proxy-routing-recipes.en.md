---
title: "Split-Routing AI Traffic: SOCKS5h for Codex, HTTP Proxy for Gemini, and Direct for Domestic APIs"
description: "Practical outbound proxy recipes using socks5h, http/https, and direct overrides per provider or OAuth account—with automatic loopback bypass for local models."
date: "2026-12-23"
---

On a single workstation, different AI backends often have completely different network requirements: your Codex or Claude OAuth account may need a specific regional exit IP, Google Gemini benefits from clean remote DNS via `socks5h`, domestic APIs (DeepSeek, GLM, Kimi, Qwen, Ark) are fastest with a direct connection, and Ollama runs on `127.0.0.1:11434`. Relying on one system-wide VPN/proxy toggle forces every call down the same slow or mismatched path.

## What problem this solves

- **Per-provider and per-account split routing**: Set `Global → Provider → Single Account` proxy overrides once instead of toggling system proxies before every terminal session.
- **When to pick `socks5h://` over `socks5://`**: Use `socks5h://` when you want hostname DNS resolution performed on the remote proxy side instead of locally.
- **Keep regional & LAN endpoints fast**: Mark regional APIs and LAN vLLM servers `direct` so they never detour through a remote tunnel.

## Choosing the right `outbound_proxy` value

| Value | Behavior & best fit |
| --- | --- |
| `""` (empty / Auto) | Checks `HTTP_PROXY`/`HTTPS_PROXY` env vars, then falls back to Windows `Internet Settings` or macOS `scutil --proxy`; otherwise connects directly |
| `direct` | **Forces direct connection**, bypassing global and OS proxies (ideal for regional APIs and LAN servers) |
| `http://127.0.0.1:7890` | Standard HTTP CONNECT proxy |
| `https://proxy.example:8443` | HTTPS tunnel proxy |
| `socks5://127.0.0.1:1080` | SOCKS5 proxy with local DNS resolution |
| `socks5h://127.0.0.1:1080` | **SOCKS5 proxy with remote DNS resolution** (recommended when local DNS returns unreachable or poisoned IPs) |

Loopback hosts (`127.0.0.1`, `localhost`, `::1`) such as Ollama (`11434`) and LM Studio (`1234`) bypass all outbound proxies automatically.

## Practical multi-exit recipe

Suppose you want:
- **Global default**: `direct`
- **Google Gemini**: `socks5h://127.0.0.1:7890`
- **Two Codex accounts**: separated onto `http://127.0.0.1:7891` and `http://127.0.0.1:7892`

Set these directly in `clovapi serve` (`http://127.0.0.1:27484`) or in `profiles.json`:

```json
{
  "proxy": {
    "enabled": true,
    "host": "0.0.0.0",
    "port": 27483,
    "outbound_proxy": "direct"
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
      "id": "codex-personal",
      "provider_id": "codex",
      "label": "Codex Personal",
      "credential_ref": "subscription/codex-personal.json",
      "outbound_proxy": "http://127.0.0.1:7891"
    },
    {
      "id": "codex-work",
      "provider_id": "codex",
      "label": "Codex Work",
      "credential_ref": "subscription/codex-work.json",
      "outbound_proxy": "http://127.0.0.1:7892"
    }
  ]
}
```

Test each route independently after saving:

```bash
clovapi profiles test --provider deepseek --model deepseek-chat --json
clovapi profiles test --provider gemini --model gemini-4-hydrogen --json
```

## Caveats and boundaries

- **Username/password proxy auth**: Standard URL credentials such as `socks5h://alice:secret@127.0.0.1:1080` are supported for both HTTP and RFC 1929 SOCKS5 proxies.
- **DNS errors over `socks5://`**: If a proxied domain fails DNS resolution or TLS validation locally, switch the scheme from `socks5://` to `socks5h://`.
- **Self-proxy loop guard**: If your OS system proxy points back to clovapi's own port (`27483`), clovapi ignores it automatically so requests never loop back onto themselves.
