---
title: "内网部署了 vLLM / SGLang 或多个中转端点怎么统一管理？Custom API 单模型独立配置教程"
description: "用 Custom API 容器在一个分组下管理内网 GPU 推理节点、多区域端点与独立密钥，并支持每条模型独立协议与别名映射。"
date: "2026-10-28"
---

当你在团队内网 GPU 服务器上部署了 **vLLM** 或 **SGLang**，同时手里还有几个部门中转端点、测试环境网关或特定用途的模型 API 时，最头疼的是它们的地址、密钥甚至协议各不相同。如果为每一个单模型端点都新建一个顶级供应商卡片，列表会变得又长又乱；而在需要从 Claude Code 或 OpenAI SDK 统一调用它们时，来回改端点更是灾难。clovapi 内置的 `Custom API` 容器专门用来解决这种“零散异构端点”的聚合管理。

## 解决了什么痛点

- **一个容器收纳全部零散端点**：不需要建十几个只有 1 个模型的供应商卡片，统一放进 `Custom API`（前缀 `custom/<id>`）。
- **每条模型独立 `base_url`、`api_key` 与 `api_style`**：同一容器下，A 模型可以连内网 `http://192.168.10.20:8000/v1`（OpenAI Chat），B 模型可以连 `https://staging-claude.internal`（Anthropic Messages），互不干扰。
- **别名映射屏蔽长模型名**：vLLM / SGLang 上游常需要传很长的路径或仓库名（例如 `/models/Qwen3-32B-AWQ`），通过本地 `id` 与上游 `model` 分离映射，客户端只需写 `custom/qwen3-local`。

## 配置结构示例

在 `clovapi serve`（`http://127.0.0.1:27484`）的「供应商」页面添加 **Custom API**，即可为每条模型单独填写 Base URL、API Key、协议样式与别名；若直接编辑或脚本保存 `profiles.json`，对应结构如下：

```json
{
  "name": "Custom API",
  "kind": "api",
  "model_adapter": "openai-compatible",
  "api_style": "chat",
  "outbound_proxy": "direct",
  "models": [
    {
      "id": "qwen3-local",
      "label": "GPU Box vLLM Qwen3-32B",
      "model": "/data/models/Qwen3-32B-AWQ",
      "api_style": "chat",
      "base_url": "http://192.168.10.20:8000/v1",
      "api_key": "vllm-internal-token"
    },
    {
      "id": "sglang-deepseek",
      "label": "GPU Box SGLang DeepSeek",
      "model": "deepseek-ai/DeepSeek-R1-Distill-Qwen-32B",
      "api_style": "chat",
      "base_url": "http://192.168.10.21:30000/v1",
      "api_key": "sglang-token"
    },
    {
      "id": "internal-claude",
      "label": "Internal Anthropic Gateway",
      "model": "claude-sonnet-4-5",
      "api_style": "message",
      "base_url": "https://ai-staging.corp.internal",
      "api_key": "sk-corp-staging"
    }
  ]
}
```

> 注意：`outbound_proxy: "direct"` 非常关键——如果你的电脑开启了系统代理，内网 `192.168.x.x` 或 `10.x.x.x` 地址不会像 `127.0.0.1` 那样被自动识别为本机回环，设为 `"direct"` 可确保内网推理流量直连不走外网代理。

## 可执行测试与调用命令

```bash
# 查看已注册的 Custom API 模型
clovapi profiles models | grep "^custom"

# 单条行内连通性探测（Web 控制台点击单行「测试」按钮效果一致，状态就地显示不弹 Toast）
clovapi profiles test --provider custom --model qwen3-local --json

# 用统一网关调用内网 vLLM
curl http://127.0.0.1:27483/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"custom/qwen3-local","messages":[{"role":"user","content":"Review this Dockerfile"}]}'

# 在 Claude Code 中直接调用内网 SGLang（通过本地 /v1/messages 转换）
ANTHROPIC_BASE_URL=http://127.0.0.1:27483 \
ANTHROPIC_AUTH_TOKEN=clovapi \
ANTHROPIC_MODEL=custom/sglang-deepseek \
claude
```

## 注意事项与边界

- **给团队主网关留出独立前缀**：所有放进 `Custom API` 的条目统一使用 `custom/<id>` 前缀。如果某个内网服务有几十个模型、且你希望在客户端里用更语义化的前缀（如 `corp-vllm/<model>`），建议直接新建一个独立名称的自定义供应商。
- **内网服务无密钥时的占位符**：如果自建 vLLM / SGLang 未开启 `--api-key` 校验，在 `api_key` 中填入任意非空占位值（如 `local`）即可通过网关的凭据检查。
- **去重保护**：如果本机 OpenCode 等配置文件里已经配过同一套 `base_url + api_key`，clovapi 本地扫描会自动识别 `Custom API` 里的模型级配置并跳过重复导入。
