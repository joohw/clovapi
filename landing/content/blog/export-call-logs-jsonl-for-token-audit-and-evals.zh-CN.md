---
title: "如何导出本地 AI 调用日志（JSONL）统计各项目 Token 消耗与搭建 Prompt 评测集"
description: "使用 clovapi proxy logs export 一键导出全部历史调用为标准 JSONL，配合 Python / jq 按模型与供应商统计 Token、缓存命中与耗时分布。"
date: "2026-12-09"
---

用了一段时间的本地统一网关后，你手里往往沉淀了大量真实编程与对话流量：每天在 Claude Code、Codex、OpenClaw 和各种脚本上究竟花了多少 Input / Output Token？Prompt Caching（`cache_read_tokens`）实际命中了多少？哪个模型平均耗时最快？如果你想把自己的真实高频任务沉淀成内部 Benchmark 评测集，或者做一次跨项目的用量盘点，其实不需要另外装一套复杂的可观测平台——本地数据库里的数据一行命令就能导出成标准 **JSONL**。

## 解决了什么痛点

- **一站式盘点跨工具消耗**：无论请求来自 Claude Code、Codex CLI、OpenCode 还是 Python 脚本，所有消耗都汇总在同一份 `call-logs.sqlite` 中，不再散落在七八个厂商后台。
- **直接输出标准 JSONL 供下游流水线消费**：每行一条完整 JSON，保留提示词原文、上游响应、`input_tokens`、`output_tokens`、`cache_read_tokens`、`cache_creation_tokens`、`reasoning_tokens`、`tool_call_count` 与 `duration_ms`。
- **离线统计、零云端上传**：分析与清洗全在本地完成。

## 一键导出 JSONL 与字段说明

使用 CLI 将全部记录导出为 `call-logs.jsonl`（按时间升序排列，默认写入标准输出或 `--out` 指定文件）：

```bash
clovapi proxy logs export --out call-logs.jsonl
```

导出完成后，文件里每行大致包含这些核心分析字段：
- `id`、`started_at`、`completed_at`、`duration_ms`
- `status`、`error_kind`、`error`
- `route`（命中后端 ID、供应商与尝试次数）
- `token_usage`（`input_tokens`、`output_tokens`、`total_tokens`、`cache_read_tokens`、`cache_creation_tokens`、`reasoning_tokens`）
- `tool_call_count`
- `request` 与 `upstream`（原始入站和上游收发载体）

## 可执行统计脚本示例（Python & jq）

下面这段 20 行的本地 Python 脚本可以直接按“供应商 / 模型”汇总请求数、总输入输出 Token、缓存读取与平均延迟：

```python
import json
from collections import defaultdict

stats = defaultdict(lambda: {"calls": 0, "in": 0, "out": 0, "cache_read": 0, "ms": 0})

with open("call-logs.jsonl", "r", encoding="utf-8") as f:
    for line in f:
        row = json.loads(line)
        route = row.get("route") or {}
        key = route.get("backend_id") or row.get("request", {}).get("url", "unknown")
        usage = row.get("token_usage") or {}
        s = stats[key]
        s["calls"] += 1
        s["in"] += usage.get("input_tokens", 0)
        s["out"] += usage.get("output_tokens", 0)
        s["cache_read"] += usage.get("cache_read_tokens", 0)
        s["ms"] += row.get("duration_ms", 0)

for k, s in sorted(stats.items(), key=lambda x: x[1]["calls"], reverse=True):
    avg_ms = s["ms"] // max(s["calls"], 1)
    print(f"{k:45s} calls={s['calls']:4d} in={s['in']:8d} out={s['out']:7d} cache={s['cache_read']:8d} avg={avg_ms}ms")
```

如果你习惯用 `jq` 快速筛选出所有非 200 报错请求或耗时超过 10 秒的慢调用：

```bash
# 过滤耗时超过 10 秒（10000ms）的请求
jq -c 'select(.duration_ms > 10000) | {id, started_at, duration_ms, status, route}' call-logs.jsonl

# 过滤所有成功且包含工具调用的样本，用于构建工具调用评测集
jq -c 'select(.status == 200 and .tool_call_count > 0) | {request: .request.body, upstream: .upstream.body}' call-logs.jsonl > tool-evals.jsonl
```

## 注意事项与边界

- **导出文件可能较大**：如果你长期运行高频 Agent 任务，`call-logs.jsonl` 会包含完整请求体与响应体，体积随历史积累线性增长，分析完可按需归档并用 `clovapi proxy logs clear` 清理旧库。
- **跨协议字段已做归一化**：无论是 OpenAI 的 `prompt_tokens` 还是 Anthropic 的 `input_tokens`、Google Gemini 的 `usageMetadata`，均已在入库前映射进统一的 `token_usage` 结构，可直接横向相加。
- **共享或训练前务必脱敏**：导出的 JSONL 可能包含源码片段、环境路径甚至测试报文，如需交给团队或外部评测系统，请先剥离敏感上下文。
