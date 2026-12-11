---
title: "Cline、Roo Code 与 Cherry Studio 怎么共用一套本地 API，不用每个插件重复填密钥"
description: "整理 VS Code 插件（Cline / Roo Code）与桌面客户端（Cherry Studio）的 Base URL 填写规范，统一接入本地 AI 网关。"
date: "2026-09-23"
---

很多开发者白天在 VS Code 里用 **Cline** 或 **Roo Code** 改代码，同时开着 **Cherry Studio** 查资料或做对比评测。如果每个插件和客户端都单独填一遍各家 API Key，一旦需要更换密钥、增加备用模型，或者切换 Coding Plan 与本地 Ollama，所有界面都要重配一遍。把它们统一指向本地 AI 网关，就能在一处改配置、全端立即生效。

## 解决了什么痛点

- **密钥集中不外散**：VS Code 扩展配置或第三方桌面客户端里只需填写占位字符串 `clovapi`，所有真实密钥只留在本机单一配置文件中。
- **理清各客户端要不要写 `/v1`**：Cline / Roo Code 的 OpenAI Compatible 与 Cherry Studio 的 OpenAI 提供商对 `/v1` 后缀的处理规则不同，填错一步就会出现 404。
- **一键获取所有模型 ID**：通过统一的 `GET /v1/models`，客户端下拉列表可以直接拉出 `deepseek/deepseek-chat`、`gemini/gemini-4-hydrogen`、`minimax-code/MiniMax-M2.5`、`ollama/qwen2.5-coder:14b` 等全部模型。

## 各客户端精确配置对照表

在开始前先启动本地网关并确认模型列表：

```bash
clovapi proxy start
curl http://127.0.0.1:27483/v1/models
```

| 客户端 | 提供商类型选择 | Base URL / API 地址 | API Key | 说明 |
| --- | --- | --- | --- | --- |
| **Cline** (OpenAI Compatible) | `OpenAI Compatible` | `http://127.0.0.1:27483/v1` | `clovapi` | Model ID 填 `provider/model`，如 `deepseek/deepseek-chat` |
| **Roo Code** (OpenAI Compatible) | `OpenAI Compatible` | `http://127.0.0.1:27483/v1` | `clovapi` | 支持按角色（Code / Architect / Ask）填不同的模型前缀 |
| **Roo Code / Cline** (Anthropic 模式) | `Anthropic` | `http://127.0.0.1:27483`（不加 `/v1`） | `clovapi` | 适合想用 Anthropic 工具调用提示词格式驱动任意模型的场景 |
| **Cherry Studio** (OpenAI 类型) | `OpenAI` | `http://127.0.0.1:27483`（Cherry Studio 会自动补 `/v1`） | `clovapi` | 点「获取模型」可直接拉取已聚合的 `provider/model` 列表 |
| **Cherry Studio** (Anthropic / Gemini) | `Anthropic` 或 `Gemini` | `http://127.0.0.1:27483` | `clovapi` | 同样不带末尾 `/v1`，由客户端按所选协议自动拼接 |

## 进阶用法：在 Roo Code / Cline 按任务角色自动混用模型

接入本地统一网关后，你可以直接在同一个插件里为不同模式绑定不同强弱与成本的模型，而无需切换任何账号：

- **Architect（架构规划）**：填写 `gemini/gemini-4-carbon` 或 `claude-code/claude-sonnet-4-5`
- **Code（高频写代码）**：填写 `opencode-go/glm-5`、`minimax-code/MiniMax-M2.5` 或 `deepseek/deepseek-chat`
- **Ask / 离线检索**：填写 `ollama/qwen2.5-coder:14b`

如果你填的是裸模型名（例如只填 `claude-sonnet-4-5`），网关还会按照你设置的优先级在官方订阅、OpenRouter 和备用 API 之间自动故障转移。

## 注意事项与边界

- **Cherry Studio 的 `/v1` 自动补全**：Cherry Studio 默认会在域名后自动拼接 `/v1`（如想确认真实请求路径，可在 `clovapi serve` 的「调用日志」页实时查看入站 URL；如果误填了 `http://127.0.0.1:27483/v1`，部分接口路径 clovapi 也会自动折叠重复的 `/v1/v1/`）。
- **检查模型列表同步**：新增供应商或新模型后，如果插件里还没刷新出来，重新点一次客户端里的拉取模型按钮（对应网关 `GET /v1/models`）或手动输入 `provider/model` 即可立即调用。
- **单条连通性排障**：若插件内测试报错，先运行 `clovapi profiles test --provider <id> --model <model> --json` 区分是客户端地址填错还是上游密钥本身失效。
