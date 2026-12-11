---
title: "Zed、Continue 与 Aider 怎么通过同一个本地地址混用 Claude、DeepSeek 与 Gemini 4"
description: "给出 Zed、Continue 与 Aider 的完整配置示例，通过 http://127.0.0.1:27483 让三款编辑器与终端助手共享一套多供应商模型池。"
date: "2026-12-30"
---

除了 Claude Code、Codex 和 VS Code 插件外，很多开发者也在用 **Zed** 写 Rust / Go、用 **Continue** 做代码库问答与 Tab 补全，或者在终端里用 **Aider** 批量改文件。每换一个工具，又要重新配一遍 API Key 和模型列表。其实这三款工具都原生支持自定义 OpenAI 或 Anthropic 兼容端点，把它们统一接到本地网关 `http://127.0.0.1:27483` 后，就可以共用同一个模型池和自动故障转移链。

## 解决了什么痛点

- **一套密钥与模型清单全编辑器通用**：在 clovapi 里配好一次 DeepSeek、Gemini 4、Coding Plan 或本地 Ollama，Zed、Continue 和 Aider 立即都能调用。
- **Aider 的 `openai/` 前缀与 Zed 的路径差异一次讲清**：避免再在 `openai/deepseek/deepseek-chat` 这类前缀和 `/v1` 后缀上踩坑。
- **统一留存代码修改消耗明细**：所有工具产生的 Token 消耗与耗时都会汇聚到本地调用日志，方便复盘哪个任务最费钱。

## 三款工具完整接入配置

先确认本地网关已启动并列出可用模型：

```bash
clovapi proxy start
clovapi profiles models
```

### 1. Zed 编辑器（`~/.config/zed/settings.json`）

在 Zed 的 `language_models` 中配置 `openai_compatible`（指向 `http://127.0.0.1:27483/v1`），或者使用 `anthropic`（指向 `http://127.0.0.1:27483`）：

```json
{
  "language_models": {
    "openai_compatible": {
      "clovapi": {
        "api_url": "http://127.0.0.1:27483/v1",
        "available_models": [
          {
            "name": "gemini/gemini-4-carbon",
            "display_name": "Gemini 4 Carbon",
            "max_tokens": 65536
          },
          {
            "name": "deepseek/deepseek-chat",
            "display_name": "DeepSeek Chat",
            "max_tokens": 65536
          },
          {
            "name": "ollama/qwen2.5-coder:14b",
            "display_name": "Ollama Qwen2.5 Coder 14B",
            "max_tokens": 32768
          }
        ]
      }
    }
  }
}
```

在 Zed 的 Agent 面板环境变量或弹窗 API Key 处填入任意非空占位符（如 `clovapi`）即可启用。

### 2. Continue（`~/.continue/config.yaml`）

在 Continue 的 `models` 列表里使用 `provider: openai`，把 `apiBase` 设为 `http://127.0.0.1:27483/v1`：

```yaml
name: Local Gateway Stack
version: 1.0.0
schema: v1
models:
  - name: Gemini 4 Hydrogen
    provider: openai
    model: gemini/gemini-4-hydrogen
    apiBase: http://127.0.0.1:27483/v1
    apiKey: clovapi
  - name: MiniMax M2.5 (Code)
    provider: openai
    model: minimax-code/MiniMax-M2.5
    apiBase: http://127.0.0.1:27483/v1
    apiKey: clovapi
  - name: Local Ollama
    provider: openai
    model: ollama/qwen2.5-coder:14b
    apiBase: http://127.0.0.1:27483/v1
    apiKey: clovapi
```

### 3. Aider 命令行

Aider 使用 LiteLLM 的模型前缀语法：通过自定义 OpenAI 兼容网关调用时，只需在 clovapi 的 `provider/model` 前面再加一个 `openai/`（告知 Aider 走 OpenAI 兼容分支，实际发往本地网关的 JSON `"model"` 字段仍是 `deepseek/deepseek-chat`）：

```bash
export OPENAI_API_BASE=http://127.0.0.1:27483/v1
export OPENAI_API_KEY=clovapi

# 调用 DeepSeek
aider --model openai/deepseek/deepseek-chat

# 调用 Gemini 4 Carbon
aider --model openai/gemini/gemini-4-carbon

# 调用 Claude 订阅
aider --model openai/claude-code/claude-sonnet-4-5
```

## 注意事项与边界

- **Aider 的 `openai/` 前缀只在客户端生效**：Aider 剥掉 `openai/` 后，真正发给 `127.0.0.1:27483/v1/chat/completions` 的 `model` 依然是 `gemini/gemini-4-carbon` 或 `deepseek/deepseek-chat`，与网关首斜杠切分规则完全契合。
- **Zed 使用 `anthropic_compatible` 时不写 `/v1`**：如果你在 Zed 里配置的是 Anthropic 兼容区块而不是 `openai_compatible`，`api_url` 应填写 `http://127.0.0.1:27483`。
- **遇到报错先查调用日志**：运行 `clovapi proxy logs list --limit 10` 即可核对 Zed / Continue / Aider 发出的实际请求体与模型名称。
