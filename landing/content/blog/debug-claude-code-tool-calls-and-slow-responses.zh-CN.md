---
title: "Claude Code / Codex 工具调用失败或响应变慢怎么查？本地调用日志实战排障"
description: "用 Web 控制台调用日志与 clovapi proxy logs 命令定位工具参数异常、上游超时、协议转换错误与故障转移原因。"
date: "2026-12-02"
---

使用 Claude Code、Codex CLI、Roo Code 或 OpenClaw 跑多轮编码任务时，客户端表面往往只报一句模糊的 `API Error`、`Tool call failed` 或突然卡住十几秒。问题究竟出在客户端发错了路径、上游限流触发了重试、某个工具参数的 JSON Schema 被上游拒绝，还是本地协议转换环节出了偏差？直接翻看本地记录下的每次请求明细，通常 1 分钟就能水落石出。

## 解决了什么痛点

- **把黑盒代理变成透明流水**：每次经由 `http://127.0.0.1:27483` 的调用都会把入站请求、路由命中（`route`）、上游响应状态码、工具调用次数（`tool_call_count`）、Token 用量及总耗时（`duration_ms`）写入本地 `call-logs.sqlite`。
- **快速区分“客户端没发出”还是“上游报错”**：先看调用日志里有没有新记录，立刻知道问题在本地代理软件劫持，还是远端 API 返回了 400 / 429 / 5xx。
- **单行连通性原地验证**：怀疑某条模型失效时，在控制台列表里点一下该行测试，状态会就地显示在行内，不需要打断工作流去翻弹窗。

## 实战排障三步走

### 第 1 步：确认网关存活并列出最近调用

```bash
# 检查本地网关健康与延迟
clovapi proxy health --json

# 列出最近 10 次请求（包含调用 ID、时间、方法路径、上游状态码、耗时）
clovapi proxy logs list --limit 10
```

如果你开着浏览器控制台（`clovapi serve` → `http://127.0.0.1:27484`），切到「调用日志」标签页，可以直接按列表点开任意一条失败或慢请求，对比入站请求体、上游请求与响应全文。

### 第 2 步：展开单条异常记录的 JSON 明细

记下列表里报错那行的 `CALL_ID`，读取完整 JSON：

```bash
clovapi proxy logs read <CALL_ID>
```

重点盯这 4 个字段：
1. `request.url` 与 `request.body`：确认客户端没有多拼 `/v1/v1` 或发错模型名（例如把 `gemini-4-carbon` 传了不兼容参数）。
2. `route`：确认实际命中的 `provider_id`、`backend_id` 以及 `attempt_count`（若 `attempt_count > 1`，说明主后端报错后触发了自动故障转移，耗时增加往往来自主通道超时）。
3. `upstream.status` 与 `upstream.body`：看上游返回的原始报错信息（如 `429 Too Many Requests`、`400 thinking_budget is not supported`、`401 invalid api key`）。
4. `tool_call_count`：排查工具调用链是否正常产出 `tool_calls` / `tool_use`，还是模型退回成了纯文本输出。

### 第 3 步：对照「系统日志」与单模型探针

如果调用日志显示连接中断或刷新失败，顺手检查一下网关启停与 OAuth 刷新事件：

```bash
# 查看网关系统日志（如 OAuth 刷新、配置变更、代理重启）
clovapi proxy syslogs list --limit 20

# 脱离客户端单独测试具体供应商与模型
clovapi profiles test --provider gemini --model gemini-4-carbon --json
```

## 注意事项与边界

- **本地 SQLite 路径**：所有日志仅保存在本机配置目录 `logs/` 下（`call-logs.sqlite` 与 `system-logs.sqlite`），可通过 `clovapi proxy logs path` 查看具体磁盘路径。
- **历史日志清理**：日志积攒过多或需要重新做干净抓包时，可执行 `clovapi proxy logs clear -y` 清空。
- **敏感内容保护**：调用日志包含真实的 Prompt 与模型回复文本，排查完成后如需把片段发给同事或社区提 Issue，记得先脱敏其中的密钥或业务敏感内容。
