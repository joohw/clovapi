# clovapi 日志实现

本文说明 clovapi 当前的日志边界、触发条件、数据结构、存储与读取方式，以及后续演进约束。文中的“当前实现”描述已经落地的行为；“后续规划”不代表当前已经支持。

## 日志范围

clovapi 只保留一套持久化日志，用于记录配置更新和需要排查的错误事件：

| 用途 | 默认数据库 |
| --- | --- |
| 配置更新、订阅登录结果和无效探测 | `~/.config/clovapi/logs/system-logs.sqlite` |

Windows 使用 clovapi 的 `%APPDATA%` 配置目录替代 `~/.config/clovapi`。数据库使用 SQLite WAL 模式。

经过本地代理的请求不会被记录：不保存请求或响应的 Headers、Body，也不统计 token 用量。路由回退和后端冷却状态只保存在代理进程内存中，可通过 `/__debug/routing-health` 查看。

日志不是代理进程所有 stdout/stderr 的自动归档。后台代理进程的原始输出仍写入独立的 `proxy.log`；只有显式调用 `internal/syslog` 的事件才会进入 `system-logs.sqlite`。

### 旧版调用日志

早期版本会把每次代理请求的完整 trace 写入 `logs/call-logs.sqlite`。网关进程启动时会删除该文件及其 `-wal`、`-shm` 文件；删除失败（例如 Windows 上文件仍被旧进程占用）时，会在下次启动时重试。

## 何时写入

当前采用低频白名单策略，只记录配置更新和错误。代理正常启动、停止、健康轮询等生命周期事件，以及正常的代理请求，都不会写入日志。

### Profiles 保存

- `profiles.json` 规范化后的内容发生实质变化并原子保存成功后写入 `system`，例如 `profiles saved vendors=4`。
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
probe GET /unknown/v1/models -> HTTP 404: provider route not found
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

`log-profiles` 是内部辅助命令。`append` 接受任意 stream；当前自动写入主要使用 `system`、`stderr` 和 `proxy`。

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

单条消息当前没有额外长度限制，也没有自动 TTL、数量上限或 VACUUM。由于只记录低频事件，数据库增长缓慢。桌面端、Web 管理页和 CLI 的“清空”操作执行 `DELETE`，不保证 SQLite 文件立即缩小。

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

调试接口属于本地代理的内部管理面，桌面端通过这些接口读取和清理日志。Web 管理页通过 `/api/admin/logs/list` 和 `/api/admin/logs/clear` 读取同一个数据库。

## 实现约束

新增日志行为时遵守以下规则：

1. 只记录配置更新和低频错误；不记录代理请求，也不要为请求级信息新增持久化存储。
2. 高频事件不得写入日志。
3. 日志失败不得中断正常代理请求；当前写入采用 best-effort 语义。
4. 写入前完成脱敏，不依赖 UI 隐藏敏感字段。
5. 新增事件时，同时补充本文的触发场景。

## 后续规划

建议按以下顺序演进：

1. **保留策略**：支持按天数或最大条数清理，并在清理后按需 checkpoint/VACUUM。
2. **分页与过滤**：支持 offset/cursor、stream、时间范围和关键词过滤。
3. **结构化事件**：增加稳定的 event code 和 metadata，同时保留可读 message。
