---
title: "如何安全复用本机 ~/.claude、~/.codex 与 OpenCode 凭据而不复制密钥文件"
description: "详解如何只读扫描本机 CLI 配置与环境变量、直接引用原生 OAuth 文件，并通过 ignored_discovery_ids 尊重用户移除操作。"
date: "2026-08-26"
---

很多开发者在安装统一网关之前，本机已经登录了 Claude Code、Codex CLI、OpenCode，或者在 Shell 里设置了 `OPENAI_API_KEY`、`DEEPSEEK_API_KEY`，甚至本地跑着 Ollama。如果每换一个工具都要把密钥和 OAuth Token 重新复制粘贴一遍，既繁琐又容易在令牌刷新后出现状态不同步。clovapi 在启动与加载配置时内置了只读的本机发现与原生凭据复用机制。

## 解决了什么痛点

- **零配置冷启动**：安装后直接启动 `clovapi serve` 或 `clovapi proxy start`，即可自动发现并纳管本机已有凭据与本地模型运行时。
- **不复制、不破坏原生 OAuth 文件**：原生 Claude / Codex 登录态只通过 `credential_ref` 路径引用，令牌刷新与读取直接衔接原生文件，绝不复制多份副本，也不在移除关联时误删原生 CLI 文件。
- **不会强行“复活”用户删除的条目**：从控制台手动删除某个自动扫描来源后，它会被记入 `ignored_discovery_ids`，后续启动不会强行加回。

## 扫描范围与安全边界

clovapi 的本地发现模块（`internal/discovery`）只读取本机常见位置，且会自动过滤掉指向 clovapi 自身网关端口（如 `127.0.0.1:27483`）的配置以防自环：

| 来源类别 | 扫描路径 / 环境变量 | 纳管方式 |
| --- | --- | --- |
| Claude Code | `~/.claude/.credentials.json`（及 `CLAUDE_CONFIG_DIR`）、`settings.json` | OAuth 通过 `credential_ref` 引用；`settings.json` 中的 API 配置提取导入 |
| Codex CLI | `~/.codex/auth.json`、`config.toml`（及 `CODEX_HOME`） | OAuth `tokens` 通过 `credential_ref` 引用；`OPENAI_API_KEY` 与 `base_url` 导入 |
| OpenCode | `~/.config/opencode/opencode.json`、`~/.local/share/opencode/auth.json` | 识别内置预设与自定义 Provider（自动跳过 `{env:...}` 占位符） |
| 本地模型运行时 | `http://127.0.0.1:11434/api/tags`（Ollama）、`http://127.0.0.1:1234/v1/models`（LM Studio） | 自动发现已拉取模型并注册为本地后端 |
| 常见环境变量 | `OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`GEMINI_API_KEY`、`DEEPSEEK_API_KEY`、`OPENROUTER_API_KEY`、`MOONSHOT_API_KEY`、`ZHIPU_API_KEY`、`ARK_API_KEY`、`DASHSCOPE_API_KEY`、`SILICONFLOW_API_KEY`、`GROQ_API_KEY`、`XAI_API_KEY`、`MINIMAX_API_KEY`、`MISTRAL_API_KEY`、`STEPFUN_API_KEY`、`TOGETHER_API_KEY`、`FIREWORKS_API_KEY`、`NVIDIA_API_KEY` | 匹配对应官方预设或 `OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` 覆盖 |

关于凭据引用与移除语义：
- 当 `credential_ref` 指向 `~/.claude/.credentials.json` 或 `~/.codex/auth.json` 等原生路径时，Web 控制台将其标记为 `nativeCredential`，删除该账号只解除 `profiles.json` 中的关联记录，**绝不会删除原生 CLI 凭据文件**。
- 每次通过 Web UI 或 `clovapi profiles save` 保存配置后，系统会执行一次对账（`ReconcileAfterUserSave`）：曾自动导入但现已不在配置中的来源 ID 会写入 `profiles.json` 的 `ignored_discovery_ids` 数组。

## 可执行 CLI 操作示例

查看当前本机扫描到的全部来源（只读，不修改 `profiles.json`）：

```bash
clovapi profiles scan
# 输出 JSON 详情以便脚本检查
clovapi profiles scan --json
```

按来源 ID 选择性导入，或一次性导入所有未忽略的新增来源：

```bash
# 导入全部新发现的来源
clovapi profiles import

# 仅导入指定的来源 ID
clovapi profiles import --id local:ollama --id api:env:deepseek
```

如果希望在无头服务器或隔离测试环境中彻底关闭自动发现，可以设置环境变量：

```bash
export CLOVAPI_DISABLE_LOCAL_DISCOVERY=1
clovapi proxy start
```

## 注意事项与边界

- **免费版 Claude 网页态不纳管**：扫描 `.credentials.json` 时，若 `subscriptionType` 为空、包含 `free` 或为 `claude_ai`（且无有效可刷新付费订阅凭据），不会误导入为可用订阅后端。
- **恢复被忽略的来源**：如果之前删除了某个自动发现的来源、后来想重新纳管，只需显式运行 `clovapi profiles import --id <source_id>`（或清理 `profiles.json` 中的 `ignored_discovery_ids`），系统会自动将其从忽略列表中移除。
- **超时保护**：对 Ollama 与 LM Studio 的本地 HTTP 探测设置了 800ms 短超时，未启动本地运行时不会拖慢网关启动。
