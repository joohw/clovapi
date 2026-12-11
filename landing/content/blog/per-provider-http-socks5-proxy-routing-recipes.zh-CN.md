---
title: "不同 AI 接口网络要求不一样怎么办？一文配好 Codex 走 SOCKS5h、Gemini 走 HTTP、国内 API 直连"
description: "通过实操配置演示如何同时混用 socks5h、http/https 代理与 direct 直连，解决跨境接口解析污染、区域限制与国内接口绕远降速问题。"
date: "2026-12-23"
---

实际写代码时，同一台机器上往往同时跑着四类完全不同网络条件的模型后端：Codex / Claude OAuth 需要走稳定的特定地区出口，Google Gemini 对出口地区和 DNS 解析很敏感，DeepSeek / 智谱 GLM / 火山方舟 / Qwen 在国内直连延迟只有几十毫秒，而 Ollama 就在本机 `127.0.0.1:11434`。如果电脑只开一个全局代理，要么国内 API 被拉去国外绕一圈变慢，要么某个账号地区不匹配直接报 403。

## 解决了什么痛点

- **一套网关内精细分流，不用频繁开关系统代理**：用 `全局 → 供应商 → 单个订阅账号` 三级覆盖，让每个后端走最合适的网络出口。
- **搞清 `socks5://` 与 `socks5h://` 的关键区别**：遇到本机 DNS 解析污染或解析到不可达 IP 时，把代理协议从 `socks5://` 换成 `socks5h://`，让域名解析也交由远端代理服务器完成。
- **国内与内网直连不绕远路**：给国内官方 API 和内网 vLLM 显式设 `direct`，即使电脑开着全局系统代理也能毫秒直连。

## `http`、`https`、`socks5`、`socks5h` 与 `direct` 怎么选

| 配置值 | 含义与适用场景 |
| --- | --- |
| `""`（留空，默认自动） | 优先读取环境变量（`HTTPS_PROXY` / `HTTP_PROXY`），没有则自动读取 Windows 注册表 / macOS `scutil` 系统代理；均无则直连 |
| `direct` | **强制直连**，无视全局代理与 OS 系统代理，最适合 DeepSeek、GLM、Kimi、Qwen、Ark 以及内网 GPU 服务器 |
| `http://127.0.0.1:7890` | 走本地 HTTP 代理（兼容常见代理客户端默认混合端口） |
| `https://proxy.example:8443` | 走 HTTPS 隧道代理 |
| `socks5://127.0.0.1:1080` | 走 SOCKS5 代理，但域名仍在本机解析为 IP 后再交由代理连接 |
| `socks5h://127.0.0.1:1080` | **走 SOCKS5 且在代理端完成 DNS 解析**（推荐用于对域名解析敏感的海外接口） |

无论你怎么设置，发往 `127.0.0.1`、`localhost` 与 `::1`（如本地 Ollama `11434`、LM Studio `1234`）的请求都会自动绕过所有出站代理直接连接。

## 实操组合配置示例

假设你希望：
- 全局保持自动（或直连）；
- **DeepSeek / 智谱 GLM**：强制 `direct` 低延迟直连；
- **Google Gemini**：走 `socks5h://127.0.0.1:7890`（含远端 DNS 解析）；
- **Codex 个人账号** 与 **Codex 工作账号**：分别绑定 `http://127.0.0.1:7891` 和 `http://127.0.0.1:7892` 两个独立出口端口。

可以在 `clovapi serve`（`http://127.0.0.1:27484`）对应供应商和订阅账号的编辑弹窗里直接填写，或通过 `profiles.json` 配置：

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

保存后逐条测试每个通道的连通性与延迟：

```bash
clovapi profiles test --provider deepseek --model deepseek-chat --json
clovapi profiles test --provider gemini --model gemini-4-hydrogen --json
```

## 注意事项与边界

- **Windows 注册表分协议系统代理**：如果全局出站代理留空（自动模式），Windows 下解析到 `http=...;https=...;socks=...` 时会优先匹配目标协议对应代理，避免无谓的协议错配。
- **不建议将 `socks5://` 与含域名的本地污染环境混用**：如果在部分网络下看到 DNS 超时或证书域名不匹配，优先改用 `socks5h://`。
- **带用户名密码的代理**：直接写在 URL 中即可，例如 `socks5h://alice:secret@127.0.0.1:1080`，RFC 1929 认证会自动协商完成。
