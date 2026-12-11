---
title: "如何在 Claude Code 中接入 DeepSeek、智谱 GLM 与 Kimi（保持工具调用与流式兼容）"
description: "通过环境变量将 Claude Code 指向 http://127.0.0.1:27483，无需修改源码即可切换官方订阅、Coding Plan 与直连 API。"
date: "2026-07-29"
---

Claude Code 默认只说 Anthropic Messages 协议，并且习惯把配置写死在环境变量或 `~/.claude/settings.json` 中。如果你想在不反复改配置文件的前提下，把日常任务在 Claude 官方订阅、OpenCode Go、MiniMax Code、GLM Coding Plan、Kimi Code 或 DeepSeek 之间灵活切换，只需要把 Claude Code 指向 clovapi 的本地统一网关根地址。

## 解决了什么痛点

- **避免重复折腾 `settings.json`**：把 `ANTHROPIC_BASE_URL` 固定在 `http://127.0.0.1:27483`，后续切换后端只需更换模型名或调整本地网关里的优先级。
- **突破协议限制**：Claude Code 发出的 `/v1/messages` 请求会自动被 clovapi 转换为目标后端所需的 OpenAI Chat 或 Responses 格式，流式输出与工具调用（`tool_use` / `tool_result`）照常工作。
- **集中保留调用记录**：每次 Agent 工具循环的入站/出站载荷、Token 用量和耗时都会自动落盘到 `call-logs.sqlite`，方便复盘慢请求或排查工具参数报错。

## 配置结构与接入方式

首先确认你已经在 clovapi 中配置了至少一个可用供应商或订阅，并启动网关（在 Web 控制台 `clovapi serve` 的「快速使用」Tab 中也可以直接一键复制对应命令）：

```bash
# 启动本地统一网关（默认监听 127.0.0.1:27483）
clovapi proxy start

# 检查已纳管模型（例如 deepseek/deepseek-chat、glm-coding/glm-4.7 等）
clovapi profiles models
```

在终端中设置环境变量后启动 `claude`（`ANTHROPIC_AUTH_TOKEN` 可填任意非空占位符如 `clovapi`，真实密钥由本地网关注入）：

```bash
# macOS / Linux (bash / zsh)
export ANTHROPIC_BASE_URL=http://127.0.0.1:27483
export ANTHROPIC_AUTH_TOKEN=clovapi
export ANTHROPIC_MODEL=deepseek/deepseek-chat

claude
```

Windows PowerShell 下：

```powershell
$env:ANTHROPIC_BASE_URL = "http://127.0.0.1:27483"
$env:ANTHROPIC_AUTH_TOKEN = "clovapi"
$env:ANTHROPIC_MODEL = "glm-coding/glm-4.7"

claude
```

如果希望长期生效但不覆盖默认个人账号，也可以为特定项目写一个独立启动脚本，或搭配 `ANTHROPIC_SMALL_FAST_MODEL` 指定轻量辅助模型：

```bash
export ANTHROPIC_BASE_URL=http://127.0.0.1:27483
export ANTHROPIC_AUTH_TOKEN=clovapi
export ANTHROPIC_MODEL=minimax-code/MiniMax-M2.5
export ANTHROPIC_SMALL_FAST_MODEL=opencode-go/glm-5
claude
```

## 验证请求确实经过网关并查看转换详情

启动会话发出一条指令后，可以通过 CLI 或 Web 控制台「调用日志」验证路由命中和工具调用计数：

```bash
clovapi proxy logs list --limit 5
```

在输出中可以看到 `POST /v1/messages` 的记录以及上游状态码和耗时；运行 `clovapi proxy logs read <CALL_ID>` 还能看到转换后的上游请求模型和 Token 用量。

## 注意事项与边界

- **使用根地址而非 `/v1`**：Claude Code 会在 `ANTHROPIC_BASE_URL` 后拼接 `/v1/messages`，因此官方推荐填入 `http://127.0.0.1:27483`；即使误填了 `http://127.0.0.1:27483/v1`，clovapi 也会自动把 `/v1/v1/messages` 规范化为 `/v1/messages`。
- **不会与本机扫描产生自环**：clovapi 在扫描 `~/.claude/settings.json` 时会检测 `ANTHROPIC_BASE_URL` 是否指向自身代理端口（`27483`），若是自身网关地址会自动忽略，不会自己代理自己。
- **使用 Codex 订阅跑 Claude Code**：把 `ANTHROPIC_MODEL` 设为 `codex/gpt-5.4`，网关会自动将 `/v1/messages` 双向桥接到 Codex `/codex/responses` 订阅通道。
