---
title: "担心 API Key 上传第三方中转风险？用全本地配置文件与密钥隔离安全管理多模型"
description: "说明如何让 API Key 与 OAuth 凭证全程不出本机、为什么 IDE 插件只需填占位符，以及分享调用日志前的检查清单。"
date: "2027-02-03"
---

为了把 Claude Code、Codex、VS Code 插件和自写脚本接入多个大模型，不少人试过云端聚合中转站或需要登录云端账号的桌面面板，但随之而来的是实实在在的顾虑：**我的 API Key 会不会被同步到某个未知服务器？OAuth 令牌有没有被复制多份？不小心把项目配置文件提交到 Git 仓库时，里面是不是还躺着明文密钥？**

采用纯本地架构的统一网关，就是为了把这几件事的信任边界收敛在你的电脑硬盘以内。

## 解决了什么痛点

- **零云端账号、零远程同步**：不需要注册任何平台账号，没有云端控制面，所有密钥、Base URL 与订阅引用只保存在本机配置目录。
- **插件与项目配置不再出现真实密钥**：VS Code 插件、Continue、OpenCode、Claude Code 或测试脚本里，只需填 `clovapi` 这个非空占位值，哪怕不小心把项目的 `.env` 或编辑器配置发给同事或提交到仓库，也不会泄露任何真实 API Key。
- **原生 OAuth 文件绝不复制、绝不误删**：关联 `~/.claude/.credentials.json` 或 `~/.codex/auth.json` 时只保存路径引用，在本地网关中删除绑定只会解除关联，不会动你的原生文件。

## 本地配置文件与隔离边界在哪里

1. **单一本地配置文件位置**
   - **macOS / Linux**：`~/.config/clovapi/profiles.json`（若设置了 `XDG_CONFIG_HOME` 则位于 `$XDG_CONFIG_HOME/clovapi/profiles.json`）
   - **Windows**：`%APPDATA%\clovapi\profiles.json`
   - 凭据目录权限以本机当前用户私有权限（`0700`/`0600`）创建，不提供任何对外云同步接口。
2. **仅做标准网络传输与安全头透传**
   - 网关发往上游时只从本机直接连接对应官方或你指定的 URL（或你配置的三级本地出站代理），不做隐蔽中转，也不透传多余敏感客户端头部（仅安全透传 `User-Agent`、`X-Request-Id`、`HTTP-Referer`、`X-Title` 及必需的协议头）。
3. **Web 管理端仅绑定本机回环**
   - 运行 `clovapi serve` 时，控制台只监听 `127.0.0.1:27484`，局域网内其他设备无法打开你的管理界面查看或修改密钥。

## 日常安全检查命令

```bash
# 1. 查看当前纳管来源与路径（确认原生 OAuth 只是按路径引用）
clovapi profiles load --json

# 2. 导出日志用于排查或发给协作者前，确认数据库所在位置并按需清理历史敏感内容
clovapi proxy logs path
clovapi proxy logs clear
```

如果不希望工具在启动时扫描读取本机的环境变量或旧 CLI 配置文件，也可以随时关闭本地自动发现：

```bash
export CLOVAPI_DISABLE_LOCAL_DISCOVERY=1
clovapi proxy start
```

## 注意事项与边界

- **本地代理端口 `27483` 的访问范围**：在部分配置下，代理默认监听配置（`proxy.host`）可能为 `0.0.0.0`。如果你只在单机使用且处于不可信的公共 Wi-Fi 网络中，建议在 Web 控制台「设置 → 本地代理」或 `profiles.json` 中把监听地址收窄为 `127.0.0.1:27483`。
- **调用日志本身含 Prompt 明文**：`call-logs.sqlite` 与导出的 `call-logs.jsonl` 会保存发送给模型的源码与上下文；分享调试片段前请务必人工检查脱敏。
- **定期备份只需备份配置目录**：换机前只要把本机 `profiles.json`（以及你自己新建的 `subscription/*.json`）妥善加密迁移即可，无需依赖任何云端服务。
