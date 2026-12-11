---
title: "OpenCode Go、MiniMax Code、Kimi Code 与 GLM Coding Plan 怎么统一到一个本地入口"
description: "梳理 7 项主流 Coding Plan 预设端点、协议差异、客户端头适配与静默额度查询机制。"
date: "2026-08-12"
---

面向编程场景的包月/Token Plan 套餐（Coding Plan）越来越普及，但各家的接入地址和协议并不统一：有的只暴露 OpenAI Chat 端点，有的走 Anthropic 兼容路径，还有的网关会校验客户端特征头，且套餐周期限制（5 小时窗口与周限额）分散在各自控制台。clovapi 在注册表内直接预置了 7 项主流 Coding Plan，把它们收口到同一个本地入口。

## 解决了什么痛点

- **端点与协议混杂**：MiniMax Code 默认走 Anthropic 协议根路径，Kimi Code、GLM Coding Plan、Ark Coding Plan 与百炼 Token Plan 走各自的专用 Coding 端点（与普通按量付费端点不同），手动配置极易填错 URL。
- **客户端校验限制**：例如 OpenCode Go / Zen 期望识别 CLI 客户端标识，clovapi 在转发时会自动规范化对应请求头。
- **套餐额度分散**：通过内置静默额度轮询，Kimi Code、GLM Coding Plan 与 MiniMax Code 的 5 小时窗口与周额度利用率会直接显示在供应商标题下方，并在接近满载时参与路由避让。

## 7 项 Coding Plan 预设一览

clovapi 内置预设（`internal/provider/registry.go`）完整清单如下：

| 预设 ID | 名称 | 默认 Base URL | 协议 (`apiStyle`) | 默认模型 |
| --- | --- | --- | --- | --- |
| `opencode-go` | OpenCode Go | `https://opencode.ai/inference/go/openai/v1`（Anthropic 根：`https://opencode.ai/inference/go/anthropic`） | `chat` | `glm-5` |
| `opencode-zen` | OpenCode Zen | `https://opencode.ai/zen/v1` | `chat` | `big-pickle` |
| `minimax-code` | MiniMax Code | `https://api.minimaxi.com/anthropic`（Global：`https://api.minimax.io/anthropic`） | `message` (Claude) | `MiniMax-M2.5` |
| `kimi-code` | Kimi Code | `https://api.kimi.com/coding/v1`（Global：`https://api.kimi.ai/coding/v1`） | `chat` | `kimi-for-coding` |
| `glm-coding` | GLM Coding Plan | `https://open.bigmodel.cn/api/coding/paas/v4` | `chat` | `glm-4.7` |
| `ark-coding` | Ark Coding Plan | `https://ark.cn-beijing.volces.com/api/coding/v3` | `chat` | `ark-code-latest` |
| `bailian-plan` | Bailian Token Plan | `https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1` | `chat` | `qwen3-coder-plus` |

## 可执行配置与额度查询示例

你既可以在 `clovapi serve`（`http://127.0.0.1:27484`）的「供应商」页面从分类预设直接添加，也可以通过 CLI 快速写入并验证连通性（注意 Coding Plan 专用 Base URL 与普通按量端点不同）：

```bash
# 添加 MiniMax Code（Anthropic 兼容端点）
clovapi add \
  --name "MiniMax Code" \
  --api-style message \
  --base-url https://api.minimaxi.com/anthropic \
  --api-key YOUR_MINIMAX_CODE_KEY \
  --model MiniMax-M2.5

# 添加 OpenCode Go
clovapi add \
  --name "OpenCode Go" \
  --api-style chat \
  --base-url https://opencode.ai/inference/go/openai/v1 \
  --api-key YOUR_OPENCODE_KEY \
  --model glm-5
```

如果本机已经配置过 OpenCode（`~/.local/share/opencode/auth.json`），clovapi 启动扫描会自动识别 `opencode-go`、`opencode`（Zen）、`minimax-coding-plan`、`kimi-code-plan-cn`、`zhipuai-coding-plan`、`volcengine-coding-plan` 与 `alibaba-token-plan-cn` 并映射到上述预设。

添加完成后，统一用同一个网关地址调用，并在需要时查询 Coding Plan 套餐剩余额度：

```bash
# 调用 MiniMax Code（哪怕入站走 OpenAI Chat 格式也会自动转换）
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"minimax-code/MiniMax-M2.5","messages":[{"role":"user","content":"Refactor this function"}]}'

# 查询支持套餐额度的供应商实时用量
clovapi profiles usage --vendor "Kimi Code"
```

## 注意事项与边界

- **区分普通按量端点与 Coding Plan 端点**：例如智谱普通 API 为 `/api/paas/v4`，而 GLM Coding Plan 为 `/api/coding/paas/v4`；火山方舟普通 API 为 `/api/v3`，Ark Coding Plan 为 `/api/coding/v3`。混用端点会触发扣费路径错误或认证失败。
- **额度轮询范围**：目前内置自动 `token_plan` 额度解析覆盖 Kimi Code、Zhipu / GLM Coding Plan 与 MiniMax Code（CN / Global），网关默认每 2 分钟静默刷新一次缓存。
- **OpenCode 请求头规范**：凡 Base URL 包含 `opencode.ai` 的上游请求，clovapi 会自动附带 `User-Agent: opencode/1.0` 与 `x-opencode-client: cli`。
