# clovapi

极简、轻量、高速的本地统一 AI API 网关与多供应商聚合管理器。

将 OpenAI、Anthropic、Google Gemini、DeepSeek、Kimi、GLM、Ark、Qwen、OpenRouter、SiliconFlow、Groq、xAI 以及 Claude/Codex OAuth 订阅、Ollama 本地模型聚合为**一个本地统一入口**：

- **统一 OpenAI Base URL**：`http://127.0.0.1:27483/v1`（`/v1/models`、`/v1/chat/completions`、`/v1/responses`）
- **统一 Anthropic / Gemini 入口**：`http://127.0.0.1:27483`（`/v1/messages`、`/v1beta/models/{model}:generateContent`）
- **[决策协议](docs/decisions.md)** 支持 OpenAI Decisions、Gemini Decisions 和 TypeSafe Jev 之间的二元判断、有限选项分类和分档评分转换。
- **自动跨协议互转**：客户端按 OpenAI Chat、OpenAI Responses、Anthropic Messages 或 Gemini 格式任意发起请求，网关自动完成协议转换（支持 SSE 流式、tool calls、reasoning、usage）。
- **精确路由与多源故障转移**：传 `provider/model`（如 `deepseek/deepseek-chat`、`openrouter/anthropic/claude-sonnet-4`）精确路由，传裸模型名按优先级跨供应商自动故障转移。

## 快速开始

### 1. 构建与启动管理面板

```bash
npm ci --prefix web
npm run build
./core/clovapi serve   # Windows: .\core\clovapi.exe serve
```

浏览器打开 `http://127.0.0.1:27484`，在「供应商」页面选择内置预设并填入 API Key 即可自动拉取模型列表；随后在「模型库」复制统一 Base URL 与模型 ID 接入任意客户端（Cursor、Claude Code、Codex、OpenCode、Cherry Studio 等）。

### 2. 纯 CLI 用法

```bash
# 添加供应商
clovapi add --name DeepSeek --api-style chat --base-url https://api.deepseek.com/v1 --api-key sk-... --model deepseek-chat

# 启动统一网关（默认监听 127.0.0.1:27483）
clovapi proxy start

# 查看聚合模型
curl http://127.0.0.1:27483/v1/models

# 调用统一网关
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"deepseek/deepseek-chat","messages":[{"role":"user","content":"Hello"}]}'
```

## 目录

| Directory | Role |
| --- | --- |
| `core/` | Go 统一 API 网关、CLI、协议互转引擎与内嵌管理后台服务 |
| `npm/` | npm launcher package (`@clovapi/cli`) |
| `web/` | React + Vite 极简浏览器管理面板 |

## 文档

- [核心模块说明](core/README.zh.md)
- [日志实现](docs/logs.md)：日志的写入范围、存储与脱敏要求。
- [智能路由设计](docs/smart-routing-design.md)

## 开发与测试

```bash
npm run dev          # Vite 热更新 + Go 自动重编译（http://127.0.0.1:31873）
npm run check:web    # 前端类型检查与测试
npm run check:core   # Go 单元测试（go -C core test ./...）
npm run build        # 构建前端静态资源并生成核心二进制
```
