---
title: "开了 Clash / Surge 后 Claude Code 或 Codex 连本地网关报 502 / 超时怎么办？三级代理与回环绕过指南"
description: "拆解代理软件拦截 127.0.0.1 导致 502 的根因，并演示如何用全局、供应商、单账号三级出站代理精细控制流量走向。"
date: "2026-09-30"
---

国内开发者在使用 AI 编码工具时，最容易遇到的玄学故障就是：**网关明明已经启动，`curl` 也正常，但开了 Clash、mihomo 或 Surge 的系统代理 / TUN 模式后，Claude Code 或 Codex 却突然报 `502 Bad Gateway` 或连接超时**；或者反过来，给本地网关开了全局代理后，本机 Ollama（`11434`）和国内直连 API（DeepSeek、GLM）反而变慢甚至连不上。

这个问题其实分成两段链路，理清之后几分钟就能彻底解决。

## 解决了什么痛点

- **第 1 段（客户端 → 本地网关）**：解决 Clash / Surge / mihomo 系统代理或 TUN 模式把发往 `127.0.0.1:27483` 的本地请求劫持转发到远程节点，导致根本没进网关就报 502 的问题。
- **第 2 段（本地网关 → 远端上游）**：解决不同供应商需要不同网络路径的矛盾——比如 Codex / Claude OAuth / Gemini 走代理，DeepSeek / 智谱 / 火山方舟直连，Ollama 强制回环直连。
- **无需手写多套环境变量**：通过 `全局 → 供应商 → 单个订阅账号` 三级出站代理，彻底告别终端里来回 `export HTTPS_PROXY=...` / `unset HTTPS_PROXY`。

## 第 1 段排查：防止代理软件劫持 `127.0.0.1`

当你开启了 TUN 模式或全局规则时，部分 CLI（如 Codex 或 Node.js 工具）会把本地回环地址也送进代理软件。请确保你的 Clash / mihomo / Surge 规则最顶部包含本地回环直连规则：

```yaml
# Clash / mihomo rules 顶部加入：
rules:
  - IP-CIDR,127.0.0.0/8,DIRECT,no-resolve
  - IP-CIDR6,::1/128,DIRECT,no-resolve
```

如果启用了系统代理白名单（Bypass / `skip-proxy`），也请确认包含 `127.0.0.1, localhost, ::1`。验证客户端确实打到了本地网关最简单的方法是看 `clovapi proxy logs list --limit 5`：如果报错时日志里**完全没有新记录**，说明请求在到达 `27483` 之前就被本机代理软件截走了。

## 第 2 段配置：三级出站代理与自动系统兜底

clovapi 对本地网关发往上游的流量实现了优先级覆盖逻辑（由精细到全局）：

```text
单订阅账号 outbound_proxy  >  供应商 outbound_proxy  >  全局 proxy.outbound_proxy  >  系统环境变量 / OS 系统代理  >  直连
```

支持的代理格式包括：`http://`、`https://`、`socks5://`、`socks5h://`（推荐用于远端 DNS 解析）以及强制不走代理的 `direct`。

并且 clovapi 内置两项重要保护：
1. **自动回环与自环绕过**：访问 `localhost`、`127.0.0.1`、`::1`（例如本地 Ollama `11434` 或 LM Studio `1234`）时强制直连；系统代理如果恰好指向 clovapi 自身端口（`27483`）也会自动忽略。
2. **OS 系统代理自动兜底**：当未显式指定全局代理（留空 = 自动）且未设置 `HTTP_PROXY`/`HTTPS_PROXY` 时，clovapi 在 Windows 会自动读取注册表 `Internet Settings`，在 macOS 会自动读取 `scutil --proxy`（10 秒缓存）。

## 可执行配置示例

在 `clovapi serve`（`http://127.0.0.1:27484`）的「设置 → 出站代理」或对应供应商/账号编辑弹窗中可以直接点选保存；如果使用 CLI / `profiles.json` 配置，可按如下结构精细分流：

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

检查当前代理配置是否生效：

```bash
clovapi proxy config
clovapi profiles test --provider deepseek --model deepseek-chat --json
```

## 注意事项与边界

- **账号级覆盖优先级最高**：如果你有两个 Codex 订阅账号，分别绑定了不同地区的代理端口（`7891` 和 `7892`），只有账号级 `outbound_proxy` 会互相覆盖，不会污染供应商级或全局设置。
- **修改全局出站代理后自动重启**：在 Web 控制台「设置」页面修改全局出站代理并保存时，运行中的代理会自动重启以应用新配置。
- **带认证的代理**：支持标准 URL 认证语法，如 `socks5h://user:pass@127.0.0.1:1080`。
