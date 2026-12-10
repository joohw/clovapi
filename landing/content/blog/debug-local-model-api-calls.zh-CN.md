---
title: "用本地 SQLite 日志调试模型 API 调用"
description: "通过调用日志与系统日志定位路径、模型路由、协议转换与上游响应问题。"
date: "2026-07-08"
---

排查本地模型 API 调用时，大多数问题往往不是业务代码本身，而是入口路径、模型前缀（`provider/model`）、认证状态或协议转换细节。clovapi 将每次调用与系统事件完整保存在本地 SQLite 数据库中。

## 两个本地 SQLite 日志库

clovapi 在配置目录的 `logs/` 下分别持久化：

- **`call-logs.sqlite`**：每次请求的入站方法与路径、命中的供应商与模型、协议转换详情、上游状态码、响应片段、tool calls、token 用量与耗时。
- **`system-logs.sqlite`**：网关启停、配置保存、OAuth 会话刷新与优先级故障转移事件。

## 在 Web 控制台或桌面端查看

运行 `clovapi serve` 打开 `http://127.0.0.1:27484`（或启动「Clov API代理」桌面应用），即可在统一的「供应商 / 调用日志 / 系统日志 / 设置」四栏界面中实时筛选并展开单条请求详情。

## 通过 CLI 快速排查与导出

```bash
# 查看最近 20 条调用记录
clovapi proxy logs list --limit 20

# 查看单条调用的完整 JSON 详情
clovapi proxy logs read CALL_ID

# 导出为 JSONL 供离线分析
clovapi proxy logs export --out call-logs.jsonl

# 查看系统事件日志
clovapi proxy syslogs list
```

## 推荐排查顺序

1. 运行 `clovapi proxy health --json` 确认本地网关正在监听 `127.0.0.1:27483`。
2. 在 `call-logs` 中查看入站路径是否为 `/v1/chat/completions`、`/v1/responses`、`/v1/messages` 或 `/v1beta/models/...:generateContent`。
3. 检查 `provider/model` 路由命中结果，或运行 `clovapi profiles test --provider <id> --model <model>` 验证单个上游连通性。
