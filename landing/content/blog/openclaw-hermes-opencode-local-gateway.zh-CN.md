---
title: "如何在 OpenClaw、OpenCode 与 Hermes Agent 中接入同一个本地模型池"
description: "给出 openclaw.json、opencode.json 与 ~/.hermes/config.yaml 的完整可复制配置，让多款开源 Agent 共用本地统一模型网关与凭据。"
date: "2026-09-09"
---

开源终端与桌面编码 Agent 百花齐放：你可能日常在用 OpenCode，后台自动化任务挂着 OpenClaw，偶尔也会切到 Hermes Agent 做多步工具执行。每多装一个 Agent，就要重新填一遍 DeepSeek、OpenRouter、Coding Plan 或 Gemini 的密钥和地址，不仅容易漏改，遇到某个通道限流时还得挨个配置文件去替换。把三者同时接到同一个本地统一网关（`http://127.0.0.1:27483/v1`），所有模型和故障转移策略只需要维护一份。

## 解决了什么痛点

- **告别多份重复配置**：OpenClaw 用 JSON5（`openclaw.json`），OpenCode 用 JSON（`opencode.json` + `auth.json`），Hermes 用 YAML（`config.yaml`）。接入统一本地入口后，三款工具只需填一次 `http://127.0.0.1:27483/v1`。
- **共享本机已有凭据，不破坏原文件**：如果你之前已经在 `~/.config/opencode/opencode.json` 或 `~/.local/share/opencode/auth.json` 填过 OpenCode Go、Zen、Kimi Code 或 GLM 密钥，clovapi 启动时会自动只读扫描导入，无需重新翻找密钥。
- **跨协议调用任意模型**：OpenClaw 与 Hermes 默认偏好 OpenAI Chat 格式，接入本地网关后一样可以无缝调用 Anthropic 协议的 MiniMax Code、Google 原生协议的 Gemini 4 或本地 Ollama。

## 各工具完整配置示例

先启动本地网关并确认可用模型前缀（如 `deepseek/deepseek-chat`、`opencode-go/glm-5`、`gemini/gemini-4-hydrogen`、`ollama/qwen2.5-coder:14b`）：

```bash
clovapi profiles scan
clovapi profiles import
clovapi proxy start
clovapi profiles models
```

### 1. OpenClaw（`~/.openclaw/openclaw.json`）

OpenClaw 对自定义本地网关使用 `openai-completions` 适配器。在 `models.providers` 中添加一段 `clovapi` 即可（支持多个模型并存，API Key 可填任意占位值如 `clovapi`）：

```json5
{
  agents: {
    defaults: {
      model: { primary: "clovapi/gemini/gemini-4-hydrogen" },
    },
  },
  models: {
    mode: "merge",
    providers: {
      clovapi: {
        baseUrl: "http://127.0.0.1:27483/v1",
        apiKey: "clovapi",
        api: "openai-completions",
        models: [
          { id: "gemini/gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
          { id: "deepseek/deepseek-chat", name: "DeepSeek Chat" },
          { id: "opencode-go/glm-5", name: "OpenCode Go GLM-5" },
        ],
      },
    },
  },
}
```

### 2. OpenCode（`~/.config/opencode/opencode.json`）

在 `provider` 下配置 `@ai-sdk/openai-compatible` 指向本地网关：

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "clovapi": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "Local Unified Gateway",
      "options": {
        "baseURL": "http://127.0.0.1:27483/v1",
        "apiKey": "clovapi"
      },
      "models": {
        "gemini/gemini-4-carbon": { "name": "Gemini 4 Carbon" },
        "minimax-code/MiniMax-M2.5": { "name": "MiniMax M2.5 (Code)" },
        "codex/gpt-5.4": { "name": "Codex Subscription" }
      }
    }
  }
}
```

### 3. Hermes Agent（`~/.hermes/config.yaml`）

在 `~/.hermes/config.yaml` 中将自定义端点指向 `http://127.0.0.1:27483/v1`：

```yaml
model:
  default: gemini/gemini-4-hydrogen
  provider: custom
  base_url: http://127.0.0.1:27483/v1
  api_key: clovapi
```

然后在 Hermes 会话内可用 `/model custom:deepseek/deepseek-chat` 随时切换网关内的其他模型。

## 注意事项与边界

- **务必保留 `/v1` 后缀**：OpenClaw（`openai-completions`）、OpenCode 与 Hermes 均会在配置的 `baseURL` / `base_url` 后拼接 `/chat/completions`，因此这里需要填写 `http://127.0.0.1:27483/v1`。
- **不会发生扫描自环**：当你把 `opencode.json` 改指向 `127.0.0.1:27483` 后，clovapi 的本地扫描会自动识别并跳过指向自身端口的条目，不会把网关自己当成上游重新导入。
- **区分客户端占位 Key 与真实密钥**：上述三份配置里的 `clovapi` 只是本地占位值；真正的上游密钥与 OAuth 凭证依然只保存在本机 `profiles.json` 或原生凭证路径中。
