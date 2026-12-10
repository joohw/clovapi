# clovapi core

轻量级本地统一 AI API 网关核心（Go CLI、多供应商路由、协议互转引擎与内嵌 Web 管理服务）。

## 开发命令

```bash
go build ./cmd
go test ./...
```

```bash
clovapi proxy start
clovapi proxy status
clovapi profiles load --json
clovapi profiles models --json
clovapi profiles test --provider deepseek --model deepseek-chat --json
```

## 统一网关入口

默认监听：`http://127.0.0.1:27483`

- 统一聚合路由：
  - `GET /v1/models`（返回所有已启用供应商的 `providerId/modelId` 聚合列表）
  - `POST /v1/chat/completions`
  - `POST /v1/responses`
  - `POST /v1/messages`
  - `POST /v1beta/models/{model}:generateContent` / `:streamGenerateContent`
- 供应商前缀兼容路由：
  - `http://127.0.0.1:27483/{providerId}/v1/...`

## 存储路径

`profiles.json` 存放在：

| OS | Path |
| --- | --- |
| Windows | `%APPDATA%\clovapi\profiles.json` |
| macOS / Linux | `~/.config/clovapi/profiles.json` 或 `$XDG_CONFIG_HOME/clovapi/profiles.json` |

## 浏览器管理界面

在仓库根目录执行 `npm ci --prefix web` 与 `npm run build`，再运行 `core/clovapi serve`（Windows 为 `core\clovapi.exe serve`），打开 `http://127.0.0.1:27484`。
