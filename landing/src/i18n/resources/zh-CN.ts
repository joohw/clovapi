const zhCN = {
  header: {
    home: "首页",
    skill: "Skill",
    blog: "博客",
    backHome: "返回首页",
    github: "GitHub",
    switchToLight: "切换到浅色模式",
    switchToDark: "切换到深色模式",
    language: "语言",
    switchToZh: "切换为中文",
    switchToEn: "Switch to English",
  },
  home: {
    title: "本地统一 AI API 网关",
    subtitle:
      "将 12+ 内置供应商预设、自定义 API、Claude / Codex OAuth 订阅与本地 Ollama 聚合到 http://127.0.0.1:27483/v1，内置双向协议转换与优先级故障转移。",
    quickStart: "快速开始",
    quickStartHint: "启动本地网关，将任意工具指向 http://127.0.0.1:27483/v1。",
    useCaseAlt: "clovapi 桌面端展示多供应商配置、统一本地网关与 SQLite 请求日志",
    copy: "复制",
    copySuccess: "命令已复制到剪贴板",
    copyFailed: "复制失败",
    apiStyles: "四协议双向转换",
    apiStylesSubtitle:
      "客户端按惯用协议发请求，clovapi 在本地完成流式 SSE、工具调用、推理字段与 token 用量的双向桥接。",
    featuresTitle: "极简、轻量、完全本地",
    featuresSubtitle:
      "没有云端中转与账号门槛，一个统一网关覆盖多供应商管理、协议适配与日志排查。",
    devFirstTitle: "开发者优先的设计",
    devFirstSubtitle:
      "不隐藏状态，不造专有黑盒。纯 JSON 配置、结构化 --json CLI 输出、内置 Web 控制台与可导出的 SQLite 日志全部服务于日常开发排查。",
    devFirstItems: {
      plainConfig: {
        title: "可读的 profiles.json 单一配置源",
        description:
          "所有供应商、路由优先级与网关设置保存在本机 JSON 文件（Windows 为 %APPDATA%\\clovapi\\profiles.json），支持直接检查、备份与原子写入。",
      },
      scriptableCli: {
        title: "CLI 与 --json 自动化优先",
        description:
          "新增配置前自动探测连通性；status、health、profiles test 与 logs list 均支持 --json 输出，方便接入脚本、Agent 或 CI 自检。",
      },
      sharedState: {
        title: "CLI、Web UI 与桌面端共享状态",
        description:
          "运行 clovapi serve 即可打开「供应商 / 调用日志 / 系统日志 / 设置」四栏浏览器管理台，与「Clov API代理」桌面端读写同一份本地状态。",
      },
      sqliteExport: {
        title: "SQLite 持久化与 JSONL 一键导出",
        description:
          "每次请求的入站/上游协议、状态码、耗时、tool calls 与 token 用量写入本地 SQLite，可随时按条读取或导出为 JSONL 离线分析。",
      },
    },
    features: {
      gateway: {
        title: "统一 /v1 本地网关",
        description:
          "OpenAI 客户端直连 http://127.0.0.1:27483/v1；Anthropic 与 Gemini 客户端指向 http://127.0.0.1:27483。支持 provider/model 精确路由。",
      },
      presets: {
        title: "12+ 预设与自定义 API",
        description:
          "内置 OpenAI、Anthropic、Gemini、DeepSeek、Kimi、智谱 GLM、火山方舟、Qwen、OpenRouter、SiliconFlow、Groq、xAI 与自定义接口。",
      },
      transcoding: {
        title: "双向协议转换",
        description:
          "在 OpenAI Chat、OpenAI Responses、Anthropic Messages 与 Gemini 间双向转换，完整保留流式输出、工具调用、推理过程与用量统计。",
      },
      failover: {
        title: "优先级故障转移",
        description:
          "使用裸模型 ID 发起请求时，按配置好的优先级顺序自动切换可用后端，单点限流或失败时平滑回退。",
      },
      oauthOllama: {
        title: "OAuth 订阅与本地 Ollama",
        description:
          "将 Claude / Codex 官方 OAuth 订阅与本机 Ollama 运行时一并接入统一网关，无需为每个工具重复配 Key。",
      },
      privacyLogs: {
        title: "本地隐私、Web 控制台与 SQLite 日志",
        description:
          "凭据保存在本机 profiles.json，调用与系统日志写入本地 SQLite；运行 clovapi serve 即可打开「供应商 / 调用日志 / 系统日志 / 设置」四栏管理界面。",
      },
    },
    downloadMac: "下载 macOS 版",
    downloadWindows: "下载 Windows 版",
    ctaTitle: "用一个本地网关，接管全部模型接口",
    ctaSubtitle:
      "下载「Clov API代理」桌面客户端，或运行 npm i -g @clovapi/cli 与 clovapi serve 在浏览器中管理全部供应商。",
    ctaGithub: "查看 GitHub",
    apiStyleItems: {
      chatCompletions: {
        title: "OpenAI Chat Completions",
        endpoint: "POST http://127.0.0.1:27483/v1/chat/completions",
        description:
          "兼容绝大多数编辑器、Agent 与 SDK，支持 provider/model 精确路由与流式 SSE 响应。",
      },
      openaiResponses: {
        title: "OpenAI Responses",
        endpoint: "POST http://127.0.0.1:27483/v1/responses",
        description:
          "支持现代 OpenAI 客户端及 Codex 订阅工作流，自动双向映射工具调用与推理输出。",
      },
      anthropicMessages: {
        title: "Anthropic Messages",
        endpoint: "POST http://127.0.0.1:27483/v1/messages",
        description:
          "直接适配 Claude Code 等 Anthropic 客户端，可无缝转发至任意 OpenAI 或 Gemini 风格上游。",
      },
      gemini: {
        title: "Google Gemini",
        endpoint: "POST http://127.0.0.1:27483/v1beta/models/{model}:generateContent",
        description:
          "原生承接 Gemini generateContent 与 streamGenerateContent 请求，并可转换到任意已配置后端。",
      },
    },
    footerTagline: "本地统一 AI API 网关",
    footerCopyright: "(c) 2026 clovapi",
  },
  skill: {
    title: "clovapi Skill",
    subtitle: "给 AI 助手使用的简短说明，帮助它配置多供应商并调用本地统一网关。",
    promptLabel: "提示词",
    prompt: "请阅读并使用这个 clovapi skill：{{url}}",
    copy: "复制",
    copied: "已复制",
    copyFailed: "复制失败",
  },
  blog: {
    indexTitle: "博客",
    indexSubtitle: "教程和博客都在这里：本地统一网关、订阅接入、协议转换与调用调试。",
    guideLabel: "教程",
    blogLabel: "博客",
    backToBlog: "返回博客",
    viewSkill: "查看 Skill",
  },
} as const;

export default zhCN;
