# clovapi 日志实现

本文说明 clovapi 当前的日志边界、触发条件、数据结构、存储与读取方式，以及后续演进约束。文中的“当前实现”描述已经落地的行为；“后续规划”不代表当前已经支持。

## 日志范围

clovapi 只保留一套持久化日志，用于记录转发摘要、代理变更和系统诊断：

| 用途 | 默认数据库 |
| --- | --- |
| 转发摘要、配置更新、代理测试、订阅登录结果和无效探测 | `~/.config/clovapi/logs/system-logs.sqlite` |

Windows 使用 clovapi 的 `%APPDATA%` 配置目录替代 `~/.config/clovapi`。数据库使用 SQLite WAL 模式。

网关在模型请求结束时保存一条脱敏摘要。请求头、响应头、正文、查询参数、代理凭据和模型输出均不写入，不统计 token 用量。路由回退和后端冷却状态只保存在代理进程内存中，可通过 `/__debug/routing-health` 查看。

日志不是代理进程所有 stdout/stderr 的自动归档。后台代理进程的原始输出仍写入独立的 `proxy.log`；只有显式调用 `internal/syslog` 的事件才会进入 `system-logs.sqlite`。

### 旧版调用日志

早期版本会把每次代理请求的完整 trace 写入 `logs/call-logs.sqlite`。网关进程启动时会删除该文件及其 `-wal`、`-shm` 文件；删除失败（例如 Windows 上文件仍被旧进程占用）时，会在下次启动时重试。

## 何时写入

### 请求转发（forward）

合法模型路由的 POST、PUT 和 PATCH 请求各写一条摘要，包括 API 或 Agent 入口、HTTP 状态、总耗时、流式标志、尝试次数和结果。上游尝试按顺序记录供应商、模型、协议转换、实际直连或代理地址及上游状态。失败只写预定义的阶段或错误类型。选路失败时可能没有上游尝试。下游未收到响应头就取消时，日志用 499 表示。

流式请求在结束后写入，HTTP 200 表示已发出成功响应头，仍需结合结束状态判断是否中途断开。健康轮询、模型列表、拓扑统计及调试接口不产生转发日志。

### 代理变更（config）

成功保存后对比前后配置，记录出站代理开关、默认代理、代理增删、供应商和账号绑定以及网关监听设置。账号用配置顺序表示，代理地址只保留协议和主机端口。代理连通测试在系统与诊断中记录目标、结果和耗时。

### Profiles 保存

- `profiles.json` 的其他内容发生实质变化并原子保存成功后写入 `system`，例如 `profiles saved vendors=4`。
- 桌面端重复提交与当前配置等价的内容时，不重写文件，也不写日志。
- 临时文件重命名失败时写入 `stderr`，并带有错误信息。
- 创建目录、序列化或写入临时文件等更早阶段的错误会返回给调用方，但当前不会额外写入日志。

### 订阅 OAuth

Codex 和 Claude Code 的订阅登录只记录最终配置更新与错误：

- 凭据保存成功；
- 登录失败；
- 回调路径不匹配；
- OAuth 回调被拒绝。

登录开始、回调监听、打开浏览器、收到 code 和 token 交换成功等正常中间步骤不会写入。OAuth 日志只应包含阶段、provider 和错误摘要，不应写入 access token、refresh token、authorization code 或完整授权 URL。

### 无效代理探测

对无法解析为合法 provider 路由的 `GET`/`HEAD` 探测请求，日志会记录类似：

```text
probe GET [invalid route] -> HTTP 404: invalid path
```

以下请求不会形成这类日志：

- 合法路由上的任何请求，包括模型列表请求；
- 裸 `/v1/...` 兼容探测；
- `/health`；
- `/__debug/...`。

### 显式 CLI 写入

以下命令也可以直接产生日志：

```bash
clovapi proxy syslogs append --json '[{"stream":"system","message":"example"}]'
clovapi proxy syslogs log-profiles
```

`log-profiles` 是内部辅助命令。`append` 接受任意 stream；自动写入使用 `forward`、`config`、`system`、`stderr` 和 `proxy`。

## 数据结构

`system_logs` 表：

| 字段 | 说明 |
| --- | --- |
| `id` | SQLite 自增 ID |
| `at` | RFC3339Nano UTC 时间 |
| `stream` | 事件通道 |
| `message` | 文本消息 |

索引为 `(at DESC, id DESC)`，默认读取最近 20 条。

## 敏感信息处理

日志消息必须在调用 `syslog.Write` 前完成脱敏。新增日志时不得写入凭据、cookie、OAuth code、完整授权 URL、用户 prompt 或模型输出。

## 大小限制与保留策略

每当日志自增 ID 达到 100 的倍数，按 ID 保留最新 10,000 条转发摘要。其他分类不参与此清理。没有自动 TTL 或 VACUUM。桌面端、Web 管理页和 CLI 的“清空”操作执行 `DELETE`，不保证 SQLite 文件立即缩小。

## 读取和管理

### CLI

```bash
clovapi proxy syslogs list
clovapi proxy syslogs list --limit 100 --json
clovapi proxy syslogs clear --yes
```

### 本地调试 API

```text
GET    /__debug/system-log?limit=20
DELETE /__debug/system-log
```

调试日志接口只接受本机回环连接。Web 管理页通过 `/api/admin/logs/list` 和 `/api/admin/logs/clear` 读取同一个数据库。列表按 category 在数据库内筛选，支持 all、forward、config、system（其余诊断）。页面每 5 秒读取当前分类最近 100 条，接口上限 200 条。清空操作作用于所有分类。

## 实现约束

新增日志行为时遵守以下规则：

1. 转发只保留必要摘要，禁止持久化完整请求或响应。
2. 不按流式分片或轮询事件写入日志。
3. 日志失败不得中断正常代理请求；当前写入采用 best-effort 语义。
4. 写入前完成脱敏，不依赖 UI 隐藏敏感字段。
5. 新增事件时，同时补充本文的触发场景。

## 后续规划

建议按以下顺序演进：

1. **保留策略**：支持按天数或最大条数清理，并在清理后按需 checkpoint/VACUUM。
2. **分页与过滤**：支持 offset/cursor、stream、时间范围和关键词过滤。
3. **结构化事件**：增加稳定的 event code 和 metadata，同时保留可读 message。
