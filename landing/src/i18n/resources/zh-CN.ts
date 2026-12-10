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
      "将 12+ 内置供应商预设、自定义 API、Claude / Codex OAuth 订阅与本地 Ollama 聚合到 http://127.0.0.1:27483/v1，支持精确路由与优先级故障转移。",
    quickStart: "快速开始",
    quickStartHint: "启动本地网关，将任意工具指向 http://127.0.0.1:27483/v1。",
    useCaseAlt: "clovapi 桌面端展示多供应商配置、统一本地网关与 SQLite 请求日志",
    copy: "复制",
    copySuccess: "命令已复制到剪贴板",
    copyFailed: "复制失败",
    featuresTitle: "极简、轻量、完全本地",
    featuresSubtitle:
      "没有云端中转与账号门槛，一个统一网关覆盖多供应商管理、故障转移与本地日志排查。",
    devFirstTitle: "开发者优先的设计",
    devFirstSubtitle:
      "不隐藏状态，不造专有黑盒。无头网关可轻松嵌入 Agent 应用，配合纯 JSON 配置、--json CLI 与可导出的 SQLite 日志。",
    devFirstItems: {
      embeddable: {
        title: "轻松嵌入 Agent 应用",
        description:
          "单一无头 Go 二进制即可随桌面或 CLI Agent 一起分发拉起，把多供应商接入、OAuth 订阅与故障转移封装进本地 /v1 入口，应用侧零适配成本。",
      },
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
        title: "全客户端协议兼容",
        description:
          "直接承接 OpenAI Chat、Responses、Anthropic Messages 与 Gemini 客户端请求，工具无需修改代码即可共用同一套上游后端。",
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
