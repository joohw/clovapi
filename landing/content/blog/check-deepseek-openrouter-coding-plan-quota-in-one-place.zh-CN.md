---
title: "不用来回登录控制台：在一个页面自动静默查看 DeepSeek、OpenRouter、SiliconFlow 与 Coding Plan 余额"
description: "了解内置的静默额度与余额轮询机制，如何在 Web 控制台标题下方和 CLI 中集中查看 API 余额、Coding Plan 周期用量与订阅窗口。"
date: "2026-10-21"
---

同时用着三四家模型供应商时，最麻烦的事情之一就是不知道哪家的余额快见底了：DeepSeek 要登一个后台，OpenRouter 要看另一个页面，SiliconFlow、Kimi Code、GLM Coding Plan、MiniMax Code 又各有各的仪表盘，而 Claude / Codex 订阅还要回终端敲命令查重置时间。每次等报错了才去逐个登录后台，既浪费时间又影响开发节奏。

## 解决了什么痛点

- **自动静默查询，不弹打扰提示**：只要是内置支持额度/余额接口的供应商或订阅账号，启动后就会在后台每 2 分钟静默拉取一次状态，直接把剩余额度或已用百分比展示在供应商卡片标题下方，不需要手动点来点去，也不弹 Toast 干扰操作。
- **覆盖三类主流计费模式**：
  - **按量余额（Balance）**：DeepSeek、OpenRouter、SiliconFlow（国内 `.cn` 与国际 `.com`）、StepFun、Novita AI。
  - **Coding Plan 周期额度（Token Plan）**：Kimi Code、智谱 GLM Coding Plan、MiniMax Code（国内 `minimaxi.com` 与国际 `minimax.io`）。
  - **官方 OAuth 订阅（Subscription）**：Claude Code（5 小时窗口 + 7 天窗口 + Opus/Sonnet 细分）与 Codex（5 小时 + 7 天速率窗口）。
- **额度直接参与路由决策**：当某个通道接近或达到上限时，不仅页面可见，本地网关在调度裸模型故障转移时也会主动避让。

## 底层对接了哪些上游额度接口

为了保证准确与零配置开箱即用，clovapi 根据供应商的 `base_url` 自动识别模板（也支持在 `profiles.json` 的 `usage_query.template_type` 中显式指定 `auto` / `balance` / `token_plan`）：

| 类别 | 支持供应商 | 展示信息 |
| --- | --- | --- |
| 按量余额 | DeepSeek、OpenRouter、SiliconFlow、StepFun、Novita AI | 账户可用余额（CNY / USD）及是否可用 |
| Coding Plan | Kimi Code、GLM Coding Plan、MiniMax Code | `5h` 周期已用百分比与剩余重置倒计时、`周` 用量百分比与重置日期 |
| OAuth 订阅 | Claude Subscription、Codex Subscription | `5h` 与 `7d` 窗口已用百分比及重置时间 |

## 可执行查询命令（Web 控制台与 CLI）

### 方式一：在浏览器控制台直接查看

```bash
clovapi serve
```

打开 `http://127.0.0.1:27484` 的「供应商」页面，支持额度查询的供应商与订阅账号标题下方会自动出现一行紧凑的额度摘要（如余额数值或 `5h 18%（2h15m） · 周 42%（10-25）`）。

### 方式二：从 CLI 或脚本读取

查询单个 API 供应商或订阅账号的即时余额/用量：

```bash
# 按供应商显示名称查询余额或套餐用量
clovapi profiles usage --vendor "DeepSeek"
clovapi profiles usage --vendor "OpenRouter"
clovapi profiles usage --vendor "Kimi Code"

# 输出 JSON 供脚本解析
clovapi profiles usage --vendor "DeepSeek" --json
```

也可以直接读取本地网关聚合后的全量缓存快照：

```bash
# 读取内存缓存快照
curl http://127.0.0.1:27483/usage

# 强制网关立刻刷新一次全量上游额度并返回
curl "http://127.0.0.1:27483/usage?refresh=1"
```

## 注意事项与边界

- **未覆盖的第三方中转或自定义端点**：如果某个自定义中转或官方供应商（如暂未公开标准余额 API 的平台）不在内置支持列表中，标题下方会保持干净空白，不会强行请求或报红报错。
- **使用子账号/独立 Key 权限**：部分平台（如 OpenRouter 的特定受限 Key 或仅推理 Key）若无查询余额接口权限，接口会返回 401/403，此时建议在 `profiles.json` 中关闭该条目的 `usage_query.enabled` 或保留仅用于推理。
- **零外部上报**：所有余额查询均从你本机直接请求对应供应商官方 API，不经过任何中间服务器。
