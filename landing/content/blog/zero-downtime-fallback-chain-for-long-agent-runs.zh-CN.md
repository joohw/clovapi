---
title: "跑长程 Agent 任务最怕半路断线？搭建高可用多供应商兜底链的最佳实践"
description: "结合裸模型路由、优先级权重与额度感知排序，打造“订阅优先 + Coding Plan 接力 + 按量 API 兜底”的不断线架构。"
date: "2027-01-13"
---

让 Claude Code、Codex、OpenClaw 或 Roo Code 自动跑重构、修单测或批处理仓库任务时，最扫兴的事莫过于跑到第 15 步，突然因为主账号触发 5 小时限额、上游返回 429 限流或临时 502 报错而整条会话中断。与其人工盯着终端报错后再手忙脚乱改模型，不如提前在本地网关里配好一条多级高可用兜底链。

## 解决了什么痛点

- **避免长任务中途夭折**：当某条后端返回错误、超时或额度耗尽时，本地网关自动顺延到下一条可用通道，客户端几乎无感知地继续完成当前轮次。
- **优先吃满包月与订阅额度，再动按量余额**：合理编排 `priority` 后，日常请求先走已有订阅或 Coding Plan，只有当它们满载或限流时才自动溢流到按量计费的 OpenRouter / 官方 API。
- **跨协议也能互相兜底**：即使主通道是 Anthropic Messages 协议、备用通道是 OpenAI Chat 协议，只要模型 ID 对齐，网关就能跨协议无感接力。

## 三层高可用兜底链设计原则

推荐使用如下的优先级梯度（数字越小越优先，默认优先级为 `100`）：

1. **第一梯队（Priority 10–20）：官方订阅多账号 / Coding Plan**
   - 例如 `claude-code` 主账号（Priority `10`）、备账号（Priority `20`），或 `glm-coding` / `kimi-code` / `minimax-code`。
   - clovapi 的后台额度轮询每 2 分钟刷新一次；一旦某账号 5 小时或周额度利用率超过 **90%**，路由排序会自动把更健康的低占用账号排到前面。
2. **第二梯队（Priority 50）：官方直连按量 API**
   - 例如 Anthropic 官方 Key、Google Gemini 4 或 DeepSeek 官方 API。
3. **第三梯队（Priority 80–100）：聚合平台最终兜底**
   - 例如 OpenRouter 或 SiliconFlow（前提是将对应模型 ID 添加到候选列表中，或将常用模型 ID 映射到同一逻辑 `id`）。

## 配置示例与路由验证

核心技巧在于：**让不同供应商下的对应模型使用同一个裸模型 `id`（例如都叫 `claude-sonnet-4-5` 或 `coding-main`），而各自的上游 `model` 字段保留各家真实的模型名**，并在客户端传入不带前缀的裸模型名。

在 `profiles.json` 中示例如下（也可通过 `clovapi serve` 可视化界面配置每条模型别名与优先级）：

```json
{
  "profiles": [
    {
      "name": "Claude Backup API",
      "kind": "api",
      "api_style": "message",
      "base_url": "https://api.anthropic.com",
      "api_key": "sk-ant-...",
      "models": [
        { "id": "coding-main", "model": "claude-sonnet-4-5" }
      ]
    },
    {
      "name": "OpenRouter",
      "kind": "api",
      "api_style": "chat",
      "base_url": "https://openrouter.ai/api/v1",
      "api_key": "sk-or-...",
      "models": [
        { "id": "coding-main", "model": "anthropic/claude-sonnet-4" }
      ]
    }
  ]
}
```

客户端（例如 Claude Code 或 OpenAI SDK）只需要把模型设为裸名称 `coding-main`：

```bash
# 查看 coding-main 匹配到的全部后端与当前排序
curl "http://127.0.0.1:27483/__debug/routes?model_id=coding-main"

# 预演当前命中的首条主路由
curl "http://127.0.0.1:27483/__debug/resolve-route?model_id=coding-main&ingress_style=chat"

# 实际调用（自动按优先级与健康状态调度，失败时顺延下一家）
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"coding-main","messages":[{"role":"user","content":"Check test coverage gaps"}]}'
```

## 注意事项与边界

- **精确前缀会关闭跨供应商转移**：如果你在客户端填的是 `deepseek/deepseek-chat`（带了供应商前缀），就只会严格路由给 `deepseek`；只有填裸模型名（如 `coding-main` 或 `claude-sonnet-4-5`）时才会触发跨供应商自动兜底。
- **注意上下文一致性**：在同一轮长任务里发生兜底切换时，客户端本身会把完整对话历史和工具结果一起带进请求体，因此备用模型能接着上一轮继续执行；但如两个模型能力差距过大，建议将兜底链配在能力相近的模型之间（如 `claude-sonnet-4-5` ↔ `gemini-4-carbon` ↔ `deepseek-chat`）。
- **通过日志确认是否发生过切流**：调用完成后可在 `clovapi proxy logs read <CALL_ID>` 中看 `route.attempt_count`，大于 1 即代表曾发生过自动故障转移。
