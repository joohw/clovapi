const en = {
  header: {
    home: "Home",
    skill: "Skill",
    blog: "Blog",
    backHome: "Back to home",
    github: "GitHub",
    switchToLight: "Switch to light mode",
    switchToDark: "Switch to dark mode",
    language: "Language",
    switchToZh: "Switch to Chinese",
    switchToEn: "Switch to English",
  },
  home: {
    title: "Local unified AI API gateway",
    subtitle:
      "Aggregate 12+ built-in presets, custom APIs, Claude / Codex OAuth subscriptions, and local Ollama behind http://127.0.0.1:27483/v1 with bidirectional transcoding and priority failover.",
    quickStart: "Quick start",
    quickStartHint: "Start the local gateway and point your tools at http://127.0.0.1:27483/v1.",
    useCaseAlt: "clovapi desktop showing provider profiles, local unified gateway, and SQLite request logs",
    copy: "Copy",
    copySuccess: "Commands copied to clipboard",
    copyFailed: "Copy failed",
    apiStyles: "Four protocols, translated both ways",
    apiStylesSubtitle:
      "Clients speak their native format while clovapi bridges streaming SSE, tool calls, reasoning, and token usage locally.",
    featuresTitle: "Minimalist, fast, and strictly local",
    featuresSubtitle:
      "No cloud relay or account required. Manage every model backend, protocol translation, and call log on your machine.",
    devFirstTitle: "Designed developer-first",
    devFirstSubtitle:
      "No opaque state or hidden control plane. Plain JSON configuration, scriptable --json CLI commands, an embedded Web UI, and exportable SQLite logs.",
    devFirstItems: {
      plainConfig: {
        title: "Plain profiles.json as source of truth",
        description:
          "Providers, routing priorities, and gateway settings live in one readable local JSON file (%APPDATA%\\clovapi\\profiles.json on Windows) with locked atomic writes.",
      },
      scriptableCli: {
        title: "Scriptable CLI with --json output",
        description:
          "Adding a provider probes connectivity before saving. Commands like proxy health, profiles test, and proxy logs emit clean --json for scripts and agents.",
      },
      sharedState: {
        title: "CLI, Web UI, and Desktop share one store",
        description:
          "Run clovapi serve for the four-tab browser UI (Providers, Call Logs, System Logs, Settings) or open the Clov API代理 desktop app over the exact same local state.",
      },
      sqliteExport: {
        title: "Local SQLite logs & JSONL export",
        description:
          "Inbound and upstream payloads, HTTP status, latency, tool calls, and token usage persist in local SQLite and export cleanly to JSONL for offline debugging.",
      },
    },
    features: {
      gateway: {
        title: "Unified /v1 Gateway",
        description:
          "OpenAI clients use http://127.0.0.1:27483/v1; Anthropic and Gemini clients use http://127.0.0.1:27483. Supports exact provider/model routing.",
      },
      presets: {
        title: "12+ Presets & Custom APIs",
        description:
          "Built-in presets for OpenAI, Anthropic, Gemini, DeepSeek, Kimi, Zhipu GLM, Volcengine Ark, Qwen, OpenRouter, SiliconFlow, Groq, xAI, and Custom API.",
      },
      transcoding: {
        title: "Cross-Protocol Transcoding",
        description:
          "Bidirectional translation across OpenAI Chat, OpenAI Responses, Anthropic Messages, and Gemini—preserving SSE streaming, tool calls, reasoning, and usage.",
      },
      failover: {
        title: "Priority Failover",
        description:
          "Call a bare model ID to try matching enabled backends in your configured priority order whenever an upstream hits errors or rate limits.",
      },
      oauthOllama: {
        title: "OAuth & Local Ollama",
        description:
          "Expose official Claude and Codex OAuth subscriptions alongside local Ollama models through the exact same localhost gateway.",
      },
      privacyLogs: {
        title: "Local Privacy, Web UI & SQLite Logs",
        description:
          "Profiles stay in local profiles.json and logs in local SQLite. Run clovapi serve for the four-tab Web UI (Providers, Call Logs, System Logs, Settings).",
      },
    },
    downloadMac: "Download for macOS",
    downloadWindows: "Download for Windows",
    ctaTitle: "One local gateway for every model API",
    ctaSubtitle:
      "Download the Clov API代理 desktop app, or run npm i -g @clovapi/cli and clovapi serve for the embedded web UI.",
    ctaGithub: "View on GitHub",
    apiStyleItems: {
      chatCompletions: {
        title: "OpenAI Chat Completions",
        endpoint: "POST http://127.0.0.1:27483/v1/chat/completions",
        description:
          "Works with editors, agents, and classic OpenAI SDKs using exact provider/model IDs or bare-model failover.",
      },
      openaiResponses: {
        title: "OpenAI Responses",
        endpoint: "POST http://127.0.0.1:27483/v1/responses",
        description:
          "Supports modern OpenAI clients and Codex subscription flows with full bidirectional tool-call and reasoning mapping.",
      },
      anthropicMessages: {
        title: "Anthropic Messages",
        endpoint: "POST http://127.0.0.1:27483/v1/messages",
        description:
          "Drop-in support for Claude Code and Anthropic SDKs, bridging seamlessly to any OpenAI or Gemini upstream.",
      },
      gemini: {
        title: "Google Gemini",
        endpoint: "POST http://127.0.0.1:27483/v1beta/models/{model}:generateContent",
        description:
          "Accepts native generateContent and streamGenerateContent requests and routes them across any configured backend.",
      },
    },
    footerTagline: "Local unified AI API gateway",
    footerCopyright: "(c) 2026 clovapi",
  },
  skill: {
    title: "clovapi Skill",
    subtitle: "A compact guide for AI assistants to configure providers and call the local unified gateway.",
    promptLabel: "Prompt",
    prompt: "Read and use this clovapi skill: {{url}}",
    copy: "Copy",
    copied: "Copied",
    copyFailed: "Copy failed",
  },
  blog: {
    indexTitle: "Articles",
    indexSubtitle: "Tutorials and posts on the local unified gateway, subscription access, protocol transcoding, and debugging.",
    guideLabel: "Tutorial",
    blogLabel: "Blog",
    backToBlog: "Back to articles",
    viewSkill: "View Skill",
  },
} as const;

export default en;
