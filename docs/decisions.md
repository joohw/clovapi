# 决策协议

决策模型按给定问题做判断、选择或评分。客户端用请求路径选择入站格式，在供应商的模型设置中用 API 协议选择出站格式。网关按模型 ID 找到上游，将答案转换回客户端格式。

| 接口 | 本地 POST 路径 | 模型协议值 | 官方上游 Base URL |
| --- | --- | --- | --- |
| [OpenAI Decisions](https://developers.openai.com/api/docs/guides/decisions) | `/v1/decisions` | `decision` | `https://api.openai.com/v1` |
| [Gemini Decisions](https://ai.google.dev/gemini-api/docs/decisions) | `/v1beta/decisions` | `gemini-decision` | `https://generativelanguage.googleapis.com/v1beta` |
| [TypeSafe Jev](https://api.typesafe.ai/docs) | `/v1/systemone` | `systemone` | `https://api.typesafe.ai/v1` |

## 用 OpenAI 格式调用 Jev

在「供应商」中选择 TypeSafe 预设，配置 API Key，确认已添加 `jev-latest` 模型并选用 TypeSafe Jev 协议。将示例中的 `typesafe/jev-latest` 替换为本机模型列表中的完整 ID。

```sh
curl http://127.0.0.1:27483/v1/decisions \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "typesafe/jev-latest",
    "input": "我付款后被扣了两次钱。",
    "questions": [
      {"name":"refund","type":"predicate","instructions":"用户是否明确提出退款？"},
      {"name":"team","type":"choice","instructions":"由哪个团队处理？",
       "choices":[{"value":"billing","description":"账单与扣款"},{"value":"other","description":"其他问题"}]},
      {"name":"urgency","type":"score","instructions":"评估紧急程度",
       "levels":[{"label":"普通"},{"label":"紧急"}]}
    ]
  }'
```

Jev 接收 `state` 和按名称索引的 `questions`。Gemini 使用 `input` 和按名称索引的 `questions`。OpenAI 使用 `input` 和有序问题数组。返回 OpenAI 格式时，网关恢复原始顺序、名称及布尔选项类型。评分档位从 0 开始，期望得分可以是小数。

## 转换范围

- 支持三种格式之间的非流式 JSON 转换。二元判断对应 OpenAI 的 `predicate` 和另外两种格式的 `noul`。固定分类和评分分别使用 `choice` 和 `score`。业务阈值由调用方决定。
- 跨协议调用建议使用纯文本输入、文本指令和文本选项描述。涉及 OpenAI 的跨协议转换只接受文本输入。多媒体、Jev 专有题型和厂商专有参数请使用同协议转发。
- 转成 Gemini 二元判断时，若上游仅提供真值概率 p，网关以 max(p, 1 − p) 表示最可能结果的置信度。跨协议用量仅转换可用的输入和输出计数，OpenAI 的缓存和推理明细缺省为 0。
- 决策请求只会选取决策模型。生成式请求只会选取生成式模型。无兼容路由或请求无法转换时返回 400。上游成功响应中缺失答案、拒答无法表示或概率格式不兼容时返回 502。
