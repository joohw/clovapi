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
      "将 12+ 云端预设、Claude / Codex OAuth 订阅与本地 Ollama 聚合到同一个入口。",
    quickStart: "快速开始",
    quickStartHint: "启动本地网关，将工具指向 http://127.0.0.1:27483/v1。",
    useCaseAlt: "clovapi 桌面端展示多供应商配置、统一本地网关与 SQLite 请求日志",
    copy: "复制",
    copySuccess: "已复制到剪贴板",
    copyFailed: "复制失败",
    featuresTitle: "极简、轻量、完全本地",
    featuresSubtitle:
      "无云端中转与账号门槛，一个本地网关覆盖聚合、路由与排查。",
    features: {
      gateway: {
        title: "统一 /v1 入口",
        description:
          "一个 127.0.0.1:27483 地址同时承接 OpenAI、Anthropic 与 Gemini 客户端。",
      },
      presets: {
        title: "预设、订阅与 Ollama",
        description:
          "内置 12+ 供应商预设，并接入 Claude / Codex OAuth 订阅与本机 Ollama。",
      },
      failover: {
        title: "精确路由与故障转移",
        description:
          "传 provider/model 直达指定后端；传裸模型名按优先级自动平滑回退。",
      },
      localControl: {
        title: "本地隐私与控制台",
        description:
          "凭据留在 profiles.json，SQLite 日志与 clovapi serve 四栏控制台完全离线。",
      },
    },
    devFirstTitle: "开发者优先",
    devFirstSubtitle:
      "标准 npm 包一键引入，无头网关轻松嵌入 Agent 应用，状态完全透明。",
    devFirstItems: {
      npmPackage: {
        title: "一行 npm 安装",
        description:
          "@clovapi/cli 封装原生 Go 核心，macOS、Windows、Linux 零配置即装即用。",
      },
      embeddable: {
        title: "轻松嵌入 Agent",
        description:
          "无头守护进程可随桌面或 CLI Agent 一起拉起，为应用直接注入多模型能力。",
      },
      plainConfig: {
        title: "明文 profiles.json",
        description:
          "供应商与优先级保存在本地 JSON，支持直接检视、版本备份与原子写入。",
      },
      scriptableCli: {
        title: "CLI --json 自动化",
        description:
          "新增配置先测通，health、test 与 logs 命令输出结构化 JSON，方便脚本编排。",
      },
    },
    downloadMac: "下载 macOS 版",
    downloadWindows: "下载 Windows 版",
    ctaTitle: "用一个本地网关，接管全部模型接口",
    ctaSubtitle:
      "下载「Clov API代理」桌面端，或运行 @clovapi/cli 与 clovapi serve。",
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
    indexSubtitle: "本地统一网关、OAuth 订阅接入与 SQLite 日志调试。",
    guideLabel: "教程",
    blogLabel: "博客",
    backToBlog: "返回博客",
    viewSkill: "查看 Skill",
  },
} as const;

export default zhCN;
