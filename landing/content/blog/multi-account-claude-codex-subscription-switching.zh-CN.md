---
title: "Claude 或 Codex 订阅遇到 5 小时/周限额怎么办？多账号排序与高占用自动避让指南"
description: "使用多个 Claude 与 Codex 官方 OAuth 账号时，如何在本地统一网关里配置多账号排序、独立代理与 90% 高占用自动避让。"
date: "2026-10-14"
---

无论是 Claude 订阅还是 Codex 订阅，在高强度使用编码 Agent 时都很容易撞上 **5 小时窗口限额** 或 **7 天周限额**。很多团队或个人手头不止一个订阅账号，或者同时有官方订阅和备用 API Key，但在原生 CLI 里每次切号都要退出重新登录，不仅打断工作流，还可能不小心覆盖掉原来的凭证文件。

## 解决了什么痛点

- **多账号集中纳管，不覆盖原生登录**：支持为 `claude-code` 和 `codex` 绑定多个 OAuth 账号（分别指向独立的 `credential_ref` 文件），既能复用本机 `~/.claude` / `~/.codex` 的原生登录，也能额外再登录第二个工作账号。
- **拖拽/优先级排序与自动接管**：把账号排好优先级后，调用裸模型名（如 `gpt-5.4` 或 `claude-sonnet-4-5`）时网关按顺序调度；主账号限流或报错后自动切向下一顺位账号。
- **高占用自动避让与静默额度显示**：网关每 2 分钟静默拉取一次账号额度，标题下方直接显示 `5h` 与周额度百分比；当某账号利用率超过 90% 时，路由会自动将健康低占用账号提前。

## 多账号配置与命令行操作

### 1. 保留原生账号并新增第二个 OAuth 账号

先查看当前已识别和已登录的订阅状态：

```bash
clovapi auth status
```

为同一订阅类型登录第二个独立账号时，通过 `--credential-ref` 指定不同的凭证文件（配置目录下的相对路径或绝对路径），就不会覆盖原有登录：

```bash
# 登录第二个 Codex 账号
clovapi auth login --provider codex --credential-ref subscription/codex-backup.json

# 或登录第二个 Claude 订阅账号
clovapi auth login --provider claude-code --credential-ref subscription/claude-backup.json
```

### 2. 在 Web 控制台配置多账号排序与独立代理

运行 `clovapi serve` 打开 `http://127.0.0.1:27484`：
1. 在「供应商」页面可以看到同一订阅下的多个账号条目，以及标题下方静默刷新的 5 小时/周额度百分比与重置倒计时。
2. 调整账号顺序或启用/禁用状态，决定裸模型调用（或同前缀多账号池）时的先后顺序。
3. 为不同账号分别指定独立的 `outbound_proxy`（例如工作账号走公司/指定地区代理，个人账号走本地系统代理）。

### 3. 查看多账号派生路由与实时额度

```bash
# 查看当前所有订阅与后端的派生优先级顺序
curl "http://127.0.0.1:27483/__debug/routes?provider_id=codex"

# 查询当前网关缓存的额度快照（加 ?refresh=1 强制立即向官方接口刷新）
curl "http://127.0.0.1:27483/usage?refresh=1"
```

## 注意事项与边界

- **原生凭证只解除关联，绝不删原文件**：如果某个账号是通过本机扫描复用 `~/.claude/.credentials.json` 或 `~/.codex/auth.json` 关联进来的，在 clovapi 中删除该账号只会移除 `profiles.json` 里的引用，不会删除你本机的原生 CLI 文件。
- **全部账号耗尽时的明确报错**：当候选账号全部达到 100% 不可用阈值时，网关会直接返回 HTTP 503（`all route backends are unavailable: usage exhausted`），避免继续空转重试。
- **保留模型后缀与备用 API**：除了订阅多账号互备外，把 DeepSeek、OpenRouter 或 Coding Plan 配在更低优先级上，也能在所有订阅额度耗尽后兜底续跑。
