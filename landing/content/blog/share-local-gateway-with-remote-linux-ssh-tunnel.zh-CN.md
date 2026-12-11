---
title: "在远程 Linux 开发机或容器里写代码，怎么通过 SSH 隧道安全复用本机模型与订阅额度？"
description: "利用 SSH 反向端口转发（ssh -R）把本机 27483 网关安全映射到远程开发机或 DevContainer，无需把 API Key 和 OAuth 凭据拷到远程服务器上。"
date: "2027-01-27"
---

很多工程师日常用 VS Code Remote-SSH、Cursor SSH 或云端 GPU 开发机写代码：代码和终端都在远程 Linux 上运行，但在远程机上重新登录一次 Claude Code / Codex OAuth 极其麻烦（还要折腾浏览器回调端口），把全部 API Key 都复制到远程 `.bashrc` 里又不安全。用一条 **SSH 反向隧道（`ssh -R`）**，或者直接在无头 Linux 上跑独立 CLI 守护进程，就能让远程开发机无缝调用你本机维护好的整个模型池。

## 解决了什么痛点

- **远程服务器零密钥落盘**：所有 API Key、OAuth Refresh Token 和出站代理规则依然只留在你的本地笔记本上，远程开发机上只需填 `http://127.0.0.1:27483/v1` 和占位值 `clovapi`。
- **绕开远程无头环境 OAuth 登录难题**：无需在没有浏览器的远程 Linux 上重新走一遍 OAuth 授权流，远程端运行的 Claude Code / OpenCode / Codex 可以直接复用本机的订阅会话。
- **也支持在无头 Linux 本身独立运行**：如果是长期跑无人值守任务的云主机，也能用 `@clovapi/cli` 直接启动后台守护进程而不依赖桌面端。

## 方案一：SSH 反向隧道复用本机网关（最推荐）

首先确保本机已经启动了统一网关：

```bash
clovapi proxy start
clovapi proxy health --json
```

从本地终端连往远程开发机时加上 `-R 27483:127.0.0.1:27483`（仅在远程机器的回环网卡 `127.0.0.1` 暴露，不对外网开放）：

```bash
ssh -R 27483:127.0.0.1:27483 user@remote-dev-box
```

或者直接写进本地 `~/.ssh/config`，以后每次连上去自动打通：

```sshconfig
Host remote-dev-box
  HostName 10.20.30.40
  User ubuntu
  RemoteForward 127.0.0.1:27483 127.0.0.1:27483
  ServerAliveInterval 30
```

在远程 Linux 终端里测试连接并使用工具：

```bash
# 验证远程机已能访问本机网关的模型列表
curl http://127.0.0.1:27483/v1/models

# 直接在远程开发机里启动 Claude Code 复用本机模型与订阅
export ANTHROPIC_BASE_URL=http://127.0.0.1:27483
export ANTHROPIC_AUTH_TOKEN=clovapi
export ANTHROPIC_MODEL=gemini/gemini-4-carbon
claude
```

## 方案二：在无头 Linux 开发机独立运行守护进程

如果远程机是团队公用开发机或独立构建机、你需要断开 SSH 后服务依然存在，可以直接在 Linux 上安装 CLI 并后台运行：

```bash
npm i -g @clovapi/cli
clovapi add \
  --name deepseek \
  --api-style chat \
  --base-url https://api.deepseek.com/v1 \
  --api-key YOUR_DEEPSEEK_KEY \
  --model deepseek-chat

clovapi proxy start
clovapi proxy status --json
```

如需在本地浏览器临时查看远程机上的 Web 控制台，可以通过正向 SSH 隧道把远程 `127.0.0.1:27484` 拉回本地访问（先在远程执行 `clovapi serve --no-proxy`）：

```bash
ssh -L 27484:127.0.0.1:27484 user@remote-dev-box
```

## 注意事项与边界

- **远程机同时运行了本地网关时的端口冲突**：若远程机也已经启动了 `clovapi proxy`，`-R 27483:...` 会因端口被占用而绑定失败；可改为转发到另一个远程端口（如 `-R 27583:127.0.0.1:27483`），并在远程客户端使用 `http://127.0.0.1:27583/v1`。
- **SSH 断开即失效**：采用 `RemoteForward` 方案时，一旦本地 SSH 会话关闭，远程端无法再通过 `127.0.0.1:27483` 调模型；适合交互式远程开发，长驻无人服务建议走方案二。
- **管理界面默认仅绑回环地址**：`clovapi serve` 始终只绑定 `127.0.0.1:27484`，切勿直接将管理端口暴露到公网。
