---
title: "换新电脑或重装系统后，如何 5 分钟自动扫描导入并批量验证所有 AI 模型？"
description: "一份可直接照搬的命令行初始化清单：安装 CLI、自动扫描本机 CLI/环境变量/Ollama、批量导入并逐个探测模型连通性。"
date: "2027-02-10"
---

每次换新电脑、重装系统或配置一台新的远程工作站，最磨人的工作不是装 Git 和编辑器，而是把散落各处的 AI 开发环境重新接起来：重新配 Claude Code、Codex CLI、OpenCode、导出一堆 `*_API_KEY` 环境变量、启动本地 Ollama，然后再逐个测试到底哪几个 Key 还有效、哪个地址需要配代理。用下面这套 5 分钟命令行清单，可以把手工折腾压缩成几条可重复执行的命令。

## 解决了什么痛点

- **自动清点本机已有资源**：不需要手动翻找 `~/.claude`、`~/.codex`、`~/.config/opencode` 或回忆 Shell 里导出了哪些 Key，一条命令全部扫出。
- **导入后批量验证，不留“死链”**：在打开 IDE 写代码之前，先把所有配置好的模型跑一遍连通性探针，提前发现过期 Key 或网络拦截问题。
- **全程支持 `--json` 输出**：方便团队写成新机初始化脚本或 dotfiles 安装步骤。

## 5 分钟新机初始化清单

### 第 1 步：安装 CLI 并检查版本

```bash
npm i -g @clovapi/cli
clovapi --help
```

（如果你更喜欢图形界面，也可以直接下载并安装桌面端「Clov API代理」，两者共用同一套配置文件。）

### 第 2 步：只读扫描本机已有 CLI 凭据、环境变量与 Ollama

```bash
clovapi profiles scan
```

这一步只读不写，会列出已探测到的：
- `~/.claude/.credentials.json` 与 `settings.json`
- `~/.codex/auth.json` 与 `config.toml`
- `~/.config/opencode/opencode.json` 与 `~/.local/share/opencode/auth.json`
- 运行中的 Ollama（`11434`）与 LM Studio（`1234`）模型
- Shell 中已设置的 18 种常见 `*_API_KEY` 环境变量

### 第 3 步：一键导入发现的来源并补录额外 Key

```bash
# 导入全部新发现的来源
clovapi profiles import

# 如需补充一条未在环境变量里的新 API（保存前会自动测试连通性）
clovapi add \
  --name deepseek \
  --api-style chat \
  --base-url https://api.deepseek.com/v1 \
  --api-key YOUR_DEEPSEEK_KEY \
  --model deepseek-chat
```

### 第 4 步：启动本地网关并检查所有模型连通性

```bash
# 启动后台统一网关（默认 127.0.0.1:27483）
clovapi proxy start
clovapi proxy health --json

# 列出所有已纳管供应商与模型
clovapi list
clovapi profiles models
```

对核心主力模型执行连通性测试，确认返回 `OK`：

```bash
clovapi profiles test --provider deepseek --model deepseek-chat --json
clovapi profiles test --provider gemini --model gemini-4-hydrogen --json
```

### 第 5 步：打开 Web 控制台复制客户端代码片段

```bash
clovapi serve
```

浏览器打开 `http://127.0.0.1:27484`，切到「快速使用」页面，一键复制 `Claude Code`、`Codex CLI` 或 `OpenAI SDK` 的环境变量配置片段贴进新电脑的终端即可收工。

## 注意事项与边界

- **之前删除过自动来源时的行为**：如果你曾把某些测试后不再想用的自动发现条目从控制台删掉，它们会记在 `ignored_discovery_ids` 里；重装新机器后若无旧 `profiles.json`，新机扫描会重新呈现全部可用来源供你挑选。
- **跳过尚未登录的 OAuth**：如果新电脑还没登录 Claude Code 或 Codex CLI，随时可运行 `clovapi auth login --provider codex` 或 `clovapi auth login --provider claude-code` 补完浏览器授权。
- **验证客户端接入后的第一条请求**：跑完第一句对话后用 `clovapi proxy logs list --limit 5` 确认状态码为 200，整个环境即完全就绪。
